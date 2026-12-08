import type { ManagedImage, ScrubOptions, ImageAnalysisResult } from '../types/metadata';
import exifr from 'exifr';
import { ascii, check, frames, join, privacyCopy, assertSamePixels } from './containers.ts';
import {
  analyzeImageBytes,
  computeSha256,
  detectImageFormat,
  inspectAndScrubXmp,
  scrubAiMetadata,
  DEFAULT_SCRUB_OPTIONS,
} from './aiMetadataScrubber.ts';
export const current = (i: ManagedImage) => i.scrubbed?.verification ?? i.analysis;
export const selected = (a: ImageAnalysisResult, o: ScrubOptions) =>
  a.aiFindings.some((f) => o[f.optionKey]);
export const eligible = (i: ManagedImage, o: ScrubOptions) =>
  i.coverage === 'supported' && selected(current(i), o);
export function summary(i: ManagedImage) {
  if (i.coverage !== 'supported')
    return i.coverage === 'partial' ? 'Partial inspection · read only' : 'Unsupported · not inspected';
  const a = current(i),
    n = a.aiFindings.filter((f) => f.optionKey !== 'stripC2pa').length;
  return (
    (n ? n + ' possible AI references' : 'No recognized AI references') +
    (a.aiFindings.some((f) => f.optionKey === 'stripC2pa') ? ' · possible credentials' : '')
  );
}
export function outputName(name: string, format: string) {
  return (
    name.replace(/\.[^.]*$/, '') +
    '-export.' +
    ({ JPEG: 'jpg', PNG: 'png', WEBP: 'webp' }[format] ?? 'bin')
  );
}
function extended(b: Uint8Array, parts: ReturnType<typeof frames>['parts']) {
  const groups = new Map<string, { offset: number; total: number; data: Uint8Array }[]>();
  for (const p of parts.filter((p) => p.name === 'e1')) {
    const d = b.subarray(p.start + 4, p.end);
    if (ascii(d.subarray(0, 35)) !== 'http://ns.adobe.com/xmp/extension/\0') continue;
    const id = ascii(d.subarray(35, 67)),
      v = new DataView(d.buffer, d.byteOffset, d.length);
    const group = groups.get(id) ?? [];
    group.push({ offset: v.getUint32(71), total: v.getUint32(67), data: d.subarray(75) });
    groups.set(id, group);
  }
  return Array.from(groups.values(), (group) => {
    let size = 0;
    for (const f of group.sort((a, b) => a.offset - b.offset)) {
      check(f.offset === size && f.total === group[0].total, 'Incomplete extended XMP');
      size += f.data.length;
    }
    check(size === group[0].total, 'Missing extended XMP fragments');
    return new TextDecoder().decode(join(group.map((f) => f.data)));
  });
}
export type Job = {
  bytes: Uint8Array;
  mode: 'inspect' | 'strip' | 'privacy' | 'edit';
  options: ScrubOptions;
};
export async function run({ bytes, mode, options }: Job) {
  const format = detectImageFormat(bytes);
  check(format !== 'UNKNOWN', 'Unrecognized image format');
  const supported = ['JPEG', 'PNG', 'WEBP'].includes(format);
  const frame = supported ? frames(bytes, format) : null;
  const packets = frame && format === 'JPEG' ? extended(bytes, frame.parts) : [];
  const animated = !!frame?.parts.some((p) => ['acTL', 'ANIM', 'ANMF'].includes(p.name));
  let output = bytes;
  if (mode !== 'inspect') {
    check(supported && !packets.length, 'Read-only format');
    if (mode === 'privacy') output = privacyCopy(bytes, format);
    if (mode === 'strip') {
      const result = scrubAiMetadata(bytes, options);
      output = result;
    }
    if (mode !== 'edit')
      check(output.length !== bytes.length || output.some((v, i) => bytes[i] !== v), 'No bytes changed');
  }
  if (mode === 'strip' || mode === 'privacy') assertSamePixels(bytes, output, format);
  const shape = supported ? frames(output, format) : null;
  const analysis = analyzeImageBytes(output, shape?.w ?? 0, shape?.h ?? 0, options);
  for (const packet of packets)
    analysis.aiFindings.push(
      ...inspectAndScrubXmp(packet, 'Extended XMP', DEFAULT_SCRUB_OPTIONS, false).aiFindings,
    );
  let extra = '',
    independent = true,
    location = false,
    secondaryMatch = false;
  try {
    const tags = await exifr.parse(output, { xmp: true, iptc: true, gps: true, mergeOutput: false });
    const inventory = JSON.stringify(tags ?? {}, (_, v) => (ArrayBuffer.isView(v) ? '[binary]' : v), 2);
    location = /GPS|latitude|longitude|location/i.test(inventory);
    secondaryMatch =
      (options.stripIptcXmpAi &&
        /trainedAlgorithmic|generative.fill|magic.editor|made.with.google.ai/i.test(inventory)) ||
      (options.stripAiSoftwareAndPrompts &&
        /midjourney|stable.diffusion|comfyui|dall-?e/i.test(inventory)) ||
      (options.stripC2pa && /c2pa|content.credentials/i.test(inventory));
    extra = inventory.slice(0, 64000) + (inventory.length > 64000 ? '\n[Display truncated]' : '');
  } catch {
    independent = false;
  }

  analysis.hasGps ||= location;
  if (mode === 'privacy') check(!location, 'Independent reader still sees location fields');
  const coverage: ManagedImage['coverage'] = !supported
    ? extra && extra !== '{}'
      ? 'partial'
      : 'unsupported'
    : packets.length
      ? 'partial'
      : 'supported';
  const warning = [
    !supported ? 'Limited EXIF/XMP inspection where available. Editing and removal disabled.' : '',
    packets.length ? 'Extended XMP assembled for inspection only.' : '',
    animated ? 'Animated image. Still editing would discard frames and is disabled.' : '',
    !independent ? 'Secondary metadata reader could not inspect this file.' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const remaining = selected(analysis, options);
  const verification =
    mode === 'inspect'
      ? ''
      : mode === 'strip' && (remaining || secondaryMatch)
        ? 'Review required. A reader still sees possible selected references.'
        : !independent
          ? 'Partial check. Secondary reader unavailable.'
          : mode === 'privacy'
            ? 'Encoded image data unchanged. Known location carriers removed. No location fields reported by the secondary reader.'
            : mode === 'edit'
              ? 'Re-encoded image inspected. Review remaining fields.'
              : 'No selected references on rescan or secondary keyword check. Encoded image data unchanged.';
  return {
    bytes: output,
    analysis,
    extra,
    coverage,
    warning,
    animated,
    verification,
    hash: await computeSha256(output),
  };
}
