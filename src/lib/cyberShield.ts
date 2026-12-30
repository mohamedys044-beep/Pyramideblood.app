/**
 * PYRAMIDE CYBER-SHIELD (Algorithme de Cybersécurité & Anti-Piratage Professionnel)
 *
 * 1. Intégrité cryptographique SHA-256 des Conditions d'Utilisation et des transactions
 * 2. Empreinte matérielle navigateur (non-PII) pour le verrouillage DRM des œuvres
 * 3. Pare-feu applicatif côté client contre injections XSS, opérateurs NoSQL ($), et URLs dangereuses
 * 4. Scellement déterministe des paniers et répartitions (Label & Indépendant, -1,5% frais d'agrégation chez la production)
 */

import type { PlatformConfig } from '../types/pyramide';

export interface SecurityAuditCheck {
  id: string;
  label: string;
  active: boolean;
  detail: string;
}

export interface SecurityPostureReport {
  score: number;
  level: 'FORTERESSE' | 'RENFORCÉ' | 'STANDARD';
  conditionsSeal: string;
  deviceFingerprintShort: string;
  checks: SecurityAuditCheck[];
}

const FORBIDDEN_PROTOCOL_RE = /^(javascript|data:text\/html|vbscript):/i;
const SCRIPT_TAG_RE = /<\s*\/?\s*(script|iframe|object|embed|svg|style)[^>]*>/gi;
const EVENT_HANDLER_RE = /\bon\w+\s*=/gi;

/**
 * Nettoie strictement une chaîne texte (anti-XSS / contrôle de longueur).
 */
export function sanitizeStrictText(raw: string, maxLength = 500): string {
  return String(raw || '')
    .replace(SCRIPT_TAG_RE, '')
    .replace(EVENT_HANDLER_RE, '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

/**
 * Vérifie qu'une URL (média, logo ou lien officiel) est sûre (https, http, /api/media/ ou image data URI).
 */
export function isSafeMediaOrWebUrl(url: string): boolean {
  const val = String(url || '').trim();
  if (!val) return true;
  if (FORBIDDEN_PROTOCOL_RE.test(val)) return false;
  if (val.startsWith('/api/media/') || val.startsWith('https://') || val.startsWith('http://')) {
    return true;
  }
  if (/^data:image\/(png|jpeg|jpg|gif|webp|svg\+xml);base64,/i.test(val)) {
    return !val.toLowerCase().includes('<script');
  }
  return false;
}

/**
 * Inspecte récursivement un objet JSON pour bloquer les injections d'opérateurs ($) ou pollution de prototype.
 */
export function hasSuspiciousPayload(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || value === undefined) return false;
  if (typeof value === 'string') {
    return /<\s*script|javascript:|__proto__|constructor\s*\[/i.test(value);
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasSuspiciousPayload(item, depth + 1));
  }
  if (typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k.startsWith('$') || k === '__proto__' || k === 'constructor' || k === 'prototype') {
        return true;
      }
      if (hasSuspiciousPayload(v, depth + 1)) return true;
    }
  }
  return false;
}

/**
 * Calcule un condensat SHA-256 hexadécimal via Web Crypto API.
 */
export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Calcule un sceau cryptographique d'acceptation des Conditions Générales & Charte.
 */
export async function computeConditionsDigest(params: {
  termsText: string;
  uid?: string;
  acceptedAt?: string;
}): Promise<string> {
  const normalized = sanitizeStrictText(params.termsText, 5000);
  const payload = [
    'PYRAMIDE_CONDITIONS_V2',
    normalized,
    params.uid || 'PLATFORM_MASTER',
    params.acceptedAt || 'CANONICAL',
  ].join('::');
  const fullHash = await sha256Hex(payload);
  return `PYR-COND-${fullHash.slice(0, 24).toUpperCase()}`;
}

/**
 * Génère une empreinte appareil non-PII stable pour lier la licence DRM au poste autorisé.
 */
export async function getDeviceShieldFingerprint(): Promise<string> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return 'PYR-DEV-SERVER';
  }
  try {
    const raw = [
      navigator.language || 'fr',
      navigator.platform || 'web',
      String(navigator.hardwareConcurrency || 2),
      String(window.screen?.width || 0),
      String(window.screen?.height || 0),
      Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    ].join('|');
    const hash = await sha256Hex(`PYR_DEVICE_LOCK::${raw}`);
    return `PYR-DEV-${hash.slice(0, 16).toUpperCase()}`;
  } catch {
    return 'PYR-DEV-FALLBACK';
  }
}

/**
 * Calcule une empreinte d'intégrité de commande avant envoi vers le serveur de paiement.
 */
export async function computeCheckoutPayloadDigest(params: {
  uid: string;
  operator: string;
  items: Array<{
    workId: string;
    priceFcfa: number;
    artistSharePercent: number;
    productionSharePercent: number;
  }>;
}): Promise<string> {
  const canonical = params.items
    .map((i) => `${i.workId}:${i.priceFcfa}:${i.artistSharePercent}:${i.productionSharePercent}`)
    .sort()
    .join('|');
  const digest = await sha256Hex(`${params.uid}::${params.operator}::${canonical}`);
  return digest.slice(0, 32);
}

/**
 * Génère un code filigrane discret identifiant la session DRM autorisée sans exposer d'email/PII.
 */
export function formatDrmWatermarkTag(uid: string, drmToken: string): string {
  const u = (uid || 'PYR').slice(-4).toUpperCase();
  const t = (drmToken || 'DRM').slice(-6).toUpperCase();
  return `PYR·SHIELD ${u}-${t}`;
}

/**
 * Évalue en temps réel le niveau de cybersécurité et anti-piratage de la plateforme.
 */
export async function evaluateSecurityPosture(config: PlatformConfig): Promise<SecurityPostureReport> {
  const [conditionsSeal, deviceFingerprintShort] = await Promise.all([
    computeConditionsDigest({
      termsText: config.termsText || config.slogan || 'Pyramide Charte Officielle',
    }),
    getDeviceShieldFingerprint(),
  ]);

  const cyberActive = config.cyberShieldEnabled !== false;
  const antiPiracyActive = config.antiPiracyStrictMode !== false;
  const watermarkActive = config.watermarkDrmEnabled !== false;
  const hasTerms = Boolean(config.termsText && config.termsText.trim().length >= 20);
  const httpsOrLocal =
    typeof window === 'undefined' ||
    window.location.protocol === 'https:' ||
    window.location.hostname === 'localhost';

  const checks: SecurityAuditCheck[] = [
    {
      id: 'drm_aes',
      label: 'Coffre-fort DRM AES-GCM 256-bit',
      active: cyberActive,
      detail: 'Chiffrement matériel par appareil + vérification SHA-256 des octets déchiffrés.',
    },
    {
      id: 'conditions_seal',
      label: 'Scellement SHA-256 des Conditions & Règles',
      active: hasTerms || Boolean(config.conditionsHash),
      detail: `Empreinte active : ${config.conditionsHash || conditionsSeal}`,
    },
    {
      id: 'anti_piracy',
      label: 'Bouclier Anti-Piratage Média & Anti-Capture',
      active: antiPiracyActive,
      detail: 'Blocage clic droit, téléchargement natif, Picture-in-Picture et limitation de débit.',
    },
    {
      id: 'watermark',
      label: 'Filigrane DRM dynamique de session',
      active: watermarkActive,
      detail: 'Traçage anti-enregistrement écran sur les lecteurs audio/vidéo protégés.',
    },
    {
      id: 'firewall',
      label: 'Pare-feu Anti-Injection & Intégrité Paiement',
      active: cyberActive && httpsOrLocal,
      detail: 'Vérification HMAC des licences, digest panier et filtrage XSS / opérateurs.',
    },
  ];

  const activeCount = checks.filter((c) => c.active).length;
  const score = Math.round((activeCount / checks.length) * 100);
  const level: SecurityPostureReport['level'] =
    score >= 90 ? 'FORTERESSE' : score >= 70 ? 'RENFORCÉ' : 'STANDARD';

  return {
    score,
    level,
    conditionsSeal,
    deviceFingerprintShort,
    checks,
  };
}
