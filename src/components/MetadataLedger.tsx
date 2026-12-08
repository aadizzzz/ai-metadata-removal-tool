import { useMemo, useState } from 'react';
import type { ManagedImage } from '../types/metadata';
import { current, outputName } from '../utils/pipeline';
import { report, save } from '../utils/client';
import { extractRawMetadata } from '../utils/aiMetadataScrubber';
export function MetadataLedger({ image: i }: { image: ManagedImage }) {
  const [query, setQuery] = useState(''),
    [hash, setHash] = useState(''),
    [note, setNote] = useState(''),
    [raw, setRaw] = useState(false);
  const a = current(i),
    o = i.scrubbed;
  const entries = useMemo(
    () => (raw ? extractRawMetadata(o?.cleanedBytes ?? i.originalBytes) : []),
    [i, raw, o],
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
    <div className="min-w-0 space-y-4">
      <section className="pm-card space-y-3">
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
      <section className="pm-card space-y-3">
        <h2>Metadata inspection</h2>
        <p>
          Coverage is limited to recognized fields. Credentials indicate possible provenance. Signatures
          are not authenticated. A missing reference cannot establish image origin.
        </p>
        <input
          className="w-full rounded border p-2"
          aria-label="Search metadata"
          placeholder="Search fields and raw text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {[a, ...(o ? [i.analysis] : [])].map((v, n) => (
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
            {v.preservedFields
              .filter((f) => matches(JSON.stringify(f)))
              .map((f, k) => (
                <p key={k}>
                  {f.tag} · {f.value}
                </p>
              ))}
            <p>{v.hasGps ? 'Possible location fields detected.' : 'Location may still be present.'}</p>
          </details>
        ))}
        <details>
          <summary>Secondary reader · current file</summary>
          <pre className="max-h-80 overflow-auto whitespace-pre-wrap break-all text-xs">
            {i.extra?.split('\n').filter(matches).join('\n') || 'No matching fields available'}
          </pre>
        </details>
        <details onToggle={(e) => setRaw(e.currentTarget.open)}>
          <summary>Raw metadata excerpts and offsets</summary>
          {entries
            .filter((e) => matches(JSON.stringify(e)))
            .map((e, k) => (
              <div key={k}>
                <strong>
                  {e.segment} · byte {e.offset}
                </strong>
                <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-all text-xs">
                  {e.rawText}
                </pre>
                <code className="block break-all text-xs">
                  {Array.from(
                    (o?.cleanedBytes ?? i.originalBytes).subarray(
                      e.offset,
                      e.offset + Math.min(e.length, 64),
                    ),
                    (n) => n.toString(16).padStart(2, '0'),
                  ).join(' ')}
                </code>
              </div>
            ))}
        </details>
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
    </div>
  );
}
