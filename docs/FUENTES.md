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

## Mapa

© colaboradores de OpenStreetMap (ODbL), distribuido por Overture Maps (versión 2026-12-16.0). Edificios: Instituto Geográfico Nacional de España (CC BY 4.0). Se descargó una vez y viaja con el juego: no se usa ningún servidor de mapas. Si falta la altura de un edificio, se levanta con una aproximada.

Los tesoros solo pueden caer en dos conjuntos de puntos calculados: 53.699 dentro de parques, plazas, paseos y calles peatonales, y las aceras de 2.326 calles con nombre (versión 1.1.0). Todos están apartados de calzadas, vías, agua y edificios. Donde el mapa no dibuja la acera se usa la franja entre la calzada y la fachada más próxima, a un metro de la pared. Nadie los ha revisado sobre el terreno.

## Otros

- Símbolos de las recreaciones: game-icons.net, de Lorc, Delapouite y otros (CC BY 3.0), adaptados.
- Contornos de países: Natural Earth (dominio público).
- Tipografías Forum y Figtree (SIL OFL). three.js (MIT). ARCore SDK (Apache 2.0) en Android.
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
