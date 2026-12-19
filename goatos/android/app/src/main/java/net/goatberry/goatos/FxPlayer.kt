package net.goatberry.goatos

import android.content.AttributionSource
import android.content.ContextWrapper
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.SystemClock
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder

/**
 * goat_os boot sound player, run by the boot fx script (fx.sh) as root through app_process, long before
 * Android's apps can start:
 *   CLASSPATH=<goat_os apk> app_process /system/bin net.goatberry.goatos.FxPlayer <wav dir> <cue dir>
 * Loads <wav dir>/intro.wav and roar.wav, then plays each one when fx.sh drops its cue file
 * (<cue dir>/intro, <cue dir>/roar) holding the uptime in centiseconds it should have started at.
 * If it's late it starts that far into the sound, so picture and sound stay locked together.
 */
object FxPlayer {
    private class Clip(val track: AudioTrack, val frames: Int, val rate: Int)

    // During boot Android's package manager isn't up, so AudioTrack can't work out who's playing
    // ("Failed to resolve AttributionSource"). Name ourselves explicitly instead.
    private val bootContext = object : ContextWrapper(null) {
        private val who = AttributionSource.Builder(android.os.Process.myUid()).setPackageName("android").build()
        override fun getAttributionSource(): AttributionSource = who
        override fun getOpPackageName(): String = "android"
        override fun getDeviceId(): Int = 0
    }

    private fun load(f: File): Clip? {
        if (!f.exists()) return null
        val b = ByteBuffer.wrap(f.readBytes()).order(ByteOrder.LITTLE_ENDIAN)
        var rate = 44100; var ch = 1; var pos = 12; var dataAt = -1; var dataLen = 0
        while (pos + 8 <= b.limit()) {                       // walk the RIFF chunks
            val id = String(ByteArray(4) { b.get(pos + it) }); val len = b.getInt(pos + 4)
            if (id == "fmt ") { ch = b.getShort(pos + 10).toInt(); rate = b.getInt(pos + 12) }
            if (id == "data") { dataAt = pos + 8; dataLen = minOf(len, b.limit() - dataAt); break }
            pos += 8 + len + (len and 1)
        }
        if (dataAt < 0) return null
        val pcm = ByteArray(dataLen); b.position(dataAt); b.get(pcm)
        val track = AudioTrack.Builder()
            .setContext(bootContext)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build())
            .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT).setSampleRate(rate)
                .setChannelMask(if (ch == 2) AudioFormat.CHANNEL_OUT_STEREO else AudioFormat.CHANNEL_OUT_MONO).build())
            .setTransferMode(AudioTrack.MODE_STATIC).setBufferSizeInBytes(pcm.size).build()
        track.write(pcm, 0, pcm.size)
        return Clip(track, pcm.size / (2 * ch), rate)
    }

    private fun uptimeCs(): Long = (SystemClock.elapsedRealtime() / 10)

    private fun play(c: Clip, startCs: Long) {
        val late = uptimeCs() - startCs
        if (late > 0) {
            val skip = (late * c.rate / 100).toInt()
            if (skip >= c.frames - 100) return
            c.track.setPlaybackHeadPosition(skip)
        } else SystemClock.sleep(-late * 10)
        c.track.play()
    }

    @JvmStatic fun main(args: Array<String>) {
        val dir = File(args.getOrElse(0) { "/product/etc/goat" })
        val cues = File(args.getOrElse(1) { "/dev/goatfx" })
        val clips = mapOf("intro" to load(File(dir, "intro.wav")), "roar" to load(File(dir, "roar.wav")))
        println("goatfx: ready " + clips.filterValues { it != null }.keys)
        val done = mutableSetOf<String>()
        val until = SystemClock.elapsedRealtime() + 240_000
        while (SystemClock.elapsedRealtime() < until && done.size < clips.size) {
            for ((name, clip) in clips) {
                if (name in done) continue
                val cue = File(cues, name)
                if (!cue.exists()) continue
                val at = cue.readText().trim().toLongOrNull() ?: uptimeCs()
                done += name
                if (clip != null) play(clip, at)
            }
            SystemClock.sleep(5)
        }
        SystemClock.sleep(3500)                              // let the roar ring out
        clips.values.forEach { it?.track?.release() }
    }
}
