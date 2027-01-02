// Einfaches ZIP ohne Extra-Bibliothek. Nur Speichern, ohne Kompression, damit der Export überall aufgeht.
const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };

export function zipStore(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data } of files) {
    const nameBuf = Buffer.from(name, 'utf8');
    const body = Buffer.isBuffer(data) ? data : Buffer.from(data);
    const crc = crc32(body);
    const local = Buffer.concat([
      Buffer.from('PK\x03\x04'), u16(20), u16(0), u16(0), u16(0), u16(0),
      u32(crc), u32(body.length), u32(body.length), u16(nameBuf.length), u16(0),
      nameBuf, body,
    ]);
    const central = Buffer.concat([
      Buffer.from('PK\x01\x02'), u16(20), u16(20), u16(0), u16(0), u16(0), u16(0),
      u32(crc), u32(body.length), u32(body.length), u16(nameBuf.length), u16(0), u16(0), u16(0), u16(0), u32(0),
      u32(offset), nameBuf,
    ]);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const centralDir = Buffer.concat(centrals);
  const end = Buffer.concat([
    Buffer.from('PK\x05\x06'), u16(0), u16(0), u16(files.length), u16(files.length),
    u32(centralDir.length), u32(offset), u16(0),
  ]);
  return Buffer.concat([...locals, centralDir, end]);
}

export function unzipStore(buf) {
  const files = [];
  let i = 0;
  while (i + 4 <= buf.length && buf.toString('latin1', i, i + 4) === 'PK\x03\x04') {
    const method = buf.readUInt16LE(i + 8);
    const comp = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extra = buf.readUInt16LE(i + 28);
    const name = buf.toString('utf8', i + 30, i + 30 + nameLen);
    const start = i + 30 + nameLen + extra;
    if (method !== 0) throw new Error('Dieses ZIP ist komprimiert. Bitte die Datei aus dem Portal verwenden.');
    const data = buf.subarray(start, start + comp);
    if (data.length !== comp || comp !== buf.readUInt32LE(i + 22) || crc32(data) !== buf.readUInt32LE(i + 14)) {
      throw new Error('Beschädigter ZIP-Eintrag.');
    }
    files.push({ name, data });
    i = start + comp;
  }
  const end = buf.length - 22;
  if (end < i || buf.readUInt32LE(end) !== 0x06054b50 || buf.readUInt16LE(end + 10) !== files.length || buf.readUInt32LE(end + 16) !== i || i + buf.readUInt32LE(end + 12) !== end) throw new Error('Unvollständige ZIP-Datei.');
  return files;
}
