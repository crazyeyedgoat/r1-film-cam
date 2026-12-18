package net.goatberry.goatos

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.SoundPool
import android.os.Handler
import android.os.Looper

/**
 * Scrapwire's boot roar. The boot animation player isn't allowed to use audio on this build, so the boot fx
 * script (fx.sh, run by init) asks goat_os to play it: FX_PREPARE as soon as Android can take the request,
 * FX_ROAR on the exact frame his eyes open. Works before the G1 is unlocked (direct boot).
 * Only callers holding android.permission.DUMP (the shell / root) can send these.
 */
class BootFx : BroadcastReceiver() {
    companion object {
        private var pool: SoundPool? = null
        private var roar = 0
        @Volatile private var ready = false

        private fun prepare(c: Context) {
            if (pool != null) return
            val p = SoundPool.Builder().setMaxStreams(1).setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()
            ).build()
            p.setOnLoadCompleteListener { _, _, status -> ready = status == 0 }
            roar = p.load(c, R.raw.roar, 1)
            pool = p
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        val c = context.createDeviceProtectedStorageContext()
        when (intent.action) {
            "net.goatberry.goatos.FX_PREPARE" -> prepare(c)
            "net.goatberry.goatos.FX_ROAR" -> {
                prepare(c)
                val pending = goAsync()
                val h = Handler(Looper.getMainLooper())
                var tries = 0
                fun go() {
                    if (ready) { pool?.play(roar, 1f, 1f, 1, 0, 1f); h.postDelayed({ pending.finish() }, 3000) }
                    else if (tries++ < 60) h.postDelayed({ go() }, 20)
                    else pending.finish()
                }
                go()
            }
        }
    }
}
