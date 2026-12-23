import { boundingBox, labelSize, pathFromPoints, round } from '../core/geometry.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const INKSCAPE_NS = 'http://www.inkscape.org/namespaces/inkscape';
const MARGIN = 10;
const GAP = 10;
const COLUMNS = 3;
const CUT_COLOR = '#000000';
const ENGRAVE_COLOR = '#e5484d';

// Todas las piezas en una hoja, en filas de tres. La app acomoda con
// core/nesting.js; esto queda para dibujar una caja suelta (los self-checks).
export function renderBox(box, options) {
  const placed = layout(box.panels);
  return renderSheet({
    width: placed.width + 2 * MARGIN,
    height: placed.height + 2 * MARGIN,
    items: placed.items,
  }, options);
}

// One SVG in real millimetres: width/height carry the mm suffix and the viewBox
// repeats the same numbers, so 1 user unit = 1 mm in Inkscape and LightBurn.
export function renderSheet(sheet, { showLabels = true } = {}) {
  const sheetWidth = round(sheet.width);
  const sheetHeight = round(sheet.height);

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('xmlns', SVG_NS);
  svg.setAttribute('width', `${sheetWidth}mm`);
  svg.setAttribute('height', `${sheetHeight}mm`);
  svg.setAttribute('viewBox', `0 0 ${sheetWidth} ${sheetHeight}`);
  svg.setAttribute('xmlns:inkscape', INKSCAPE_NS);

  const layerGroup = (id, label, stroke) => {
    const g = document.createElementNS(SVG_NS, 'g');
    g.setAttribute('id', id);
    g.setAttribute('fill', 'none');
    g.setAttribute('stroke', stroke);
    g.setAttribute('stroke-width', '0.2');
    g.setAttributeNS(INKSCAPE_NS, 'inkscape:groupmode', 'layer');
    g.setAttributeNS(INKSCAPE_NS, 'inkscape:label', label);
    return g;
  };

  const cuts = layerGroup('cut', 'Corte', CUT_COLOR);
  const engrave = layerGroup('engrave', 'Grabado', ENGRAVE_COLOR);
  let engraveCount = 0;

  const labels = document.createElementNS(SVG_NS, 'g');
  labels.setAttribute('id', 'labels');
  labels.setAttributeNS(INKSCAPE_NS, 'inkscape:groupmode', 'layer');
  labels.setAttributeNS(INKSCAPE_NS, 'inkscape:label', 'Nombres (no cortar)');
  labels.setAttribute('fill', '#b0b0b0');
  labels.setAttribute('font-family', 'sans-serif');
  labels.setAttribute('text-anchor', 'middle');

  for (const item of sheet.items) {
    // Los cortes de adentro van antes que el contorno: si el contorno se corta
    // primero, la pieza queda suelta y se puede mover a mitad de un agujero.
    for (const feature of item.features) {
      const featurePath = document.createElementNS(SVG_NS, 'path');
      featurePath.setAttribute('id', `${item.panel.id}-${feature.id}`);
      featurePath.setAttribute('d', pathFromPoints(feature.points));
      (feature.layer === 'cut' ? cuts : engrave).appendChild(featurePath);
      if (feature.layer !== 'cut') engraveCount += 1;
    }

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('id', item.panel.id);
    path.setAttribute('d', pathFromPoints(item.points));
    cuts.appendChild(path);

    if (showLabels) {
      const bbox = boundingBox(item.points);
      const text = document.createElementNS(SVG_NS, 'text');
      text.setAttribute('x', round(bbox.minX + bbox.width / 2));
      text.setAttribute('y', round(bbox.minY + bbox.height / 2));
      text.setAttribute('font-size', labelSize(bbox));
      text.setAttribute('dominant-baseline', 'middle');
      text.textContent = item.panel.label;
      labels.appendChild(text);
    }
  }

  svg.appendChild(cuts);
  if (engraveCount > 0) svg.appendChild(engrave);
  if (showLabels) svg.appendChild(labels);
  return svg;
}

// Plain row-by-row placement, three panels per row. No nesting optimisation:
// the goal is a readable sheet, not the tightest one.
function layout(panels) {
  const items = [];
  let cursorX = 0;
  let cursorY = 0;
  let rowHeight = 0;
  let sheetWidth = 0;

  panels.forEach((panel, index) => {
    const bbox = boundingBox(panel.points);
    if (index > 0 && index % COLUMNS === 0) {
      cursorY += rowHeight + GAP;
      cursorX = 0;
      rowHeight = 0;
    }
    const dx = MARGIN + cursorX - bbox.minX;
    const dy = MARGIN + cursorY - bbox.minY;
    items.push({
      panel,
      points: panel.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      features: (panel.features ?? []).map((f) => ({
        ...f,
        points: f.points.map((p) => ({ x: p.x + dx, y: p.y + dy })),
      })),
    });
    cursorX += bbox.width + GAP;
    sheetWidth = Math.max(sheetWidth, cursorX - GAP);
    rowHeight = Math.max(rowHeight, bbox.height);
  });

  return { items, width: sheetWidth, height: cursorY + rowHeight };
}
