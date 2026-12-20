package net.goatberry.goatos

import android.Manifest
import android.content.Intent
import android.os.Bundle
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.webkit.JavascriptInterface
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

/**
 * What the goat_os UI can ask of the r1, as window.GoatNative in the page.
 * Everything that comes back goes through window.goat.* callbacks.
 */
class GoatBridge(private val a: MainActivity) {

    private var stt: SpeechRecognizer? = null
    private var tts: TextToSpeech? = null
    private var ttsReady = false

    init {
        tts = TextToSpeech(a) { ttsReady = it == TextToSpeech.SUCCESS }
    }

    fun shutdown() {
        a.runOnUiThread { stt?.destroy(); stt = null }
        tts?.shutdown()
    }

    fun pushState() = a.js("window.goat && goat.onState && goat.onState(${a.stateJson()})")

    private fun q(s: String) = JSONObject.quote(s)

    // ---------------- device ----------------
    @JavascriptInterface fun isNative(): Boolean = true
    /* ---- pocket version of DATAVORE: native camera + ML Kit scanning inside the game's viewfinder ---- */
    @JavascriptInterface fun scanAvailable(): Boolean = true
    /** rect in CSS px of the page; front = selfie camera */
    @JavascriptInterface fun scanStart(x: Float, y: Float, w: Float, h: Float, front: Boolean) { a.pocket.start(x, y, w, h, front) }
    @JavascriptInterface fun scanStop() { a.pocket.stop() }
    @JavascriptInterface fun scanKeepFocus() { a.pocket.keepFocus() }
    @JavascriptInterface fun scanInfo(): String = a.pocket.info()
    /** haptics: JSON [[atMs, durMs, strength0..1], ...] scheduled from now */
    @JavascriptInterface fun vibrate(patternJson: String) {
        val vib = (a.getSystemService(android.content.Context.VIBRATOR_MANAGER_SERVICE) as? android.os.VibratorManager)?.defaultVibrator ?: return
        try {
            val arr = org.json.JSONArray(patternJson)
            for (i in 0 until arr.length()) {
                val p = arr.getJSONArray(i); val at = p.getLong(0); val dur = p.getLong(1).coerceIn(5, 600)
                val amp = (p.optDouble(2, 0.6) * 255).toInt().coerceIn(1, 255)
                android.os.Handler(android.os.Looper.getMainLooper()).postDelayed({
                    try { vib.vibrate(android.os.VibrationEffect.createOneShot(dur, if (vib.hasAmplitudeControl()) amp else android.os.VibrationEffect.DEFAULT_AMPLITUDE)) } catch (_: Exception) {}
                }, at.coerceAtLeast(0))
            }
        } catch (_: Exception) {}
    }
    /** can the G1 open a connection to host:port right now? (used to pick home wifi or Tailscale for the lab and Kuro) */
    @JavascriptInterface fun reach(host: String, port: Int, ms: Int): Boolean = try {
        java.net.Socket().use { it.connect(java.net.InetSocketAddress(host, port), ms.coerceIn(100, 3000)); true }
    } catch (_: Exception) { false }
    @JavascriptInterface fun state(): String = a.stateJson()
    @JavascriptInterface fun reloadUi() = a.reloadUi()
    @JavascriptInterface fun getPref(k: String): String? = a.getPref(k)
    @JavascriptInterface fun setPref(k: String, v: String?) = a.setPref(k, v)

    /** key test: make a raw Android keycode act as up / down / side / back (or null to clear) */
    /** goat_os lock: dark screen, touch and wheel off; the side button wakes it */
    @JavascriptInterface fun lock(on: Boolean) = a.setLocked(on)
    // ---------------- the goat_os quick panel (replaces Android's pull-down) ----------------
    private val audio by lazy { a.getSystemService(android.content.Context.AUDIO_SERVICE) as android.media.AudioManager }
    private val wifi by lazy { a.applicationContext.getSystemService(android.content.Context.WIFI_SERVICE) as android.net.wifi.WifiManager }

    /** everything the panel shows, as JSON */
    @JavascriptInterface fun panel(): String {
        val max = audio.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC)
        val bri = try { android.provider.Settings.System.getInt(a.contentResolver, android.provider.Settings.System.SCREEN_BRIGHTNESS) } catch (_: Exception) { 128 }
        return JSONObject()
            .put("brightness", bri / 255.0)
            .put("volume", audio.getStreamVolume(android.media.AudioManager.STREAM_MUSIC).toDouble() / max)
            .put("wifi", wifi.isWifiEnabled)
            .put("owner", GoatAdmin.isOwner(a))
            .put("state", JSONObject(a.stateJson())).toString()
    }
    /** 0..1. As device owner this sets the system brightness; otherwise just goat_os's window */
    @JavascriptInterface fun setBrightness(v: Double) {
        val x = (v.coerceIn(0.02, 1.0) * 255).toInt()
        if (GoatAdmin.isOwner(a)) {
            try {
                val d = GoatAdmin.dpm(a); val admin = GoatAdmin.component(a)
                d.setSystemSetting(admin, android.provider.Settings.System.SCREEN_BRIGHTNESS_MODE, "0")
                d.setSystemSetting(admin, android.provider.Settings.System.SCREEN_BRIGHTNESS, x.toString())
            } catch (_: Exception) {}
        }
        a.setUserBrightness(x / 255f)
    }
    @JavascriptInterface fun setVolume(v: Double) {
        val max = audio.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC)
        audio.setStreamVolume(android.media.AudioManager.STREAM_MUSIC, (v.coerceIn(0.0, 1.0) * max).toInt(), 0)
    }
    @Suppress("DEPRECATION")
    @JavascriptInterface fun setWifi(on: Boolean): Boolean = try { wifi.setWifiEnabled(on) } catch (_: Exception) { false }
    /** pick a wifi network: Android's own picker, the one piece of Android left */
    @JavascriptInterface fun wifiPicker() = a.runOnUiThread {
        a.startActivity(Intent(android.provider.Settings.Panel.ACTION_WIFI).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    @JavascriptInterface fun androidSettings() = a.runOnUiThread {
        a.startActivity(Intent(android.provider.Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    }
    /** restart the G1 (needs device owner) */
    @JavascriptInterface fun reboot(): Boolean {
        if (!GoatAdmin.isOwner(a)) return false
        return try { GoatAdmin.dpm(a).reboot(GoatAdmin.component(a)); true } catch (_: Exception) { false }
    }

    /** key test screen: start / stop sending raw keycodes */
    @JavascriptInterface fun rawKeys(on: Boolean) { a.rawKeys = on }

    @JavascriptInterface fun mapKey(code: Int, role: String?) = a.setPref("key_$code", role)

    // ---------------- apps ----------------
    @JavascriptInterface
    fun listApps(): String {
        val pm = a.packageManager
        val i = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val out = JSONArray()
        pm.queryIntentActivities(i, 0)
            .filter { it.activityInfo.packageName != a.packageName }
            .sortedBy { it.loadLabel(pm).toString().lowercase() }
            .forEach { out.put(JSONObject().put("label", it.loadLabel(pm).toString()).put("pkg", it.activityInfo.packageName)) }
        return out.toString()
    }

    @JavascriptInterface fun launch(pkg: String): Boolean = a.launch(pkg)
    @JavascriptInterface fun openExternal(url: String) = a.runOnUiThread { a.openExternal(url) }
    /** claude.ai in its own screen, with no bridge */
    @JavascriptInterface fun openWeb(url: String) = a.runOnUiThread {
        a.startActivity(Intent(a, WebActivity::class.java).setData(android.net.Uri.parse(url)))
    }

    // ---------------- voice in: hold the button and talk ----------------
    @JavascriptInterface
    fun listen(lang: String?) = a.runOnUiThread {
        if (!a.hasPermission(Manifest.permission.RECORD_AUDIO)) {
            a.js("window.goat && goat.onSpeechError && goat.onSpeechError('no microphone permission')"); return@runOnUiThread
        }
        if (!SpeechRecognizer.isRecognitionAvailable(a)) {
            a.js("window.goat && goat.onSpeechError && goat.onSpeechError('no speech recogniser installed')"); return@runOnUiThread
        }
        stt?.destroy()
        stt = SpeechRecognizer.createSpeechRecognizer(a).apply {
            setRecognitionListener(object : RecognitionListener {
                override fun onPartialResults(b: Bundle) {
                    val t = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: return
                    a.js("window.goat && goat.onSpeech && goat.onSpeech(${q(t)}, false)")
                }
                override fun onResults(b: Bundle) {
                    val t = b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""
                    a.js("window.goat && goat.onSpeech && goat.onSpeech(${q(t)}, true)")
                }
                override fun onError(error: Int) {
                    a.js("window.goat && goat.onSpeechError && goat.onSpeechError(${q("speech error $error")})")
                }
                override fun onRmsChanged(rms: Float) {
                    a.js("window.goat && goat.onLevel && goat.onLevel($rms)")
                }
                override fun onReadyForSpeech(p: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onBufferReceived(b: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onEvent(t: Int, p: Bundle?) {}
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L)
            if (!lang.isNullOrBlank()) intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            startListening(intent)
        }
    }

    /** button released: stop listening, the final result arrives through onSpeech(text, true) */
    @JavascriptInterface fun stopListening() = a.runOnUiThread { stt?.stopListening() }

    // ---------------- voice out ----------------
    @JavascriptInterface
    fun speak(text: String, lang: String?) {
        val t = tts ?: return
        if (!ttsReady) return
        val loc = if (lang.isNullOrBlank()) Locale.getDefault() else Locale.forLanguageTag(lang)
        if (t.isLanguageAvailable(loc) >= TextToSpeech.LANG_AVAILABLE) t.language = loc
        t.setPitch(0.85f)       // a little lower: he's a scrapyard goat
        t.speak(text, TextToSpeech.QUEUE_FLUSH, null, "goat")
    }

    @JavascriptInterface fun stopSpeaking() { tts?.stop() }
}
