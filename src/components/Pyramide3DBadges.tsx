import React from 'react';
import type { DisplayCurrencyCode } from '../shared/pyramideLogic';
import type { DiscCertificationRecord } from '../types/pyramide';

/**
 * Logo officiel Google "G" multicolore — strictement statique (aucune rotation).
 */
export const GoogleOfficialLogo: React.FC<{ size?: number; className?: string }> = ({
  size = 20,
  className = '',
}) => (
  <span
    className={`inline-flex shrink-0 items-center justify-center rounded-full bg-white shadow-sm ${className}`}
    style={{ width: size + 4, height: size + 4, padding: 2 }}
    aria-label="Google"
  >
    <svg
      viewBox="0 0 48 48"
      width={size}
      height={size}
      role="img"
      aria-hidden="true"
      className="block"
    >
      <path
        fill="#EA4335"
        d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
      />
      <path
        fill="#4285F4"
        d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
      />
      <path
        fill="#FBBC05"
        d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
      />
      <path
        fill="#34A853"
        d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
      />
    </svg>
  </span>
);

/**
 * Pièce de devise métallique statique (XOF / FCFA, GHS, NGN, GNF) — sans rotation.
 */
export const Currency3DCoin: React.FC<{
  code: DisplayCurrencyCode;
  size?: number;
}> = ({ code, size = 22 }) => {
  const palette: Record<
    DisplayCurrencyCode,
    { bg: string; border: string; text: string; glyph: string }
  > = {
    XOF: {
      bg: 'radial-gradient(circle at 30% 25%, #FFE88A 0%, #F59E0B 48%, #92400E 100%)',
      border: '#FDE68A',
      text: '#451A03',
      glyph: 'F',
    },
    GHS: {
      bg: 'radial-gradient(circle at 30% 25%, #A7F3D0 0%, #10B981 52%, #064E3B 100%)',
      border: '#6EE7B7',
      text: '#022C22',
      glyph: '₵',
    },
    NGN: {
      bg: 'radial-gradient(circle at 30% 25%, #BAE6FD 0%, #0EA5E9 52%, #0C4A6E 100%)',
      border: '#7DD3FC',
      text: '#082F49',
      glyph: '₦',
    },
    GNF: {
      bg: 'radial-gradient(circle at 30% 25%, #FECACA 0%, #F97316 52%, #7C2D12 100%)',
      border: '#FDBA74',
      text: '#431407',
      glyph: 'G',
    },
  };

  const p = palette[code] || palette.XOF;
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full font-extrabold select-none"
      style={{
        width: size,
        height: size,
        background: p.bg,
        border: `1.5px solid ${p.border}`,
        color: p.text,
        fontSize: Math.max(9, Math.round(size * 0.48)),
        boxShadow:
          'inset 0 2px 3px rgba(255,255,255,0.55), inset 0 -2px 3px rgba(0,0,0,0.35), 0 2px 5px rgba(0,0,0,0.25)',
      }}
    >
      {p.glyph}
    </span>
  );
};

/**
 * Médaillon 3D tournant de Certification Disc (Or, Platine, Diamant) — réservé à la vitrine.
 */
export const Disc3DMedallion: React.FC<{
  tier: DiscCertificationRecord['tier'];
  size?: number;
}> = ({ tier, size = 48 }) => {
  const styles: Record<
    DiscCertificationRecord['tier'],
    { disc: string; rim: string; core: string; glow: string; label: string }
  > = {
    or: {
      disc: 'conic-gradient(from 0deg, #92400E, #FCD34D, #FEF3C7, #F59E0B, #B45309, #FDE68A, #92400E)',
      rim: '#FDE68A',
      core: 'radial-gradient(circle at 35% 30%, #FEF9C3 0%, #D97706 70%, #78350F 100%)',
      glow: '0 6px 18px rgba(245,158,11,0.5)',
      label: 'OR',
    },
    platine: {
      disc: 'conic-gradient(from 0deg, #475569, #F8FAFC, #CBD5E1, #E2E8F0, #64748B, #FFFFFF, #475569)',
      rim: '#E2E8F0',
      core: 'radial-gradient(circle at 35% 30%, #FFFFFF 0%, #94A3B8 68%, #334155 100%)',
      glow: '0 6px 18px rgba(148,163,184,0.55)',
      label: 'PT',
    },
    diamant: {
      disc: 'conic-gradient(from 0deg, #0284C7, #E0F2FE, #67E8F9, #C4B5FD, #FFFFFF, #38BDF8, #0284C7)',
      rim: '#BAE6FD',
      core: 'radial-gradient(circle at 35% 30%, #FFFFFF 0%, #38BDF8 60%, #1E3A8A 100%)',
      glow: '0 6px 22px rgba(56,189,248,0.65)',
      label: 'DM',
    },
  };

  const s = styles[tier] || styles.or;
  const centerSize = Math.round(size * 0.34);

  return (
    <span
      aria-label={`Disque ${s.label} 3D`}
      className="pyr-disc-3d-spin relative inline-flex shrink-0 items-center justify-center rounded-full"
      style={{
        width: size,
        height: size,
        background: s.disc,
        border: `2px solid ${s.rim}`,
        boxShadow: `${s.glow}, inset 0 2px 6px rgba(255,255,255,0.65), inset 0 -3px 6px rgba(0,0,0,0.4)`,
      }}
    >
      <span
        className="absolute rounded-full border border-white/40"
        style={{ width: Math.round(size * 0.72), height: Math.round(size * 0.72) }}
      />
      <span
        className="relative flex items-center justify-center rounded-full border border-white/70 font-black text-white shadow-inner"
        style={{
          width: centerSize,
          height: centerSize,
          background: s.core,
          fontSize: Math.max(7, Math.round(size * 0.16)),
          textShadow: '0 1px 2px rgba(0,0,0,0.55)',
        }}
      >
        {s.label}
      </span>
    </span>
  );
};
