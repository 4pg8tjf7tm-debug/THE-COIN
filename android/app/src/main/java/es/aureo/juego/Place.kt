package es.aureo.juego

import android.annotation.SuppressLint
import android.content.Context
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Looper

/** Ubicación en primer plano, sin servicios de Google. Se detiene al salir del juego. */
class Place(ctx: Context, private val fix: (Double, Double, Float, Float) -> Unit, private val error: (String) -> Unit) : LocationListener {
    private val m = ctx.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    private var on = false

    @SuppressLint("MissingPermission")
    fun start() {
        if (on) return
        val all = m.allProviders
        val use = buildList { if (Build.VERSION.SDK_INT >= 31 && LocationManager.FUSED_PROVIDER in all) add(LocationManager.FUSED_PROVIDER); if (LocationManager.GPS_PROVIDER in all) add(LocationManager.GPS_PROVIDER); if (isEmpty() && LocationManager.NETWORK_PROVIDER in all) add(LocationManager.NETWORK_PROVIDER) }
        if (use.none { runCatching { m.isProviderEnabled(it) }.getOrDefault(false) }) error("unavailable")
        for (p in use) runCatching { m.requestLocationUpdates(p, 1000L, 0f, this, Looper.getMainLooper()); on = true }
        if (!on) { error("unavailable"); return }
        use.mapNotNull { runCatching { m.getLastKnownLocation(it) }.getOrNull() }.filter { System.currentTimeMillis() - it.time < 20_000 }.minByOrNull { it.accuracy }?.let { onLocationChanged(it) }
    }
    fun stop() { if (on) { on = false; m.removeUpdates(this) } }

    override fun onLocationChanged(l: Location) = fix(l.latitude, l.longitude, if (l.hasAccuracy()) l.accuracy else 50f, if (l.hasSpeed()) l.speed else -1f)
    override fun onProviderDisabled(p: String) { if (on && runCatching { !m.isProviderEnabled(LocationManager.GPS_PROVIDER) }.getOrDefault(true)) error("unavailable") }
    override fun onProviderEnabled(p: String) = Unit
    @Deprecated("Solo la llaman versiones antiguas") override fun onStatusChanged(p: String?, s: Int, e: Bundle?) = Unit
}
