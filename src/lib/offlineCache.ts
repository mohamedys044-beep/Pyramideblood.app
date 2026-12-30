/**
 * Pyramide — Cache Hors-Ligne (IndexedDB + Cache API)
 * Sauvegarde les ~15 dernières publications du fil d'actualité, les profils & pages artistes/organisateurs,
 * la bibliothèque Galerie PY et pré-charge les photos de profil, bannières et pochettes pour un affichage
 * fluide sans Wi-Fi ni connexion Internet.
 */

import type {
  ArtistPage,
  ArtistPost,
  EventAnnouncement,
  FollowRelation,
  GalerieItem,
  MusicalWork,
  OrganizerPage,
  UserPublicProfile,
} from '../types/pyramide';

export const OFFLINE_FEED_LIMIT = 15;
export const OFFLINE_IMAGES_CACHE_NAME = 'pyramide-offline-images-v1';

const CACHE_DB_NAME = 'pyramide_offline_cache_v1';
const CACHE_DB_VERSION = 1;
const SNAPSHOT_STORE = 'snapshots';

export interface OfflineFeedSnapshot {
  posts: ArtistPost[];
  announcements: EventAnnouncement[];
  artists: ArtistPage[];
  works: MusicalWork[];
  savedAt: string;
}

export interface OfflineUserLibrarySnapshot {
  uid: string;
  userProfile: UserPublicProfile | null;
  galerieItems: GalerieItem[];
  myArtistPages: ArtistPage[];
  myOrganizerPages: OrganizerPage[];
  follows: FollowRelation[];
  savedAt: string;
}

export interface OfflineGalerieCataloguesSnapshot {
  uid: string;
  followedArtists: ArtistPage[];
  catalogueWorksByArtist: Record<string, MusicalWork[]>;
  savedAt: string;
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(CACHE_DB_NAME, CACHE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbSet<T>(key: string, value: T): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota or private-mode errors gracefully
  }
}

async function idbGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openCacheDb();
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
      const req = tx.objectStore(SNAPSHOT_STORE).get(key);
      req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbDelete(key: string): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
      tx.objectStore(SNAPSHOT_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

function safeTimestampMs(value: unknown): number {
  if (!value) return 0;
  if (typeof value === 'object' && value !== null) {
    if ('toMillis' in value && typeof (value as { toMillis: unknown }).toMillis === 'function') {
      try {
        return Number((value as { toMillis: () => number }).toMillis()) || 0;
      } catch {
        return 0;
      }
    }
    if ('seconds' in value) {
      return Number((value as { seconds: number }).seconds) * 1000 || 0;
    }
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const ms = typeof value === 'number' ? value : Date.parse(value);
    return Number.isNaN(ms) ? 0 : ms;
  }
  return 0;
}

/**
 * Normalizes Firestore Timestamp values into ISO strings so IndexedDB serialization
 * preserves accurate publication dates offline.
 */
function sanitizeForOffline<T>(obj: T): T {
  try {
    return JSON.parse(
      JSON.stringify(obj, (_key, val) => {
        if (val && typeof val === 'object') {
          if (typeof val.toDate === 'function') {
            try {
              return val.toDate().toISOString();
            } catch {
              return null;
            }
          }
          if (typeof val.seconds === 'number' && typeof val.nanoseconds === 'number') {
            return new Date(val.seconds * 1000).toISOString();
          }
        }
        return val;
      })
    ) as T;
  } catch {
    return obj;
  }
}

/**
 * Pre-warms Cache API with profile photos, page banners, cover arts, and post images
 * so they remain immediately visible when Wi-Fi / mobile data is turned off.
 */
export async function cacheOfflineImages(urls: Array<string | undefined | null>): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;

  const unique = Array.from(
    new Set(
      urls
        .map((u) => (u || '').trim())
        .filter((u) => u && (u.startsWith('https://') || u.startsWith('http://') || u.startsWith('/')))
        .filter((u) => !u.startsWith('/api/media/'))
    )
  ).slice(0, 120);

  if (unique.length === 0) return;

  try {
    const cache = await caches.open(OFFLINE_IMAGES_CACHE_NAME);
    const existingKeys = await cache.keys();
    const existingUrlSet = new Set(existingKeys.map((r) => r.url));

    await Promise.allSettled(
      unique.map(async (rawUrl) => {
        let absUrl = rawUrl;
        try {
          absUrl = new URL(rawUrl, window.location.origin).href;
        } catch {
          return;
        }
        if (existingUrlSet.has(absUrl)) return;
        const isSameOrigin = absUrl.startsWith(window.location.origin);
        try {
          const res = await fetch(absUrl, {
            mode: isSameOrigin ? 'same-origin' : 'no-cors',
            credentials: isSameOrigin ? 'same-origin' : 'omit',
            cache: 'force-cache',
          });
          if (res.ok || res.type === 'opaque') {
            await cache.put(absUrl, res);
          }
        } catch {
          // ignore individual image fetch errors
        }
      })
    );
  } catch {
    // ignore Cache API errors
  }
}

export async function saveOfflineFeedSnapshot(params: {
  posts: ArtistPost[];
  announcements: EventAnnouncement[];
  artists: ArtistPage[];
  works: MusicalWork[];
}): Promise<void> {
  type CombinedEntry =
    | { kind: 'post'; ts: number; data: ArtistPost }
    | { kind: 'ann'; ts: number; data: EventAnnouncement };

  const combined: CombinedEntry[] = [
    ...params.posts.map((p) => ({ kind: 'post' as const, ts: safeTimestampMs(p.createdAt), data: p })),
    ...params.announcements.map((a) => ({ kind: 'ann' as const, ts: safeTimestampMs(a.createdAt), data: a })),
  ]
    .sort((a, b) => b.ts - a.ts)
    .slice(0, OFFLINE_FEED_LIMIT);

  const limitedPosts = combined
    .filter((e): e is { kind: 'post'; ts: number; data: ArtistPost } => e.kind === 'post')
    .map((e) => e.data);
  const limitedAnnouncements = combined
    .filter((e): e is { kind: 'ann'; ts: number; data: EventAnnouncement } => e.kind === 'ann')
    .map((e) => e.data);

  const snapshot: OfflineFeedSnapshot = {
    posts: sanitizeForOffline(limitedPosts),
    announcements: sanitizeForOffline(limitedAnnouncements),
    artists: sanitizeForOffline(params.artists.slice(0, 60)),
    works: sanitizeForOffline(params.works.slice(0, 40)),
    savedAt: new Date().toISOString(),
  };

  await idbSet('feed_snapshot', snapshot);

  const imageUrls: Array<string | undefined | null> = [
    '/pwa-192x192.png',
    '/pwa-512x512.png',
    '/apple-touch-icon.png',
    '/icon.svg',
  ];
  snapshot.posts.forEach((p) => {
    if (p.mediaType === 'image') imageUrls.push(p.mediaUrl);
  });
  snapshot.announcements.forEach((a) => {
    if (a.mediaType === 'image') imageUrls.push(a.mediaUrl);
  });
  snapshot.artists.forEach((art) => {
    imageUrls.push(art.photoUrl);
    imageUrls.push(art.bannerUrl);
  });
  snapshot.works.forEach((w) => {
    imageUrls.push(w.coverUrl);
  });
  void cacheOfflineImages(imageUrls);
}

export async function readOfflineFeedSnapshot(): Promise<OfflineFeedSnapshot | null> {
  return idbGet<OfflineFeedSnapshot>('feed_snapshot');
}

export async function saveOfflineLibrarySnapshot(
  snapshot: Omit<OfflineUserLibrarySnapshot, 'savedAt'>
): Promise<void> {
  const clean: OfflineUserLibrarySnapshot = {
    uid: snapshot.uid,
    userProfile: sanitizeForOffline(snapshot.userProfile),
    galerieItems: sanitizeForOffline(snapshot.galerieItems),
    myArtistPages: sanitizeForOffline(snapshot.myArtistPages),
    myOrganizerPages: sanitizeForOffline(snapshot.myOrganizerPages),
    follows: sanitizeForOffline(snapshot.follows),
    savedAt: new Date().toISOString(),
  };
  await idbSet('library_snapshot', clean);

  const imageUrls: Array<string | undefined | null> = [
    clean.userProfile?.photoUrl,
    '/pwa-192x192.png',
    '/apple-touch-icon.png',
  ];
  clean.galerieItems.forEach((item) => {
    imageUrls.push(item.coverUrl);
    item.tracks?.forEach((t) => imageUrls.push(t.coverUrl));
  });
  clean.myArtistPages.forEach((p) => {
    imageUrls.push(p.photoUrl);
    imageUrls.push(p.bannerUrl);
  });
  clean.myOrganizerPages.forEach((p) => {
    imageUrls.push(p.photoUrl);
    imageUrls.push(p.bannerUrl);
  });
  void cacheOfflineImages(imageUrls);
}

export async function readOfflineLibrarySnapshot(): Promise<OfflineUserLibrarySnapshot | null> {
  return idbGet<OfflineUserLibrarySnapshot>('library_snapshot');
}

export async function saveOfflineGalerieCatalogues(
  snapshot: Omit<OfflineGalerieCataloguesSnapshot, 'savedAt'>
): Promise<void> {
  const clean: OfflineGalerieCataloguesSnapshot = {
    uid: snapshot.uid,
    followedArtists: sanitizeForOffline(snapshot.followedArtists),
    catalogueWorksByArtist: sanitizeForOffline(snapshot.catalogueWorksByArtist),
    savedAt: new Date().toISOString(),
  };
  await idbSet('galerie_catalogues', clean);

  const imageUrls: Array<string | undefined | null> = [];
  clean.followedArtists.forEach((art) => {
    imageUrls.push(art.photoUrl);
    imageUrls.push(art.bannerUrl);
  });
  Object.values(clean.catalogueWorksByArtist).forEach((list) => {
    list.forEach((w) => imageUrls.push(w.coverUrl));
  });
  void cacheOfflineImages(imageUrls);
}

export async function readOfflineGalerieCatalogues(): Promise<OfflineGalerieCataloguesSnapshot | null> {
  return idbGet<OfflineGalerieCataloguesSnapshot>('galerie_catalogues');
}

export async function clearOfflineUserSnapshots(): Promise<void> {
  await Promise.all([idbDelete('library_snapshot'), idbDelete('galerie_catalogues')]);
}
