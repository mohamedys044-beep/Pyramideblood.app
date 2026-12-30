import { getDownloadURL, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { activeDeviceSlot, getSlotAuth, getSlotStorage } from './firebase';

/**
 * Pyramide Hybrid Media Upload — Résilient 4G / Haute Capacité
 * - Supporte images, audios, vidéos et justificatifs PDF (jusqu'à 500 Go en tranches de 4 Mo).
 * - Résiste aux coupures 4G / changements d'application grâce à :
 *   1. Détection hors-ligne avec attente automatique du retour réseau (`online`).
 *   2. Backoff exponentiel avec gigue (5 tentatives par tranche sans repartir de zéro).
 *   3. Délai de garde (`AbortController`) adapté par tranche.
 * - Sauvegarde hybride Firebase Storage + Miroir serveur local (/api/media/...).
 */

export interface UploadedMediaResult {
  fileId: string;
  mediaUrl: string;
  backupUrl?: string;
  previewUrl?: string;
  sizeBytes: number;
  mimeType: string;
  durationSeconds?: number;
  storageProvider?: 'firebase+server' | 'firebase' | 'server';
}

export type UploadStage = 'uploading' | 'optimizing' | 'retrying' | 'offline_wait';

export interface UploadMediaOptions {
  onProgress?: (percent: number, stage?: UploadStage) => void;
  fastUpload?: boolean;
}

const DIRECT_UPLOAD_THRESHOLD_BYTES = 4 * 1024 * 1024; // 4 Mo
const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 Mo par tranche (optimal en 4G & faible RAM)
const MAX_MEDIA_SIZE_BYTES = 500 * 1024 * 1024 * 1024; // 500 Go max
const MEDIA_CACHE_NAME = 'pyramide-media-cache-v1';
const MAX_BROWSER_CACHE_BYTES = 3 * 1024 * 1024;
const CHUNK_REQUEST_TIMEOUT_MS = 60_000;
const INIT_REQUEST_TIMEOUT_MS = 25_000;
const COMPLETE_REQUEST_TIMEOUT_MS = 120_000;

let firebaseStorageUnavailableUntil = 0;

function sanitizeStorageFileName(name: string): string {
  const safe = String(name || 'media')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 80);
  return safe || 'media.bin';
}

export function getVideoDurationSeconds(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const dur = video.duration;
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) ? dur : 0);
    };
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Impossible de lire la durée de cette vidéo.'));
    };
    video.src = url;
  });
}

function waitForNetworkOnline(maxWaitMs = 20_000): Promise<boolean> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined' || navigator.onLine) {
    return Promise.resolve(true);
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      window.removeEventListener('online', onOnline);
      resolve(ok);
    };
    const onOnline = () => finish(true);
    const timer = window.setTimeout(() => finish(Boolean(navigator.onLine)), maxWaitMs);
    window.addEventListener('online', onOnline, { once: true });
  });
}

function computeRetryDelayMs(attempt: number): number {
  const base = Math.min(8000, 600 * Math.pow(1.9, attempt));
  const jitter = Math.floor(Math.random() * 280);
  return Math.round(base + jitter);
}

async function fetchWithRetry(
  url: string,
  initFactory: () => RequestInit,
  options?: {
    retries?: number;
    timeoutMs?: number;
    onStage?: (stage: UploadStage) => void;
  }
): Promise<Response> {
  const retries = options?.retries ?? 5;
  const timeoutMs = options?.timeoutMs ?? CHUNK_REQUEST_TIMEOUT_MS;
  let lastError: unknown = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      options?.onStage?.('offline_wait');
      await waitForNetworkOnline(25_000);
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const baseInit = initFactory();
      const res = await fetch(url, { ...baseInit, signal: controller.signal });
      window.clearTimeout(timer);

      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429)) {
        return res;
      }
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      window.clearTimeout(timer);
      lastError = err;
    }

    if (attempt < retries) {
      options?.onStage?.('retrying');
      await new Promise((r) => window.setTimeout(r, computeRetryDelayMs(attempt)));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Connexion 4G interrompue pendant le transfert du fichier. Veuillez réessayer.');
}

async function cacheSmallMediaInBrowser(url: string, file: File): Promise<void> {
  try {
    if (
      typeof window === 'undefined' ||
      !('caches' in window) ||
      !url ||
      file.size > MAX_BROWSER_CACHE_BYTES ||
      !(file.type.startsWith('image/') || file.type.startsWith('audio/'))
    ) {
      return;
    }
    const cache = await window.caches.open(MEDIA_CACHE_NAME);
    const response = new Response(file, {
      status: 200,
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'Content-Length': String(file.size),
      },
    });
    await cache.put(url, response);
  } catch {
    // ignore browser cache errors
  }
}

async function uploadToServerMirror(
  file: File,
  options?: UploadMediaOptions
): Promise<UploadedMediaResult> {
  const reportStage = (stage: UploadStage, currentPct = 1) => {
    options?.onProgress?.(currentPct, stage);
  };

  if (file.size <= DIRECT_UPLOAD_THRESHOLD_BYTES) {
    const response = await fetchWithRetry(
      '/api/media/upload',
      () => ({
        method: 'POST',
        headers: {
          'Content-Type': file.type || 'application/octet-stream',
          'x-filename': encodeURIComponent(file.name),
          ...(options?.fastUpload ? { 'x-fast-upload': '1' } : {}),
        },
        body: file,
      }),
      {
        retries: 5,
        timeoutMs: CHUNK_REQUEST_TIMEOUT_MS,
        onStage: (s) => reportStage(s, 10),
      }
    );

    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.error || 'Échec du téléversement du fichier sur le serveur.');
    }

    const result = (await response.json()) as UploadedMediaResult;
    return { ...result, storageProvider: 'server' };
  }

  // Gros fichiers (> 4 Mo) : envoi découpé résilient tranche par tranche
  const initRes = await fetchWithRetry(
    '/api/media/upload/init',
    () => ({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        filename: file.name,
        contentType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
      }),
    }),
    {
      retries: 4,
      timeoutMs: INIT_REQUEST_TIMEOUT_MS,
      onStage: (s) => reportStage(s, 2),
    }
  );

  if (!initRes.ok) {
    const err = await initRes.json().catch(() => ({}));
    throw new Error(err.error || "Impossible d'initialiser l'importation du fichier volumineux.");
  }

  const { uploadId } = (await initRes.json()) as { uploadId: string };
  const totalChunks = Math.ceil(file.size / CHUNK_SIZE_BYTES);

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex += 1) {
    const start = chunkIndex * CHUNK_SIZE_BYTES;
    const end = Math.min(file.size, start + CHUNK_SIZE_BYTES);
    const sliceBlob = file.slice(start, end);
    const pctBefore = Math.max(2, Math.round((chunkIndex / totalChunks) * 92));

    const chunkRes = await fetchWithRetry(
      '/api/media/upload/chunk',
      () => ({
        method: 'POST',
        headers: {
          'Content-Type': 'application/octet-stream',
          'x-upload-id': uploadId,
          'x-chunk-index': String(chunkIndex),
        },
        body: sliceBlob,
      }),
      {
        retries: 5,
        timeoutMs: CHUNK_REQUEST_TIMEOUT_MS,
        onStage: (s) => reportStage(s, pctBefore),
      }
    );

    if (!chunkRes.ok) {
      const err = await chunkRes.json().catch(() => ({}));
      throw new Error(
        err.error || `Échec lors de l'envoi de la partie ${chunkIndex + 1}/${totalChunks}.`
      );
    }

    const pct = Math.min(92, Math.round(((chunkIndex + 1) / totalChunks) * 92));
    options?.onProgress?.(pct, 'uploading');
  }

  options?.onProgress?.(95, 'optimizing');

  const completeRes = await fetchWithRetry(
    '/api/media/upload/complete',
    () => ({
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ uploadId, fastUpload: Boolean(options?.fastUpload) }),
    }),
    {
      retries: 3,
      timeoutMs: COMPLETE_REQUEST_TIMEOUT_MS,
      onStage: (s) => reportStage(s, 95),
    }
  );

  if (!completeRes.ok) {
    const err = await completeRes.json().catch(() => ({}));
    throw new Error(err.error || 'Échec de finalisation du fichier importé.');
  }

  const result = (await completeRes.json()) as UploadedMediaResult;
  return { ...result, storageProvider: 'server' };
}

async function uploadToFirebaseStorage(
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadedMediaResult | null> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) return null;
  if (Date.now() < firebaseStorageUnavailableUntil) return null;

  const activeAuth = getSlotAuth(activeDeviceSlot);
  const user = activeAuth.currentUser;
  if (!user) return null;

  const activeStorage = getSlotStorage(activeDeviceSlot);
  const safeName = sanitizeStorageFileName(file.name);
  const fileId = `fb_${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${safeName}`;
  const path = `pyramide_media/${user.uid}/${fileId}`;
  const fileRef = storageRef(activeStorage, path);

  return new Promise<UploadedMediaResult | null>((resolve) => {
    let settled = false;
    const finish = (val: UploadedMediaResult | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(stallTimer);
      resolve(val);
    };

    const uploadTask = uploadBytesResumable(fileRef, file, {
      contentType: file.type || 'application/octet-stream',
      cacheControl: 'public, max-age=31536000',
    });

    let stallTimer = window.setTimeout(() => {
      try {
        uploadTask.cancel();
      } catch {
        // ignore cancel error
      }
      firebaseStorageUnavailableUntil = Date.now() + 2 * 60 * 1000;
      finish(null);
    }, 12000);

    uploadTask.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.bytesTransferred > 0) {
          window.clearTimeout(stallTimer);
          stallTimer = window.setTimeout(() => {
            try {
              uploadTask.cancel();
            } catch {
              // ignore cancel error
            }
            finish(null);
          }, 90_000);
        }
        const pct = snapshot.totalBytes
          ? Math.min(99, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100))
          : 0;
        if (pct > 0) onProgress?.(pct);
      },
      (err) => {
        const code = String((err as { code?: string })?.code || '');
        if (
          code.includes('unauthorized') ||
          code.includes('bucket-not-found') ||
          code.includes('project-not-found') ||
          code.includes('unauthenticated')
        ) {
          firebaseStorageUnavailableUntil = Date.now() + 10 * 60 * 1000;
        }
        finish(null);
      },
      async () => {
        try {
          const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
          finish({
            fileId,
            mediaUrl: downloadUrl,
            sizeBytes: file.size,
            mimeType: file.type || 'application/octet-stream',
            storageProvider: 'firebase',
          });
        } catch {
          finish(null);
        }
      }
    );
  });
}

export async function uploadLocalMediaFile(
  file: File,
  options?: UploadMediaOptions
): Promise<UploadedMediaResult> {
  if (!file || file.size <= 0) {
    throw new Error('Fichier vide ou illisible.');
  }
  if (file.size > MAX_MEDIA_SIZE_BYTES) {
    throw new Error('Ce fichier dépasse la limite maximale de 500 Go.');
  }

  options?.onProgress?.(1, 'uploading');

  let bestProgress = 1;
  const emitProgress = (pct: number, stage: UploadStage = 'uploading') => {
    const safePct = Math.max(bestProgress, Math.min(100, pct));
    bestProgress = safePct;
    options?.onProgress?.(safePct, stage);
  };

  const fbPromise = uploadToFirebaseStorage(file, (pct) => emitProgress(pct, 'uploading'));
  const serverPromise = uploadToServerMirror(file, {
    fastUpload: options?.fastUpload,
    onProgress: (pct, stage) => emitProgress(pct, stage || 'uploading'),
  })
    .then((res) => ({ ok: true as const, res }))
    .catch((err) => ({ ok: false as const, err }));

  const [fbRes, srvOutcome] = await Promise.all([fbPromise, serverPromise]);

  let finalResult: UploadedMediaResult;
  if (fbRes && srvOutcome.ok) {
    finalResult = {
      ...fbRes,
      backupUrl: srvOutcome.res.mediaUrl,
      previewUrl: srvOutcome.res.previewUrl,
      durationSeconds: srvOutcome.res.durationSeconds,
      storageProvider: 'firebase+server',
    };
  } else if (fbRes) {
    finalResult = fbRes;
  } else if (srvOutcome.ok) {
    finalResult = srvOutcome.res;
  } else {
    throw srvOutcome.err instanceof Error
      ? srvOutcome.err
      : new Error('Échec du téléversement vers le cloud et le serveur.');
  }

  void cacheSmallMediaInBrowser(finalResult.mediaUrl, file);
  if (finalResult.backupUrl) {
    void cacheSmallMediaInBrowser(finalResult.backupUrl, file);
  }

  emitProgress(100, 'optimizing');
  return finalResult;
}
