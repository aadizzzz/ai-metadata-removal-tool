import React, { useRef, useState } from 'react';
import { Upload, Image as ImageIcon, AlertCircle, Sparkles, Loader2, Film, Smartphone } from 'lucide-react';
import { SAMPLE_PRESETS, SamplePreset } from '../utils/sampleImageBuilder';

interface DropZoneProps {
  onFilesSelected: (files: File[]) => void;
  onLoadSample: (presetId: SamplePreset['id']) => Promise<void>;
  rejectedMessage: string | null;
  onClearRejected: () => void;
}

export const DropZone: React.FC<DropZoneProps> = ({
  onFilesSelected,
  onLoadSample,
  rejectedMessage,
  onClearRejected,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loadingSampleId, setLoadingSampleId] = useState<SamplePreset['id'] | null>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) {
      onFilesSelected(files);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length > 0) {
      onFilesSelected(files);
    }
    e.target.value = '';
  };

  const handleSampleClick = async (presetId: SamplePreset['id']) => {
    if (loadingSampleId) return;
    setLoadingSampleId(presetId);
    try {
      await onLoadSample(presetId);
    } finally {
      setLoadingSampleId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Main Precision Dropzone */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`group relative cursor-pointer rounded-2xl border-2 border-dashed p-8 text-center transition-all sm:p-12 ${
          isDragging
            ? 'border-blue-600 bg-blue-50/60 shadow-sm'
            : 'border-zinc-300 bg-white hover:border-zinc-400 hover:bg-zinc-50/50'
        }`}
      >
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
          multiple
          onChange={handleInputChange}
          className="hidden"
        />

        <div className="mx-auto flex max-w-md flex-col items-center">
          <div
            className={`mb-4 flex h-12 w-12 items-center justify-center rounded-xl border transition-all ${
              isDragging
                ? 'border-blue-300 bg-blue-600 text-white'
                : 'border-zinc-200 bg-zinc-50 text-zinc-700 group-hover:border-zinc-300 group-hover:bg-white'
            }`}
          >
            <Upload className="h-5 w-5" />
          </div>

          <p className="text-base font-semibold tracking-tight text-zinc-950">
            Drop images to inspect &amp; strip AI metadata
          </p>
          <p className="mt-1.5 text-sm text-zinc-500">
            Click to browse your photo library, drag a carousel batch, or paste with{' '}
            <kbd className="rounded border border-zinc-200 bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-700">
              ⌘V
            </kbd>
          </p>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {['JPEG', 'PNG', 'WebP'].map((fmt) => (
              <span
                key={fmt}
                className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-700"
              >
                <ImageIcon className="h-3 w-3 text-zinc-400" />
                {fmt}
              </span>
            ))}
            <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[11px] text-zinc-500">
              Lossless · Zero Re-encoding
            </span>
            <span className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[11px] text-zinc-500">
              <Film className="h-3 w-3 text-zinc-400" />
              Images Only
            </span>
          </div>
        </div>
      </div>

      {/* Mobile (iOS & Android) Photo Picker Warning */}
      <div className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-3 text-xs text-blue-900">
        <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
        <p className="leading-relaxed">
          <strong className="font-semibold">Using an iPhone or Android (Pixel)?</strong> Upload from your{' '}
          <strong className="font-semibold">Files</strong> app (<span className="font-medium">Choose File → Browse</span>)
          instead of <span className="font-medium">Photo Library / Google Photos</span>. Mobile photo pickers often
          re-encode or strip AI metadata before the browser can inspect the image.
        </p>
      </div>

      {/* Video / Unsupported File Guardrail Banner */}
      {rejectedMessage && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <p className="leading-relaxed">{rejectedMessage}</p>
          </div>
          <button
            type="button"
            onClick={onClearRejected}
            className="shrink-0 font-medium text-amber-800 underline decoration-amber-400 underline-offset-2 hover:text-amber-950"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 1-Click Live Binary Test Samples */}
      <div className="rounded-xl border border-zinc-200 bg-white p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-blue-600" />
            <span className="text-xs font-semibold text-zinc-900">Try with a real test photo</span>
            <span className="hidden text-xs text-zinc-500 md:inline">
              — embedded with real C2PA, IPTC DigitalSourceType &amp; camera EXIF
            </span>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {SAMPLE_PRESETS.map((preset) => {
            const isLoading = loadingSampleId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={loadingSampleId !== null}
                onClick={() => handleSampleClick(preset.id)}
                className="flex flex-col items-start rounded-lg border border-zinc-200 bg-zinc-50/70 p-3 text-left transition hover:border-blue-300 hover:bg-blue-50/40 disabled:opacity-60"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-zinc-900">{preset.label}</span>
                  {isLoading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                  ) : (
                    <span className="rounded bg-white px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-600 ring-1 ring-zinc-200">
                      {preset.badge}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] leading-snug text-zinc-500">{preset.description}</p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
