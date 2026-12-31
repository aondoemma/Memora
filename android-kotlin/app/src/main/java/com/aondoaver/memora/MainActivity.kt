package com.aondoaver.memora

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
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
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.PrintWriter
import java.io.StringWriter
import java.util.UUID
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private var rootContainer: FrameLayout? = null
    private var webView: WebView? = null
    private var offlineOverlay: LinearLayout? = null

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var mediaObserver: ContentObserver? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val pendingSharedUris = ConcurrentLinkedQueue<Uri>()

    @Volatile
    private var webBridgeReady = false

    @Volatile
    private var authBridgeReady = false

    @Volatile
    private var pendingAuthTokensJson: String? = null

    private val appHost = "memora-k4ft.onrender.com"
    private val appUrl = "https://$appHost"
    private val prefs by lazy { getSharedPreferences("memora_auto_save", Context.MODE_PRIVATE) }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted || hasAnyMediaPermission()) {
            startMediaWatcher()
            scanAndQueueNewImages()
        }
    }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.GetMultipleContents()
    ) { uris ->
        runCatching {
            filePathCallback?.onReceiveValue(uris.toTypedArray())
        }
        filePathCallback = null
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        installCrashRecorder()
        super.onCreate(savedInstanceState)

        val isDark = (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
        val bgColor = Color.parseColor(if (isDark) "#0B0D12" else "#F7F7F8")

        // If the previous run crashed unexpectedly, show the exact reason cleanly
        val lastCrash = prefs.getString("last_crash", null)
        if (!lastCrash.isNullOrBlank()) {
            prefs.edit().remove("last_crash").apply()
            showErrorScreen("Memora stopped unexpectedly", lastCrash, isDark, canContinue = true)
            return
        }

        try {
            val container = FrameLayout(this).apply {
                setBackgroundColor(bgColor)
            }
            rootContainer = container
            setContentView(container)

            // Apply system bar padding & icon contrast safely AFTER setContentView
            runCatching {
                ViewCompat.setOnApplyWindowInsetsListener(container) { view, insets ->
                    val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars())
                    view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                    insets
                }
                WindowInsetsControllerCompat(window, container).apply {
                    isAppearanceLightStatusBars = !isDark
                    isAppearanceLightNavigationBars = !isDark
                }
            }

            initWebApp(container, isDark, bgColor)
        } catch (t: Throwable) {
            showErrorScreen(
                "Could not start Memora",
                formatThrowable(t),
                isDark,
                canContinue = false
            )
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun initWebApp(container: FrameLayout, isDark: Boolean, bgColor: Int) {
        val wv = WebView(this).apply {
            setBackgroundColor(bgColor)
        }
        val offline = buildOfflineOverlay(isDark)

        webView = wv
        offlineOverlay = offline

        container.removeAllViews()
        container.addView(
            wv,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )
        container.addView(
            offline,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        wv.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            @Suppress("DEPRECATION")
            databaseEnabled = true
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
        }

        wv.addJavascriptInterface(MemoraJsBridge(), "MemoraNative")

        wv.webViewClient = object : WebViewClient() {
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
                    runCatching { startActivity(Intent(Intent.ACTION_VIEW, uri)) }
                    return true
                }
                return false
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                offlineOverlay?.visibility = View.GONE
                webView?.visibility = View.VISIBLE
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    webBridgeReady = false
                    webView?.visibility = View.GONE
                    offlineOverlay?.visibility = View.VISIBLE
                }
            }
        }

        wv.webChromeClient = object : WebChromeClient() {
            override fun onShowFileChooser(
                view: WebView?,
                callback: ValueCallback<Array<Uri>>?,
                params: FileChooserParams?
            ): Boolean {
                return try {
                    filePathCallback?.onReceiveValue(null)
                    filePathCallback = callback
                    fileChooserLauncher.launch("*/*")
                    true
                } catch (_: Throwable) {
                    filePathCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                val currentWeb = webView
                if (currentWeb != null && currentWeb.canGoBack()) {
                    currentWeb.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        runCatching { handleIncomingIntent(intent) }
        wv.loadUrl(appUrl)

        // Delay permission request briefly so WebView renders first cleanly
        container.postDelayed({
            if (!isFinishing && !isDestroyed) {
                runCatching { ensureMediaPermission() }
            }
        }, 700)
    }

    private fun installCrashRecorder() {
        val previous = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, throwable ->
            runCatching {
                prefs.edit().putString("last_crash", formatThrowable(throwable).take(3000)).commit()
            }
            previous?.uncaughtException(thread, throwable)
        }
    }

    private fun formatThrowable(t: Throwable): String {
        val sw = StringWriter()
        t.printStackTrace(PrintWriter(sw))
        return sw.toString()
    }

    private fun showErrorScreen(
        title: String,
        details: String,
        isDark: Boolean,
        canContinue: Boolean
    ) {
        val bgColor = Color.parseColor(if (isDark) "#0B0D12" else "#F7F7F8")
        val textColor = Color.parseColor(if (isDark) "#F3F4F6" else "#111114")
        val subColor = Color.parseColor(if (isDark) "#9CA3AF" else "#4B5563")

        val layout = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(48, 96, 48, 64)
            setBackgroundColor(bgColor)

            addView(TextView(context).apply {
                text = title
                textSize = 20f
                setTextColor(textColor)
            })
            addView(TextView(context).apply {
                text = "Tap Copy Error and send it so we can fix it right away."
                textSize = 13f
                setTextColor(subColor)
                setPadding(0, 12, 0, 24)
            })
            addView(LinearLayout(context).apply {
                orientation = LinearLayout.HORIZONTAL
                addView(Button(context).apply {
                    text = "Copy Error"
                    setBackgroundColor(Color.parseColor("#2563EB"))
                    setTextColor(Color.WHITE)
                    setOnClickListener {
                        val cm = getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
                        cm?.setPrimaryClip(ClipData.newPlainText("Memora Error", details))
                        Toast.makeText(context, "Error copied", Toast.LENGTH_SHORT).show()
                    }
                })
                if (canContinue) {
                    addView(Button(context).apply {
                        text = "Open Memora"
                        setOnClickListener {
                            recreate()
                        }
                    })
                }
            })
            addView(ScrollView(context).apply {
                setPadding(0, 28, 0, 0)
                addView(TextView(context).apply {
                    text = details
                    textSize = 11f
                    setTextColor(subColor)
                    setTextIsSelectable(true)
                })
            })
        }
        setContentView(layout)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        runCatching { handleIncomingIntent(intent) }
        flushPendingAuthTokens()
        flushPendingSharedUris()
    }

    private fun handleIncomingIntent(intent: Intent?) {
        if (intent == null) return
        val data = intent.data
        if (intent.action == Intent.ACTION_VIEW && data != null && data.scheme == "memora" && data.host == "auth") {
            val state = data.getQueryParameter("state") ?: ""
            val expectedState = prefs.getString("pending_auth_state", null)
            // Always verify the one-time nonce before accepting credentials
            if (expectedState.isNullOrBlank() || state != expectedState) {
                return
            }
            prefs.edit().remove("pending_auth_state").apply()

            val idToken = data.getQueryParameter("idToken") ?: ""
            val accessToken = data.getQueryParameter("accessToken") ?: ""
            if (idToken.isBlank() && accessToken.isBlank()) return

            pendingAuthTokensJson = JSONObject().apply {
                if (idToken.isNotBlank()) put("idToken", idToken)
                if (accessToken.isNotBlank()) put("accessToken", accessToken)
            }.toString()
            flushPendingAuthTokens()
            return
        }
        handleShareIntent(intent)
    }

    private fun flushPendingAuthTokens() {
        if (!authBridgeReady) return
        val json = pendingAuthTokensJson ?: return
        pendingAuthTokensJson = null
        mainHandler.post {
            runCatching {
                webView?.evaluateJavascript(
                    "window.memoraCompleteNativeGoogleAuth && window.memoraCompleteNativeGoogleAuth($json);",
                    null
                )
            }
        }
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
                    offlineOverlay?.visibility = View.GONE
                    webView?.visibility = View.VISIBLE
                    webView?.loadUrl(appUrl)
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
        runCatching {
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
    }

    private fun resolveDisplayName(uri: Uri): String? {
        return try {
            contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
                if (c.moveToFirst()) c.getString(0) else null
            }
        } catch (_: Throwable) {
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

    private fun hasAnyMediaPermission(): Boolean {
        val primary = ContextCompat.checkSelfPermission(this, requiredMediaPermission()) ==
            PackageManager.PERMISSION_GRANTED
        if (primary) return true
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            false
        }
    }

    private fun ensureMediaPermission() {
        if (hasAnyMediaPermission()) {
            startMediaWatcher()
            scanAndQueueNewImages()
        } else {
            runCatching { permissionLauncher.launch(requiredMediaPermission()) }
        }
    }

    private fun startMediaWatcher() {
        if (mediaObserver != null) return
        runCatching {
            val observer = object : ContentObserver(mainHandler) {
                override fun onChange(selfChange: Boolean) {
                    scanAndQueueNewImages()
                }
            }
            contentResolver.registerContentObserver(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                true,
                observer
            )
            mediaObserver = observer
        }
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
        if (!webBridgeReady || !hasAnyMediaPermission()) return

        runCatching {
            ioExecutor.execute {
                runCatching {
                    val synced = prefs.getStringSet("synced_ids", emptySet())?.toSet() ?: emptySet()
                    var cutoffSec = prefs.getLong("baseline_sec", 0L)
                    if (cutoffSec == 0L) {
                        cutoffSec = System.currentTimeMillis() / 1000L
                        prefs.edit().putLong("baseline_sec", cutoffSec).apply()
                        return@runCatching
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

                            val uri = ContentUris.withAppendedId(
                                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                                mediaId
                            )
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
            runCatching {
                webView?.evaluateJavascript(
                    "window.memoraImportMedia && window.memoraImportMedia($payload);",
                    null
                )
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
        } catch (_: Throwable) {
            null
        }
    }

    inner class MemoraJsBridge {
        @JavascriptInterface
        fun startGoogleSignIn() {
            val state = UUID.randomUUID().toString()
            prefs.edit().putString("pending_auth_state", state).apply()
            val authUri = Uri.parse("$appUrl/native-auth").buildUpon()
                .appendQueryParameter("state", state)
                .build()
            mainHandler.post {
                runCatching {
                    val viewIntent = Intent(Intent.ACTION_VIEW, authUri).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    startActivity(viewIntent)
                }
            }
        }

        @JavascriptInterface
        fun onAuthReady() {
            authBridgeReady = true
            flushPendingAuthTokens()
        }

        @JavascriptInterface
        fun onMediaReady() {
            webBridgeReady = true
            flushPendingAuthTokens()
            flushPendingSharedUris()
            scanAndQueueNewImages()
        }

        @JavascriptInterface
        fun onMediaImported(sourceKey: String, ok: Boolean) {
            if (!ok || !sourceKey.startsWith("ms-")) return
            runCatching {
                val existing = prefs.getStringSet("synced_ids", emptySet())?.toMutableSet() ?: mutableSetOf()
                existing.add(sourceKey)
                prefs.edit().putStringSet("synced_ids", existing).apply()
            }
        }
    }

    override fun onResume() {
        super.onResume()
        flushPendingAuthTokens()
        flushPendingSharedUris()
        scanAndQueueNewImages()
    }

    override fun onDestroy() {
        runCatching {
            mediaObserver?.let { contentResolver.unregisterContentObserver(it) }
            ioExecutor.shutdown()
        }
        super.onDestroy()
    }
}
