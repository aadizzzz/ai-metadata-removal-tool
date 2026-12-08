import { useMemo, useState } from 'react';
import { Binary, FileCode2, ScanLine } from 'lucide-react';
import type { ManagedImage } from '../types/metadata';
import { current, outputName } from '../utils/pipeline';
import { report, save } from '../utils/client';
import { extractRawMetadata } from '../utils/aiMetadataScrubber';
const views = [
  { id: 'forensic', label: 'Forensic Split', Icon: ScanLine },
  { id: 'binary', label: 'Binary Segments', Icon: Binary },
  { id: 'raw', label: 'Raw Metadata', Icon: FileCode2 },
] as const;

export function MetadataLedger({ image: i }: { image: ManagedImage }) {
  const [query, setQuery] = useState(''),
    [hash, setHash] = useState(''),
    [note, setNote] = useState('');
  const [view, setView] = useState<(typeof views)[number]['id']>('forensic');
  const [version, setVersion] = useState<'original' | 'output'>('original');
  const a = current(i);
  const o = i.scrubbed;
  const inspected = version === 'output' && o ? o.verification : i.analysis;
  const inspectedBytes = version === 'output' && o ? o.cleanedBytes : i.originalBytes;
  const entries = useMemo(
    () => (view === 'raw' ? extractRawMetadata(inspectedBytes) : []),
    [view, inspectedBytes],
  );
  const matches = (v: string) => v.toLowerCase().includes(query.toLowerCase());
  const ext = outputName('x', i.analysis.format).split('.').pop();
  const mismatch =
    i.coverage === 'supported' &&
    ((i.originalFile.type && i.originalFile.type !== i.analysis.mimeType) ||
      !(i.analysis.format === 'JPEG'
        ? /\.jpe?g$/i.test(i.originalFile.name)
        : i.originalFile.name.toLowerCase().endsWith('.' + ext)));
  function csv() {
    const quote = (s: string) => '"' + (/^[\s=+@-]/.test(s) ? "'" : '') + s.replace(/"/g, '""') + '"';
    const rows = [
      ['Version', 'Category', 'Tag', 'Value'],
      ...[i.analysis, ...(o ? [a] : [])].flatMap((v, n) =>
        v.aiFindings.map((f) => [n ? 'Output' : 'Original', f.category, f.tag, f.value]),
      ),
    ];
    save(
      new Blob([rows.map((row) => row.map(quote).join(',')).join('\r\n')], { type: 'text/csv' }),
      'references.csv',
    );
  }
  return (
    <div className="min-w-0 overflow-hidden rounded-2xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      {/* Ledger Header + Tab Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 bg-zinc-50/70 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/60">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
            Metadata Forensic Ledger
          </span>
          <span className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
            {i.analysis.format}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={csv}
            title="Download CSV report"
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            CSV
          </button>
          <button
            type="button"
            onClick={() => report(i)}
            title="Download JSON report"
            className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            JSON
          </button>

          <div
            role="group"
            aria-label="Metadata view"
            className="flex rounded-lg border border-zinc-200 bg-white p-0.5 text-xs dark:border-zinc-700 dark:bg-zinc-900"
          >
            {views.map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => setView(id)}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition ${
                  view === id
                    ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950'
                    : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                }`}
              >
                <Icon size={13} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="min-w-[200px] flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-blue-500 focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            aria-label="Search metadata"
            placeholder="Search fields, tags, and raw text..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {view !== 'forensic' && o && (
            <select
              aria-label="File version"
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-800 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              value={version}
              onChange={(event) => setVersion(event.target.value === 'output' ? 'output' : 'original')}
            >
              <option value="original">Original</option>
              <option value="output">After Scrub</option>
            </select>
          )}
        </div>
            >
              <option value="original">Original</option>
              <option value="output">Output</option>
            </select>
          </label>
        )}
        {view === 'forensic' &&
          [a, ...(o ? [i.analysis] : [])].map((v, n) => (
            <details open={!n} key={n}>
              <summary>
                {n ? 'Original' : 'Current'} · {v.aiFindings.length} recognized references
              </summary>
              {v.aiFindings
                .filter((f) => matches(JSON.stringify(f)))
                .map((f, k) => (
                  <article className="my-2 break-words rounded-lg border border-zinc-200 p-3" key={k}>
                    <strong>
                      {f.optionKey === 'stripC2pa' ? 'Possible provenance · unverified' : f.category}
                    </strong>
                    <p>
                      {f.segment} · {f.tag}
                    </p>
                    <p>{f.value}</p>
                  </article>
                ))}
              {v.preservedFields.length > 0 && (
                <div className="mb-3 grid gap-2 sm:grid-cols-2">
                  {Array.from(new Set(v.preservedFields.map((field) => field.group))).map((group) => {
                    const fields = v.preservedFields.filter(
                      (field) => field.group === group && matches(JSON.stringify(field)),
                    );
                    if (!fields.length) return null;
                    return (
                      <section key={group} className="rounded-lg border border-zinc-200 bg-zinc-50 p-3">
                        <h3 className="font-semibold text-zinc-950">{group}</h3>
                        <dl className="mt-1 space-y-1 text-xs">
                          {fields.map((field) => (
                            <div key={field.id}>
                              <dt className="font-medium text-zinc-700">{field.tag}</dt>
                              <dd className="break-words text-zinc-600">{field.value}</dd>
                            </div>
                          ))}
                        </dl>
                      </section>
                    );
                  })}
                </div>
              )}
              <p>{v.hasGps ? 'Possible location fields detected.' : 'Location may still be present.'}</p>
            </details>
          ))}
        {view === 'forensic' && (
          <details>
            <summary>Secondary reader · current file</summary>
            <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs">
              {i.extra?.split('\n').filter(matches).join('\n') || 'No matching fields available'}
            </pre>
          </details>
        )}
        {view === 'binary' && (
          <div className="overflow-x-auto rounded-lg border border-zinc-200">
            <table className="w-full text-left text-xs">
              <caption className="border-b border-zinc-200 bg-zinc-50 p-2 text-left font-medium">
                {inspected.segments.length} segments in this inspection
              </caption>
              <thead>
                <tr className="border-b border-zinc-200">
                  <th className="p-2" scope="col">
                    Segment
                  </th>
                  <th className="p-2" scope="col">
                    Offset
                  </th>
                  <th className="p-2" scope="col">
                    Bytes
                  </th>
                </tr>
              </thead>
              <tbody>
                {inspected.segments
                  .filter((segment) => matches(JSON.stringify(segment)))
                  .map((segment) => (
                    <tr className="border-b border-zinc-200 last:border-0" key={segment.id}>
                      <td className="p-2">
                        <strong>{segment.name}</strong>
                        <span className="block font-mono text-zinc-500">{segment.marker}</span>
                      </td>
                      <td className="p-2 font-mono">{segment.offset.toLocaleString()}</td>
                      <td className="p-2 font-mono">{segment.length.toLocaleString()}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
            {!inspected.segments.some((segment) => matches(JSON.stringify(segment))) && (
              <p className="p-2">No matching segments available.</p>
            )}
          </div>
        )}
        {view === 'raw' && (
          <section aria-label="Raw metadata excerpts and offsets" className="space-y-3">
            {entries.length === 0 && <p>No raw excerpts are available for this file version.</p>}
            {entries
              .filter((e) => matches(JSON.stringify(e)))
              .map((e, k) => (
                <div key={k} className="rounded-lg border border-zinc-200 p-3">
                  <strong>
                    {e.segment} · byte {e.offset}
                  </strong>
                  <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all text-xs">
                    {e.rawText}
                  </pre>
                  <code className="block break-all text-xs">
                    {Array.from(
                      inspectedBytes.subarray(e.offset, e.offset + Math.min(e.length, 64)),
                      (n) => n.toString(16).padStart(2, '0'),
                    ).join(' ')}
                  </code>
                </div>
              ))}
          </section>
        )}
        <p>Reports may contain private metadata.</p>
        <button
          onClick={() =>
            save(
              new Blob([JSON.stringify(report(i), null, 2)], { type: 'application/json' }),
              'inspection.json',
            )
          }
        >
          Inspection JSON
        </button>{' '}
        <button onClick={csv}>References CSV</button>
      </section>
      <section className="pm-card space-y-3 bg-white">
        <h2>File comparison</h2>
        <p className="break-all">
          {i.originalFile.name} · {i.source} · Declared {i.originalFile.type || 'unknown'} · Detected{' '}
          {i.analysis.format} · {i.originalFile.size.toLocaleString()} bytes
        </p>
        {mismatch && <p role="alert">The declared type or extension differs from the file signature.</p>}
        {[['Original', i.sha256], ...(o ? [['Output', o.cleanedSha256]] : [])].map(([label, value]) => (
          <div key={label}>
            <strong>{label} SHA-256</strong>
            <code className="my-2 block select-all break-all text-xs">
              {value || 'Unavailable. Use HTTPS or localhost.'}
            </code>
            {value && (
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(value);
                    setNote('Copied ' + label);
                  } catch {
                    setNote('Select the fingerprint and copy it manually.');
                  }
                }}
              >
                Copy {label?.toLowerCase()} fingerprint
              </button>
            )}
          </div>
        ))}
        <span role="status">{note}</span>
        <label className="block">
          Compare another device’s original SHA-256
          <input
            className="mt-1 w-full rounded border p-2"
            value={hash}
            onChange={(e) => setHash(e.target.value.trim().toLowerCase())}
            placeholder="Paste 64 hexadecimal characters"
          />
        </label>
        {hash && (
          <p role="status">
            {!i.sha256
              ? 'Original hash unavailable'
              : !/^[a-f0-9]{64}$/.test(hash)
                ? 'Enter a complete fingerprint'
                : hash === i.sha256
                  ? 'Matching file bytes'
                  : 'Different file bytes'}
          </p>
        )}
      </section>
    </div>
  );
}
