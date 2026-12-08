import { useState } from 'react';
import { Download, FolderArchive, ImageIcon, Scissors, ShieldCheck, Trash2, X } from 'lucide-react';

import type { ManagedImage, ScrubOptions } from '../types/metadata';
import { eligible, current, summary } from '../utils/pipeline';
import { save, unique } from '../utils/client';
import { formatBytes } from '../utils/aiMetadataScrubber';
import { MetadataLedger } from './MetadataLedger';
import { EditExportPanel } from './EditExportPanel';
interface Props {
  images: ManagedImage[];
  selectedId: string;
  options: ScrubOptions;
  autoStrip: boolean;
  onToggleAutoStrip: () => void;
  onSelectImage: (id: string) => void;
  onRemoveImage: (id: string) => void;
  onClearAll: () => void;
  onChangeOptions: (o: ScrubOptions) => void;
  onProcess: (items: ManagedImage[], mode: 'strip' | 'privacy' | 'edit', blob?: Blob) => Promise<void>;
}
export function Workspace({
  images,
  selectedId,
  options,
  autoStrip,
  onToggleAutoStrip,
  onSelectImage,
  onRemoveImage,
  onClearAll,
  onChangeOptions,
  onProcess,
}: Props) {
  const [error, setError] = useState(''),
    [packing, setPacking] = useState(false);
  const i = images.find((x) => x.id === selectedId) ?? images[0],
    a = current(i),
    out = i.scrubbed;
  const pending = images.filter((x) => eligible(x, options)),
    outputs = images.filter((x) => x.scrubbed);
  async function archive(original: boolean) {
    setPacking(true);
    setError('');
    try {
      const { default: JSZip } = await import('jszip');
      const zip = new JSZip(),
        used = new Set<string>();
      for (const x of original ? images : outputs)
        zip.file(
          unique(original ? x.originalFile.name : x.fileName, used),
          original ? x.originalFile : x.scrubbed!.cleanedBlob,
        );
      save(await zip.generateAsync({ type: 'blob' }), original ? 'originals.zip' : 'outputs.zip');
    } catch (e) {
      setError(String(e));
    } finally {
      setPacking(false);
    }
  }
  async function share() {
    try {
      await navigator.share({
        files: [new File([out!.cleanedBlob], i.fileName, { type: out!.cleanedBlob.type })],
      });
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        setError('Sharing unavailable. Download the output instead. ' + e);
    }
  }
  const inspectedCount = images.filter((image) => image.coverage === 'supported').length;
  const metrics = [
    ['Photos loaded', images.length],
    ['Supported inspections', inspectedCount],
    ['Outputs generated', outputs.length],
    ['Partial or unsupported', images.length - inspectedCount],
  ];
  return (
    <div className="pm space-y-5">
      <dl aria-label="Workspace summary" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {metrics.map(([label, count]) => (
          <div
            key={label}
            className="flex flex-col-reverse rounded-xl border border-zinc-200 bg-white px-4 py-3"
          >
            <dt className="text-xs text-zinc-500">{label}</dt>
            <dd className="font-mono text-lg font-bold text-zinc-950 tabular-nums">{count}</dd>
          </div>
        ))}
      </dl>
      <section className="rounded-2xl border border-zinc-200 bg-white p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>Loaded Photos ({images.length})</h2>
          <button type="button" className="inline-flex items-center gap-2" onClick={onClearAll}>
            <Trash2 size={14} aria-hidden="true" /> Clear queue
          </button>
        </div>
        <ul className="my-3 flex gap-3 overflow-x-auto pb-2">
          {images.map((x) => (
            <li
              key={x.id}
              className={`relative w-56 shrink-0 rounded-xl border bg-zinc-50 ${x.id === i.id ? 'border-blue-600' : 'border-zinc-200'}`}
            >
              <button
                type="button"
                aria-pressed={x.id === i.id}
                className="flex w-full items-start gap-2.5 border-0 text-left"
                onClick={() => onSelectImage(x.id)}
              >
                {x.thumbnail ? (
                  <img className="h-11 w-11 shrink-0 rounded-lg object-cover" src={x.thumbnail} alt="" />
                ) : (
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-zinc-100">
                    <ImageIcon size={17} aria-hidden="true" />
                  </span>
                )}
                <span className="min-w-0 pr-7">
                  <span
                    className="block truncate text-xs font-semibold text-zinc-950"
                    title={x.fileName}
                  >
                    {x.fileName}
                  </span>
                  <small className="block leading-snug text-zinc-600">
                    {x.scrubbed ? 'Output available · ' : ''}
                    {summary(x)}
                  </small>
                </span>
              </button>
              <button
                type="button"
                className="workspace-remove absolute right-1 top-1"
                aria-label={'Remove ' + x.fileName}
                onClick={() => onRemoveImage(x.id)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="primary inline-flex items-center gap-2"
            disabled={!pending.length}
            onClick={() => onProcess(pending, 'strip')}
          >
            <Scissors size={15} aria-hidden="true" /> Remove selected fields ({pending.length})
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-2"
            disabled={packing || !outputs.length}
            onClick={() => archive(false)}
          >
            <FolderArchive size={15} aria-hidden="true" /> ZIP outputs ({outputs.length})
          </button>
          <button disabled={packing} onClick={() => archive(true)}>
            ZIP originals ({images.length})
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="min-w-0 space-y-4">
          <section className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
            <div className="studio-grid relative flex aspect-[4/3] items-center justify-center overflow-hidden border-b border-zinc-200 p-3">
              {i.thumbnail ? (
                <img
                  className="max-h-full max-w-full rounded-lg object-contain shadow-sm"
                  src={out?.cleanedUrl ?? i.previewUrl}
                  alt="Current version"
                />
              ) : (
                <p className="rounded-md bg-zinc-50 p-3 text-sm text-zinc-600">Preview unavailable</p>
              )}
              <span className="absolute left-3 top-3 rounded-md bg-zinc-950/80 px-2 py-1 font-mono text-xs text-white">
                {a.format}
                {a.width > 0 && a.height > 0 && ` · ${a.width} × ${a.height}`}
              </span>
            </div>
            <div className="space-y-3 p-4 sm:p-5">
              <div className="flex items-start justify-between gap-3">
                <h2 className="min-w-0 break-words text-zinc-950">{i.fileName}</h2>
                <span className="shrink-0 font-mono text-xs text-zinc-600">
                  {formatBytes(a.originalSize)}
                </span>
              </div>
              <div
                className="flex gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-blue-900"
                role="status"
              >
                <ShieldCheck className="mt-0.5 shrink-0" size={16} aria-hidden="true" />
                <div>
                  <p className="font-semibold">{summary(i)}</p>
                  {i.check && <p className="mt-1 text-xs">{i.check}</p>}
                </div>
              </div>
              {i.warning && <p role="alert">{i.warning}</p>}
              {out && (
                <>
                  <p>
                    Original {formatBytes(i.originalFile.size)} · Output {formatBytes(out.cleanedSize)} ·
                    Recognized references {i.analysis.aiFindings.length} → {a.aiFindings.length}
                  </p>
                  <button
                    type="button"
                    className="primary inline-flex items-center gap-2"
                    onClick={() => save(out.cleanedBlob, i.fileName)}
                  >
                    <Download size={15} aria-hidden="true" /> Download output
                  </button>{' '}
                  {typeof navigator.share === 'function' && (
                    <button onClick={share}>Share output</button>
                  )}
                </>
              )}
              <button type="button" onClick={() => save(i.originalFile, i.originalFile.name)}>
                Download original
              </button>
            </div>
          </section>
          <section className="pm-card space-y-3 bg-white">
            <h2>Selective removal</h2>
            <p>
              Changes apply to the current version. Keep the original to restore removed fields. Any
              change can invalidate signed credentials.
            </p>
            {(
              [
                ['stripIptcXmpAi', 'Recognized XMP and IPTC references, including matching captions'],
                ['stripAiSoftwareAndPrompts', 'AI software and prompt fields'],
                ['stripC2pa', 'Recognized Content Credentials (removes provenance)'],
              ] as const
            ).map(([key, label]) => (
              <label className="flex gap-2" key={key}>
                <input
                  type="checkbox"
                  checked={options[key]}
                  onChange={(e) => onChangeOptions({ ...options, [key]: e.target.checked })}
                />
                {label}
              </label>
            ))}
            <label className="flex gap-2">
              <input type="checkbox" checked={autoStrip} onChange={onToggleAutoStrip} />
              Apply selected removal on future imports (saved)
            </label>
            <button
              className="primary"
              disabled={!eligible(i, options)}
              onClick={() => onProcess([i], 'strip')}
            >
              Remove selected fields from this photo
            </button>
            <hr />
            <h2>Location privacy</h2>
            <p>
              Remove whole EXIF, XMP, IPTC and other known metadata blocks, including credentials. This
              can remove attribution, camera settings and orientation. Check the result. Visible
              locations and unknown fields may remain.
            </p>
            <button disabled={i.coverage !== 'supported'} onClick={() => onProcess([i], 'privacy')}>
              Create privacy copy
            </button>
          </section>
          {i.coverage === 'supported' && !i.animated && (
            <EditExportPanel
              key={out?.cleanedUrl ?? i.id}
              image={i}
              onApplyEdit={async (_, blob) => onProcess([i], 'edit', blob)}
            />
          )}
        </div>
        <MetadataLedger key={i.id} image={i} />
      </div>
    </div>
  );
}
