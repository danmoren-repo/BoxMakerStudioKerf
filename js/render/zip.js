// ZIP mínimo, sin comprimir (método STORE): sólo junta las planchas en una
// descarga. La fecha es fija para que el mismo contenido dé el mismo archivo.
const encoder = new TextEncoder();

export function zipFiles(files) {
  if (!Array.isArray(files) || files.length === 0) throw new Error('ZIP requires at least one file');
  const seen = new Set();
  const entries = files.map((file) => {
    if (typeof file?.name !== 'string' || file.name.length === 0 || file.name.includes('/') ||
        file.name.includes('\\') || file.name.includes('..')) {
      throw new Error(`Invalid ZIP name: ${file?.name}`);
    }
    if (seen.has(file.name)) throw new Error(`Duplicate ZIP name: ${file.name}`);
    seen.add(file.name);
    const name = encoder.encode(file.name);
    const data = file.data instanceof Uint8Array ? file.data :
      typeof file.data === 'string' ? encoder.encode(file.data) : null;
    if (!data) throw new Error(`Invalid ZIP data for ${file.name}`);
    return { name, data, crc: crc32(data) };
  });

  const chunks = [];
  let offset = 0;
  for (const entry of entries) {
    const local = header(entry, offset, false);
    chunks.push(local, entry.data);
    offset += local.length + entry.data.length;
    entry.offset = offset - local.length - entry.data.length;
  }
  const centralStart = offset;
  for (const entry of entries) {
    const central = header(entry, entry.offset, true);
    chunks.push(central);
    offset += central.length;
  }
  const end = concat([
    u32(0x06054b50), u16(0), u16(0), u16(entries.length), u16(entries.length),
    u32(offset - centralStart), u32(centralStart), u16(0),
  ]);
  chunks.push(end);
  return concat(chunks);
}

function header(entry, offset, central) {
  const fixed = central ? concat([
    u32(0x02014b50), u16(20), u16(20), u16(0x800), u16(0), u16(0), u16(0x21),
    u32(entry.crc), u32(entry.data.length), u32(entry.data.length),
    u16(entry.name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset),
  ]) : concat([
    u32(0x04034b50), u16(20), u16(0x800), u16(0), u16(0), u16(0x21),
    u32(entry.crc), u32(entry.data.length), u32(entry.data.length),
    u16(entry.name.length), u16(0),
  ]);
  return concat([fixed, entry.name]);
}

function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(value) {
  const out = new Uint8Array(2);
  new DataView(out.buffer).setUint16(0, value >>> 0, true);
  return out;
}

function u32(value) {
  const out = new Uint8Array(4);
  new DataView(out.buffer).setUint32(0, value >>> 0, true);
  return out;
}

function concat(chunks) {
  const out = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
