import { useState } from 'react';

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
  return (
    <div className="pm space-y-5">
      <section className="pm-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2>
            Photos ({images.length}) · Outputs ({outputs.length})
          </h2>
          <button onClick={onClearAll}>Clear queue</button>
        </div>
        <ul className="my-3 flex gap-3 overflow-x-auto pb-2">
          {images.map((x) => (
            <li key={x.id} className="w-52 shrink-0 rounded-xl border border-zinc-200 p-2">
              <button
                aria-pressed={x.id === i.id}
                className="w-full text-left"
                onClick={() => onSelectImage(x.id)}
              >
                {x.thumbnail && (
                  <img className="mb-2 h-16 w-full rounded object-cover" src={x.thumbnail} alt="" />
                )}
                <span className="block truncate">{x.fileName}</span>
                <small>
                  {summary(x)} {x.scrubbed && '· Output available'}
                </small>
              </button>
              <button aria-label={'Remove ' + x.fileName} onClick={() => onRemoveImage(x.id)}>
                Remove
              </button>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button disabled={!pending.length} onClick={() => onProcess(pending, 'strip')}>
            Remove selected fields ({pending.length})
          </button>
          <button disabled={packing || !outputs.length} onClick={() => archive(false)}>
            ZIP outputs ({outputs.length})
          </button>
          <button disabled={packing} onClick={() => archive(true)}>
            ZIP originals ({images.length})
          </button>
        </div>
        {error && <p role="alert">{error}</p>}
      </section>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="min-w-0 space-y-4">
          <section className="pm-card space-y-3">
            {i.thumbnail && (
              <img
                className="max-h-80 w-full rounded-xl object-contain bg-zinc-100"
                src={out?.cleanedUrl ?? i.previewUrl}
                alt="Current version"
              />
            )}
            <h2 className="break-all">{i.fileName}</h2>
            <p>
              {a.format} · {a.width ? a.width + ' × ' + a.height + ' · ' : ''}
              {formatBytes(a.originalSize)}
            </p>
            <p className="rounded-lg bg-blue-50 p-3 text-blue-900" role="status">
              {summary(i)}
            </p>
            {i.warning && <p role="alert">{i.warning}</p>}
            {i.check && <p>{i.check}</p>}
            {out && (
              <>
                <p>
                  Original {formatBytes(i.originalFile.size)} · Output {formatBytes(out.cleanedSize)} ·
                  Recognized references {i.analysis.aiFindings.length} → {a.aiFindings.length}
                </p>
                <button className="primary" onClick={() => save(out.cleanedBlob, i.fileName)}>
                  Download output
                </button>{' '}
                {typeof navigator.share === 'function' && <button onClick={share}>Share output</button>}
              </>
            )}
            <button onClick={() => save(i.originalFile, i.originalFile.name)}>Download original</button>
          </section>
          <section className="pm-card space-y-3">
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
