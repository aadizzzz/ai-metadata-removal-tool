import { useCallback, useEffect, useState, useRef } from 'react';
import { inspect, transform, release, unpack, limit } from './utils/client';
import { eligible } from './utils/pipeline';
import { Header } from './components/Header';
import { DropZone } from './components/DropZone';
import { Workspace } from './components/Workspace';
import { InfoStrip } from './components/InfoStrip';
import { InstallAppModal } from './components/InstallAppModal';
import { ManagedImage, ScrubOptions } from './types/metadata';
import { DEFAULT_SCRUB_OPTIONS } from './utils/aiMetadataScrubber';
import { generateSampleFile, SamplePreset } from './utils/sampleImageBuilder';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function App() {
  const [images, setImages] = useState<ManagedImage[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [options, setOptions] = useState<ScrubOptions>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem('puremeta-options') || 'null');
      if (saved && Object.keys(DEFAULT_SCRUB_OPTIONS).every((k) => typeof saved[k] === 'boolean'))
        return saved;
    } catch {
      /* unavailable storage */
    }
    return DEFAULT_SCRUB_OPTIONS;
  });
  useEffect(() => {
    try {
      localStorage.setItem('puremeta-options', JSON.stringify(options));
    } catch {
      /* unavailable storage */
    }
  }, [options]);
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

  const lock = useRef<AbortController | null>(null);
  const [progress, setProgress] = useState('');
  async function task(fn: (signal: AbortSignal, errors: string[]) => Promise<void>) {
    if (lock.current) return;
    const controller = new AbortController();
    lock.current = controller;
    setProgress('Preparing�');
    setRejectedMessage(null);
    const errors: string[] = [];
    try {
      await fn(controller.signal, errors);
    } catch (e) {
      errors.push(String(e));
    } finally {
      if (controller.signal.aborted) errors.push('Cancelled. Completed items remain available.');
      setRejectedMessage(errors.join(' ') || null);
      lock.current = null;
      setProgress('');
    }
  }
  async function ingestFiles(files: File[], source = 'Files or drop') {
    await task(async (signal, errors) => {
      let used = images.reduce((n, i) => n + i.originalFile.size, 0),
        count = images.length;
      for (const input of files) {
        if (signal.aborted) break;
        try {
          setProgress('Opening ' + input.name);
          for await (const file of unpack(input, signal)) {
            signal.throwIfAborted();
            if (used + file.size > limit || count >= 100)
              throw Error('Queue limit is 96 MiB or 100 images. Export and clear the queue first.');
            setProgress('Inspecting ' + (count + 1) + ' � ' + file.name);
            try {
              let item = await inspect(file, file === input ? source : 'ZIP', options, signal);
              if (autoStrip && eligible(item, options))
                try {
                  item = await transform(item, 'strip', options, signal);
                } catch (e) {
                  errors.push(file.name + ' auto removal failed. ' + e);
                }
              if (signal.aborted) {
                release(item);
                break;
              }
              used += file.size;
              count++;
              setImages((prev) => [...prev, item]);
              setSelectedId(item.id);
            } catch (e) {
              errors.push(file.name + ' � ' + e);
            }
          }
        } catch (e) {
          errors.push(input.name + ' � ' + e);
        }
      }
    });
  }
  useEffect(() => {
    const paste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []);
      if (files.length) void ingestFiles(files, 'Clipboard');
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  });
  async function processItems(items: ManagedImage[], mode: 'strip' | 'edit' | 'privacy', blob?: Blob) {
    await task(async (signal, errors) => {
      for (const i of items) {
        if (signal.aborted) break;
        setProgress('Processing ' + i.fileName);
        try {
          const next = await transform(i, mode, options, signal, blob);
          if (i.scrubbed) URL.revokeObjectURL(i.scrubbed.cleanedUrl);
          setImages((prev) => prev.map((x) => (x.id === i.id ? next : x)));
        } catch (e) {
          errors.push(i.fileName + ' � Output unchanged. ' + e);
        }
      }
    });
  }
  function remove(id?: string) {
    images.filter((i) => !id || i.id === id).forEach(release);
    const remaining = id ? images.filter((i) => i.id !== id) : [];
    setImages(remaining);
    setSelectedId(remaining.find((i) => i.id === selectedId)?.id ?? remaining[0]?.id ?? '');
    setRejectedMessage(null);
  }
  async function handleLoadSample(id: SamplePreset['id']) {
    try {
      await ingestFiles([await generateSampleFile(id)], 'Synthetic sample');
    } catch (e) {
      setRejectedMessage(String(e));
    }
  }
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
            AI Metadata Remover
          </h1>
          <p className="mt-2 text-zinc-600">
            Inspect image metadata and remove selected fields on this device. Keep the original for
            comparison. Metadata alone cannot establish how a photo was made or predict a platform label.
          </p>
        </section>
        {progress && (
          <div role="status" className="mb-4 break-all">
            {progress}{' '}
            <button className="underline" onClick={() => lock.current?.abort()}>
              Cancel
            </button>
          </div>
        )}
        <fieldset disabled={!!progress} className="min-w-0">
          {!images.length && (
            <label className="mb-4 flex gap-2 text-sm">
              <input type="checkbox" checked={autoStrip} onChange={handleToggleAutoStrip} />
              Automatic removal on import � turn off to compare originals
            </label>
          )}
          <div className="mb-4 flex flex-wrap gap-2">
            {['Browse files', 'Photo library', 'Import ZIP'].map((label, n) => (
              <label key={label} className="pm-button cursor-pointer focus-within:ring">
                {label}
                <input
                  className="sr-only"
                  type="file"
                  multiple
                  accept={['', 'image/*', '.zip,application/zip'][n]}
                  onChange={(e) => {
                    void ingestFiles(Array.from(e.target.files ?? []), label);
                    e.target.value = '';
                  }}
                />
              </label>
            ))}
          </div>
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
                onRemoveImage={remove}
                onClearAll={() => remove()}
                onChangeOptions={setOptions}
                onProcess={processItems}
              />
            </div>
          )}
        </fieldset>
        \n {/* Concise Technical Explainer */}
        <InfoStrip />
      </main>

      <footer className="border-t border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-5 text-xs text-zinc-500 sm:flex-row sm:px-6">
          <div className="text-center sm:text-left">
            <p>
              <strong className="font-semibold text-zinc-800">PureMeta</strong> — Free, client-side
              surgical AI metadata scrubber for still photography.
            </p>
            <p className="mt-1 text-[11px] text-zinc-400">Review each export before sharing.</p>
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
    </div>
  );
}

export default App;
