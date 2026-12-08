import type { ManagedImage, ScrubOptions } from '../types/metadata';
import { type Job, run, current, outputName } from './pipeline.ts';
import { check } from './containers.ts';
export const limit = 96 * 1024 * 1024;
export async function* unpack(file: File, signal: AbortSignal) {
  check(file.size <= limit, 'File exceeds 96 MiB');
  if (!/\.zip$/i.test(file.name)) {
    yield file;
    return;
  }
  const { BlobReader, ZipReader } = await import('@zip.js/zip.js');
  const zip = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  let count = 0,
    total = 0;
  try {
    for await (const entry of zip.getEntriesGenerator()) {
      check(++count <= 100, 'Archive exceeds 100 entries');
      if (entry.directory || entry.filename.startsWith('__MACOSX/')) continue;
      check(
        !entry.encrypted && entry.uncompressedSize <= limit - total,
        'Encrypted or oversized archive',
      );
      const chunks: BlobPart[] = [];
      await entry.getData(
        new WritableStream<Uint8Array>({
          write(chunk) {
            total += chunk.length;
            check(total <= limit, 'Expanded archive exceeds 96 MiB');
            chunks.push(new Uint8Array(chunk));
          },
        }),
        { signal, checkSignature: true, useWebWorkers: false },
      );
      yield new File(chunks, entry.filename.split(/[\\/]/).pop() || 'image');
    }
  } finally {
    await zip.close();
  }
}
function process(job: Job, signal: AbortSignal): Promise<Awaited<ReturnType<typeof run>>> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./process.worker.ts', import.meta.url), { type: 'module' });
    const stop = () => {
      clearTimeout(timer);
      worker.terminate();
      signal.removeEventListener('abort', abort);
    };
    const fail = (reason: string) => {
      stop();
      reject(Error(reason));
    };
    const abort = () => fail('Cancelled');
    const timer = setTimeout(() => fail('Inspection timed out'), 45000);
    signal.addEventListener('abort', abort, { once: true });
    worker.onerror = (e) => fail(e.message || 'Image worker failed');
    worker.onmessage = ({ data }) => {
      stop();
      data.error ? reject(Error(data.error)) : resolve(data.result);
    };
    worker.postMessage(job);
  });
}
async function preview(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(1, img.naturalWidth * scale);
  c.height = Math.max(1, img.naturalHeight * scale);
  c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
  return { thumbnail: c.toDataURL('image/webp'), width: img.naturalWidth, height: img.naturalHeight };
}
export async function inspect(
  file: File,
  source: string,
  options: ScrubOptions,
  signal: AbortSignal,
): Promise<ManagedImage> {
  const r = await process(
    { bytes: new Uint8Array(await file.arrayBuffer()), mode: 'inspect', options },
    signal,
  );
  const previewUrl = URL.createObjectURL(file);
  let thumbnail;
  if (r.coverage === 'supported')
    try {
      const p = await preview(previewUrl);
      thumbnail = p.thumbnail;
      Object.assign(r.analysis, { width: p.width, height: p.height });
    } catch {
      r.coverage = 'partial';
      r.warning += ' Preview decode failed. Inspection only.';
    }
  return {
    id: crypto.randomUUID(),
    source,
    fileName: file.name,
    originalFile: file,
    originalBytes: r.bytes,
    previewUrl,
    thumbnail,
    analysis: r.analysis,
    sha256: r.hash,
    scrubbed: null,
    coverage: r.coverage,
    warning: r.warning,
    extra: r.extra,
    animated: r.animated,
  };
}
export async function transform(
  i: ManagedImage,
  mode: 'strip' | 'privacy' | 'edit',
  options: ScrubOptions,
  signal: AbortSignal,
  edit?: Blob,
): Promise<ManagedImage> {
  check(i.coverage === 'supported', 'Read only');
  const bytes = edit
    ? new Uint8Array(await edit.arrayBuffer())
    : (i.scrubbed?.cleanedBytes ?? i.originalBytes);
  const r = await process({ bytes, mode, options }, signal);
  check(r.coverage === 'supported', 'Unexpected output format');
  const blob = new Blob([new Uint8Array(r.bytes)], { type: r.analysis.mimeType });
  const url = URL.createObjectURL(blob);
  try {
    const p = await preview(url);
    signal.throwIfAborted();
    Object.assign(r.analysis, { width: p.width, height: p.height });
    const removed = Math.max(0, i.analysis.aiFindings.length - r.analysis.aiFindings.length);
    return {
      ...i,
      operation: mode,
      appliedOptions: mode === 'strip' ? options : undefined,
      thumbnail: p.thumbnail,
      fileName: outputName(i.originalFile.name, r.analysis.format),
      isEdited: i.isEdited || !!edit,
      check: r.verification,
      warning: r.warning,
      extra: r.extra,
      scrubbed: {
        cleanedBytes: r.bytes,
        cleanedBlob: blob,
        cleanedUrl: url,
        cleanedSize: blob.size,
        bytesRemoved: Math.max(0, i.originalFile.size - blob.size),
        removedCount: removed,
        verification: r.analysis,
        cleanedSha256: r.hash,
      },
    };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  }
}
export function release(i: ManagedImage) {
  URL.revokeObjectURL(i.previewUrl);
  if (i.scrubbed) URL.revokeObjectURL(i.scrubbed.cleanedUrl);
}
export function unique(name: string, used: Set<string>) {
  const safe = name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').replace(/^\.+/, '_') || 'image';
  let candidate = safe,
    n = 2;
  while (used.has(candidate.toLowerCase()))
    candidate = safe.replace(/(\.[^.]*)?$/, (_, ext) => '-' + n++ + (ext || ''));
  used.add(candidate.toLowerCase());
  return candidate;
}
export function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export function report(i: ManagedImage) {
  return {
    original: i.originalFile.name,
    source: i.source,
    declaredType: i.originalFile.type,
    sha256: i.sha256,
    coverage: i.coverage,
    warning: i.warning,
    originalInspection: i.analysis,
    output: i.scrubbed ? current(i) : null,
    outputHash: i.scrubbed?.cleanedSha256,
    operation: i.operation,
    appliedOptions: i.appliedOptions,
    checks: i.check,
    secondaryInventory: i.extra,
  };
}
