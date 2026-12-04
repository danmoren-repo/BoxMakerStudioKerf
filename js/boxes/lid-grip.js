import { EDGE_MARGIN, isPositive } from './shared.js';
import { panelOutline } from '../core/panel.js';

// Medidas automáticas según el grosor `t`. Los mínimos (16 y 30) son tamaños
// cómodos para la mano; con material grueso crecen para dejar pared a los lados
// de la ranura (t + 10), reborde donde apoyar el domo (agujero + 14) y un domo
// más alto que las dos capas que atraviesa (4t + 6).
const MIN_STEM_SPAN = 16;
const MIN_DIAMETER = 30;

function autoGrip(thickness) {
  const t = Number.isFinite(thickness) ? thickness : 0;
  const stemSpan = Math.max(MIN_STEM_SPAN, t + 10);
  return { stemSpan, diameter: Math.max(MIN_DIAMETER, stemSpan + 14, 4 * t + 6) };
}

// Con `gripAuto` manda la fórmula; sin él, el valor escrito (y si no hay
// ninguno, también la fórmula).
export function gripDiameterFor({ thickness, gripDiameter, gripAuto }) {
  return !gripAuto && Number.isFinite(gripDiameter) ? gripDiameter : autoGrip(thickness).diameter;
}

export function gripStemSpanFor({ thickness, gripStemSpan, gripAuto }) {
  return !gripAuto && Number.isFinite(gripStemSpan) ? gripStemSpan : autoGrip(thickness).stemSpan;
}

// R = radio del domo. D = profundidad del vástago (un grosor de material
// por cada una de las dos capas que atraviesa: TOP y TOP-INSERT). H = alto
// total de cada mitad de la perilla, de la punta del domo al fondo del
// vástago. splitY = plano de unión entre las dos mitades, medido desde la
// línea base (y=0): negativo = hacia la punta del domo, positivo = hacia
// el fondo del vástago. Con R > D (el caso normal) ese plano cae DENTRO
// del domo, no del vástago — por eso hace falta archCrossY: dónde la pared
// de la ranura (x = ±t/2) cruza la curva del domo (radio R, centro en la
// línea base), para poder abrir la ranura de una de las dos piezas a
// través de esa curva en vez de un canto recto. Fórmula: el domo es
// x² + y² = R² (y ≤ 0); en x = t/2, y = −√(R² − (t/2)²).
export function gripGeometry({ t, gd, gs }) {
  const R = gd / 2;
  const D = 2 * t;
  const H = R + D;
  const splitY = (D - R) / 2;
  const archCrossY = -Math.sqrt(R * R - (t / 2) * (t / 2));
  return {
    t, gd, gs, R, D, H, splitY, archCrossY,
  };
}

// Agujero en forma de "+" (cruz simétrica), como lazo cerrado independiente
// — mismo patrón que holeFeature en core/panel.js (un `kind: 'hole'` que se
// dibuja aparte, nunca tallado en el mismo contorno del panel). `span` es
// el ancho total de brazo a brazo opuesto (igual en las dos direcciones);
// `thickness` es el ancho de cada brazo (siempre el grosor del material).
// Sin compensación de kerf — dimensiones nominales, igual que el archivo
// de referencia (decisión del spec: "sin holgura calibrable nueva").
export function crossHoleFeature({
  id, cx, cy, span, thickness, layer = 'cut',
}) {
  const s = span / 2;
  const a = thickness / 2;
  const points = [
    { x: cx - s, y: cy - a },
    { x: cx - a, y: cy - a },
    { x: cx - a, y: cy - s },
    { x: cx + a, y: cy - s },
    { x: cx + a, y: cy - a },
    { x: cx + s, y: cy - a },
    { x: cx + s, y: cy + a },
    { x: cx + a, y: cy + a },
    { x: cx + a, y: cy + s },
    { x: cx - a, y: cy + s },
    { x: cx - a, y: cy + a },
    { x: cx - s, y: cy + a },
  ];
  return { id, layer, kind: 'hole', points };
}

// El agujero de TOP queda centrado en el panel completo (Lo × Wo).
export function buildTopHole({
  Lo, Wo, gs, t,
}) {
  return crossHoleFeature({
    id: 'grip-hole', cx: Lo / 2, cy: Wo / 2, span: gs, thickness: t,
  });
}

// Holgura del inserto: cuánto más chico se dibuja a cada lado que el hueco
// interno donde tiene que caer. El spec original lo dibujaba a la medida
// exacta del hueco (spanX × spanY) confiando en que el kerf dejara juego
// solo; al armar una caja de 100 × 100 mm de interior quedó tan tallado que
// no entraba. Los cantos lisos no llevan compensación de kerf, así que ahí
// no hay juego de sobra que valga: la holgura tiene que estar en el dibujo.
// Medio milímetro por lado (un milímetro menos en cada medida total) entra
// sin forzar y sigue siendo lo bastante ajustado para que el inserto trabe
// la tapa. No es calibrable desde la página: va fija acá.
export const INSERT_CLEARANCE = 0.5;

// TOP-INSERT: rectángulo liso que cae dentro del hueco interno
// (spanX × spanY) con INSERT_CLEARANCE de holgura a cada lado, con su
// propio agujero en cruz centrado en el panel, mismas medidas que el de
// TOP (así quedan alineados una vez pegado por debajo, centrado — la
// holgura es simétrica, así que centrar el inserto en el hueco sigue
// alineando los dos agujeros).
export function buildInsertPanel({
  spanX, spanY, gs, t, material,
}) {
  const edges = {
    top: { gender: 'plain' },
    bottom: { gender: 'plain' },
    left: { gender: 'plain' },
    right: { gender: 'plain' },
  };
  const width = spanX - 2 * INSERT_CLEARANCE;
  const height = spanY - 2 * INSERT_CLEARANCE;
  const spec = { width, height, edges };
  const hole = crossHoleFeature({
    id: 'grip-hole', cx: width / 2, cy: height / 2, span: gs, thickness: t,
  });
  return {
    id: 'top-insert',
    label: 'TOP-INSERT',
    width,
    height,
    edges,
    points: panelOutline(spec, material),
    features: [hole],
  };
}

const ARC_STEPS = 32;

// Mismo patrón que el arco tesselado de handleCapPoints en hinged-box.js:
// centro (cx,cy), ángulo 180°→(cx-radius,cy), 270°→(cx,cy-radius) (el
// punto más arriba, y crece hacia abajo), 360°→(cx+radius,cy). Un barrido
// de 180 a 360 traza un semicírculo que abulta hacia arriba sobre una
// base horizontal en y=cy.
function arc(cx, cy, radius, fromDeg, toDeg, steps = ARC_STEPS) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const a = ((fromDeg + (toDeg - fromDeg) * (i / steps)) * Math.PI) / 180;
    pts.push({ x: cx + radius * Math.cos(a), y: cy + radius * Math.sin(a) });
  }
  return pts;
}

// HANDLE-A: domo intacto (sin tocar la curva), con la ranura de encastre
// abierta en el canto recto de ABAJO (el fondo del vástago), subiendo
// hasta el plano de unión splitY. Sólo líneas rectas, ningún cálculo de
// arco hace falta para la ranura misma — el domo se centra en (0,0), así
// que el primer punto del arco (180°) ya es (-R,0): no hace falta repetir
// ese punto a mano antes de empezar el arco.
function buildHandleBottomSlotted({
  R, gs, t, D, splitY,
}) {
  return [
    ...arc(0, 0, R, 180, 360),
    { x: gs / 2, y: 0 },
    { x: gs / 2, y: D },
    { x: t / 2, y: D },
    { x: t / 2, y: splitY },
    { x: -t / 2, y: splitY },
    { x: -t / 2, y: D },
    { x: -gs / 2, y: D },
    { x: -gs / 2, y: 0 },
  ];
}

// HANDLE-B: la ranura se abre en la PUNTA del domo (la curva), no en el
// vástago (que acá queda macizo). deltaDeg es el ángulo, medido desde el
// ápice (270°), donde la pared de la ranura (x = ±t/2) cruza la curva:
// sale de resolver R·cos(270°−δ) = −t/2 con la misma convención de arc()
// de arriba, dando sin δ = t/(2R). El arco de 180° a 270−δ TERMINA
// exactamente en (−t/2, archCrossY) — y el de 270+δ a 360 EMPIEZA
// exactamente en (t/2, archCrossY) — por eso esos dos puntos no se repiten
// a mano entre el arco y la ranura, sólo el fondo de la ranura (splitY) sí
// hace falta escribirlo explícito.
function buildHandleApexSlotted({
  R, gs, t, D, splitY, archCrossY,
}) {
  const deltaDeg = (Math.asin(t / (2 * R)) * 180) / Math.PI;
  return [
    ...arc(0, 0, R, 180, 270 - deltaDeg),
    { x: -t / 2, y: splitY },
    { x: t / 2, y: splitY },
    ...arc(0, 0, R, 270 + deltaDeg, 360),
    { x: gs / 2, y: 0 },
    { x: gs / 2, y: D },
    { x: -gs / 2, y: D },
    { x: -gs / 2, y: 0 },
  ];
}

export function buildHandlePanels({
  R, gs, t, D, splitY, archCrossY,
}) {
  const edges = {
    top: { gender: 'plain' },
    bottom: { gender: 'plain' },
    left: { gender: 'plain' },
    right: { gender: 'plain' },
  };
  const bboxWidth = 2 * R;
  const bboxHeight = R + D;
  const handleA = {
    id: 'handle-a',
    label: 'HANDLE-A',
    width: bboxWidth,
    height: bboxHeight,
    edges,
    points: buildHandleBottomSlotted({
      R, gs, t, D, splitY,
    }),
  };
  const handleB = {
    id: 'handle-b',
    label: 'HANDLE-B',
    width: bboxWidth,
    height: bboxHeight,
    edges,
    points: buildHandleApexSlotted({
      R, gs, t, D, splitY, archCrossY,
    }),
  };
  return { handleA, handleB };
}

export function validateGrip({
  t, gd, gs, spanX, spanY,
}) {
  const errors = [];
  if (!isPositive(gd)) errors.push('El diámetro de la perilla debe ser mayor que 0.');
  if (!isPositive(gs)) errors.push('El ancho del agujero en cruz debe ser mayor que 0.');
  if (errors.length > 0) return errors;

  if (gs <= t + 2 * EDGE_MARGIN) {
    errors.push(`El vástago de la perilla (${gs} mm) es demasiado angosto para ${t} mm de material: no queda pared a los costados de la ranura.`);
  }
  if (gd <= gs + 2 * EDGE_MARGIN) {
    errors.push(`La perilla (${gd} mm de diámetro) es demasiado chica, o el agujero (${gs} mm) demasiado ancho: el domo no alcanza a apoyarse sobre la tapa.`);
  }
  // El agujero vive en el inserto, que ya salió una holgura más chico por
  // lado: el margen se mide contra la pieza real, no contra el hueco.
  const insertSide = Math.min(spanX, spanY) - 2 * INSERT_CLEARANCE;
  if (gs + 2 * EDGE_MARGIN >= insertSide) {
    errors.push(`El material es demasiado grueso, o la perilla demasiado ancha, para una caja de este tamaño: el agujero en cruz (${gs} mm) no cabe dentro del hueco interno.`);
  }
  return errors;
}

// Margen del reborde del domo (gd−gs)/2 por debajo del cual avisamos que
// puede costar agarrarla — umbral elegido a ojo, mayor que el margen de
// error (EDGE_MARGIN = 2) para que quede una franja de aviso antes de
// llegar al error bloqueante.
const GRIP_RIM_WARNING_MARGIN = 5;

export function gripWarnings({ gd, gs }) {
  const warnings = [];
  if (Number.isFinite(gd) && Number.isFinite(gs) && (gd - gs) / 2 < GRIP_RIM_WARNING_MARGIN) {
    warnings.push(`El reborde de la perilla queda angosto (${((gd - gs) / 2).toFixed(1)} mm): puede costar agarrarla.`);
  }
  return warnings;
}
