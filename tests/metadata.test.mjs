import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateSync } from 'node:zlib';
import { run, eligible, summary, outputName } from '../src/utils/pipeline.ts';
import { crc32, frames, privacyCopy } from '../src/utils/containers.ts';
import {
  DEFAULT_SCRUB_OPTIONS as options,
  editIptc,
  expandText,
} from '../src/utils/aiMetadataScrubber.ts';
const B = (s) => Buffer.from(s),
  cat = Buffer.concat;
function u(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(name, data) {
  const d = cat([B(name), data]);
  return cat([u(data.length), d, u(crc32(d))]);
}
function png(...chunks) {
  return cat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', cat([u(1), u(1), Buffer.from([8, 2, 0, 0, 0])])),
    ...chunks,
    chunk('IDAT', deflateSync(Buffer.alloc(4))),
    chunk('IEND', B('')),
  ]);
}
const job = (bytes, mode = 'inspect', opts = options) =>
  run({ bytes: new Uint8Array(bytes), mode, options: opts });
const xml =
  '<r xmlns:alt="http://iptc.org/std/Iptc4xmpExt/2008-02-29/" alt:DigitalSourceType="trainedAlgorithmicMedia" rights="Alice"/>';
const prompt = chunk('zTXt', cat([B('Comment\0\0'), deflateSync(B('Made with Midjourney'))]));
test('compressed text is read and selectively removed', async () => {
  const b = png(prompt);
  assert.ok((await job(b)).analysis.aiFindings.length);
  assert.deepEqual(Buffer.from((await job(b, 'strip')).bytes), png());
});
test('compressed iTXt recognizes alternate namespace prefixes and preserves unrelated rights', async () => {
  const b = png(chunk('iTXt', cat([B('XML:com.adobe.xmp\0\x01\0en\0title\0'), deflateSync(B(xml))])));
  assert.equal((await job(b)).analysis.aiFindings.length, 1);
  const out = await job(b, 'strip');
  assert.equal(out.analysis.aiFindings.length, 0);
  assert.equal(out.analysis.preservedFields[0].value, 'Alice');
});
test('credentials alone are separate and opt-in', async () => {
  const r = await job(png(chunk('caBX', B('credential'))));
  assert.match(summary(r), /No recognized AI references/);
  assert.equal(eligible(r, options), false);
  assert.equal(eligible(r, { ...options, stripC2pa: true }), true);
});
test('disabled targets do not trigger automatic processing or success', async () => {
  const b = png(prompt),
    off = { ...options, stripAiSoftwareAndPrompts: false };
  assert.equal(eligible(await job(b), off), false);
  await assert.rejects(job(b, 'strip', off), /No bytes changed/);
});
test('HEIC never enters processing', async () => {
  const b = B('\0\0\0\x18ftypheic\0\0\0\0heicmif1');
  const r = await job(b);
  assert.notEqual(r.coverage, 'supported');
  assert.equal(eligible(r, options), false);
  await assert.rejects(job(b, 'strip'));
});
test('reject checksum corruption, truncation and excessive dimensions', () => {
  const bad = png();
  bad[20] ^= 1;
  assert.throws(() => frames(bad, 'PNG'));
  assert.throws(() => frames(png().subarray(0, -1), 'PNG'));
  const huge = png();
  huge.writeUInt32BE(60000, 16);
  huge.writeUInt32BE(crc32(huge.subarray(12, 29)), 29);
  assert.throws(() => frames(huge, 'PNG'), /dimensions/);
});
test('reject oversized compressed metadata and broken streams', () => {
  assert.throws(() => expandText(deflateSync(Buffer.alloc(4194305))));
  assert.throws(() => expandText(B('invalid')));
});
test('privacy export physically omits orphan TIFF data and XMP location text', () => {
  const b = png(
    chunk('eXIf', B('II*\0orphan-coordinate-123')),
    chunk('iTXt', B('GPSLatitude\0\0\0\0\0private-place')),
  );
  assert.deepEqual(Buffer.from(privacyCopy(b, 'PNG')), png());
});
test('selective Photoshop editing preserves copyright and other resources', () => {
  const field = (id, s) => cat([Buffer.from([28, 2, id, 0, s.length]), B(s)]);
  const resource = (id, b) =>
    cat([B('8BIM'), Buffer.from([4, id, 0, 0]), u(b.length), b, Buffer.alloc(b.length % 2)]);
  const head = B('Photoshop 3.0\0'),
    rights = field(116, 'Alice'),
    other = resource(5, B('untouched'));
  assert.deepEqual(
    Buffer.from(editIptc(cat([head, resource(4, cat([field(110, 'Midjourney'), rights])), other]))),
    cat([head, resource(4, rights), other]),
  );
});
test('output extension follows bytes', () =>
  assert.equal(outputName('image.jpeg', 'WEBP'), 'image-export.webp'));
test('malformed XML cannot produce a successful result', async () =>
  await assert.rejects(job(png(chunk('iTXt', B('XML:com.adobe.xmp\0\0\0\0\0<broken>'))))));
test('privacy export repairs WebP flags, padding and RIFF length', () => {
  const le = (n) => Buffer.from(u(n)).reverse(),
    part = (k, b) => cat([B(k), le(b.length), b, Buffer.alloc(b.length % 2)]),
    body = cat([
      B('WEBP'),
      part('VP8X', Buffer.from([12, 0, 0, 0, 0, 0, 0, 0, 0, 0])),
      part('VP8 ', Buffer.alloc(10)),
      part('EXIF', B('odd')),
      part('XMP ', B('GPS')),
    ]),
    out = Buffer.from(privacyCopy(cat([B('RIFF'), le(body.length), body]), 'WEBP'));
  assert.equal(out[20], 0);
  assert.equal(out.readUInt32LE(4), out.length - 8);
  assert.equal(out.includes('GPS'), false);
});

import { unique, unpack } from '../src/utils/client.ts';
import { assertSamePixels } from '../src/utils/containers.ts';
import JSZip from 'jszip';
test('case-insensitive archive names preserve compound extensions', () => {
  const used = new Set();
  assert.equal(unique('a.b.jpg', used), 'a.b.jpg');
  assert.equal(unique('A.B.JPG', used), 'A.B-2.JPG');
});
test('ZIP entry limit stops extraction', async () => {
  const z = new JSZip();
  for (let i = 0; i < 101; i++) z.file(i + '.png', png());
  const f = new File([await z.generateAsync({ type: 'uint8array' })], 'x.zip');
  await assert.rejects(async () => {
    for await (const entry of unpack(f, new AbortController().signal)) assert.ok(entry.size);
  }, /100 entries/);
});
test('encoded data comparison rejects changed pixels even with a valid checksum', () => {
  const a = png(),
    b = Buffer.from(a);
  b[42] ^= 1;
  const end = 41 + b.readUInt32BE(33);
  b.writeUInt32BE(crc32(b.subarray(37, end)), end);
  assert.throws(() => assertSamePixels(a, b, 'PNG'), /payload changed/);
});
test('malformed EXIF is rejected', async () =>
  await assert.rejects(job(png(chunk('eXIf', B('bad')))), /TIFF/));
function segment(marker, p) {
  return cat([Buffer.from([255, marker]), u(p.length + 2).subarray(2), p]);
}
function ext(offset, data) {
  return segment(
    225,
    cat([B('http://ns.adobe.com/xmp/extension/\0' + 'A'.repeat(32)), u(xml.length), u(offset), B(data)]),
  );
}
function jpeg(...parts) {
  return cat([
    Buffer.from([255, 216]),
    ...parts,
    segment(192, Buffer.from([8, 0, 1, 0, 1, 1, 1, 17, 0])),
    segment(218, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([1, 255, 217]),
  ]);
}
test('extended XMP assembled out of order stays read only', async () => {
  const b = jpeg(ext(40, xml.slice(40)), ext(0, xml.slice(0, 40)));
  const r = await job(b);
  assert.equal(r.coverage, 'partial');
  assert.equal(r.analysis.aiFindings.length, 1);
  await assert.rejects(job(b, 'strip'));
});
test('missing extended XMP fragments fail explicitly', async () =>
  await assert.rejects(job(jpeg(ext(0, xml.slice(0, 40)))), /Missing extended/));
test('generic JPEG JUMBF is not treated as AI or removed', async () =>
  assert.equal((await job(jpeg(segment(235, B('jumb generic data'))))).analysis.aiFindings.length, 0));
