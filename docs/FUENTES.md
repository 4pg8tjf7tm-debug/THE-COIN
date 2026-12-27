# Fuentes, licencias y límites del contenido

## Catálogo: 3.329 tipos de moneda

| Origen | Fichas |
|---|---|
| Smithsonian Open Access, National Numismatic Collection (CC0) | 2.153 |
| Banco Central Europeo y Diario Oficial de la UE | 873 |
| Fichas propias redactadas con catálogos de referencia | 298 |
| Catálogos de 2026 (emisiones recientes, pendientes de publicación oficial completa) | 5 |

Lista completa con probabilidad, valor y procedencia: `catalogo.csv`.

**Euros: 878.** 297 de circulación (ocho valores por cada uno de los 25 emisores, con sus cambios de diseño) y 581 conmemorativas de 2 € hasta 2026, de ellas 84 de emisiones conjuntas. Aparte hay 3 monedas españolas de colección. No se incluyen las demás monedas de colección (oro, plata y similares) ni los errores de acuñación.

**No es un catálogo completo del mundo.** Hay más peso de Estados Unidos y China porque son los fondos con más datos abiertos. Faltan países, épocas y variantes. Las agrupaciones por tipo del Smithsonian se han hecho con un programa a partir de sus registros; pueden quedar imprecisiones.

### Imágenes

- 28 monedas llevan fotografía real CC0 del Smithsonian: 22 de las dos caras y 6 solo del anverso.
- El resto se muestra con una **recreación esquemática**: leyendas, medidas, forma y metal reales, y un símbolo dibujado en lugar del diseño exacto. La ficha lo dice siempre.
- Las fotografías de las caras nacionales de los euros no se incluyen: la autorización de la Comisión Europea (2011/C 41/03) cubre la cara común y cada país conserva los derechos de la suya.
- 97 textos de monedas conmemorativas que la descripción oficial no confirmaba se han omitido.

### Valores

Intervalos orientativos por tipo y conservación, calculados en diciembre de 2026. Los de metal precioso parten de 109,2 €/g de oro, 1,28 €/g de plata y 39,5 €/g de platino. **Son estimaciones propias; no se han contrastado moneda por moneda con ventas reales.** No valen como tasación.

### Rareza

La rareza es del juego. A mayor rareza, menor probabilidad individual, sin solapes. «1 entre N» sale del mismo número entero que usa el sorteo y la suma es exactamente el 100 %.

## Tesoros históricos: 287 piezas

Lista completa en `tesoros.csv`: zona, tamaño real, valor, justificación, fuente histórica, comparable y fecha de consulta (27-12-2026). Cada ficha del juego enseña lo mismo.

| Qué es | Piezas |
|---|---|
| Inspirado en una pieza real que existe o existió, y que no está enterrada ahí | 56 |
| Recreación plausible: el personaje y el lugar son reales, el objeto está imaginado | 115 |
| Pieza de época, sin corresponder a un ejemplar concreto | 96 |
| De leyenda, romance o novela | 20 |

- **Valores.** 181 piezas parten de ventas publicadas de objetos parecidos (56 comparables). Las otras 106 son únicas o no tienen ventas parecidas y llevan un «valor virtual» del juego. Ninguna cifra es una tasación ni significa que el patrimonio real se pueda vender.
- **Modelos 3D.** Todos están fabricados por código para este juego, a su tamaño real. Son recreaciones a partir de descripciones, no escaneados ni copias de modelos ajenos. No llevan escudos ni logotipos oficiales.
- **Zonas.** El círculo de 500 m señala un sitio relacionado con la historia de la pieza. El punto es virtual, cae en un lugar público y cambia en cada partida. No indica que haya nada enterrado de verdad.

## Mapa

© colaboradores de OpenStreetMap (ODbL), distribuido por Overture Maps (versión 2026-12-16.0). Edificios: Instituto Geográfico Nacional de España (CC BY 4.0). Se descargó una vez y se publica junto al juego en 29.919 teselas (unos 750 MB): no se usa ningún servidor de mapas ajeno. El móvil solo baja las que ve y guarda las últimas 700. Si falta la altura de un edificio, se levanta con una aproximada.

Cubre la Península, Baleares, Canarias, Ceuta y Melilla. Los hallazgos solo pueden caer en puntos calculados dentro de parques, plazas, paseos, playas y calles peatonales, o en aceras de calles con nombre; siempre apartados de calzadas, vías, agua y edificios. Donde el mapa no dibuja la acera se usa la franja entre la calzada y la fachada más próxima. Nadie los ha revisado sobre el terreno.

## Reconocimiento del suelo (realidad aumentada)

DeepLabV3+ con MobileNetV2 entrenado con ADE20K, de [TensorFlow Models](https://github.com/tensorflow/models/tree/master/research/deeplab) (Apache 2.0). `tools/suelo` funde sus capas, lo pasa a enteros de 8 bits (2,4 MB) y agrupa sus clases en siete: suelo, calzada, peldaños, personas y vehículos, paredes, otros obstáculos y agua. Se ejecuta en el móvil con TensorFlow.js. Ninguna imagen sale del aparato.

## Otros

- Símbolos de las recreaciones: game-icons.net, de Lorc, Delapouite y otros (CC BY 3.0), adaptados.
- Contornos de países: Natural Earth (dominio público).
- Panorámicas usadas solo en las pruebas (`tests/e2e`): Poly Haven (CC0).
- Tipografías Forum y Figtree (SIL OFL). three.js (MIT). fflate (MIT). TensorFlow.js (Apache 2.0). ARCore SDK (Apache 2.0) en Android.
- Nombre, logotipo, iconos, texturas y sonidos: creados para este juego. El mundo del logotipo se dibuja con los contornos de Natural Earth (dominio público). No se ha comprobado si «The Coin» está registrado como marca.

## Correcciones a la ficha del museo

Una auditoría automática (metal frente a texto, fecha frente a leyenda, retrato frente a motivo) localizó errores en registros del Smithsonian. Se corrigen en `tools/catalog/build.py` (`SI_FIX`, `SI_DUP`):

| Registro | La ficha dice | Aquí figura | Contraste |
|---|---|---|---|
| NMAH 1148371, medio dólar del Congreso (1989) | plata | cuproníquel | [Coin World](https://www.coinworld.com/news/us-coins/clad-half-dollar-commems.html) |
| NMAH 1148357, medio dólar del monte Rushmore | plata, 1990 | cuproníquel, 1991 | la propia leyenda («1991») y Coin World |
| NMAH 1148348, medio dólar de Colón (1992) | plata | cuproníquel | [US Mint](https://www.usmint.gov/learn/coins-and-medals/commemorative-coins/christopher-columbus-quincentenary-half) |
| NMAH 1155179, 4.000 réis de Pedro II (1700) | plata | oro | [Heritage Auctions](https://coins.ha.com/itm/brazil/brazil-pedro-ii-gold-4000-reis-1700-r-xf-details-spot-removals-ngc-/a/3101-33023.s) |
| NMAH 1083001 y 1083084 | 1974 y 1975 | retiradas por duplicadas | la leyenda dice 1874 y 1875: son «Liberty Head» ya catalogadas |

El resto de datos del museo no se ha contrastado registro a registro: puede quedar algún error de origen.
