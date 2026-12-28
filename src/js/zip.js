// ScribeMD 8 - ecriture d'archives ZIP simples (methode store, sans dependance).

const CRC_TABLE = (function () {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function dosDateTime(date) {
  const d = date instanceof Date ? date : new Date();
  const year = Math.max(1980, d.getFullYear());
  const time = ((d.getHours() & 0x1F) << 11) | ((d.getMinutes() & 0x3F) << 5) | ((Math.floor(d.getSeconds() / 2)) & 0x1F);
  const day = (((year - 1980) & 0x7F) << 9) | (((d.getMonth() + 1) & 0x0F) << 5) | (d.getDate() & 0x1F);
  return { time: time & 0xFFFF, date: day & 0xFFFF };
}

function utf8(value) {
  return new TextEncoder().encode(String(value == null ? '' : value));
}

function writeU16(view, offset, value) {
  view.setUint16(offset, value & 0xFFFF, true);
}

function writeU32(view, offset, value) {
  view.setUint32(offset, value >>> 0, true);
}

export function buildZip(entries) {
  const list = (entries || []).map(function (entry) {
    const name = String(entry && entry.name ? entry.name : 'fichier').replace(/\\/g, '/');
    const data = entry && entry.data instanceof Uint8Array ? entry.data : utf8(entry && entry.data != null ? entry.data : '');
    return { name: name, nameBytes: utf8(name), data: data, crc: crc32(data) };
  });
  const stamp = dosDateTime(new Date());
  const chunks = [];
  const central = [];
  let offset = 0;
  list.forEach(function (entry) {
    const header = new Uint8Array(30 + entry.nameBytes.length);
    const hv = new DataView(header.buffer);
    writeU32(hv, 0, 0x04034b50);
    writeU16(hv, 4, 20);
    writeU16(hv, 6, 0x0800);
    writeU16(hv, 8, 0);
    writeU16(hv, 10, stamp.time);
    writeU16(hv, 12, stamp.date);
    writeU32(hv, 14, entry.crc);
    writeU32(hv, 18, entry.data.length);
    writeU32(hv, 22, entry.data.length);
    writeU16(hv, 26, entry.nameBytes.length);
    writeU16(hv, 28, 0);
    header.set(entry.nameBytes, 30);
    chunks.push(header, entry.data);
    const cd = new Uint8Array(46 + entry.nameBytes.length);
    const cv = new DataView(cd.buffer);
    writeU32(cv, 0, 0x02014b50);
    writeU16(cv, 4, 20);
    writeU16(cv, 6, 20);
    writeU16(cv, 8, 0x0800);
    writeU16(cv, 10, 0);
    writeU16(cv, 12, stamp.time);
    writeU16(cv, 14, stamp.date);
    writeU32(cv, 16, entry.crc);
    writeU32(cv, 20, entry.data.length);
    writeU32(cv, 24, entry.data.length);
    writeU16(cv, 28, entry.nameBytes.length);
    writeU16(cv, 30, 0);
    writeU16(cv, 32, 0);
    writeU16(cv, 34, 0);
    writeU16(cv, 36, 0);
    writeU32(cv, 38, 0);
    writeU32(cv, 42, offset);
    cd.set(entry.nameBytes, 46);
    central.push(cd);
    offset += header.length + entry.data.length;
  });
  let centralSize = 0;
  central.forEach(function (cd) { centralSize += cd.length; });
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  writeU32(ev, 0, 0x06054b50);
  writeU16(ev, 4, 0);
  writeU16(ev, 6, 0);
  writeU16(ev, 8, list.length);
  writeU16(ev, 10, list.length);
  writeU32(ev, 12, centralSize);
  writeU32(ev, 16, offset);
  writeU16(ev, 20, 0);
  const total = offset + centralSize + end.length;
  const out = new Uint8Array(total);
  let pos = 0;
  chunks.forEach(function (chunk) { out.set(chunk, pos); pos += chunk.length; });
  central.forEach(function (cd) { out.set(cd, pos); pos += cd.length; });
  out.set(end, pos);
  return out;
}

export function dataUrlToBytes(dataUrl) {
  const text = String(dataUrl || '');
  const comma = text.indexOf(',');
  if (comma < 0) return new Uint8Array(0);
  const meta = text.slice(0, comma);
  const body = text.slice(comma + 1);
  if (/;base64/i.test(meta)) {
    const bin = atob(body);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  return new TextEncoder().encode(decodeURIComponent(body));
}
