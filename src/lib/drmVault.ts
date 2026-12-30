/**
 * Pyramide Galerie PY — Coffre-Fort DRM Hors-Ligne v3 (AES-GCM 256-bit par blocs + IndexedDB)
 * Conçu pour supporter les audios, clips, Mixtapes et Albums de 10 min à 1h+ sans saturer la RAM.
 * Purge automatiquement les anciens enregistrements v2 lors de la mise à niveau.
 * Aucun son synthétique de secours n'est jamais généré.
 */

import { getDeviceShieldFingerprint, sha256Hex } from './cyberShield';

const DB_NAME = 'pyramide_drm_vault';
const META_STORE = 'encrypted_works';
const CHUNK_STORE = 'encrypted_chunks';
const DB_VERSION = 3;
const CHUNK_SIZE_BYTES = 4 * 1024 * 1024; // 4 Mo par bloc chiffré

interface TrackSealInput {
  trackNumber: number;
  audioUrl: string;
  fallbackAudioUrl?: string;
  title?: string;
}

interface SealedTrackMeta {
  trackNumber: number;
  mimeType: string;
  totalBytes: number;
  chunkCount: number;
  integrityHash: string;
  sourceUrl: string;
}

interface EncryptedVaultRecord {
  id: string; // `${uid}:${workId}`
  uid: string;
  workId: string;
  mimeType: string;
  totalBytes: number;
  chunkCount: number;
  integrityHash: string;
  deviceLock: string;
  sourceUrl: string;
  tracksMeta?: Record<string, SealedTrackMeta>;
  storedAt: string;
}

interface EncryptedChunkRecord {
  key: string; // `${uid}:${workId}:t${trackNumber}:${chunkIndex}`
  workRecordId: string;
  iv: number[];
  cipherBytes: ArrayBuffer;
}

function openVaultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      const oldVersion = event.oldVersion;
      // Purge v1/v2 records (which may contain legacy synthetic buzzing WAV fallbacks)
      if (oldVersion < 3 && db.objectStoreNames.contains(META_STORE)) {
        db.deleteObjectStore(META_STORE);
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(CHUNK_STORE)) {
        const chunkStore = db.createObjectStore(CHUNK_STORE, { keyPath: 'key' });
        chunkStore.createIndex('byWorkRecordId', 'workRecordId', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function deriveUserDrmKey(
  uid: string,
  workId: string,
  drmToken: string,
  deviceLock?: string
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const lockSegment = deviceLock || 'PYRAMIDE_VAULT';
  const rawMaterial = encoder.encode(`${uid}::${workId}::${drmToken}::${lockSegment}::PYRAMIDE_VAULT_V3`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', rawMaterial);
  return crypto.subtle.importKey('raw', hashBuffer, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

function detectMimeFromMagicBytes(view: Uint8Array, fallbackMime: string): string {
  if (view.length >= 3 && view[0] === 0x49 && view[1] === 0x44 && view[2] === 0x33) {
    return 'audio/mpeg'; // ID3 (MP3)
  }
  if (view.length >= 2 && view[0] === 0xff && (view[1] & 0xe0) === 0xe0) {
    return 'audio/mpeg'; // MP3/ADTS frame sync
  }
  if (
    view.length >= 12 &&
    view[0] === 0x52 && view[1] === 0x49 && view[2] === 0x46 && view[3] === 0x46 &&
    view[8] === 0x57 && view[9] === 0x41 && view[10] === 0x56 && view[11] === 0x45
  ) {
    return 'audio/wav';
  }
  if (view.length >= 4 && view[0] === 0x66 && view[1] === 0x4c && view[2] === 0x61 && view[3] === 0x43) {
    return 'audio/flac';
  }
  if (view.length >= 4 && view[0] === 0x4f && view[1] === 0x67 && view[2] === 0x67 && view[3] === 0x53) {
    return 'audio/ogg';
  }
  if (view.length >= 8 && view[4] === 0x66 && view[5] === 0x74 && view[6] === 0x79 && view[7] === 0x70) {
    const brand = String.fromCharCode(view[8] || 0, view[9] || 0, view[10] || 0).toLowerCase();
    if (brand === 'm4a' || brand === 'm4b') return 'audio/mp4';
    return fallbackMime.startsWith('audio/') ? 'audio/mp4' : 'video/mp4';
  }
  if (view.length >= 4 && view[0] === 0x1a && view[1] === 0x45 && view[2] === 0xdf && view[3] === 0xa3) {
    return fallbackMime.startsWith('video/') ? 'video/webm' : 'audio/webm';
  }
  const cleanFallback = (fallbackMime || '').split(';')[0].trim().toLowerCase();
  if (cleanFallback.startsWith('audio/') || cleanFallback.startsWith('video/')) {
    return cleanFallback;
  }
  return 'audio/mpeg';
}

function looksLikeTextErrorPayload(view: Uint8Array): boolean {
  if (view.length === 0) return true;
  const sample = new TextDecoder()
    .decode(view.subarray(0, Math.min(64, view.length)))
    .trimStart()
    .toLowerCase();
  return (
    sample.startsWith('<!doctype') ||
    sample.startsWith('<html') ||
    sample.startsWith('<?xml') ||
    sample.startsWith('{"error"')
  );
}

async function putChunkRecord(db: IDBDatabase, record: EncryptedChunkRecord): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CHUNK_STORE, 'readwrite');
    tx.objectStore(CHUNK_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function deleteChunksForWork(db: IDBDatabase, workRecordId: string): Promise<void> {
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(CHUNK_STORE, 'readwrite');
      const index = tx.objectStore(CHUNK_STORE).index('byWorkRecordId');
      const req = index.openKeyCursor(IDBKeyRange.only(workRecordId));
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          tx.objectStore(CHUNK_STORE).delete(cursor.primaryKey);
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/**
 * Streams a media file from the server in 4 MB chunks, encrypts each chunk individually,
 * and saves it into IndexedDB without ever loading a 1-hour track/clip entirely into RAM.
 */
async function streamEncryptSourceToVault(params: {
  db: IDBDatabase;
  workRecordId: string;
  trackNumber: number;
  sourceUrls: string[];
  key: CryptoKey;
  onBytesProgress?: (received: number, total: number) => void;
}): Promise<SealedTrackMeta> {
  const candidates = Array.from(
    new Set(params.sourceUrls.map((u) => (u || '').trim()).filter(Boolean))
  );
  if (candidates.length === 0) {
    throw new Error(
      "Aucun fichier audio ou vidéo n'est attaché à cette œuvre. Republiez-la depuis la page artiste."
    );
  }

  let response: Response | null = null;
  let resolvedUrl = candidates[0];
  let hadNetworkError = false;

  for (const url of candidates) {
    try {
      const isCrossOrigin = /^https?:\/\//i.test(url) && typeof window !== 'undefined' && !url.startsWith(window.location.origin);
      const res = await fetch(url, {
        cache: 'no-store',
        ...(isCrossOrigin ? { mode: 'cors' } : {}),
      });
      if (!res.ok) {
        continue;
      }
      const mime = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
      if (mime === 'text/html' || mime === 'application/json') {
        continue;
      }
      response = res;
      resolvedUrl = url;
      break;
    } catch {
      hadNetworkError = true;
    }
  }

  if (!response) {
    throw new Error(
      hadNetworkError
        ? 'Connexion interrompue lors du téléchargement. Vérifiez votre réseau et réessayez.'
        : 'Fichier audio ou vidéo temporairement introuvable. Republiez ou remplacez ce titre depuis la page artiste.'
    );
  }

  const headerMime = (response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();

  const contentLength = Number(response.headers.get('content-length') || 0);
  const hashChunks: string[] = [];
  let detectedMime = headerMime || 'audio/mpeg';
  let totalBytes = 0;
  let chunkIndex = 0;

  const flushChunk = async (bytes: Uint8Array<ArrayBuffer>) => {
    if (bytes.byteLength === 0) return;
    if (chunkIndex === 0) {
      if (looksLikeTextErrorPayload(bytes)) {
        throw new Error(
          'Le fichier média est vide ou corrompu. Republiez ce titre depuis la page artiste.'
        );
      }
      detectedMime = detectMimeFromMagicBytes(bytes, headerMime);
    }

    const digest = await crypto.subtle.digest('SHA-256', bytes);
    hashChunks.push(
      Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
    );

    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipherBytes = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, params.key, bytes);
    await putChunkRecord(params.db, {
      key: `${params.workRecordId}:t${params.trackNumber}:${chunkIndex}`,
      workRecordId: params.workRecordId,
      iv: Array.from(iv),
      cipherBytes,
    });
    chunkIndex += 1;
    totalBytes += bytes.byteLength;
  };

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    let pending: Uint8Array<ArrayBuffer> = new Uint8Array(new ArrayBuffer(0));
    let receivedRaw = 0;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      receivedRaw += value.byteLength;

      const merged: Uint8Array<ArrayBuffer> = new Uint8Array(
        new ArrayBuffer(pending.byteLength + value.byteLength)
      );
      merged.set(pending, 0);
      merged.set(value, pending.byteLength);
      pending = merged;

      while (pending.byteLength >= CHUNK_SIZE_BYTES) {
        const piece = pending.slice(0, CHUNK_SIZE_BYTES);
        pending = pending.slice(CHUNK_SIZE_BYTES);
        await flushChunk(piece);
        params.onBytesProgress?.(totalBytes, contentLength || receivedRaw);
      }
    }

    if (pending.byteLength > 0) {
      await flushChunk(pending);
    }
    params.onBytesProgress?.(totalBytes, totalBytes);
  } else {
    const rawBuf = await response.arrayBuffer();
    const allBytes: Uint8Array<ArrayBuffer> = new Uint8Array(rawBuf);
    if (allBytes.byteLength === 0) {
      throw new Error('Le fichier média est vide.');
    }
    for (let offset = 0; offset < allBytes.byteLength; offset += CHUNK_SIZE_BYTES) {
      const piece = allBytes.slice(offset, Math.min(allBytes.byteLength, offset + CHUNK_SIZE_BYTES));
      await flushChunk(piece);
      params.onBytesProgress?.(totalBytes, allBytes.byteLength);
    }
  }

  if (totalBytes <= 0 || chunkIndex <= 0) {
    throw new Error('Le fichier audio ou vidéo est vide.');
  }

  const integrityHash = await sha256Hex(hashChunks.join(':'));
  return {
    trackNumber: params.trackNumber,
    mimeType: detectedMime,
    totalBytes,
    chunkCount: chunkIndex,
    integrityHash,
    sourceUrl: resolvedUrl,
  };
}

export async function sealWorkOffline(params: {
  uid: string;
  workId: string;
  drmToken: string;
  title: string;
  mediaSourceUrl?: string;
  fallbackMediaSourceUrl?: string;
  tracks?: TrackSealInput[];
  onProgress?: (percent: number, label?: string) => void;
}): Promise<{ ok: boolean; mimeType: string; integrityHash: string; totalBytes: number }> {
  const trackList: TrackSealInput[] =
    params.tracks && params.tracks.length > 0
      ? params.tracks.filter((t) => Boolean((t.audioUrl || t.fallbackAudioUrl || '').trim()))
      : (params.mediaSourceUrl || params.fallbackMediaSourceUrl || '').trim()
      ? [
          {
            trackNumber: 1,
            audioUrl: (params.mediaSourceUrl || params.fallbackMediaSourceUrl || '').trim(),
            fallbackAudioUrl:
              params.mediaSourceUrl && params.fallbackMediaSourceUrl
                ? params.fallbackMediaSourceUrl.trim()
                : undefined,
            title: params.title,
          },
        ]
      : [];

  if (trackList.length === 0) {
    throw new Error(
      "Aucun fichier audio ou vidéo n'est attaché à cette œuvre. Republiez-la depuis la page artiste."
    );
  }

  const workRecordId = `${params.uid}:${params.workId}`;
  const deviceLock = await getDeviceShieldFingerprint();
  const key = await deriveUserDrmKey(params.uid, params.workId, params.drmToken, deviceLock);
  const db = await openVaultDb();

  // Clean old chunks before writing fresh ones
  await deleteChunksForWork(db, workRecordId);

  const tracksMeta: Record<string, SealedTrackMeta> = {};
  let grandTotalBytes = 0;

  try {
    for (let i = 0; i < trackList.length; i += 1) {
      const t = trackList[i];
      const basePct = (i / trackList.length) * 100;
      const slicePct = 100 / trackList.length;
      const trackLabel =
        trackList.length > 1 ? `Piste ${i + 1}/${trackList.length}` : params.title;

      const meta = await streamEncryptSourceToVault({
        db,
        workRecordId,
        trackNumber: t.trackNumber || i + 1,
        sourceUrls: [t.audioUrl, t.fallbackAudioUrl || ''],
        key,
        onBytesProgress: (received, expected) => {
          const ratio = expected > 0 ? Math.min(1, received / expected) : 0;
          params.onProgress?.(Math.min(99, Math.round(basePct + ratio * slicePct)), trackLabel);
        },
      });
      tracksMeta[String(meta.trackNumber)] = meta;
      grandTotalBytes += meta.totalBytes;
    }
  } catch (err) {
    await deleteChunksForWork(db, workRecordId);
    throw err;
  }

  const firstMeta = tracksMeta[String(trackList[0].trackNumber || 1)];
  const record: EncryptedVaultRecord = {
    id: workRecordId,
    uid: params.uid,
    workId: params.workId,
    mimeType: firstMeta.mimeType,
    totalBytes: grandTotalBytes,
    chunkCount: firstMeta.chunkCount,
    integrityHash: firstMeta.integrityHash,
    deviceLock,
    sourceUrl: firstMeta.sourceUrl,
    tracksMeta,
    storedAt: new Date().toISOString(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readwrite');
    tx.objectStore(META_STORE).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });

  params.onProgress?.(100, params.title);

  return {
    ok: true,
    mimeType: firstMeta.mimeType,
    integrityHash: firstMeta.integrityHash,
    totalBytes: grandTotalBytes,
  };
}

export async function unlockOfflinePlaybackUrl(params: {
  uid: string;
  workId: string;
  drmToken: string;
  trackNumber?: number;
}): Promise<{ objectUrl: string; mimeType: string } | null> {
  const db = await openVaultDb();
  const workRecordId = `${params.uid}:${params.workId}`;
  const record = await new Promise<EncryptedVaultRecord | undefined>((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readonly');
    const req = tx.objectStore(META_STORE).get(workRecordId);
    req.onsuccess = () => resolve(req.result as EncryptedVaultRecord | undefined);
    req.onerror = () => reject(req.error);
  });

  if (!record) return null;

  const currentDevice = await getDeviceShieldFingerprint();
  if (record.deviceLock && record.deviceLock !== currentDevice) {
    throw new Error('Verrouillage anti-piratage : cette œuvre chiffrée est liée à un autre appareil.');
  }

  const targetTrackNum = params.trackNumber || 1;
  const trackMeta = record.tracksMeta?.[String(targetTrackNum)];
  const chunkCount = trackMeta ? trackMeta.chunkCount : record.chunkCount;
  const expectedHash = trackMeta ? trackMeta.integrityHash : record.integrityHash;
  const storedMime = trackMeta ? trackMeta.mimeType : record.mimeType;

  if (!chunkCount || chunkCount <= 0) {
    return null;
  }

  const key = await deriveUserDrmKey(params.uid, params.workId, params.drmToken, record.deviceLock);
  const plainParts: BlobPart[] = [];
  const hashChunks: string[] = [];
  let safeMime = storedMime || 'audio/mpeg';

  for (let i = 0; i < chunkCount; i += 1) {
    const chunkKey = `${workRecordId}:t${targetTrackNum}:${i}`;
    const chunkRec = await new Promise<EncryptedChunkRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(CHUNK_STORE, 'readonly');
      const req = tx.objectStore(CHUNK_STORE).get(chunkKey);
      req.onsuccess = () => resolve(req.result as EncryptedChunkRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    if (!chunkRec) {
      throw new Error(
        'Un fragment hors-ligne est manquant. Re-téléchargez ce titre depuis votre Galerie PY.'
      );
    }
    const iv = new Uint8Array(chunkRec.iv);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, chunkRec.cipherBytes);
    const plainView = new Uint8Array(plainBuf);

    if (i === 0) {
      if (looksLikeTextErrorPayload(plainView)) {
        throw new Error(
          'Ce fichier hors-ligne est corrompu. Re-téléchargez le titre depuis votre Galerie PY.'
        );
      }
      safeMime = detectMimeFromMagicBytes(plainView, storedMime);
    }

    const digest = await crypto.subtle.digest('SHA-256', plainView);
    hashChunks.push(
      Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('')
    );
    plainParts.push(plainView);
  }

  if (expectedHash) {
    const actualHash = await sha256Hex(hashChunks.join(':'));
    if (actualHash !== expectedHash) {
      throw new Error("Alerte d'intégrité DRM : le fichier local a été altéré.");
    }
  }

  const blob = new Blob(plainParts, { type: safeMime });
  return {
    objectUrl: URL.createObjectURL(blob),
    mimeType: safeMime,
  };
}

export async function isWorkSealedOffline(uid: string, workId: string): Promise<boolean> {
  try {
    const db = await openVaultDb();
    return await new Promise<boolean>((resolve) => {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).getKey(`${uid}:${workId}`);
      req.onsuccess = () => resolve(Boolean(req.result));
      req.onerror = () => resolve(false);
    });
  } catch {
    return false;
  }
}

export async function listSealedWorkIds(uid: string): Promise<string[]> {
  try {
    const db = await openVaultDb();
    return await new Promise<string[]>((resolve) => {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).getAllKeys();
      req.onsuccess = () => {
        const prefix = `${uid}:`;
        const keys = (req.result || [])
          .map((k) => String(k))
          .filter((k) => k.startsWith(prefix))
          .map((k) => k.slice(prefix.length));
        resolve(keys);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function purgeWorkOffline(uid: string, workId: string): Promise<void> {
  try {
    const db = await openVaultDb();
    const workRecordId = `${uid}:${workId}`;
    await deleteChunksForWork(db, workRecordId);
    await new Promise<void>((resolve) => {
      const tx = db.transaction(META_STORE, 'readwrite');
      tx.objectStore(META_STORE).delete(workRecordId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage errors on purge
  }
}

/**
 * Converts a local /api/media/:fileId URL into its cached ~250KB 10.5s preview endpoint
 * so previews start instantly even on 1-hour audios, clips, mixtapes, and albums.
 */
export function toFastPreviewUrl(mediaSourceUrl?: string | null): string {
  const raw = (mediaSourceUrl || '').trim();
  if (!raw) return '';
  const match = /^\/api\/media\/([a-zA-Z0-9._\-]+)$/.exec(raw);
  if (match) {
    return `/api/media/${match[1]}/preview`;
  }
  return raw;
}
