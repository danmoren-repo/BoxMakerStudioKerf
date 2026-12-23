import { boundingBox, dedupePoints, labelSize, round } from '../core/geometry.js';

// DXF R12: el dialecto más viejo y el que abre todo programa de corte. No trae
// LWPOLYLINE, así que cada contorno es una POLYLINE cerrada (70 = 1).
// En DXF el eje y crece hacia ARRIBA: por eso y = alto de la hoja − y del SVG.
// Sin ese cambio las piezas saldrían reflejadas.
const PRINTABLE = /^[\x20-\x7e]$/;

export function sheetToDxf(sheet, { showLabels = true } = {}) {
  const width = finite(sheet?.width, 'sheet.width');
  const height = finite(sheet?.height, 'sheet.height');
  const lines = [
    '0', 'SECTION', '2', 'HEADER',
    '9', '$ACADVER', '1', 'AC1009',
    '9', '$INSUNITS', '70', '4',
    '9', '$MEASUREMENT', '70', '1',
    '9', '$EXTMIN', '10', number(0), '20', number(0),
    '9', '$EXTMAX', '10', number(width), '20', number(height),
    '0', 'ENDSEC',
    '0', 'SECTION', '2', 'TABLES',
    '0', 'TABLE', '2', 'LAYER', '70', '3',
    ...layer('CORTE', 7),
    ...layer('GRABADO', 1),
    ...layer('NOMBRES', 8),
    '0', 'ENDTAB', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
  ];

  for (const item of sheet.items ?? []) {
    // Primero lo de adentro: con el contorno cortado, la pieza ya está suelta.
    const features = item.features ?? [];
    for (const feature of features) {
      if (feature.layer === 'cut') {
        lines.push(...polyline(feature.points, 'CORTE', height));
      }
    }
    for (const feature of features) {
      if (feature.layer !== 'cut') {
        lines.push(...polyline(feature.points, 'GRABADO', height));
      }
    }
    lines.push(...polyline(item.points, 'CORTE', height));

    if (showLabels) {
      const points = checkedPoints(item.points, 'outline');
      const box = boundingBox(points);
      const x = box.minX + box.width / 2;
      const y = height - (box.minY + box.height / 2);
      lines.push(
        '0', 'TEXT', '8', 'NOMBRES',
        '10', number(x), '20', number(y), '40', number(labelSize(box)),
        '1', sanitize(item.panel?.label), '72', '1',
        '11', number(x), '21', number(y), '73', '2',
      );
    }
  }

  lines.push('0', 'ENDSEC', '0', 'EOF');
  return `${lines.join('\n')}\n`;
}

function layer(name, color) {
  return ['0', 'LAYER', '2', name, '70', '0', '62', String(color), '6', 'CONTINUOUS'];
}

function polyline(points, layerName, height) {
  const checked = checkedPoints(points, 'polyline');
  const clean = dedupePoints(checked);
  const lines = ['0', 'POLYLINE', '8', layerName, '66', '1', '10', '0', '20', '0', '30', '0', '70', '1'];
  for (const point of clean) {
    lines.push('0', 'VERTEX', '8', layerName, '10', number(point.x), '20', number(height - point.y));
  }
  lines.push('0', 'SEQEND', '8', layerName);
  return lines;
}

function checkedPoints(points, label) {
  if (!Array.isArray(points)) throw new Error(`DXF ${label} points must be an array`);
  return points.map((point, index) => ({
    x: finite(point?.x, `${label}[${index}].x`),
    y: finite(point?.y, `${label}[${index}].y`),
  }));
}

function finite(value, label) {
  if (!Number.isFinite(value)) throw new Error(`DXF coordinate ${label} must be finite`);
  return value;
}

function number(value) {
  const result = round(value, 3);
  return Object.is(result, -0) ? '0.000' : result.toFixed(3);
}

function sanitize(value) {
  return String(value ?? '').split('').map((char) => PRINTABLE.test(char) ? char : '?').join('');
}
