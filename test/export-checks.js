// Checks de los archivos que se descargan: DXF y ZIP.
import { sheetToDxf } from '../js/render/dxf.js';
import { zipFiles } from '../js/render/zip.js';

export function runExportChecks(check, assert) {
  check('DXF mantiene pares código/valor', () => {
    const lines = sampleDxf().trimEnd().split('\n');
    assert(lines.length % 2 === 0, 'DXF debe tener pares');
    for (let i = 0; i < lines.length; i += 2) assert(lines[i].trim() !== '', 'Código vacío');
  });

  check('DXF: polilíneas cerradas, en orden, con el y volteado y sin reflejar', () => {
    const lines = polylines(sampleDxf());
    // Corte de adentro, grabado y, al final, el contorno.
    assert(lines.map((l) => l.layer).join() === 'CORTE,GRABADO,CORTE', lines.map((l) => l.layer).join());
    assert(lines.every((l) => l.closed), 'hay una polilínea abierta');
    const source = SAMPLE.items[0];
    const expected = [...source.features.map((f) => f.points), source.points];
    lines.forEach((line, n) => {
      assert(line.points.length === expected[n].length, `polilínea ${n}: ${line.points.length} vértices`);
      line.points.forEach((p, k) => assert(
        Math.abs(p.x - expected[n][k].x) < 1e-3 && Math.abs(p.y - (SAMPLE.height - expected[n][k].y)) < 1e-3,
        `polilínea ${n}, vértice ${k}: (${p.x}, ${p.y})`,
      ));
    });
  });

  check('DXF asigna capas', () => {
    const text = sampleDxf();
    assert(text.includes('8\nCORTE'), 'Falta capa CORTE');
    assert(text.includes('8\nGRABADO'), 'Falta capa GRABADO');
    assert(text.includes('8\nNOMBRES'), 'Falta capa NOMBRES');
  });

  check('DXF alterna etiquetas', () => {
    assert(sampleDxf().includes('\n0\nTEXT\n'), 'Debe incluir etiqueta');
    assert(!sampleDxf({ showLabels: false }).includes('\n0\nTEXT\n'), 'No debe incluir etiqueta');
  });

  check('DXF rechaza coordenadas no finitas', () => {
    let threw = false;
    try { sampleDxf({ bad: true }); } catch (error) { threw = /finite/.test(error.message); }
    assert(threw, 'Debe lanzar Error claro');
  });

  check('ZIP reconoce firmas y offsets', () => {
    const zip = zipSample();
    assert(u32(zip, 0) === 0x04034b50, 'Firma local incorrecta');
    const central = findSignature(zip, 0x02014b50);
    assert(central > 0 && u32(zip, zip.length - 22) === 0x06054b50, 'Firmas ZIP incorrectas');
    assert(u32(zip, zip.length - 6) === central, 'Offset central incorrecto');
  });

  check('ZIP usa CRC conocido y nombres UTF-8', () => {
    const zip = zipSample();
    assert(u32(zip, 14) === 0xcbf43926, 'CRC conocido incorrecto');
    assert((u16(zip, 6) & 0x800) !== 0, 'Falta bandera UTF-8');
    assert(new TextDecoder().decode(zip.slice(30, 36)) === 'ñ.txt', 'Nombre UTF-8 incorrecto');
  });

  check('ZIP rechaza nombres inválidos', () => {
    for (const name of ['', 'a/b', 'a\\b', 'a..b']) {
      let threw = false;
      try { zipFiles([{ name, data: '' }]); } catch { threw = true; }
      assert(threw, `Debe rechazar ${name}`);
    }
  });
}

const pts = (list) => list.map(([x, y]) => ({ x, y }));
const SAMPLE = {
  width: 100,
  height: 80,
  items: [{
    panel: { id: 'p', label: 'P\n1' },
    points: pts([[0, 0], [30, 0], [30, 10], [0, 20]]),
    features: [
      { id: 'c', layer: 'cut', points: pts([[2, 2], [4, 2], [4, 4], [2, 4]]) },
      { id: 'e', layer: 'engrave', points: pts([[5, 5], [6, 5], [6, 6]]) },
    ],
  }],
};

function sampleDxf({ showLabels = true, bad = false } = {}) {
  const [item] = SAMPLE.items;
  const sheet = bad ? { ...SAMPLE, items: [{ ...item, points: [{ x: Infinity, y: 0 }] }] } : SAMPLE;
  return sheetToDxf(sheet, { showLabels });
}

// Lee las polilíneas de vuelta desde el texto, como haría un programa de corte.
function polylines(text) {
  const raw = text.trimEnd().split('\n');
  const found = [];
  let entity = '';
  for (let i = 0; i < raw.length; i += 2) {
    const [code, value] = [raw[i], raw[i + 1]];
    const line = found[found.length - 1];
    if (code === '0') {
      entity = value;
      if (value === 'POLYLINE') found.push({ layer: '', closed: false, points: [] });
      if (value === 'VERTEX') line.points.push({});
    } else if (entity === 'POLYLINE') {
      if (code === '8') line.layer = value;
      if (code === '70') line.closed = value === '1';
    } else if (entity === 'VERTEX') {
      if (code === '10') line.points[line.points.length - 1].x = Number(value);
      if (code === '20') line.points[line.points.length - 1].y = Number(value);
    }
  }
  return found;
}

function zipSample() {
  return zipFiles([{ name: 'ñ.txt', data: '123456789' }]);
}

function u16(data, offset) { return new DataView(data.buffer, data.byteOffset, data.byteLength).getUint16(offset, true); }
function u32(data, offset) { return new DataView(data.buffer, data.byteOffset, data.byteLength).getUint32(offset, true); }
function findSignature(data, signature) {
  for (let i = 0; i + 4 <= data.length; i += 1) if (u32(data, i) === signature) return i;
  return -1;
}
