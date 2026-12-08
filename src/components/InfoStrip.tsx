import React from 'react';
import { ScanSearch, Camera, Film } from 'lucide-react';

export const InfoStrip: React.FC = () => {
  return (
    <section className="mt-14 border-t border-zinc-200 pt-10">
      <div className="mb-6 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            How Surgical Scrubbing Works
          </p>
          <h2 className="mt-1 text-lg font-semibold tracking-tight text-zinc-950">
            Precision metadata hygiene—not blind deletion
          </h2>
        </div>
        <span className="font-mono text-[11px] text-zinc-500">
          JPEG · PNG · WebP · 100% Free Forever
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600">
            <ScanSearch className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-950">What triggers Instagram&apos;s AI warning</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">
            When you use Photoshop Generative Fill, Pixel Magic Editor, Galaxy AI, or Topaz AI just to clean up a
            background or sharpen a photo, apps embed{' '}
            <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[11px] text-zinc-800">C2PA</code>{' '}
            (<code className="font-mono text-[11px]">APP11</code>/<code className="font-mono text-[11px]">caBX</code>)
            and{' '}
            <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-[11px] text-zinc-800">
              DigitalSourceType
            </code>{' '}
            tags that automatically trigger Meta&apos;s &ldquo;AI Info&rdquo; badge.
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600">
            <Camera className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-950">Why keep authentic Camera EXIF?</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">
            Standard metadata scrubbers re-compress your photo (losing sharpness) and wipe ICC color profiles (washing
            out skin tones) along with your camera EXIF. PureMeta edits the binary segments in place—deleting{' '}
            <strong>only</strong> AI declarations while keeping your camera body, lens, exposure, and pixels untouched.
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-5">
          <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-100 text-zinc-700">
            <Film className="h-4 w-4" />
          </div>
          <h3 className="text-sm font-semibold text-zinc-950">Strictly Images Only (No Video)</h3>
          <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">
            Video AI labeling is subjective and relies on platform-side frame heuristics and re-muxing pipelines.
            PureMeta stays laser-focused on still photography (<code className="font-mono text-[11px]">JPEG</code>,{' '}
            <code className="font-mono text-[11px]">PNG</code>, <code className="font-mono text-[11px]">WebP</code>)
            for guaranteed lossless, instant, zero-upload results.
          </p>
        </div>
      </div>
    </section>
  );
};
