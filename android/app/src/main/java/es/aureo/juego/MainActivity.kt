package es.aureo.juego

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader

/**
 * La interfaz, el terreno y las reglas del juego son los mismos que en la web; lo que un navegador no puede dar
 * (seguimiento ARCore, sensores fusionados, vibración fina, guardado en archivo) lo pone el código nativo.
 */
class MainActivity : Activity() {
    lateinit var web: WebView
        private set
    private lateinit var bridge: Bridge
    private var pending: ((Boolean) -> Unit)? = null
    private var pendingFile: ((Uri?) -> Unit)? = null

    @SuppressLint("SetJavaScriptEnabled", "JavascriptInterface")
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        immersive()
        calm()
        web = WebView(this)
        web.setBackgroundColor(0xFF0F2927.toInt())
        web.overScrollMode = View.OVER_SCROLL_NEVER
        web.isHapticFeedbackEnabled = false
        web.setOnLongClickListener { true }
        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
            setSupportZoom(false)
            textZoom = 100
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        val assets = WebViewAssetLoader.Builder().addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this)).build()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val own = assets.shouldInterceptRequest(request.url)
                if (own?.data != null) { Mime.fix(request.url.path)?.let { own.mimeType = it }; return own }
                // Nada sale a la red, ni siquiera por error.
                return WebResourceResponse("text/plain", "utf-8", 404, "No disponible", emptyMap(), "".byteInputStream())
            }
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                if (request.url.scheme == "https") runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                return true
            }
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { recreate(); return true }
        }
        web.webChromeClient = object : WebChromeClient() {
            /** Alternativa sin ARCore: el juego analiza la cámara en el propio móvil. Solo vídeo y solo para el juego. */
            override fun onPermissionRequest(r: PermissionRequest) = runOnUiThread {
                if (r.origin.host == HOST && r.resources.contentEquals(arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE))) ask(Manifest.permission.CAMERA) { ok -> if (ok) r.grant(r.resources) else r.deny() } else r.deny()
            }
        }
        bridge = Bridge(this)
        web.addJavascriptInterface(bridge, "AureoNative")
        setContentView(web)
        web.loadUrl(START + (intent?.getStringExtra("consulta")?.takeIf { BuildConfig.DEBUG }?.let { "?$it" } ?: ""))
    }

    /** En pantallas de 90–144 Hz pide 60: el juego dibuja a 60 y así la gráfica no trabaja para fotogramas que nadie ve. */
    @Suppress("DEPRECATION")
    private fun calm() {
        val d = windowManager.defaultDisplay; val now = d.mode
        val m = Refresh.pick(d.supportedModes.filter { it.physicalWidth == now.physicalWidth && it.physicalHeight == now.physicalHeight }.map { it.refreshRate }) ?: return
        window.attributes = window.attributes.apply { preferredRefreshRate = m }
    }

    private fun immersive() = WindowInsetsControllerCompat(window, window.decorView).run {
        systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        hide(WindowInsetsCompat.Type.systemBars())
    }

    fun js(code: String) { web.evaluateJavascript(code, null) }
    fun js(code: String, done: () -> Unit) { web.evaluateJavascript(code) { done() } }

    fun keepAwake(on: Boolean) { if (on) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }

    fun allowed(vararg p: String) = p.any { checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }
    fun ask(vararg p: String, then: (Boolean) -> Unit) { if (allowed(*p)) { then(true); return }; pending?.invoke(false); pending = then; requestPermissions(p.toList().toTypedArray(), 7) }
    override fun onRequestPermissionsResult(code: Int, names: Array<out String>, results: IntArray) {
        super.onRequestPermissionsResult(code, names, results)
        if (code == 7) { val f = pending; pending = null; f?.invoke(results.any { it == PackageManager.PERMISSION_GRANTED }) }
    }

    fun file(i: Intent, then: (Uri?) -> Unit) { pendingFile?.invoke(null); pendingFile = then; try { @Suppress("DEPRECATION") startActivityForResult(i, 8) } catch (_: Exception) { pendingFile = null; then(null) } }
    @Deprecated("API clásica: evita depender de AppCompat")
    override fun onActivityResult(code: Int, result: Int, data: Intent?) {
        @Suppress("DEPRECATION") super.onActivityResult(code, result, data)
        if (code == 8) { val f = pendingFile; pendingFile = null; f?.invoke(if (result == RESULT_OK) data?.data else null) }
    }

    @SuppressLint("GestureBackNavigation")
    @Deprecated("El juego decide qué cierra el botón atrás")
    override fun onBackPressed() { web.evaluateJavascript("window.aureo&&window.aureo.back?String(window.aureo.back()):'false'") { if (it?.contains("true") != true) moveTaskToBack(true) } }

    override fun onWindowFocusChanged(has: Boolean) { super.onWindowFocusChanged(has); if (has) immersive() }
    override fun onPause() { bridge.pause(); web.onPause(); super.onPause() }
    override fun onResume() { super.onResume(); web.onResume(); bridge.resume() }
    override fun onDestroy() { bridge.close(); web.destroy(); super.onDestroy() }

    companion object {
        const val HOST = WebViewAssetLoader.DEFAULT_DOMAIN
        const val START = "https://$HOST/assets/www/index.html"
    }
}
