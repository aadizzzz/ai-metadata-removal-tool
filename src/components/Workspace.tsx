import React, { useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  CheckCircle2,
  Download,
  FolderArchive,
  Plus,
  RotateCcw,
  Scissors,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  Loader2,
  Sparkles,
} from 'lucide-react';
import { ManagedImage, ScrubOptions } from '../types/metadata';
import { formatBytes, getCleanFileName } from '../utils/aiMetadataScrubber';
import { MetadataLedger } from './MetadataLedger';
import { EditExportPanel } from './EditExportPanel';

interface WorkspaceProps {
  images: ManagedImage[];
  selectedId: string;
  options: ScrubOptions;
  autoStrip: boolean;
  onToggleAutoStrip: () => void;
  onSelectImage: (id: string) => void;
  onAddFiles: (files: File[]) => void;
  onRemoveImage: (id: string) => void;
  onClearAll: () => void;
  onChangeOptions: (next: ScrubOptions) => void;
  onScrubOne: (id: string) => void;
  onScrubAll: () => void;
  onApplyEdit: (id: string, blob: Blob, fileName: string, width: number, height: number) => Promise<void>;
}

export const Workspace: React.FC<WorkspaceProps> = ({
  images,
  selectedId,
  options,
  autoStrip,
  onToggleAutoStrip,
  onSelectImage,
  onAddFiles,
  onRemoveImage,
  onClearAll,
  onChangeOptions,
  onScrubOne,
  onScrubAll,
  onApplyEdit,
}) => {
  const addInputRef = useRef<HTMLInputElement>(null);
  const [zipping, setZipping] = useState(false);
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);

  const activeImage = images.find((img) => img.id === selectedId) ?? images[0];
  if (!activeImage) return null;

  const isCleaned = activeImage.scrubbed !== null;
  const activeFindingsCount = isCleaned
    ? activeImage.scrubbed!.verification.aiFindings.length
    : activeImage.analysis.aiFindings.length;
  const activeRisk = isCleaned
    ? activeImage.scrubbed!.verification.riskLevel
    : activeImage.analysis.riskLevel;

  const pendingCleanCount = images.filter(
    (img) =>
      img.scrubbed === null &&
      (img.analysis.aiFindings.some((f) => options[f.optionKey]) ||
        (img.analysis.hasGps && options.stripGps))
  ).length;

  const cleanedImages = images.filter((img) => img.scrubbed !== null);

  const canScrubCurrent =
    activeImage.analysis.aiFindings.some((f) => options[f.optionKey]) ||
    (activeImage.analysis.hasGps && options.stripGps);

  const handleDownloadSingle = (img: ManagedImage) => {
    const blob = img.scrubbed ? img.scrubbed.cleanedBlob : img.originalFile;
    const url = img.scrubbed ? img.scrubbed.cleanedUrl : URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = getCleanFileName(img.fileName);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    if (!img.scrubbed) {
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  };

  const handleNativeShare = async (img: ManagedImage) => {
    if (!img.scrubbed) return;
    const cleanName = getCleanFileName(img.fileName);
    const actualMime = img.scrubbed.cleanedBlob.type || img.analysis.mimeType;
    const shareFile = new File([img.scrubbed.cleanedBlob], cleanName, {
      type: actualMime,
    });

    if (navigator.canShare && navigator.canShare({ files: [shareFile] })) {
      try {
        await navigator.share({
          files: [shareFile],
          title: 'Clean Photo (PureMeta)',
        });
        setShareFeedback('Shared to device');
        setTimeout(() => setShareFeedback(null), 2500);
      } catch {
        // User cancelled share sheet
      }
    } else {
      handleDownloadSingle(img);
    }
  };

  const handleDownloadZip = async () => {
    const targets = cleanedImages.length > 0 ? cleanedImages : images;
    if (targets.length === 0 || zipping) return;
    setZipping(true);
    try {
      const zip = new JSZip();
      const usedNames = new Set<string>();
      for (const img of targets) {
        const bytes = img.scrubbed ? img.scrubbed.cleanedBytes : img.originalBytes;
        let name = img.scrubbed ? getCleanFileName(img.fileName) : img.fileName;
        if (usedNames.has(name)) {
          const dot = name.lastIndexOf('.');
          const base = dot === -1 ? name : name.slice(0, dot);
          const ext = dot === -1 ? '' : name.slice(dot);
          let n = 2;
          while (usedNames.has(`${base} (${n})${ext}`)) n++;
          name = `${base} (${n})${ext}`;
        }
        usedNames.add(name);
        zip.file(name, bytes);
      }
      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `puremeta_clean_batch_${targets.length}.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } finally {
      setZipping(false);
    }
  };

  const toggleOption = (key: keyof ScrubOptions) => {
    onChangeOptions({ ...options, [key]: !options[key] });
  };

  const cleanedCount = images.filter((i) => i.status === 'cleaned').length;
  const totalBytesRemoved = images.reduce((acc, i) => acc + (i.scrubbed?.bytesRemoved ?? 0), 0);

  return (
    <div className="space-y-5">
      {/* 4-Card Summary Stats Bar */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
          <p className="font-mono text-lg font-bold text-zinc-950 tabular-nums">{images.length}</p>
          <p className="text-[11px] text-zinc-500">Photos loaded</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
          <p className="font-mono text-lg font-bold text-zinc-950 tabular-nums">{cleanedCount}</p>
          <p className="text-[11px] text-zinc-500">Cleaned</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
          <p className="font-mono text-lg font-bold text-zinc-950 tabular-nums">
            {formatBytes(totalBytesRemoved)}
          </p>
          <p className="text-[11px] text-zinc-500">AI metadata removed</p>
        </div>
        <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3">
          <p className="font-mono text-lg font-bold text-zinc-950 tabular-nums">0</p>
          <p className="text-[11px] text-zinc-500">Uploads</p>
        </div>
      </div>

      {/* Batch Queue / Carousel Bar */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-zinc-900">
              Loaded Photos ({images.length})
            </span>
            <span className="hidden text-xs text-zinc-400 sm:inline">·</span>
            <span className="hidden text-xs text-zinc-500 sm:inline">
              Select any photo to inspect its exact metadata diff
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={addInputRef}
              type="file"
              accept="*/*"
              multiple
              onChange={(e) => {
                const files = e.target.files ? Array.from(e.target.files) : [];
                if (files.length > 0) onAddFiles(files);
                e.target.value = '';
              }}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => addInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Photos
            </button>

            {images.length > 1 && pendingCleanCount > 0 && (
              <button
                type="button"
                onClick={onScrubAll}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-blue-700"
              >
                <Scissors className="h-3.5 w-3.5" />
                Strip All ({pendingCleanCount})
              </button>
            )}

            {images.length > 1 && cleanedImages.length > 0 && (
              <button
                type="button"
                disabled={zipping}
                onClick={handleDownloadZip}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {zipping ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FolderArchive className="h-3.5 w-3.5" />
                )}
                Download All (.ZIP)
              </button>
            )}

            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800"
              title="Clear all loaded images"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Clear</span>
            </button>
          </div>
        </div>

        {/* Horizontal Thumbnail Strip */}
        <div className="flex gap-2.5 overflow-x-auto pb-1">
          {images.map((img) => {
            const selected = img.id === activeImage.id;
            const imgCleaned = img.scrubbed !== null;
            const aiCount = imgCleaned
              ? img.scrubbed!.verification.aiFindings.length
              : img.analysis.aiFindings.length;

            return (
              <div
                key={img.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelectImage(img.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectImage(img.id);
                  }
                }}
                className={`group relative flex w-48 shrink-0 cursor-pointer items-center gap-2.5 rounded-xl border p-2 transition ${
                  selected
                    ? 'border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900/10'
                    : 'border-zinc-200 bg-white hover:border-zinc-300'
                }`}
              >
                <img
                  src={img.previewUrl}
                  alt={img.fileName}
                  className="h-11 w-11 shrink-0 rounded-lg border border-zinc-200 object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-zinc-900">{img.fileName}</p>
                  <div className="mt-1 flex items-center gap-1.5">
                    {imgCleaned ? (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-2.5 w-2.5" />
                        Scrubbed
                      </span>
                    ) : aiCount > 0 ? (
                      <span className="inline-flex items-center gap-1 rounded bg-red-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-red-700">
                        {aiCount} AI {aiCount === 1 ? 'tag' : 'tags'}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700">
                        Clean
                      </span>
                    )}
                    <span className="font-mono text-[10px] text-zinc-400">
                      {img.analysis.format}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveImage(img.id);
                  }}
                  className="absolute -right-1.5 -top-1.5 hidden h-5 w-5 items-center justify-center rounded-full border border-zinc-200 bg-white text-zinc-500 shadow-2xs hover:bg-red-50 hover:text-red-600 group-hover:flex"
                  aria-label={`Remove ${img.fileName}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Two-Column Precision Workspace */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN (5 cols): Preview + Instagram Status + Surgical Controls + Action CTA */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:col-span-5">
          <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-white">
            {/* Image Canvas Preview */}
            <div className="studio-grid relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border-b border-zinc-200 p-3">
              <img
                src={isCleaned ? activeImage.scrubbed!.cleanedUrl : activeImage.previewUrl}
                alt={activeImage.fileName}
                className="max-h-full max-w-full rounded-lg object-contain shadow-sm"
              />
              <div className="absolute left-3 top-3 flex items-center gap-1.5">
                <span className="rounded-md bg-zinc-950/80 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-xs">
                  {activeImage.analysis.format} · {activeImage.analysis.width}×{activeImage.analysis.height}
                </span>
                {activeImage.isSample && (
                  <span className="inline-flex items-center gap-1 rounded-md bg-blue-600/90 px-2 py-0.5 font-mono text-[10px] font-medium text-white backdrop-blur-xs">
                    <Sparkles className="h-2.5 w-2.5" />
                    Sample
                  </span>
                )}
              </div>
            </div>

            {/* File Metadata Summary + Instagram Readiness Card */}
            <div className="space-y-4 p-4 sm:p-5">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h2 className="truncate text-sm font-semibold text-zinc-950" title={activeImage.fileName}>
                    {activeImage.fileName}
                  </h2>
                  <span className="shrink-0 font-mono text-xs text-zinc-500 tabular-nums">
                    {isCleaned ? (
                      <>
                        <span className="line-through opacity-50">
                          {formatBytes(activeImage.analysis.originalSize)}
                        </span>{' '}
                        <span className="font-semibold text-emerald-700">
                          {formatBytes(activeImage.scrubbed!.cleanedSize)}
                        </span>
                      </>
                    ) : (
                      formatBytes(activeImage.analysis.originalSize)
                    )}
                  </span>
                </div>
                {isCleaned && (
                  <p className="mt-1 font-mono text-[11px] text-emerald-700 tabular-nums">
                    −{formatBytes(activeImage.scrubbed!.bytesRemoved)} AI metadata removed · 0% pixel quality loss
                  </p>
                )}
              </div>

              {/* Instagram / Social Media Risk Meter */}
              <div
                className={`rounded-xl border p-3.5 ${
                  activeRisk === 'CLEAN'
                    ? 'border-emerald-200 bg-emerald-50/70'
                    : activeRisk === 'LOW'
                      ? 'border-amber-200 bg-amber-50/70'
                      : activeRisk === 'MEDIUM'
                        ? 'border-amber-300 bg-amber-50'
                        : 'border-red-200 bg-red-50/60'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {activeRisk === 'CLEAN' ? (
                    <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  ) : activeRisk === 'LOW' || activeRisk === 'MEDIUM' ? (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  ) : (
                    <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                  )}
                  <div>
                    <p
                      className={`text-xs font-semibold ${
                        activeRisk === 'CLEAN'
                          ? 'text-emerald-950'
                          : activeRisk === 'LOW' || activeRisk === 'MEDIUM'
                            ? 'text-amber-950'
                            : 'text-red-950'
                      }`}
                    >
                      {activeRisk === 'CLEAN'
                        ? isCleaned
                          ? 'Instagram-Ready · Verified Clean'
                          : 'Instagram-Ready · No AI Metadata Found'
                        : activeRisk === 'LOW'
                          ? 'Analysis Incomplete · No Metadata Inspected'
                          : activeRisk === 'MEDIUM'
                            ? 'Possible AI Metadata Detected'
                            : 'High Risk: Likely Flagged "AI Info" on Instagram'}
                    </p>
                    <p
                      className={`mt-1 text-[11px] leading-relaxed ${
                        activeRisk === 'CLEAN'
                          ? 'text-emerald-800/90'
                          : activeRisk === 'LOW' || activeRisk === 'MEDIUM'
                            ? 'text-amber-800/90'
                            : 'text-red-800/90'
                      }`}
                    >
                      {isCleaned && activeFindingsCount === 0
                        ? 'Re-parsed cleaned binary bytes: 0 AI triggers remain while authentic camera EXIF and color profiles stay intact.'
                        : activeImage.analysis.riskSummary}
                    </p>
                  </div>
                </div>
              </div>

              {/* Platform Readiness */}
              <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/60 p-3.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Platform Readiness
                </p>
                <div className="space-y-1.5">
                  {[
                    { name: 'Instagram', sub: 'Meta "AI Info" label', checksMeta: true },
                    { name: 'Threads', sub: 'Meta "AI Info" label', checksMeta: true },
                    { name: 'Facebook', sub: 'Meta "AI Info" label', checksMeta: true },
                    { name: 'TikTok', sub: 'AI-generated label', checksMeta: true },
                    { name: 'X (Twitter)', sub: 'No metadata-based label', checksMeta: false },
                  ].map((plat) => {
                    const level = !plat.checksMeta
                      ? 'LOW'
                      : activeRisk === 'CLEAN'
                        ? 'CLEAN'
                        : activeRisk;
                    const badgeClass =
                      level === 'HIGH'
                        ? 'bg-red-100 text-red-700'
                        : level === 'MEDIUM'
                          ? 'bg-amber-100 text-amber-700'
                          : level === 'CLEAN'
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-zinc-200/80 text-zinc-600';
                    return (
                      <div
                        key={plat.name}
                        className="flex items-center justify-between gap-2 rounded-lg border border-zinc-200/80 bg-white px-3 py-2"
                      >
                        <div>
                          <p className="text-xs font-semibold text-zinc-900">{plat.name}</p>
                          <p className="text-[11px] text-zinc-500">{plat.sub}</p>
                        </div>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${badgeClass}`}
                        >
                          {level}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <p className="pt-1 text-[10px] text-zinc-400">
                  Based on metadata signals only — platform visual detection may still apply.
                </p>
              </div>

              {/* Surgical Target Controls */}
              <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50/60 p-3.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                  Surgical Removal Targets
                </p>

                <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5 text-xs text-zinc-800">
                  <span>C2PA / JUMBF Content Credentials</span>
                  <input
                    type="checkbox"
                    checked={options.stripC2pa}
                    onChange={() => toggleOption('stripC2pa')}
                    className="h-4 w-4 rounded border-zinc-300 accent-blue-600"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5 text-xs text-zinc-800">
                  <span>IPTC DigitalSourceType &amp; XMP AI Tags</span>
                  <input
                    type="checkbox"
                    checked={options.stripIptcXmpAi}
                    onChange={() => toggleOption('stripIptcXmpAi')}
                    className="h-4 w-4 rounded border-zinc-300 accent-blue-600"
                  />
                </label>

                <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5 text-xs text-zinc-800">
                  <span>AI Software Signatures &amp; Prompts</span>
                  <input
                    type="checkbox"
                    checked={options.stripAiSoftwareAndPrompts}
                    onChange={() => toggleOption('stripAiSoftwareAndPrompts')}
                    className="h-4 w-4 rounded border-zinc-300 accent-blue-600"
                  />
                </label>

                <div className="border-t border-zinc-200/80 pt-2">
                  <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5 text-xs text-zinc-600">
                    <span>
                      Also strip GPS coordinates{' '}
                      <span className="font-mono text-[10px] text-zinc-400">(optional)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={options.stripGps}
                      onChange={() => toggleOption('stripGps')}
                      className="h-4 w-4 rounded border-zinc-300 accent-blue-600"
                    />
                  </label>
                </div>

                <div className="border-t border-zinc-200/80 pt-2">
                  <label className="flex cursor-pointer items-center justify-between gap-2 py-0.5 text-xs text-zinc-800">
                    <span>
                      Auto-strip AI metadata on upload{' '}
                      <span className="font-mono text-[10px] text-zinc-400">(saved)</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={autoStrip}
                      onChange={onToggleAutoStrip}
                      className="h-4 w-4 rounded border-zinc-300 accent-blue-600"
                    />
                  </label>
                </div>
              </div>

              {/* Primary Action Buttons */}
              <div className="space-y-2">
                {!isCleaned ? (
                  <button
                    type="button"
                    disabled={!canScrubCurrent}
                    onClick={() => onScrubOne(activeImage.id)}
                    className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-500"
                  >
                    <Scissors className="h-4 w-4" />
                    {canScrubCurrent
                      ? activeImage.analysis.aiFindings.length > 0
                        ? 'Strip AI Metadata Only'
                        : 'Strip GPS Location Only'
                      : 'Already Clean — Nothing to Strip'}
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => handleDownloadSingle(activeImage)}
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 active:scale-[0.99]"
                    >
                      <Download className="h-4 w-4" />
                      Download Clean Photo
                    </button>

                    <button
                      type="button"
                      onClick={() => handleNativeShare(activeImage)}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-3 text-sm font-medium text-zinc-800 transition hover:bg-zinc-50"
                      title="Share or save to mobile camera roll"
                    >
                      <Share2 className="h-4 w-4" />
                      <span className="hidden sm:inline">Share</span>
                    </button>
                  </div>
                )}

                {shareFeedback && (
                  <p className="text-center font-mono text-[11px] text-emerald-700">{shareFeedback}</p>
                )}

                {isCleaned && (
                  <button
                    type="button"
                    onClick={() => onScrubOne(activeImage.id)}
                    className="flex w-full items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-medium text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-800"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Re-run scrub with current settings
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (7 cols): Forensic Metadata Ledger */}
        <div className="lg:col-span-7">
          <div className="space-y-4">
            <EditExportPanel image={activeImage} onApplyEdit={onApplyEdit} />
            <MetadataLedger image={activeImage} options={options} />
          </div>
        </div>
      </div>
    </div>
  );
};
