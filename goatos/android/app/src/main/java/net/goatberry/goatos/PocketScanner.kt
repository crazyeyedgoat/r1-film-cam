package net.goatberry.goatos

import android.annotation.SuppressLint
import android.graphics.Color
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CaptureRequest
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.annotation.OptIn
import androidx.camera.camera2.interop.Camera2CameraControl
import androidx.camera.camera2.interop.Camera2CameraInfo
import androidx.camera.camera2.interop.CaptureRequestOptions
import androidx.camera.camera2.interop.ExperimentalCamera2Interop
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import com.google.mlkit.vision.barcode.BarcodeScannerOptions
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.common.InputImage
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Native barcode scanning for the pocket version (DATAVORE on the G1).
 * The WebView camera on the G1 is manual-focus only and the JS decoders are slow on the MT6765, so goat_os runs
 * CameraX + ML Kit's BUNDLED barcode model (no Google Play Services needed) and shows the preview natively,
 * placed exactly over the game's viewfinder rectangle. The game keeps its UI and music; results go to JS as
 * window.onPocketScan(text, format). Focus: continuous AF if the camera has it, otherwise a re-trigger loop, and
 * if the lens is manual-only (no AF at all) a sweep of LENS_FOCUS_DISTANCE so some frames are always sharp.
 */
class PocketScanner(private val a: MainActivity, private val root: FrameLayout) : LifecycleOwner {
    private val life = LifecycleRegistry(this).also { it.currentState = Lifecycle.State.CREATED }
    override val lifecycle: Lifecycle get() = life

    private val main = Handler(Looper.getMainLooper())
    private val exec = Executors.newSingleThreadExecutor()
    private val busy = AtomicBoolean(false)
    private var preview: PreviewView? = null
    private var camera: Camera? = null
    private var provider: ProcessCameraProvider? = null
    private var running = false
    private var lastText = ""; private var lastAt = 0L
    // diagnostics for the game's little status line
    @Volatile var frames = 0; @Volatile var ms = 0L; @Volatile var focus = "?"; @Volatile var size = ""
    private var sweepIdx = 0; private var sweepSteps = floatArrayOf()

    private val scanner = BarcodeScanning.getClient(
        BarcodeScannerOptions.Builder().setBarcodeFormats(
            Barcode.FORMAT_EAN_13, Barcode.FORMAT_EAN_8, Barcode.FORMAT_UPC_A, Barcode.FORMAT_UPC_E,
            Barcode.FORMAT_CODE_128, Barcode.FORMAT_CODE_39, Barcode.FORMAT_ITF,
            Barcode.FORMAT_QR_CODE                  // DATAVORE link: team / gift codes
        ).build()
    )

    /** x, y, w, h in CSS px of the WebView (CSS px * density = view px). */
    fun start(x: Float, y: Float, w: Float, h: Float, front: Boolean) = main.post {
        stopInternal()
        val d = a.resources.displayMetrics.density
        val pv = PreviewView(a).apply {
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE   // a TextureView: stacks correctly over the WebView
            scaleType = PreviewView.ScaleType.FILL_CENTER
            setBackgroundColor(Color.BLACK)
            layoutParams = FrameLayout.LayoutParams((w * d).toInt(), (h * d).toInt()).apply { leftMargin = (x * d).toInt(); topMargin = (y * d).toInt() }
            isClickable = false; isFocusable = false
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        root.addView(pv); preview = pv
        running = true; frames = 0; focus = "starting"
        life.currentState = Lifecycle.State.RESUMED
        val fut = ProcessCameraProvider.getInstance(a)
        fut.addListener({
            if (!running) return@addListener
            try {
                val p = fut.get(); provider = p
                val sel = if (front) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                val prev = Preview.Builder().build().also { it.setSurfaceProvider(pv.surfaceProvider) }
                val ana = ImageAnalysis.Builder()
                    .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                    .setTargetResolution(android.util.Size(1920, 1440))   // the G1's lens is fixed-focus: barcodes must be held back, so use real detail
                    .build()
                ana.setAnalyzer(exec) { img -> analyse(img) }
                p.unbindAll()
                camera = p.bindToLifecycle(this, if (p.hasCamera(sel)) sel else CameraSelector.DEFAULT_BACK_CAMERA, prev, ana)
                setupFocus()
                // 8 MP sensor (3264x2448), 1920-wide analysis: ~1.7x zoom gets native detail on the barcode and a bigger target to aim at
                try {
                    val maxZ = camera?.cameraInfo?.zoomState?.value?.maxZoomRatio ?: 1f
                    camera?.cameraControl?.setZoomRatio(minOf(1.7f, maxZ))
                } catch (_: Exception) {}
            } catch (e: Exception) {
                focus = "camera error: ${e.message?.take(40)}"
                a.js("window.onPocketScanError && window.onPocketScanError(${a.jsq(e.message ?: "camera error")})")
            }
        }, ContextCompat.getMainExecutor(a))
    }

    @SuppressLint("UnsafeOptInUsageError")
    private fun analyse(img: androidx.camera.core.ImageProxy) {
        val media = img.image
        if (media == null || !running || !busy.compareAndSet(false, true)) { img.close(); return }
        val t0 = SystemClock.uptimeMillis()
        size = "${img.width}x${img.height}"
        scanner.process(InputImage.fromMediaImage(media, img.imageInfo.rotationDegrees))
            .addOnSuccessListener { codes ->
                frames++; ms = SystemClock.uptimeMillis() - t0
                val b = codes.firstOrNull { !it.rawValue.isNullOrEmpty() }
                if (b != null && running) {
                    val text = b.rawValue!!
                    val now = SystemClock.uptimeMillis()
                    if (text != lastText || now - lastAt > 3000) {
                        lastText = text; lastAt = now
                        val fmt = when (b.format) {
                            Barcode.FORMAT_EAN_13 -> "ean_13"; Barcode.FORMAT_EAN_8 -> "ean_8"; Barcode.FORMAT_UPC_A -> "upc_a"
                            Barcode.FORMAT_UPC_E -> "upc_e"; Barcode.FORMAT_CODE_128 -> "code_128"; Barcode.FORMAT_CODE_39 -> "code_39"
                            Barcode.FORMAT_ITF -> "itf"; Barcode.FORMAT_QR_CODE -> "qr_code"; else -> "other"
                        }
                        a.js("window.onPocketScan && window.onPocketScan(${a.jsq(text)}, ${a.jsq(fmt)})")
                    }
                }
            }
            .addOnCompleteListener { busy.set(false); img.close() }
    }

    @OptIn(ExperimentalCamera2Interop::class)
    private fun setupFocus() {
        val cam = camera ?: return
        val info = Camera2CameraInfo.from(cam.cameraInfo)
        val afModes = info.getCameraCharacteristic(CameraCharacteristics.CONTROL_AF_AVAILABLE_MODES) ?: intArrayOf()
        val minDist = info.getCameraCharacteristic(CameraCharacteristics.LENS_INFO_MINIMUM_FOCUS_DISTANCE) ?: 0f   // diopters; 0 = fixed focus
        when {
            afModes.contains(CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE) || afModes.contains(CaptureRequest.CONTROL_AF_MODE_AUTO) -> {
                focus = if (afModes.contains(CaptureRequest.CONTROL_AF_MODE_CONTINUOUS_PICTURE)) "auto" else "af-trigger"
                // CameraX runs continuous AF by default; also poke a centre focus every 2.5 s (helps AF-auto-only lenses)
                val tick = object : Runnable { override fun run() {
                    if (!running) return
                    val pv = preview ?: return
                    try {
                        val pt = pv.meteringPointFactory.createPoint(pv.width / 2f, pv.height / 2f)
                        cam.cameraControl.startFocusAndMetering(FocusMeteringAction.Builder(pt, FocusMeteringAction.FLAG_AF).disableAutoCancel().build())
                    } catch (_: Exception) {}
                    main.postDelayed(this, 2500)
                } }
                main.postDelayed(tick, 600)
            }
            minDist > 0f -> {
                // manual-only lens: sweep the focus distance (diopters), denser near the close end where barcodes live
                val n = 10
                sweepSteps = FloatArray(n) { i -> val u = i / (n - 1f); minDist * (0.15f + 0.85f * (1f - u * u)) }
                val saved = a.getSharedPreferences("pocket", 0).getFloat("focus", -1f)
                if (saved > 0f) sweepSteps = floatArrayOf(saved, saved) + sweepSteps
                val ctl = Camera2CameraControl.from(cam.cameraControl)
                val step = object : Runnable { override fun run() {
                    if (!running) return
                    val v = sweepSteps[sweepIdx % sweepSteps.size]; sweepIdx++
                    focus = "sweep %.1fD/%.1f".format(v, minDist)
                    try {
                        ctl.setCaptureRequestOptions(CaptureRequestOptions.Builder()
                            .setCaptureRequestOption(CaptureRequest.CONTROL_AF_MODE, CaptureRequest.CONTROL_AF_MODE_OFF)
                            .setCaptureRequestOption(CaptureRequest.LENS_FOCUS_DISTANCE, v).build())
                    } catch (_: Exception) { focus = "no focus ctl" }
                    main.postDelayed(this, 420)
                } }
                main.post(step)
            }
            else -> focus = "fixed"
        }
    }

    /** remember the focus that produced a read (manual-sweep cameras start there next time) */
    fun keepFocus() {
        if (sweepSteps.isEmpty() || sweepIdx == 0) return
        val v = sweepSteps[(sweepIdx - 1) % sweepSteps.size]
        a.getSharedPreferences("pocket", 0).edit().putFloat("focus", v).apply()
    }

    fun stop() = main.post { stopInternal() }

    private fun stopInternal() {
        running = false
        main.removeCallbacksAndMessages(null)
        try { provider?.unbindAll() } catch (_: Exception) {}
        camera = null
        preview?.let { (it.parent as? ViewGroup)?.removeView(it) }; preview = null
        if (life.currentState != Lifecycle.State.CREATED) life.currentState = Lifecycle.State.CREATED
    }

    fun info(): String = """{"running":$running,"frames":$frames,"ms":$ms,"focus":${a.jsq(focus)},"size":${a.jsq(size)}}"""
}
