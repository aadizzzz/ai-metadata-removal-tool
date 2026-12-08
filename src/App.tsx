import { useCallback, useEffect, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { Header } from './components/Header';
import { DropZone } from './components/DropZone';
import { Workspace } from './components/Workspace';
import { InfoStrip } from './components/InfoStrip';
import { InstallAppModal } from './components/InstallAppModal';
import { ManagedImage, ScrubOptions } from './types/metadata';
import {
  analyzeImageBytes,
  computeSha256,
  DEFAULT_SCRUB_OPTIONS,
  detectImageFormat,
  scrubAiMetadata,
} from './utils/aiMetadataScrubber';
import { generateSampleFile, SAMPLE_PRESETS, SamplePreset } from './utils/sampleImageBuilder';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

async function getImageDimensions(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = url;
  });
}

function isVideoFile(file: File): boolean {
  if (file.type.startsWith('video/')) return true;
  return /\.(mp4|mov|m4v|webm|mkv|avi|3gp)$/i.test(file.name);
}

export function App() {
  const [images, setImages] = useState<ManagedImage[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [options, setOptions] = useState<ScrubOptions>(DEFAULT_SCRUB_OPTIONS);
  const [rejectedMessage, setRejectedMessage] = useState<string | null>(null);
  const [installModalOpen, setInstallModalOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [autoStrip, setAutoStrip] = useState<boolean>(() => {
    try {
      return localStorage.getItem('puremeta-auto-strip') === 'true';
    } catch {
      return false;
    }
  });
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const stored = localStorage.getItem('puremeta-theme');
      if (stored === 'light' || stored === 'dark') return stored;
    } catch {
      /* storage unavailable */
    }
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  // Apply theme class to <html> and persist the choice
  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem('puremeta-theme', theme);
    } catch {
      /* storage unavailable */
    }
  }, [theme]);

  const handleToggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'));
  }, []);

  const handleToggleAutoStrip = useCallback(() => {
    setAutoStrip((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('puremeta-auto-strip', String(next));
      } catch {
        /* storage unavailable */
      }
      return next;
    });
  }, []);

  // Listen for PWA install prompt
  useEffect(() => {
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setIsInstalled(true);
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const ingestFiles = useCallback(
    async (
      incomingFiles: File[],
      sampleMeta?: { isSample: boolean; sampleLabel: string }
    ) => {
      const videoFiles = incomingFiles.filter(isVideoFile);
      const nonVideoFiles = incomingFiles.filter((f) => !isVideoFile(f));

      const unsupportedNames: string[] = [];
      const parsedItems: ManagedImage[] = [];

      for (const file of nonVideoFiles) {
        const buffer = await file.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        const fmt = detectImageFormat(bytes);

        if (fmt === 'UNKNOWN') {
          unsupportedNames.push(file.name);
          continue;
        }

        const previewUrl = URL.createObjectURL(file);
        const [{ width, height }, sha256] = await Promise.all([
          getImageDimensions(previewUrl),
          computeSha256(bytes),
        ]);
        const analysis = analyzeImageBytes(bytes, width, height, options);

        const shouldAutoScrub =
          autoStrip && (analysis.aiFindings.length > 0 || (options.stripGps && analysis.hasGps));
        const scrubbed = shouldAutoScrub
          ? scrubAiMetadata(bytes, width, height, options)
          : null;

        parsedItems.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          fileName: file.name,
          originalFile: file,
          originalBytes: bytes,
          previewUrl,
          analysis,
          scrubbed,
          status: scrubbed
            ? 'cleaned'
            : analysis.aiFindings.length === 0
              ? 'already_clean'
              : 'analyzed',
          sha256,
          isSample: sampleMeta?.isSample,
          sampleLabel: sampleMeta?.sampleLabel,
        });
      }

      if (videoFiles.length > 0) {
        setRejectedMessage(
          `Skipped ${videoFiles.length} video file${videoFiles.length > 1 ? 's' : ''} (${videoFiles
            .map((v) => v.name)
            .slice(0, 2)
            .join(', ')}). PureMeta is strictly for images (JPEG, PNG, WebP) — video AI detection is subjective and varies by platform.`
        );
      } else if (unsupportedNames.length > 0) {
        setRejectedMessage(
          `Unsupported format skipped (${unsupportedNames.slice(0, 2).join(', ')}). Please upload JPEG, PNG, or WebP images.`
        );
      } else {
        setRejectedMessage(null);
      }

      if (parsedItems.length > 0) {
        setImages((prev) => [...prev, ...parsedItems]);
        setSelectedId(parsedItems[0].id);
      }
    },
    [autoStrip, options]
  );

  // Global clipboard paste support (Ctrl+V / Cmd+V)
  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        void ingestFiles(files);
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [ingestFiles]);

  const handleLoadSample = useCallback(
    async (presetId: SamplePreset['id']) => {
      const preset = SAMPLE_PRESETS.find((p) => p.id === presetId);
      const file = await generateSampleFile(presetId);
      await ingestFiles([file], {
        isSample: true,
        sampleLabel: preset?.label ?? 'Sample',
      });
    },
    [ingestFiles]
  );

  const handleChangeOptions = useCallback((nextOptions: ScrubOptions) => {
    setOptions(nextOptions);
    // Re-evaluate segment actions with updated options
    setImages((prev) =>
      prev.map((img) => ({
        ...img,
        analysis: analyzeImageBytes(
          img.originalBytes,
          img.analysis.width,
          img.analysis.height,
          nextOptions
        ),
      }))
    );
  }, []);

  const handleScrubOne = useCallback(
    (id: string) => {
      setImages((prev) =>
        prev.map((img) => {
          if (img.id !== id) return img;
          const targetBytes = img.isEdited && img.scrubbed ? img.scrubbed.cleanedBytes : img.originalBytes;
          const targetW = img.isEdited && img.scrubbed ? img.scrubbed.verification.width : img.analysis.width;
          const targetH = img.isEdited && img.scrubbed ? img.scrubbed.verification.height : img.analysis.height;
          if (img.scrubbed?.cleanedUrl) {
            URL.revokeObjectURL(img.scrubbed.cleanedUrl);
          }
          const scrubbed = scrubAiMetadata(targetBytes, targetW, targetH, options);
          return {
            ...img,
            scrubbed,
            status: 'cleaned',
          };
        })
      );
    },
    [options]
  );

  const handleScrubAll = useCallback(() => {
    setImages((prev) =>
      prev.map((img) => {
        const targetBytes = img.isEdited && img.scrubbed ? img.scrubbed.cleanedBytes : img.originalBytes;
        const targetW = img.isEdited && img.scrubbed ? img.scrubbed.verification.width : img.analysis.width;
        const targetH = img.isEdited && img.scrubbed ? img.scrubbed.verification.height : img.analysis.height;
        if (img.scrubbed?.cleanedUrl) {
          URL.revokeObjectURL(img.scrubbed.cleanedUrl);
        }
        const scrubbed = scrubAiMetadata(targetBytes, targetW, targetH, options);
        return {
          ...img,
          scrubbed,
          status: 'cleaned',
        };
      })
    );
  }, [options]);

  const handleApplyEdit = useCallback(
    async (id: string, blob: Blob, fileName: string, width: number, height: number) => {
      const buffer = await blob.arrayBuffer();
      const cleanedBytes = new Uint8Array(buffer);
      const cleanedUrl = URL.createObjectURL(blob);
      const verification = analyzeImageBytes(cleanedBytes, width, height, options);

      setImages((prev) =>
        prev.map((img) => {
          if (img.id !== id) return img;
          if (img.scrubbed?.cleanedUrl) {
            URL.revokeObjectURL(img.scrubbed.cleanedUrl);
          }
          return {
            ...img,
            fileName,
            isEdited: true,
            scrubbed: {
              cleanedBytes,
              cleanedBlob: blob,
              cleanedUrl,
              cleanedSize: cleanedBytes.length,
              bytesRemoved: Math.max(0, img.originalBytes.length - cleanedBytes.length),
              removedCount: img.analysis.aiFindings.length,
              verification,
            },
            status: 'cleaned',
          };
        })
      );
    },
    [options]
  );

  const handleRemoveImage = useCallback(
    (id: string) => {
      setImages((prev) => {
        const target = prev.find((i) => i.id === id);
        if (target) {
          URL.revokeObjectURL(target.previewUrl);
          if (target.scrubbed?.cleanedUrl) {
            URL.revokeObjectURL(target.scrubbed.cleanedUrl);
          }
        }
        const remaining = prev.filter((i) => i.id !== id);
        if (selectedId === id) {
          setSelectedId(remaining[0]?.id ?? '');
        }
        return remaining;
      });
    },
    [selectedId]
  );

  const handleClearAll = useCallback(() => {
    images.forEach((img) => {
      URL.revokeObjectURL(img.previewUrl);
      if (img.scrubbed?.cleanedUrl) {
        URL.revokeObjectURL(img.scrubbed.cleanedUrl);
      }
    });
    setImages([]);
    setSelectedId('');
    setRejectedMessage(null);
  }, [images]);

  const handleTriggerNativeInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      setIsInstalled(true);
    }
    setDeferredPrompt(null);
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#09090B]">
      <Header
        onOpenInstallModal={() => setInstallModalOpen(true)}
        hasNativeInstallPrompt={deferredPrompt !== null && !isInstalled}
        theme={theme}
        onToggleTheme={handleToggleTheme}
      />

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6 sm:pt-12">
        {/* Compact Authoritative Hero */}
        <section className="mb-8 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight text-zinc-950 sm:text-4xl">
            Strip AI tags. Keep your camera.
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-zinc-600 sm:text-base">
            Surgically deletes <span className="font-medium text-zinc-900">C2PA</span>,{' '}
            <span className="font-medium text-zinc-900">IPTC DigitalSourceType</span>, and generative edit metadata
            from your photos—so enhanced shots don&apos;t get unfairly flagged as &ldquo;AI Info&rdquo; on Instagram.
            Authentic camera EXIF and pixels stay 100% untouched.
          </p>
        </section>

        {/* Primary Utility: Either DropZone (Empty State) or Precision Workspace */}
        {images.length === 0 ? (
          <DropZone
            onFilesSelected={(files) => void ingestFiles(files)}
            onLoadSample={handleLoadSample}
            rejectedMessage={rejectedMessage}
            onClearRejected={() => setRejectedMessage(null)}
          />
        ) : (
          <div className="space-y-4">
            {rejectedMessage && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <span>{rejectedMessage}</span>
                <button
                  type="button"
                  onClick={() => setRejectedMessage(null)}
                  className="shrink-0 font-semibold underline"
                >
                  Dismiss
                </button>
              </div>
            )}

            <Workspace
              images={images}
              selectedId={selectedId}
              options={options}
              autoStrip={autoStrip}
              onToggleAutoStrip={handleToggleAutoStrip}
              onSelectImage={setSelectedId}
              onAddFiles={(files) => void ingestFiles(files)}
              onRemoveImage={handleRemoveImage}
              onClearAll={handleClearAll}
              onChangeOptions={handleChangeOptions}
              onScrubOne={handleScrubOne}
              onScrubAll={handleScrubAll}
              onApplyEdit={handleApplyEdit}
            />
          </div>
        )}

        {/* Concise Technical Explainer */}
        <InfoStrip />
      </main>

      <footer className="border-t border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-zinc-500 sm:flex-row sm:px-6">
          <div className="text-center sm:text-left">
            <p>
              <strong className="font-semibold text-zinc-800">PureMeta</strong> — Free, client-side surgical AI metadata
              scrubber for still photography.
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">
              Built by creators who care about privacy, authentic photography, and keeping your camera EXIF intact.
            </p>
          </div>
          <p className="font-mono text-[11px] text-zinc-400">
            Zero uploads · Zero quality loss · Images only
          </p>
        </div>
      </footer>

      <InstallAppModal
        isOpen={installModalOpen}
        onClose={() => setInstallModalOpen(false)}
        canPromptInstall={deferredPrompt !== null}
        onTriggerInstall={handleTriggerNativeInstall}
        isInstalled={isInstalled}
      />
      <Analytics />
      <SpeedInsights />
    </div>
  );
}

export default App;
