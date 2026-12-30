import React from 'react';
import { Lock, RefreshCw, WifiOff } from 'lucide-react';
import { PyramideLogo } from './PyramideLogo';

interface OfflineGateCardProps {
  sectionLabel: string;
  description: string;
  onOpenGalerie?: () => void;
  onRetry?: () => void;
  showLogo?: boolean;
  appName?: string;
}

export const OfflineGateCard: React.FC<OfflineGateCardProps> = ({
  sectionLabel,
  description,
  onOpenGalerie,
  onRetry,
  showLogo = false,
  appName = 'Pyramide',
}) => {
  return (
    <div className="rounded-2xl border border-amber-500/35 bg-white dark:bg-stone-900 p-8 sm:p-10 text-center space-y-5 shadow-sm">
      <div className="flex flex-col items-center gap-3">
        {showLogo && <PyramideLogo size={56} appName={appName} />}
        <div className="w-12 h-12 rounded-2xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-600 dark:text-amber-400">
          <WifiOff className="w-6 h-6" />
        </div>
      </div>

      <div className="space-y-1.5 max-w-md mx-auto">
        <p className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
          Connexion Internet requise
        </p>
        <h2 className="font-display text-xl sm:text-2xl font-extrabold text-stone-900 dark:text-stone-100">
          {sectionLabel}
        </h2>
        <p className="text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
          {description}
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
        {onOpenGalerie && (
          <button
            type="button"
            onClick={onOpenGalerie}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs sm:text-sm font-bold hover:bg-[#e55c00] transition-colors shadow-sm"
          >
            <Lock className="w-4 h-4" />
            <span>Ouvrir ma Galerie PY (Hors-ligne)</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (onRetry) onRetry();
            else window.location.reload();
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs sm:text-sm font-semibold text-stone-700 dark:text-stone-200 hover:border-[#FF6600] hover:text-[#FF6600] transition-colors"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Réessayer</span>
        </button>
      </div>
    </div>
  );
};
