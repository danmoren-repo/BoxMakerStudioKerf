# Mejoras de taller — diseño

Fecha: 2026-12-23
Estado: alcance delegado por Dani ("take as far as it can possibly go"); las decisiones de abajo son de Claude.
Rama: `mejoras-taller`

## Por qué

La geometría de BoxMaker ya está validada con cortes reales. Lo que falta está
alrededor: que las piezas quepan en la cama del láser, que el archivo salga
listo para cortar, que calibrar el kerf no sea a ojo y que el formulario se
pueda usar sin perderse.

## Metas

1. **Acomodo en planchas.** Medida de la cama, separación, giro de 90° opcional
   (se apaga para respetar la veta) y varias planchas si hace falta.
2. **Archivos listos para cortar.** Cortes interiores antes que el contorno,
   nombres opcionales, DXF además de SVG y ZIP cuando hay varias planchas.
3. **Cupones de calibración** de kerf y de holgura de bisagra, hechos con las
   mismas funciones que dibujan la caja.
4. **Caja sin tapa**, reutilizando las juntas ya validadas.
5. **Formulario claro.** Errores y descarga siempre a la vista, ayudas
   plegadas, vista previa primero en el móvil, y los valores se recuerdan.
6. **Límites** para que un número absurdo no congele la pestaña.

## No-metas

- Cambiar juntas, bisagras, canales o holguras: necesitan un corte de prueba.
- Repintar la app con la marca y el link compartible: son de la mudanza al
  sitio (spec del 2026-11-13).
- Bisagra con varilla, gusset, dogbone y pulgadas.
- Estimar tiempos o precios: dependen de datos que no tenemos.

## Caminos considerados para el acomodo

- **Rectángulos envolventes con MaxRects (elegido).** Simple, rápido y exacto
  para cajas, cuyas piezas son casi rectangulares.
- Contorno real (no-fit polygon): ahorra poco aquí y es mucho más código.
- Librería externa: el proyecto no usa dependencias ni compilación.

## Contratos

- `nestPanels(panels, opts)` → `{ sheets, errors }`. Puro, sin DOM. Cada hoja es
  `{ width, height, items: [{ panel, points, features, rotated }] }` en mm, con
  el eje y hacia abajo. Sólo gira, nunca refleja.
- `renderSheet(sheet, opts)` → SVG. `renderBox(box)` conserva su comportamiento.
- `sheetToDxf(sheet, opts)` → texto DXF. `zipFiles(files)` → `Uint8Array`.
- Sin medida de cama, sale una sola hoja compacta.
