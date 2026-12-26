package es.aureo.juego

/** Frecuencia de pantalla que conviene pedir: la más cercana a 60 Hz sin bajar de ahí. */
object Refresh {
    fun pick(rates: List<Float>): Float? = rates.filter { it >= 59f }.minOrNull()
}
