// Acomodo de las piezas en una o varias planchas. Matemática pura, sin DOM.
//
// Cada pieza se trata como su rectángulo envolvente y se coloca con MaxRects:
// se lleva la lista de los rectángulos libres más grandes de cada plancha y la
// pieza va al que mejor le calza. Ningún orden de colocación gana siempre, así
// que se prueban varios y se queda el que gasta menos.
//
// Una pieza se puede girar 90°, pero NUNCA reflejar: un lateral con canal
// reflejado saldría con el canal por fuera de la caja.
import { boundingBox, round } from './geometry.js';

const EPS = 1e-6;

export const DEFAULT_GAP = 5;
export const DEFAULT_MARGIN = 5;
const MAX_NAMED = 3; // piezas que se nombran cuando no caben

const area = (r) => r.w * r.h;

const ORDERS = [
  (a, b) => area(b) - area(a),
  (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h) || area(b) - area(a),
  (a, b) => b.h - a.h || b.w - a.w,
  (a, b) => b.w - a.w || b.h - a.h,
];

// Cada puntaje es [principal, desempate]; gana el menor.
const HEURISTICS = [
  // Lo más arriba posible: deja libre el resto de la plancha.
  (free, w, h) => [free.y + h, free.x],
  // El hueco que menos sobra por su lado corto.
  (free, w, h) => [Math.min(free.w - w, free.h - h), Math.max(free.w - w, free.h - h)],
];

function overlaps(a, b) {
  return a.x < b.x + b.w - EPS && b.x < a.x + a.w - EPS
    && a.y < b.y + b.h - EPS && b.y < a.y + a.h - EPS;
}

function contains(a, b) {
  return b.x >= a.x - EPS && b.y >= a.y - EPS
    && b.x + b.w <= a.x + a.w + EPS && b.y + b.h <= a.y + a.h + EPS;
}

// Quita `used` de los rectángulos libres y descarta los que queden dentro de otro.
function splitFree(free, used) {
  const next = [];
  for (const f of free) {
    if (!overlaps(f, used)) { next.push(f); continue; }
    if (used.x > f.x + EPS) next.push({ ...f, w: used.x - f.x });
    if (used.x + used.w < f.x + f.w - EPS) {
      next.push({ ...f, x: used.x + used.w, w: f.x + f.w - used.x - used.w });
    }
    if (used.y > f.y + EPS) next.push({ ...f, h: used.y - f.y });
    if (used.y + used.h < f.y + f.h - EPS) {
      next.push({ ...f, y: used.y + used.h, h: f.y + f.h - used.y - used.h });
    }
  }
  return next.filter((r, i) => !next.some((other, j) => (
    j !== i && contains(other, r) && (j < i || !contains(r, other))
  )));
}

function findSpot(free, rect, allowRotate, score) {
  let best = null;
  const turns = allowRotate && Math.abs(rect.w - rect.h) > EPS ? [false, true] : [false];
  for (const rotated of turns) {
    const w = rotated ? rect.h : rect.w;
    const h = rotated ? rect.w : rect.h;
    for (const f of free) {
      if (w > f.w + EPS || h > f.h + EPS) continue;
      const s = score(f, w, h);
      if (!best || s[0] < best.s[0] - EPS
        || (Math.abs(s[0] - best.s[0]) <= EPS && s[1] < best.s[1] - EPS)) {
        best = { s, x: f.x, y: f.y, w, h, rotated };
      }
    }
  }
  return best;
}

// Llena planchas de binW × binH. Devuelve null si alguna pieza no cabe.
function pack(rects, binW, binH, allowRotate, score) {
  const bins = [];
  for (const rect of rects) {
    let bin = null;
    let spot = null;
    for (const candidate of bins) {
      spot = findSpot(candidate.free, rect, allowRotate, score);
      if (spot) { bin = candidate; break; }
    }
    if (!spot) {
      bin = { free: [{ x: 0, y: 0, w: binW, h: binH }], placed: [], right: 0, bottom: 0 };
      spot = findSpot(bin.free, rect, allowRotate, score);
      if (!spot) return null;
      bins.push(bin);
    }
    bin.free = splitFree(bin.free, spot);
    bin.placed.push({ ...spot, index: rect.index });
    bin.right = Math.max(bin.right, spot.x + spot.w);
    bin.bottom = Math.max(bin.bottom, spot.y + spot.h);
  }
  return bins;
}

function bestPacking(rects, widths, binH, allowRotate, rate) {
  let best = null;
  for (const binW of widths) {
    for (const order of ORDERS) {
      const sorted = [...rects].sort((a, b) => order(a, b) || a.index - b.index);
      for (const score of HEURISTICS) {
        const bins = pack(sorted, binW, binH, allowRotate, score);
        if (!bins) continue;
        const value = rate(bins);
        if (!best || value < best.value - EPS) best = { bins, value };
      }
    }
  }
  return best?.bins ?? null;
}

// Todo lo que ocupa una pieza: su contorno y, por si alguno se asoma, sus features.
function pieceBounds(panel) {
  return boundingBox([
    ...panel.points,
    ...(panel.features ?? []).flatMap((f) => f.points),
  ]);
}

function placeItem(panel, bbox, spot, margin) {
  // Giro de 90°: (x, y) → (−y, x). Es rotación pura (determinante +1).
  const move = spot.rotated
    ? (p) => ({ x: bbox.maxY - p.y + spot.x + margin, y: p.x - bbox.minX + spot.y + margin })
    : (p) => ({ x: p.x - bbox.minX + spot.x + margin, y: p.y - bbox.minY + spot.y + margin });
  return {
    panel,
    rotated: spot.rotated,
    points: panel.points.map(move),
    features: (panel.features ?? []).map((f) => ({ ...f, points: f.points.map(move) })),
  };
}

// Un acomodo, girando o no.
// opts.bed = { width, height } en mm, o null para una sola plancha a la medida.
function nestOnce(panels, {
  bed = null, gap = DEFAULT_GAP, margin = DEFAULT_MARGIN, allowRotate = true,
} = {}) {
  if (panels.length === 0) return { sheets: [], errors: [] };
  if (!(Number.isFinite(gap) && gap >= 0)) {
    return { sheets: [], errors: ['La separación entre piezas no puede ser negativa.'] };
  }
  if (!(Number.isFinite(margin) && margin >= 0)) {
    return { sheets: [], errors: ['El margen de la plancha no puede ser negativo.'] };
  }
  if (bed && !(Number.isFinite(bed.width) && bed.width > 0
    && Number.isFinite(bed.height) && bed.height > 0)) {
    return { sheets: [], errors: ['Las medidas de la plancha deben ser mayores que 0.'] };
  }

  const boxes = panels.map(pieceBounds);
  // La separación se suma a cada pieza, y una vez a la plancha: la última
  // pieza de la fila no necesita aire a su derecha.
  const rects = boxes.map((b, index) => ({ index, w: b.width + gap, h: b.height + gap }));

  let bins;
  if (bed) {
    const usableW = bed.width - 2 * margin;
    const usableH = bed.height - 2 * margin;
    const fits = (w, h) => w <= usableW + EPS && h <= usableH + EPS;
    const tooBig = [];
    let turnedWouldFit = true;
    boxes.forEach((b, i) => {
      const turned = fits(b.height, b.width);
      if (fits(b.width, b.height) || (allowRotate && turned)) return;
      tooBig.push(`${panels[i].label} (${round(b.width, 1)} × ${round(b.height, 1)} mm)`);
      turnedWouldFit = turnedWouldFit && turned;
    });
    if (tooBig.length > 0) {
      // Un solo mensaje: con muchos divisores serían decenas casi iguales.
      const rest = tooBig.length - MAX_NAMED;
      const names = tooBig.slice(0, MAX_NAMED).join(', ') + (rest > 0 ? ` y ${rest} más` : '');
      return {
        sheets: [],
        errors: [
          `No caben en la plancha de ${round(bed.width, 1)} × ${round(bed.height, 1)} mm `
          + `con ${round(margin, 1)} mm de margen: ${names}.`
          + (turnedWouldFit ? ' Giradas sí caben: permite girar las piezas.' : ''),
        ],
      };
    }
    // Menos planchas primero; a igual número, la última lo más vacía posible,
    // que es el retazo que se puede volver a usar.
    bins = bestPacking(rects, [usableW + gap], usableH + gap, allowRotate, (all) => {
      const last = all[all.length - 1];
      return all.length + (last.right * last.bottom) / ((usableW + gap) * (usableH + gap) * 2);
    });
  } else {
    const total = rects.reduce((sum, r) => sum + area(r), 0);
    const stack = rects.reduce((sum, r) => sum + Math.max(r.w, r.h), 0);
    const narrowest = Math.max(...rects.map((r) => (allowRotate ? Math.min(r.w, r.h) : r.w)));
    const widest = Math.max(narrowest, Math.sqrt(total) * 1.8);
    const steps = rects.length > 60 ? 6 : 24;
    const widths = Array.from({ length: steps + 1 }, (_, i) => (
      narrowest + ((widest - narrowest) * i) / steps
    ));
    bins = bestPacking(rects, widths, stack, allowRotate, ([bin]) => {
      const ratio = Math.max(bin.right / bin.bottom, bin.bottom / bin.right);
      // Una tira larguísima gasta poco en el papel, pero no se puede manejar.
      return bin.right * bin.bottom * (ratio > 2 ? ratio / 2 : 1);
    });
  }

  const sheets = bins.map((bin) => ({
    width: bed ? bed.width : round(bin.right - gap + 2 * margin),
    height: bed ? bed.height : round(bin.bottom - gap + 2 * margin),
    items: bin.placed
      .map((spot) => ({ index: spot.index, item: placeItem(panels[spot.index], boxes[spot.index], spot, margin) }))
      .sort((a, b) => a.index - b.index)
      .map(({ item }) => item),
  }));
  return { sheets, errors: [] };
}

const sheetArea = (sheets) => sheets.reduce((sum, s) => sum + s.width * s.height, 0);

// Girar cambia el sentido de la veta, así que con `allowRotate` se gira sólo si
// vale la pena: porque recta no cabe, porque ahorra una plancha o, sin medida
// de cama, porque la hoja sale al menos un 10 % más chica.
export function nestPanels(panels, options = {}) {
  const straight = nestOnce(panels, { ...options, allowRotate: false });
  if (options.allowRotate === false) return straight;
  const turned = nestOnce(panels, { ...options, allowRotate: true });
  if (turned.errors.length > 0 || straight.errors.length > 0) return turned;
  const saves = options.bed
    ? turned.sheets.length < straight.sheets.length
    : sheetArea(turned.sheets) < 0.9 * sheetArea(straight.sheets);
  return saves ? turned : straight;
}
