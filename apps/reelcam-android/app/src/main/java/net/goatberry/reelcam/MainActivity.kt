package net.goatberry.reelcam

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.VibrationEffect
import android.os.Vibrator
import android.util.Base64
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * reel_cam for phones. The camera page is the live one (docs/reel), so fixes arrive without a new APK;
 * a copy inside the APK takes over, on the same address, when there is no signal.
 * Uploads go through this class: it finds the film lab on home wifi or over Tailscale.
 */
class MainActivity : Activity() {
    private val host = "crazyeyedgoat.github.io"
    private val page = "https://$host/r1-film-cam/reel/"
    private val labs = listOf("http://192.168.8.208:8090", "http://goatberrypi:8090", "https://goatberrypi.tail3e550a.ts.net")
    private lateinit var web: WebView
    @Volatile private var bundled = false
    @Volatile private var lab: String? = null
    private val net = Executors.newSingleThreadExecutor()
    private var pending: PermissionRequest? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(b: Bundle?) {
        super.onCreate(b)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        cacheDir.listFiles()?.filter { it.name.startsWith("up-") }?.forEach { it.delete() }
        val loader = WebViewAssetLoader.Builder().setDomain(host)
            .addPathHandler("/r1-film-cam/", WebViewAssetLoader.PathHandler { path ->
                val p = if (path.isEmpty() || path.endsWith("/")) path + "index.html" else path
                try {
                    WebResourceResponse(mime(p), if (p.endsWith("woff2") || p.endsWith("png")) null else "utf-8", assets.open("web/$p"))
                } catch (e: java.io.IOException) { null }
            }).build()

        web = WebView(this)
        web.setBackgroundColor(0xFF040605.toInt())
        web.isVerticalScrollBarEnabled = false
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            textZoom = 100
        }
        web.addJavascriptInterface(Bridge(), "ReelNative")
        web.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(r: PermissionRequest) = runOnUiThread {
                if (r.origin.host != host) r.deny() else if (allowed()) r.grant(r.resources) else { pending?.deny(); pending = r; ask() }
            }
        }
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(v: WebView, r: WebResourceRequest): WebResourceResponse? =
                if (bundled) loader.shouldInterceptRequest(r.url) else null

            override fun onReceivedError(v: WebView, r: WebResourceRequest, e: WebResourceError) {
                if (r.isForMainFrame && !bundled) { bundled = true; v.loadUrl(page) }
            }

            override fun onReceivedHttpError(v: WebView, r: WebResourceRequest, e: WebResourceResponse) {
                if (r.isForMainFrame && !bundled) { bundled = true; v.loadUrl(page) }
            }

            // only our own page belongs in here
            override fun shouldOverrideUrlLoading(v: WebView, r: WebResourceRequest) = r.url.host != host
        }
        val root = FrameLayout(this)
        root.setBackgroundColor(0xFF040605.toInt())
        root.addView(web, FrameLayout.LayoutParams(-1, -1))
        setContentView(root)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= 28) window.attributes = window.attributes.apply {
            layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, ins ->          // stay clear of the punch-hole
            val c = ins.getInsets(WindowInsetsCompat.Type.displayCutout())
            v.setPadding(c.left, c.top, c.right, c.bottom)
            WindowInsetsCompat.CONSUMED
        }
        immersive()
        // camera first, page second: the page asks for both the moment it opens
        if (allowed()) web.loadUrl(page) else ask()
    }

    private fun mime(p: String) = when (p.substringAfterLast('.')) {
        "html" -> "text/html"; "css" -> "text/css"; "js" -> "text/javascript"; "png" -> "image/png"; "woff2" -> "font/woff2"
        else -> "application/octet-stream"
    }

    private fun has(p: String) = checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED
    private fun allowed() = has(Manifest.permission.CAMERA) && has(Manifest.permission.RECORD_AUDIO)
    private fun ask() = requestPermissions(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO), 1)

    override fun onRequestPermissionsResult(code: Int, perms: Array<out String>, res: IntArray) {
        super.onRequestPermissionsResult(code, perms, res)
        val r = pending; pending = null
        if (r != null) {                                       // grant whatever the owner said yes to
            val ok = r.resources.filter {
                (it == PermissionRequest.RESOURCE_VIDEO_CAPTURE && has(Manifest.permission.CAMERA)) ||
                    (it == PermissionRequest.RESOURCE_AUDIO_CAPTURE && has(Manifest.permission.RECORD_AUDIO))
            }
            if (ok.isEmpty()) r.deny() else r.grant(ok.toTypedArray())
        }
        if (web.url == null) web.loadUrl(page)
    }

    private fun immersive() = WindowCompat.getInsetsController(window, window.decorView).run {
        systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        hide(WindowInsetsCompat.Type.systemBars())
    }

    override fun onWindowFocusChanged(f: Boolean) { super.onWindowFocusChanged(f); if (f) immersive() }
    override fun onResume() { super.onResume(); lab = null; web.onResume() }
    override fun onPause() { js("window.dispatchEvent(new Event('pagehide'))"); web.onPause(); super.onPause() }
    override fun onDestroy() { net.shutdown(); web.destroy(); super.onDestroy() }

    // either volume key is the shutter
    override fun dispatchKeyEvent(e: KeyEvent): Boolean {
        if (e.keyCode == KeyEvent.KEYCODE_VOLUME_UP || e.keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
            if (e.action == KeyEvent.ACTION_DOWN && e.repeatCount == 0) js("window.dispatchEvent(new Event('sideClick'))")
            return true
        }
        return super.dispatchKeyEvent(e)
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() = web.evaluateJavascript("!!(window.reelBack && reelBack())") { if (it != "true") moveTaskToBack(true) }

    private fun js(code: String) = web.evaluateJavascript(code, null)

    inner class Bridge {
        private fun file(id: Int) = File(cacheDir, "up-$id")

        @JavascriptInterface fun chunk(id: Int, b64: String) = file(id).appendBytes(Base64.decode(b64, Base64.DEFAULT))

        @JavascriptInterface fun send(id: Int, path: String, fields: String, clip: Boolean) {
            net.execute {
                var status = 0
                var text = ""
                try {
                    val base = lab ?: labs.firstOrNull { ping(it) }.also { lab = it }
                    if (base != null) {
                        val (s, t) = http(base + path, if (fields.isEmpty()) null else JSONObject(fields), if (clip) file(id) else null)
                        status = s; text = t
                    }
                } catch (e: Exception) { lab = null; status = 0 }
                if (clip) file(id).delete()
                runOnUiThread { js("window.reelReply && reelReply($id, $status, ${JSONObject.quote(text)})") }
            }
        }

        @JavascriptInterface fun vibrate(ms: Int) {
            @Suppress("DEPRECATION") val v = getSystemService(VIBRATOR_SERVICE) as Vibrator
            v.vibrate(VibrationEffect.createOneShot(ms.coerceIn(1, 500).toLong(), VibrationEffect.DEFAULT_AMPLITUDE))
        }
    }

    private fun ping(base: String) = try {
        (URL("$base/api/status").openConnection() as HttpURLConnection).run {
            connectTimeout = 2500; readTimeout = 4000
            try { responseCode == 200 } finally { disconnect() }
        }
    } catch (e: Exception) { false }

    /** GET, or POST a multipart form (streamed, so a long take never has to fit in memory). */
    private fun http(url: String, fields: JSONObject?, clip: File?): Pair<Int, String> {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 5000; c.readTimeout = 180_000
        try {
            if (fields != null) {
                val b = "----reelcam${System.nanoTime()}"
                val head = StringBuilder()
                fields.keys().forEach { k -> head.append("--$b\r\nContent-Disposition: form-data; name=\"$k\"\r\n\r\n${fields.getString(k)}\r\n") }
                if (clip != null) head.append("--$b\r\nContent-Disposition: form-data; name=\"clip\"; filename=\"take\"\r\nContent-Type: application/octet-stream\r\n\r\n")
                val h = head.toString().toByteArray()
                val t = ((if (clip != null) "\r\n" else "") + "--$b--\r\n").toByteArray()
                c.requestMethod = "POST"; c.doOutput = true
                c.setRequestProperty("Content-Type", "multipart/form-data; boundary=$b")
                c.setFixedLengthStreamingMode(h.size + (clip?.length() ?: 0L) + t.size)
                c.outputStream.use { o -> o.write(h); clip?.inputStream()?.use { it.copyTo(o, 1 shl 16) }; o.write(t) }
            }
            val code = c.responseCode
            return code to ((if (code < 400) c.inputStream else c.errorStream)?.bufferedReader()?.use { it.readText() } ?: "")
        } finally { c.disconnect() }
    }
}
