package es.aureo.juego

import java.io.File
import java.io.FileOutputStream

/** Partidas en archivos privados. Escritura atómica: si el móvil se apaga a mitad, queda la versión anterior completa. */
class SaveFiles(private val dir: File) {
    init { dir.mkdirs() }
    private fun f(slot: String) = File(dir, slot.replace(Regex("[^A-Za-z0-9._-]"), "_").take(60) + ".json")

    @Synchronized fun read(slot: String): String? {
        val a = f(slot)
        return listOf(a, File(a.path + ".bak")).firstNotNullOfOrNull { x -> runCatching { x.takeIf { it.length() > 0 }?.readText() }.getOrNull() }
    }

    @Synchronized fun write(slot: String, data: String) {
        dir.mkdirs()
        val a = f(slot); val tmp = File(a.path + ".tmp"); val bak = File(a.path + ".bak")
        FileOutputStream(tmp).use { it.write(data.toByteArray()); it.fd.sync() }
        if (a.exists()) { bak.delete(); a.renameTo(bak) }
        if (!tmp.renameTo(a)) { bak.renameTo(a); throw java.io.IOException("No se ha podido guardar la partida") }
    }
}
