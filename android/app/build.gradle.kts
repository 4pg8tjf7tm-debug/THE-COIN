plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// El juego web compilado (carpeta dist) se empaqueta dentro de la aplicación: no necesita conexión.
val web = rootProject.file("web")

android {
    namespace = "es.aureo.juego"
    compileSdk = 35
    defaultConfig {
        applicationId = "es.aureo.juego"
        minSdk = 26
        targetSdk = 35
        versionCode = 5
        versionName = "1.3.0"
    }
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("web-assets"))
    // La clave no va en el repositorio público: sin ella se firma con la de depuración de cada ordenador, y ese APK no se instala encima del entregado.
    val clave = rootProject.file("clave-de-pruebas.keystore")
    if (clave.exists()) signingConfigs { getByName("debug") { storeFile = clave; storePassword = "android"; keyAlias = "androiddebugkey"; keyPassword = "android" } }
    buildTypes {
        release {
            isMinifyEnabled = false
            // Para publicar, crea tu propia clave y sustituye esta línea (ver LEEME.md).
            signingConfig = signingConfigs.getByName("debug")
        }
    }
    buildFeatures { buildConfig = true }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
    androidResources { noCompress += listOf("webp", "woff2", "bin") }
    lint { abortOnError = true; warningsAsErrors = false }
}

val copyWeb by tasks.registering(Sync::class) {
    from(web) { exclude("sw.js", "**/*.map") }
    into(layout.buildDirectory.dir("web-assets/www"))
    doFirst { require(web.resolve("index.html").exists()) { "Falta la carpeta android/web. Ejecuta «npm run android:web» en la raíz del proyecto." } }
}
tasks.named("preBuild") { dependsOn(copyWeb) }

dependencies {
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("com.google.ar:core:1.50.0")
    testImplementation("junit:junit:4.13.2")
}
