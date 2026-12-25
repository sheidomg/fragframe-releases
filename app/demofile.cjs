// Чтение .dem (PBDEMS2) на уровне команд и сетевых сообщений: голоса игроков и карта демки.
// Парсер в vendor/parser этого не отдаёт.
const fs = require('fs');
const MAGIC = 'PBDEMS2\0';
const CMD = { stop: 0, fileHeader: 1, signon: 8, packet: 7, fullPacket: 13 };
const COMPRESSED = 64;

function varint(b, p) {
  let v = 0,
    m = 1;
  for (let k = 0; k < 10; k++) {
    if (p >= b.length) throw Error('Демка обрывается');
    const x = b[p++];
    v += (x & 127) * m;
    if (x < 128) return [v, p];
    m *= 128;
  }
  throw Error('Демка повреждена: число');
}
function writeVarint(v) {
  const o = [];
  v = v >>> 0;
  while (v > 127) {
    o.push((v & 127) | 128);
    v >>>= 7;
  }
  o.push(v);
  return Buffer.from(o);
}
// Snappy без заголовка кадра
function unsnappy(b) {
  let [n, p] = varint(b, 0);
  if (n > 256e6) throw Error('Демка повреждена: размер блока');
  const o = Buffer.allocUnsafe(n);
  let q = 0;
  while (p < b.length) {
    const t = b[p++],
      kind = t & 3;
    let len, off;
    if (!kind) {
      len = t >> 2;
      if (len > 59) {
        const c = len - 59;
        len = b.readUIntLE(p, c);
        p += c;
      }
      len++;
      if (q + len > n || p + len > b.length) throw Error('Демка повреждена: сжатие');
      b.copy(o, q, p, p + len);
      p += len;
      q += len;
      continue;
    }
    if (kind === 1) {
      len = ((t >> 2) & 7) + 4;
      off = ((t >> 5) << 8) | b[p++];
    } else {
      len = (t >> 2) + 1;
      const c = kind === 2 ? 2 : 4;
      off = b.readUIntLE(p, c);
      p += c;
    }
    if (!off || off > q || q + len > n) throw Error('Демка повреждена: сжатие');
    if (off >= len) o.copy(o, q, q - off, q - off + len);
    else for (let k = 0; k < len; k++) o[q + k] = o[q + k - off];
    q += len;
  }
  if (q !== n) throw Error('Демка повреждена: сжатие');
  return o;
}
// Поля protobuf одного уровня: [номер, тип, значение (число или Buffer), начало, конец]
function fields(b) {
  const out = [];
  let p = 0;
  while (p < b.length) {
    const from = p;
    let tag, v;
    [tag, p] = varint(b, p);
    const wire = tag & 7;
    if (wire === 0) {
      const at = p;
      [v, p] = varint(b, p);
      if (v > Number.MAX_SAFE_INTEGER) v = b.subarray(at, p);
    } else if (wire === 2) {
      let n;
      [n, p] = varint(b, p);
      v = b.subarray(p, p + n);
      p += n;
    } else if (wire === 1) {
      v = b.subarray(p, p + 8);
      p += 8;
    } else if (wire === 5) {
      v = b.subarray(p, p + 4);
      p += 4;
    } else throw Error('Демка повреждена: поле');
    if (p > b.length) throw Error('Демка повреждена: поле');
    out.push([tag >>> 3, wire, v, from, p]);
  }
  return out;
}
const field = (list, n) => list.find((f) => f[0] === n)?.[2];
const bytesField = (n, data) => Buffer.concat([writeVarint((n << 3) | 2), writeVarint(data.length), data]);

// Сообщения внутри пакета: тип (ubitvar), размер (varint), данные — без выравнивания по байтам
function* messages(d) {
  let bit = 0;
  const total = d.length * 8;
  const bits = (n) => {
    let v = 0;
    for (let k = 0; k < n; ) {
      const at = bit & 7,
        take = Math.min(8 - at, n - k);
      v |= ((d[bit >> 3] >> at) & ((1 << take) - 1)) << k;
      k += take;
      bit += take;
    }
    return v >>> 0;
  };
  while (total - bit >= 8) {
    let type = bits(6);
    const kind = type & 48;
    if (kind) type = (type & 15) | (bits(kind === 16 ? 4 : kind === 32 ? 8 : 28) << 4);
    let size = 0,
      shift = 0,
      x;
    do {
      x = bits(8);
      size |= (x & 127) << shift;
      shift += 7;
    } while (x & 128 && shift < 35);
    const start = bit;
    bit += size * 8;
    if (bit > total) return;
    yield {
      type,
      size,
      get data() {
        const at = start & 7,
          from = start >> 3;
        if (!at) return d.subarray(from, from + size);
        const o = Buffer.allocUnsafe(size);
        for (let k = 0; k < size; k++) o[k] = (d[from + k] >> at) | (d[from + k + 1] << (8 - at));
        return o;
      },
    };
  }
}
class BitWriter {
  constructor() {
    this.b = [];
    this.bit = 0;
  }
  bits(v, n) {
    for (let k = 0; k < n; k++, this.bit++) {
      if (!(this.bit & 7)) this.b.push(0);
      if ((v >>> k) & 1) this.b[this.bit >> 3] |= 1 << (this.bit & 7);
    }
  }
  message(type, data) {
    if (type < 16) this.bits(type, 6);
    else {
      const [flag, n] = type < 256 ? [16, 4] : type < 4096 ? [32, 8] : [48, 28];
      this.bits((type & 15) | flag, 6);
      this.bits(type >>> 4, n);
    }
    for (const x of writeVarint(data.length)) this.bits(x, 8);
    for (const x of data) this.bits(x, 8);
  }
  end() {
    return Buffer.from(this.b);
  }
}
// Команды файла по порядку. Читает кусками, большие демки целиком в память не берёт
function* commands(file, { from = 16 } = {}) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const head = Buffer.alloc(16);
    fs.readSync(fd, head, 0, 16, 0);
    if (head.toString('latin1', 0, 8) !== MAGIC) throw Error('Это не демка CS2');
    let base = from,
      buf = Buffer.alloc(0),
      p = 0;
    const need = (n) => {
      if (buf.length - p >= n) return;
      base += p;
      const want = Math.min(Math.max(n, 8 << 20), size - base);
      const next = Buffer.allocUnsafe(Math.max(0, want));
      const got = want > 0 ? fs.readSync(fd, next, 0, want, base) : 0;
      buf = next.subarray(0, got);
      p = 0;
    };
    while (base + p < size) {
      need(24);
      const start = base + p;
      let cmd, tick, len;
      [cmd, p] = varint(buf, p);
      [tick, p] = varint(buf, p);
      [len, p] = varint(buf, p);
      const headLen = base + p - start;
      if (start + headLen + len > size) return;
      need(len);
      const raw = buf.subarray(p, p + len);
      p += len;
      yield {
        cmd: cmd & ~COMPRESSED,
        tick: tick | 0,
        start,
        end: start + headLen + len,
        get body() {
          return cmd & COMPRESSED ? unsnappy(raw) : raw;
        },
      };
      if ((cmd & ~COMPRESSED) === CMD.stop) return;
    }
  } finally {
    fs.closeSync(fd);
  }
}
// Замена одной команды: новое содержимое пишется без сжатия
const patch = (c, body) => ({
  start: c.start,
  end: c.end,
  data: Buffer.concat([writeVarint(c.cmd), writeVarint(c.tick), writeVarint(body.length), body]),
});
// Копия демки с заменёнными командами, остальное копируется как есть
async function writePatched(src, dst, patches, signal) {
  const input = await fs.promises.open(src, 'r'),
    output = await fs.promises.open(dst, 'w');
  try {
    const size = (await input.stat()).size,
      buf = Buffer.allocUnsafe(8 << 20);
    const copy = async (at, end) => {
      while (at < end) {
        signal?.throwIfAborted();
        const { bytesRead } = await input.read(buf, 0, Math.min(buf.length, end - at), at);
        if (!bytesRead) throw Error('Демка обрывается');
        await output.write(buf, 0, bytesRead);
        at += bytesRead;
      }
    };
    let at = 16,
      shift = 0;
    const head = Buffer.alloc(16);
    await input.read(head, 0, 16, 0);
    for (const p of patches) shift += p.data.length - (p.end - p.start);
    // смещения сводки и групп частиц в конце файла
    for (const o of [8, 12]) {
      const v = head.readUInt32LE(o);
      if (v) head.writeUInt32LE((v + shift) >>> 0, o);
    }
    await output.write(head);
    for (const p of patches) {
      await copy(at, p.start);
      await output.write(p.data);
      at = p.end;
    }
    await copy(at, size);
  } finally {
    await input.close();
    await output.close();
  }
}
module.exports = { patch, writePatched, CMD, varint, writeVarint, unsnappy, fields, field, bytesField, messages, BitWriter, commands };
