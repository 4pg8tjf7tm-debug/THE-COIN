package es.aureo.juego

/**
 * Canal de «último valor». Como mucho hay un envío en curso: si la página va lenta, las lecturas intermedias se descartan
 * en vez de hacer cola, y el detector nunca responde con retraso. Se usa siempre desde el mismo hilo.
 */
class Latest(private val now: () -> Long, private val send: (String, () -> Unit) -> Unit) {
    private var since = -1L
    private var next: String? = null
    private var turn = 0

    fun push(v: String) {
        // Si la página se recarga a mitad, su respuesta no llega nunca: pasado un segundo se sigue.
        if (since >= 0 && now() - since < 1000) { next = v; return }
        val mine = ++turn; since = now(); next = null
        send(v) { if (mine == turn) { since = -1; next?.let { next = null; push(it) } } }
    }
}
