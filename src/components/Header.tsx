import React, { useState } from 'react';
import { ShieldCheck, Smartphone, Lock, X, Sun, Moon } from 'lucide-react';

interface HeaderProps {
  onOpenInstallModal: () => void;
  hasNativeInstallPrompt: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  onOpenInstallModal,
  hasNativeInstallPrompt,
  theme,
  onToggleTheme,
}) => {
  const [showPrivacyInfo, setShowPrivacyInfo] = useState(false);
  const isDark = theme === 'dark';

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-950 shadow-xs">
            <svg viewBox="0 0 36 36" className="h-5 w-5" fill="none" aria-hidden="true">
              <circle cx="18" cy="18" r="10.5" stroke="#FFFFFF" strokeWidth="2.4" />
              <circle cx="18" cy="18" r="4.5" stroke="#3B82F6" strokeWidth="2.2" />
              <path d="M9.5 26.5L26.5 9.5" stroke="#10B981" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="text-base font-semibold tracking-tight text-zinc-950">PureMeta</span>
            <span className="hidden rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-zinc-500 sm:inline-block">
              Images Only · Free
            </span>
          </div>
        </div>

        {/* Right Utility Actions */}
        <div className="flex items-center gap-2 sm:gap-3">
          {/* Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-700 shadow-2xs transition hover:bg-zinc-50 hover:text-zinc-950"
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {isDark ? (
              <Sun className="h-4 w-4 text-amber-400" />
            ) : (
              <Moon className="h-4 w-4 text-indigo-600" />
            )}
          </button>

          {/* Privacy Badge */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowPrivacyInfo((v) => !v)}
              className="flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100/70"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-600" />
              </span>
              <span className="hidden sm:inline">100% On-Device · Zero Upload</span>
              <span className="sm:hidden">Privacy</span>
            </button>

            {showPrivacyInfo && (
              <div className="absolute right-0 mt-2 w-72 rounded-xl border border-zinc-200 bg-white p-4 shadow-lg sm:w-80">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-zinc-900">
                    <Lock className="h-3.5 w-3.5 text-emerald-600" />
                    How your files are handled
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPrivacyInfo(false)}
                    className="rounded p-0.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600"
                    aria-label="Close privacy note"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-zinc-600">
                  Every byte of JPEG, PNG, and WebP metadata parsing happens locally in your
                  browser&apos;s memory using JavaScript typed arrays. Your photos never leave your phone
                  or computer—even in Airplane Mode.
                </p>
                <div className="mt-3 flex items-center gap-1.5 rounded-lg bg-zinc-50 px-2.5 py-1.5 font-mono text-[11px] text-zinc-600">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span>0 network requests · 0 tracking</span>
                </div>
              </div>
            )}
          </div>

          {/* Install Mobile App (PWA) */}
          <button
            type="button"
            onClick={onOpenInstallModal}
            className="flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 shadow-2xs transition hover:border-zinc-300 hover:bg-zinc-50"
          >
            <Smartphone className="h-3.5 w-3.5 text-blue-600" />
            <span className="hidden sm:inline">
              {hasNativeInstallPrompt ? 'Install Free App' : 'Mobile App'}
            </span>
            <span className="sm:hidden">App</span>
          </button>
        </div>
      </div>
    </header>
  );
};
