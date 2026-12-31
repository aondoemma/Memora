package com.aondoaver.memora

import android.Manifest
import android.annotation.SuppressLint
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.Configuration
import android.database.ContentObserver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var offlineOverlay: LinearLayout

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var mediaObserver: ContentObserver? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val pendingSharedUris = ConcurrentLinkedQueue<Uri>()

    @Volatile
    private var webBridgeReady = false

    private val appHost = "memora-k4ft.onrender.com"
    private val appUrl = "https://$appHost"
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

        val isDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
        val bgColor = Color.parseColor(if (isDark) "#0B0D12" else "#F7F7F8")

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(bgColor)
        }

        // Respect Android 15 edge-to-edge system bars so logo and bottom nav never collide
        ViewCompat.setOnApplyWindowInsetsListener(rootContainer) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            insets
        }
        WindowInsetsControllerCompat(window, rootContainer).apply {
            isAppearanceLightStatusBars = !isDark
            isAppearanceLightNavigationBars = !isDark
        }

        webView = WebView(this).apply {
            setBackgroundColor(bgColor)
        }
        offlineOverlay = buildOfflineOverlay(isDark)

        rootContainer.addView(
            webView,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        rootContainer.addView(
            offlineOverlay,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        setContentView(rootContainer)

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
        }

        webView.addJavascriptInterface(MemoraJsBridge(), "MemoraNative")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(
                view: WebView?,
                request: WebResourceRequest?
            ): Boolean {
                val uri = request?.url ?: return false
                val host = uri.host?.lowercase() ?: ""
                if (host == appHost || host.endsWith(".$appHost")) {
                    return false
                }
                if (uri.scheme == "http" || uri.scheme == "https") {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                offlineOverlay.visibility = View.GONE
                webView.visibility = View.VISIBLE
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    webBridgeReady = false
                    webView.visibility = View.GONE
                    offlineOverlay.visibility = View.VISIBLE
                }
            }
        }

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

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        handleShareIntent(intent)
        webView.loadUrl(appUrl)
        ensureMediaPermission()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleShareIntent(intent)
        flushPendingSharedUris()
    }

    private fun buildOfflineOverlay(isDark: Boolean): LinearLayout {
        val textColor = Color.parseColor(if (isDark) "#F3F4F6" else "#111114")
        val subColor = Color.parseColor(if (isDark) "#9CA3AF" else "#6B7280")
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            visibility = View.GONE
            setPadding(64, 64, 64, 64)
            setBackgroundColor(Color.parseColor(if (isDark) "#0B0D12" else "#F7F7F8"))

            addView(TextView(context).apply {
                text = "Can't reach Memora"
                textSize = 20f
                setTextColor(textColor)
                gravity = Gravity.CENTER
            })
            addView(TextView(context).apply {
                text = "Check your internet connection or give the server a moment to wake up."
                textSize = 14f
                setTextColor(subColor)
                gravity = Gravity.CENTER
                setPadding(0, 16, 0, 40)
            })
            addView(Button(context).apply {
                text = "Retry"
                setBackgroundColor(Color.parseColor("#2563EB"))
                setTextColor(Color.WHITE)
                setOnClickListener {
                    offlineOverlay.visibility = View.GONE
                    webView.visibility = View.VISIBLE
                    webView.loadUrl(appUrl)
                }
            })
        }
    }

    private fun handleShareIntent(intent: Intent?) {
        if (intent == null) return
        val type = intent.type ?: return
        if (!type.startsWith("image/")) return

        when (intent.action) {
            Intent.ACTION_SEND -> {
                val uri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(Intent.EXTRA_STREAM)
                }
                if (uri != null) pendingSharedUris.add(uri)
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                val uris: ArrayList<Uri>? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
                }
                uris?.forEach { pendingSharedUris.add(it) }
            }
        }
    }

    private fun flushPendingSharedUris() {
        if (!webBridgeReady || pendingSharedUris.isEmpty()) return
        ioExecutor.execute {
            while (true) {
                val uri = pendingSharedUris.poll() ?: break
                val base64 = encodeImageScaled(uri) ?: continue
                val name = resolveDisplayName(uri) ?: "shared-${System.currentTimeMillis()}.jpg"
                val sourceKey = "share-${uri.hashCode()}-${System.currentTimeMillis()}"
                sendPayloadToWeb(
                    sourceKey = sourceKey,
                    name = name,
                    folder = "shared",
                    takenAtMs = System.currentTimeMillis(),
                    base64 = base64
                )
            }
        }
    }

    private fun resolveDisplayName(uri: Uri): String? {
        return try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        } catch (_: Exception) {
            null
        }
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
            val synced = prefs.getStringSet("synced_ids", emptySet())?.toSet() ?: emptySet()
            var cutoffSec = prefs.getLong("baseline_sec", 0L)
            if (cutoffSec == 0L) {
                cutoffSec = System.currentTimeMillis() / 1000L
                prefs.edit().putLong("baseline_sec", cutoffSec).apply()
                return@execute
            }

            val projection = buildList {
                add(MediaStore.Images.Media._ID)
                add(MediaStore.Images.Media.DISPLAY_NAME)
                add(MediaStore.Images.Media.DATE_ADDED)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    add(MediaStore.Images.Media.RELATIVE_PATH)
                }
            }.toTypedArray()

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
                val dateCol = cursor.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
                val relCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    cursor.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH)
                } else -1

                while (cursor.moveToNext()) {
                    val mediaId = cursor.getLong(idCol)
                    val sourceKey = "ms-$mediaId"
                    if (synced.contains(sourceKey)) continue

                    val name = cursor.getString(nameCol) ?: "image-$mediaId.jpg"
                    val dateSec = cursor.getLong(dateCol)
                    val relPath = if (relCol >= 0) cursor.getString(relCol) ?: "" else ""
                    val folder = isWatchedFolder(relPath, name) ?: continue

                    val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, mediaId)
                    val base64 = encodeImageScaled(uri) ?: continue

                    sendPayloadToWeb(
                        sourceKey = sourceKey,
                        name = name,
                        folder = folder,
                        takenAtMs = dateSec * 1000L,
                        base64 = base64
                    )
                }
            }
        }
    }

    private fun sendPayloadToWeb(
        sourceKey: String,
        name: String,
        folder: String,
        takenAtMs: Long,
        base64: String
    ) {
        val payload = JSONObject().apply {
            put("sourceKey", sourceKey)
            put("name", name)
            put("mimeType", "image/jpeg")
            put("dataBase64", base64)
            put("folder", folder)
            put("takenAt", takenAtMs)
        }
        mainHandler.post {
            webView.evaluateJavascript(
                "window.memoraImportMedia && window.memoraImportMedia($payload);",
                null
            )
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
            flushPendingSharedUris()
            scanAndQueueNewImages()
        }

        @JavascriptInterface
        fun onMediaImported(sourceKey: String, ok: Boolean) {
            if (!ok || !sourceKey.startsWith("ms-")) return
            val existing = prefs.getStringSet("synced_ids", emptySet())?.toMutableSet() ?: mutableSetOf()
            existing.add(sourceKey)
            prefs.edit().putStringSet("synced_ids", existing).apply()
        }
    }

    override fun onResume() {
        super.onResume()
        flushPendingSharedUris()
        scanAndQueueNewImages()
    }

    override fun onDestroy() {
        mediaObserver?.let { contentResolver.unregisterContentObserver(it) }
        ioExecutor.shutdown()
        super.onDestroy()
    }
}
