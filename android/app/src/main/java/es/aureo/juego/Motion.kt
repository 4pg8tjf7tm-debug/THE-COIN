package es.aureo.juego

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager

/**
 * Orientación fusionada por el sistema (giroscopio + acelerómetro), sin magnetómetro para que un coche o una farola no la tuerzan.
 * El rumbo al norte sí usa brújula y solo sirve para orientar el mapa.
 */
class Motion(ctx: Context, private val out: (Float, Float, Float, Float, Float) -> Unit) : SensorEventListener {
    private val m = ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val game = m.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR) ?: m.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
    private val north = m.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)
    private var on = false
    private var heading = -999f
    private val r = FloatArray(9)
    private val q = FloatArray(4)
    private val c = FloatArray(4)

    fun start() {
        if (on || game == null) return
        on = true; m.registerListener(this, game, SensorManager.SENSOR_DELAY_GAME)
        if (north != null && north != game) m.registerListener(this, north, SensorManager.SENSOR_DELAY_UI)
    }
    fun stop() { if (on) { on = false; m.unregisterListener(this) } }

    override fun onSensorChanged(e: SensorEvent) {
        if (e.sensor.type == Sensor.TYPE_ROTATION_VECTOR) { SensorManager.getRotationMatrixFromVector(r, e.values); heading = Pose.heading(r); if (e.sensor != game) return }
        SensorManager.getQuaternionFromVector(q, e.values)      // w, x, y, z
        Pose.camera(q, c); out(c[0], c[1], c[2], c[3], heading)
    }
    override fun onAccuracyChanged(s: Sensor?, a: Int) = Unit
}
