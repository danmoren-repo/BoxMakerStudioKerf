// Checks del acomodo en planchas, los cupones, la caja sin tapa y los límites.
import { boundingBox } from '../js/core/geometry.js';
import { nestPanels } from '../js/core/nesting.js';
import { signedArea, pathLength, sheetStats } from '../js/core/sheet-stats.js';
import { limitErrors, MAX_DIVIDERS, MAX_SIZE } from '../js/core/limits.js';
import { buildBox } from '../js/boxes/simple-box.js';
import { buildSlidingBox } from '../js/boxes/sliding-box.js';
import { buildSlidingSupportBox } from '../js/boxes/sliding-support-box.js';
import { buildHingedBox } from '../js/boxes/hinged-box.js';
import { buildHingedDoubleBox } from '../js/boxes/hinged-double-box.js';
import { buildKerfCoupon, buildHingeCoupon } from '../js/boxes/coupons.js';

const BASE = {
  length: 200, width: 150, height: 80, thickness: 3, kerf: 0.15, tabWidth: 9, dimensionMode: 'outer',
};
const DIVIDED = { lengthDividers: 2, widthDividers: 1 };

export const OPEN = { ...BASE, lidType: 'none' };
export const OPEN_DIV = { ...OPEN, ...DIVIDED, dividerMode: 'tabbed' };

const BOXES = {
  espigas: () => buildBox({ ...BASE, lidType: 'finger' }),
  'espigas con divisores': () => buildBox({ ...BASE, ...DIVIDED, lidType: 'finger' }),
  'plana con agarradera': () => buildBox({ ...BASE, lidType: 'flat', grip: true }),
  'canal grabado': () => buildSlidingBox({ ...BASE, lidType: 'sliding', slideClearance: 0.2 }),
  'soportes pegados': () => buildSlidingSupportBox({
    ...BASE, lidType: 'sliding', slideMethod: 'supports', slideClearance: 0.2,
  }),
  bisagra: () => buildHingedBox({ ...BASE, lidType: 'hinged' }),
  'bisagra doble': () => buildHingedDoubleBox({ ...BASE, lidType: 'hingedDouble' }),
  'sin tapa': () => buildBox(OPEN),
  'cupón de kerf': () => buildKerfCoupon(BASE),
  'cupón de bisagra': () => buildHingeCoupon(BASE),
};
const OPTIONS = {
  'sin límite': {},
  'sin girar': { allowRotate: false },
  '600 × 400': { bed: { width: 600, height: 400 }, gap: 3, margin: 8 },
  '260 × 220': { bed: { width: 260, height: 220 } },
};

const close = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;

// Distancia de cada punto de los features a los primeros puntos del contorno.
// Con tres distancias, un punto que se corra o se refleje queda delatado.
const signature = (points, features) => (features ?? []).flatMap((f) => f.points.flatMap((p) => (
  points.slice(0, 3).map((q) => Math.hypot(p.x - q.x, p.y - q.y))
)));

export function runWorkshopChecks(check, assert) {
  for (const [boxName, build] of Object.entries(BOXES)) {
    check(`acomodo ${boxName}: completo, sin choques, dentro de la plancha y sin reflejar`, () => {
      const box = build();
      assert(box.errors.length === 0, box.errors.join(' | '));
      for (const [optName, opts] of Object.entries(OPTIONS)) {
        const { sheets, errors } = nestPanels(box.panels, opts);
        const at = `${optName}: `;
        assert(errors.length === 0, at + errors.join(' | '));
        const { gap = 5, margin = 5, bed } = opts;

        const placed = sheets.flatMap((s) => s.items.map((i) => i.panel.id)).sort();
        const wanted = box.panels.map((p) => p.id).sort();
        assert(placed.join() === wanted.join(), `${at}faltan o sobran piezas: ${placed}`);

        for (const sheet of sheets) {
          assert(!bed || (sheet.width === bed.width && sheet.height === bed.height), `${at}la hoja no mide la cama`);
          const bounds = sheet.items.map((i) => boundingBox([...i.points, ...i.features.flatMap((f) => f.points)]));
          bounds.forEach((b, i) => {
            const id = sheet.items[i].panel.id;
            assert(b.minX >= margin - 1e-3 && b.minY >= margin - 1e-3
              && b.maxX <= sheet.width - margin + 1e-3 && b.maxY <= sheet.height - margin + 1e-3,
            `${at}${id} se sale del margen`);
            for (let j = i + 1; j < bounds.length; j += 1) {
              const c = bounds[j];
              const apart = Math.max(b.minX - c.maxX, c.minX - b.maxX, b.minY - c.maxY, c.minY - b.maxY);
              assert(apart >= gap - 1e-6, `${at}${id} y ${sheet.items[j].panel.id} quedan a ${apart.toFixed(3)} mm`);
            }
          });
          for (const item of sheet.items) {
            assert(opts.allowRotate !== false || !item.rotated, `${at}${item.panel.id} se giró`);
            assert(close(signedArea(item.points), signedArea(item.panel.points), 1e-4), `${at}${item.panel.id} quedó reflejada`);
            const before = signature(item.panel.points, item.panel.features);
            const after = signature(item.points, item.features);
            assert(before.length === after.length && before.every((d, i) => close(d, after[i])),
              `${at}los cortes de ${item.panel.id} se movieron de lugar`);
          }
        }
      }
    });
  }

  check('acomodo: una pieza que no cabe se nombra, y se avisa si girada cabría', () => {
    const { panels } = BOXES.espigas();
    const small = nestPanels(panels, { bed: { width: 100, height: 100 } });
    assert(small.sheets.length === 0 && small.errors.length === 1 && small.errors[0].includes('BOTTOM'), small.errors.join(' | '));
    const turned = nestPanels(panels, { bed: { width: 170, height: 260 }, allowRotate: false });
    assert(turned.errors.length > 0 && turned.errors[0].includes('Giradas sí caben'), turned.errors.join(' | '));
    assert(nestPanels(panels, { bed: { width: 170, height: 260 } }).errors.length === 0, 'girada debía caber');
  });

  check('acomodo: opciones absurdas dan error y no NaN', () => {
    const { panels } = BOXES.espigas();
    for (const opts of [{ gap: NaN }, { gap: -1 }, { margin: NaN }, { bed: { width: NaN, height: 10 } }, { bed: { width: 0, height: 10 } }]) {
      const r = nestPanels(panels, opts);
      assert(r.errors.length > 0 && r.sheets.length === 0, JSON.stringify(opts));
    }
  });

  check('estadísticas: un cuadrado de 10 con agujero de 2 recorre 48 mm', () => {
    const square = (s) => [{ x: 0, y: 0 }, { x: s, y: 0 }, { x: s, y: s }, { x: 0, y: s }];
    assert(close(pathLength(square(10)), 40), 'perímetro');
    const s = sheetStats([{
      width: 20, height: 20, items: [{ points: square(10), features: [{ layer: 'cut', points: square(2) }, { layer: 'engrave', points: square(5) }] }],
    }]);
    assert(close(s.cutLength, 48) && close(s.usage, 0.25) && s.pieces === 1, JSON.stringify(s));
  });

  check('sin tapa: cinco piezas, canto liso y el interior sólo pierde el fondo', () => {
    const box = buildBox(OPEN);
    assert(box.panels.length === 5 && !box.panels.some((p) => p.id === 'top'), 'sobra o falta una pieza');
    assert(box.inner.height === 77, `interior de ${box.inner.height}`);
    for (const id of ['front', 'back', 'left', 'right']) {
      const panel = box.panels.find((p) => p.id === id);
      assert(panel.points.filter((p) => p.y < 1).length === 2, `${id}: el canto de arriba no es liso`);
      assert(panel.height === 80, `${id}: mide ${panel.height}`);
    }
    const inner = buildBox({ ...OPEN, dimensionMode: 'inner' });
    assert(inner.outer.height === 83 && inner.inner.height === 80, 'modo interiores');
  });

  check('sin tapa: las juntas son las mismas que con tapa de espigas', () => {
    const open = buildBox(OPEN);
    const closed = BOXES.espigas();
    const bottom = (box) => JSON.stringify(box.panels.find((p) => p.id === 'bottom').points);
    assert(bottom(open) === bottom(closed), 'el fondo cambió');
    assert(JSON.stringify(open.joints) === JSON.stringify(closed.joints), 'las juntas cambiaron');
  });

  check('cupón de kerf: cubre madera y acrílico, y cada pieza lleva sus muescas', () => {
    for (const thickness of [1, 2, 3, 6, 10]) {
      const { panels, legend } = buildKerfCoupon({ ...BASE, thickness });
      assert(legend.length === 8 && legend[0].value <= 0.1 && legend[7].value >= 0.25, JSON.stringify(legend));
      for (const { notches } of legend) {
        for (const gender of ['male', 'female']) {
          const { points, height, width } = panels.find((p) => p.id === `kerf-${gender}-${notches}`);
          const tops = points.filter((p) => close(p.y, height - 2));
          assert(tops.length === notches * 2, `${gender} ${notches}: ${tops.length / 2} muescas`);
          assert(tops.every((p) => p.x >= 2 && p.x <= width - 2), `${gender} ${notches}: muesca en la orilla`);
        }
      }
    }
  });

  check('cupón de kerf: ya cortado, el par del kerf real queda sin juego y los demás no', () => {
    const { panels, legend } = buildKerfCoupon(BASE);
    const span = (id, y) => {
      const xs = panels.find((p) => p.id === id).points.filter((p) => close(p.y, y)).map((p) => p.x).sort((a, b) => a - b);
      return xs[1] - xs[0];
    };
    // El haz se come medio kerf a cada lado de la línea: el dedo queda más
    // angosto y la ranura más ancha.
    for (const { value: real } of legend) {
      const play = legend.map(({ notches }) => (
        (span(`kerf-female-${notches}`, 3) + real) - (span(`kerf-male-${notches}`, -3) - real)
      ));
      play.forEach((p, i) => assert(close(p, 2 * (real - legend[i].value)), `kerf ${real}, par ${i + 1}: juego ${p}`));
      const best = play.findIndex((p) => close(p, 0));
      assert(legend[best]?.value === real, `con kerf ${real} calza el par ${best + 1}`);
    }
  });

  check('acomodo: sólo gira si ahorra una plancha o si recta no cabe', () => {
    const bed = { width: 900, height: 1200 };
    const turned = (box, opts) => nestPanels(box.panels, opts).sheets.flatMap((s) => s.items).filter((i) => i.rotated).length;
    assert(turned(BOXES.espigas(), { bed }) === 0, 'giró una caja que cabía recta');
    const big = buildBox({ ...BASE, length: 600, width: 500, height: 300 });
    const free = nestPanels(big.panels, { bed }).sheets.length;
    const fixed = nestPanels(big.panels, { bed, allowRotate: false }).sheets.length;
    assert(free < fixed && turned(big, { bed }) > 0, `${free} planchas girando, ${fixed} sin girar`);
    assert(turned(BOXES.espigas(), { bed: { width: 170, height: 260 } }) > 0, 'recta no cabía y no giró');
  });

  check('cupón de bisagra: los agujeros son los mismos que los de la caja', () => {
    const { panels, legend } = buildHingeCoupon(BASE);
    const plate = panels.find((p) => p.id === 'hinge-plate');
    const at = legend.findIndex((l) => l.value === 0.5);
    assert(at >= 0, 'falta la holgura actual');
    const real = BOXES.bisagra().panels.find((p) => p.id === 'left').features.find((f) => f.id === 'hinge-hole');
    const size = (f) => boundingBox(f.points).width;
    assert(close(size(plate.features[at]), size(real)), `${size(plate.features[at])} ≠ ${size(real)}`);
    assert(plate.points.filter((p) => close(p.y, plate.height - 2)).length === 30, 'esperaba 1+2+3+4+5 muescas');
  });

  check('cupones: valores inválidos dan error', () => {
    for (const bad of [{ thickness: NaN }, { kerf: NaN }, { kerf: -1 }, { thickness: 0 }]) {
      assert(buildKerfCoupon({ ...BASE, ...bad }).errors.length > 0, `kerf ${JSON.stringify(bad)}`);
      assert(buildHingeCoupon({ ...BASE, ...bad }).errors.length > 0, `bisagra ${JSON.stringify(bad)}`);
    }
  });

  check('límites: una caja normal pasa y una absurda no', () => {
    assert(limitErrors(BASE).length === 0, 'rechazó una caja normal');
    for (const bad of [
      { length: MAX_SIZE + 1 }, { thickness: 51 }, { lidThickness: 51 }, { tabWidth: 0.01 }, { length: 3000, tabWidth: 2 }, { widthDividers: MAX_DIVIDERS + 1 },
    ]) assert(limitErrors({ ...BASE, ...bad }).length === 1, JSON.stringify(bad));
  });
}
