import React from 'react';
import type { PageDesignThemeOption } from '../shared/pyramideLogic';

interface PageThemeAnimatedOverlayProps {
  theme?: PageDesignThemeOption;
  compact?: boolean;
}

/**
 * Calque d'animation dynamique pour les 14 Styles de Thème des Pages Artistes & Organisateurs.
 * Applique des mouvements fluides (vagues, braises, éclats de vitesse, particules flottantes).
 */
export const PageThemeAnimatedOverlay: React.FC<PageThemeAnimatedOverlayProps> = ({
  theme,
  compact = false,
}) => {
  if (!theme) {
    return (
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div
          className="absolute -inset-6 bg-gradient-to-r from-white/0 via-white/15 to-white/0 pyr-speed-streak"
        />
      </div>
    );
  }

  const [p1, p2, p3] = theme.particles;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Ambient sweeping light or glow matching the theme motion variant */}
      {theme.motionVariant === 'speed' || theme.motionVariant === 'neon' ? (
        <div
          className="absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/25 to-transparent pyr-speed-streak"
        />
      ) : (
        <div
          className="absolute -inset-4 pyr-ember-pulse"
          style={{
            background: `radial-gradient(circle at 75% 28%, ${theme.accentColor}44 0%, transparent 55%)`,
          }}
        />
      )}

      {/* Drifting animated motif symbols */}
      <span
        className={`absolute ${compact ? 'top-1.5 right-3 text-xs' : 'top-3 right-8 text-lg sm:text-xl'} pyr-float-1`}
      >
        {p1}
      </span>
      <span
        className={`absolute ${compact ? 'bottom-1.5 right-10 text-xs' : 'top-10 right-24 text-base sm:text-lg'} pyr-float-2`}
      >
        {p2}
      </span>
      {!compact && (
        <span className="absolute bottom-8 right-14 text-sm sm:text-base pyr-float-3">
          {p3}
        </span>
      )}
    </div>
  );
};
