package es.aureo.juego

import android.app.Activity
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import com.google.ar.core.ArCoreApk
import com.google.ar.core.CameraConfig
import com.google.ar.core.CameraConfigFilter
import com.google.ar.core.Config
import com.google.ar.core.Plane
import com.google.ar.core.Session
import com.google.ar.core.TrackingFailureReason
import com.google.ar.core.TrackingState
import java.util.EnumSet

/**
 * Odometría visual-inercial de ARCore. La imagen de la cámara solo existe en la memoria gráfica mientras ARCore la analiza:
 * no se muestra, no se guarda y la aplicación no tiene permiso de Internet para enviarla.
 */
class ArTracking(private val a: Activity, private val js: (String) -> Unit, private val fail: (String) -> Unit) {
    private var session: Session? = null
    @Volatile private var run: Loop? = null
    private var asked = false

    fun start() {
        if (run != null) return
        try {
            if (session == null) {
                if (ArCoreApk.getInstance().requestInstall(a, !asked) == ArCoreApk.InstallStatus.INSTALL_REQUESTED) { asked = true; fail("instalando"); return }
                session = Session(a).also { s ->
                    light(s)
                    s.configure(Config(s).apply {
                        planeFindingMode = Config.PlaneFindingMode.HORIZONTAL
                        lightEstimationMode = Config.LightEstimationMode.DISABLED
                        updateMode = Config.UpdateMode.BLOCKING          // el hilo duerme hasta que hay imagen nueva: 30 vueltas por segundo, no 300
                        focusMode = Config.FocusMode.AUTO
                        depthMode = Config.DepthMode.DISABLED
                    })
                }
            }
            session!!.resume()
            run = Loop(session!!).also { it.start() }
        } catch (e: Throwable) { run = null; fail(e.javaClass.simpleName) }
    }

    /** La imagen no se enseña, así que se pide la textura más pequeña a 30 FPS: menos memoria, menos calor y la misma odometría. */
    private fun light(s: Session) = runCatching {
        val l = s.getSupportedCameraConfigs(CameraConfigFilter(s).setTargetFps(EnumSet.of(CameraConfig.TargetFps.TARGET_FPS_30)))
        l.minByOrNull { it.textureSize.width.toLong() * it.textureSize.height + it.imageSize.width.toLong() * it.imageSize.height }?.let { s.cameraConfig = it }
    }

    fun stop() { val l = run ?: return; run = null; l.alive = false; l.join(800); runCatching { session?.pause() } }
    fun close() { stop(); session?.close(); session = null }

    private inner class Loop(val s: Session) : Thread("aureo-ar") {
        @Volatile var alive = true
        private var dpy: EGLDisplay = EGL14.EGL_NO_DISPLAY
        private var ctx: EGLContext = EGL14.EGL_NO_CONTEXT
        private var srf: EGLSurface = EGL14.EGL_NO_SURFACE

        override fun run() {
            try {
                gl(); val t = IntArray(1); GLES20.glGenTextures(1, t, 0); GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, t[0]); s.setCameraTextureName(t[0])
                @Suppress("DEPRECATION") val rot = a.windowManager.defaultDisplay.rotation
                s.setDisplayGeometry(rot, 1080, 1920)
                var last = 0L; var floor = Float.NaN; var n = 0
                while (alive) {
                    val f = s.update(); if (f.timestamp == last) { sleep(3); continue }; last = f.timestamp
                    val c = f.camera
                    if (c.trackingState == TrackingState.TRACKING) {
                        val p = c.displayOrientedPose
                        if (n++ % 15 == 0) floor = Floor.pick(s.getAllTrackables(Plane::class.java).filter { it.trackingState == TrackingState.TRACKING && it.subsumedBy == null && it.type == Plane.Type.HORIZONTAL_UPWARD_FACING }.map { Floor.Candidate(it.centerPose.ty(), it.extentX * it.extentZ) }, p.ty(), floor)
                        send(p.tx(), p.ty(), p.tz(), p.qx(), p.qy(), p.qz(), p.qw(), 1, "", if (floor.isNaN()) -999f else floor)
                    } else send(0f, 0f, 0f, 0f, 0f, 0f, 1f, 0, reason(c.trackingFailureReason), -999f)
                }
            } catch (e: Throwable) { if (alive) a.runOnUiThread { run = null; runCatching { s.pause() }; fail(e.javaClass.simpleName) } } finally { free() }
        }
        private fun send(x: Float, y: Float, z: Float, qx: Float, qy: Float, qz: Float, qw: Float, st: Int, why: String, fl: Float) = a.runOnUiThread { if (alive) js("window.aureo&&aureo.onPose&&aureo.onPose($x,$y,$z,$qx,$qy,$qz,$qw,$st,'$why',$fl)") }

        private fun gl() {
            dpy = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY); val v = IntArray(2); check(EGL14.eglInitialize(dpy, v, 0, v, 1))
            val cs = arrayOfNulls<EGLConfig>(1); val n = IntArray(1)
            check(EGL14.eglChooseConfig(dpy, intArrayOf(EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT, EGL14.EGL_RED_SIZE, 8, EGL14.EGL_NONE), 0, cs, 0, 1, n, 0) && n[0] > 0)
            ctx = EGL14.eglCreateContext(dpy, cs[0], EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
            srf = EGL14.eglCreatePbufferSurface(dpy, cs[0], intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0); check(EGL14.eglMakeCurrent(dpy, srf, srf, ctx))
        }
        private fun free() { if (dpy != EGL14.EGL_NO_DISPLAY) { EGL14.eglMakeCurrent(dpy, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT); EGL14.eglDestroySurface(dpy, srf); EGL14.eglDestroyContext(dpy, ctx); EGL14.eglReleaseThread() } }
    }

    companion object {
        /** Clave que entiende el juego para explicar qué pasa. */
        fun reason(r: TrackingFailureReason?): String = when (r) {
            TrackingFailureReason.INSUFFICIENT_LIGHT -> "dark"
            TrackingFailureReason.INSUFFICIENT_FEATURES -> "features"
            TrackingFailureReason.EXCESSIVE_MOTION -> "motion"
            TrackingFailureReason.CAMERA_UNAVAILABLE -> "camera"
            TrackingFailureReason.NONE -> "start"
            else -> "limited"
        }
    }
}

/** El suelo es el plano horizontal grande situado a la altura de los pies; un banco o una mesa no valen. */
object Floor {
    data class Candidate(val y: Float, val area: Float)
    fun pick(l: List<Candidate>, cam: Float, prev: Float): Float {
        val ok = l.filter { cam - it.y in 0.7f..1.9f && it.area > 0.12f }
        val low = ok.minOfOrNull { it.y } ?: return prev
        val y = ok.filter { it.y < low + 0.12f }.maxBy { it.area }.y
        return if (prev.isNaN()) y else prev + (y - prev) * 0.25f
    }
}
