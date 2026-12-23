// Cupones de calibración: piezas chicas para cortar antes que la caja. Se
// dibujan con las MISMAS funciones que las piezas de verdad, así que el número
// que calza en el cupón es exactamente el que va en el campo del formulario.
//
// Cada valor se reconoce contando muescas y no leyendo un texto: los nombres
// se apagan antes de cortar.
import { round } from '../core/geometry.js';
import { holeFeature, panelOutline } from '../core/panel.js';
import { isPositive, KERF_INVALID, KERF_TOO_BIG, lidThicknessFor } from './shared.js';
import { hingedHeights, LID_SIDE_GAP } from './hinged-box.js';

const COUNT = 5;
// Kerf de los pares del cupón. Es una ventana fija, que cubre madera y acrílico:
// si dependiera del campo, un punto de partida malo dejaría fuera el valor real.
const KERFS = [0.05, 0.09, 0.13, 0.17, 0.21, 0.25, 0.29, 0.33];
const NOTCH = 2; // lado de la muesca, y también la separación entre muescas
const PLAIN = { gender: 'plain' };

const fail = (...errors) => ({ errors, panels: [], legend: [] });

// Cinco valores alrededor del actual, sin llegar a `floor`.
function valuesAround(center, step, floor) {
  const start = Math.max(floor, center - step * Math.floor(COUNT / 2));
  return Array.from({ length: COUNT }, (_, i) => round(start + i * step, 3));
}

// `count` muescas en el canto de abajo, recorrido de derecha a izquierda como
// en panelOutline.
function bottomNotches(count, y) {
  const points = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const x = NOTCH * (2 + 2 * i);
    points.push({ x: x + NOTCH, y }, { x: x + NOTCH, y: y - NOTCH }, { x, y: y - NOTCH }, { x, y });
  }
  return points;
}

// Mete las muescas entre las dos esquinas de abajo del contorno.
function withNotches(points, width, height, count) {
  const at = points.findIndex((p) => p.x === width && p.y === height);
  return [...points.slice(0, at + 1), ...bottomNotches(count, height), ...points.slice(at + 1)];
}

// Pares macho/hembra, cada uno dibujado con un kerf distinto. Con el haz ya
// descontado, el juego de un par es 2 × (kerf real − kerf dibujado): el par 1 es
// el más flojo, el último el más apretado, y el que queda en cero dice el kerf.
export function buildKerfCoupon({ thickness: t, kerf }) {
  if (!isPositive(t)) return fail('El grosor del material debe ser mayor que 0.');
  if (!Number.isFinite(kerf) || kerf < 0) return fail(KERF_INVALID);
  if (kerf >= t) return fail(KERF_TOO_BIG);

  const tabWidth = Math.max(3 * t, 6);
  // Un dedo al centro, y a lo ancho espacio para todas las muescas.
  const width = Math.max(5 * tabWidth, NOTCH * (2 * KERFS.length + 3));
  const height = Math.max(3 * t, 14);
  // Un kerf mayor que la ventana (material muy grueso) lleva la suya propia.
  const values = kerf <= KERFS[KERFS.length - 1] ? KERFS : valuesAround(kerf, 0.04, 0.02);
  const legend = values
    .filter((value) => value < t)
    .map((value, i) => ({ notches: i + 1, value }));
  const piece = (gender, { notches, value }) => {
    const edges = {
      top: { gender, startsSolid: true }, right: PLAIN, bottom: PLAIN, left: PLAIN,
    };
    const points = panelOutline({ width, height, edges }, { thickness: t, kerf: value, tabWidth: width / 5 });
    return {
      id: `kerf-${gender}-${notches}`,
      label: `K ${value}`,
      width, height, edges,
      points: withNotches(points, width, height, notches),
    };
  };
  return {
    errors: [],
    legend,
    panels: legend.flatMap((entry) => [piece('male', entry), piece('female', entry)]),
  };
}

// Una placa con cinco agujeros de bisagra, cada uno con otra holgura, y una
// espiga suelta para girar dentro de ellos.
export function buildHingeCoupon(params) {
  const { thickness: t, kerf } = params;
  const tl = lidThicknessFor(params);
  const { ps, hc } = hingedHeights(params);
  if (!isPositive(t) || !isPositive(tl) || !isPositive(ps)) {
    return fail('El grosor y la espiga de la bisagra deben ser mayores que 0.');
  }
  if (!Number.isFinite(hc) || hc < 0) return fail('La holgura del agujero no puede ser negativa.');
  if (!Number.isFinite(kerf) || kerf < 0) return fail(KERF_INVALID);

  const legend = valuesAround(hc, 0.15, 0).map((value, i) => ({ notches: i + 1, value }));
  const holeFor = (value) => Math.sqrt(ps * ps + tl * tl) + value;
  // Cada celda tiene que dar para su agujero y para cinco muescas.
  const cell = Math.max(holeFor(legend[COUNT - 1].value) + 6, NOTCH * (2 * COUNT + 2));
  const depth = holeFor(legend[COUNT - 1].value) + 8 + NOTCH;
  const width = cell * COUNT;
  const cy = (depth - NOTCH) / 2;
  const notches = [...legend].reverse().flatMap((entry) => (
    bottomNotches(entry.notches, depth)
      .map((p) => ({ x: p.x + (entry.notches - 1) * cell, y: p.y }))
  ));

  // La espiga sale igual que en la tapa: sin kerf y un pelo más larga que la pared.
  const pegOut = t + LID_SIDE_GAP;
  const grip = { width: Math.max(4 * ps, 16), height: 30 };
  const pegX = (grip.width - ps) / 2;
  return {
    errors: [],
    legend,
    panels: [
      {
        id: 'hinge-plate', label: 'BISAGRA', width, height: depth,
        points: [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: depth }, ...notches, { x: 0, y: depth }],
        features: legend.map((entry, i) => holeFeature({
          id: `hole-${entry.notches}`, cx: cell * (i + 0.5), cy, diameter: holeFor(entry.value), kerf,
        })),
      },
      {
        id: 'hinge-peg', label: 'ESPIGA', width: grip.width, height: grip.height,
        points: [
          { x: 0, y: 0 }, { x: pegX, y: 0 }, { x: pegX, y: -pegOut },
          { x: pegX + ps, y: -pegOut }, { x: pegX + ps, y: 0 }, { x: grip.width, y: 0 },
          { x: grip.width, y: grip.height }, { x: 0, y: grip.height },
        ],
      },
    ],
  };
}
