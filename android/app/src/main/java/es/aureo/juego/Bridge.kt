package es.aureo.juego

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import com.google.ar.core.ArCoreApk
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/** Puente con el juego. Todo lo que llega de JavaScript corre en otro hilo; aquí se devuelve al principal. */
class Bridge(private val a: MainActivity) {
    private val saves = SaveFiles(File(a.filesDir, "partidas"))
    private val turn = Latest(SystemClock::uptimeMillis, a::js)
    private val pose = Latest(SystemClock::uptimeMillis, a::js)
    private val motion = Motion(a) { x, y, z, w, h -> turn.push("window.aureo&&aureo.onMotion&&aureo.onMotion($x,$y,$z,$w,$h)") }
    private val place = Place(a, { lat, lon, acc, v -> a.js("window.aureo&&aureo.onFix&&aureo.onFix($lat,$lon,$acc,$v)") }, { a.js("window.aureo&&aureo.onLocError&&aureo.onLocError('$it')") })
    private val ar = ArTracking(a, { pose.push(it) }, { m -> a.js("window.aureo&&aureo.onTrackError&&aureo.onTrackError(${JSONObject.quote(m)})") })
    private val vib: Vibrator? = if (Build.VERSION.SDK_INT >= 31) (a.getSystemService(android.content.Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager)?.defaultVibrator else @Suppress("DEPRECATION") (a.getSystemService(android.content.Context.VIBRATOR_SERVICE) as? Vibrator)
    private val disk = java.util.concurrent.Executors.newSingleThreadExecutor { Thread(it, "aureo-disco") }
    private var wantPlace = false
    private var wantMotion = false

    init { runCatching { ArCoreApk.getInstance().checkAvailability(a) } }   // consulta asíncrona: la respuesta estará lista al abrir el detector

    private fun ui(f: () -> Unit) = a.runOnUiThread(f)

    @JavascriptInterface fun info(): String {
        val s = runCatching { ArCoreApk.getInstance().checkAvailability(a) }.getOrNull()
        val k = when {
            s == null || s.isUnsupported -> "no"
            s == ArCoreApk.Availability.SUPPORTED_INSTALLED -> "yes"
            s.isSupported -> "install"
            else -> "no"
        }
        return JSONObject().put("arcore", k).put("sdk", Build.VERSION.SDK_INT).put("model", Build.MODEL ?: "").put("version", BuildConfig.VERSION_NAME).toString()
    }

    @JavascriptInterface fun readSave(slot: String): String? = saves.read(slot)
    /** Guardado inmediato, solo para el cierre: bloquea hasta que el disco confirma. */
    @JavascriptInterface fun writeSave(slot: String, data: String) = saves.write(slot, data)
    /** Guardado normal: escribe en otro hilo para no parar el juego y avisa del resultado. */
    @JavascriptInterface fun saveLater(slot: String, data: String, id: Int) = disk.execute { val ok = runCatching { saves.write(slot, data) }.isSuccess; ui { a.js("window.aureo&&aureo.onSaved&&aureo.onSaved($id,$ok)") } }

    @JavascriptInterface fun vibrate(pattern: String) {
        val v = vib ?: return
        if (!v.hasVibrator()) return
        val p = runCatching { JSONArray(pattern).let { j -> LongArray(j.length()) { j.getLong(it).coerceIn(0, 400) } } }.getOrNull() ?: return
        if (p.isEmpty() || p.all { it == 0L }) { v.cancel(); return }
        val (t, amp) = Haptic.wave(p)
        v.vibrate(if (v.hasAmplitudeControl()) VibrationEffect.createWaveform(t, amp, -1) else VibrationEffect.createWaveform(longArrayOf(0) + p, -1))
    }

    @JavascriptInterface fun startLocation() = ui {
        wantPlace = true
        if (a.allowed(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) place.start()
        else a.ask(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION) { ok -> if (ok) { if (wantPlace) place.start() } else a.js("window.aureo&&aureo.onLocError&&aureo.onLocError('denied')") }
    }
    @JavascriptInterface fun stopLocation() = ui { wantPlace = false; place.stop() }
    @JavascriptInterface fun startMotion() = ui { wantMotion = true; motion.start() }
    @JavascriptInterface fun stopMotion() = ui { wantMotion = false; motion.stop() }
    @JavascriptInterface fun startTracking() = ui { a.ask(Manifest.permission.CAMERA) { ok -> if (ok) ar.start() else a.js("window.aureo&&aureo.onTrackError&&aureo.onTrackError('camara')") } }
    @JavascriptInterface fun stopTracking() = ui { ar.stop() }
    @JavascriptInterface fun keepAwake(on: Boolean) = ui { a.keepAwake(on) }
    @JavascriptInterface fun openSettings() = ui { runCatching { a.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", a.packageName, null))) } }
    @JavascriptInterface fun exit() = ui { a.moveTaskToBack(true) }

    @JavascriptInterface fun exportFile(name: String, data: String) = ui {
        a.file(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name)) { u ->
            val ok = u != null && runCatching { a.contentResolver.openOutputStream(u, "wt")!!.use { it.write(data.toByteArray()) } }.isSuccess
            a.js("window.aureo&&aureo.onExport&&aureo.onExport($ok)")
        }
    }
    @JavascriptInterface fun importFile() = ui {
        a.file(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")) { u ->
            val s = u?.let { runCatching { a.contentResolver.openInputStream(it)!!.use { i -> i.readNBytesCompat(40_000_000).toString(Charsets.UTF_8) } }.getOrNull() }
            a.js("window.aureo&&aureo.onImport&&aureo.onImport(${if (s == null) "null" else JSONObject.quote(s)})")
        }
    }

    fun pause() { place.stop(); motion.stop(); ar.stop(); vib?.cancel() }
    fun resume() { if (wantMotion) motion.start(); if (wantPlace && a.allowed(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) place.start() }
    fun close() { pause(); ar.close(); disk.shutdown() }
}

private fun java.io.InputStream.readNBytesCompat(max: Int): ByteArray {
    val o = java.io.ByteArrayOutputStream(); val b = ByteArray(65536)
    while (true) { val n = read(b); if (n < 0) break; o.write(b, 0, n); require(o.size() <= max) { "archivo demasiado grande" } }
    return o.toByteArray()
}
