// Reads TrueType/OpenType font files (including .ttc collections) for the PDF tools: face names, the metrics used
// for placing text, the embedding permission, and extraction of one face from a collection.
const tagAt = (view, at) => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));

function tablesAt(view, offset) {
  const tables = new Map();
  for (let i = 0, count = view.getUint16(offset + 4); i < count; i++) {
    const at = offset + 12 + i * 16;
    tables.set(tagAt(view, at), {checksum:view.getUint32(at + 4), offset:view.getUint32(at + 8), length:view.getUint32(at + 12)});
  }
  return tables;
}

// {postscript, full, family, style}; Korean names win over English ones when a font carries both.
function namesOf(view, tables) {
  const table = tables.get('name'), found = {};
  if (!table) return found;
  const count = view.getUint16(table.offset + 2), storage = table.offset + view.getUint16(table.offset + 4);
  for (let i = 0; i < count; i++) {
    const at = table.offset + 6 + i * 12;
    const platform = view.getUint16(at), language = view.getUint16(at + 4), id = view.getUint16(at + 6);
    const key = {1:'family', 2:'style', 4:'full', 6:'postscript'}[id];
    if (!key || (platform !== 3 && platform !== 0 && platform !== 1)) continue;
    const length = view.getUint16(at + 8), start = storage + view.getUint16(at + 10);
    if (start + length > view.byteLength) continue;
    let text = '';
    if (platform === 1) { if (view.getUint16(at + 2) !== 0) continue; for (let n = 0; n < length; n++) text += String.fromCharCode(view.getUint8(start + n)); }
    else for (let n = 0; n + 1 < length; n += 2) text += String.fromCharCode(view.getUint16(start + n));
    const rank = platform === 1 ? 1 : language === 0x412 && key !== 'postscript' ? 4 : language === 0x409 ? 3 : 2;
    if (text && rank > (found[key]?.rank || 0)) found[key] = {rank, text};
  }
  return Object.fromEntries(Object.entries(found).map(([key, value]) => [key, value.text]));
}

function viewOf(bytes) { return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength); }

export function listFaces(bytes) {
  const view = viewOf(bytes);
  if (bytes.length < 12) throw Error('글꼴 파일을 읽지 못했습니다.');
  const kind = tagAt(view, 0);
  let offsets = [0];
  if (kind === 'ttcf') offsets = Array.from({length:view.getUint32(8)}, (_, i) => view.getUint32(12 + i * 4));
  else if (kind !== 'OTTO' && kind !== 'true' && view.getUint32(0) !== 0x00010000) throw Error('TTF · OTF · TTC 글꼴 파일만 사용할 수 있습니다.');
  return offsets.map((offset, index) => {
    const tables = tablesAt(view, offset), names = namesOf(view, tables);
    return {index, offset, tables, collection:kind === 'ttcf', postscript:names.postscript || '', family:names.family || '', style:names.style || '', full:names.full || names.family || names.postscript || '글꼴'};
  });
}

// Returns a standalone font file for the wanted face with its placement metrics (in 1/1000 em).
export function extractFace(bytes, postscript = '') {
  const faces = listFaces(bytes), view = viewOf(bytes);
  const face = faces.find(item => item.postscript === postscript) || faces[0];
  const {tables} = face;
  const at = (tag, offset, read) => { const table = tables.get(tag); return table && table.length >= offset + 2 ? view[read](table.offset + offset) : 0; };
  const em = at('head', 18, 'getUint16') || 1000, mille = value => Math.trunc(value * 1000 / em);
  let ascender = at('hhea', 4, 'getInt16'), descender = at('hhea', 6, 'getInt16');
  if (!ascender && !descender) { ascender = at('OS/2', 68, 'getInt16'); descender = at('OS/2', 70, 'getInt16'); }
  if (!ascender && !descender) { ascender = at('OS/2', 74, 'getUint16'); descender = -at('OS/2', 76, 'getUint16'); }
  const metrics = {top:mille(at('head', 42, 'getInt16')) || mille(ascender) || 900, descent:Math.abs(mille(descender)) || 200};
  // OS/2 fsType bit 1 alone means the maker does not allow the font to be placed in documents.
  const restricted = (at('OS/2', 8, 'getUint16') & 0x000e) === 0x0002;
  let data = bytes;
  if (face.collection) {
    const entries = [...tables].sort(([a], [b]) => a < b ? -1 : 1), header = 12 + entries.length * 16;
    data = new Uint8Array(entries.reduce((size, [, table]) => size + (table.length + 3 & ~3), header));
    const out = viewOf(data), power = 2 ** Math.floor(Math.log2(entries.length));
    out.setUint32(0, view.getUint32(face.offset)); out.setUint16(4, entries.length);
    out.setUint16(6, power * 16); out.setUint16(8, Math.log2(power)); out.setUint16(10, entries.length * 16 - power * 16);
    let position = header;
    entries.forEach(([tag, table], i) => {
      const slot = 12 + i * 16;
      for (let n = 0; n < 4; n++) out.setUint8(slot + n, tag.charCodeAt(n));
      out.setUint32(slot + 4, table.checksum); out.setUint32(slot + 8, position); out.setUint32(slot + 12, table.length);
      data.set(bytes.subarray(table.offset, table.offset + table.length), position);
      position += table.length + 3 & ~3;
    });
  }
  return {bytes:data, metrics, restricted, postscript:face.postscript, full:face.full};
}
