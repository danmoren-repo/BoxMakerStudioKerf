// Números de una lista de planchas: cuánto recorre el láser y cuánto material
// se aprovecha. Sólo geometría: ni tiempos ni precios, que dependen de cada
// máquina y cada proveedor.

export function pathLength(points) {
  return points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + Math.hypot(q.x - p.x, q.y - p.y);
  }, 0);
}

// Área con signo (fórmula del cordón). El signo cambia si la figura se refleja.
export function signedArea(points) {
  return points.reduce((sum, p, i) => {
    const q = points[(i + 1) % points.length];
    return sum + p.x * q.y - q.x * p.y;
  }, 0) / 2;
}

// Rectángulo desde la esquina de la plancha hasta la última pieza: lo que hay
// que tener de material, y de ahí para afuera, el retazo que queda.
export function occupied(sheet) {
  const points = sheet.items.flatMap((item) => item.points);
  return {
    width: points.reduce((max, p) => Math.max(max, p.x), 0),
    height: points.reduce((max, p) => Math.max(max, p.y), 0),
  };
}

export function sheetStats(sheets) {
  let cutLength = 0;
  let pieceArea = 0;
  let sheetArea = 0;
  let pieces = 0;
  for (const sheet of sheets) {
    sheetArea += sheet.width * sheet.height;
    for (const item of sheet.items) {
      pieces += 1;
      cutLength += pathLength(item.points);
      pieceArea += Math.abs(signedArea(item.points));
      for (const f of item.features) if (f.layer === 'cut') cutLength += pathLength(f.points);
    }
  }
  return { cutLength, pieceArea, sheetArea, pieces, usage: sheetArea > 0 ? pieceArea / sheetArea : 0 };
}
