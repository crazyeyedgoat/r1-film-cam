package net.goatberry.goatos

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.BatteryManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

/**
 * goat_os home screen.
 *
 * A full-screen WebView runs the UI (docs/goatos in the repo). This activity:
 *  - is the Android launcher (HOME intent),
 *  - turns the r1's wheel and side button into UI events (press / hold / wheel),
 *    and also fires the rabbitOS-style events (sideClick, scrollUp...) so r1 creations like film_cam work unchanged,
 *  - gives the UI speech-to-text, a voice, app launching, battery and network state (see GoatBridge),
 *  - never lets the screen fully sleep: Android on the r1 can lose the touchscreen after a screen-off,
 *    so it dims instead.
 */
class MainActivity : Activity() {

    lateinit var web: WebView
    lateinit var bridge: GoatBridge
    lateinit var pocket: PocketScanner       // native barcode scanning for DATAVORE (pocket version)
    private val main = Handler(Looper.getMainLooper())
    private val prefs by lazy { getSharedPreferences("goatos", Context.MODE_PRIVATE) }

    // live UI from GitHub Pages, with the copy bundled in the APK as the fallback
    private val remoteUi get() = prefs.getString("ui_url", DEFAULT_UI) ?: DEFAULT_UI
    private val bundledUi = "https://appassets.androidplatform.net/assets/ui/index.html"
    private var usingBundled = false

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        // goat_os is the only face the r1 has: draw over Android's lock screen and wake straight into it
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        (getSystemService(Context.KEYGUARD_SERVICE) as android.app.KeyguardManager).requestDismissKeyguard(this, null)
        hideSystemBars()
        GoatAdmin.lockDown(this)
        // straight after boot the G1 isn't unlocked yet (its storage is still sealed), so the WebView can't start.
        // show goat_os's own waiting screen instead of Android's "Device is starting", and come back when it is.
        if (!(getSystemService(Context.USER_SERVICE) as android.os.UserManager).isUserUnlocked) { waitForUnlock(); return }

        val loader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web = WebView(this)
        bridge = GoatBridge(this)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            loadWithOverviewMode = true
            useWideViewPort = false
            textZoom = 100
            // our https pages (goat_os, film_cam) talk to the film lab and Kuro over plain http on home wifi
            mixedContentMode = android.webkit.WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
        }
        web.setBackgroundColor(0xFF030504.toInt())
        web.isVerticalScrollBarEnabled = false
        web.addJavascriptInterface(bridge, "GoatNative")
        android.webkit.CookieManager.getInstance().apply { setAcceptCookie(true); setAcceptThirdPartyCookies(web, true) }   // claude.ai sign-in
        web.webChromeClient = object : WebChromeClient() {
            // camera + mic for film_cam and voice, only for our own pages
            override fun onPermissionRequest(request: PermissionRequest) {
                val host = request.origin.host ?: ""
                if (host.endsWith("github.io") || host == "appassets.androidplatform.net" || host.endsWith("ts.net")) {
                    request.grant(request.resources)
                } else request.deny()
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                loader.shouldInterceptRequest(request.url)

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                // no signal or GitHub down: fall back to the copy inside the APK
                if (request.isForMainFrame && !usingBundled && request.url.toString().startsWith(remoteUi)) {
                    usingBundled = true
                    view.loadUrl(bundledUi)
                }
            }

            override fun onPageFinished(view: WebView, url: String) {
                bridge.pushState()
            }
        }
        val rootView = android.widget.FrameLayout(this)
        rootView.addView(web, android.widget.FrameLayout.LayoutParams(-1, -1))
        setContentView(rootView)
        pocket = PocketScanner(this, rootView)
        web.loadUrl(remoteUi)

        requestPermissions(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO), 1)
        ContextCompat.registerReceiver(this, batteryReceiver, IntentFilter(Intent.ACTION_BATTERY_CHANGED), ContextCompat.RECEIVER_NOT_EXPORTED)
        watchNetwork()
        poke()
    }

    private var waiting = false
    private val unlocked = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) { recreate() }
    }
    private fun waitForUnlock() {
        waiting = true
        val t = android.widget.TextView(this).apply {
            text = "waking scrapwire \u2588"
            setTextColor(0xFF7DFFA0.toInt()); textSize = 13f; typeface = android.graphics.Typeface.MONOSPACE
            gravity = android.view.Gravity.CENTER; setBackgroundColor(0xFF000000.toInt())
        }
        setContentView(t)
        ContextCompat.registerReceiver(this, unlocked, IntentFilter(Intent.ACTION_USER_UNLOCKED), ContextCompat.RECEIVER_EXPORTED)
    }

    override fun onDestroy() {
        if (waiting) { try { unregisterReceiver(unlocked) } catch (_: Exception) {}; super.onDestroy(); return }
        try { unregisterReceiver(batteryReceiver) } catch (_: Exception) {}
        bridge.shutdown()
        super.onDestroy()
    }

    override fun onResume() {
        super.onResume()
        hideSystemBars()
        if (waiting) return
        poke()
        js("window.goat && goat.onResume && goat.onResume()")
    }

    // pressing home while already home: go back to the goat_os home screen
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.hasCategory(Intent.CATEGORY_HOME)) js("window.goat && goat.home && goat.home()")
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        js("window.goat && goat.back ? goat.back() : history.back()")
    }

    private fun hideSystemBars() {
        @Suppress("DEPRECATION")
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_LAYOUT_STABLE)
    }

    fun js(code: String) = main.post { if (::web.isInitialized) web.evaluateJavascript(code, null) }
    /** a JS string literal */
    fun jsq(s: String): String = org.json.JSONObject.quote(s)

    // ---------------- dim, never sleep ----------------
    private val dimAfterMs = 30_000L
    private val dim = Runnable { setBrightness(0.03f); js("window.goat && goat.onDim && goat.onDim(true)") }
    // goat_os "lock": screen fully dark, touch and wheel ignored, the side button wakes it.
    // (real sleep is avoided: the r1's touchscreen doesn't come back reliably after it.)
    @Volatile var locked = false
    @Volatile var rawKeys = false      // only the key test screen wants raw keycodes
    fun setLocked(on: Boolean) = main.post {
        locked = on
        if (on) { main.removeCallbacks(dim); setBrightness(0f) } else poke()
    }
    private fun poke() {
        if (locked) return
        main.removeCallbacks(dim)
        setBrightness(userBrightness)
        main.postDelayed(dim, dimAfterMs)
    }
    // the brightness the user chose in the quick panel (-1 = follow the system)
    private var userBrightness = -1f
    fun setUserBrightness(v: Float) = main.post { userBrightness = v; if (!locked) setBrightness(v) }
    private fun setBrightness(v: Float) {
        val lp = window.attributes
        if (lp.screenBrightness != v) { lp.screenBrightness = v; window.attributes = lp }
    }

    override fun dispatchTouchEvent(ev: MotionEvent): Boolean {
        if (locked) return true
        if (ev.action == MotionEvent.ACTION_DOWN) poke()
        return super.dispatchTouchEvent(ev)
    }

    // ---------------- the wheel and the side button ----------------
    private var sideDownAt = 0L
    private var holdFired = false
    private val holdMs = 380L
    private val holdRunnable = Runnable { clicks = 0; main.removeCallbacks(clickRunnable); holdFired = true; emit("holdStart"); emitRabbit("longPressStart") }

    // single / double / triple click, counted here so every page gets them
    private var clicks = 0
    private val clickGapMs = 260L
    private val clickRunnable = Runnable {
        val n = clicks; clicks = 0
        val onGoat = isGoatUi()
        when {
            n >= 3 -> if (onGoat) emit("triple") else goHome()
            n == 2 -> if (onGoat) emit("double") else goHome()
            else -> js("window.goat && goat.input && goat.input('press', 0); window.dispatchEvent(new Event('sideClick'))")
        }
    }
    private fun isGoatUi(): Boolean {
        val u = if (::web.isInitialized) web.url ?: "" else ""
        return u.startsWith(remoteUi) || u.startsWith(DEFAULT_UI) || u.startsWith(bundledUi.substringBeforeLast("/"))
    }
    private fun goHome() { if (locked) setLocked(false); reloadUi() }

    private fun keyRole(code: Int): String? {
        // anything the UI's key test has assigned wins
        prefs.getString("key_$code", null)?.let { return it }
        return when (code) {
            KeyEvent.KEYCODE_DPAD_UP, KeyEvent.KEYCODE_PAGE_UP, KeyEvent.KEYCODE_VOLUME_UP -> "up"
            KeyEvent.KEYCODE_DPAD_DOWN, KeyEvent.KEYCODE_PAGE_DOWN, KeyEvent.KEYCODE_VOLUME_DOWN -> "down"
            KeyEvent.KEYCODE_CAMERA, KeyEvent.KEYCODE_HEADSETHOOK, KeyEvent.KEYCODE_DPAD_CENTER,
            KeyEvent.KEYCODE_ENTER, KeyEvent.KEYCODE_SPACE, KeyEvent.KEYCODE_BUTTON_A,
            KeyEvent.KEYCODE_ASSIST, KeyEvent.KEYCODE_VOICE_ASSIST,
            KeyEvent.KEYCODE_F12, KeyEvent.KEYCODE_POWER -> "side"     // the G1's side button (remapped from power to F12)
            KeyEvent.KEYCODE_BACK, KeyEvent.KEYCODE_ESCAPE -> "back"
            else -> null
        }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        val code = event.keyCode
        if (waiting) return true
        poke()
        if (rawKeys) js("window.goat && goat.onRawKey && goat.onRawKey($code, ${event.action == KeyEvent.ACTION_DOWN})")
        when (keyRole(code)) {
            "up" -> { if (event.action == KeyEvent.ACTION_DOWN && !locked) wheel(-1); return true }
            "down" -> { if (event.action == KeyEvent.ACTION_DOWN && !locked) wheel(1); return true }
            "back" -> { if (event.action == KeyEvent.ACTION_UP) js("window.goat && goat.back && goat.back()"); return true }
            "side" -> {
                if (event.action == KeyEvent.ACTION_DOWN && event.repeatCount == 0) {
                    sideDownAt = event.downTime; holdFired = false
                    main.postDelayed(holdRunnable, holdMs)
                } else if (event.action == KeyEvent.ACTION_UP) {
                    main.removeCallbacks(holdRunnable)
                    if (holdFired) { emit("holdEnd"); emitRabbit("longPressEnd") }
                    else if (locked) { emit("press") }                       // waking up: no waiting for more clicks
                    else { clicks++; main.removeCallbacks(clickRunnable); main.postDelayed(clickRunnable, clickGapMs) }
                }
                return true
            }
        }
        return super.dispatchKeyEvent(event)
    }

    // some ROMs send the wheel as a mouse scroll instead of keys
    override fun dispatchGenericMotionEvent(ev: MotionEvent): Boolean {
        if (ev.isFromSource(InputDevice.SOURCE_CLASS_POINTER) && ev.action == MotionEvent.ACTION_SCROLL) {
            val v = ev.getAxisValue(MotionEvent.AXIS_VSCROLL)
            if (locked) return true
            if (v != 0f) { poke(); wheel(if (v > 0) -1 else 1); return true }
        }
        return super.dispatchGenericMotionEvent(ev)
    }

    private fun wheel(dir: Int) =
        js("window.goat && goat.input && goat.input('wheel', $dir); window.dispatchEvent(new Event('${if (dir < 0) "scrollUp" else "scrollDown"}'))")

    private fun emit(kind: String, arg: Int = 0) =
        js("window.goat && goat.input && goat.input('$kind', $arg)")

    // the same events rabbitOS gives creations, so pages like film_cam work inside goat_os
    private fun emitRabbit(name: String) =
        js("window.dispatchEvent(new Event('$name'))")

    // ---------------- battery and network ----------------
    var batteryLevel = 100
    var charging = false
    private val batteryReceiver = object : BroadcastReceiver() {
        override fun onReceive(c: Context, i: Intent) {
            val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
            val scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100)
            val status = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
            if (level >= 0) batteryLevel = level * 100 / scale
            charging = status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL
            js("window.goat && goat.onBattery && goat.onBattery($batteryLevel, $charging)")
        }
    }

    var online = true
    private fun watchNetwork() {
        val cm = getSystemService(ConnectivityManager::class.java)
        online = cm.activeNetwork?.let { cm.getNetworkCapabilities(it)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) } == true
        cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) { online = true; js("window.goat && goat.onNet && goat.onNet(true)") }
            override fun onLost(network: Network) { online = false; js("window.goat && goat.onNet && goat.onNet(false)") }
        })
    }

    // ---------------- helpers for the bridge ----------------
    fun launch(pkg: String): Boolean {
        val i = packageManager.getLaunchIntentForPackage(pkg) ?: return false
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        startActivity(i)
        return true
    }

    fun openExternal(url: String) {
        startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }

    fun setPref(k: String, v: String?) = prefs.edit().apply { if (v == null) remove(k) else putString(k, v) }.apply()
    fun getPref(k: String): String? = prefs.getString(k, null)

    fun reloadUi() = main.post { usingBundled = false; web.loadUrl(remoteUi) }

    fun hasPermission(p: String) = checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED

    fun stateJson(): String = JSONObject()
        .put("battery", batteryLevel).put("charging", charging).put("online", online)
        .put("bundled", usingBundled).put("version", BuildConfigVersion.name(this)).toString()

    companion object {
        const val DEFAULT_UI = "https://crazyeyedgoat.github.io/r1-film-cam/goatos/"
    }
}

object BuildConfigVersion {
    fun name(c: Context): String = try {
        c.packageManager.getPackageInfo(c.packageName, 0).versionName ?: "?"
    } catch (_: Exception) { "?" }
}
