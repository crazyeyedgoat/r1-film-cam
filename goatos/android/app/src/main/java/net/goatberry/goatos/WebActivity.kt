package net.goatberry.goatos

import android.app.Activity
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * Outside sites (claude.ai) open here: a plain WebView with NO goat_os bridge, so the page can't
 * touch the G1 (reboot, wifi, apps). Side button: double press = back to goat_os. Wheel scrolls.
 */
class WebActivity : Activity() {
    private lateinit var web: WebView
    private val main = Handler(Looper.getMainLooper())
    private var clicks = 0
    private val clickRunnable = Runnable { val n = clicks; clicks = 0; if (n >= 2) finish() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        web = WebView(this)
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
        }
        CookieManager.getInstance().apply { setAcceptCookie(true); setAcceptThirdPartyCookies(web, true) }
        web.setBackgroundColor(0xFF030504.toInt())
        web.webViewClient = WebViewClient()                       // stay inside this screen
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                if (request.origin.host == "claude.ai") request.grant(request.resources) else request.deny()   // voice mode
            }
        }
        setContentView(web)
        val url = intent.dataString ?: "https://claude.ai/new"
        web.loadUrl(if (url.startsWith("https://claude.ai")) url else "https://claude.ai/new")
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        when (event.keyCode) {
            KeyEvent.KEYCODE_F12, KeyEvent.KEYCODE_POWER -> {
                if (event.action == KeyEvent.ACTION_UP) { clicks++; main.removeCallbacks(clickRunnable); main.postDelayed(clickRunnable, 280) }
                return true
            }
            KeyEvent.KEYCODE_DPAD_UP -> { if (event.action == KeyEvent.ACTION_DOWN) web.scrollBy(0, -140); return true }
            KeyEvent.KEYCODE_DPAD_DOWN -> { if (event.action == KeyEvent.ACTION_DOWN) web.scrollBy(0, 140); return true }
            KeyEvent.KEYCODE_BACK -> { if (event.action == KeyEvent.ACTION_UP) { if (web.canGoBack()) web.goBack() else finish() }; return true }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onDestroy() { web.destroy(); super.onDestroy() }
}
