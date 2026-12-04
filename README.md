# BoxMaker

## Qué es

BoxMaker es una herramienta web estática que genera el plano de corte (SVG) para una caja de seis paneles con juntas de espiga (finger joints / tabs) para cortar en una láser CO2. Se le dan las dimensiones, el grosor del material y el kerf, y calcula automáticamente el ancho de las espigas y la geometría de cada panel. Es solo HTML/CSS + JavaScript con ES modules nativos: no hay build step ni backend.

## Cómo usarlo en local

**Importante:** no funciona abrir `index.html` haciendo doble clic (una URL `file://`). Los ES modules nativos están bloqueados por las reglas CORS del navegador cuando el archivo se abre directamente desde el disco. Hace falta levantar un pequeño servidor web local.

Desde la carpeta del proyecto:

```bash
node dev-server.mjs
```

`dev-server.mjs` es un servidor estático de ~30 líneas incluido en el repo; solo sirve los archivos de esta carpeta y no se publica en producción. La alternativa clásica es `python3 -m http.server 8000`, que hace lo mismo (en carpetas sincronizadas como OneDrive a veces falla por permisos, y por eso el proyecto trae el suyo).

Luego abre http://localhost:8000 en el navegador.

## Los parámetros

| Campo | Default | Consejo práctico |
|---|---|---|
| Largo (mm) | 200 | Dimensión en X. |
| Ancho (mm) | 150 | Dimensión en Y. |
| Alto (mm) | 80 | Dimensión en Z. |
| Medidas: Exteriores / Interiores | Exteriores | "Exteriores" = la caja terminada mide esto por fuera. "Interiores" = el espacio útil dentro mide esto (BoxMaker suma el grosor del material a cada lado). |
| Tapa: Con espigas / Plana / Deslizante / Con bisagra / Con bisagra doble | Con espigas | "Con espigas": la tapa encaja dentro como el resto de las piezas. "Plana": un rectángulo liso que se apoya sobre el canto de las paredes; el alto total y el espacio interior no cambian (salvo con agarradera: el inserto ocupa un grosor más, así que en "Exteriores" el interior queda un grosor más bajo y en "Interiores" la caja crece un grosor). Las medidas de la agarradera salen del grosor con "Automático" marcado (agujero en cruz: el mayor entre 16 y grosor + 10; perilla: el mayor entre 30, agujero + 14 y 4 × grosor + 6). Con la casilla "Agarradera" se le agrega una perilla armada de dos piezas en domo (encastradas a 90°, mismo grosor que el material) que atraviesa dos agujeros en cruz — uno en la tapa, otro en un inserto pegado por debajo, que cae dentro del hueco interno de la caja con 0.5 mm de holgura a cada lado (o sea, 1 mm menos que el hueco en cada medida: a la medida exacta no entra). "Deslizante": la tapa entra por el frente y corre por un canal vaciado en laterales y fondo ("Canal grabado") o sobre dos placas pegadas por dentro de los laterales ("Soportes pegados": caja cerrada con ventana en TOP, sin grabar nada; pensado para material delgado como plywood de 3 mm). "Con bisagra": la tapa queda unida por una bisagra hecha del mismo material — una espiga cuadrada maciza sale de cada canto lateral de la tapa, cerca de la esquina trasera, y encaja en un agujero de su lateral — y gira sobre el canto trasero (que queda limpio, sin nada cortado ahí) hasta pegar contra el fondo. Las cuatro paredes miden lo mismo que con la tapa plana, salvo un poste que sobresale en la esquina trasera de cada lateral para dejarle material alrededor al agujero. "Con bisagra doble": la tapa se parte en dos mitades iguales, cada una con su propia bisagra cerca de su propio lateral, girando sobre un eje de adelante hacia atrás — se abren como dos alas y se encuentran en el medio. Acá las paredes frontal y trasera quedan a la altura completa (las mitades encajan a ras, no apoyadas encima), con dos postes y dos agujeros cada una (uno por mitad) y una muesca compartida en el medio para las dos lengüetas, que sostienen la tapa cerrada donde se encuentran. |
| Diámetro de la perilla (mm) | 30 | Solo con tapa plana y "Agarradera" activada. Tamaño del domo que se agarra — no sigue ninguna fórmula, es a criterio. |
| Ancho del agujero en cruz (mm) | 16 | Solo con tapa plana y "Agarradera" activada. Cuánto vástago atraviesa las dos capas de la tapa — tiene que quedar bastante más chico que el diámetro, para que el domo se apoye sobre la tapa sin pasar por el agujero. |
| Tamaño de la espiga (mm) | el grosor del material | Solo con tapa con bisagra (simple o doble). Lado del cuadrado macizo que hace de eje de la bisagra — no un diámetro, un cuadrado. Con "Automático" marcada sigue al grosor del material (una espiga de 3 mm para 3 mm de material). |
| Holgura del agujero (mm) | 0.5 | Solo con tapa con bisagra (simple o doble). Cuánto más grande se dibuja el agujero que el mínimo que la espiga necesita para girar sin trabarse. Ese mínimo no es el lado de la espiga: es su diagonal, porque al girar, sus esquinas barren un círculo de ese tamaño. La cuenta completa es `√(espiga² + grosor de la tapa²) + holgura` — con 3 mm de material en todo da √(9+9) + 0.5 = 4.74 mm. Casi todo ese número es geometría obligatoria; la holgura es la única parte que sobra, y se calibra con una prueba antes de cortar la caja: dura si es poca, bamboleante si es mucha. |
| Ancho de la manija (mm) | 20 | Con tapa con bisagra (simple o doble) y con tapa deslizante (los dos métodos). Ancho de la lengüeta que sobresale del canto delantero de la tapa. Con la bisagra lleva además una muesca a juego en la pared frontal, y con la bisagra doble es el ancho TOTAL de esa muesca — cada mitad aporta la mitad desde su lado. Con la tapa deslizante no hay muesca: la lengüeta queda al aire, por delante de la caja, y es de donde se tira para abrirla. |
| Profundidad de la manija (mm) | grosor + 5 | Con tapa con bisagra (simple o doble) y con tapa deslizante. Cuánto sobresale la lengüeta más allá del perímetro de la caja — crece con el grosor del material para que siempre quede cómoda de agarrar. Con "Automática" marcada sigue esa fórmula. **Con la tapa deslizante, la caja cerrada ocupa el "Exterior" más esta profundidad hacia el frente**: tenlo en cuenta si la caja va en un hueco justo. |
| Grosor de la tapa (mm) | el del material | Solo con tapa deslizante. Con la casilla "Igual que el material" marcada copia el grosor de las paredes. Desmárcala para una caja de 10 mm con tapa de 3, o una tapa de acrílico sobre caja de madera. |
| Método del riel | Canal grabado | Solo con tapa deslizante. "Canal grabado" vacía un canal en las paredes. "Soportes pegados" deja las paredes enteras: la tapa corre sobre SUPPORT 1 y 2, pegados por dentro de los laterales y apoyados en la base, y la sujeta por arriba el marco de la ventana de TOP. En modo "interiores", el espacio útil se mide entre soportes. |
| Marco de la ventana (mm) | grosor + 4.5 | Solo con soportes pegados. Material de TOP alrededor de la ventana, medido desde la cara interior de cada pared. Con "Automático" marcado es el grosor del material (lo que ocupa el soporte) más 4.5 mm de margen. |
| Profundidad del canal (mm) | la mitad de la pared, máximo 6 | Solo con tapa deslizante y canal grabado. Cuánto muerde el canal hacia dentro de la pared. Con "Automática" marcada es la mitad del grosor, con tope de 6 mm para no fresar de más en maciza gruesa. Nunca puede llegar al grosor completo: atravesaría la pared. |
| Holgura lateral (mm) | 0.2 | Solo con tapa deslizante. El juego a los costados. Con canal grabado, cuánto más alto se dibuja el canal que la tapa para que corra sin trabarse; con soportes pegados, cuánto más angosta sale la tapa que el hueco entre soportes. Es un número aparte del kerf a propósito: el kerf compensa un corte pasante y el canal es un vaciado, así que recalibrar uno no debe mover el otro. Calíbrala con un recorte antes de cortar la caja entera. |
| Holgura vertical (mm) | 1.2 | Solo con tapa deslizante de soportes pegados. El aire que queda ENCIMA de la tapa, entre ella y TOP: cuánto más alta que la tapa es la ranura por donde entra. Va aparte de la lateral porque las dos no quieren el mismo número — a los lados conviene justo, de alto conviene suelto o cuesta deslizar la tapa. Subirla **no agranda la caja por fuera**: baja el canto de los soportes y de FRONT, así que el espacio útil de adentro pierde lo mismo que gana la ranura. En modo "Interiores" es al revés: la caja crece para conservar el espacio útil que pediste. |
| Grosor del material (mm) | 3 | El espesor real de tu plancha (MDF, contrachapado, acrílico, etc.). |
| Kerf (mm) | 0.15 | Es el ancho que se come el láser al cortar. Se calibra con un corte de prueba. Referencia orientativa: MDF 3 mm ≈ 0.10–0.20 mm, acrílico ≈ 0.15–0.25 mm. Debe ser siempre menor que el grosor del material. |
| Auto (ancho de espiga) | activado | Cuando está activo, calcula el ancho de la espiga (tab) por ti con la regla de abajo. Desactívalo para fijar un valor manual. |
| Ancho de espiga / tab (mm) | 18 (solo se usa si Auto está apagado) | Con Auto activo se ignora este valor y se recalcula. |
| Divisores de largo | 0 | Cuántas placas verticales parten la caja en columnas a lo largo del eje Largo. Se reparten solas, a distancias iguales. Todos los divisores van del piso hasta justo debajo de la tapa: a ningún compartimento le queda un techo encima. Con la agarradera de la tapa plana miden un grosor menos, porque debajo de la tapa va pegado TOP-INSERT. |
| Divisores de ancho | 0 | Cuántas placas verticales parten la caja en filas a lo largo del eje Ancho. Se reparten solas, a distancias iguales. Usando los dos tipos de divisor a la vez, se cruzan con una ranura a media madera y arman una rejilla. |
| Tipo de divisor | Sueltos | "Sueltos": a presión, como siempre. "Fijos con cejilla": una cejilla por extremo entra en una ranura de la pared y el divisor queda fijo sin pegamento. |

**Regla del ancho de espiga automático** (`autoTabWidthFromSpans` en `js/boxes/shared.js`, que cada tipo de caja llama con sus propias aristas): aproximadamente 3 veces el grosor del material, nunca por debajo de 6 mm, y siempre lo bastante pequeño para que la arista más corta de la caja quede con al menos 3 segmentos de espiga.

## Cómo se corta

El SVG exportado está en milímetros reales: el `width`/`height` del SVG llevan el sufijo `mm` y el `viewBox` repite los mismos números, así que 1 unidad = 1 mm al abrirlo en Inkscape, LightBurn o software equivalente — no hace falta reescalar nada.

El archivo tiene estos grupos:
- **`#cut`** (negro): los trazos de corte de cada panel (lo que la láser debe cortar de lado a lado).
- **`#engrave`** (rojo): solo con tapa deslizante. Los tres canales por donde corre la tapa. **Esto no se corta: se vacía** a la profundidad indicada en el resumen, con grabado láser, con fresa en un CNC o a mano. Si mandas este grupo a corte pasante, arruinas las tres piezas.
- **`#labels`**: el nombre de cada panel (BOTTOM, FRONT, LEFT, etc.), pensado solo como referencia visual para armar la caja. Este grupo hay que apagarlo o borrarlo antes de cortar, porque si no la láser grabaría (engraving) ese texto sobre el material.

Los grupos van con nombre de capa de Inkscape (*Corte* y *Grabado*), y LightBurn los reparte en capas distintas al importar porque llevan colores distintos.

Con un material nuevo, lo primero es hacer un corte de prueba en cartón para calibrar el valor de kerf antes de cortar la pieza final.

## Cómo está hecho

- `js/core/` — geometría pura (segmentación de juntas, kerf, puntos de un panel). No sabe nada sobre "cajas": son funciones matemáticas reutilizables.
- `js/boxes/` — los tipos de caja concretos: `simple-box.js` (caja cerrada y tapa plana), `sliding-box.js` (tapa deslizante), `sliding-support-box.js` (tapa deslizante con soportes pegados), `hinged-box.js` (tapa con bisagra), `hinged-double-box.js` (tapa con bisagra doble, reutiliza varios parámetros de `hinged-box.js`), `lid-grip.js` (agarradera de la tapa plana), `dividers.js` (divisores internos: columnas, filas, su ranura de cruce y sus cejillas hacia las paredes, reutilizado por los cinco tipos de tapa) y `shared.js` con lo que todos comparten.
- `js/core/pose.js` — dónde va cada pieza en la caja armada (posición y orientación): matemática pura.
- `js/preview3d/` — la vista 3D; se carga sólo al abrir la pestaña 3D.
- `js/render/` — convierte la geometría en el SVG final (layout en la hoja, unidades en mm, exportación del archivo).
- `js/ui/` — conecta el formulario HTML con todo lo anterior: lee los parámetros, recalcula en vivo y genera el nombre del archivo al descargar.

Todo tipo de caja nuevo debe declarar la pose de cada pieza y sumar su `runPoseChecks` en `test.html`, o la pestaña 3D lo avisa en vez de dibujar la caja.

Está separado así para que un futuro tipo de caja (por ejemplo una con tapa de bisagra) pueda reusar `js/core` sin tocarlo.

## Verificación

Con el servidor local corriendo, abre http://localhost:8000/test.html. Es una página de self-checks que corre en el navegador y muestra una lista con cada prueba en verde (✔) o rojo (✘). Actualmente son **271 checks** (los de geometría compartida corren sobre los tipos de tapa que la comparten, más un bloque propio para cada tapa con bisagra): cubren desde que `buildBox` no produzca errores con parámetros válidos, la segmentación de juntas, que las espigas macho encajen exactamente en las ranuras hembra, el efecto del kerf, el modo de medidas interiores, el ancho de espiga automático, hasta un barrido de combinaciones de parámetros para asegurarse de que nada produzca `NaN`.

Seis de esos checks vigilan específicamente las esquinas, que es donde este tipo de generador se rompe: que ninguna pieza tenga material más fino que el kerf (sería incortable), que las esquinas de las tapas frontales queden macizas, que una ranura que llega al borde lo haga sin dejar una lengüeta de medio kerf, que ningún contorno se doble sobre sí mismo (una línea recorrida dos veces = el láser cortando dos veces sobre el mismo sitio), que ninguna esquina quede sujeta por un puente de material más fino que el kerf (se caería al cortar), y que ninguna espiga del lateral invada la esquina por donde tiene que entrar la tapa deslizante (la tapa se quedaría a medio camino).

## Vista 3D

La pestaña **3D** muestra la caja armada, con sus piezas en su lugar, y un deslizador "Abrir" que separa la tapa y las piezas para ver cómo entran. Pasa el mouse por una pieza para resaltarla en ámbar y haz clic para ver su nombre; abajo a la izquierda se ven las medidas interiores y el volumen, y "Descargar PNG" baja la imagen de lo que estás viendo.

Es una vista de presentación, **no sirve para revisar los cortes**: para eso están el SVG y la pestaña "Piezas".

three.js vive en `vendor/three/` (copia local, sin CDN ni paso de compilación) y sólo se carga cuando abres la pestaña 3D. Cómo se actualiza está en `vendor/three/README.md`.

La página abre directamente en la vista 3D; la pestaña "Piezas" muestra el plano de corte.

## Deploy a Cloudflare Pages

1. Conecta este repositorio en Cloudflare Pages.
2. Framework preset: **None**.
3. Build command: (vacío).
4. Build output directory: `/`.

No hace falta ninguna variable de entorno ni backend: es un sitio 100% estático.

## Qué falta (v2)

- Nesting automático de los paneles en la hoja.
- Split del plano por tamaño de la cama del láser.
- Unidades en pulgadas.
- Compensación de radio de fresa (*dogbone*) en las puntas del canal del fondo, para cortar la tapa deslizante en un router CNC.
- Generar el cupón de calibración de la holgura desde la propia aplicación.
- Tirador o muesca para el dedo en la tapa deslizante.
- Tope de apertura diseñado a un ángulo específico en la tapa con bisagra (simple o doble).
- Bisagra con varilla separada (dowel o metal) en vez de espiga integral.
- Refuerzo redondeado (gusset) en la base de la lengüeta de la bisagra doble.
