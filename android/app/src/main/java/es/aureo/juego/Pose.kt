package es.aureo.juego

import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.sqrt

/** Cambios de ejes. Android mide «este, norte, arriba»; el juego usa «derecha, arriba, atrás». */
object Pose {
    private val S = sqrt(0.5f)

    /** @param q orientación de Android (w, x, y, z) @param o cámara trasera en ejes del juego (x, y, z, w), móvil en vertical */
    fun camera(q: FloatArray, o: FloatArray) {
        // rotación de −90° en X: (E, N, U) → (E, U, −N). La cámara mira a −Z del móvil, igual que en el juego: no hace falta otra.
        val w = q[0]; val x = q[1]; val y = q[2]; val z = q[3]
        o[0] = S * (x - w); o[1] = S * (y + z); o[2] = S * (z - y); o[3] = S * (w + x)
    }

    /** Rumbo de la cámara respecto al norte, en grados; con el móvil casi tumbado se usa su borde superior. */
    fun heading(r: FloatArray): Float {
        val fe = -r[2]; val fn = -r[5]; val fu = -r[8]
        val (e, n) = if (abs(fu) > .72f) { val s = if (fu < 0) 1f else -1f; Pair(r[1] * s, r[4] * s) } else Pair(fe, fn)
        return ((Math.toDegrees(atan2(e, n).toDouble()) + 360) % 360).toFloat()
    }
}
