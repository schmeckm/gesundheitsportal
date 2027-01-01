// Kleiner Zip-Schreiber ohne Komprimierung, Teil für Teil in einen Strom. Grenze: 65'535 Dateien und zusammen 4 GB.
import { crc32 } from 'node:zlib';
import { once } from 'node:events';

const MAX = 0xffffffff;
function dos(d) {
  return [(d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()];
}

export function zipWriter(out) {
  const list = [];
  let offset = 0;
  const [time, date] = dos(new Date());
  const put = async (buf) => {
    offset += buf.length;
    if (offset > MAX) throw new Error('Zip zu gross');
    if (!out.write(buf)) await Promise.race([once(out, 'drain'), once(out, 'close')]);
    if (out.destroyed) throw new Error('Verbindung beendet');
  };
  const fields = (e) => {
    const b = Buffer.alloc(26);
    [20, 0x0800, 0, time, date].forEach((v, i) => b.writeUInt16LE(v, i * 2)); // 0x0800: Namen in UTF-8
    b.writeUInt32LE(e.crc, 10);
    b.writeUInt32LE(e.size, 14);
    b.writeUInt32LE(e.size, 18);
    b.writeUInt16LE(e.name.length, 22);
    return b;
  };
  return {
    async add(name, data) {
      const e = { name: Buffer.from(name), size: data.length, crc: crc32(data), at: offset };
      list.push(e);
      await put(Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), fields(e), e.name]));
      await put(data);
    },
    async end() {
      const start = offset;
      for (const e of list) {
        const tail = Buffer.alloc(14);
        tail.writeUInt32LE(e.at, 10);
        await put(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), fields(e), tail.subarray(0, 14), e.name]));
      }
      const size = offset - start;
      const b = Buffer.alloc(22);
      b.write('PK\x05\x06', 'latin1');
      b.writeUInt16LE(list.length, 8);
      b.writeUInt16LE(list.length, 10);
      b.writeUInt32LE(size, 12);
      b.writeUInt32LE(start, 16);
      await put(b);
      out.end();
    },
  };
}
