import React from 'react';
import { X, Smartphone, Download, Share, PlusSquare, CheckCircle2, WifiOff } from 'lucide-react';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  canPromptInstall: boolean;
  onTriggerInstall: () => Promise<void>;
  isInstalled: boolean;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  isOpen,
  onClose,
  canPromptInstall,
  onTriggerInstall,
  isInstalled,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-950 text-white">
              <Smartphone className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-zinc-950">PureMeta Mobile App</h3>
              <p className="text-[11px] text-zinc-500">100% Free · Installable iOS &amp; Android PWA</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {isInstalled ? (
            <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span>PureMeta is already installed on your device and ready for offline scrubbing.</span>
            </div>
          ) : canPromptInstall ? (
            <button
              type="button"
              onClick={onTriggerInstall}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700"
            >
              <Download className="h-4 w-4" />
              Install PureMeta App Now
            </button>
          ) : null}

          <div className="space-y-3">
            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                iPhone / iPad (Safari)
              </p>
              <ol className="mt-2 space-y-1.5 text-xs text-zinc-700">
                <li className="flex items-center gap-2">
                  <Share className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                  <span>
                    1. Tap the <strong>Share</strong> icon in Safari&apos;s bottom toolbar.
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <PlusSquare className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                  <span>
                    2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  </span>
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>3. Launch PureMeta anytime before posting to Instagram.</span>
                </li>
              </ol>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50/70 p-3.5">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Android (Chrome / Edge / Brave)
              </p>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-700">
                Tap the browser menu (<span className="font-mono font-semibold">⋮</span>) and choose{' '}
                <strong>Install app</strong> or <strong>Add to Home screen</strong>. Use the built-in{' '}
                <strong>Share</strong> button after cleaning to send directly to Instagram or your gallery.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-lg bg-zinc-100/80 px-3 py-2 text-[11px] text-zinc-600">
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
            <span>Works completely offline with zero ads, zero accounts, and zero subscriptions.</span>
          </div>
        </div>
      </div>
    </div>
  );
};
