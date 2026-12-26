<img src="public/icons/icon-192.png" width="112" alt="Logotipo: una moneda con el mundo en relieve sobre la arena">

# The Coin

**Jugar: https://4pg8tjf7tm-debug.github.io/THE-COIN/** (ábrelo en el móvil)

Un juego de detector de metales para el móvil. Caminas por Valladolid de verdad, escuchas los pitidos, excavas la arena con el dedo y te quedas monedas reales de todo el mundo, de la Antigüedad al euro. Un solo jugador, sin cuentas, sin anuncios y sin servidor. Todo es virtual: no detecta metal de verdad.

vdp games

## Cómo se juega

1. El tutorial es obligatorio, dura menos de un minuto y se hace desde casa. Su moneda es la primera de tu colección.
2. Sal a la calle y abre el detector. Solo te mueves si te mueves tú: no hay palanca.
3. Pitidos separados, lejos; seguidos, cerca. Cuando suenen dos notas agudas alternas, excava.
4. La moneda va a tu Colección y suma a tu botín. Las repetidas también se acumulan y suman.

Mira siempre por dónde vas y juega en sitios seguros.

## Instalarlo

| Móvil | Cómo |
|---|---|
| iPhone | Abre el enlace en Safari, toca Compartir y «Añadir a pantalla de inicio». Permite ubicación y movimiento. Deja el pulgar apoyado en la pantalla para notar la vibración |
| Android, app | Descarga [the-coin.apk](https://4pg8tjf7tm-debug.github.io/THE-COIN/the-coin.apk) y ábrelo. Android pedirá permiso para instalar aplicaciones de ese origen |
| Android, web | Abre el enlace en Chrome y elige «Instalar aplicación» |

Después de la primera visita funciona sin conexión.

## Privacidad

Tu ubicación se usa solo dentro del móvil. No se envía, no se publica y no se guarda el recorrido. La cámara es opcional y sus imágenes no salen del aparato.

## Publicarlo en otro sitio

`npm run build` genera `dist`. Súbela tal cual a cualquier alojamiento estático **con HTTPS**; funciona en una subcarpeta. Sin HTTPS el navegador no da ubicación, sensores ni cámara, y solo se pueden ver el mapa, el tutorial y la colección. Cambia `homepage` en `package.json` por tu dirección.

## Trabajar con el código

Hace falta Node 20 o posterior.

```bash
npm install
npm run dev        # http://127.0.0.1:5173
npm run build      # genera dist/
npm test           # pruebas de reglas, arena, seguimiento y catálogo
```

Direcciones útiles: `?modo=prueba` simula posición y movimientos, solo en el servidor de desarrollo y con partida aparte. `?depurar` añade el panel de desarrollo, también con su propia partida.

| Carpeta | Contenido |
|---|---|
| `src/core` | Reglas sin interfaz: tesoros, señal, ritmo de los pitidos, filtro GPS, arena, probabilidades, guardado, seguimiento por cámara y gobierno del rendimiento (`pacer.ts`) |
| `src/render` | Mapa, detector, excavación y monedas en 3D |
| `src/platform` | Ubicación, sensores, cámara, WebXR y puente con Android |
| `src/ui`, `src/audio` | Pantallas y sonido (sintetizado, sin archivos) |
| `public/data`, `public/coins` | Mapa, puntos seguros, catálogo y fotografías |
| `tools` | Generadores del mapa, el catálogo, los iconos y la versión sin conexión |
| `android` | Aplicación Android (ver `android/LEEME.md`) |
| `docs` | Catálogo completo, fuentes y pruebas |

### Rendimiento

El juego mide lo que tarda cada fotograma y ajusta solo la resolución, el nivel de detalle y, si hace falta, un tope de 30 FPS. En Ajustes se puede fijar Alta, Media o Baja. `?depurar` muestra nivel, resolución, FPS, llamadas y triángulos.

```bash
npm run build && npm run preview                       # en otra terminal
node tests/e2e/comparar.mjs detector media             # mapa, detector, excavar o hallazgo; alta, media o baja
node tests/e2e/senal.mjs atascado                      # pitidos y vibraciones con la pantalla frenada
node tests/e2e/tutorial.mjs dedo                       # tutorial obligatorio y su moneda
node tests/e2e/iphone.mjs                              # vibración con el pulgar en iPhone
node tests/e2e/pruebas.mjs sin-luz                   # la cámara se queda sin luz y la recupera; «noche», una búsqueda a oscuras
node tests/e2e/portada.mjs                             # la entrada, sin tocar nada
npx vite-node tools/medir_monedas.ts                   # cuántas monedas hay y a qué distancia
```

### Añadir otra ciudad

`tools/fetch_map.py` y `tools/build_map.py` descargan y preparan una zona; `tools/build_streets.py` calcula las aceras de cada calle. Después se registra otra `Region` en `src/core/geo.ts`.

### Añadir monedas o fotografías

Las fichas propias están en `tools/catalog/*.txt`; `tools/catalog/build.py` las une. Para una fotografía con licencia, guarda `public/coins/<id>_a.webp` y `_b.webp` (768 px, fondo transparente), sus miniaturas en `public/coins/t/` y pon `ph: 1` en la ficha.

## Fuentes y licencias

El mapa usa datos de OpenStreetMap, Overture Maps y el IGN; las fotografías de monedas tienen licencia libre o están en dominio público. El detalle y los autores están en [docs/FUENTES.md](docs/FUENTES.md) y dentro del juego, en Más, Acerca de The Coin.
