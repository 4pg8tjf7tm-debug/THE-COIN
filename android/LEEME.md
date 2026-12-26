# The Coin para Android

Android 8.0 o posterior. La pantalla, el terreno y las reglas son los mismos que en la web y van dentro de la aplicación; lo nativo añade:

- **ARCore** (seguimiento con cámara y sensores a la vez) en los móviles compatibles. En los demás se usa la cámara de forma aproximada o solo el giro del móvil.
- Orientación con los sensores fusionados del sistema, vibración con intensidad y partida guardada en archivo privado.
- **Sin permiso de Internet**: la aplicación no puede enviar nada.

## Instalar el APK

1. Copia `The-Coin-1.2.0.apk` al móvil y ábrelo. Si ya tienes una versión anterior (se llamaba Áureo), **no la desinstales**: se instala encima, cambia de nombre y de icono, y la partida se conserva.
2. Android pedirá permiso para instalar aplicaciones de ese origen: acéptalo solo para este archivo.
3. Play Protect puede avisar porque la aplicación no viene de Google Play.

Si tu móvil es compatible con ARCore y no lo tiene, el juego ofrece instalarlo en Ajustes («Servicios de Google Play para RA», gratuito).

## Pasar la partida de la web

En la web: Más → Ajustes → Guardar una copia. En Android: Más → Ajustes → Cargar una copia. Se suman las colecciones sin duplicar.

## Compilar

Hace falta Android Studio reciente, o JDK 17 o posterior con el SDK de Android 35.

1. Abre esta carpeta (`android`) en Android Studio y espera a que termine de sincronizar.
2. Conecta el móvil con la depuración USB activada y pulsa Ejecutar.

Desde la terminal, dentro de esta carpeta:

```bash
./gradlew :app:testDebugUnitTest :app:assembleRelease
```

El resultado queda en `app/build/outputs/apk/release/`.

`web/` contiene el juego web compilado. Si cambias el código web, actualízalo desde la raíz del proyecto con `npm run android:web`.

## Antes de publicarla en Google Play

El APK entregado está firmado con una clave de pruebas, que va en la entrega pero no en el repositorio público. Si compilas desde el repositorio, tu APK llevará la clave de depuración de tu ordenador y Android no dejará instalarlo encima del entregado. Crea la tuya (Build → Generate Signed App Bundle), cámbiala en `app/build.gradle.kts` y guárdala bien: sin ella no podrás publicar actualizaciones.
