# Pruebas y límites (versión 2.0.0, 27-12-2026)

**Comprobado** quiere decir ejecutado y con el resultado esperado. **Emulado**: comprobado en Chromium con ubicación, sensores o cámara simulados, no en la calle. **Pendiente**: sin verificar.

**Ningún teléfono ha ejecutado esta versión todavía.** En iPhone (iOS 26.3), el autor del juego hizo dos pruebas de vibración con una página aparte. La 2.0.0 es solo web: el APK publicado sigue siendo el 1.3.0.

## Realidad aumentada (experimental)

| Qué | Estado | Detalle |
|---|---|---|
| Cámara, giro y reconocimiento del suelo | Emulado | Con dos panorámicas reales de 360° (un canal con puente y un centro comercial). La arena cubre el pavimento y deja libres agua, barcas, columnas, fachadas, escaparates, barandillas y cielo |
| Giro completo y media vuelta de golpe | Emulado | Lo ya visto sigue cubierto al instante; lo no visto enseña la imagen real hasta reconocerlo |
| Una persona que cruza | Emulado | No se cubre, y el suelo de detrás se conserva |
| Mirar al cielo | Emulado | El detector queda en reposo y no hay arena |
| Cambio entre modos | Emulado | Ida y vuelta dos veces, misma partida; la cámara se apaga al volver al mapa |
| WebXR con profundidad | Emulado | Con un emulador y un suelo, un cajón y un escalón sintéticos: cubre el suelo y nada más. También con ruido de medida, rampa de 8°, bordillo de 13 cm y banco |
| WebXR sin profundidad ni imagen | Emulado | Pasa solo a la cámara |
| Móviles reales, sol fuerte, lluvia, calle con gente | Pendiente | No se puede asegurar la calidad ni los FPS |

Límites conocidos:

- **iPhone.** Safari no ofrece WebXR. Allí no hay medida de profundidad: se supone un suelo llano y el móvil a 1,25 m de altura, así que la escala es aproximada y un bordillo bajo del mismo material puede no distinguirse.
- La cámara solo mide bien el desplazamiento sobre suelos con textura. Si pierde el suelo mientras caminas, retira la arena y vuelve a reconocerlo.
- Un suelo visto a través de un hueco, por ejemplo la planta de abajo tras una barandilla de cristal, puede cubrirse por error.
- El reconocedor tarda un poco en arrancar y gasta batería. Se analizan pocas imágenes por segundo; entre medias la arena se mueve con el giro del móvil.

## Sensores

| Caso | Estado | Qué hace |
|---|---|---|
| Permiso concedido, denegado o sin pedir | Emulado | Pregunta una vez, con un toque. Si se deniega, dice cómo permitirlo y deja jugar con el dedo |
| Concedido, pero sin datos o con datos vacíos | Emulado | Lo explica y ofrece el dedo. Ya no aparece «Reintentar» sin fin |
| Datos que tardan en llegar | Emulado | Espera hasta 5 s y entra |
| Sin giroscopio | Emulado | Usa la inclinación; el giro, con el dedo |
| Navegador sin sensores | Emulado | Lo dice y ofrece el dedo |
| Minimizar, bloquear, volver y girar la pantalla | Emulado | Un solo oyente por sensor, cámara apagada al salir y nada que volver a aceptar |

Causa más probable del «Reintentar» en móviles sencillos (no se ha podido repetir en uno real): el juego daba por rotos los sensores si tardaban más de lo previsto o si el navegador respondía con lecturas vacías al principio.

## El resto de la 2.0.0

| Qué | Estado | Detalle |
|---|---|---|
| Mapa de España | Comprobado | Valladolid, Madrid, Toledo, Las Palmas y otras ciudades en el modo de pruebas; lo ya visitado funciona sin conexión |
| Tesoros históricos | Comprobado | Las 287 zonas tienen un punto público. Buscar, excavar y guardar de principio a fin en Valladolid, Toledo y Madrid |
| Excavación a tamaño real | Comprobado | De una moneda a una espada de 1,12 m, con el dedo, en 8 a 10 pasadas |
| Probabilidades | Comprobado | En España los euros pasan del 42,9 % al 37,7 %, con la zona incluida. Las monedas de la zona pesan el triple antes de normalizar. La suma es exacta y las rarezas se mantienen |
| Cofres | Comprobado | Los seis escalones, espera de 24 h, uno a la vez, sin duplicar al recargar ni al cambiar el reloj. Abrir y recoger de principio a fin |
| Subastas | Comprobado | De una a cinco ofertas en 48 h, rechazar, vender un ejemplar concreto, retirar y volver a sacar |
| Tienda | Comprobado | Comprar cobra una vez y equipa; se conserva al recargar |
| Modo de pruebas | Comprobado | Partida aparte: nada llega a la real |
| Actualizar desde la 1.3.0 | Comprobado | Monedas, distancia, ajustes y escondites se conservan. Queda una copia de la partida anterior |
| Pantallas | Emulado | 320×568, 390×844, 844×390 y 820×1180 |
| Rendimiento | Emulado | El código gasta entre 0,1 y 1,7 ms por fotograma en mapa, detector y excavación. No hay tarjeta gráfica en el equipo de pruebas: **los 60 FPS no están medidos** |

## Novedades de la 1.3.0

| Cambio | Estado | Detalle |
|---|---|---|
| Sin luz, ubicación y giro | Emulado | Con un vídeo de cámara que se apaga y vuelve: cambia una vez a cada lado, sin parpadear. A oscuras se ha buscado y encontrado una moneda entera. Falta probarlo de noche en la calle y con ARCore real |
| Portada nueva | Comprobado | Solo la moneda y «vdp games»; entra sola. En el navegador no suena al entrar, porque no dejan sonar antes del primer toque |
| Reposición a las 3 horas | Comprobado | Cuenta desde que se recoge más de la mitad de las monedas de la zona, con la aplicación abierta o cerrada. Las nuevas salen en otros puntos: el 97 % a más de 10 m de donde hubo una |
| Sin escondites | Comprobado | Quitados hasta la versión en línea. Los que ya existían se conservan en la partida, pero no suenan |
| Sin botón de orientar al norte | Comprobado | El mapa se sigue girando con dos dedos |

## Novedades de la 1.2.0

| Cambio | Estado | Detalle |
|---|---|---|
| Sin palanca: solo te mueves andando | Emulado | Un paseo completo con GPS simulado a paso ligero: la señal crece, se encuentra de oído, se excava y se guarda. Ni la palanca ni el teclado existen en la versión compilada |
| Al pararte, aunque el GPS calle | Emulado | Se detectó y corrigió un fallo: si el móvil dejaba de mandar lecturas al pararte, la moneda no se fijaba |
| Tutorial obligatorio | Comprobado | Ni botón de saltar, ni Atrás, ni Escape, ni cerrar el juego lo evitan. Con sensores o, si no los hay, con el dedo |
| La moneda del tutorial es tuya | Comprobado | Se guarda en cuanto la levantas. Quien ya hizo el tutorial la recibe al actualizar, una sola vez |
| Valor del botín | Comprobado | Suma el centro del intervalo de cada moneda, repetidas incluidas |
| Monedas repetidas | Comprobado | De media, 1,5 en 50 hallazgos, 6 en 100 y 20 en 200 (antes, 0,5 en 50 y 1,8 en 100). El porcentaje de cada rareza no cambia |
| Sonidos de entrada y menús | Comprobado | Medidos en el navegador: suenan los doce y la entrada, sin saturar. No se han escuchado en un móvil |
| Vibración en iPhone | Parcial | En emulación, un golpe por pitido, con 20–30 ms de desfase. Necesita el pulgar apoyado en la pantalla |
| Actualizar desde la 1.1.0 | Comprobado | Web y Android: colección, escondites, excavación a medias y ajustes intactos. Las monedas pendientes siguen en su sitio, pero una moneda aún enterrada puede ser otra |

## Antes y después

### Monedas

Medido sobre los datos reales de Valladolid con cinco partidas distintas (`tools/medir_monedas.ts`).

| | 1.0.1 | 1.1.0 | 1.2.0 |
|---|---|---|---|
| Monedas vivas en la ciudad | 3.105 | 7.941 | 12.512 |
| Calles con al menos una moneda cerca | 17,5 % | 98,4 % | 99,8 % |
| Monedas por calle | 0,4 | 2 | 4,2 |
| Distancia a la más próxima (mediana) | 66 m | 25 m | 15 m |
| Monedas en un radio de 300 m | 19 | 46 | 75 |
| Paseo hasta la primera (mediana) | 86 m | 33 m | 19 m |
| Paseo hasta la primera (9 de cada 10 casos) | 720 m o menos | 112 m o menos | 48 m o menos |
| Empezar sin oír nada | 47 % | 21 % | 5 % |

Cada una de las 2.326 calles con nombre tiene al menos una moneda, y las largas muchas más. Desde la 1.3.0, tres horas después de recoger la mayoría de las de un sitio salen otras. Las calles largas se reponen por tramos de unos 600 m.

### Rendimiento: coste de un fotograma

Medido en la 1.1.0; la 1.2.0 no cambia el dibujo del juego.

Las dos versiones compiladas, a la misma resolución (576 × 1216) y calidad media. **La gráfica de esta máquina es por software**: sirve para comparar versiones, no para predecir los FPS de un móvil.

| Escena | 1.0.1 | 1.1.0 | Mejora |
|---|---|---|---|
| Detector mirando al suelo | 588 ms | 55 ms | 10,6 × |
| Detector mirando al frente | 566 ms | 49 ms | 11,5 × |
| Detector mirando al cielo | 40 ms | 23 ms | 1,8 × |
| Arena quieta | 875 ms | 169 ms | 5,2 × |
| Excavando | 941 ms | 220 ms | 4,3 × |
| Moneda en la mano | 853 ms | 215 ms | 4,0 × |
| Mapa | 95 ms | 51 ms | 1,9 × |

| Trabajo por fotograma | 1.0.1 | 1.1.0 media | 1.1.0 baja |
|---|---|---|---|
| Triángulos del detector | 29.418 | 14.692 | 8.082 |
| Llamadas de dibujo del detector | 32 | 8 | 8 |
| Triángulos de la excavación | 92.946 | 50.304 | 39.272 |
| Triángulos del mapa | 160.777 | 154.829 | 104.022 |
| Memoria de JavaScript al excavar o usar el detector | 36–51 MB | 30–43 MB | 28 MB |

En alta la mejora es de 7,7 × en el detector, 3,8 × al excavar y 1,9 × en el mapa; en baja, de 10,5 ×, 6,5 × y 1,6 ×.

### Rendimiento: FPS jugando con la calidad automática

Misma máquina, sin tarjeta gráfica: un caso peor que un móvil muy modesto (`tests/e2e/fps.mjs`).

| | 1.0.1 | 1.1.0 |
|---|---|---|
| Girar el mapa | 9 FPS | 30 FPS estables |
| Barrer con el detector | 1,3 FPS | 56 FPS |
| Excavar sin parar | 0,8 FPS | 21 FPS |

Al caminar, el mapa se redibuja unas 7–9 veces por segundo a propósito: solo cuando algo se ha movido lo bastante para notarse.

Con la pantalla quieta, la 1.0.1 redibujaba sin descanso. La 1.1.0 no dibuja nada en la excavación y entre 0 y 2 veces por segundo en el mapa (12 en alta, por el brillo del agua). Eso es batería y temperatura.

Con la CPU a la cuarta parte de velocidad, el cálculo por fotograma al excavar baja de 20,5 a 14,1 ms, y el del mapa, de 4,2 a 1,9 ms.

### Señal

Pitidos y vibraciones reales registrados en el navegador (`tests/e2e/senal.mjs`), a ritmo normal y con la pantalla atascada a 20 FPS. **La cadencia fue idéntica en los dos casos.**

| Situación | Un pitido cada | Vibración |
|---|---|---|
| A 90 m | silencio | ninguna |
| A 40 m | 1.182 ms | 19 ms |
| A 20 m | 860 ms | 23 ms |
| A 9 m | 731 ms | 25 ms |
| A 4 m, apuntando al suelo | 413 ms | 31 ms |
| Bobina a 60 cm | 253 ms | 37 ms |
| Bobina a 25 cm | 142 ms | 43 ms |
| Justo encima | 130 ms, dos notas agudas alternas | 85 ms, casi continua |
| Apuntando al cielo | silencio | ninguna |

## Lista de pruebas

| # | Prueba | Estado | Detalle |
|---|---|---|---|
| 1 | Carga del mapa | Comprobado | 0 errores; también sin conexión |
| 2 | Ubicación real | Emulado | Falta la calle |
| 3 | Zonas exploradas | Comprobado | Apagada al empezar, se conserva, se borra |
| 4 | Paso mapa ↔ detector | Comprobado | La cámara se apaga al salir |
| 5 | Modelo del detector | Comprobado | 2.604 posturas (inclinación, giro, altura y cuatro formatos de pantalla) y 312 en movimientos bruscos: ninguna pieza toca la cámara, el plano de recorte ni el suelo, y el extremo del mango nunca entra en pantalla |
| 6 | Transiciones del detector | Comprobado | De suelo a cielo, barridos y vuelcos: menos de 2 cm por cada medio grado |
| 7 | Apagado al mirar al cielo | Emulado | Silencio y vuelta al bajar |
| 8 | Permisos concedidos y denegados | Emulado | Explica cómo activarlo; sin ubicación no hay otra forma de moverse |
| 9 | Señal progresiva | Comprobado | Tabla de arriba. Una búsqueda guiada solo por la señal encontró la moneda en 7 s |
| 10 | La pantalla no delata nada | Comprobado | La interfaz es la misma lejos y a 25 cm; solo se desvanece el aviso |
| 11 | GPS deficiente | Emulado | Un salto de 500 m no mueve el punto; avisa con ±47 m y al perder la señal |
| 12 | Pérdida y recuperación del seguimiento | Emulado | Con suelo liso, calla, avisa y retoma la misma moneda. Sin luz, sigue con la ubicación y el giro |
| 13 | Una moneda recogida no vuelve | Comprobado | Ni al recargar, ni a los días, ni en otra instancia con la misma partida |
| 14 | Partidas de la 1.0.1 y la 1.1.0 | Comprobado | Actualización real en la misma dirección: colección, escondites, excavación a medias y ajustes intactos; las monedas pendientes siguen en su sitio |
| 15 | Tesoros propios | Retirado | Vuelven con la versión en línea |
| 16 | Excavación | Comprobado | La cantidad de tierra se conserva; la moneda aparece poco a poco |
| 17 | Sonidos sincronizados | Parcial | Se lanzan en el momento exacto; no se han escuchado en un móvil |
| 18 | Probabilidades | Comprobado | Suma exacta del 100 % y sorteos masivos, también en la capa de calles |
| 19 | Exactitud numismática y valores | Parcial | Datos de las fuentes; sin revisión de una persona experta |
| 20 | Guardado, copia e importación | Comprobado | Sin duplicados; rechaza archivos ajenos |
| 21 | Calidad automática | Comprobado | Móviles ficticios: el capaz sube a alta a 60, el medio encuentra su resolución, el muy modesto queda en 30 estables |
| 22 | Pérdida del contexto gráfico | Comprobado | Mapa, detector y excavación se rehacen solos |
| 23 | Android | Parcial | Ver abajo |

98 pruebas automáticas con `npm test`; las de navegador, con `node tests/e2e/pruebas.mjs <nombre>`.

## Android

**Comprobado** (emulador de Android 14)

- La 1.3.0 se instala encima de la 1.2.0, arranca sin fallos y conserva la partida. La pantalla no se ha podido ver, porque el emulador no dibuja: falta mirar la portada en un móvil.
- La 1.2.0 se instala encima de la 1.1.0 sin desinstalar, cambia de nombre y conserva colección, escondite, excavación pendiente y ajustes. Al entrar llega la moneda del tutorial.
- Dentro de Android: abre el mapa, recibe ubicación («GPS ±5 m») y sensores, ve 29 monedas a menos de 120 m en el centro y la ya recogida no reaparece. Con el dibujo apagado, porque el emulador no tiene gráfica.
- El APK exacto de la entrega se ha instalado y arranca con la partida intacta. Una excavación completa dentro de Android no se ha repetido con esta versión.
- En la 1.1.0 se midieron además los pitidos y vibraciones registrados por el sistema, y que guardar solo retiene el juego 0,6 ms. Esa parte no ha cambiado.
- Pasan las 15 pruebas de la parte nativa. El contrato con ARCore (posición, falta de luz, recuperación) se ha probado con un sustituto, no con ARCore real.

**Pendiente**

- Cualquier teléfono físico: ARCore, cámara, vibración, sonido, fluidez y consumo de batería. **La batería no se ha medido**: solo se ha medido lo que la gasta (dibujos, cálculo, sensores).
- Ver la imagen en Android: el emulador disponible no dibuja nada, ni siquiera las pantallas del propio sistema. Se comprobó el funcionamiento interno, no el aspecto.

Aviso sobre ese emulador: su componente WebView no arrancaba ni con una página vacía, por un fallo al simular el procesador. Se modificó esa copia para poder probar. Con la copia sin modificar, el juego se cierra y se relanza en el mismo punto donde fallaba la página vacía; con la modificada, ninguna caída. El APK no lleva ese cambio.

## Límites que conviene conocer

- **Precisión.** El GPS solo lleva hasta la zona. Al parar a buscar, la moneda se coloca una vez cerca de ti, delante, y ya no se mueve. Con ARCore o WebXR se sigue tu desplazamiento de verdad; con la cámara del navegador es aproximado; con «solo orientación» se busca girando el móvil, sin caminar.
- **iPhone.** La vibración solo funciona con el pulgar apoyado en la pantalla. Safari no ofrece WebXR: se busca con la cámara de forma aproximada o girando el móvil. El juego pide sonar aunque el interruptor de silencio esté puesto; falta comprobarlo en el teléfono. La app de la pantalla de inicio y Safari guardan partidas separadas.
- **WebXR** depende de Chrome en Android con ARCore. No se ha probado.
- **Segundo plano.** El navegador detiene el juego al bloquear la pantalla: hay que llevarla encendida.
- **Datos del navegador.** Borrarlos borra la partida. Conviene guardar una copia desde Ajustes.
- **Lugares.** Los puntos se han calculado con datos abiertos, que pueden tener errores, y donde el mapa no dibuja la acera su posición es una estimación. Mira siempre por dónde vas.

## Qué probar primero en un móvil

1. La entrada con sonido y el tutorial completo, hasta ver la moneda en Colección.
2. Ajustes, Aprender los sonidos, con el pulgar apoyado si es un iPhone: que cada pitido vibre a la vez.
3. Pasear una calle con el detector abierto y pararte cuando los pitidos se junten.
4. Ajustes, Calidad gráfica en «Auto»: la línea de debajo dice qué nivel y resolución ha elegido.
