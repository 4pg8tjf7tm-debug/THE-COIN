package es.aureo.juego

/** Tipos que Android no adivina bien y que el navegador exige correctos (módulos, fuentes, manifiesto). */
object Mime {
    fun fix(path: String?): String? = when (path?.substringAfterLast('.')?.lowercase()) {
        "js", "mjs" -> "text/javascript"
        "css" -> "text/css"
        "json" -> "application/json"
        "webmanifest" -> "application/manifest+json"
        "woff2" -> "font/woff2"
        "webp" -> "image/webp"
        "svg" -> "image/svg+xml"
        "bin" -> "application/octet-stream"
        else -> null
    }
}
