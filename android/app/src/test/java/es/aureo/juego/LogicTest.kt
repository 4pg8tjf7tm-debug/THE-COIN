package es.aureo.juego

import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import kotlin.math.cos
import kotlin.math.sin

class LogicTest {
    @get:Rule val tmp = TemporaryFolder()

    private fun fwd(q: FloatArray): FloatArray { val (x, y, z, w) = q; return floatArrayOf(-2 * (x * z + w * y), -2 * (y * z - w * x), -(1 - 2 * (x * x + y * y))) }
    /** Móvil en vertical inclinado `t` grados desde tumbado (0 = pantalla al cielo, 90 = de pie), mirando al norte. */
    private fun tilt(t: Double) = floatArrayOf(cos(Math.toRadians(t) / 2).toFloat(), sin(Math.toRadians(t) / 2).toFloat(), 0f, 0f)

    @Test fun tumbadoMiraAlSuelo() { val o = FloatArray(4); Pose.camera(tilt(0.0), o); val f = fwd(o); assertEquals(-1f, f[1], 1e-5f) }
    @Test fun dePieMiraAlHorizonteNorte() { val o = FloatArray(4); Pose.camera(tilt(90.0), o); val f = fwd(o); assertEquals(0f, f[1], 1e-5f); assertEquals(-1f, f[2], 1e-5f) }
    @Test fun inclinado45() { val o = FloatArray(4); Pose.camera(tilt(45.0), o); assertEquals(-0.7071f, fwd(o)[1], 1e-4f) }
    @Test fun alCielo() { val o = FloatArray(4); Pose.camera(tilt(180.0), o); assertEquals(1f, fwd(o)[1], 1e-5f) }
    @Test fun unitario() { val o = FloatArray(4); Pose.camera(floatArrayOf(.5f, .5f, -.5f, .5f), o); assertEquals(1f, o.sumOf { (it * it).toDouble() }.toFloat(), 1e-5f) }

    @Test fun rumbo() {
        val id = floatArrayOf(1f, 0f, 0f, 0f, 1f, 0f, 0f, 0f, 1f)                 // tumbado, borde superior al norte
        assertEquals(0f, Pose.heading(id), 1e-3f)
        val este = floatArrayOf(0f, 1f, 0f, -1f, 0f, 0f, 0f, 0f, 1f)             // girado 90° a la derecha
        assertEquals(90f, Pose.heading(este), 1e-3f)
        val pie = floatArrayOf(1f, 0f, 0f, 0f, 0f, -1f, 0f, 1f, 0f)              // de pie, cámara al norte
        assertEquals(0f, Pose.heading(pie), 1e-3f)
    }

    @Test fun guardaYRecupera() { val s = SaveFiles(tmp.root); assertNull(s.read("aureo")); s.write("aureo", "{\"ñ\":1}"); s.write("aureo", "{\"v\":2}"); assertEquals("{\"v\":2}", s.read("aureo")) }
    @Test fun recuperaLaCopiaSiFaltaElOriginal() { val s = SaveFiles(tmp.root); s.write("a", "uno"); s.write("a", "dos"); File(tmp.root, "a.json").writeText(""); assertEquals("uno", s.read("a")) }
    @Test fun ranuraSinRutas() { val s = SaveFiles(tmp.root); s.write("../../x", "z"); assertEquals("z", s.read("../../x")); assertTrue(tmp.root.listFiles()!!.all { it.parentFile == tmp.root && !it.name.contains("/") }) }

    @Test fun suelo() {
        val banco = Floor.Candidate(-.75f, .4f); val piso = Floor.Candidate(-1.3f, 2f); val mesa = Floor.Candidate(-.3f, 3f)
        assertEquals(-1.3f, Floor.pick(listOf(banco, piso, mesa), 0f, Float.NaN), 1e-5f)
        assertTrue(Floor.pick(emptyList(), 0f, Float.NaN).isNaN()); assertEquals(-1.2f, Floor.pick(emptyList(), 0f, -1.2f), 0f)
        assertEquals(-1.225f, Floor.pick(listOf(piso), 0f, -1.2f), 1e-4f)
    }

    @Test fun vibracion() { val (t, a) = Haptic.wave(longArrayOf(18, 40, 26)); assertEquals(t.size, a.size); assertEquals(0, a[1]); assertTrue(a[0] in 1..255 && a[2] > a[0]) }
    @Test fun vibracionCreceConLaSenal() { val a = listOf(16L, 22L, 35L, 52L).map { Haptic.wave(longArrayOf(it)).second[0] }; assertEquals(a.sorted(), a); assertTrue(a[0] < a[3]); assertEquals(255, Haptic.wave(longArrayOf(85)).second[0]) }
    @Test fun pantalla() { assertEquals(60f, Refresh.pick(listOf(60f, 90f, 120f))!!, 0f); assertEquals(59.94f, Refresh.pick(listOf(120f, 59.94f, 48f))!!, 0f); assertEquals(90f, Refresh.pick(listOf(90f, 30f))!!, 0f); assertNull(Refresh.pick(listOf(30f))) }
    @Test fun tipos() { assertEquals("text/javascript", Mime.fix("/assets/www/assets/index-1.js")); assertEquals("application/octet-stream", Mime.fix("/a/b.bin")); assertNull(Mime.fix("/a/b.html")) }

    @Test fun soloViajaLaUltimaLectura() {
        var t = 0L; val sent = mutableListOf<String>(); val acks = mutableListOf<() -> Unit>(); val c = Latest({ t }) { v, ok -> sent += v; acks += ok }
        c.push("1"); c.push("2"); c.push("3"); assertEquals(listOf("1"), sent)
        acks[0](); assertEquals(listOf("1", "3"), sent); acks[1](); c.push("4"); assertEquals(listOf("1", "3", "4"), sent)
        t = 1500; c.push("5"); assertEquals("5", sent.last())                    // la página se recargó y no contestó
        c.push("6"); acks[2](); assertEquals("5", sent.last()); acks[3](); assertEquals("6", sent.last())
    }
}
