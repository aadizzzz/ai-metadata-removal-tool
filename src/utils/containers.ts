// Independent framing checks. Never pass truncated chunks to the editing engine.
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export const ascii = (b: Uint8Array) => new TextDecoder('latin1').decode(b);
export function join(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let i = 0;
  for (const p of parts) {
    out.set(p, i);
    i += p.length;
  }
  return out;
}
export function check(ok: unknown, msg = 'Invalid or incomplete image structure'): asserts ok {
  if (!ok) throw Error(msg);
}
export function frames(b: Uint8Array, fmt: string) {
  const view = new DataView(b.buffer, b.byteOffset, b.length),
    u = (i: number) => view.getUint32(i),
    le = (i: number) => view.getUint32(i, true);
  const parts: { name: string; start: number; end: number; privateData: boolean }[] = [];
  function add(name: string, start: number, end: number, privateData = false) {
    check(end <= b.length && end > start && parts.length < 20000);
    parts.push({ name, start, end, privateData });
  }
  let w = 0,
    h = 0;
  if (fmt === 'PNG') {
    add('signature', 0, 8);
    for (let i = 8; i < b.length;) {
      const end = i + 12 + u(i),
        name = ascii(b.subarray(i + 4, i + 8));
      add(name, i, end, /^(eXIf|iTXt|tEXt|zTXt|caBX|c2pa|jumb|tIME|dSIG|iPTC)$/.test(name));
      check(crc32(b.subarray(i + 4, end - 4)) >>> 0 === u(end - 4), 'PNG checksum mismatch');
      if (i === 8) {
        check(name === 'IHDR' && u(i) === 13);
        w = u(16);
        h = u(20);
      }
      if (name === 'IEND') check(end === b.length && u(i) === 0);
      i = end;
    }
    check(parts.at(-1)?.name === 'IEND' && parts.some((p) => p.name === 'IDAT'));
  } else if (fmt === 'WEBP') {
    check(le(4) + 8 === b.length);
    add('RIFF', 0, 12);
    for (let i = 12; i < b.length;) {
      const n = le(i + 4),
        name = ascii(b.subarray(i, i + 4)),
        end = i + 8 + n + (n % 2);
      add(name, i, end, ['EXIF', 'XMP ', 'C2PA', 'JUMB'].includes(name));
      if (name === 'VP8X') {
        check(n >= 10);
        w = 1 + (le(i + 12) & 0xffffff);
        h = 1 + (le(i + 14) >>> 8);
      }
      if (!w && name === 'VP8 ') {
        check(n >= 10);
        w = view.getUint16(i + 14, true) & 16383;
        h = view.getUint16(i + 16, true) & 16383;
      }
      if (!w && name === 'VP8L') {
        check(n >= 5);
        const bits = le(i + 9);
        w = 1 + (bits & 16383);
        h = 1 + ((bits >>> 14) & 16383);
      }
      i = end;
    }
    check(parts.some((p) => ['VP8 ', 'VP8L', 'ANMF'].includes(p.name)));
  } else if (fmt === 'JPEG') {
    add('SOI', 0, 2);
    let scan = false;
    for (let i = 2; i < b.length;) {
      check(b[i] === 255);
      const start = i;
      while (b[i] === 255) i++;
      const m = b[i++];
      if (m === 217) {
        add('EOI', start, i);
        check(i === b.length, 'Trailing JPEG data cannot be safely processed');
        break;
      }
      check(m > 0 && m !== 216);
      const len = view.getUint16(i);
      check(len >= 2);
      const end = i + len;
      if (scan && m >= 224) throw Error('Metadata between JPEG scans is unsupported');
      add(
        m.toString(16),
        start,
        end,
        (m >= 224 &&
          m <= 239 &&
          m !== 238 &&
          !(m === 226 && ascii(b.subarray(i + 2, i + 14)) === 'ICC_PROFILE\0')) ||
          m === 254,
      );
      if ([192, 193, 194].includes(m)) {
        check(len >= 8);
        h = view.getUint16(i + 3);
        w = view.getUint16(i + 5);
      }
      i = end;
      if (m === 218) {
        scan = true;
        while (i < b.length) {
          if (b[i] === 255 && b[i + 1] !== 0 && !(b[i + 1] >= 208 && b[i + 1] <= 215)) break;
          i++;
        }
        add('pixels', end, i);
      }
    }
    check(scan && parts.at(-1)?.name === 'EOI');
  } else throw Error('Inspection only');
  check(
    w && h && w * h <= 50000000 && Math.max(w, h) <= 20000,
    'Invalid dimensions or image exceeds the 50 MP limit',
  );
  check(
    parts.reduce((n, p) => n + (p.privateData ? p.end - p.start : 0), 0) <= 16 * 1024 * 1024,
    'Metadata exceeds 16 MiB',
  );
  return { parts, w, h };
}
// Broad privacy export physically omits whole carriers including orphan TIFF values.
export function privacyCopy(b: Uint8Array, fmt: string) {
  const { parts } = frames(b, fmt);
  const out = join(parts.filter((p) => !p.privateData).map((p) => b.subarray(p.start, p.end)));
  if (fmt === 'WEBP') {
    new DataView(out.buffer).setUint32(4, out.length - 8, true);
    if (ascii(out.subarray(12, 16)) === 'VP8X') out[20] &= ~12;
  }
  check(!frames(out, fmt).parts.some((p) => p.privateData), 'Metadata carrier remains');
  return out;
}

// Compare encoded image payloads independently of the metadata parser.
// A metadata-only operation must preserve every scan, frame and compressed pixel block.
export function assertSamePixels(before: Uint8Array, after: Uint8Array, fmt: string) {
  const blocks = (b: Uint8Array) =>
    frames(b, fmt)
      .parts.filter((p) => ['pixels', 'IDAT', 'fdAT', 'VP8 ', 'VP8L', 'ALPH', 'ANMF'].includes(p.name))
      .map((p) => b.subarray(p.start, p.end));
  const a = blocks(before),
    b = blocks(after);
  check(
    a.length > 0 &&
      a.length === b.length &&
      a.every((part, i) => part.length === b[i].length && part.every((v, j) => v === b[i][j])),
    'Encoded image payload changed',
  );
}
