package com.aondoaver.memora

import android.Manifest
import android.annotation.SuppressLint
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentUris
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.res.AssetFileDescriptor
import android.content.res.ColorStateList
import android.content.res.Configuration
import android.database.ContentObserver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.util.Base64
import android.util.Size
import android.view.Gravity
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.io.PrintWriter
import java.io.StringWriter
import java.util.UUID
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.Executors

class MainActivity : AppCompatActivity() {

    private var rootContainer: FrameLayout? = null
    private var webView: WebView? = null
    private var splashOverlay: LinearLayout? = null
    private var splashStatusText: TextView? = null
    private var offlineOverlay: LinearLayout? = null
    private var wakeRetryRunnable: Runnable? = null
    private var slowHintRunnable: Runnable? = null
    private var verySlowHintRunnable: Runnable? = null
    private var appReady = false
    private var wakeAttempts = 0
    private var domCheckAttempts = 0
    private var mediaPermissionTriggered = false

    private var filePathCallback: ValueCallback<Array<Uri>>? = null
    private var mediaObserver: ContentObserver? = null
    private var videoObserver: ContentObserver? = null
    private val ioExecutor = Executors.newSingleThreadExecutor()
    private val mainHandler = Handler(Looper.getMainLooper())
    private val pendingSharedUris = ConcurrentLinkedQueue<Uri>()

    @Volatile
    private var webBridgeReady = false

    @Volatile
    private var authBridgeReady = false

    @Volatile
    private var isAppInForeground = false

    @Volatile
    private var pendingAuthTokensJson: String? = null

    @Volatile
    private var pendingOpenTab: String? = null

    private val appHost = "memora-k4ft.onrender.com"
    private val appUrl = "https://$appHost"
    private val videoStreamPrefix = "/__memora_media__/video/"
    private val prefs by lazy { getSharedPreferences("memora_auto_save", Context.MODE_PRIVATE) }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) {
        if (!isAutoSaveEnabled()) return@registerForActivityResult
        if (hasAnyImagePermission()) {
            startMediaWatcher()
            scanAndQueueNewImages()
        }
        if (hasAnyVideoPermission()) {
            startVideoWatcher()
            scanAndQueueVideos()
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

    private val notificationPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            MemoraNotifications.ensureChannels(this)
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        installCrashRecorder()
        super.onCreate(savedInstanceState)
        MemoraNotifications.ensureChannels(this)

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

            // Show normal Android status and navigation bars with clean inset padding
            runCatching {
                WindowCompat.setDecorFitsSystemWindows(window, false)
                ViewCompat.setOnApplyWindowInsetsListener(container) { view, insets ->
                    val bars = insets.getInsets(
                        WindowInsetsCompat.Type.systemBars() or
                            WindowInsetsCompat.Type.displayCutout() or
                            WindowInsetsCompat.Type.ime()
                    )
                    view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
                    insets
                }
                applyNormalSystemBars(container, isDark)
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
        val splash = buildSplashOverlay(isDark, bgColor)
        val offline = buildOfflineOverlay(isDark)

        webView = wv
        splashOverlay = splash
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
            splash,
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
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val uri = request?.url ?: return super.shouldInterceptRequest(view, request)
                val host = uri.host?.lowercase() ?: ""
                val path = uri.encodedPath ?: ""
                if (uri.scheme == "https" && host == appHost && path.startsWith(videoStreamPrefix)) {
                    val mediaId = path.removePrefix(videoStreamPrefix).toLongOrNull()
                    if (mediaId != null && mediaId > 0L) {
                        return serveLocalVideo(mediaId, request)
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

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
                if (appReady) {
                    offlineOverlay?.visibility = View.GONE
                    webView?.visibility = View.VISIBLE
                    return
                }
                checkAppReady(view)
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                super.onReceivedError(view, request, error)
                if (request?.isForMainFrame == true) {
                    cancelSplashTimers()
                    webBridgeReady = false
                    splashOverlay?.visibility = View.GONE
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
        startSplashTimers()
        wv.loadUrl(appUrl)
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
        val tab = intent.getStringExtra(MemoraNotifications.EXTRA_OPEN_TAB)
        if (!tab.isNullOrBlank()) {
            intent.removeExtra(MemoraNotifications.EXTRA_OPEN_TAB)
            pendingOpenTab = tab
            flushPendingOpenTab()
        }
        handleShareIntent(intent)
    }

    private fun flushPendingOpenTab() {
        if (!webBridgeReady) return
        val tab = pendingOpenTab ?: return
        pendingOpenTab = null
        val safeTab = tab.replace(Regex("[^a-zA-Z0-9_-]"), "")
        if (safeTab.isBlank()) return
        mainHandler.post {
            runCatching {
                webView?.evaluateJavascript(
                    "window.memoraOpenTab && window.memoraOpenTab('$safeTab');",
                    null
                )
            }
        }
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

    private fun dp(value: Int): Int {
        return (value * resources.displayMetrics.density).toInt()
    }

    private fun buildSplashOverlay(isDark: Boolean, bgColor: Int): LinearLayout {
        val textColor = Color.parseColor(if (isDark) "#F3F4F6" else "#111114")
        val subColor = Color.parseColor(if (isDark) "#9CA3AF" else "#6B7280")
        val brandBlue = Color.parseColor("#2563EB")

        val statusView = TextView(this).apply {
            text = "Opening Memora..."
            textSize = 13f
            setTextColor(subColor)
            gravity = Gravity.CENTER
            setPadding(0, dp(14), 0, 0)
        }
        splashStatusText = statusView

        val iconFrame = FrameLayout(this).apply {
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(18).toFloat()
                setColor(Color.TRANSPARENT)
            }
            clipToOutline = true
            addView(
                ImageView(context).apply {
                    setImageResource(R.mipmap.ic_launcher)
                    scaleType = ImageView.ScaleType.CENTER_CROP
                },
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT,
                    FrameLayout.LayoutParams.MATCH_PARENT
                )
            )
        }

        val progress = ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal).apply {
            isIndeterminate = true
            indeterminateTintList = ColorStateList.valueOf(brandBlue)
        }

        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            visibility = View.VISIBLE
            isClickable = true
            isFocusable = true
            setBackgroundColor(bgColor)
            setPadding(dp(32), dp(32), dp(32), dp(32))

            addView(
                iconFrame,
                LinearLayout.LayoutParams(dp(76), dp(76)).apply {
                    bottomMargin = dp(18)
                }
            )
            addView(TextView(context).apply {
                text = "Memora"
                textSize = 24f
                setTypeface(typeface, Typeface.BOLD)
                setTextColor(textColor)
                gravity = Gravity.CENTER
            })
            addView(
                progress,
                LinearLayout.LayoutParams(dp(140), LinearLayout.LayoutParams.WRAP_CONTENT).apply {
                    topMargin = dp(24)
                }
            )
            addView(statusView)
        }
    }

    private fun startSplashTimers() {
        cancelSplashTimers()
        val hint1 = Runnable {
            if (!appReady && !isFinishing && !isDestroyed) {
                splashStatusText?.text = "Waking up Memora, just a moment..."
            }
        }
        val hint2 = Runnable {
            if (!appReady && !isFinishing && !isDestroyed) {
                splashStatusText?.text = "Almost ready — thanks for waiting..."
            }
        }
        slowHintRunnable = hint1
        verySlowHintRunnable = hint2
        mainHandler.postDelayed(hint1, 4_000L)
        mainHandler.postDelayed(hint2, 15_000L)
    }

    private fun cancelSplashTimers() {
        wakeRetryRunnable?.let { mainHandler.removeCallbacks(it) }
        slowHintRunnable?.let { mainHandler.removeCallbacks(it) }
        verySlowHintRunnable?.let { mainHandler.removeCallbacks(it) }
        wakeRetryRunnable = null
        slowHintRunnable = null
        verySlowHintRunnable = null
    }

    private fun scheduleWakeRetry(delayMs: Long) {
        wakeRetryRunnable?.let { mainHandler.removeCallbacks(it) }
        if (wakeAttempts >= 24) {
            cancelSplashTimers()
            splashOverlay?.visibility = View.GONE
            webView?.visibility = View.GONE
            offlineOverlay?.visibility = View.VISIBLE
            return
        }
        val retry = Runnable {
            if (appReady || isFinishing || isDestroyed) return@Runnable
            wakeAttempts += 1
            domCheckAttempts = 0
            webView?.loadUrl(appUrl)
        }
        wakeRetryRunnable = retry
        mainHandler.postDelayed(retry, delayMs)
    }

    private fun checkAppReady(view: WebView?) {
        if (appReady || view == null || isFinishing || isDestroyed) return
        val probeJs = """
            (function() {
              try {
                var title = (document.title || '').toLowerCase();
                var txt = (document.body && document.body.innerText) ? document.body.innerText : '';
                var hasWakeText = /APPLICATION LOADING|SERVICE WAKING UP|ALLOCATING COMPUTE RESOURCES|PREPARING INSTANCE FOR INITIALIZATION|INCOMING HTTP REQUEST/i.test(txt) || title.indexOf('render') !== -1;
                var root = document.getElementById('root');
                var hasRoot = Boolean(root && root.children && root.children.length > 0);
                if (hasWakeText && !hasRoot) return 'wake';
                if (hasRoot) return 'ready';
                return 'loading';
              } catch (e) {
                return 'loading';
              }
            })();
        """.trimIndent()

        runCatching {
            view.evaluateJavascript(probeJs) { rawResult ->
                if (appReady || isFinishing || isDestroyed) return@evaluateJavascript
                val result = rawResult?.trim()?.trim('"') ?: "loading"
                when (result) {
                    "ready" -> revealApp()
                    "wake" -> {
                        splashStatusText?.text = "Waking up Memora, just a moment..."
                        scheduleWakeRetry(3_500L)
                    }
                    else -> {
                        domCheckAttempts += 1
                        if (domCheckAttempts >= 16) {
                            scheduleWakeRetry(2_500L)
                        } else {
                            wakeRetryRunnable?.let { mainHandler.removeCallbacks(it) }
                            val recheck = Runnable { checkAppReady(view) }
                            wakeRetryRunnable = recheck
                            mainHandler.postDelayed(recheck, 450L)
                        }
                    }
                }
            }
        }.onFailure {
            scheduleWakeRetry(3_000L)
        }
    }

    private fun revealApp() {
        if (appReady) return
        appReady = true
        cancelSplashTimers()
        offlineOverlay?.visibility = View.GONE
        webView?.visibility = View.VISIBLE
        val splash = splashOverlay
        if (splash != null && splash.visibility == View.VISIBLE) {
            splash.animate()
                .alpha(0f)
                .setDuration(220L)
                .withEndAction {
                    splash.visibility = View.GONE
                    splash.alpha = 1f
                }
                .start()
        }
        if (!mediaPermissionTriggered) {
            mediaPermissionTriggered = true
            mainHandler.postDelayed({
                if (!isFinishing && !isDestroyed) {
                    runCatching { ensureMediaPermission() }
                }
            }, 600L)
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
                    appReady = false
                    wakeAttempts = 0
                    domCheckAttempts = 0
                    offlineOverlay?.visibility = View.GONE
                    splashStatusText?.text = "Opening Memora..."
                    splashOverlay?.alpha = 1f
                    splashOverlay?.visibility = View.VISIBLE
                    webView?.visibility = View.VISIBLE
                    startSplashTimers()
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

    private fun requiredMediaPermissions(): Array<String> {
        return when {
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE -> arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
            )
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO
            )
            else -> arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }
    }

    private fun hasAnyImagePermission(): Boolean {
        val primaryPerm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_IMAGES
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
        if (ContextCompat.checkSelfPermission(this, primaryPerm) == PackageManager.PERMISSION_GRANTED) {
            return true
        }
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            false
        }
    }

    private fun hasAnyVideoPermission(): Boolean {
        val primaryPerm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_VIDEO
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
        if (ContextCompat.checkSelfPermission(this, primaryPerm) == PackageManager.PERMISSION_GRANTED) {
            return true
        }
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
        if (!isAutoSaveEnabled()) return
        val imgOk = hasAnyImagePermission()
        val vidOk = hasAnyVideoPermission()
        if (imgOk) {
            startMediaWatcher()
            scanAndQueueNewImages()
        }
        if (vidOk) {
            startVideoWatcher()
            scanAndQueueVideos()
        }
        val missing = requiredMediaPermissions().filter { perm ->
            ContextCompat.checkSelfPermission(this, perm) != PackageManager.PERMISSION_GRANTED
        }
        val shouldRequestFull = missing.any {
            it == Manifest.permission.READ_MEDIA_IMAGES ||
                it == Manifest.permission.READ_MEDIA_VIDEO ||
                it == Manifest.permission.READ_EXTERNAL_STORAGE
        }
        if (!imgOk || !vidOk || (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && shouldRequestFull)) {
            if (missing.isNotEmpty() && !(imgOk && vidOk)) {
                runCatching { permissionLauncher.launch(requiredMediaPermissions()) }
            }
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

    private fun startVideoWatcher() {
        if (videoObserver != null) return
        runCatching {
            val observer = object : ContentObserver(mainHandler) {
                override fun onChange(selfChange: Boolean) {
                    scanAndQueueVideos()
                }
            }
            contentResolver.registerContentObserver(
                MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                true,
                observer
            )
            videoObserver = observer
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

    private fun resolveVideoFolder(relativePath: String, displayName: String): String {
        val lowerPath = relativePath.lowercase()
        val lowerName = displayName.lowercase()
        return when {
            lowerPath.contains("screen") || lowerName.startsWith("screen") -> "screen recordings"
            lowerPath.contains("whatsapp") -> "whatsapp"
            lowerPath.contains("download") -> "downloads"
            lowerPath.contains("camera") || lowerPath.contains("dcim") -> "camera"
            lowerPath.contains("movies") -> "movies"
            else -> "videos"
        }
    }

    private fun isHiddenOrTrashed(relativePath: String, displayName: String): Boolean {
        val lowerPath = relativePath.lowercase()
        val lowerName = displayName.lowercase()
        return lowerName.startsWith(".") ||
            lowerPath.contains(".trash") ||
            lowerPath.contains(".cache") ||
            lowerPath.contains("/cache/")
    }

    private fun serveLocalVideo(mediaId: Long, request: WebResourceRequest): WebResourceResponse? {
        return try {
            val uri = ContentUris.withAppendedId(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, mediaId)
            val mimeType = contentResolver.getType(uri)?.takeIf { it.startsWith("video/") } ?: "video/mp4"
            val afd = contentResolver.openAssetFileDescriptor(uri, "r") ?: return null
            val totalLength = afd.length
            val rangeHeader = request.requestHeaders?.entries
                ?.firstOrNull { it.key.equals("range", ignoreCase = true) }
                ?.value

            val headers = mutableMapOf(
                "Accept-Ranges" to "bytes",
                "Cache-Control" to "private, max-age=3600"
            )

            if (rangeHeader != null && totalLength > 0L) {
                val match = Regex("bytes=(\\d*)-(\\d*)").find(rangeHeader.trim())
                if (match != null) {
                    val startStr = match.groupValues[1]
                    val endStr = match.groupValues[2]
                    val start = startStr.toLongOrNull() ?: 0L
                    val rawEnd = endStr.toLongOrNull() ?: (totalLength - 1L)
                    if (start in 0 until totalLength) {
                        val end = rawEnd.coerceAtLeast(start).coerceAtMost(totalLength - 1L)
                        val contentLength = end - start + 1L
                        val rawStream = afd.createInputStream()
                        skipFully(rawStream, start)
                        headers["Content-Range"] = "bytes $start-$end/$totalLength"
                        headers["Content-Length"] = contentLength.toString()
                        return WebResourceResponse(
                            mimeType,
                            null,
                            206,
                            "Partial Content",
                            headers,
                            BoundedAfdInputStream(rawStream, afd, contentLength)
                        )
                    }
                }
            }

            val rawStream = afd.createInputStream()
            if (totalLength > 0L) {
                headers["Content-Length"] = totalLength.toString()
            }
            WebResourceResponse(
                mimeType,
                null,
                200,
                "OK",
                headers,
                BoundedAfdInputStream(rawStream, afd, if (totalLength > 0L) totalLength else Long.MAX_VALUE)
            )
        } catch (_: Throwable) {
            null
        }
    }

    private fun skipFully(stream: InputStream, bytesToSkip: Long) {
        var remaining = bytesToSkip
        val scratch = ByteArray(8192)
        while (remaining > 0L) {
            val skipped = stream.skip(remaining)
            if (skipped > 0L) {
                remaining -= skipped
            } else {
                val read = stream.read(scratch, 0, remaining.coerceAtMost(scratch.size.toLong()).toInt())
                if (read <= 0) break
                remaining -= read.toLong()
            }
        }
    }

    private class BoundedAfdInputStream(
        private val delegate: InputStream,
        private val afd: AssetFileDescriptor,
        private var remaining: Long
    ) : InputStream() {
        override fun read(): Int {
            if (remaining <= 0L) return -1
            val b = delegate.read()
            if (b != -1) remaining -= 1L
            return b
        }

        override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
            if (remaining <= 0L) return -1
            val toRead = length.toLong().coerceAtMost(remaining).toInt()
            val count = delegate.read(buffer, offset, toRead)
            if (count > 0) remaining -= count.toLong()
            return count
        }

        override fun close() {
            runCatching { delegate.close() }
            runCatching { afd.close() }
        }
    }

    private fun isNightMode(): Boolean {
        return (resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES
    }

    private fun applyNormalSystemBars(target: View? = rootContainer, isDark: Boolean = isNightMode()) {
        runCatching {
            val barColor = Color.parseColor(if (isDark) "#0B0D12" else "#F7F7F8")
            @Suppress("DEPRECATION")
            window.statusBarColor = barColor
            @Suppress("DEPRECATION")
            window.navigationBarColor = barColor
            val view = target ?: window.decorView
            WindowInsetsControllerCompat(window, view).apply {
                isAppearanceLightStatusBars = !isDark
                isAppearanceLightNavigationBars = !isDark
                show(WindowInsetsCompat.Type.systemBars())
            }
        }
    }

    private fun isAutoSaveEnabled(): Boolean {
        return prefs.getBoolean("auto_save_enabled", true)
    }

    private fun scanAndQueueNewImages() {
        if (!isAutoSaveEnabled() || !webBridgeReady || !hasAnyImagePermission()) return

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

    private fun scanAndQueueVideos() {
        if (!isAutoSaveEnabled() || !webBridgeReady || !hasAnyVideoPermission()) return

        runCatching {
            ioExecutor.execute {
                runCatching {
                    val synced = prefs.getStringSet("synced_video_ids", emptySet())?.toSet() ?: emptySet()
                    val cutoffSec = prefs.getLong("video_baseline_sec", 0L)
                    val isInitialScan = cutoffSec == 0L
                    val scanStartSec = System.currentTimeMillis() / 1000L

                    val projection = buildList {
                        add(MediaStore.Video.Media._ID)
                        add(MediaStore.Video.Media.DISPLAY_NAME)
                        add(MediaStore.Video.Media.MIME_TYPE)
                        add(MediaStore.Video.Media.DATE_ADDED)
                        add(MediaStore.Video.Media.SIZE)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            add(MediaStore.Video.Media.RELATIVE_PATH)
                            add(MediaStore.Video.Media.DURATION)
                            add(MediaStore.MediaColumns.IS_PENDING)
                        }
                    }.toTypedArray()

                    val selection = if (isInitialScan) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            "${MediaStore.Video.Media.SIZE} > 0 AND ${MediaStore.MediaColumns.IS_PENDING} = 0"
                        } else {
                            "${MediaStore.Video.Media.SIZE} > 0"
                        }
                    } else {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            "${MediaStore.Video.Media.DATE_ADDED} >= ? AND ${MediaStore.Video.Media.SIZE} > 0 AND ${MediaStore.MediaColumns.IS_PENDING} = 0"
                        } else {
                            "${MediaStore.Video.Media.DATE_ADDED} >= ? AND ${MediaStore.Video.Media.SIZE} > 0"
                        }
                    }
                    val selectionArgs = if (isInitialScan) null else arrayOf(cutoffSec.toString())
                    val sortOrder = if (isInitialScan) {
                        "${MediaStore.Video.Media.DATE_ADDED} DESC"
                    } else {
                        "${MediaStore.Video.Media.DATE_ADDED} ASC"
                    }
                    val maxItems = if (isInitialScan) 40 else 25

                    contentResolver.query(
                        MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                        projection,
                        selection,
                        selectionArgs,
                        sortOrder
                    )?.use { cursor ->
                        val idCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media._ID)
                        val nameCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DISPLAY_NAME)
                        val mimeCol = cursor.getColumnIndex(MediaStore.Video.Media.MIME_TYPE)
                        val dateCol = cursor.getColumnIndexOrThrow(MediaStore.Video.Media.DATE_ADDED)
                        val sizeCol = cursor.getColumnIndex(MediaStore.Video.Media.SIZE)
                        val relCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            cursor.getColumnIndex(MediaStore.Video.Media.RELATIVE_PATH)
                        } else -1
                        val durCol = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            cursor.getColumnIndex(MediaStore.Video.Media.DURATION)
                        } else -1

                        var count = 0
                        while (cursor.moveToNext() && count < maxItems) {
                            val mediaId = cursor.getLong(idCol)
                            val sourceKey = "msv-$mediaId"
                            if (synced.contains(sourceKey)) continue

                            val name = cursor.getString(nameCol) ?: "video-$mediaId.mp4"
                            val relPath = if (relCol >= 0) cursor.getString(relCol) ?: "" else ""
                            if (isHiddenOrTrashed(relPath, name)) continue

                            val mimeType = (if (mimeCol >= 0) cursor.getString(mimeCol) else null)
                                ?.takeIf { it.startsWith("video/") } ?: "video/mp4"
                            val dateSec = cursor.getLong(dateCol)
                            val fileSize = if (sizeCol >= 0) cursor.getLong(sizeCol) else 0L
                            val durationMsFromStore = if (durCol >= 0) cursor.getLong(durCol) else 0L
                            val uri = ContentUris.withAppendedId(
                                MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                                mediaId
                            )

                            val meta = extractVideoPosterAndMeta(uri, durationMsFromStore) ?: continue
                            val folder = resolveVideoFolder(relPath, name)
                            val payload = JSONObject().apply {
                                put("sourceKey", sourceKey)
                                put("mediaId", mediaId)
                                put("name", name)
                                put("mimeType", mimeType)
                                put("streamUrl", "$appUrl$videoStreamPrefix$mediaId")
                                put("posterBase64", meta.posterBase64)
                                put("width", meta.width)
                                put("height", meta.height)
                                put("durationSec", meta.durationMs / 1000.0)
                                put("fileSize", fileSize)
                                put("folder", folder)
                                put("takenAt", if (dateSec > 0L) dateSec * 1000L else System.currentTimeMillis())
                                put("isNew", !isInitialScan)
                            }
                            mainHandler.post {
                                runCatching {
                                    webView?.evaluateJavascript(
                                        "window.memoraImportVideo && window.memoraImportVideo($payload);",
                                        null
                                    )
                                }
                            }
                            count += 1
                        }
                    }

                    if (isInitialScan) {
                        prefs.edit().putLong("video_baseline_sec", scanStartSec).apply()
                    }
                }
            }
        }
    }

    private data class VideoPosterMeta(
        val posterBase64: String,
        val width: Int,
        val height: Int,
        val durationMs: Long
    )

    private fun extractVideoPosterAndMeta(
        uri: Uri,
        durationMsHint: Long,
        maxDim: Int = 640
    ): VideoPosterMeta? {
        var width = 640
        var height = 360
        var durationMs = durationMsHint.coerceAtLeast(0L)
        var bitmap: Bitmap? = null

        val retriever = MediaMetadataRetriever()
        try {
            retriever.setDataSource(this, uri)
            val rawW = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
            val rawH = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
            val rot = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
            if (rawW > 0 && rawH > 0) {
                if (rot == 90 || rot == 270) {
                    width = rawH
                    height = rawW
                } else {
                    width = rawW
                    height = rawH
                }
            }
            if (durationMs <= 0L) {
                durationMs = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            }
            val frameTimeUs = if (durationMs > 600L) (durationMs * 100L).coerceAtMost(500_000L) else 0L
            bitmap = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
                runCatching {
                    retriever.getScaledFrameAtTime(
                        frameTimeUs,
                        MediaMetadataRetriever.OPTION_CLOSEST_SYNC,
                        maxDim,
                        maxDim
                    )
                }.getOrNull()
            } else {
                runCatching {
                    retriever.getFrameAtTime(frameTimeUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                }.getOrNull()
            }
        } catch (_: Throwable) {
            // Fall through to ContentResolver thumbnail fallback
        } finally {
            runCatching { retriever.release() }
        }

        if (bitmap == null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            bitmap = runCatching { contentResolver.loadThumbnail(uri, Size(maxDim, maxDim), null) }.getOrNull()
        }
        val frame = bitmap ?: return null

        return try {
            val scaled = if (frame.width > maxDim || frame.height > maxDim) {
                val ratio = maxDim.toFloat() / maxOf(frame.width, frame.height).toFloat()
                val sw = (frame.width * ratio).toInt().coerceAtLeast(1)
                val sh = (frame.height * ratio).toInt().coerceAtLeast(1)
                val s = Bitmap.createScaledBitmap(frame, sw, sh, true)
                if (s != frame) frame.recycle()
                s
            } else {
                frame
            }
            if (width <= 0 || height <= 0) {
                width = scaled.width
                height = scaled.height
            }
            val out = ByteArrayOutputStream()
            scaled.compress(Bitmap.CompressFormat.JPEG, 78, out)
            scaled.recycle()
            VideoPosterMeta(
                posterBase64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP),
                width = width,
                height = height,
                durationMs = durationMs
            )
        } catch (_: Throwable) {
            runCatching { frame.recycle() }
            null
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
            flushPendingOpenTab()
            flushPendingSharedUris()
            scanAndQueueNewImages()
            scanAndQueueVideos()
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

        @JavascriptInterface
        fun setAutoSaveEnabled(enabled: Boolean) {
            prefs.edit().putBoolean("auto_save_enabled", enabled).apply()
            if (enabled) {
                mainHandler.post {
                    runCatching { ensureMediaPermission() }
                }
            }
        }

        @JavascriptInterface
        fun onVideoImported(sourceKey: String, ok: Boolean) {
            if (!ok || !sourceKey.startsWith("msv-")) return
            runCatching {
                val existing = prefs.getStringSet("synced_video_ids", emptySet())?.toMutableSet() ?: mutableSetOf()
                existing.add(sourceKey)
                prefs.edit().putStringSet("synced_video_ids", existing).apply()
            }
        }

        @JavascriptInterface
        fun getNotificationPermissionStatus(): String {
            return if (MemoraNotifications.hasPermission(this@MainActivity)) "granted" else "default"
        }

        @JavascriptInterface
        fun requestNotificationPermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                if (!MemoraNotifications.hasPermission(this@MainActivity)) {
                    mainHandler.post {
                        runCatching {
                            notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        }
                    }
                }
            }
        }

        @JavascriptInterface
        fun showNotification(
            title: String,
            body: String,
            channel: String,
            onlyWhenBackground: Boolean,
            targetTab: String
        ) {
            // Strictly skip AI reply alerts when the user is actively viewing Memora.
            if (onlyWhenBackground && isAppInForeground) return
            val channelId = if (channel == "pro") {
                MemoraNotifications.CHANNEL_PRO_TIPS
            } else {
                MemoraNotifications.CHANNEL_ACTIVITY
            }
            MemoraNotifications.show(
                context = this@MainActivity,
                channelId = channelId,
                title = title,
                body = body,
                targetTab = targetTab
            )
        }

        @JavascriptInterface
        fun syncProReminder(enabled: Boolean, isPro: Boolean) {
            MemoraNotifications.syncProReminder(this@MainActivity, enabled, isPro)
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) {
            applyNormalSystemBars()
        }
    }

    override fun onPause() {
        isAppInForeground = false
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        isAppInForeground = true
        applyNormalSystemBars()
        flushPendingAuthTokens()
        flushPendingOpenTab()
        flushPendingSharedUris()
        scanAndQueueNewImages()
        scanAndQueueVideos()
    }

    override fun onDestroy() {
        runCatching {
            cancelSplashTimers()
            mediaObserver?.let { contentResolver.unregisterContentObserver(it) }
            videoObserver?.let { contentResolver.unregisterContentObserver(it) }
            ioExecutor.shutdown()
        }
        super.onDestroy()
    }
}
