package com.aondoaver.memora

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.database.ContentObserver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.util.Base64
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var mediaObserver: ContentObserver? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private var webBridgeReady = false

    private val appUrl = "https://memora-k4ft.onrender.com"
    private val prefs by lazy { getSharedPreferences("memora_auto_save", Context.MODE_PRIVATE) }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            startMediaWatcher()
            scanAndQueueNewImages()
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.GetMultipleContents()
    ) { uris ->
        filePathCallback?.onReceiveValue(uris.toTypedArray())
        filePathCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        webView = WebView(this)
        setContentView(webView)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
        }

        webView.addJavascriptInterface(MemoraJsBridge(), "MemoraNative")
        webView.webViewClient = WebViewClient()
        webView.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                filePathCallback?.onReceiveValue(null)
                filePathCallback = callback
                fileChooserLauncher.launch("*/*")
                return true
            }
        }

        webView.loadUrl(appUrl)
        ensureMediaPermission()
    }

    private fun requiredMediaPermission(): String {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_IMAGES
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
    }

    private fun ensureMediaPermission() {
        val perm = requiredMediaPermission()
        if (ContextCompat.checkSelfPermission(this, perm) == PackageManager.PERMISSION_GRANTED) {
            startMediaWatcher()
            scanAndQueueNewImages()
        } else {
            permissionLauncher.launch(perm)
        }
    }

    private fun startMediaWatcher() {
        if (mediaObserver != null) return
        mediaObserver = object : ContentObserver(mainHandler) {
            override fun onChange(selfChange: Boolean) {
                scanAndQueueNewImages()
            }
        }
        contentResolver.registerContentObserver(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            true,
            mediaObserver!!
        )
    }

    private fun isWatchedFolder(relativePath: String, displayName: String): String? {
        val lowerPath = relativePath.lowercase()
        val lowerName = displayName.lowercase()
        return when {
            lowerPath.contains("screenshot") || lowerName.startsWith("screenshot") -> "screenshots"
            lowerPath.contains("whatsapp") -> "whatsapp"
            lowerPath.contains("download") -> "downloads"
            else -> null
        }
    }

    private fun scanAndQueueNewImages() {
        if (!webBridgeReady) return
        val perm = requiredMediaPermission()
        if (ContextCompat.checkSelfPermission(this, perm) != PackageManager.PERMISSION_GRANTED) return

        ioExecutor.execute {
            val synced = prefs.getStringSet("synced_ids", emptySet())?.toMutableSet() ?: mutableSetOf()
            val projection = buildList {
                add(MediaStore.Images.Media._ID)
                add(MediaStore.Images.Media.DISPLAY_NAME)
                add(MediaStore.Images.Media.MIME_TYPE)
                add(MediaStore.Images.Media.DATE_ADDED)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    add(MediaStore.Images.Media.RELATIVE_PATH)
                }
            }.toTypedArray()

            // Only scan images added on/after the first time auto-save was enabled
            var cutoffSec = prefs.getLong("baseline_sec", 0L)
            if (cutoffSec == 0L) {
                cutoffSec = (System.currentTimeMillis() / 1000L)
                prefs.edit().putLong("baseline_sec", cutoffSec).apply()
                return@execute
            }

            val selection = "${MediaStore.Images.Media.DATE_ADDED} >= ?"
            val selectionArgs = arrayOf(cutoffSec.toString())
            val sortOrder = "${MediaStore.Images.Media.DATE_ADDED} ASC"

            contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                projection,
                selection,
                selectionArgs,
                sortOrder
            )?.use { cursor ->
                val idCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
                val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
                val mimeCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.MIME_TYPE)
                val dateCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
                val relCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    cursor.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH)
                } else -1

                while (cursor.moveToNext()) {
                    val mediaId = cursor.getLong(idCol)
                    val sourceKey = "ms-$mediaId"
                    if (synced.contains(sourceKey)) continue

                    val name = cursor.getString(nameCol) ?: "image-$mediaId.jpg"
                    val mime = cursor.getString(mimeCol) ?: "image/jpeg"
                    val dateSec = cursor.getLong(dateCol)
                    val relPath = if (relCol >= 0) cursor.getString(relCol) ?: "" else ""
                    val folder = isWatchedFolder(relPath, name) ?: continue

                    val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, mediaId)
                    val base64 = encodeImageScaled(uri) ?: continue

                    val payload = JSONObject().apply {
                        put("sourceKey", sourceKey)
                        put("name", name)
                        put("mimeType", if (mime.startsWith("image/")) "image/jpeg" else mime)
                        put("dataBase64", base64)
                        put("folder", folder)
                        put("takenAt", dateSec * 1000L)
                    }

                    mainHandler.post {
                        webView.evaluateJavascript(
                            "window.memoraImportMedia && window.memoraImportMedia(${payload});",
                            null
                        )
                    }
                }
            }
        }
    }

    private fun encodeImageScaled(uri: Uri, maxDim: Int = 1800): String? {
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null

            var sample = 1
            while (bounds.outWidth / sample > maxDim || bounds.outHeight / sample > maxDim) {
                sample *= 2
            }
            val opts = BitmapFactory.Options().apply { inSampleSize = sample }
            val bitmap = contentResolver.openInputStream(uri)?.use {
                BitmapFactory.decodeStream(it, null, opts)
            } ?: return null

            val out = ByteArrayOutputStream()
            bitmap.compress(Bitmap.CompressFormat.JPEG, 88, out)
            bitmap.recycle()
            Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        } catch (_: Exception) {
            null
        }
    }

    inner class MemoraJsBridge {
        @JavascriptInterface
        fun onMediaReady() {
            webBridgeReady = true
            scanAndQueueNewImages()
        }

        @JavascriptInterface
        fun onMediaImported(sourceKey: String, ok: Boolean) {
            if (!ok || sourceKey.isBlank()) return
            val existing = prefs.getStringSet("synced_ids", emptySet())?.toMutableSet() ?: mutableSetOf()
            existing.add(sourceKey)
            prefs.edit().putStringSet("synced_ids", existing).apply()
        }
    }

    override fun onResume() {
        super.onResume()
        scanAndQueueNewImages()
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (webView.canGoBack()) {
            webView.goBack()
        } else {
            super.onBackPressed()
        }
    }

    override fun onDestroy() {
        mediaObserver?.let { contentResolver.unregisterContentObserver(it) }
        ioExecutor.shutdown()
        super.onDestroy()
    }
}
