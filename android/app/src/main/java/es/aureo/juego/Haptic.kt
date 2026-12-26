package es.aureo.juego

/** Convierte [vibra, pausa, vibra…] en una onda con intensidad: los toques cortos son suaves y los largos, plenos. */
object Haptic {
    fun wave(p: LongArray): Pair<LongArray, IntArray> = p to IntArray(p.size) { i -> if (i % 2 == 1) 0 else (70 + p[i] * 5).coerceIn(70, 255).toInt() }
}
