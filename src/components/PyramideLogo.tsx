import React, { useEffect, useMemo, useState } from 'react';
import { isSafeMediaOrWebUrl } from '../lib/cyberShield';

export const VERIFIED_LOGO_CACHE_KEY = 'pyramide_verified_logo_url_v1';
const STATIC_FALLBACK_LOGO = '/pwa-192x192.png';

interface PyramideLogoProps {
  size?: number;
  className?: string;
  logoUrl?: string;
  primaryColor?: string;
  secondaryColor?: string;
  appName?: string;
  /** Anime uniquement la pyramide 3D à l'intérieur du carré fixe (réservé à l'Accueil). */
  animate3D?: boolean;
  /** Affiche les feux d'artifice autour du logo animé (réservé à l'Accueil). */
  showFireworks?: boolean;
}

const FIREWORK_SPARKS: Array<{
  angle: string;
  delay: string;
  dur: string;
  color: string;
  sizeFactor: number;
  distFactor: number;
}> = [
  { angle: '0deg', delay: '0s', dur: '1.8s', color: '#FFD700', sizeFactor: 0.095, distFactor: 0.78 },
  { angle: '45deg', delay: '0.28s', dur: '2.0s', color: '#FF6600', sizeFactor: 0.085, distFactor: 0.85 },
  { angle: '90deg', delay: '0.56s', dur: '1.75s', color: '#4ADE80', sizeFactor: 0.09, distFactor: 0.8 },
  { angle: '135deg', delay: '0.84s', dur: '2.1s', color: '#FFF099', sizeFactor: 0.08, distFactor: 0.86 },
  { angle: '180deg', delay: '1.12s', dur: '1.85s', color: '#FF8533', sizeFactor: 0.09, distFactor: 0.78 },
  { angle: '225deg', delay: '1.4s', dur: '2.05s', color: '#38BDF8', sizeFactor: 0.085, distFactor: 0.82 },
  { angle: '270deg', delay: '0.42s', dur: '1.9s', color: '#FACC15', sizeFactor: 0.088, distFactor: 0.84 },
  { angle: '315deg', delay: '0.96s', dur: '1.95s', color: '#22C55E', sizeFactor: 0.08, distFactor: 0.76 },
];

function readCachedLogoUrl(): string {
  try {
    if (typeof window === 'undefined') return '';
    const cached = (window.localStorage.getItem(VERIFIED_LOGO_CACHE_KEY) || '').trim();
    return cached && isSafeMediaOrWebUrl(cached) ? cached : '';
  } catch {
    return '';
  }
}

function writeCachedLogoUrl(url: string): void {
  try {
    if (typeof window === 'undefined') return;
    if (url && isSafeMediaOrWebUrl(url)) {
      window.localStorage.setItem(VERIFIED_LOGO_CACHE_KEY, url);
    } else {
      window.localStorage.removeItem(VERIFIED_LOGO_CACHE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Pyramide 3D interne (qui tourne seule à l'intérieur du carré fixe).
 */
const SpinningInnerPyramid: React.FC<{ size: number; primaryColor: string }> = ({
  size,
  primaryColor,
}) => {
  const inner = Math.round(size * 0.68);
  return (
    <span
      aria-hidden="true"
      className="pyr-inner-pyramid-spin relative inline-flex items-center justify-center"
      style={{ width: inner, height: inner }}
    >
      <svg
        viewBox="0 0 100 100"
        width={inner}
        height={inner}
        className="drop-shadow-[0_4px_10px_rgba(255,102,0,0.45)]"
      >
        <defs>
          <linearGradient id="pyrFaceLeft" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#FFE88A" />
            <stop offset="52%" stopColor={primaryColor || '#FF6600'} />
            <stop offset="100%" stopColor="#7C2D12" />
          </linearGradient>
          <linearGradient id="pyrFaceRight" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#4ADE80" />
            <stop offset="55%" stopColor="#15803D" />
            <stop offset="100%" stopColor="#052E16" />
          </linearGradient>
          <linearGradient id="pyrCap" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#FFFBEB" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
        </defs>
        {/* Face gauche illuminée */}
        <polygon points="50,8 10,82 50,92" fill="url(#pyrFaceLeft)" />
        {/* Face droite ombrée */}
        <polygon points="50,8 90,82 50,92" fill="url(#pyrFaceRight)" />
        {/* Arête centrale lumineuse */}
        <line x1="50" y1="8" x2="50" y2="92" stroke="#FFFBEB" strokeWidth="2.2" strokeOpacity="0.85" />
        {/* Pointe dorée */}
        <polygon points="50,8 37,32 50,36 63,32" fill="url(#pyrCap)" opacity="0.92" />
        {/* Lignes horizontales de pyramide */}
        <line x1="28" y1="50" x2="50" y2="56" stroke="#FEF3C7" strokeWidth="1.4" strokeOpacity="0.6" />
        <line x1="50" y1="56" x2="72" y2="50" stroke="#BBF7D0" strokeWidth="1.4" strokeOpacity="0.55" />
        <line x1="19" y1="67" x2="50" y2="75" stroke="#FEF3C7" strokeWidth="1.4" strokeOpacity="0.5" />
        <line x1="50" y1="75" x2="81" y2="67" stroke="#BBF7D0" strokeWidth="1.4" strokeOpacity="0.45" />
        {/* Contour fin */}
        <polygon
          points="50,8 90,82 50,92 10,82"
          fill="none"
          stroke="#FDE68A"
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
};

/**
 * Logo officiel Pyramide :
 * - Par défaut (header, Boutique, Galerie, Pages, etc.), le logo reste totalement fixe.
 * - Avec `animate3D` (uniquement sur le héros de la page d'accueil), le carré extérieur reste fixe
 *   et SEULE la pyramide à l'intérieur effectue une rotation 3D continue.
 */
export const PyramideLogo: React.FC<PyramideLogoProps> = ({
  size = 40,
  className = '',
  logoUrl,
  primaryColor = '#FF6600',
  appName = 'Pyramide',
  animate3D = false,
  showFireworks = false,
}) => {
  const radius = size >= 64 ? 'rounded-2xl' : 'rounded-xl';

  const propUrl = useMemo(() => {
    const trimmed = typeof logoUrl === 'string' ? logoUrl.trim() : '';
    return trimmed && isSafeMediaOrWebUrl(trimmed) ? trimmed : '';
  }, [logoUrl]);

  const [cachedUrl, setCachedUrl] = useState<string>(() => readCachedLogoUrl());
  const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (propUrl) {
      setCachedUrl(propUrl);
      writeCachedLogoUrl(propUrl);
      setFailedUrls((prev) => {
        if (!prev[propUrl]) return prev;
        const next = { ...prev };
        delete next[propUrl];
        return next;
      });
    } else if (logoUrl === '') {
      setCachedUrl(readCachedLogoUrl());
    }
  }, [propUrl, logoUrl]);

  const activeSrc = useMemo(() => {
    if (propUrl && !failedUrls[propUrl]) return propUrl;
    if (cachedUrl && cachedUrl !== propUrl && !failedUrls[cachedUrl]) return cachedUrl;
    return STATIC_FALLBACK_LOGO;
  }, [propUrl, cachedUrl, failedUrls]);

  return (
    <span
      style={{
        width: size,
        height: size,
        minWidth: size,
        minHeight: size,
      }}
      className={`relative inline-flex items-center justify-center shrink-0 overflow-visible select-none ${radius} ${className}`}
    >
      {showFireworks && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
          {FIREWORK_SPARKS.map((spark, idx) => {
            const dotSize = Math.max(2.5, Math.min(5.5, size * spark.sizeFactor));
            const dist = Math.max(14, Math.round(size * spark.distFactor));
            return (
              <span
                key={idx}
                className="pyr-logo-firework-spark"
                style={
                  {
                    '--fw-angle': spark.angle,
                    '--fw-delay': spark.delay,
                    '--fw-dur': spark.dur,
                    '--fw-size': `${dotSize}px`,
                    '--fw-dist': `${dist}px`,
                    backgroundColor: spark.color,
                    boxShadow: `0 0 ${Math.max(4, dotSize * 1.8)}px ${spark.color}`,
                  } as React.CSSProperties
                }
              />
            );
          })}
        </span>
      )}

      {animate3D && (
        <span
          aria-hidden="true"
          className={`pyr-logo-glow-ring ${radius}`}
          style={{
            boxShadow: `0 0 ${Math.max(10, Math.round(size * 0.3))}px ${primaryColor}66`,
          }}
        />
      )}

      {/* Le carré extérieur du logo reste toujours FIXE */}
      <span
        style={{
          width: size,
          height: size,
          borderColor: `${primaryColor}CC`,
          boxShadow: animate3D
            ? `0 6px 18px rgba(0,0,0,0.4), inset 0 0 18px rgba(0,0,0,0.55)`
            : `0 3px 10px rgba(0,0,0,0.28)`,
          background: animate3D
            ? 'radial-gradient(circle at 50% 42%, #3B2316 0%, #1A100C 72%, #0C0705 100%)'
            : '#1a100c',
        }}
        className={`relative inline-flex items-center justify-center overflow-hidden border ${radius}`}
      >
        {animate3D ? (
          <>
            {/* Fond discret conservant l'empreinte du logo officiel */}
            <img
              src={activeSrc}
              alt={`Logo ${appName}`}
              width={size}
              height={size}
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={() => {
                if (activeSrc && activeSrc !== STATIC_FALLBACK_LOGO) {
                  writeCachedLogoUrl(activeSrc);
                }
              }}
              onError={() => {
                if (activeSrc !== STATIC_FALLBACK_LOGO) {
                  setFailedUrls((prev) => ({ ...prev, [activeSrc]: true }));
                }
              }}
              className="absolute inset-0 w-full h-full object-cover opacity-20 blur-[1px] select-none pointer-events-none"
              draggable={false}
            />
            {/* Seule la pyramide intérieure effectue la rotation */}
            <SpinningInnerPyramid size={size} primaryColor={primaryColor} />
          </>
        ) : (
          <img
            src={activeSrc}
            alt={`Logo ${appName}`}
            width={size}
            height={size}
            loading="eager"
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => {
              if (activeSrc && activeSrc !== STATIC_FALLBACK_LOGO) {
                writeCachedLogoUrl(activeSrc);
              }
            }}
            onError={() => {
              if (activeSrc !== STATIC_FALLBACK_LOGO) {
                setFailedUrls((prev) => ({ ...prev, [activeSrc]: true }));
              }
            }}
            className="block w-full h-full object-cover select-none"
            draggable={false}
          />
        )}
      </span>
    </span>
  );
};
