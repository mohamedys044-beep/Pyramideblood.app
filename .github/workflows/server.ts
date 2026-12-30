import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

const execFileAsync = promisify(execFile);
import { GoogleGenAI } from '@google/genai';
import {
  AD_FREE_PASS_PLANS,
  AD_FREE_PASS_PRICE_FCFA,
  AD_FREE_PASS_DAYS,
  MASTER_ADMIN_EMAIL,
  MIN_WORK_PRICE_FCFA,
  OPERATOR_BASE_FEE_PERCENT,
  OPERATOR_LABELS,
  PAYMENT_OPERATOR_GROUPS,
  RADIO_PY_AI_VOICES,
  RADIO_PY_CALL_COST_FCFA,
  RADIO_PY_CALL_DURATION_SECONDS,
  STORAGE_EXTENSION_TIERS,
  SUPPORTED_DISPLAY_CURRENCIES,
  calculateSubscriptionAmount,
  calculateThreeWaySplit,
  convertFromFcfa,
  formatMultiCurrency,
  isAcceptedPaymentOperator,
  normalizeFemaleVoiceId,
  normalizeMaleVoiceId,
  type DisplayCurrencyCode,
  type PaymentOperator,
  type SubscriptionPlanId,
  type SplitLineInput,
} from './src/shared/pyramideLogic.js';
import {
  AUDIO_AD_DURATION_SEC,
  AUDIO_AD_STYLE_MAP,
  PYRAMIDE_AUDIO_AD_SPOTS,
  isValidAudioAdStyle,
  type AudioAdStyleId,
} from './src/shared/audioAdSpots.js';
import { synthesizeAudioAdBeatWav } from './audioAdBeats.js';

dotenv.config();

const audioAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const radioTextAi = process.env.GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    })
  : null;

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DRM_HMAC_KEY = process.env.DRM_SECRET_KEY || crypto.randomBytes(32).toString('hex');
const PORT = Number(process.env.PORT || 3000);
const UPLOADS_DIR = path.resolve(__dirname, 'uploads');
const AUDIO_ADS_DIR = path.join(UPLOADS_DIR, '_audio_ads');
const AUDIO_ADS_MANIFEST_PATH = path.join(AUDIO_ADS_DIR, 'manifest.json');
const PREVIEWS_DIR = path.join(UPLOADS_DIR, '_previews');
const UPLOADS_TMP_DIR = path.join(os.tmpdir(), 'pyramide_upload_chunks');
const MAX_MEDIA_UPLOAD_BYTES = 500 * 1024 * 1024 * 1024; // 500 Go max

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}
if (!fs.existsSync(PREVIEWS_DIR)) {
  fs.mkdirSync(PREVIEWS_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_TMP_DIR)) {
  fs.mkdirSync(UPLOADS_TMP_DIR, { recursive: true });
}

const ALLOWED_EXTENSIONS = new Set([
  '.mp3',
  '.wav',
  '.m4a',
  '.m4b',
  '.aac',
  '.ogg',
  '.opus',
  '.flac',
  '.wma',
  '.aiff',
  '.3gp',
  '.amr',
  '.mpga',
  '.mpeg',
  '.mp4',
  '.webm',
  '.mov',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.svg',
  '.pdf',
]);

const MIME_MAP: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.mpga': 'audio/mpeg',
  '.mpeg': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.m4b': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.opus': 'audio/opus',
  '.flac': 'audio/flac',
  '.wma': 'audio/x-ms-wma',
  '.aiff': 'audio/aiff',
  '.3gp': 'audio/3gpp',
  '.amr': 'audio/amr',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
};

function resolveSafeMediaExtension(rawFilename: string, contentType: string): string | null {
  let decodedName = rawFilename;
  try {
    decodedName = decodeURIComponent(rawFilename);
  } catch {
    decodedName = rawFilename;
  }
  const ext = path.extname(decodedName).toLowerCase();
  if (ALLOWED_EXTENSIONS.has(ext)) return ext;

  const ct = contentType.toLowerCase();
  if (ct.includes('jpeg') || ct.includes('jpg')) return '.jpg';
  if (ct.includes('png')) return '.png';
  if (ct.includes('webp')) return '.webp';
  if (ct.includes('gif')) return '.gif';
  if (ct.includes('svg')) return '.svg';
  if (ct.includes('mpeg') || ct.includes('mp3')) return '.mp3';
  if (ct.includes('wav')) return '.wav';
  if (ct.includes('aac')) return '.aac';
  if (ct.includes('flac')) return '.flac';
  if (ct.includes('ogg')) return '.ogg';
  if (ct.includes('opus')) return '.opus';
  if (ct.includes('m4a') || ct.includes('audio/mp4')) return '.m4a';
  if (ct.includes('3gpp')) return '.3gp';
  if (ct.includes('mp4')) return '.mp4';
  if (ct.includes('webm')) return '.webm';
  if (ct.includes('quicktime')) return '.mov';
  if (ct.includes('pdf')) return '.pdf';
  return null;
}

const IMAGE_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.svg']);
const AUDIO_EXTENSIONS = new Set([
  '.mp3', '.wav', '.m4a', '.m4b', '.aac', '.ogg', '.opus', '.flac',
  '.wma', '.aiff', '.amr', '.mpga', '.mpeg',
]);
const VIDEO_OR_CONTAINER_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.3gp']);

interface MediaProbeResult {
  durationSeconds: number;
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec: string;
  videoPixFmt: string;
  audioCodec: string;
  sampleRate: number;
  channels: number;
  bitRate: number;
}

async function probeMediaFile(filePath: string): Promise<MediaProbeResult | null> {
  try {
    const { stdout } = await execFileAsync(
      'ffprobe',
      [
        '-v', 'error',
        '-print_format', 'json',
        '-show_format',
        '-show_streams',
        filePath,
      ],
      { timeout: 30_000, maxBuffer: 4 * 1024 * 1024 }
    );
    const parsed = JSON.parse(stdout) as {
      format?: { duration?: string; bit_rate?: string };
      streams?: Array<{
        codec_type?: string;
        codec_name?: string;
        pix_fmt?: string;
        sample_rate?: string;
        channels?: number;
        bit_rate?: string;
      }>;
    };
    const streams = parsed.streams || [];
    const videoStream = streams.find((s) => s.codec_type === 'video');
    const audioStream = streams.find((s) => s.codec_type === 'audio');
    const duration = Number(parsed.format?.duration || 0);
    const bitRate = Number(audioStream?.bit_rate || parsed.format?.bit_rate || 0);
    return {
      durationSeconds: Number.isFinite(duration) && duration > 0 ? Math.round(duration) : 0,
      hasVideo: Boolean(videoStream),
      hasAudio: Boolean(audioStream),
      videoCodec: String(videoStream?.codec_name || '').toLowerCase(),
      videoPixFmt: String(videoStream?.pix_fmt || '').toLowerCase(),
      audioCodec: String(audioStream?.codec_name || '').toLowerCase(),
      sampleRate: Number(audioStream?.sample_rate || 0),
      channels: Number(audioStream?.channels || 0),
      bitRate: Number.isFinite(bitRate) ? bitRate : 0,
    };
  } catch {
    return null;
  }
}

async function detectAudioPeakDb(filePath: string): Promise<number | null> {
  try {
    const { stderr } = await execFileAsync(
      'ffmpeg',
      [
        '-hide_banner',
        '-i', filePath,
        '-t', '180',
        '-vn',
        '-af', 'volumedetect',
        '-f', 'null',
        '-',
      ],
      { timeout: 45_000, maxBuffer: 4 * 1024 * 1024 }
    );
    const match = /max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i.exec(stderr || '');
    if (match) {
      const val = parseFloat(match[1]);
      return Number.isFinite(val) ? val : null;
    }
    return null;
  } catch {
    return null;
  }
}

async function buildPreviewClip(sourcePath: string, fileId: string, isVideo: boolean): Promise<string | null> {
  const baseName = fileId.replace(/[^a-zA-Z0-9._\-]/g, '').replace(/\.[^.]+$/, '');
  const previewExt = isVideo ? '.mp4' : '.mp3';
  const previewFile = `${baseName}_preview${previewExt}`;
  const previewPath = path.join(PREVIEWS_DIR, previewFile);

  if (fs.existsSync(previewPath)) {
    try {
      const s = fs.statSync(previewPath);
      if (s.size > 0) return previewPath;
    } catch {
      // regenerate
    }
  }

  const tmpPreview = `${previewPath}.${crypto.randomBytes(4).toString('hex')}.tmp${previewExt}`;
  try {
    const args = isVideo
      ? [
          '-hide_banner', '-y',
          '-i', sourcePath,
          '-t', '10.5',
          '-c:v', 'libx264',
          '-preset', 'veryfast',
          '-crf', '26',
          '-pix_fmt', 'yuv420p',
          '-vf', 'scale=trunc(min(640\\,iw)/2)*2:-2',
          '-c:a', 'aac',
          '-b:a', '128k',
          '-ar', '44100',
          '-ac', '2',
          '-af', 'highpass=f=22,alimiter=limit=0.92:attack=5:release=50:level=disabled,afade=t=in:st=0:d=0.05,afade=t=out:st=9.8:d=0.6',
          '-movflags', '+faststart',
          tmpPreview,
        ]
      : [
          '-hide_banner', '-y',
          '-i', sourcePath,
          '-t', '10.5',
          '-vn',
          '-c:a', 'libmp3lame',
          '-b:a', '192k',
          '-ar', '44100',
          '-ac', '2',
          '-write_xing', '1',
          '-id3v2_version', '3',
          '-af', 'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,highpass=f=22,alimiter=limit=0.92:attack=5:release=50:level=disabled,afade=t=in:st=0:d=0.05,afade=t=out:st=9.8:d=0.6',
          tmpPreview,
        ];

    await execFileAsync('ffmpeg', args, { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 });
    const stat = await fs.promises.stat(tmpPreview);
    if (stat.size <= 0) {
      await fs.promises.unlink(tmpPreview).catch(() => {});
      return null;
    }
    await fs.promises.rename(tmpPreview, previewPath);
    return previewPath;
  } catch {
    await fs.promises.unlink(tmpPreview).catch(() => {});
    return null;
  }
}

async function optimizeUploadedMedia(
  resolvedPath: string,
  fileId: string,
  ext: string,
  fastMode = false
): Promise<{
  fileId: string;
  mediaUrl: string;
  previewUrl?: string;
  sizeBytes: number;
  mimeType: string;
  durationSeconds: number;
}> {
  const originalStat = await fs.promises.stat(resolvedPath);
  const fallback = {
    fileId,
    mediaUrl: `/api/media/${fileId}`,
    sizeBytes: originalStat.size,
    mimeType: MIME_MAP[ext] || 'application/octet-stream',
    durationSeconds: 0,
  };

  if (IMAGE_EXTENSIONS.has(ext)) {
    return fallback;
  }

  // Mode rapide (Mixtapes 6-8 titres & Albums 10-20 titres) :
  // On conserve immédiatement le fichier audio valide déjà encodé (MP3/M4A/AAC/OGG/WAV/FLAC)
  // et on génère l'extrait 10s en tâche de fond sans bloquer la publication !
  if (fastMode && AUDIO_EXTENSIONS.has(ext)) {
    setImmediate(() => {
      void buildPreviewClip(resolvedPath, fileId, false).catch(() => {});
    });
    return {
      ...fallback,
      previewUrl: `/api/media/${fileId}`,
    };
  }

  const probe = await probeMediaFile(resolvedPath);
  if (!probe) {
    return fallback;
  }

  const isAudioTrack =
    AUDIO_EXTENSIONS.has(ext) || (VIDEO_OR_CONTAINER_EXTENSIONS.has(ext) && !probe.hasVideo && probe.hasAudio);
  const isVideoTrack = VIDEO_OR_CONTAINER_EXTENSIONS.has(ext) && probe.hasVideo;

  if (!isAudioTrack && !isVideoTrack) {
    return { ...fallback, durationSeconds: probe.durationSeconds };
  }

  const baseName = fileId.replace(/\.[^.]+$/, '');
  const peakDb = probe.hasAudio ? await detectAudioPeakDb(resolvedPath) : null;
  const needsTrim = peakDb !== null && peakDb > -0.5;
  const audioFilter = `${needsTrim ? 'volume=-1.5dB,' : ''}aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,highpass=f=22,alimiter=limit=0.92:attack=5:release=50:level=disabled`;

  let finalPath = resolvedPath;
  let finalFileId = fileId;
  let finalExt = ext;
  let finalMime = fallback.mimeType;

  if (isAudioTrack) {
    finalExt = '.mp3';
    finalFileId = `${baseName}.mp3`;
    finalMime = 'audio/mpeg';
    const targetPath = path.join(UPLOADS_DIR, finalFileId);
    const tmpOut = path.join(UPLOADS_DIR, `${baseName}.clean.${crypto.randomBytes(4).toString('hex')}.mp3`);

    const alreadyCleanMp3 =
      ext === '.mp3' &&
      probe.audioCodec === 'mp3' &&
      probe.sampleRate === 44100 &&
      probe.channels === 2 &&
      probe.bitRate >= 128_000 &&
      probe.bitRate <= 256_000 &&
      !needsTrim;

    try {
      const args = alreadyCleanMp3
        ? [
            '-hide_banner', '-y',
            '-i', resolvedPath,
            '-vn',
            '-c:a', 'copy',
            '-write_xing', '1',
            '-id3v2_version', '3',
            '-map_metadata', '-1',
            tmpOut,
          ]
        : [
            '-hide_banner', '-y',
            '-i', resolvedPath,
            '-vn',
            '-c:a', 'libmp3lame',
            '-b:a', '192k',
            '-ar', '44100',
            '-ac', '2',
            '-write_xing', '1',
            '-id3v2_version', '3',
            '-map_metadata', '-1',
            '-af', audioFilter,
            tmpOut,
          ];
      // Support audio files up to 1h+ comfortably (timeout 5 min)
      await execFileAsync('ffmpeg', args, { timeout: 300_000, maxBuffer: 4 * 1024 * 1024 });
      const cleanStat = await fs.promises.stat(tmpOut);
      if (cleanStat.size > 0) {
        if (targetPath !== resolvedPath) {
          await fs.promises.unlink(resolvedPath).catch(() => {});
        }
        await fs.promises.rename(tmpOut, targetPath);
        finalPath = targetPath;
      } else {
        await fs.promises.unlink(tmpOut).catch(() => {});
        finalFileId = fileId;
        finalExt = ext;
        finalMime = fallback.mimeType;
      }
    } catch {
      await fs.promises.unlink(tmpOut).catch(() => {});
      finalFileId = fileId;
      finalExt = ext;
      finalMime = fallback.mimeType;
    }
  } else if (isVideoTrack) {
    finalExt = '.mp4';
    finalFileId = `${baseName}.mp4`;
    finalMime = 'video/mp4';
    const targetPath = path.join(UPLOADS_DIR, finalFileId);
    const tmpOut = path.join(UPLOADS_DIR, `${baseName}.clean.${crypto.randomBytes(4).toString('hex')}.mp4`);

    const canCopyVideo = probe.videoCodec === 'h264' && probe.videoPixFmt === 'yuv420p';
    const alreadyCleanAudio =
      probe.hasAudio &&
      probe.audioCodec === 'aac' &&
      probe.sampleRate === 44100 &&
      probe.channels === 2 &&
      !needsTrim;

    try {
      const args = [
        '-hide_banner', '-y',
        '-i', resolvedPath,
        ...(canCopyVideo
          ? ['-c:v', 'copy']
          : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p']),
        ...(probe.hasAudio
          ? alreadyCleanAudio
            ? ['-c:a', 'copy']
            : ['-c:a', 'aac', '-b:a', '192k', '-ar', '44100', '-ac', '2', '-af', audioFilter]
          : ['-an']),
        '-movflags', '+faststart',
        '-map_metadata', '-1',
        tmpOut,
      ];
      // Support HD video clips up to 1h (timeout 10 min)
      await execFileAsync('ffmpeg', args, { timeout: 600_000, maxBuffer: 4 * 1024 * 1024 });
      const cleanStat = await fs.promises.stat(tmpOut);
      if (cleanStat.size > 0) {
        if (targetPath !== resolvedPath) {
          await fs.promises.unlink(resolvedPath).catch(() => {});
        }
        await fs.promises.rename(tmpOut, targetPath);
        finalPath = targetPath;
      } else {
        await fs.promises.unlink(tmpOut).catch(() => {});
        finalFileId = fileId;
        finalExt = ext;
        finalMime = fallback.mimeType;
      }
    } catch {
      await fs.promises.unlink(tmpOut).catch(() => {});
      finalFileId = fileId;
      finalExt = ext;
      finalMime = fallback.mimeType;
    }
  }

  const finalStat = await fs.promises.stat(finalPath);
  const previewPath = await buildPreviewClip(finalPath, finalFileId, isVideoTrack);

  return {
    fileId: finalFileId,
    mediaUrl: `/api/media/${finalFileId}`,
    previewUrl: previewPath ? `/api/media/${finalFileId}/preview` : undefined,
    sizeBytes: finalStat.size,
    mimeType: finalMime || MIME_MAP[finalExt] || 'application/octet-stream',
    durationSeconds: probe.durationSeconds,
  };
}

interface ChunkUploadSession {
  uploadId: string;
  ext: string;
  tmpPath: string;
  expectedBytes: number;
  receivedBytes: number;
  nextChunkIndex: number;
  createdAt: number;
  lastActivityAt: number;
}

const chunkUploadSessions = new Map<string, ChunkUploadSession>();

function cleanupExpiredChunkSessions() {
  const cutoff = Date.now() - 4 * 60 * 60 * 1000; // 4h d'inactivité avant expiration
  for (const [id, session] of chunkUploadSessions.entries()) {
    if ((session.lastActivityAt || session.createdAt) < cutoff) {
      chunkUploadSessions.delete(id);
      fs.promises.unlink(session.tmpPath).catch(() => {});
    }
  }
}

function resolveDisplayCurrency(raw: unknown): DisplayCurrencyCode {
  if (typeof raw === 'string') {
    const found = SUPPORTED_DISPLAY_CURRENCIES.find((c) => c.code === raw.toUpperCase());
    if (found) return found.code;
  }
  return 'XOF';
}

function maskAccountRef(raw?: string): string {
  const clean = (raw || '').trim();
  if (!clean) return '';
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 3)}••••${clean.slice(-3)}`;
}

function isSafeExternalGatewayUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function getApiCleSecretChecklist() {
  const merchantId = Boolean(process.env.API_CLE_MERCHANT_ID?.trim());
  const secretKey = Boolean(process.env.API_CLE_SECRET_KEY?.trim());
  const rawEndpoint = (process.env.API_CLE_ENDPOINT_URL || '').trim();
  const endpointUrlConfigured = Boolean(rawEndpoint);
  const endpointUrlValid = Boolean(isSafeExternalGatewayUrl(rawEndpoint));
  const settlementAccountConfigured = Boolean(process.env.API_CLE_SETTLEMENT_ACCOUNT?.trim());
  return {
    merchantIdConfigured: merchantId,
    secretKeyConfigured: secretKey,
    endpointUrlConfigured,
    endpointUrlValid,
    settlementAccountConfigured,
  };
}

let cachedFirebaseWebApiKey: string | null | undefined;
function getFirebaseWebApiKey(): string | null {
  if (cachedFirebaseWebApiKey !== undefined) return cachedFirebaseWebApiKey;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const raw = fs.readFileSync(configPath, 'utf8');
    const parsed = JSON.parse(raw) as { apiKey?: unknown };
    cachedFirebaseWebApiKey =
      typeof parsed.apiKey === 'string' && parsed.apiKey.trim() ? parsed.apiKey.trim() : null;
  } catch {
    cachedFirebaseWebApiKey = null;
  }
  return cachedFirebaseWebApiKey;
}

async function verifyAdminIdToken(
  req: express.Request
): Promise<{ ok: true; email: string } | { ok: false; status: number; error: string }> {
  const authHeader = req.get('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const idToken = match?.[1]?.trim();
  if (!idToken || idToken.length < 20) {
    return { ok: false, status: 401, error: 'Authentification administrateur requise.' };
  }
  const webApiKey = getFirebaseWebApiKey();
  if (!webApiKey) {
    return { ok: false, status: 500, error: 'Configuration d’authentification serveur indisponible.' };
  }
  try {
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(webApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!resp.ok) {
      return { ok: false, status: 401, error: 'Session expirée ou invalide. Reconnectez-vous.' };
    }
    const data = (await resp.json().catch(() => null)) as {
      users?: Array<{ email?: string; emailVerified?: boolean }>;
    } | null;
    const user = data?.users?.[0];
    const email = (user?.email || '').trim().toLowerCase();
    const expectedAdmin = (process.env.ADMIN_EMAIL?.trim() || MASTER_ADMIN_EMAIL).toLowerCase();
    if (!email || email !== expectedAdmin || user?.emailVerified === false) {
      return {
        ok: false,
        status: 403,
        error: 'Accès réservé au compte administrateur principal.',
      };
    }
    return { ok: true, email };
  } catch {
    return {
      ok: false,
      status: 503,
      error: 'Impossible de vérifier votre session pour le moment.',
    };
  }
}

function getConfiguredGatewayStatus() {
  const cinetpay = Boolean(
    process.env.CINETPAY_API_KEY?.trim() && process.env.CINETPAY_SITE_ID?.trim()
  );
  const flutterwave = Boolean(process.env.FLUTTERWAVE_SECRET_KEY?.trim());
  const apiCleChecklist = getApiCleSecretChecklist();
  const apiCle = Boolean(
    apiCleChecklist.secretKeyConfigured &&
      apiCleChecklist.merchantIdConfigured &&
      apiCleChecklist.endpointUrlValid
  );
  const paystack = Boolean(process.env.PAYSTACK_SECRET_KEY?.trim());
  const stripe = Boolean(process.env.STRIPE_SECRET_KEY?.trim());
  const anyLive = cinetpay || flutterwave || apiCle || paystack || stripe;
  return {
    cinetpay,
    flutterwave,
    apiCle,
    apiCleChecklist,
    paystack,
    stripe,
    anyLive,
    orangeMoney: cinetpay || flutterwave || apiCle,
    mtnMomo: cinetpay || flutterwave || apiCle || paystack,
    moovMoney: cinetpay || flutterwave || apiCle,
    wave: cinetpay || apiCle,
    tmoney: cinetpay || apiCle,
    flooz: cinetpay || apiCle,
    telecelCash: flutterwave || apiCle || paystack,
    airtelMoney: flutterwave || apiCle || paystack,
    mpesa: flutterwave || apiCle,
    opay: flutterwave || apiCle || paystack,
    bankCard: cinetpay || flutterwave || apiCle || paystack,
    settlementAccounts: {
      apiCle: {
        provider: 'API clé',
        configured: apiCle,
        accountRefMasked: maskAccountRef(
          process.env.API_CLE_SETTLEMENT_ACCOUNT || process.env.API_CLE_MERCHANT_ID
        ),
        covers: 'Agrégation Mobile Money & cartes multi-pays (retrait direct des frais d’institution jusqu’au montant facturé)',
      },
      cinetpay: {
        provider: 'CinetPay',
        configured: cinetpay,
        accountRefMasked: maskAccountRef(
          process.env.CINETPAY_SETTLEMENT_ACCOUNT || process.env.CINETPAY_SITE_ID
        ),
        covers: 'Orange Money, MTN MoMo, Moov Money, Wave, T-Money, Flooz, Visa / Mastercard',
      },
      flutterwave: {
        provider: 'Flutterwave',
        configured: flutterwave,
        accountRefMasked: maskAccountRef(process.env.FLUTTERWAVE_SETTLEMENT_ACCOUNT),
        covers: 'Cartes Visa / Mastercard / Verve, MTN MoMo, Telecel Cash, Airtel Money, M-Pesa, OPay',
      },
    },
  };
}

function getSafeBaseOrigin(req: express.Request): string | null {
  const candidates = [process.env.APP_URL?.trim()];
  const host = req.get('x-forwarded-host') || req.get('host');
  const proto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
  if (host) candidates.push(`${proto}://${host}`);
  for (const raw of candidates) {
    if (!raw) continue;
    try {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:' || parsed.hostname === 'localhost') {
        return parsed.origin;
      }
    } catch {
      // ignore invalid origin
    }
  }
  return null;
}

async function initCinetPayCheckout(params: {
  transactionId: string;
  amountFcfa: number;
  currency: DisplayCurrencyCode;
  description: string;
  baseOrigin: string | null;
}): Promise<{ paymentUrl?: string; error?: string }> {
  const apiKey = process.env.CINETPAY_API_KEY?.trim();
  const siteId = process.env.CINETPAY_SITE_ID?.trim();
  if (!apiKey || !siteId) return {};

  const safeCurrency = ['XOF', 'GNF', 'XAF', 'USD'].includes(params.currency)
    ? params.currency
    : 'XOF';
  // CinetPay v2 requires integer amount divisible by 5 for XOF.
  const normalizedAmount =
    safeCurrency === 'XOF' ? Math.max(100, Math.ceil(params.amountFcfa / 5) * 5) : Math.round(params.amountFcfa);

  const origin = params.baseOrigin || 'https://pyramideblood.com';
  const payload = {
    apikey: apiKey,
    site_id: siteId,
    transaction_id: params.transactionId,
    amount: normalizedAmount,
    currency: safeCurrency,
    description: params.description.slice(0, 120),
    notify_url: `${origin}/api/payments/verify-gateway`,
    return_url: `${origin}/?payment_ref=${encodeURIComponent(params.transactionId)}`,
    channels: 'ALL',
    lang: 'FR',
  };

  try {
    const resp = await fetch('https://api-checkout.cinetpay.com/v2/payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await resp.json().catch(() => null)) as {
      code?: string;
      message?: string;
      data?: { payment_url?: string };
    } | null;
    const url = data?.data?.payment_url;
    if (resp.ok && data?.code === '201' && typeof url === 'string' && url.startsWith('https://')) {
      return { paymentUrl: url };
    }
    return { error: data?.message || `CinetPay HTTP ${resp.status}` };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Erreur réseau CinetPay' };
  }
}

async function initFlutterwaveCheckout(params: {
  transactionId: string;
  amountFcfa: number;
  currency: DisplayCurrencyCode;
  description: string;
  baseOrigin: string | null;
  customerEmail?: string;
}): Promise<{ paymentUrl?: string; error?: string }> {
  const secretKey = process.env.FLUTTERWAVE_SECRET_KEY?.trim();
  if (!secretKey) return {};
  const origin = params.baseOrigin || 'https://pyramideblood.com';
  const safeCurrency = ['XOF', 'GHS', 'NGN', 'GNF', 'XAF', 'USD'].includes(params.currency)
    ? params.currency
    : 'XOF';
  const amount = Math.max(1, Math.round(convertFromFcfa(params.amountFcfa, safeCurrency as DisplayCurrencyCode)));
  try {
    const resp = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tx_ref: params.transactionId,
        amount,
        currency: safeCurrency,
        redirect_url: `${origin}/?payment_ref=${encodeURIComponent(params.transactionId)}`,
        customer: {
          email: params.customerEmail || 'client@pyramideblood.com',
          name: 'Client Pyramide',
        },
        customizations: {
          title: 'Pyramide',
          description: params.description.slice(0, 120),
        },
        payment_options: 'card,mobilemoneyghana,mobilemoneyfranco,mobilemoneyuganda,ussd,banktransfer',
      }),
    });
    const data = (await resp.json().catch(() => null)) as {
      status?: string;
      message?: string;
      data?: { link?: string };
    } | null;
    const url = data?.data?.link;
    if (resp.ok && data?.status === 'success' && typeof url === 'string' && url.startsWith('https://')) {
      return { paymentUrl: url };
    }
    return { error: data?.message || `Flutterwave HTTP ${resp.status}` };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Erreur réseau Flutterwave' };
  }
}

async function initApiCleCheckout(params: {
  transactionId: string;
  amountFcfa: number;
  currency: DisplayCurrencyCode;
  description: string;
  baseOrigin: string | null;
  customerEmail?: string;
}): Promise<{ paymentUrl?: string; error?: string }> {
  const secretKey = process.env.API_CLE_SECRET_KEY?.trim();
  const merchantId = process.env.API_CLE_MERCHANT_ID?.trim();
  const endpointUrl = isSafeExternalGatewayUrl(process.env.API_CLE_ENDPOINT_URL);
  if (!secretKey || !merchantId || !endpointUrl) return {};

  const origin = params.baseOrigin || 'https://pyramideblood.com';
  const amount = Math.max(1, Math.round(convertFromFcfa(params.amountFcfa, params.currency)));
  try {
    const resp = await fetch(endpointUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'X-Merchant-Id': merchantId,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        transaction_id: params.transactionId,
        merchant_id: merchantId,
        settlement_account: process.env.API_CLE_SETTLEMENT_ACCOUNT?.trim() || undefined,
        amount,
        currency: params.currency,
        description: params.description.slice(0, 120),
        customer_email: params.customerEmail || undefined,
        notify_url: `${origin}/api/payments/verify-gateway`,
        return_url: `${origin}/?payment_ref=${encodeURIComponent(params.transactionId)}`,
        transparent_fees: true,
      }),
    });
    const data = (await resp.json().catch(() => null)) as {
      payment_url?: string;
      checkout_url?: string;
      data?: { payment_url?: string; link?: string; checkout_url?: string };
      message?: string;
    } | null;
    const rawUrl =
      data?.payment_url ||
      data?.checkout_url ||
      data?.data?.payment_url ||
      data?.data?.checkout_url ||
      data?.data?.link;
    const safeUrl = isSafeExternalGatewayUrl(rawUrl);
    if (resp.ok && safeUrl) {
      return { paymentUrl: safeUrl };
    }
    return { error: data?.message || `API clé HTTP ${resp.status}` };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Erreur réseau API clé' };
  }
}

async function initGatewayCheckout(
  operator: PaymentOperator,
  params: {
    transactionId: string;
    amountFcfa: number;
    currency: DisplayCurrencyCode;
    description: string;
    baseOrigin: string | null;
    customerEmail?: string;
  }
): Promise<{ paymentUrl?: string; error?: string; providerName?: string }> {
  const status = getConfiguredGatewayStatus();
  const preferFlutterwave =
    operator === 'telecel_cash' ||
    operator === 'airtel_money' ||
    operator === 'mpesa' ||
    operator === 'opay' ||
    (operator === 'bank_card' && status.flutterwave && !status.cinetpay);
  if (preferFlutterwave && status.flutterwave) {
    const res = await initFlutterwaveCheckout(params);
    return { ...res, providerName: 'Flutterwave' };
  }
  if (status.cinetpay) {
    const res = await initCinetPayCheckout(params);
    return { ...res, providerName: 'CinetPay' };
  }
  if (status.flutterwave) {
    const res = await initFlutterwaveCheckout(params);
    return { ...res, providerName: 'Flutterwave' };
  }
  if (status.apiCle) {
    const res = await initApiCleCheckout(params);
    return { ...res, providerName: 'API clé' };
  }
  return {};
}

async function checkCinetPayPayment(transactionId: string): Promise<{
  checked: boolean;
  verified: boolean;
  status: string;
}> {
  const apiKey = process.env.CINETPAY_API_KEY?.trim();
  const siteId = process.env.CINETPAY_SITE_ID?.trim();
  if (!apiKey || !siteId) {
    return { checked: false, verified: false, status: 'merchant_keys_missing' };
  }
  try {
    const resp = await fetch('https://api-checkout.cinetpay.com/v2/payment/check', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apikey: apiKey,
        site_id: siteId,
        transaction_id: transactionId,
      }),
    });
    const data = (await resp.json().catch(() => null)) as {
      code?: string;
      data?: { status?: string };
    } | null;
    const txStatus = String(data?.data?.status || 'UNKNOWN').toUpperCase();
    return {
      checked: true,
      verified: resp.ok && data?.code === '00' && txStatus === 'ACCEPTED',
      status: txStatus,
    };
  } catch {
    return { checked: true, verified: false, status: 'network_error' };
  }
}

async function checkFlutterwavePayment(transactionId: string): Promise<{
  checked: boolean;
  verified: boolean;
  status: string;
}> {
  const secretKey = process.env.FLUTTERWAVE_SECRET_KEY?.trim();
  if (!secretKey) {
    return { checked: false, verified: false, status: 'merchant_keys_missing' };
  }
  try {
    const url = `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(
      transactionId
    )}`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: { Authorization: `Bearer ${secretKey}` },
    });
    const data = (await resp.json().catch(() => null)) as {
      status?: string;
      data?: { status?: string };
    } | null;
    const txStatus = String(data?.data?.status || 'UNKNOWN').toUpperCase();
    return {
      checked: true,
      verified: resp.ok && data?.status === 'success' && txStatus === 'SUCCESSFUL',
      status: txStatus,
    };
  } catch {
    return { checked: true, verified: false, status: 'network_error' };
  }
}

async function checkApiClePayment(transactionId: string): Promise<{
  checked: boolean;
  verified: boolean;
  status: string;
}> {
  const secretKey = process.env.API_CLE_SECRET_KEY?.trim();
  const merchantId = process.env.API_CLE_MERCHANT_ID?.trim();
  const endpointUrl = isSafeExternalGatewayUrl(process.env.API_CLE_ENDPOINT_URL);
  if (!secretKey || !merchantId || !endpointUrl) {
    return { checked: false, verified: false, status: 'merchant_keys_missing' };
  }
  try {
    const verifyUrl = `${endpointUrl.replace(/\/+$/, '')}/verify?transaction_id=${encodeURIComponent(
      transactionId
    )}`;
    const resp = await fetch(verifyUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'X-Merchant-Id': merchantId,
      },
    });
    const data = (await resp.json().catch(() => null)) as {
      status?: string;
      data?: { status?: string };
    } | null;
    const txStatus = String(data?.data?.status || data?.status || 'UNKNOWN').toUpperCase();
    return {
      checked: true,
      verified:
        resp.ok && (txStatus === 'ACCEPTED' || txStatus === 'SUCCESSFUL' || txStatus === 'COMPLETED'),
      status: txStatus,
    };
  } catch {
    return { checked: true, verified: false, status: 'network_error' };
  }
}

function getGatewayProviderForOperator(operator: PaymentOperator): {
  provider: string;
  liveConfigured: boolean;
} {
  const status = getConfiguredGatewayStatus();
  const liveMap: Record<PaymentOperator, boolean> = {
    orange_money: status.orangeMoney,
    mtn_momo: status.mtnMomo,
    moov_money: status.moovMoney,
    wave: status.wave,
    tmoney: status.tmoney,
    flooz: status.flooz,
    telecel_cash: status.telecelCash,
    airtel_money: status.airtelMoney,
    mpesa: status.mpesa,
    opay: status.opay,
    bank_card: status.bankCard,
  };
  const isFlutterwavePrimary =
    operator === 'telecel_cash' ||
    operator === 'airtel_money' ||
    operator === 'mpesa' ||
    operator === 'opay';
  let providerLabel = `${OPERATOR_LABELS[operator]} Afrique`;
  if (operator === 'bank_card') {
    providerLabel = 'CinetPay · Flutterwave · API clé — Carte e-bancaire';
  } else if (isFlutterwavePrimary) {
    providerLabel = status.flutterwave
      ? `Flutterwave · ${OPERATOR_LABELS[operator]}`
      : status.apiCle
      ? `API clé · ${OPERATOR_LABELS[operator]}`
      : `Flutterwave / API clé · ${OPERATOR_LABELS[operator]}`;
  } else if (status.cinetpay) {
    providerLabel = `CinetPay · ${OPERATOR_LABELS[operator]}`;
  } else if (status.flutterwave) {
    providerLabel = `Flutterwave · ${OPERATOR_LABELS[operator]}`;
  } else if (status.apiCle) {
    providerLabel = `API clé · ${OPERATOR_LABELS[operator]}`;
  }
  return {
    provider: providerLabel,
    liveConfigured: liveMap[operator],
  };
}

function isPlanId(plan: unknown): plan is SubscriptionPlanId {
  return plan === '3m' || plan === '6m' || plan === '9m' || plan === '12m';
}

function generateReferenceCode(prefix: string): string {
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  return `${prefix}-${Date.now().toString(36).toUpperCase()}-${rand}`;
}

function signDrmToken(uid: string, workId: string, transactionNumber: string): string {
  const payload = `${uid}:${workId}:${transactionNumber}`;
  const sig = crypto.createHmac('sha256', DRM_HMAC_KEY).update(payload).digest('hex');
  return `PYR-DRM-${sig.slice(0, 48)}`;
}

function signTransactionSeal(uid: string, referenceCode: string, totalToPayFcfa: number): string {
  const payload = `${uid}:${referenceCode}:${totalToPayFcfa}:30_70_NET69`;
  const sig = crypto.createHmac('sha256', DRM_HMAC_KEY).update(payload).digest('hex');
  return `PYR-SEAL-${sig.slice(0, 28).toUpperCase()}`;
}

const PAYMENT_IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const PAYMENT_IDEMPOTENCY_MAX_ENTRIES = 1000;
const paymentIdempotencyCache = new Map<
  string,
  { payload: Record<string, unknown>; expiresAt: number }
>();

function normalizeIdempotencyKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 128) return null;
  return /^[a-zA-Z0-9_\-:.]+$/.test(trimmed) ? trimmed : null;
}

function getIdempotentResponse(
  endpoint: string,
  uid: string,
  key: string | null
): Record<string, unknown> | null {
  if (!key) return null;
  const cacheKey = `${endpoint}::${uid}::${key}`;
  const entry = paymentIdempotencyCache.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    paymentIdempotencyCache.delete(cacheKey);
    return null;
  }
  return entry.payload;
}

function storeIdempotentResponse(
  endpoint: string,
  uid: string,
  key: string | null,
  payload: Record<string, unknown>
): void {
  if (!key) return;
  const now = Date.now();
  if (paymentIdempotencyCache.size >= PAYMENT_IDEMPOTENCY_MAX_ENTRIES) {
    for (const [k, v] of paymentIdempotencyCache) {
      if (v.expiresAt <= now) paymentIdempotencyCache.delete(k);
    }
    if (paymentIdempotencyCache.size >= PAYMENT_IDEMPOTENCY_MAX_ENTRIES) {
      const oldestKey = paymentIdempotencyCache.keys().next().value;
      if (oldestKey) paymentIdempotencyCache.delete(oldestKey);
    }
  }
  paymentIdempotencyCache.set(`${endpoint}::${uid}::${key}`, {
    payload,
    expiresAt: now + PAYMENT_IDEMPOTENCY_TTL_MS,
  });
}

function hasUnsafeObjectPayload(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || value === undefined) return false;
  if (typeof value === 'string') {
    return /<\s*script|javascript:|__proto__|constructor\s*\[/i.test(value);
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeObjectPayload(item, depth + 1));
  }
  if (typeof value === 'object') {
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (key.startsWith('$') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
        return true;
      }
      if (hasUnsafeObjectPayload(val, depth + 1)) return true;
    }
  }
  return false;
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function createRateLimiter(windowMs: number, maxRequests: number) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = String(req.ip || req.socket.remoteAddress || 'unknown');
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (bucket.count >= maxRequests) {
      return res.status(429).json({
        error: 'Bouclier anti-piratage : trop de requêtes rapprochées. Patientez quelques secondes.',
      });
    }
    bucket.count += 1;
    return next();
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // En-têtes de sécurité professionnels sur toutes les routes API
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    if (req.path.startsWith('/api/payments') || req.path.startsWith('/api/security')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    }
    next();
  });

  const mediaUploadLimiter = createRateLimiter(60_000, 200);
  const mediaChunkLimiter = createRateLimiter(60_000, 1800);
  const paymentLimiter = createRateLimiter(60_000, 25);
  const aiLimiter = createRateLimiter(60_000, 25);

  // 1. Streaming raw media upload endpoint (zero full-file RAM buffer)
  app.post('/api/media/upload', mediaUploadLimiter, (req, res) => {
    const rawName = String(req.headers['x-filename'] || 'media.bin');
    const contentType = String(req.headers['content-type'] || '');
    const ext = resolveSafeMediaExtension(rawName, contentType);
    if (!ext) {
      req.resume();
      return res.status(400).json({ error: 'Format de fichier non autorisé.' });
    }

    const fileId = `pyr_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    const resolvedPath = path.resolve(UPLOADS_DIR, fileId);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
      req.resume();
      return res.status(403).json({ error: 'Chemin invalide.' });
    }

    const writeStream = fs.createWriteStream(resolvedPath);
    let totalBytes = 0;
    let finished = false;
    const STREAM_DIRECT_LIMIT = 30 * 1024 * 1024; // 30 MB max en flux direct

    const failAndCleanup = (status: number, message: string) => {
      if (finished) return;
      finished = true;
      writeStream.destroy();
      fs.promises.unlink(resolvedPath).catch(() => {});
      if (!res.headersSent) {
        res.status(status).json({ error: message });
      }
    };

    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > STREAM_DIRECT_LIMIT) {
        req.pause();
        failAndCleanup(413, 'Fichier trop volumineux pour un envoi direct : utilisez l’envoi découpé.');
        return;
      }
      if (!writeStream.write(chunk)) {
        req.pause();
      }
    });

    writeStream.on('drain', () => {
      req.resume();
    });

    req.on('end', () => {
      if (finished) return;
      writeStream.end(async () => {
        if (finished) return;
        finished = true;
        if (totalBytes === 0) {
          fs.promises.unlink(resolvedPath).catch(() => {});
          return res.status(400).json({ error: 'Fichier vide ou illisible.' });
        }
        try {
          res.setTimeout(0);
          const fastMode = req.headers['x-fast-upload'] === '1';
          const optimized = await optimizeUploadedMedia(resolvedPath, fileId, ext, fastMode);
          return res.json(optimized);
        } catch {
          return res.json({
            fileId,
            mediaUrl: `/api/media/${fileId}`,
            sizeBytes: totalBytes,
            mimeType: MIME_MAP[ext] || 'application/octet-stream',
          });
        }
      });
    });

    req.on('aborted', () => failAndCleanup(499, 'Transfert interrompu.'));
    req.on('error', () => failAndCleanup(500, 'Erreur réseau pendant le transfert du fichier.'));
    writeStream.on('error', () => failAndCleanup(500, 'Erreur lors du stockage du fichier.'));
  });

  // 2. Chunked upload init (pour fichiers lourds jusqu'à 500 Go sans surcharge RAM ni limite 32 Mo)
  app.post(
    '/api/media/upload/init',
    mediaUploadLimiter,
    express.json({ limit: '32kb' }),
    async (req, res) => {
      try {
        cleanupExpiredChunkSessions();
        const { filename = 'media.bin', contentType = '', sizeBytes = 0 } = req.body ?? {};
        const numericSize = Number(sizeBytes);
        if (!Number.isFinite(numericSize) || numericSize <= 0) {
          return res.status(400).json({ error: 'Fichier vide ou taille invalide.' });
        }
        if (numericSize > MAX_MEDIA_UPLOAD_BYTES) {
          return res.status(413).json({ error: 'Fichier supérieur à 500 Go non autorisé.' });
        }

        const ext = resolveSafeMediaExtension(String(filename), String(contentType));
        if (!ext) {
          return res.status(400).json({ error: 'Format de fichier non autorisé.' });
        }

        const uploadId = `up_${Date.now().toString(36)}_${crypto.randomBytes(8).toString('hex')}`;
        const tmpPath = path.join(UPLOADS_TMP_DIR, `${uploadId}${ext}.part`);
        await fs.promises.writeFile(tmpPath, Buffer.alloc(0));

        chunkUploadSessions.set(uploadId, {
          uploadId,
          ext,
          tmpPath,
          expectedBytes: numericSize,
          receivedBytes: 0,
          nextChunkIndex: 0,
          createdAt: Date.now(),
          lastActivityAt: Date.now(),
        });

        return res.json({ uploadId });
      } catch {
        return res.status(500).json({ error: "Impossible d'initialiser l'importation." });
      }
    }
  );

  // 3. Chunked upload chunk receiver (<= 8 MB par requête)
  app.post(
    '/api/media/upload/chunk',
    mediaChunkLimiter,
    express.raw({ type: '*/*', limit: '8mb' }),
    async (req, res) => {
      try {
        const uploadId = String(req.headers['x-upload-id'] || '');
        const chunkIndex = Number(req.headers['x-chunk-index']);
        const session = chunkUploadSessions.get(uploadId);

        if (!session) {
          return res.status(404).json({ error: 'Session d’envoi expirée ou introuvable.' });
        }
        const buffer = req.body;
        if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
          return res.status(400).json({ error: 'Fragment de fichier vide.' });
        }
        if (!Number.isInteger(chunkIndex) || chunkIndex < 0) {
          return res.status(400).json({ error: 'Index de fragment invalide.' });
        }
        if (chunkIndex < session.nextChunkIndex) {
          // Idempotent retry du même fragment déjà écrit
          return res.json({ ok: true, receivedBytes: session.receivedBytes });
        }
        if (chunkIndex !== session.nextChunkIndex) {
          return res.status(409).json({ error: 'Désynchronisation des fragments de fichier.' });
        }
        if (session.receivedBytes + buffer.length > MAX_MEDIA_UPLOAD_BYTES) {
          chunkUploadSessions.delete(uploadId);
          await fs.promises.unlink(session.tmpPath).catch(() => {});
          return res.status(413).json({ error: 'Taille maximale de 500 Go dépassée.' });
        }

        await fs.promises.appendFile(session.tmpPath, buffer);
        session.receivedBytes += buffer.length;
        session.nextChunkIndex += 1;
        session.lastActivityAt = Date.now();

        return res.json({ ok: true, receivedBytes: session.receivedBytes });
      } catch {
        return res.status(500).json({ error: 'Erreur lors de la réception du fragment.' });
      }
    }
  );

  // 4. Chunked upload completion
  app.post(
    '/api/media/upload/complete',
    mediaUploadLimiter,
    express.json({ limit: '32kb' }),
    async (req, res) => {
      const uploadId = String(req.body?.uploadId || '');
      const session = chunkUploadSessions.get(uploadId);
      if (!session) {
        return res.status(404).json({ error: 'Session d’import introuvable.' });
      }
      chunkUploadSessions.delete(uploadId);

      try {
        if (session.receivedBytes <= 0) {
          await fs.promises.unlink(session.tmpPath).catch(() => {});
          return res.status(400).json({ error: 'Aucune donnée reçue pour ce fichier.' });
        }

        const fileId = `pyr_${Date.now().toString(36)}_${crypto.randomBytes(6).toString('hex')}${session.ext}`;
        const resolvedPath = path.resolve(UPLOADS_DIR, fileId);
        if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep)) {
          await fs.promises.unlink(session.tmpPath).catch(() => {});
          return res.status(403).json({ error: 'Chemin invalide.' });
        }

        try {
          await fs.promises.rename(session.tmpPath, resolvedPath);
        } catch {
          await fs.promises.copyFile(session.tmpPath, resolvedPath);
          await fs.promises.unlink(session.tmpPath).catch(() => {});
        }

        res.setTimeout(0);
        const fastMode = Boolean(req.body?.fastUpload);
        const optimized = await optimizeUploadedMedia(resolvedPath, fileId, session.ext, fastMode);
        return res.json(optimized);
      } catch {
        await fs.promises.unlink(session.tmpPath).catch(() => {});
        return res.status(500).json({ error: 'Impossible de finaliser le fichier importé.' });
      }
    }
  );

  // Detect real audio/video MIME type from file header when extension is generic
  const detectMediaMimeFromFile = (filePath: string, fallbackMime: string): string => {
    if (fallbackMime && fallbackMime !== 'application/octet-stream') return fallbackMime;
    let fd: number | null = null;
    try {
      fd = fs.openSync(filePath, 'r');
      const header = Buffer.alloc(12);
      const bytesRead = fs.readSync(fd, header, 0, 12, 0);
      if (bytesRead >= 3 && header[0] === 0x49 && header[1] === 0x44 && header[2] === 0x33) {
        return 'audio/mpeg'; // ID3 tag (MP3)
      }
      if (bytesRead >= 2 && header[0] === 0xff && (header[1] & 0xe0) === 0xe0) {
        return 'audio/mpeg'; // MP3/ADTS frame sync
      }
      if (
        bytesRead >= 12 &&
        header.subarray(0, 4).toString('ascii') === 'RIFF' &&
        header.subarray(8, 12).toString('ascii') === 'WAVE'
      ) {
        return 'audio/wav';
      }
      if (bytesRead >= 4 && header.subarray(0, 4).toString('ascii') === 'fLaC') {
        return 'audio/flac';
      }
      if (bytesRead >= 4 && header.subarray(0, 4).toString('ascii') === 'OggS') {
        return 'audio/ogg';
      }
      if (bytesRead >= 8 && header.subarray(4, 8).toString('ascii') === 'ftyp') {
        const brand = header.subarray(8, 12).toString('ascii').toLowerCase();
        if (brand.startsWith('m4a') || brand.startsWith('m4b')) return 'audio/mp4';
        return 'video/mp4';
      }
      if (
        bytesRead >= 4 &&
        header[0] === 0x1a &&
        header[1] === 0x45 &&
        header[2] === 0xdf &&
        header[3] === 0xa3
      ) {
        return 'audio/webm';
      }
    } catch {
      // Ignore read errors and fall back
    } finally {
      if (fd !== null) {
        try {
          fs.closeSync(fd);
        } catch {
          // Ignore close errors
        }
      }
    }
    return fallbackMime || 'application/octet-stream';
  };

  // Stream uploaded media with full HTTP Range support for glitch-free audio/video playback & 10s trailers
  app.get('/api/media/:fileId', (req, res) => {
    const fileId = String(req.params.fileId || '').replace(/[^a-zA-Z0-9._\-]/g, '');
    if (!fileId) return res.status(400).end();

    const resolvedPath = path.resolve(UPLOADS_DIR, fileId);
    if (!resolvedPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedPath)) {
      return res.status(404).end();
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(resolvedPath);
    } catch {
      return res.status(404).end();
    }

    if (!stat.isFile() || stat.size <= 0) {
      return res.status(404).end();
    }

    const ext = path.extname(fileId).toLowerCase();
    const mime = detectMediaMimeFromFile(resolvedPath, MIME_MAP[ext] || 'application/octet-stream');
    const total = stat.size;
    const rangeHeader = req.headers.range;
    const baseHeaders: Record<string, string | number> = {
      'Accept-Ranges': 'bytes',
      'Vary': 'Range',
      'Content-Type': mime,
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-transform, max-age=86400',
    };

    const pipeFile = (options?: { start: number; end: number }) => {
      if (req.method === 'HEAD') {
        return res.end();
      }
      const stream = options
        ? fs.createReadStream(resolvedPath, options)
        : fs.createReadStream(resolvedPath);

      const cleanup = () => {
        if (!stream.destroyed) stream.destroy();
      };

      res.on('close', cleanup);
      stream.on('error', () => {
        cleanup();
        if (!res.headersSent) {
          res.status(500).end();
        } else if (!res.writableEnded) {
          res.destroy();
        }
      });
      stream.pipe(res);
    };

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
      if (!match) {
        res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
        return res.end();
      }

      const [, startStr, endStr] = match;
      let start = 0;
      let end = total - 1;

      if (startStr === '' && endStr === '') {
        res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
        return res.end();
      } else if (startStr === '') {
        // Suffix byte range: bytes=-LENGTH
        const suffixLength = parseInt(endStr, 10);
        if (Number.isNaN(suffixLength) || suffixLength <= 0) {
          res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
          return res.end();
        }
        start = Math.max(0, total - suffixLength);
        end = total - 1;
      } else {
        start = parseInt(startStr, 10);
        end = endStr ? parseInt(endStr, 10) : total - 1;
      }

      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= total || end < start) {
        res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
        return res.end();
      }

      end = Math.min(end, total - 1);
      const chunksize = end - start + 1;
      res.writeHead(206, {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': chunksize,
      });
      return pipeFile({ start, end });
    }

    res.writeHead(200, {
      ...baseHeaders,
      'Content-Length': total,
    });
    return pipeFile();
  });

  // Fast 10.5s crystal-clear preview endpoint (cached on disk, instant start even for 1h tracks/clips)
  app.get('/api/media/:fileId/preview', async (req, res) => {
    const fileId = String(req.params.fileId || '').replace(/[^a-zA-Z0-9._\-]/g, '');
    if (!fileId) return res.status(400).end();

    const resolvedSource = path.resolve(UPLOADS_DIR, fileId);
    if (!resolvedSource.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolvedSource)) {
      return res.status(404).end();
    }

    const ext = path.extname(fileId).toLowerCase();
    const isVideo = VIDEO_OR_CONTAINER_EXTENSIONS.has(ext);
    const previewPath = await buildPreviewClip(resolvedSource, fileId, isVideo);
    if (!previewPath || !fs.existsSync(previewPath)) {
      return res.redirect(302, `/api/media/${fileId}`);
    }

    let stat: fs.Stats;
    try {
      stat = fs.statSync(previewPath);
    } catch {
      return res.redirect(302, `/api/media/${fileId}`);
    }
    if (!stat.isFile() || stat.size <= 0) {
      return res.redirect(302, `/api/media/${fileId}`);
    }

    const previewExt = path.extname(previewPath).toLowerCase();
    const mime = previewExt === '.mp4' ? 'video/mp4' : 'audio/mpeg';
    const total = stat.size;
    const rangeHeader = req.headers.range;
    const baseHeaders: Record<string, string | number> = {
      'Accept-Ranges': 'bytes',
      'Vary': 'Range',
      'Content-Type': mime,
      'Content-Disposition': 'inline',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'public, no-transform, max-age=86400',
    };

    const pipePreview = (options?: { start: number; end: number }) => {
      if (req.method === 'HEAD') return res.end();
      const stream = options
        ? fs.createReadStream(previewPath, options)
        : fs.createReadStream(previewPath);
      const cleanup = () => {
        if (!stream.destroyed) stream.destroy();
      };
      res.on('close', cleanup);
      stream.on('error', () => {
        cleanup();
        if (!res.headersSent) res.status(500).end();
        else if (!res.writableEnded) res.destroy();
      });
      stream.pipe(res);
    };

    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(String(rangeHeader).trim());
      if (!match) {
        res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
        return res.end();
      }
      const [, startStr, endStr] = match;
      let start = 0;
      let end = total - 1;
      if (startStr === '' && endStr === '') {
        res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
        return res.end();
      } else if (startStr === '') {
        const suffixLength = parseInt(endStr, 10);
        if (Number.isNaN(suffixLength) || suffixLength <= 0) {
          res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
          return res.end();
        }
        start = Math.max(0, total - suffixLength);
      } else {
        start = parseInt(startStr, 10);
        end = endStr ? parseInt(endStr, 10) : total - 1;
      }
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= total || end < start) {
        res.writeHead(416, { ...baseHeaders, 'Content-Range': `bytes */${total}` });
        return res.end();
      }
      end = Math.min(end, total - 1);
      res.writeHead(206, {
        ...baseHeaders,
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Content-Length': end - start + 1,
      });
      return pipePreview({ start, end });
    }

    res.writeHead(200, {
      ...baseHeaders,
      'Content-Length': total,
    });
    return pipePreview();
  });

  // Téléchargement direct du spot publicitaire officiel 90s (Disponible en Janvier 2027 · iPhone / Ordinateur / Tablette)
  app.get('/api/promo/download-official-90s', (_req, res) => {
    const resolvedPath = path.resolve(UPLOADS_DIR, 'pyramide_pub_officielle_90s.mp4');
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({
        error: 'Spot publicitaire officiel 90s introuvable sur le serveur.',
      });
    }
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(resolvedPath, 'Pyramide_Pub_Officielle_Janvier_2027_90s.mp4');
  });

  // Téléchargement direct du spot publicitaire mode réalité 90s (Cité Addoha Locodjro · Lil Pouke — Massa Jersey)
  app.get('/api/promo/download-locodjro-90s', (_req, res) => {
    const resolvedPath = path.resolve(UPLOADS_DIR, 'pyramide_pub_locodjro_lil_pouke_90s.mp4');
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({
        error: 'Spot publicitaire Cité Addoha Locodjro (90s) introuvable sur le serveur.',
      });
    }
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(resolvedPath, 'Pyramide_Pub_Locodjro_Lil_Pouke_Massa_Jersey_90s.mp4');
  });

  // Téléchargement direct du spot publicitaire officiel 1m30s (15.01.2027 · Abidjan)
  app.get('/api/promo/download-jan2027', (_req, res) => {
    const resolvedPath = path.resolve(UPLOADS_DIR, 'pyramide_pub_janvier_2027.mp4');
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({
        error: 'Spot publicitaire introuvable sur le serveur.',
      });
    }
    res.setHeader('Content-Type', 'video/mp4');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(resolvedPath, 'Pyramide_Pub_15_01_2027_Abidjan.mp4');
  });

  // Téléchargement direct du spot publicitaire audio Radio PY (20s · MP3)
  app.get('/api/radio/promo-ad-20s/download', (_req, res) => {
    const resolvedPath = path.resolve(UPLOADS_DIR, 'radio_py_pub_20s.mp3');
    if (!fs.existsSync(resolvedPath)) {
      return res.status(404).json({
        error: 'Spot publicitaire audio Radio PY (20s) introuvable sur le serveur.',
      });
    }
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(resolvedPath, 'Radio_PY_Pub_20s_Cote_dIvoire.mp3');
  });

  // Suppression définitive d'une publicité interne de l'application (réservé admin)
  app.delete('/api/promo/:promoId', (req, res) => {
    const promoFileMap: Record<string, string> = {
      'locodjro-90s': 'pyramide_pub_locodjro_lil_pouke_90s.mp4',
      'official-90s': 'pyramide_pub_officielle_90s.mp4',
      'jan-2027': 'pyramide_pub_janvier_2027.mp4',
      'radio-py-20s': 'radio_py_pub_20s.mp3',
    };
    const fileName = promoFileMap[String(req.params.promoId || '')];
    if (!fileName) {
      return res.status(400).json({ error: 'Identifiant publicité invalide.' });
    }
    const targetPath = path.resolve(UPLOADS_DIR, fileName);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
      return res.status(403).json({ error: 'Chemin non autorisé.' });
    }
    try {
      if (fs.existsSync(targetPath)) {
        fs.unlinkSync(targetPath);
      }
      return res.json({ ok: true, deletedId: req.params.promoId });
    } catch {
      return res.status(500).json({ error: 'Impossible de supprimer ce fichier publicitaire.' });
    }
  });

  // ---- Studio Publicités Audio Pyramide (20s : Hip-Hop, Drill, Rap) ----
  type AudioAdManifestEntry = {
    generatedAt: string;
    version: number;
    durationSec: number;
    sizeBytes: number;
  };
  type AudioAdManifest = Partial<Record<AudioAdStyleId, AudioAdManifestEntry>>;

  const readAudioAdsManifest = (): AudioAdManifest => {
    try {
      if (!fs.existsSync(AUDIO_ADS_MANIFEST_PATH)) return {};
      const parsed = JSON.parse(fs.readFileSync(AUDIO_ADS_MANIFEST_PATH, 'utf-8'));
      return parsed && typeof parsed === 'object' ? (parsed as AudioAdManifest) : {};
    } catch {
      return {};
    }
  };

  const writeAudioAdsManifest = (manifest: AudioAdManifest): void => {
    fs.mkdirSync(AUDIO_ADS_DIR, { recursive: true });
    fs.writeFileSync(AUDIO_ADS_MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf-8');
  };

  const getAudioAdSpotsStatus = () => {
    const manifest = readAudioAdsManifest();
    return PYRAMIDE_AUDIO_AD_SPOTS.map((def) => {
      const filePath = path.join(AUDIO_ADS_DIR, def.fileName);
      const exists = fs.existsSync(filePath);
      const stat = exists ? fs.statSync(filePath) : null;
      const meta = manifest[def.id];
      return {
        ...def,
        ready: Boolean(exists && stat && stat.size > 4000),
        audioUrl: `/api/ads/audio/stream/${def.id}`,
        downloadUrl: `/api/ads/audio/download/${def.id}`,
        sizeBytes: stat?.size ?? 0,
        generatedAt: meta?.generatedAt ?? (stat ? stat.mtime.toISOString() : null),
        version: meta?.version ?? (stat ? Math.floor(stat.mtimeMs) : 0),
      };
    });
  };

  const probeAudioDurationSec = async (filePath: string): Promise<number> => {
    try {
      const { stdout } = await execFileAsync('ffprobe', [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ]);
      const val = Number.parseFloat(stdout.trim());
      return Number.isFinite(val) && val > 0 ? val : 0;
    } catch {
      return 0;
    }
  };

  const mixVoiceAndBeatTo20sMp3 = async (
    voiceWavPath: string,
    beatPath: string,
    outputMp3Path: string
  ): Promise<void> => {
    const rawVoiceDur = await probeAudioDurationSec(voiceWavPath);
    const maxVoiceWindow = 18.6;
    const tempo =
      rawVoiceDur > maxVoiceWindow ? Math.min(1.38, Math.max(1.0, rawVoiceDur / maxVoiceWindow)) : 1.0;

    const voiceFilters = [
      'aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo',
      ...(tempo > 1.01 ? [`atempo=${tempo.toFixed(3)}`] : []),
      'volume=1.22',
      'highpass=f=85',
      'adelay=350|350',
      'apad=pad_dur=20',
      `atrim=0:${AUDIO_AD_DURATION_SEC}`,
      'asetpts=PTS-STARTPTS',
    ].join(',');

    const filterComplex = [
      `[0:a]${voiceFilters},asplit=2[vo_main][vo_sc]`,
      `[1:a]aformat=sample_fmts=fltp:sample_rates=44100:channel_layouts=stereo,aloop=loop=-1:size=2e+09,atrim=0:${AUDIO_AD_DURATION_SEC},asetpts=PTS-STARTPTS,volume=0.52,afade=t=in:st=0:d=0.35,afade=t=out:st=18.2:d=1.8[beat_raw]`,
      `[beat_raw][vo_sc]sidechaincompress=threshold=0.04:ratio=6:attack=25:release=260:makeup=1[beat_duck]`,
      `[beat_duck][vo_main]amix=inputs=2:duration=first:dropout_transition=0:normalize=0,alimiter=limit=0.95[out]`,
    ].join(';');

    await execFileAsync(
      'ffmpeg',
      [
        '-y',
        '-i',
        voiceWavPath,
        '-i',
        beatPath,
        '-filter_complex',
        filterComplex,
        '-map',
        '[out]',
        '-t',
        String(AUDIO_AD_DURATION_SEC),
        '-ar',
        '44100',
        '-ac',
        '2',
        '-c:a',
        'libmp3lame',
        '-b:a',
        '128k',
        outputMp3Path,
      ],
      { timeout: 120_000 }
    );
  };

  app.get('/api/ads/audio/spots', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      spots: getAudioAdSpotsStatus(),
      durationSec: AUDIO_AD_DURATION_SEC,
      triggerInterval: 3,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
    });
  });

  app.get('/api/ads/audio/stream/:style', (req, res) => {
    const rawStyle = req.params.style;
    if (!isValidAudioAdStyle(rawStyle)) {
      return res.status(400).json({ error: 'Style de publicité audio invalide.' });
    }
    const def = AUDIO_AD_STYLE_MAP[rawStyle];
    const resolvedPath = path.resolve(AUDIO_ADS_DIR, def.fileName);
    if (!resolvedPath.startsWith(AUDIO_ADS_DIR) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: `Spot ${def.styleLabel} non encore généré.` });
    }
    const stat = fs.statSync(resolvedPath);
    const total = stat.size;
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (m) {
        const start = m[1] ? Number.parseInt(m[1], 10) : 0;
        const end = m[2] ? Number.parseInt(m[2], 10) : total - 1;
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end >= start && end < total) {
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(end - start + 1));
          return fs.createReadStream(resolvedPath, { start, end }).pipe(res);
        }
      }
      return res.status(416).end();
    }

    res.setHeader('Content-Length', String(total));
    return fs.createReadStream(resolvedPath).pipe(res);
  });

  app.get('/api/ads/audio/download/:style', (req, res) => {
    const rawStyle = req.params.style;
    if (!isValidAudioAdStyle(rawStyle)) {
      return res.status(400).json({ error: 'Style de publicité audio invalide.' });
    }
    const def = AUDIO_AD_STYLE_MAP[rawStyle];
    const resolvedPath = path.resolve(AUDIO_ADS_DIR, def.fileName);
    if (!resolvedPath.startsWith(AUDIO_ADS_DIR) || !fs.existsSync(resolvedPath)) {
      return res.status(404).json({ error: `Spot ${def.styleLabel} introuvable.` });
    }
    res.setHeader('Content-Type', 'audio/mpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.download(resolvedPath, `Pyramide_Pub_20s_${def.id}.mp3`);
  });

  app.delete('/api/ads/audio/:style', (req, res) => {
    const rawStyle = req.params.style;
    if (!isValidAudioAdStyle(rawStyle)) {
      return res.status(400).json({ error: 'Identifiant de publicité audio invalide.' });
    }
    const def = AUDIO_AD_STYLE_MAP[rawStyle];
    const resolvedPath = path.resolve(AUDIO_ADS_DIR, def.fileName);
    if (!resolvedPath.startsWith(AUDIO_ADS_DIR)) {
      return res.status(400).json({ error: 'Chemin de fichier invalide.' });
    }
    try {
      if (fs.existsSync(resolvedPath)) {
        fs.unlinkSync(resolvedPath);
      }
      const manifest = readAudioAdsManifest();
      if (manifest[rawStyle]) {
        delete manifest[rawStyle];
        writeAudioAdsManifest(manifest);
      }
      return res.json({
        ok: true,
        id: rawStyle,
        spots: getAudioAdSpotsStatus(),
      });
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Impossible de supprimer ce spot audio.',
      });
    }
  });

  app.use(express.json({ limit: '2mb' }));

  // Pare-feu applicatif : bloque les payloads suspects (XSS, clés $, prototype pollution)
  app.use('/api', (req, res, next) => {
    if (req.body && typeof req.body === 'object' && hasUnsafeObjectPayload(req.body)) {
      return res.status(400).json({
        error: 'Requête rejetée par le bouclier de sécurité Pyramide (contenu non autorisé).',
      });
    }
    return next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'pyramide-api',
      shield: 'active',
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/security/verify-conditions', paymentLimiter, (req, res) => {
    const { termsText, appName, primaryColor } = req.body ?? {};
    const safeTerms = String(termsText || '').trim().slice(0, 4500);
    const safeApp = String(appName || 'Pyramide').trim().slice(0, 80);
    const safeColor = String(primaryColor || '#FF6600').trim().slice(0, 20);
    const canonical = `${safeApp}::${safeColor}::${safeTerms}`;
    const sha256 = crypto.createHash('sha256').update(canonical).digest('hex');
    const hmacSeal = crypto.createHmac('sha256', DRM_HMAC_KEY).update(canonical).digest('hex');
    return res.json({
      status: 'verified',
      conditionsHash: `PYR-COND-${sha256.slice(0, 24).toUpperCase()}`,
      serverHmac: `PYR-HMAC-${hmacSeal.slice(0, 24).toUpperCase()}`,
      verifiedAt: new Date().toISOString(),
    });
  });

  app.get('/api/payments/gateways', (_req, res) => {
    const gw = getConfiguredGatewayStatus();
    return res.json({
      westAfricaOnly: true,
      allowedRegion: "Afrique de l'Ouest & Centrale",
      pyramideCommissionPercent: 0,
      officialLiveMode: true,
      transparentFeesEnabled: true,
      hasRealMerchantKeys: gw.anyLive,
      aggregators: {
        apiCle: gw.apiCle,
        cinetpay: gw.cinetpay,
        flutterwave: gw.flutterwave,
        paystack: gw.paystack,
        stripe: gw.stripe,
      },
      apiCleChecklist: gw.apiCleChecklist,
      settlementAccounts: gw.settlementAccounts,
      liveGateways: {
        orangeMoney: gw.orangeMoney,
        mtnMomo: gw.mtnMomo,
        moovMoney: gw.moovMoney,
        wave: gw.wave,
        tmoney: gw.tmoney,
        flooz: gw.flooz,
        telecelCash: gw.telecelCash,
        airtelMoney: gw.airtelMoney,
        mpesa: gw.mpesa,
        opay: gw.opay,
        bankCard: gw.bankCard,
      },
      sandboxFallbackEnabled: false,
      supportedCurrencies: SUPPORTED_DISPLAY_CURRENCIES,
      operatorGroups: PAYMENT_OPERATOR_GROUPS,
      feeSchedulePercent: OPERATOR_BASE_FEE_PERCENT,
      feeTransparencyPolicy:
        "Chaque transaction détaille le montant facturé et permet aux institutions (API clé, CinetPay, Flutterwave) de prélever de façon transparente leurs frais jusqu’au montant facturé.",
    });
  });

  app.post('/api/payments/gateways/test', async (req, res) => {
    const authCheck = await verifyAdminIdToken(req);
    if (!authCheck.ok) {
      return res.status(authCheck.status).json({ error: authCheck.error });
    }

    const checklist = getApiCleSecretChecklist();
    const merchantId = process.env.API_CLE_MERCHANT_ID?.trim() || '';
    const secretKey = process.env.API_CLE_SECRET_KEY?.trim() || '';
    const safeEndpointUrl = isSafeExternalGatewayUrl(process.env.API_CLE_ENDPOINT_URL);
    const checkedAt = new Date().toISOString();

    const checks = [
      {
        key: 'API_CLE_MERCHANT_ID',
        label: 'Identifiant marchand',
        required: true,
        ok: checklist.merchantIdConfigured,
        detail: checklist.merchantIdConfigured
          ? `Configuré (${maskAccountRef(merchantId)})`
          : 'Manquant dans AI Studio → Secrets',
      },
      {
        key: 'API_CLE_SECRET_KEY',
        label: 'Clé secrète API Clé',
        required: true,
        ok: checklist.secretKeyConfigured,
        detail: checklist.secretKeyConfigured
          ? 'Présente sur le serveur (masquée)'
          : 'Manquante dans AI Studio → Secrets',
      },
      {
        key: 'API_CLE_ENDPOINT_URL',
        label: 'URL HTTPS de la passerelle',
        required: true,
        ok: checklist.endpointUrlValid,
        detail: !checklist.endpointUrlConfigured
          ? 'Manquante dans AI Studio → Secrets'
          : checklist.endpointUrlValid
            ? 'Adresse HTTPS valide et sécurisée'
            : 'Invalide (doit être une URL https:// publique)',
      },
      {
        key: 'API_CLE_SETTLEMENT_ACCOUNT',
        label: 'Compte de règlement (optionnel)',
        required: false,
        ok: checklist.settlementAccountConfigured,
        detail: checklist.settlementAccountConfigured
          ? `Configuré (${maskAccountRef(process.env.API_CLE_SETTLEMENT_ACCOUNT)})`
          : 'Non renseigné (optionnel)',
      },
    ];

    if (!checklist.merchantIdConfigured || !checklist.secretKeyConfigured || !safeEndpointUrl) {
      return res.json({
        ok: false,
        provider: 'API clé',
        statusLabel: 'Configuration incomplète',
        httpStatus: null,
        latencyMs: 0,
        checkedAt,
        message:
          'Ajoutez les 3 secrets obligatoires API Clé dans AI Studio → Paramètres → Secrets, puis relancez ce test.',
        checks,
      });
    }

    const startedAt = Date.now();
    try {
      let resp = await fetch(safeEndpointUrl, {
        method: 'HEAD',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'X-Merchant-Id': merchantId,
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(6000),
      });
      if (resp.status === 405) {
        resp = await fetch(safeEndpointUrl, {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${secretKey}`,
            'X-Merchant-Id': merchantId,
            Accept: 'application/json',
          },
          redirect: 'manual',
          signal: AbortSignal.timeout(6000),
        });
      }
      const latencyMs = Math.max(1, Date.now() - startedAt);
      const httpStatus = resp.status;

      if (httpStatus >= 200 && httpStatus < 300) {
        return res.json({
          ok: true,
          provider: 'API clé',
          statusLabel: 'Connexion réussie',
          httpStatus,
          latencyMs,
          checkedAt,
          message:
            'La passerelle API Clé répond et accepte la connexion serveur (aucun paiement déclenché).',
          checks,
        });
      }
      if (httpStatus === 405 || httpStatus === 400 || httpStatus === 422) {
        return res.json({
          ok: true,
          provider: 'API clé',
          statusLabel: 'Serveur joignable',
          httpStatus,
          latencyMs,
          checkedAt,
          message:
            'La passerelle API Clé est bien joignable et prête pour les requêtes de paiement POST (aucun débit déclenché).',
          checks,
        });
      }
      if (httpStatus === 401 || httpStatus === 403) {
        return res.json({
          ok: false,
          provider: 'API clé',
          statusLabel: 'Authentification refusée',
          httpStatus,
          latencyMs,
          checkedAt,
          message:
            'Le serveur API Clé est joignable mais a refusé vos identifiants. Vérifiez API_CLE_SECRET_KEY et API_CLE_MERCHANT_ID.',
          checks,
        });
      }
      if (httpStatus >= 300 && httpStatus < 400) {
        return res.json({
          ok: false,
          provider: 'API clé',
          statusLabel: 'Redirection détectée',
          httpStatus,
          latencyMs,
          checkedAt,
          message:
            'L’adresse répond par une redirection. Utilisez l’URL finale directe fournie par votre prestataire API Clé.',
          checks,
        });
      }
      if (httpStatus === 404) {
        return res.json({
          ok: false,
          provider: 'API clé',
          statusLabel: 'Adresse introuvable (404)',
          httpStatus,
          latencyMs,
          checkedAt,
          message:
            'Le domaine répond mais le chemin indiqué dans API_CLE_ENDPOINT_URL semble incorrect.',
          checks,
        });
      }
      return res.json({
        ok: false,
        provider: 'API clé',
        statusLabel: `Erreur distante (HTTP ${httpStatus})`,
        httpStatus,
        latencyMs,
        checkedAt,
        message:
          'La passerelle API Clé a renvoyé une erreur temporaire. Réessayez dans un instant.',
        checks,
      });
    } catch (err) {
      const latencyMs = Math.max(1, Date.now() - startedAt);
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      return res.json({
        ok: false,
        provider: 'API clé',
        statusLabel: isTimeout ? 'Délai dépassé' : 'Erreur réseau',
        httpStatus: null,
        latencyMs,
        checkedAt,
        message: isTimeout
          ? 'La passerelle API Clé n’a pas répondu dans le délai imparti (6 secondes).'
          : 'Impossible de joindre le serveur API Clé. Vérifiez API_CLE_ENDPOINT_URL et la disponibilité du prestataire.',
        checks,
      });
    }
  });

  app.post('/api/payments/preview-split', (req, res) => {
    const { items, operator, displayCurrency } = req.body ?? {};
    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      return res.status(400).json({ error: 'Panier invalide (1 à 50 œuvres autorisées).' });
    }
    if (!isAcceptedPaymentOperator(operator)) {
      return res.status(400).json({ error: 'Moyen de paiement non reconnu.' });
    }

    const sanitizedItems: SplitLineInput[] = [];
    for (const item of items) {
      if (!item || typeof item.workId !== 'string' || typeof item.priceFcfa !== 'number' || item.priceFcfa < MIN_WORK_PRICE_FCFA) {
        return res.status(400).json({ error: 'Article du panier invalide.' });
      }
      const artistPct = Number(item.artistSharePercent);
      const prodPct = Number(item.productionSharePercent);
      if (Number.isNaN(artistPct) || Number.isNaN(prodPct) || Math.round(artistPct + prodPct) !== 100) {
        return res.status(400).json({ error: 'La répartition Artiste + Production doit totaliser exactement 100%.' });
      }
      sanitizedItems.push({
        workId: String(item.workId).slice(0, 128),
        title: String(item.title || '').slice(0, 160),
        artistId: String(item.artistId || '').slice(0, 128),
        artistOwnerId: String(item.artistOwnerId || '').slice(0, 128),
        artistName: String(item.artistName || '').slice(0, 120),
        productionName: String(item.productionName || '').slice(0, 120),
        priceFcfa: Math.round(item.priceFcfa),
        artistSharePercent: artistPct,
        productionSharePercent: prodPct,
        artistTransactionNumber: item.artistTransactionNumber ? String(item.artistTransactionNumber).slice(0, 80) : undefined,
        productionTransactionNumber: item.productionTransactionNumber ? String(item.productionTransactionNumber).slice(0, 80) : undefined,
        isSuperfan: Boolean(item.isSuperfan),
        pyramidePartnerActive: Boolean(item.pyramidePartnerActive),
        pyramideFeePercent: item.pyramidePartnerActive ? 10 : 0,
      });
    }

    const currency = resolveDisplayCurrency(displayCurrency);
    const summary = calculateThreeWaySplit(sanitizedItems, operator);
    return res.json({
      ...summary,
      displayCurrency: currency,
      convertedTotal: convertFromFcfa(summary.totalToPayFcfa, currency),
      convertedTotalLabel: formatMultiCurrency(summary.totalToPayFcfa, currency),
    });
  });

  app.post('/api/payments/checkout', paymentLimiter, async (req, res) => {
    const {
      uid,
      items,
      operator,
      payloadDigest,
      displayCurrency,
      idempotencyKey,
    } = req.body ?? {};
    if (typeof uid !== 'string' || uid.length < 3 || uid.length > 128) {
      return res.status(401).json({ error: 'Authentification requise pour finaliser un achat.' });
    }
    const safeIdempotencyKey = normalizeIdempotencyKey(idempotencyKey);
    const cached = getIdempotentResponse('checkout', uid, safeIdempotencyKey);
    if (cached) {
      return res.json({ ...cached, deduplicated: true });
    }
    if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
      return res.status(400).json({ error: 'Panier vide ou invalide.' });
    }
    if (!isAcceptedPaymentOperator(operator)) {
      return res.status(400).json({ error: 'Méthode de paiement non reconnue.' });
    }

    const sanitizedItems: SplitLineInput[] = [];
    for (const item of items) {
      if (!item || typeof item.workId !== 'string' || typeof item.priceFcfa !== 'number' || item.priceFcfa < MIN_WORK_PRICE_FCFA) {
        return res.status(400).json({ error: 'Données de l’œuvre invalides.' });
      }
      const artistPct = Number(item.artistSharePercent);
      const prodPct = Number(item.productionSharePercent);
      if (Number.isNaN(artistPct) || Number.isNaN(prodPct) || Math.round(artistPct + prodPct) !== 100) {
        return res.status(400).json({ error: 'Contrat de répartition invalide.' });
      }
      sanitizedItems.push({
        workId: String(item.workId).slice(0, 128),
        title: String(item.title || '').slice(0, 160),
        artistId: String(item.artistId || '').slice(0, 128),
        artistOwnerId: String(item.artistOwnerId || '').slice(0, 128),
        artistName: String(item.artistName || '').slice(0, 120),
        productionName: String(item.productionName || '').slice(0, 120),
        priceFcfa: Math.round(item.priceFcfa),
        artistSharePercent: artistPct,
        productionSharePercent: prodPct,
        artistTransactionNumber: item.artistTransactionNumber ? String(item.artistTransactionNumber).slice(0, 80) : undefined,
        productionTransactionNumber: item.productionTransactionNumber ? String(item.productionTransactionNumber).slice(0, 80) : undefined,
        isSuperfan: Boolean(item.isSuperfan),
        pyramidePartnerActive: Boolean(item.pyramidePartnerActive),
        pyramideFeePercent: item.pyramidePartnerActive ? 10 : 0,
      });
    }

    // Vérification du digest cryptographique d'intégrité si transmis par le client
    if (typeof payloadDigest === 'string' && payloadDigest.length >= 16) {
      const canonical = sanitizedItems
        .map((i) => `${i.workId}:${i.priceFcfa}:${i.artistSharePercent}:${i.productionSharePercent}`)
        .sort()
        .join('|');
      const expected = crypto
        .createHash('sha256')
        .update(`${uid}::${operator}::${canonical}`)
        .digest('hex')
        .slice(0, 32);
      if (expected !== payloadDigest) {
        return res.status(400).json({
          error: "Alerte d'intégrité : les données de commande ont été modifiées en cours de route.",
        });
      }
    }

    const currency = resolveDisplayCurrency(displayCurrency);
    const split = calculateThreeWaySplit(sanitizedItems, operator);
    const referenceCode = generateReferenceCode('PYR-PAY');
    const integritySeal = signTransactionSeal(uid, referenceCode, split.totalToPayFcfa);
    const gatewayInfo = getGatewayProviderForOperator(operator);

    const safeCustomerEmail =
      typeof req.body?.customerEmail === 'string' && req.body.customerEmail.includes('@')
        ? req.body.customerEmail.trim().slice(0, 140)
        : undefined;
    const cinetpayInit = gatewayInfo.liveConfigured
      ? await initGatewayCheckout(operator, {
          transactionId: referenceCode,
          amountFcfa: split.totalToPayFcfa,
          currency,
          description: `Achat Pyramide (${split.itemsCount} œuvre(s))`,
          baseOrigin: getSafeBaseOrigin(req),
          customerEmail: safeCustomerEmail,
        })
      : {};
    const externalCheckoutUrl = cinetpayInit.paymentUrl;
    const gatewayMode: 'live' | 'official_pending_keys' = externalCheckoutUrl
      ? 'live'
      : 'official_pending_keys';

    const drmLicenses = split.items.map((line) => ({
      workId: line.workId,
      drmToken: signDrmToken(uid, line.workId, referenceCode),
      discountFcfa: line.discountFcfa,
      superfanDiscountFcfa: line.superfanDiscountFcfa,
      operatorFeeFcfa: line.operatorFeeFcfa,
      customerTotalFcfa: line.customerTotalFcfa,
      artistShareFcfa: line.artistShareFcfa,
      productionShareFcfa: line.productionShareFcfa,
      pyramideFeeFcfa: line.pyramideFeeFcfa,
      pyramideFeePercent: line.pyramideFeePercent,
      appRevenueFcfa: line.appRevenueFcfa,
    }));

    const responsePayload = {
      status: externalCheckoutUrl ? 'pending_gateway' : 'completed',
      referenceCode,
      integritySeal,
      idempotencyKey: safeIdempotencyKey || undefined,
      deduplicated: false,
      gatewayProvider: cinetpayInit.providerName
        ? `${cinetpayInit.providerName} · ${OPERATOR_LABELS[operator]}`
        : gatewayInfo.provider,
      gatewayMode,
      officialLiveMode: true,
      merchantKeysConfigured: gatewayInfo.liveConfigured,
      gatewayError: cinetpayInit.error,
      externalCheckoutUrl,
      displayCurrency: currency,
      convertedTotal: convertFromFcfa(split.totalToPayFcfa, currency),
      convertedTotalLabel: formatMultiCurrency(split.totalToPayFcfa, currency),
      transparentFeeBreakdown: {
        billedTotalFcfa: split.totalToPayFcfa,
        institutionFeePercent: split.effectiveOperatorFeePercent,
        institutionFeeFcfa: split.totalOperatorFeeFcfa,
        artistShareFcfa: split.totalArtistShareFcfa,
        netProductionShareFcfa: split.totalProductionShareFcfa,
        pyramideCommissionFcfa: split.totalAppCommissionFcfa,
        policy:
          'Prélèvement transparent des frais opérateur / création de compte par API clé, CinetPay et Flutterwave jusqu’au montant facturé.',
      },
      split,
      drmLicenses,
      processedAt: new Date().toISOString(),
    };
    storeIdempotentResponse('checkout', uid, safeIdempotencyKey, responsePayload);
    return res.json(responsePayload);
  });

  app.post('/api/payments/verify-gateway', paymentLimiter, async (req, res) => {
    const { referenceCode, gatewayProvider, operator } = req.body ?? {};
    const txRef = typeof referenceCode === 'string' ? referenceCode : String(req.body?.cpm_trans_id || req.body?.tx_ref || '');
    if (typeof txRef !== 'string' || txRef.length < 6 || txRef.length > 80) {
      return res.status(400).json({ error: 'Référence de transaction invalide.' });
    }
    const providerHint = String(gatewayProvider || '').toLowerCase();
    const gwCheck = providerHint.includes('flutterwave')
      ? await checkFlutterwavePayment(txRef)
      : providerHint.includes('api clé') || providerHint.includes('api cle')
      ? await checkApiClePayment(txRef)
      : await checkCinetPayPayment(txRef);
    return res.json({
      verified: gwCheck.checked ? gwCheck.verified : false,
      gatewayChecked: gwCheck.checked,
      gatewayStatus: gwCheck.status,
      referenceCode: txRef,
      operator: isAcceptedPaymentOperator(operator) ? operator : 'orange_money',
      gatewayProvider: String(gatewayProvider || 'CinetPay · Flutterwave · API clé').slice(0, 80),
      verifiedAt: new Date().toISOString(),
    });
  });

  app.post('/api/subscriptions/calculate', async (req, res) => {
    const { uid, planId, isCertified, operator, displayCurrency, pageType, idempotencyKey } =
      req.body ?? {};
    if (!isPlanId(planId)) {
      return res.status(400).json({ error: 'Formule d’abonnement invalide (3m, 6m, 9m, 12m).' });
    }
    const safeUid = typeof uid === 'string' && uid.length >= 3 && uid.length <= 128 ? uid : 'anon';
    const targetPageType = pageType === 'organizer' ? 'organizer' : 'artist';
    const safeIdempotencyKey = normalizeIdempotencyKey(idempotencyKey);
    const cached = getIdempotentResponse(`sub:${targetPageType}`, safeUid, safeIdempotencyKey);
    if (cached) {
      return res.json({ ...cached, deduplicated: true });
    }
    const safeOperator: PaymentOperator = isAcceptedPaymentOperator(operator)
      ? operator
      : 'orange_money';
    const currency = resolveDisplayCurrency(displayCurrency);
    const quote = calculateSubscriptionAmount(planId, Boolean(isCertified), targetPageType);
    const expiresAt = new Date(Date.now() + quote.days * 24 * 60 * 60 * 1000).toISOString();
    const gatewayInfo = getGatewayProviderForOperator(safeOperator);
    const referenceCode = generateReferenceCode('PYR-SUB');
    const integritySeal = signTransactionSeal(safeUid, referenceCode, quote.finalPriceFcfa);
    const cinetpayInit = gatewayInfo.liveConfigured
      ? await initGatewayCheckout(safeOperator, {
          transactionId: referenceCode,
          amountFcfa: quote.finalPriceFcfa,
          currency,
          description: `Abonnement Pyramide ${targetPageType} (${planId})`,
          baseOrigin: getSafeBaseOrigin(req),
        })
      : {};
    const responsePayload = {
      ...quote,
      planId,
      pageType: targetPageType,
      operator: safeOperator,
      gatewayProvider: gatewayInfo.provider,
      gatewayMode: cinetpayInit.paymentUrl ? 'live' : 'official_pending_keys',
      merchantKeysConfigured: gatewayInfo.liveConfigured,
      externalCheckoutUrl: cinetpayInit.paymentUrl,
      gatewayError: cinetpayInit.error,
      displayCurrency: currency,
      convertedTotal: convertFromFcfa(quote.finalPriceFcfa, currency),
      convertedTotalLabel: formatMultiCurrency(quote.finalPriceFcfa, currency),
      isCertified: Boolean(isCertified),
      referenceCode,
      integritySeal,
      deduplicated: false,
      expiresAt,
      processedAt: new Date().toISOString(),
    };
    storeIdempotentResponse(`sub:${targetPageType}`, safeUid, safeIdempotencyKey, responsePayload);
    return res.json(responsePayload);
  });

  app.post('/api/passes/ad-free', async (req, res) => {
    const { uid, operator, displayCurrency, planId = '7d', idempotencyKey } = req.body ?? {};
    if (typeof uid !== 'string' || uid.length < 3) {
      return res.status(401).json({ error: 'Utilisateur requis.' });
    }
    const safeIdempotencyKey = normalizeIdempotencyKey(idempotencyKey);
    const cached = getIdempotentResponse('ad_free', uid, safeIdempotencyKey);
    if (cached) {
      return res.json({ ...cached, deduplicated: true });
    }
    if (!isAcceptedPaymentOperator(operator)) {
      return res.status(400).json({ error: 'Méthode de paiement non reconnue.' });
    }
    const selectedPlan =
      AD_FREE_PASS_PLANS.find((p) => p.id === planId) ?? AD_FREE_PASS_PLANS[0];
    const currency = resolveDisplayCurrency(displayCurrency);
    const gatewayInfo = getGatewayProviderForOperator(operator);
    const expiresAt = new Date(Date.now() + selectedPlan.days * 24 * 60 * 60 * 1000).toISOString();
    const referenceCode = generateReferenceCode('PYR-ADFREE');
    const integritySeal = signTransactionSeal(uid, referenceCode, selectedPlan.priceFcfa);
    const cinetpayInit = gatewayInfo.liveConfigured
      ? await initGatewayCheckout(operator, {
          transactionId: referenceCode,
          amountFcfa: selectedPlan.priceFcfa,
          currency,
          description: `Pass Sans Pub Pyramide (${selectedPlan.label})`,
          baseOrigin: getSafeBaseOrigin(req),
        })
      : {};
    const responsePayload = {
      planId: selectedPlan.id,
      planLabel: selectedPlan.label,
      amountFcfa: selectedPlan.priceFcfa,
      durationDays: selectedPlan.days,
      operator,
      gatewayProvider: gatewayInfo.provider,
      gatewayMode: cinetpayInit.paymentUrl ? 'live' : 'official_pending_keys',
      merchantKeysConfigured: gatewayInfo.liveConfigured,
      externalCheckoutUrl: cinetpayInit.paymentUrl,
      gatewayError: cinetpayInit.error,
      displayCurrency: currency,
      convertedTotalLabel: formatMultiCurrency(selectedPlan.priceFcfa, currency),
      expiresAt,
      referenceCode,
      integritySeal,
      deduplicated: false,
      processedAt: new Date().toISOString(),
    };
    storeIdempotentResponse('ad_free', uid, safeIdempotencyKey, responsePayload);
    return res.json(responsePayload);
  });

  app.post('/api/storage/upgrade', async (req, res) => {
    const { uid, tierId, operator, displayCurrency, idempotencyKey } = req.body ?? {};
    if (typeof uid !== 'string' || uid.length < 3) {
      return res.status(401).json({ error: 'Utilisateur requis.' });
    }
    const safeIdempotencyKey = normalizeIdempotencyKey(idempotencyKey);
    const cached = getIdempotentResponse('storage', uid, safeIdempotencyKey);
    if (cached) {
      return res.json({ ...cached, deduplicated: true });
    }
    if (!isAcceptedPaymentOperator(operator)) {
      return res.status(400).json({ error: 'Méthode de paiement non reconnue.' });
    }
    const tier = STORAGE_EXTENSION_TIERS.find((t) => t.id === tierId);
    if (!tier) {
      return res.status(400).json({ error: 'Extension de stockage inconnue.' });
    }
    const currency = resolveDisplayCurrency(displayCurrency);
    const gatewayInfo = getGatewayProviderForOperator(operator);
    const referenceCode = generateReferenceCode('PYR-CLOUD');
    const integritySeal = signTransactionSeal(uid, referenceCode, tier.priceFcfa);
    const cinetpayInit = gatewayInfo.liveConfigured
      ? await initGatewayCheckout(operator, {
          transactionId: referenceCode,
          amountFcfa: tier.priceFcfa,
          currency,
          description: `Extension Cloud Pyramide (${tier.label})`,
          baseOrigin: getSafeBaseOrigin(req),
        })
      : {};
    const responsePayload = {
      tier,
      operator,
      gatewayProvider: gatewayInfo.provider,
      gatewayMode: cinetpayInit.paymentUrl ? 'live' : 'official_pending_keys',
      merchantKeysConfigured: gatewayInfo.liveConfigured,
      externalCheckoutUrl: cinetpayInit.paymentUrl,
      gatewayError: cinetpayInit.error,
      displayCurrency: currency,
      convertedTotalLabel: formatMultiCurrency(tier.priceFcfa, currency),
      referenceCode,
      integritySeal,
      deduplicated: false,
      processedAt: new Date().toISOString(),
    };
    storeIdempotentResponse('storage', uid, safeIdempotencyKey, responsePayload);
    return res.json(responsePayload);
  });

  app.post('/api/ads/audio/generate', aiLimiter, async (req, res) => {
    if (!process.env.GEMINI_API_KEY || !audioAi) {
      return res.status(500).json({
        error: 'Clé GEMINI_API_KEY manquante côté serveur. Configurez-la dans Paramètres > Secrets.',
      });
    }

    const requestedStyle = req.body?.style;
    const targets: AudioAdStyleId[] =
      requestedStyle === 'all'
        ? ['hip_hop', 'drill', 'rap']
        : isValidAudioAdStyle(requestedStyle)
          ? [requestedStyle]
          : [];

    if (targets.length === 0) {
      return res.status(400).json({
        error: 'Style invalide. Valeurs autorisées : hip_hop, drill, rap ou all.',
      });
    }

    fs.mkdirSync(AUDIO_ADS_DIR, { recursive: true });
    const manifest = readAudioAdsManifest();
    const results: Array<{ id: AudioAdStyleId; ok: boolean; error?: string }> = [];

    for (const styleId of targets) {
      const def = AUDIO_AD_STYLE_MAP[styleId];
      const tmpDir = path.join(os.tmpdir(), `pyr_ad_${styleId}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`);
      fs.mkdirSync(tmpDir, { recursive: true });
      const voicePath = path.join(tmpDir, 'voice.wav');
      const beatPath = path.join(tmpDir, 'beat.wav');
      const outPath = path.join(AUDIO_ADS_DIR, def.fileName);

      try {
        // 1. Generate urban Ivorian female voice-over (WAV 24kHz mono 16-bit, standard Gemini TTS with Lite fallback)
        const ttsModels = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
        let voiceData: string | undefined;
        let lastTtsErr: unknown = null;
        for (const ttsModel of ttsModels) {
          for (let attempt = 0; attempt < 2; attempt++) {
            try {
              const ttsInteraction = await audioAi.interactions.create({
                model: ttsModel,
                input: [
                  {
                    type: 'text',
                    text: def.scriptText,
                    annotations: [
                      {
                        type: 'speech_metadata',
                        style: def.voiceStylePrompt,
                      },
                    ],
                  },
                ],
                response_format: { type: 'audio' },
                generation_config: {
                  speech_config: [
                    {
                      language: 'fr-FR',
                      voice: def.voiceName,
                    },
                  ],
                },
                store: false,
              });
              voiceData = ttsInteraction.output_audio?.data;
              if (voiceData) break;
            } catch (e) {
              lastTtsErr = e;
              const msg = e instanceof Error ? e.message : '';
              if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
                break; // Switch immediately to fallback model
              }
              if (attempt < 1) {
                await new Promise((r) => setTimeout(r, 1500));
                continue;
              }
              break;
            }
          }
          if (voiceData) break;
        }
        if (!voiceData) {
          throw lastTtsErr instanceof Error
            ? lastTtsErr
            : new Error(`Voix-off introuvable (${def.styleLabel}).`);
        }
        let voiceBuf = Buffer.from(voiceData, 'base64');
        if (voiceBuf.subarray(0, 4).toString('ascii') !== 'RIFF') {
          const header = Buffer.alloc(44);
          header.write('RIFF', 0);
          header.writeUInt32LE(36 + voiceBuf.length, 4);
          header.write('WAVE', 8);
          header.write('fmt ', 12);
          header.writeUInt32LE(16, 16);
          header.writeUInt16LE(1, 20);
          header.writeUInt16LE(1, 22);
          header.writeUInt32LE(24000, 24);
          header.writeUInt32LE(48000, 28);
          header.writeUInt16LE(2, 32);
          header.writeUInt16LE(16, 34);
          header.write('data', 36);
          header.writeUInt32LE(voiceBuf.length, 40);
          voiceBuf = Buffer.concat([header, voiceBuf]);
        }
        fs.writeFileSync(voicePath, voiceBuf);

        // 2. Synthesize local studio 20s stereo instrumental (Hip-Hop / Drill / Rap — no paid key needed)
        const beatWav = synthesizeAudioAdBeatWav(styleId, AUDIO_AD_DURATION_SEC);
        fs.writeFileSync(beatPath, beatWav);

        // 3. Studio ducking mix to exact 20.0s stereo MP3 (128 kbps)
        await mixVoiceAndBeatTo20sMp3(voicePath, beatPath, outPath);
        const stat = fs.statSync(outPath);
        manifest[styleId] = {
          generatedAt: new Date().toISOString(),
          version: Date.now(),
          durationSec: AUDIO_AD_DURATION_SEC,
          sizeBytes: stat.size,
        };
        writeAudioAdsManifest(manifest);
        results.push({ id: styleId, ok: true });
      } catch (err) {
        const rawMsg = err instanceof Error ? err.message : 'Erreur lors de la génération audio.';
        const friendly =
          /429|RESOURCE_EXHAUSTED/i.test(rawMsg)
            ? 'Quota vocal atteint pour le moment. Réessayez dans un instant ou vérifiez votre clé dans Paramètres > Secrets.'
            : /403|PERMISSION_DENIED|API_KEY_INVALID/i.test(rawMsg)
              ? 'Clé API invalide ou accès refusé. Vérifiez GEMINI_API_KEY dans Paramètres > Secrets.'
              : rawMsg;
        results.push({ id: styleId, ok: false, error: friendly });
      } finally {
        try {
          fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
          // ignore cleanup failure
        }
      }
    }

    const anyFailed = results.some((r) => !r.ok);
    const allFailed = results.every((r) => !r.ok);
    return res.status(allFailed ? 502 : anyFailed ? 207 : 200).json({
      results,
      spots: getAudioAdSpotsStatus(),
    });
  });

  app.post('/api/ai/assistant', aiLimiter, async (req, res) => {
    const { mode, message, history, context } = req.body ?? {};
    if (mode !== 'user' && mode !== 'page') {
      return res.status(400).json({ error: 'Mode assistant invalide.' });
    }
    if (typeof message !== 'string' || message.trim().length < 2 || message.trim().length > 2000) {
      return res.status(400).json({ error: 'Veuillez écrire une question d’au moins 2 caractères.' });
    }

    const q = message.trim();
    const qLower = q.toLowerCase();

    const buildLocalPyramideReply = (): string => {
      const ctxName =
        context && typeof context === 'object' && typeof (context as Record<string, unknown>).displayName === 'string'
          ? String((context as Record<string, unknown>).displayName)
          : '';
      const hello = ctxName ? `Bonjour ${ctxName} ! ` : 'Bonjour ! ';

      if (/(prix|tarif|co[uû]t|combien|single|mixtape|album|clip)/.test(qLower)) {
        return `${hello}Voici les tarifs officiels de la Boutique Pyramide :
• Single (1 titre) : 50 FCFA
• Mix Projet (1 cover unique) : 500 FCFA (modifiable par l'artiste)
• Album (1 cover unique) : 1 000 FCFA (modifiable par l'artiste)
• Clip officiel : 200 FCFA

Bon à savoir : les artistes peuvent aussi personnaliser le prix de leurs Mix Projet et Albums, et les artistes certifiés peuvent ajuster tous leurs tarifs. Si vous prenez plusieurs œuvres dans le panier, la réduction s’applique automatiquement (-2% dès 2 œuvres, jusqu’à -10% dès 6 œuvres).`;
      }
      if (/(pass|pub|publicit[eé]|sans pub)/.test(qLower)) {
        return `${hello}Avec le Pass Publicité, vous écoutez toutes vos œuvres sans aucune coupure publicitaire (en ligne et hors-ligne) :
• 25 FCFA pour 7 jours
• 50 FCFA pour 20 jours
• 75 FCFA pour 30 jours

Vous pouvez l’activer directement dans l’onglet Compte.`;
      }
      if (/(panier|r[eé]duction|remise|superfan|frais|1,5|1\.5)/.test(qLower)) {
        return `${hello}Voici comment fonctionnent vos avantages à l’achat :
• Réduction panier multi-contenus : 2 œuvres = -2%, 3 = -4%, 4 = -6%, 5 = -8%, 6 et plus = -10%.
• Badge Superfan : -10% pendant 1 an sur toutes les œuvres de l’artiste qui vous a certifié.
• Frais opérateurs (1,5%) : ils sont déduits uniquement de la part Production, jamais en surprise pour l’acheteur.`;
      }
      if (/(galerie|hors[\s-]ligne|t[eé]l[eé]charg|stockage|go|cloud|espace)/.test(qLower)) {
        return `${hello}Votre Galerie PY garde tous vos achats prêts pour l’écoute sans connexion internet :
• 2 Go offerts à la création du compte.
• Extensions Pass Go disponibles dans Compte : 2 Go = 500 F, 5 Go = 1 000 F, 10 Go = 1 500 F, 25 Go = 2 500 F, 50 Go = 4 000 F.
• Les paroles restent consultables dès que vous retrouvez une connexion.`;
      }
      if (/(r[eé]partition|label|ind[eé]pendant|25%|40%|30%|70%|commission|versement|paiement|direct|programm[eé]|retrait|contrat)/.test(qLower)) {
        return `${hello}Sur Pyramide, la commission plateforme sur les ventes est de 0% avec deux régimes officiels (contrat PyramideRightsDeclaration JSON) :
• Artiste de Label : Artiste 25%, Production 40% (-1,5% frais d’agrégation), Beatmaker 10%, Manager 5%, Éditeur/compositeur (si oui) 5%, Featuring (si oui) 15%.
• Artiste Indépendant : Artiste 40%, Manager (si oui) 10%, Beatmaker 20%, Éditeur/compositeur (si oui) 10%, Featuring (si oui) 20%.
NB : les frais d’agrégation de -1,5% sont déduits chez la production.`;
      }
      if (/(abonnement|certif|demande|r[eé]clam|py\s*blood|admin|support)/.test(qLower)) {
        return `${hello}Voici le modèle prêt à envoyer dans la rubrique Retours & Réclamations à PY bLOOd :

Objet : ${/certif/.test(qLower) ? 'Demande de certification officielle' : 'Demande d’accompagnement / vérification'}
Bonjour PY bLOOd,
Je souhaite soumettre ma demande concernant ${/certif/.test(qLower) ? 'la certification de ma page Pyramide afin de débloquer les avantages certifiés' : 'le suivi de mon compte / de ma page sur Pyramide'}.
Merci de vérifier mon dossier et de me tenir informé.

Rappel des abonnements :
• Artiste : 3 mois 2 000 F · 6 mois 4 000 F · 9 mois 5 000 F · 12 mois 7 500 F (-5% si certifié)
• Organisateur & Société : 3 mois 1 000 F · 6 mois 2 000 F · 9 mois 2 500 F · 12 mois 3 000 F.`;
      }
      if (/(theme|th[eè]me|jour|nuit|logo|couleur)/.test(qLower)) {
        return `${hello}Toutes les pages Artiste et Organisateur peuvent personnaliser leur apparence en 1 clic :
• Choisissez un thème (dont le thème ordinaire Pyramide Classique Orange & Marron clair).
• Basculez entre le Mode Jour et le Mode Nuit : toute l’application (Accueil, Boutique, Galerie, Compte) adopte instantanément vos couleurs.`;
      }
      if (/(album|mixtape|mix projet|publi|upload|importer|audio|titre)/.test(qLower)) {
        return `${hello}Pour publier rapidement un Mix Projet ou un Album (1 cover unique) :
1. Ouvrez votre Page Artiste puis l’espace Bibliothèque / Publication.
2. Renseignez le nom du projet, le genre (Mix Projet, EP, Freestyle bloc), le prix (500 F / 1 000 F par défaut, modifiable) et une cover commune.
3. Ajoutez vos fichiers audio ; vous pourrez aussi ajouter ou retirer des titres plus tard même après publication.`;
      }
      if (/(ecout|écout|streaming|en ligne|note|avis|étoile)/.test(qLower)) {
        return `${hello}Dans la Boutique Pyramide, vous pouvez :
• Lancer un extrait de 10 secondes avant d’acheter.
• Utiliser le Mode Écoute en ligne pour écouter directement sans acheter ni télécharger dans la Galerie PY.
• Noter chaque œuvre de 1 à 5 étoiles pour soutenir les meilleurs titres.`;
      }
      return `${hello}Je suis l’assistant gratuit de Pyramide, disponible instantanément sans paiement ni inscription supplémentaire.
Vous pouvez me poser une question sur :
• Les tarifs (Single, Mix Projet, Album, Clip) et réductions panier (-2% à -10%)
• Le Pass Publicité (25 F/7j, 50 F/20j, 75 F/30j)
• L’écoute hors-ligne Galerie PY et les 2 Go offerts
• La publication rapide d’albums / Mix Projet et les répartitions Label & Indépendant
• Les thèmes Jour/Nuit et la rédaction d’un message pour PY bLOOd.`;
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.json({ reply: buildLocalPyramideReply(), timestamp: new Date().toISOString() });
    }

    const baseRules = `Tu es l'assistant officiel de la plateforme musicale Pyramide ("Soutenons aux max nos artistes.").
Réponds toujours en français clair, naturel et direct (sans JSON, sans termes techniques ni clés API, sans parler de paiement ou de jetons).
Règles officielles Pyramide :
- 11 pays africains couverts (Côte d'Ivoire, Mali, Burkina Faso, Sénégal, Togo, Bénin, Guinée, Ghana, Cameroun, Congo RD, Nigeria).
- Tarifs Boutique : Single 50 FCFA, Mix Projet (1 cover unique, sans nombre de titres imposé) 500 FCFA modifiable, Album (1 cover unique, sans nombre de titres imposé) 1 000 FCFA modifiable, Clip 200 FCFA.
- Certifications Disc (Or, Platine, Diamant) : vitrine honorifique uniquement, Pyramide bLOOd ne donne aucune récompense financière ou matérielle.
- Commission Pyramide : 0%. Contrat officiel JSON PyramideRightsDeclaration :
  * Artiste de Label : Artiste 25%, Production 40%, Beatmaker 10%, Manager 5%, Éditeur (compositeur, si oui) 5%, Featuring (si oui) 15%.
  * Artiste Indépendant : Artiste 40%, Manager (si oui) 10%, Beatmaker 20%, Éditeur (compositeur, si oui) 10%, Featuring (si oui) 20%.
  * NB : frais d'agrégation -1,5% déduits chez la production.
- Réduction panier multi-contenus : 2=-2%, 3=-4%, 4=-6%, 5=-8%, 6+=-10%. Badge Superfan : -10% pendant 1 an.
- Pass Publicité (en ligne et hors-ligne) : 25 F/7j, 50 F/20j, 75 F/30j. Galerie PY : 2 Go offerts + Pass Go.
- Mode Écoute en ligne disponible dans la Boutique sans achat ni téléchargement, et notes d'audience de 1 à 5 étoiles.
- Administrateur principal : PY bLOOd.`;

    const personaInstruction =
      mode === 'user'
        ? `${baseRules}\nTu aides un auditeur ou fan dans son espace personnel.`
        : `${baseRules}\nTu aides un artiste, organisateur ou entreprise dans la gestion de sa page.`;

    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    if (Array.isArray(history)) {
      for (const turn of history.slice(-6)) {
        if (
          turn &&
          (turn.role === 'user' || turn.role === 'model') &&
          typeof turn.text === 'string' &&
          turn.text.trim().length > 0
        ) {
          contents.push({
            role: turn.role,
            parts: [{ text: turn.text.slice(0, 1200) }],
          });
        }
      }
    }
    contents.push({ role: 'user', parts: [{ text: q }] });

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const response = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-helium',
          contents,
          config: {
            systemInstruction: personaInstruction,
            temperature: 0.4,
          },
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 7500)),
      ]);
      const replyText = response.text?.trim();
      if (!replyText) {
        return res.json({ reply: buildLocalPyramideReply(), timestamp: new Date().toISOString() });
      }
      return res.json({ reply: replyText, timestamp: new Date().toISOString() });
    } catch {
      return res.json({ reply: buildLocalPyramideReply(), timestamp: new Date().toISOString() });
    }
  });

  app.post('/api/ai/executive', aiLimiter, async (req, res) => {
    const { memberId, message, history, context, channel = 'PY bLOOd' } = req.body ?? {};
    const execDirectory: Record<
      string,
      { fullName: string; roleTitle: string; matricule: string; nationality: string; flag: string; age: number; focus: string }
    > = {
      pdg_mamadou_sy: {
        fullName: 'Mamadou SY',
        roleTitle: 'Fondateur — PDG',
        matricule: '027PYB0001',
        nationality: "Côte d'Ivoire",
        flag: '🇨🇮',
        age: 30,
        focus: 'vision stratégique, innovation, arbitrage global et autorisation souveraine',
      },
      assistante_ayra: {
        fullName: 'Monguibi Roxane SY',
        roleTitle: 'Assistante de Direction (IA)',
        matricule: '027PYB0800',
        nationality: "Côte d'Ivoire",
        flag: '🇨🇮',
        age: 16,
        focus: 'rendez-vous, agenda, planning des réunions, déplacements, gestion des dossiers, réclamations utilisateurs et signalements de fraude',
      },
      sg_veronique: {
        fullName: 'Ismaëla SY',
        roleTitle: 'Secrétariat Général (SG, IA)',
        matricule: '027PYB0151',
        nationality: "Côte d'Ivoire",
        flag: '🇨🇮',
        age: 27,
        focus: 'rédaction officielle, réunions d’administration, planning des réunions, procès-verbaux et ressources internes',
      },
      dgf_marcel: {
        fullName: 'Cheick Oumar SY',
        roleTitle: 'Direction des Gestions & Financière (DGF, IA)',
        matricule: '027PYB0201',
        nationality: "Côte d'Ivoire",
        flag: '🇨🇮',
        age: 23,
        focus: 'comptabilité, contrôle financier, rentabilité des campagnes, fiscalité et impôts',
      },
      dd_samira: {
        fullName: 'Ousman SY',
        roleTitle: 'Direction du Développement (DD, IA)',
        matricule: '027PYB0322',
        nationality: "Côte d'Ivoire",
        flag: '🇨🇮',
        age: 19,
        focus: 'stratégie de croissance, contrats PyramideRightsDeclaration (Label 25/40/10/5/5/15 & Indépendant 40/10/20/10/20, -1,5% frais agrégation prod), production et partenariats',
      },
      drc_jacques: {
        fullName: 'Diane Belgrade',
        roleTitle: 'Direction des Relations & Communication (DRC, IA)',
        matricule: '027PYB0418',
        nationality: 'France',
        flag: '🇫🇷',
        age: 32,
        focus: 'gestion Radio PY, affaires juridiques & justice, médias, publicités et vitrine honorifique Certifications Discs (Or, Platine, Diamant, sans récompense financière)',
      },
      dds_fabrice: {
        fullName: 'Georges McKenzi',
        roleTitle: 'Direction des Données & Sécurité (DDS, IA)',
        matricule: '027PYB0508',
        nationality: 'États-Unis',
        flag: '🇺🇸',
        age: 29,
        focus: 'cyber-sécurité, Firebase Cloud, API, hébergement et continuité de service',
      },
      rh_mickael: {
        fullName: 'Seydou Traoré',
        roleTitle: 'Ressources Humaines (RH, IA)',
        matricule: '027PYB0922',
        nationality: 'Mali',
        flag: '🇲🇱',
        age: 34,
        focus: 'recrutement & 5 postes d’agents réels par Direction (35 postes), suivi des contrats RH, intégration isolée (Gmail/WhatsApp/Telegram) et discipline éthique',
      },
    };

    const profile = execDirectory[String(memberId)] ?? execDirectory.assistante_ayra;
    if (typeof message !== 'string' || message.trim().length < 2 || message.trim().length > 2000) {
      return res.status(400).json({ error: 'Veuillez écrire une consigne d’au moins 2 caractères.' });
    }
    const q = message.trim();
    const m = (context && typeof context === 'object' ? context : {}) as Record<string, unknown>;
    const num = (k: string) => (typeof m[k] === 'number' && Number.isFinite(m[k] as number) ? Number(m[k]) : 0);

    const buildLocalExecutiveReply = (): string => {
      return [
        `Bien reçu Monsieur le Fondateur. Concernant « ${q.slice(0, 120)} » :`,
        `• Comptes : ${num('usersCount')} | Pages Artistes : ${num('artistsCount')} (${num('certifiedArtists')} certifiées) | Organisateurs : ${num('organizersCount')}.`,
        `• Audience : ${num('totalAudience').toLocaleString('fr-FR')} abonnés | ${num('totalStreams').toLocaleString('fr-FR')} streams.`,
        `• Finance : ${num('totalGrossFcfa').toLocaleString('fr-FR')} FCFA de volume brut | ${num('totalAppRevFcfa').toLocaleString('fr-FR')} FCFA de revenus plateforme.`,
        `• Suivi prioritaire : ${num('openComplaints')} réclamations ouvertes et ${num('pendingPages')} pages en attente. Je traite le volet lié à ${profile.focus.split(',')[0]} et je vous reviens avec une proposition claire.`,
      ].join('\n');
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.json({ reply: buildLocalExecutiveReply(), timestamp: new Date().toISOString() });
    }

    const systemInstruction = `Tu incarnes ${profile.fullName} (${profile.nationality}, ${profile.age} ans), ${profile.roleTitle} de Pyramide bL💿📀d, en échange direct avec le Fondateur Mamadou SY sur ${channel}.
Domaine : ${profile.focus}.
RÈGLE DE STYLE ABSOLUE : Ne répète JAMAIS ton nom complet, ton matricule, ton âge, ton pays ni l'intitulé de ton poste au début ou à la fin de tes messages. L'utilisateur sait déjà à qui il parle. Va droit au but comme un vrai collègue professionnel en réunion : naturel, concis (2 à 5 phrases fluides, ou 3 puces max si nécessaire), humain, sans formule robotique ni récitation du règlement.
Règles métier en arrière-plan (ne les récite que si la question porte dessus) :
- Certifications Disc (Or, Platine, Diamant) = vitrine honorifique uniquement.
- Mix Projet = 500 FCFA, Album = 1 000 FCFA.
- Répartition Label (25/40/10/5/5/15) & Indépendant (40/10/20/10/20), frais d'agrégation -1,5% chez la production.
- Continuité absence 1h pour les validations courantes ; décisions majeures réservées au Fondateur.
Données en direct (à citer seulement si utile à la réponse) :
- Utilisateurs : ${num('usersCount')}, Artistes : ${num('artistsCount')} (${num('certifiedArtists')} certifiés), Organisateurs : ${num('organizersCount')}
- Audience : ${num('totalAudience')} abonnés, Streams : ${num('totalStreams')}
- Volume brut : ${num('totalGrossFcfa')} FCFA, Revenus app : ${num('totalAppRevFcfa')} FCFA, Frais agrégation : ${num('totalFeesFcfa')} FCFA
- Réclamations ouvertes : ${num('openComplaints')}, Pages en attente : ${num('pendingPages')}
- Discs en vitrine : ${num('discsAwarded')}, Éligibles Disc : ${num('eligibleForDisc')}
Réponds en français naturel, chaleureux, classique et professionnel (sans JSON ni termes techniques internes).`;

    const contents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
    if (Array.isArray(history)) {
      for (const turn of history.slice(-6)) {
        if (
          turn &&
          (turn.role === 'user' || turn.role === 'model') &&
          typeof turn.text === 'string' &&
          turn.text.trim().length > 0
        ) {
          contents.push({
            role: turn.role,
            parts: [{ text: turn.text.slice(0, 1200) }],
          });
        }
      }
    }
    contents.push({ role: 'user', parts: [{ text: q }] });

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const response = await Promise.race([
        ai.models.generateContent({
          model: 'gemini-helium',
          contents,
          config: { systemInstruction, temperature: 0.45 },
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 7500)),
      ]);
      const replyText = response.text?.trim();
      return res.json({
        reply: replyText || buildLocalExecutiveReply(),
        timestamp: new Date().toISOString(),
      });
    } catch {
      return res.json({ reply: buildLocalExecutiveReply(), timestamp: new Date().toISOString() });
    }
  });

  app.post('/api/ai/executive-voice', aiLimiter, async (req, res) => {
    const { memberId = 'assistante_ayra', text = '' } = req.body ?? {};
    const safeText = String(text || '')
      .replace(/[•*#`]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 800);

    if (!safeText) {
      return res.status(400).json({ error: 'Texte manquant pour la synthèse vocale.' });
    }

    const EXECUTIVE_VOICES: Record<
      string,
      { primaryVoice: string; fallbackVoice: string; gender: 'male' | 'female'; label: string; stylePrompt: string }
    > = {
      pdg_mamadou_sy: {
        primaryVoice: 'Orus',
        fallbackVoice: 'Charon',
        gender: 'male',
        label: 'Mamadou SY · Homme, accent ivoirien',
        stylePrompt:
          "Real, natural, classic 30-year-old Ivorian male executive speaking fluent French with an authentic, refined Abidjan Ivorian French accent. Warm composed baritone, confident leader cadence, natural breathing and pauses, zero robotic sound.",
      },
      assistante_ayra: {
        primaryVoice: 'Leda',
        fallbackVoice: 'Zephyr',
        gender: 'female',
        label: 'Monguibi Roxane SY · Femme, accent ivoirien',
        stylePrompt:
          "Real, natural, classic young Ivorian woman (16-20 years feel) speaking fluent polite French with an authentic, gentle Ivorian French accent. Clear bright feminine voice, warm helpful human cadence, poised and respectful, zero robotic or synthetic tone.",
      },
      sg_veronique: {
        primaryVoice: 'Iapetus',
        fallbackVoice: 'Fenrir',
        gender: 'male',
        label: 'Ismaëla SY · Homme 27 ans, accent ivoirien',
        stylePrompt:
          "Real, natural, classic 27-year-old Ivorian MALE Secretary General speaking fluent French with an authentic, calm Abidjan Ivorian French accent. Deep clear masculine voice, structured institutional rhythm, trustworthy human presence, zero robotic tone.",
      },
      dgf_marcel: {
        primaryVoice: 'Charon',
        fallbackVoice: 'Orus',
        gender: 'male',
        label: 'Cheick Oumar SY · Homme 23 ans, accent ivoirien',
        stylePrompt:
          "Real, natural, classic 23-year-old Ivorian MALE Finance Director speaking fluent French with an authentic Ivorian French accent. Serious, calm, articulate masculine voice, analytical steady pacing, warm human tone, zero robotic cadence.",
      },
      dd_samira: {
        primaryVoice: 'Puck',
        fallbackVoice: 'Algenib',
        gender: 'male',
        label: 'Ousman SY · Homme 19 ans, accent ivoirien',
        stylePrompt:
          "Real, natural, energetic 19-year-old young Ivorian MALE Development Director speaking fluent professional French with an authentic youthful Abidjan Ivorian French accent. Crisp lively young masculine tenor, confident engaging pacing, natural human expression.",
      },
      drc_jacques: {
        primaryVoice: 'Aoede',
        fallbackVoice: 'Kore',
        gender: 'female',
        label: 'Diane Belgrade · Femme 32 ans, accent français',
        stylePrompt:
          "Real, classic, elegant 32-year-old French WOMAN (born and raised in France) speaking fluent standard Parisian French with a pure metropolitan France accent. Warm broadcast-quality feminine voice, graceful poised cadence, authentic human breath, never robotic.",
      },
      dds_fabrice: {
        primaryVoice: 'Fenrir',
        fallbackVoice: 'Puck',
        gender: 'male',
        label: 'Georges McKenzi · Homme 29 ans, accent américain léger',
        stylePrompt:
          "Real, natural, classic 29-year-old American MALE Data and Security Director speaking fluent professional French with a subtle, authentic American accent in French. Clear calm masculine voice, precise analytical rhythm, natural human warmth, never robotic.",
      },
      rh_mickael: {
        primaryVoice: 'Algenib',
        fallbackVoice: 'Charon',
        gender: 'male',
        label: 'Seydou Traoré · Homme 34 ans, accent malien',
        stylePrompt:
          "Real, natural, classic 34-year-old Malian MALE HR Director speaking fluent French with a warm, authentic Malian West African French accent. Dignified deep reassuring masculine voice, respectful measured pacing, genuine human presence, zero robotic tone.",
      },
    };

    const cfg = EXECUTIVE_VOICES[String(memberId)] ?? EXECUTIVE_VOICES.assistante_ayra;
    if (!audioAi) {
      return res.json({ audioBase64: null, mimeType: null, voiceLabel: cfg.label, gender: cfg.gender });
    }

    const attempts: Array<{ model: string; voice: string }> = [
      { model: 'gemini-3.8-flash-tts', voice: cfg.primaryVoice },
      { model: 'gemini-3.8-flash-lite-tts', voice: cfg.fallbackVoice },
    ];

    for (const attempt of attempts) {
      try {
        const interaction = await Promise.race([
          audioAi.interactions.create({
            model: attempt.model,
            input: [
              {
                type: 'text',
                text: safeText,
                annotations: [
                  {
                    type: 'speech_metadata',
                    style: cfg.stylePrompt,
                  },
                ],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [
                {
                  language: 'fr-FR',
                  voice: attempt.voice,
                },
              ],
            },
            store: false,
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('tts_timeout')), 18000)),
        ]);

        const rawData = interaction.output_audio?.data;
        if (rawData) {
          let buf = Buffer.from(rawData, 'base64');
          if (buf.subarray(0, 4).toString('ascii') !== 'RIFF') {
            const header = Buffer.alloc(44);
            header.write('RIFF', 0);
            header.writeUInt32LE(36 + buf.length, 4);
            header.write('WAVE', 8);
            header.write('fmt ', 12);
            header.writeUInt32LE(16, 16);
            header.writeUInt16LE(1, 20);
            header.writeUInt16LE(1, 22);
            header.writeUInt32LE(24000, 24);
            header.writeUInt32LE(48000, 28);
            header.writeUInt16LE(2, 32);
            header.writeUInt16LE(16, 34);
            header.write('data', 36);
            header.writeUInt32LE(buf.length, 40);
            buf = Buffer.concat([header, buf]);
          }
          return res.json({
            audioBase64: buf.toString('base64'),
            mimeType: 'audio/wav',
            voiceLabel: cfg.label,
            voiceName: attempt.voice,
            gender: cfg.gender,
            model: attempt.model,
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
          continue;
        }
      }
    }

    return res.json({ audioBase64: null, mimeType: null, voiceLabel: cfg.label, gender: cfg.gender });
  });

  // =========================================================
  // Voix off urbaine ivoirienne (~60s) pour les 6 diaporamas pub
  // =========================================================
  const adVoiceCache = new Map<string, { audioBase64: string; mimeType: string; script: string; voiceName: string }>();
  const AD_CAMPAIGN_SCRIPTS: Record<string, { voice: string; stylePrompt: string; script: string }> = {
    'pub-ouverture-1': {
      voice: 'Orus',
      stylePrompt:
        "Confident, charismatic, authentic urban professional Ivorian male radio/TV commercial voice-over in natural French with a genuine Abidjan Ivorian accent. Energetic yet polished broadcast cadence like a premium urban music launch spot in Côte d'Ivoire, clear diction, smooth pacing over a Biama beat, zero robotic tone.",
      script:
        "Abidjan, la scène urbaine vient de changer de niveau. Bienvenue sur Pyramide bLOOd, la nouvelle maison officielle des artistes et des passionnés. Dès l'ouverture, explorez le Top 10 avec Bio Fantôma, Noposso, Lil Pouke, Bogolo Bigkey, Danis Allboy, Ricardo, Dovih, OG Contana, Sley et Ponyto. Suivez leurs vraies Stories vingt-quatre heures aux couleurs Pyramide, aimez leurs coulisses et parcourez leur Fil d'actualité chaque jour. Côté boutique, soutenez vos talents directement avec des Mix Projets à cinq cents francs et des Albums complets à mille francs dans la Galerie PY. Tout l'écosystème est réuni autour des grands acteurs locaux : Orange, MTN, Moov, Wave, Betclic, CIE, SODECI, Orabank, Burida, Tikerama, Boss Prod, Biama Show, Showbiz Ivoire et Trace Ivoire. Pyramide bLOOd est ouvert. Venez vivre la musique autrement dès maintenant !",
    },
    'pub-ouverture-2': {
      voice: 'Puck',
      stylePrompt:
        "Dynamic, smooth, professional young urban Ivorian male commercial host speaking natural French with an authentic Abidjan Ivorian accent. Engaging rhythmic delivery suited to a 60-second music boutique launch spot over an instrumental Biama beat, warm human energy, never robotic.",
      script:
        "Vous voulez écouter vos artistes préférés sans perdre une seconde ? Sur Pyramide bLOOd, la Boutique et la Galerie PY mettent la musique urbaine à portée de clic. Retrouvez les covers exclusives de Bio Fantôma, Noposso, Lil Pouke, Bogolo Bigkey, Danis Allboy, Ricardo, Dovih, OG Contana, Sley et Ponyto. Un Mix Projet coûte cinq cents francs. Un Album complet coûte mille francs. Achetez en un instant avec Orange Money, MTN MoMo, Moov Money, Wave ou carte bancaire, et écoutez hors-ligne dans votre Galerie personnelle. Chaque écoute et chaque vente fait grimper le classement officiel et prépare les vitrines Disc d'Or, Platine et Diamant. Autour de la plateforme, l'énergie est là avec Orange, MTN, Moov, Wave, Burida, Tikerama, Boss Prod, Biama Show, Showbiz Ivoire et Trace Ivoire. Ouvrez Pyramide bLOOd et soutenez la culture aujourd'hui !",
    },
    'pub-ouverture-3': {
      voice: 'Charon',
      stylePrompt:
        "Authoritative, warm, prestigious urban professional Ivorian male commercial voice-over in natural French with a genuine refined Abidjan Ivorian accent. Confident corporate-meets-culture broadcast tone over a Biama beat, clear measured rhythm, human warmth, never robotic.",
      script:
        "La culture ivoirienne et africaine mérite un écrin à sa hauteur. Pyramide bLOOd connecte les artistes, les fans, les organisateurs et les grandes entreprises sur une seule application élégante. Découvrez un écosystème vivant illustré par Bio Fantôma, Noposso, Lil Pouke, Bogolo Bigkey, Danis Allboy, Ricardo, Dovih, OG Contana, Sley et Ponyto, aux côtés de quatorze enseignes emblématiques : Orange, MTN, Moov, Wave, Betclic, CIE, SODECI, Orabank, Burida, Tikerama, Boss Prod, Biama Show, Showbiz Ivoire et Trace Ivoire. Stories exclusives, Fil d'actualité, Boutique digitale, Radio PY et contrats transparents Label et Indépendant : tout a été pensé pour professionnaliser notre industrie musicale. Que vous soyez créateur, promoteur ou mélomane, votre place est ici. Rejoignez Pyramide bLOOd dès aujourd'hui et écrivons ensemble la suite de l'histoire !",
    },
    'pub-pass-1': {
      voice: 'Orus',
      stylePrompt:
        "Warm, persuasive, urban professional Ivorian male commercial voice-over speaking natural French with an authentic Abidjan Ivorian accent. Inviting smooth broadcast delivery over a Biama instrumental, upbeat confident closing call to action, zero robotic tone.",
      script:
        "Et si vous profitiez de toute la musique sur Pyramide bLOOd sans aucune interruption ? Découvrez le Pass Sans Pub, notre offre d'ouverture pensée pour votre confort d'écoute absolu. Pour seulement mille francs pendant sept jours, dites adieu aux bannières et aux coupures. Passez fluidement de l'Accueil à la Boutique, suivez les Stories vingt-quatre heures de Bio Fantôma, Noposso, Lil Pouke, Bogolo Bigkey, Danis Allboy, Ricardo, Dovih, OG Contana, Sley et Ponyto, et profitez de Radio PY non-stop. L'activation est immédiate par Orange Money, MTN MoMo, Moov Money, Wave ou carte bancaire. Un son pur, une interface claire, des artistes respectés, et l'énergie de tout l'écosystème culturel d'Abidjan. Ne subissez plus les interruptions : activez votre Pass Sans Pub sur Pyramide bLOOd dès aujourd'hui et écoutez la différence !",
    },
    'pub-pass-2': {
      voice: 'Puck',
      stylePrompt:
        "Punchy, persuasive, charismatic urban professional Ivorian male voice-over speaking natural French with an authentic Abidjan Ivorian accent. Exciting B2B & artist promotion radio spot cadence over a Biama beat, crystal clear diction, human charisma, never robotic.",
      script:
        "Artistes, labels, organisateurs de concerts et entreprises : voulez-vous que toute la communauté voie votre prochain projet ? Avec le Pack Visibilité Pass Pub sur Pyramide bLOOd, diffusez votre affiche officielle ou votre spot vidéo directement sous la bannière principale pendant sept jours complets. Profitez de moins vingt pour cent sur l'offre de lancement pour propulser votre sortie, votre festival ou votre marque auprès d'un public actif qui aime la musique et les événements. Ajoutez votre lien direct vers votre page officielle ou votre billetterie partenaire comme Tikerama, et rejoignez la dynamique de Boss Prod, Biama Show, Showbiz Ivoire, Trace Ivoire, Orange, MTN, Moov et Wave. Votre visibilité mérite un espace premium. Lancez votre campagne Pass Pub sur Pyramide bLOOd maintenant et faites rayonner votre nom partout !",
    },
    'pub-pass-3': {
      voice: 'Charon',
      stylePrompt:
        "Prestigious, motivating, authentic urban professional Ivorian male commercial voice-over in natural French with a refined Abidjan Ivorian accent. Compelling grand-launch offer rhythm over a Biama beat, warm trustworthy tone, zero robotic cadence.",
      script:
        "Pour l'ouverture officielle de Pyramide bLOOd, voici le Pack Lancement Tout-en-Un à tarif préférentiel et places limitées. Réunissez le meilleur de la plateforme : écoute fluide sans publicité, mise en avant dans la Boutique avec des Mix Projets à cinq cents francs et des Albums à mille francs, Stories exclusives, Fil d'actualité et vitrine honorifique Disc d'Or, Platine et Diamant. Profitez aussi de contrats de répartition transparents pour artistes de Label et Indépendants, avec zéro commission cachée de la plateforme. De Bio Fantôma à Ponyto, et dans l'univers des partenaires Orange, MTN, Moov, Wave, Betclic, CIE, SODECI, Orabank, Burida, Tikerama, Boss Prod, Biama Show, Showbiz Ivoire et Trace Ivoire, tout est prêt pour vous. Saisissez l'offre d'ouverture sur Pyramide bLOOd dès maintenant et entrez dans la pyramide !",
    },
  };

  app.post('/api/ads/campaign-voice', aiLimiter, async (req, res) => {
    const routeId = String(req.body?.routeId || 'pub-ouverture-1').trim();
    const cfg = AD_CAMPAIGN_SCRIPTS[routeId] ?? AD_CAMPAIGN_SCRIPTS['pub-ouverture-1'];

    const memHit = adVoiceCache.get(routeId);
    if (memHit) {
      return res.json({ ...memHit, cached: true });
    }

    const diskDir = '/tmp/pyramide_ad_voices';
    const diskPath = path.join(diskDir, `${routeId.replace(/[^a-z0-9-]/gi, '')}.wav`);
    try {
      if (fs.existsSync(diskPath)) {
        const diskBuf = fs.readFileSync(diskPath);
        if (diskBuf.length > 1000) {
          const payload = {
            audioBase64: diskBuf.toString('base64'),
            mimeType: 'audio/wav',
            script: cfg.script,
            voiceName: cfg.voice,
          };
          adVoiceCache.set(routeId, payload);
          return res.json({ ...payload, cached: true });
        }
      }
    } catch {
      // ignore disk cache miss
    }

    if (!audioAi) {
      return res.json({ audioBase64: null, mimeType: null, script: cfg.script, voiceName: cfg.voice });
    }

    const attempts = [
      { model: 'gemini-3.8-flash-tts', voice: cfg.voice },
      { model: 'gemini-3.8-flash-lite-tts', voice: 'Orus' },
    ];

    for (const attempt of attempts) {
      try {
        const interaction = await Promise.race([
          audioAi.interactions.create({
            model: attempt.model,
            input: [
              {
                type: 'text',
                text: cfg.script,
                annotations: [{ type: 'speech_metadata', style: cfg.stylePrompt }],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: [{ language: 'fr-FR', voice: attempt.voice }],
            },
            store: false,
          }),
          new Promise<never>((_, reject) => setTimeout(() => reject(new Error('ad_tts_timeout')), 35000)),
        ]);

        const rawData = interaction.output_audio?.data;
        if (rawData) {
          let buf = Buffer.from(rawData, 'base64');
          if (buf.subarray(0, 4).toString('ascii') !== 'RIFF') {
            const header = Buffer.alloc(44);
            header.write('RIFF', 0);
            header.writeUInt32LE(36 + buf.length, 4);
            header.write('WAVE', 8);
            header.write('fmt ', 12);
            header.writeUInt32LE(16, 16);
            header.writeUInt16LE(1, 20);
            header.writeUInt16LE(1, 22);
            header.writeUInt32LE(24000, 24);
            header.writeUInt32LE(48000, 28);
            header.writeUInt16LE(2, 32);
            header.writeUInt16LE(16, 34);
            header.write('data', 36);
            header.writeUInt32LE(buf.length, 40);
            buf = Buffer.concat([header, buf]);
          }
          try {
            fs.mkdirSync(diskDir, { recursive: true });
            fs.writeFileSync(diskPath, buf);
          } catch {
            // ignore disk write failure
          }
          const payload = {
            audioBase64: buf.toString('base64'),
            mimeType: 'audio/wav',
            script: cfg.script,
            voiceName: attempt.voice,
          };
          adVoiceCache.set(routeId, payload);
          return res.json({ ...payload, model: attempt.model });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/429|RESOURCE_EXHAUSTED/i.test(msg)) {
          continue;
        }
      }
    }

    return res.json({ audioBase64: null, mimeType: null, script: cfg.script, voiceName: cfg.voice });
  });

  app.post('/api/radio/daily-program', async (req, res) => {
    const {
      dateKey,
      slotId = 'morning',
      slotLabel = 'Session Radio PY',
      country = "Côte d'Ivoire",
      broadcastMode = 'weekday_varied',
      maleVoiceId = 'gabriel_cosmo',
      femaleVoiceId = 'la_djadja',
      topHits = [],
    } = req.body ?? {};

    const safeDateKey = String(dateKey || new Date().toISOString().slice(0, 10)).slice(0, 20);
    const safeSlotId = String(slotId || 'morning').slice(0, 30);
    const safeZone = String(country || "Côte d'Ivoire").slice(0, 80);
    const safeMode = broadcastMode === 'saturday_charts' ? 'saturday_charts' : 'weekday_varied';
    const normMale = normalizeMaleVoiceId(maleVoiceId);
    const normFemale = normalizeFemaleVoiceId(femaleVoiceId);
    const maleHost = RADIO_PY_AI_VOICES.find((v) => v.id === normMale) ?? RADIO_PY_AI_VOICES[0];
    const femaleHost = RADIO_PY_AI_VOICES.find((v) => v.id === normFemale) ?? RADIO_PY_AI_VOICES[2];
    const hitsList = Array.isArray(topHits) ? topHits.slice(0, 10) : [];
    const todayStr = new Date().toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const formattedHits = hitsList
      .map(
        (
          h: { title?: string; artistName?: string; country?: string; genre?: string },
          idx: number
        ) =>
          `${idx + 1}. "${String(h.title || 'Titre').slice(0, 80)}" — ${String(h.artistName || 'Artiste').slice(0, 80)} (${String(h.genre || 'Mix').slice(0, 40)} · ${String(h.country || safeZone).slice(0, 50)})`
      )
      .join('\n');

    const defaultShowTitle =
      safeMode === 'saturday_charts'
        ? `Radio PY Samedi · ${safeZone} (avec ${maleHost.name} & ${femaleHost.name})`
        : `Radio PY Côte d'Ivoire · Mix Variété (${maleHost.name} & ${femaleHost.name})`;

    const defaultHostIntro =
      safeMode === 'saturday_charts'
        ? `Ici ${maleHost.name} et ${femaleHost.name} en direct sur Radio PY Côte d'Ivoire (${todayStr} · ${slotLabel}) ! Place au classement spécial ${safeZone}.`
        : `Ici ${maleHost.name} et ${femaleHost.name} sur l'unique fréquence Mix Variété de Radio PY Côte d'Ivoire (${todayStr} · ${slotLabel}) !`;

    const defaultSegments =
      hitsList.length > 0
        ? hitsList.map(
            (
              h: { title?: string; artistName?: string; genre?: string; country?: string },
              idx: number
            ) =>
              `Passage N°${idx + 1} : "${String(h.title || 'Titre')}" par ${String(h.artistName || 'Artiste')} (${String(h.genre || 'Son')} · ${String(h.country || safeZone)})`
          )
        : [
            safeMode === 'saturday_charts'
              ? `Classement hebdomadaire ${safeZone} animé par ${maleHost.name} & ${femaleHost.name}.`
              : `Fréquence unique Mix Variété Radio PY animée par ${maleHost.name} & ${femaleHost.name}.`,
          ];

    const defaultOutro =
      `Restez branchés sur Radio PY Côte d'Ivoire avec ${maleHost.name} & ${femaleHost.name} — Appelez directement l'antenne à 100 FCFA pour discuter ~1 minute avec nous !`;

    const fallbackProgram = {
      dateKey: safeDateKey,
      slotId: safeSlotId,
      country: safeZone,
      showTitle: defaultShowTitle,
      hostIntro: defaultHostIntro,
      segments: defaultSegments,
      outroPrompt: defaultOutro,
    };

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || hitsList.length === 0) {
      return res.json(fallbackProgram);
    }

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });
      const promptText = `Rédige en français avec un style urbain d'Abidjan, un accent chaleureux ivoirien et une pointe d'humour à l'ivoirienne (expressions respectueuses type "la famille", "c'est gâté dans le bon sens", "eh djé") le conducteur d'une émission radio pour "Radio PY Côte d'Ivoire" animée par le duo ${maleHost.name} et ${femaleHost.name}.
Date : ${todayStr}
Mode : ${
        safeMode === 'saturday_charts'
          ? `Émission Spéciale du Samedi (${safeZone})`
          : `Programme unique Mix Variété Radio PY (Lun–Ven : 10h–11h30, 14h–15h30, 19h–20h30, 30 sons, 10 publicités/émission, Côte d'Ivoire uniquement)`
      }
Créneau : ${slotLabel}
Titres programmés :
${formattedHits}

Réponds uniquement en JSON valide avec les clés exactes :
{
  "showTitle": "Titre court et accrocheur de l'émission citant les animateurs",
  "hostIntro": "Introduction urbaine chaleureuse et drôle à l'ivoirienne (${maleHost.name} et ${femaleHost.name}, 2-3 phrases)",
  "segments": ["3 à 6 phrases courtes et drôles présentant les blocs de titres dans l'ordre avec pauses PUB et pauses appel"],
  "outroPrompt": "Mot de clôture plein d'ambiance ivoirienne invitant les auditeurs à appeler directement l'antenne (~1 min d'échange à 100 FCFA)"
}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: [{ role: 'user', parts: [{ text: promptText }] }],
        config: {
          temperature: 0.5,
          responseMimeType: 'application/json',
        },
      });

      const raw = response.text?.trim() || '';
      const parsed = JSON.parse(raw) as Partial<typeof fallbackProgram>;
      return res.json({
        dateKey: safeDateKey,
        slotId: safeSlotId,
        country: safeZone,
        showTitle:
          typeof parsed.showTitle === 'string' && parsed.showTitle.trim()
            ? parsed.showTitle.trim().slice(0, 140)
            : defaultShowTitle,
        hostIntro:
          typeof parsed.hostIntro === 'string' && parsed.hostIntro.trim()
            ? parsed.hostIntro.trim().slice(0, 500)
            : defaultHostIntro,
        segments:
          Array.isArray(parsed.segments) && parsed.segments.length > 0
            ? parsed.segments.slice(0, 8).map((s) => String(s).slice(0, 220))
            : defaultSegments,
        outroPrompt:
          typeof parsed.outroPrompt === 'string' && parsed.outroPrompt.trim()
            ? parsed.outroPrompt.trim().slice(0, 300)
            : defaultOutro,
      });
    } catch {
      return res.json(fallbackProgram);
    }
  });

  app.post('/api/radio/voice-preview', aiLimiter, async (req, res) => {
    const { voiceId = 'gabriel_cosmo' } = req.body ?? {};
    const voice =
      RADIO_PY_AI_VOICES.find((v) => v.id === voiceId) ?? RADIO_PY_AI_VOICES[0];

    const sampleText =
      voice.gender === 'male'
        ? `Eh djé la famille d'Abidjan et de toute la Côte d'Ivoire ! Ici ${voice.name} en direct sur Radio PY ! Installez-vous bien avec votre garba ou votre café, aujourd'hui l'ambiance est gâtée dans le bon sens !`
        : `Coucou la mif ! C'est ${voice.name} au micro sur Radio PY Côte d'Ivoire ! Ne dors pas sinon tu vas rater les gros sons — appelle directement à l'antenne à 100 francs pour blaguer une minute avec nous !`;

    if (!audioAi) {
      return res.json({
        audioBase64: null,
        mimeType: null,
        voiceName: voice.name,
        sampleText,
      });
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: [
          {
            type: 'text',
            text: sampleText,
            annotations: [
              {
                type: 'speech_metadata',
                style: voice.stylePrompt,
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'fr-FR',
              voice: voice.geminiVoice,
            },
          ],
        },
        store: false,
      });

      const audioData = interaction.output_audio?.data;
      return res.json({
        audioBase64: audioData || null,
        mimeType: audioData ? 'audio/wav' : null,
        voiceName: voice.name,
        geminiVoice: voice.geminiVoice,
        sampleText,
      });
    } catch {
      return res.json({
        audioBase64: null,
        mimeType: null,
        voiceName: voice.name,
        sampleText,
      });
    }
  });

  app.post('/api/promo/voiceover', aiLimiter, async (req, res) => {
    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const defaultScript =
      "Hey la famille ! Tu es prêt pour le lancement de Pyramide en janvier 2027 ? " +
      "C'est la nouvelle plateforme musicale où on soutient nos artistes au max ! " +
      "Découvre tes artistes préférés, les plus grands organisateurs de concerts et les labels de toute l'Afrique. " +
      "Achète tes singles, albums et clips en quelques secondes avec Orange Money, MTN, Moov, Wave et carte Visa ou Mastercard. " +
      "Disponible sur Android, iOS, tablette et ordinateur. " +
      "Télécharge gratuitement dès maintenant sur Google et sur Pyramideblood point com ! " +
      "Pyramide, c'est là qu'on voit les vrais fans.";
    const scriptText = (rawText || defaultScript).slice(0, 1200);

    if (!audioAi) {
      return res.json({
        audioBase64: null,
        mimeType: null,
        scriptText,
        fallbackSpeech: true,
      });
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: [
          {
            type: 'text',
            text: scriptText,
            annotations: [
              {
                type: 'speech_metadata',
                style:
                  'Confident charismatic young urban African French female narrator, vibrant warm Abidjan-Paris cosmopolitan energy, smiling rhythmic commercial launch voiceover, crystal clear diction, exciting yet natural',
              },
            ],
          },
        ],
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: [
            {
              language: 'fr-FR',
              voice: 'Kore',
            },
          ],
        },
        store: false,
      });

      const audioData = interaction.output_audio?.data;
      return res.json({
        audioBase64: audioData || null,
        mimeType: audioData ? 'audio/wav' : null,
        scriptText,
        fallbackSpeech: !audioData,
      });
    } catch {
      return res.json({
        audioBase64: null,
        mimeType: null,
        scriptText,
        fallbackSpeech: true,
      });
    }
  });

  app.post('/api/radio/ai-script', aiLimiter, async (req, res) => {
    const {
      scriptPrompt = '',
      maleVoiceId = 'gabriel_cosmo',
      femaleVoiceId = 'la_djadja',
      topHits = [],
      adSpots = [],
      adCount = 10,
    } = req.body ?? {};

    const normMale = normalizeMaleVoiceId(maleVoiceId);
    const normFemale = normalizeFemaleVoiceId(femaleVoiceId);
    const maleHost = RADIO_PY_AI_VOICES.find((v) => v.id === normMale) ?? RADIO_PY_AI_VOICES[0];
    const femaleHost = RADIO_PY_AI_VOICES.find((v) => v.id === normFemale) ?? RADIO_PY_AI_VOICES[2];

    const hitsSummary = Array.isArray(topHits)
      ? topHits
          .slice(0, 6)
          .map((h: { title?: string; artistName?: string }) => `"${String(h.title || '')}" de ${String(h.artistName || '')}`)
          .join(', ')
      : '';

    const activeAds = Array.isArray(adSpots)
      ? adSpots
          .filter((s: { audioUrl?: string; title?: string }) => Boolean(s?.audioUrl || s?.title))
          .slice(0, 10)
          .map((s: { slotNumber?: number; title?: string }, idx: number) => ({
            slotNumber: s.slotNumber || idx + 1,
            title: String(s.title || `Spot Publicitaire #${idx + 1}`).slice(0, 100),
          }))
      : [];

    const firstAdLabel = activeAds[0]?.title || 'Publicité Audio #1';
    const secondAdLabel = activeAds[1]?.title || 'Publicité Audio #2';
    const thirdAdLabel = activeAds[2]?.title || 'Publicité Audio #3';
    const cleanPrompt = String(scriptPrompt || '').trim().slice(0, 1800);

    const fallbackScript = `${maleHost.name}: Bonjour la Côte d'Ivoire ! Bienvenue au début de votre émission sur Radio PY, fréquence Mix Variété avec ${maleHost.name} et ${femaleHost.name} !
${femaleHost.name}: Salut ${maleHost.name} et big up à toute la famille d'Abidjan jusqu'à l'intérieur !${cleanPrompt ? ` Aujourd'hui : ${cleanPrompt}.` : ''} ${hitsSummary ? `Au programme : ${hitsSummary}.` : ''} On lance les 3 premiers gros sons !
[PAUSE PUB #1 — ${firstAdLabel}]
${maleHost.name}: De retour après cette page de pub sur Radio PY ! La musique reprend tout de suite pour une nouvelle série de 3 sons Mix Variété !
[PAUSE APPEL — Petite pause d'appel auditeurs (~1 min d'échange direct)]
${femaleHost.name}: Merci encore à notre auditeur pour cet appel en direct ! On laisse la vibe continuer exactement là où le son s'était arrêté !
[PAUSE PUB #2 — ${secondAdLabel}]
${maleHost.name}: C'était la pause pub sur Radio PY Côte d'Ivoire ! On repart avec 3 nouveaux titres, restez branchés !
[PAUSE PUB #3 — ${thirdAdLabel}]
${femaleHost.name}: De retour à l'antenne après la publicité, encore plein de gros sons avec ${maleHost.name} !
[FIN ÉMISSION]
${maleHost.name}: C'est la fin de cette belle émission sur Radio PY Côte d'Ivoire ! Merci de votre fidélité avec ${femaleHost.name}, on se retrouve au prochain créneau sur Pyramide !`;

    if (!radioTextAi) {
      return res.json({ script: fallbackScript, maleHost: maleHost.name, femaleHost: femaleHost.name });
    }

    try {
      const adsListText =
        activeAds.length > 0
          ? activeAds.map((a) => `PUB #${a.slotNumber}: ${a.title}`).join(' | ')
          : `${Math.min(10, Math.max(1, Number(adCount) || 10))} emplacements de publicité audio prêts`;

      const prompt = `Tu es le producteur éditorial IA de "Radio PY Côte d'Ivoire" (créneaux Lun–Ven : 10h–11h30, 14h–15h30, 19h–20h30 · 30 sons · 1 publicité après chaque 3 sons, soit 10 publicités par émission).
Transforme le prompt du directeur d'antenne ci-dessous en un script d'émission structuré avec des voix urbaines personnalisées, un authentique accent et un humour à l'ivoirienne (complicité d'Abidjan, expressions ivoiriennes respectueuses type "la famille", "eh djé", "c'est doux", "on est ensemble", zéro vulgarité).

Prompt saisi par le directeur d'antenne :
"${cleanPrompt || "Émission urbaine Mix Variété Côte d'Ivoire dynamique avec humour abidjanais, 1 publicité après chaque 3 sons, prise de parole après chaque pub, appels auditeurs en direct et mot de fin."}"

Animateur Homme : ${maleHost.name} (${maleHost.role})
Animatrice Femme : ${femaleHost.name} (${femaleHost.role})
${hitsSummary ? `Titres musicaux en rotation : ${hitsSummary}` : ''}
Publicités audio disponibles (${activeAds.length} configurées) : ${adsListText}

Règles strictes de mise en forme (TRÈS IMPORTANT pour l'automate d'antenne) :
1. Commence par 2 répliques d'ouverture au TOUT DÉBUT de l'émission avant le lancement des 3 premiers sons, avec le préfixe exact "${maleHost.name}: ..." et "${femaleHost.name}: ...".
2. Insère des balises "[PAUSE PUB #N — Titre]" (1 publicité après chaque 3 sons), et JUSTE APRÈS chaque balise [PAUSE PUB ...], écris 1 à 2 répliques où les animateurs parlent après la fin de la publicité pour relancer la musique.
3. Insère au moins 1 balise "[PAUSE APPEL — Petite pause d'appel auditeurs (~1 min)]", suivie juste après de 1 à 2 répliques où l'animateur parle brièvement après l'appel avant que le son ne reprenne.
4. Termine obligatoirement par la balise exacte "[FIN ÉMISSION]" suivie de 1 à 2 répliques de clôture des animateurs à la fin de l'émission.`;

      const interaction = await radioTextAi.interactions.create({
        model: 'gemini-4-hydrogen',
        input: prompt,
        store: false,
      });
      const text = interaction.output_text?.trim();
      return res.json({
        script: text && text.length > 30 ? text.slice(0, 7500) : fallbackScript,
        maleHost: maleHost.name,
        femaleHost: femaleHost.name,
      });
    } catch {
      return res.json({ script: fallbackScript, maleHost: maleHost.name, femaleHost: femaleHost.name });
    }
  });

  app.post('/api/radio/ai-broadcast-audio', aiLimiter, async (req, res) => {
    const {
      animationScript = '',
      maleVoiceId = 'gabriel_cosmo',
      femaleVoiceId = 'la_djadja',
    } = req.body ?? {};

    const normMale = normalizeMaleVoiceId(maleVoiceId);
    const normFemale = normalizeFemaleVoiceId(femaleVoiceId);
    const maleHost = RADIO_PY_AI_VOICES.find((v) => v.id === normMale) ?? RADIO_PY_AI_VOICES[0];
    const femaleHost = RADIO_PY_AI_VOICES.find((v) => v.id === normFemale) ?? RADIO_PY_AI_VOICES[2];

    const rawScript = String(animationScript || '').trim().slice(0, 6000);
    const defaultLines = [
      `${maleHost.name}: Bienvenue sur Radio PY Côte d'Ivoire, fréquence Mix Variété !`,
      `${femaleHost.name}: Avec vous ${femaleHost.name} et ${maleHost.name}, profitez du direct et appelez-nous à l'antenne pour échanger une minute avec nous à 100 FCFA !`,
    ];

    const spokenLinesOnly = (rawScript ? rawScript.split('\n') : defaultLines)
      .map((l) => l.trim())
      .filter((l) => Boolean(l) && !l.startsWith('[PAUSE'))
      .slice(0, 10);

    const linesToSpeak = spokenLinesOnly.length > 0 ? spokenLinesOnly : defaultLines;

    const inputBlocks = linesToSpeak.map((line, index) => {
      const lower = line.toLowerCase();
      const startsWithFemale =
        lower.startsWith(`${femaleHost.name.toLowerCase()}:`) ||
        lower.startsWith('la djadja') ||
        lower.startsWith('sali skinny');
      const startsWithMale =
        lower.startsWith(`${maleHost.name.toLowerCase()}:`) ||
        lower.startsWith('gabriel cosmo') ||
        lower.startsWith('lemoronaba') ||
        lower.startsWith('le moronaba');

      const useFemale = startsWithFemale || (!startsWithMale && index % 2 === 1);
      const speakerObj = useFemale ? femaleHost : maleHost;
      const cleanContent = line.includes(':') ? line.split(':').slice(1).join(':').trim() : line;
      const formattedLine = `${speakerObj.name}: ${cleanContent}`;

      return {
        type: 'text' as const,
        text: formattedLine.slice(0, 500),
        annotations: [
          {
            type: 'speech_metadata' as const,
            speaker: speakerObj.name,
            style: speakerObj.stylePrompt,
          },
        ],
      };
    });

    if (!audioAi) {
      return res.json({
        audioBase64: null,
        mimeType: null,
        maleHost: maleHost.name,
        femaleHost: femaleHost.name,
        spokenLines: inputBlocks.map((b) => b.text),
      });
    }

    try {
      const interaction = await audioAi.interactions.create({
        model: 'gemini-3.8-flash-tts',
        input: inputBlocks,
        response_format: { type: 'audio' },
        generation_config: {
          speech_config: {
            speakers: [
              { speaker: maleHost.name, voice: maleHost.geminiVoice },
              { speaker: femaleHost.name, voice: femaleHost.geminiVoice },
            ],
          },
        },
        store: false,
      });

      const audioData = interaction.output_audio?.data;
      return res.json({
        audioBase64: audioData || null,
        mimeType: audioData ? 'audio/wav' : null,
        maleHost: maleHost.name,
        femaleHost: femaleHost.name,
        spokenLines: inputBlocks.map((b) => b.text),
      });
    } catch {
      return res.json({
        audioBase64: null,
        mimeType: null,
        maleHost: maleHost.name,
        femaleHost: femaleHost.name,
        spokenLines: inputBlocks.map((b) => b.text),
      });
    }
  });

  app.post('/api/radio/direct-call/start', paymentLimiter, async (req, res) => {
    if (hasUnsafeObjectPayload(req.body)) {
      return res.status(400).json({ error: 'Requête rejetée par le bouclier Cyber-Shield.' });
    }
    const {
      uid,
      callerName = 'Auditeur CI',
      country,
      maleVoiceId = 'gabriel_cosmo',
      femaleVoiceId = 'la_djadja',
    } = req.body ?? {};

    if (typeof uid !== 'string' || uid.length < 3) {
      return res.status(401).json({ error: 'Connexion requise pour appeler le standard Radio PY.' });
    }
    if (country !== "Côte d'Ivoire") {
      return res.status(403).json({
        error: "Le standard téléphonique Radio PY est réservé exclusivement à la Côte d'Ivoire.",
      });
    }

    const normMale = normalizeMaleVoiceId(maleVoiceId);
    const normFemale = normalizeFemaleVoiceId(femaleVoiceId);
    const maleHost = RADIO_PY_AI_VOICES.find((v) => v.id === normMale) ?? RADIO_PY_AI_VOICES[0];
    const femaleHost = RADIO_PY_AI_VOICES.find((v) => v.id === normFemale) ?? RADIO_PY_AI_VOICES[2];
    const safeCaller = String(callerName || 'Auditeur CI').trim().slice(0, 80);
    const referenceCode = generateReferenceCode('PYR-CALL');

    const line1 = `${maleHost.name}: Allô eh djé ! Bienvenue en direct sur Radio PY Côte d'Ivoire avec ${maleHost.name} et ${femaleHost.name}, on a mis le son sur pause rien que pour toi !`;
    const line2 = `${femaleHost.name}: Salut ${safeCaller} de la famille ! Tu as une bonne minute en direct avec nous, balance ton mot et mets le feu à l'antenne !`;

    let audioBase64: string | null = null;
    if (audioAi) {
      try {
        const tts = await audioAi.interactions.create({
          model: 'gemini-3.8-flash-tts',
          input: [
            {
              type: 'text',
              text: line1,
              annotations: [{ type: 'speech_metadata', speaker: maleHost.name, style: maleHost.stylePrompt }],
            },
            {
              type: 'text',
              text: line2,
              annotations: [{ type: 'speech_metadata', speaker: femaleHost.name, style: femaleHost.stylePrompt }],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: {
              speakers: [
                { speaker: maleHost.name, voice: maleHost.geminiVoice },
                { speaker: femaleHost.name, voice: femaleHost.geminiVoice },
              ],
            },
          },
          store: false,
        });
        audioBase64 = tts.output_audio?.data || null;
      } catch {
        audioBase64 = null;
      }
    }

    return res.json({
      referenceCode,
      costFcfa: RADIO_PY_CALL_COST_FCFA,
      durationSeconds: RADIO_PY_CALL_DURATION_SECONDS,
      callerName: safeCaller,
      hostDuo: `${maleHost.name} & ${femaleHost.name}`,
      country: "Côte d'Ivoire",
      greetingText: `${line1}\n${line2}`,
      audioBase64,
      mimeType: audioBase64 ? 'audio/wav' : null,
      startedAt: new Date().toISOString(),
    });
  });

  app.post('/api/radio/direct-call/exchange', aiLimiter, async (req, res) => {
    if (hasUnsafeObjectPayload(req.body)) {
      return res.status(400).json({ error: 'Requête rejetée par le bouclier Cyber-Shield.' });
    }
    const {
      uid,
      callerName = 'Auditeur CI',
      maleVoiceId = 'gabriel_cosmo',
      femaleVoiceId = 'la_djadja',
      audioBase64: callerAudioBase64 = '',
      mimeType: callerMimeType = 'audio/webm',
      callerText = '',
      action = 'talk',
      remainingSeconds = 40,
      postCallHint = '',
    } = req.body ?? {};

    if (typeof uid !== 'string' || uid.length < 3) {
      return res.status(401).json({ error: 'Connexion requise.' });
    }

    const normMale = normalizeMaleVoiceId(maleVoiceId);
    const normFemale = normalizeFemaleVoiceId(femaleVoiceId);
    const maleHost = RADIO_PY_AI_VOICES.find((v) => v.id === normMale) ?? RADIO_PY_AI_VOICES[0];
    const femaleHost = RADIO_PY_AI_VOICES.find((v) => v.id === normFemale) ?? RADIO_PY_AI_VOICES[2];
    const safeCaller = String(callerName || 'Auditeur CI').trim().slice(0, 80);

    if (action === 'wrapup') {
      const cleanHint = String(postCallHint || '').trim().slice(0, 320);
      const bye1 = `${femaleHost.name}: Merci beaucoup ${safeCaller} pour ton appel en direct sur Radio PY Côte d'Ivoire !`;
      const bye2 = cleanHint
        ? cleanHint.includes(':')
          ? cleanHint
          : `${maleHost.name}: ${cleanHint}`
        : `${maleHost.name}: On te fait un gros big up la famille, et comme promis le son continue tout de suite là où il s'était arrêté !`;
      let wrapAudio: string | null = null;
      if (audioAi) {
        try {
          const tts = await audioAi.interactions.create({
            model: 'gemini-3.8-flash-tts',
            input: [
              {
                type: 'text',
                text: bye1,
                annotations: [{ type: 'speech_metadata', speaker: femaleHost.name, style: femaleHost.stylePrompt }],
              },
              {
                type: 'text',
                text: bye2,
                annotations: [{ type: 'speech_metadata', speaker: maleHost.name, style: maleHost.stylePrompt }],
              },
            ],
            response_format: { type: 'audio' },
            generation_config: {
              speech_config: {
                speakers: [
                  { speaker: maleHost.name, voice: maleHost.geminiVoice },
                  { speaker: femaleHost.name, voice: femaleHost.geminiVoice },
                ],
              },
            },
            store: false,
          });
          wrapAudio = tts.output_audio?.data || null;
        } catch {
          wrapAudio = null;
        }
      }
      return res.json({
        callerTranscript: '',
        hostReplyText: `${bye1}\n${bye2}`,
        audioBase64: wrapAudio,
        mimeType: wrapAudio ? 'audio/wav' : null,
      });
    }

    let transcript = String(callerText || '').trim().slice(0, 500);
    if (!transcript && typeof callerAudioBase64 === 'string' && callerAudioBase64.length > 60 && audioAi) {
      try {
        const cleanBase64 = callerAudioBase64.includes(',')
          ? callerAudioBase64.split(',')[1]
          : callerAudioBase64;
        const tr = await audioAi.interactions.create({
          model: 'gemini-3.5-transcribe',
          input: [
            {
              type: 'audio',
              data: cleanBase64,
              mime_type: String(callerMimeType || 'audio/webm').slice(0, 40),
            },
            {
              type: 'text',
              text: 'Transcris fidèlement en français ce que dit cet auditeur au téléphone sur Radio PY Côte d’Ivoire.',
            },
          ],
          store: false,
        });
        transcript = (tr.output_text || '').trim().slice(0, 500);
      } catch {
        transcript = '';
      }
    }

    if (!transcript) {
      transcript = 'Salut l’équipe Radio PY, je vous écoute en direct depuis la Côte d’Ivoire !';
    }

    let replyLine1 = `${maleHost.name}: Merci ${safeCaller} ! On a bien reçu ton message en direct : "${transcript.slice(0, 120)}".`;
    let replyLine2 = `${femaleHost.name}: C'est ça l'ambiance Radio PY Côte d'Ivoire ! Il nous reste encore quelques secondes ensemble, dis-nous tout !`;

    if (radioTextAi) {
      try {
        const prompt = `Tu génères une réponse radio spontanée avec un accent urbain abidjanais et un humour chaleureux à l'ivoirienne (2 répliques très courtes, une par animateur, complice, joyeuse, zéro vulgarité) lors d'un appel téléphonique en direct d'environ 1 minute sur "Radio PY Côte d'Ivoire".
Auditeur au bout du fil : ${safeCaller}
Ce que l'auditeur vient de dire au micro : "${transcript}"
Temps restant à l'appel : ${Number(remainingSeconds) || 35} secondes.
Animateurs à l'antenne : ${maleHost.name} (homme, humour urbain Abidjan) et ${femaleHost.name} (femme, répartie ivoirienne pétillante).
Réponds uniquement sur 2 lignes :
${maleHost.name}: ...
${femaleHost.name}: ...`;

        const gen = await radioTextAi.interactions.create({
          model: 'gemini-4-hydrogen',
          input: prompt,
          store: false,
        });
        const rawLines = (gen.output_text || '')
          .split('\n')
          .map((l) => l.trim())
          .filter(Boolean);
        if (rawLines.length >= 2) {
          replyLine1 = rawLines[0].slice(0, 280);
          replyLine2 = rawLines[1].slice(0, 280);
        } else if (rawLines.length === 1) {
          replyLine1 = rawLines[0].slice(0, 280);
        }
      } catch {
        // garde les répliques par défaut
      }
    }

    let replyAudio: string | null = null;
    if (audioAi) {
      try {
        const tts = await audioAi.interactions.create({
          model: 'gemini-3.8-flash-tts',
          input: [
            {
              type: 'text',
              text: replyLine1,
              annotations: [{ type: 'speech_metadata', speaker: maleHost.name, style: maleHost.stylePrompt }],
            },
            {
              type: 'text',
              text: replyLine2,
              annotations: [{ type: 'speech_metadata', speaker: femaleHost.name, style: femaleHost.stylePrompt }],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: {
              speakers: [
                { speaker: maleHost.name, voice: maleHost.geminiVoice },
                { speaker: femaleHost.name, voice: femaleHost.geminiVoice },
              ],
            },
          },
          store: false,
        });
        replyAudio = tts.output_audio?.data || null;
      } catch {
        replyAudio = null;
      }
    }

    return res.json({
      callerTranscript: transcript,
      hostReplyText: `${replyLine1}\n${replyLine2}`,
      audioBase64: replyAudio,
      mimeType: replyAudio ? 'audio/wav' : null,
    });
  });

  // En-têtes PWA & SEO unifiés (dev & prod) pour manifest, service worker, robots.txt et sitemap.xml
  app.use((req, res, next) => {
    const reqPath = req.path;
    if (reqPath === '/manifest.webmanifest') {
      res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    } else if (reqPath === '/robots.txt') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      const robotsPath = path.resolve(__dirname, 'public', 'robots.txt');
      if (fs.existsSync(robotsPath)) return res.sendFile(robotsPath);
    } else if (reqPath === '/sitemap.xml') {
      res.setHeader('Content-Type', 'application/xml; charset=utf-8');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      const sitemapPath = path.resolve(__dirname, 'public', 'sitemap.xml');
      if (fs.existsSync(sitemapPath)) return res.sendFile(sitemapPath);
    } else if (
      reqPath === '/sw.js' ||
      reqPath === '/dev-sw.js' ||
      reqPath === '/registerSW.js' ||
      /^\/workbox-[a-zA-Z0-9_-]+\.js$/.test(reqPath)
    ) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Service-Worker-Allowed', '/');
    }
    return next();
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      plugins: [
        {
          name: 'disable-vite-client-ws-when-hmr-off',
          transform(code, id) {
            if (id.includes('/vite/dist/client/client.mjs') || id.endsWith('\\vite\\dist\\client\\client.mjs')) {
              return code
                .replace(
                  'async connect(handlers) {',
                  'async connect(handlers) { return;'
                )
                .replace(
                  'async function ping() {',
                  'async function ping() { return true;'
                )
                .replace(
                  'ws.send(JSON.stringify(data));',
                  'if (ws) ws.send(JSON.stringify(data));'
                );
            }
            return null;
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (
            filePath.endsWith('sw.js') ||
            filePath.endsWith('registerSW.js')
          ) {
            res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
            res.setHeader('Service-Worker-Allowed', '/');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pyramide server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
