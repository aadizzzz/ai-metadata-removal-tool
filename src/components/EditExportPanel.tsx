import React, { useEffect, useState } from 'react';
import {
  FlipHorizontal2,
  FlipVertical2,
  RotateCw,
  SlidersHorizontal,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { ManagedImage } from '../types/metadata';

interface EditExportPanelProps {
  image: ManagedImage;
  onApplyEdit: (
    id: string,
    blob: Blob,
    fileName: string,
    width: number,
    height: number,
  ) => Promise<void>;
}

type AspectPreset = 'Free' | '1:1' | '4:5' | '3:2' | '16:9' | '9:16';
type OutputFormat = 'image/png' | 'image/jpeg' | 'image/webp';

const ASPECT_RATIOS: Record<AspectPreset, number | null> = {
  Free: null,
  '1:1': 1,
  '4:5': 4 / 5,
  '3:2': 3 / 2,
  '16:9': 16 / 9,
  '9:16': 9 / 16,
};

export const EditExportPanel: React.FC<EditExportPanelProps> = ({ image, onApplyEdit }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [aspect, setAspect] = useState<AspectPreset>('Free');
  const [rotation, setRotation] = useState(0); // 0, 90, 180, 270
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [scalePct, setScalePct] = useState(100);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [format, setFormat] = useState<OutputFormat>('image/png');
  const [isApplying, setIsApplying] = useState(false);

  const version = image.scrubbed?.verification ?? image.analysis;
  const src = image.scrubbed?.cleanedUrl ?? image.previewUrl;
  const [x, X] = useState(50),
    [y, Y] = useState(50),
    [quality, Q] = useState(92),
    [background, B] = useState('#ffffff'),
    [error, E] = useState('');
  const ref = React.useRef<HTMLCanvasElement>(null);
  const origW = version.width;
  const origH = version.height;

  // Reset controls when switching images
  useEffect(() => {
    setAspect('Free');
    setRotation(0);
    setFlipH(false);
    setFlipV(false);
    setScalePct(100);
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
  }, [image.id]);

  // Compute cropped + rotated dimensions
  const isSwapped = rotation === 90 || rotation === 270;
  const baseW = isSwapped ? origH : origW;
  const baseH = isSwapped ? origW : origH;

  let cropW = baseW;
  let cropH = baseH;
  const ratio = ASPECT_RATIOS[aspect];
  if (ratio !== null) {
    if (baseW / baseH > ratio) {
      cropW = Math.round(baseH * ratio);
    } else {
      cropH = Math.round(baseW / ratio);
    }
  }

  const outW = Math.max(1, Math.round((cropW * scalePct) / 100));
  const outH = Math.max(1, Math.round((cropH * scalePct) / 100));

  function draw(canvas: HTMLCanvasElement, img: HTMLImageElement, scale: number) {
    canvas.width = Math.max(1, Math.round(outW * scale));
    canvas.height = Math.max(1, Math.round(outH * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw Error('Canvas unavailable. Try a smaller image.');
    if (format === 'image/jpeg') {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (!('filter' in ctx) && [brightness, contrast, saturation].some((v) => v !== 100))
      throw Error('Enhancement filters are unavailable in this browser.');
    ctx.filter =
      'brightness(' + brightness + '%) contrast(' + contrast + '%) saturate(' + saturation + '%)';
    ctx.scale(canvas.width / cropW, canvas.height / cropH);
    ctx.translate(baseW / 2 - ((baseW - cropW) * x) / 100, baseH / 2 - ((baseH - cropH) * y) / 100);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
    ctx.drawImage(img, -origW / 2, -origH / 2, origW, origH);
  }
  useEffect(() => {
    if (!isOpen) return;
    let live = true;
    const img = new Image();
    img.src = src;
    img
      .decode()
      .then(() => {
        if (live && ref.current) {
          draw(ref.current, img, Math.min(1, 640 / Math.max(outW, outH)));
          E('');
        }
      })
      .catch((e) => {
        if (live) E(String(e));
      });
    return () => {
      live = false;
    };
  }, [
    src,
    isOpen,
    aspect,
    rotation,
    flipH,
    flipV,
    brightness,
    contrast,
    saturation,
    scalePct,
    x,
    y,
    format,
    background,
  ]);
  const handleApply = async () => {
    setIsApplying(true);
    try {
      if (outW * outH > 50000000) throw Error('Reduce dimensions below 50 MP.');
      const img = new Image();
      img.src = src;
      await img.decode();
      const canvas = document.createElement('canvas');
      draw(canvas, img, 1);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, format, format === 'image/png' ? undefined : quality / 100),
      );
      if (!blob) throw Error('Browser could not encode the image.');
      if (blob.type !== format) throw Error('Requested format unavailable. Choose PNG instead.');

      const ext = format === 'image/png' ? '.png' : format === 'image/webp' ? '.webp' : '.jpg';
      const dot = image.fileName.lastIndexOf('.');
      const baseName = dot === -1 ? image.fileName : image.fileName.slice(0, dot);
      await onApplyEdit(image.id, blob, `${baseName}_edited${ext}`, outW, outH);
    } catch (e) {
      E(String(e));
    } finally {
      setIsApplying(false);
    }
  };

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white">
      <div className="flex items-center justify-between gap-2 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700">
            <Wrench className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-zinc-950">Edit &amp; Export</p>
            <p className="text-[11px] text-zinc-500">Crop · Resize · Rotate · Enhance · Re-encode</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsOpen((v) => !v)}
          className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
        >
          {isOpen ? 'Hide' : 'Show'}
        </button>
      </div>

      {isOpen && (
        <div className="space-y-4 border-t border-zinc-200 p-4">
          {/* CROP */}
          <div className="space-y-2">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Crop
            </p>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(ASPECT_RATIOS) as AspectPreset[]).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAspect(preset)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    aspect === preset
                      ? 'border-zinc-950 bg-zinc-950 text-white'
                      : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {/* LIVE PREVIEW */}
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-100 p-2">
            <div className="relative mx-auto flex max-h-56 items-center justify-center overflow-hidden">
              <canvas
                ref={ref}
                aria-label="Export preview"
                className="max-h-52 max-w-full object-contain"
              />
              <span className="absolute top-2 left-2 rounded bg-zinc-950/80 px-2 py-0.5 font-mono text-[10px] text-white">
                {outW}×{outH}px
              </span>
            </div>
          </div>

          {cropW < baseW && (
            <label>
              Horizontal crop position
              <input type="range" value={x} onChange={(e) => X(+e.target.value)} />
            </label>
          )}
          {cropH < baseH && (
            <label>
              Vertical crop position
              <input type="range" value={y} onChange={(e) => Y(+e.target.value)} />
            </label>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="space-y-2">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Orientation
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate 90°
              </button>
              <button
                type="button"
                onClick={() => setFlipH((v) => !v)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  flipH
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <FlipHorizontal2 className="h-3.5 w-3.5" />
                Flip H
              </button>
              <button
                type="button"
                onClick={() => setFlipV((v) => !v)}
                className={`flex items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                  flipV
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                }`}
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
                Flip V
              </button>
            </div>
          </div>

          {/* RESIZE */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Resize
              </p>
              <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
                {outW}×{outH}px
              </span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              value={scalePct}
              onChange={(e) => setScalePct(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
            <div className="flex items-center gap-2">
              <div className="flex flex-1 items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-800">
                <span>{outW}</span>
                <span className="text-zinc-400">px</span>
              </div>
              <button
                type="button"
                onClick={() => setScalePct(100)}
                className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs font-medium text-zinc-700 hover:bg-zinc-100"
              >
                100%
              </button>
            </div>
          </div>

          {/* ENHANCE */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <SlidersHorizontal className="h-3 w-3 text-zinc-500" />
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Enhance
              </p>
            </div>
            {[
              { label: 'Brightness', value: brightness, set: setBrightness },
              { label: 'Contrast', value: contrast, set: setContrast },
              { label: 'Saturation', value: saturation, set: setSaturation },
            ].map((ctrl) => (
              <div
                key={ctrl.label}
                className="grid grid-cols-[76px_1fr_40px] items-center gap-2 text-xs"
              >
                <span className="text-zinc-600">{ctrl.label}</span>
                <input
                  type="range"
                  min={50}
                  max={150}
                  value={ctrl.value}
                  onChange={(e) => ctrl.set(Number(e.target.value))}
                  className="w-full accent-blue-600"
                />
                <span className="text-right font-mono text-[11px] text-zinc-500">{ctrl.value}%</span>
              </div>
            ))}
          </div>

          {/* FORMAT + APPLY */}
          <div className="space-y-2.5 pt-1">
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as OutputFormat)}
              className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-800"
            >
              <option value="image/png">PNG (lossless)</option>
              <option value="image/jpeg">JPEG</option>
              <option value="image/webp">WebP</option>
            </select>
            {format !== 'image/png' && (
              <label>
                Quality {quality}%{' '}
                <input
                  type="range"
                  min="1"
                  max="100"
                  value={quality}
                  onChange={(e) => Q(+e.target.value)}
                />
              </label>
            )}
            {format === 'image/jpeg' && (
              <label>
                Transparency background{' '}
                <input type="color" value={background} onChange={(e) => B(e.target.value)} />
              </label>
            )}

            <p className="text-[11px] leading-relaxed text-zinc-500">
              Re-encoding rewrites pixels and rebuilds the container — AI tags are removed by
              construction.
            </p>

            <button
              type="button"
              disabled={isApplying}
              onClick={() => void handleApply()}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:opacity-60"
            >
              <Sparkles className="h-4 w-4" />
              {isApplying ? 'Applying…' : 'Apply edit'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
