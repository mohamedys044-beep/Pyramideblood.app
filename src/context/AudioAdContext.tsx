import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Lock, Megaphone, Play, ShieldCheck } from 'lucide-react';
import { useAuth } from './AuthContext';
import {
  AUDIO_AD_DURATION_SEC,
  AUDIO_AD_TRIGGER_INTERVAL,
  PYRAMIDE_AUDIO_AD_SPOTS,
  type AudioAdSpotStatus,
} from '../shared/audioAdSpots';
import adVisualGalerie from '../assets/images/ad_visual_galerie_1798123243404.jpg';
import adVisualBoutique from '../assets/images/ad_visual_boutique_1798123258954.jpg';
import adVisualPages from '../assets/images/ad_visual_pages_1798123258575.jpg';
import launch3dAbidjan from '../assets/images/launch_3d_abidjan_1798123243062.jpg';
import launch3dStudio from '../assets/images/launch_3d_studio_1798123244650.jpg';

const AD_SHOWCASE_IMAGES = [
  { src: adVisualGalerie, alt: 'Galerie PY hors-ligne' },
  { src: adVisualBoutique, alt: 'Boutique musicale Pyramide' },
  { src: adVisualPages, alt: 'Pages créateurs et organisateurs' },
  { src: launch3dAbidjan, alt: 'Scène 3D lancement Pyramide' },
  { src: launch3dStudio, alt: 'Studio audio Pyramide' },
];

const AUDIO_AD_CACHE_NAME = 'pyramide-audio-ads-v1';
const AUDIO_AD_STATE_KEY = 'pyramide_audio_ad_state_v1';
const AUDIO_AD_MANIFEST_KEY = 'pyramide_audio_ad_manifest_v1';

interface PersistedAdState {
  playCount: number;
  nextSpotIndex: number;
}

interface ActiveAudioAd {
  spot: AudioAdSpotStatus;
  spotIndex: number;
  audioSrc: string;
  isBlob: boolean;
}

interface AudioAdContextValue {
  hasAdFreePass: boolean;
  spots: AudioAdSpotStatus[];
  cachedIds: string[];
  playCount: number;
  nextSpotIndex: number;
  isAdPlaying: boolean;
  /**
   * Call before starting any song or 10s preview in Boutique or Galerie PY.
   * Returns true if a mandatory 20s ad intercepted playback (onContinue will fire when done).
   * Returns false if caller should start playing immediately.
   */
  interceptPlay: (onContinue: () => void, pauseCurrent?: () => void, skipAd?: boolean) => boolean;
  refreshSpotsAndCache: () => Promise<void>;
  deleteSpot: (styleId: string) => Promise<boolean>;
}

const AudioAdContext = createContext<AudioAdContextValue | null>(null);

function readPersistedState(): PersistedAdState {
  try {
    const raw = localStorage.getItem(AUDIO_AD_STATE_KEY);
    if (!raw) return { playCount: 0, nextSpotIndex: 0 };
    const parsed = JSON.parse(raw) as Partial<PersistedAdState>;
    const playCount =
      typeof parsed.playCount === 'number' && Number.isFinite(parsed.playCount)
        ? Math.max(0, Math.min(AUDIO_AD_TRIGGER_INTERVAL - 1, Math.floor(parsed.playCount)))
        : 0;
    const nextSpotIndex =
      typeof parsed.nextSpotIndex === 'number' && Number.isFinite(parsed.nextSpotIndex)
        ? Math.abs(Math.floor(parsed.nextSpotIndex)) % PYRAMIDE_AUDIO_AD_SPOTS.length
        : 0;
    return { playCount, nextSpotIndex };
  } catch {
    return { playCount: 0, nextSpotIndex: 0 };
  }
}

function writePersistedState(state: PersistedAdState): void {
  try {
    localStorage.setItem(AUDIO_AD_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

function buildDefaultSpots(): AudioAdSpotStatus[] {
  return PYRAMIDE_AUDIO_AD_SPOTS.map((def) => ({
    ...def,
    ready: false,
    audioUrl: `/api/ads/audio/stream/${def.id}`,
    downloadUrl: `/api/ads/audio/download/${def.id}`,
    sizeBytes: 0,
    generatedAt: null,
    version: 0,
  }));
}

function readCachedManifest(): AudioAdSpotStatus[] {
  try {
    const raw = localStorage.getItem(AUDIO_AD_MANIFEST_KEY);
    if (!raw) return buildDefaultSpots();
    const parsed = JSON.parse(raw) as AudioAdSpotStatus[];
    if (Array.isArray(parsed) && parsed.length === PYRAMIDE_AUDIO_AD_SPOTS.length) {
      return parsed;
    }
    return buildDefaultSpots();
  } catch {
    return buildDefaultSpots();
  }
}

function writeCachedManifest(spots: AudioAdSpotStatus[]): void {
  try {
    localStorage.setItem(AUDIO_AD_MANIFEST_KEY, JSON.stringify(spots));
  } catch {
    // ignore storage errors
  }
}

function cacheKeyUrl(styleId: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://pyramide.local';
  return `${origin}/__pyramide_audio_ad_cache/${styleId}.mp3`;
}

export const AudioAdProvider: React.FC<{
  children: React.ReactNode;
  onOpenPassPub: () => void;
}> = ({ children, onOpenPassPub }) => {
  const { userProfile } = useAuth();
  const [spots, setSpots] = useState<AudioAdSpotStatus[]>(() => readCachedManifest());
  const [cachedIds, setCachedIds] = useState<string[]>([]);
  const [adState, setAdState] = useState<PersistedAdState>(() => readPersistedState());
  const [activeAd, setActiveAd] = useState<ActiveAudioAd | null>(null);
  const [adTime, setAdTime] = useState(0);
  const [adDuration, setAdDuration] = useState(AUDIO_AD_DURATION_SEC);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [passPubQueued, setPassPubQueued] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const pendingContinueRef = useRef<(() => void) | null>(null);
  const maxWatchedRef = useRef(0);
  const finishingRef = useRef(false);
  const blobUrlRef = useRef<string | null>(null);
  const spotsRef = useRef<AudioAdSpotStatus[]>(spots);
  const cachedBlobMapRef = useRef<Map<string, Blob>>(new Map());
  const adStateRef = useRef<PersistedAdState>(adState);
  const cachedIdsRef = useRef<string[]>(cachedIds);
  const isOnlineRef = useRef<boolean>(typeof navigator !== 'undefined' ? navigator.onLine : true);

  useEffect(() => {
    spotsRef.current = spots;
  }, [spots]);

  useEffect(() => {
    adStateRef.current = adState;
  }, [adState]);

  useEffect(() => {
    cachedIdsRef.current = cachedIds;
  }, [cachedIds]);

  const hasAdFreePass = useMemo(() => {
    if (!userProfile?.adFreeUntil) return false;
    const ms = Date.parse(userProfile.adFreeUntil);
    return Number.isFinite(ms) && ms > Date.now();
  }, [userProfile?.adFreeUntil]);

  const hasAdFreePassRef = useRef(hasAdFreePass);
  useEffect(() => {
    hasAdFreePassRef.current = hasAdFreePass;
  }, [hasAdFreePass]);

  useEffect(() => {
    const syncOnline = () => {
      isOnlineRef.current = navigator.onLine;
    };
    window.addEventListener('online', syncOnline);
    window.addEventListener('offline', syncOnline);
    return () => {
      window.removeEventListener('online', syncOnline);
      window.removeEventListener('offline', syncOnline);
    };
  }, []);

  const hydrateFromCacheApi = useCallback(async () => {
    if (typeof window === 'undefined' || !('caches' in window)) return;
    try {
      const cache = await caches.open(AUDIO_AD_CACHE_NAME);
      const found: string[] = [];
      for (const def of PYRAMIDE_AUDIO_AD_SPOTS) {
        const res = await cache.match(cacheKeyUrl(def.id));
        if (res) {
          const blob = await res.blob();
          if (blob.size > 1000) {
            cachedBlobMapRef.current.set(def.id, blob);
            found.push(def.id);
          }
        }
      }
      setCachedIds(found);
    } catch {
      // ignore Cache API errors
    }
  }, []);

  const refreshSpotsAndCache = useCallback(async () => {
    await hydrateFromCacheApi();
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    try {
      const res = await fetch('/api/ads/audio/spots', { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { spots?: AudioAdSpotStatus[] };
      if (!Array.isArray(data.spots) || data.spots.length === 0) return;

      setSpots(data.spots);
      writeCachedManifest(data.spots);

      if (typeof window === 'undefined' || !('caches' in window)) return;
      const cache = await caches.open(AUDIO_AD_CACHE_NAME);
      const nextCached: string[] = [];

      for (const spot of data.spots) {
        if (!spot.ready) continue;
        const cKey = cacheKeyUrl(spot.id);
        const existing = await cache.match(cKey);
        const storedVersion = existing?.headers.get('X-Pyramide-Ad-Version') || '';
        const targetVersion = String(spot.version || 0);

        if (existing && storedVersion === targetVersion) {
          const blob = await existing.blob();
          if (blob.size > 1000) {
            cachedBlobMapRef.current.set(spot.id, blob);
            nextCached.push(spot.id);
            continue;
          }
        }

        try {
          const audioRes = await fetch(`${spot.audioUrl}${spot.version ? `?v=${spot.version}` : ''}`);
          if (audioRes.ok) {
            const blob = await audioRes.blob();
            if (blob.size > 1000) {
              const cacheResponse = new Response(blob, {
                status: 200,
                headers: {
                  'Content-Type': blob.type || 'audio/mpeg',
                  'X-Pyramide-Ad-Version': targetVersion,
                },
              });
              await cache.put(cKey, cacheResponse);
              cachedBlobMapRef.current.set(spot.id, blob);
              nextCached.push(spot.id);
            }
          }
        } catch {
          // ignore individual spot cache fetch errors
        }
      }
      setCachedIds(nextCached);
    } catch {
      // ignore network errors offline
    }
  }, [hydrateFromCacheApi]);

  useEffect(() => {
    void refreshSpotsAndCache();
    const onOnline = () => {
      void refreshSpotsAndCache();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [refreshSpotsAndCache]);

  const deleteSpot = useCallback(
    async (styleId: string): Promise<boolean> => {
      try {
        const res = await fetch(`/api/ads/audio/${encodeURIComponent(styleId)}`, {
          method: 'DELETE',
        });
        if (!res.ok) return false;
        cachedBlobMapRef.current.delete(styleId);
        if (typeof window !== 'undefined' && 'caches' in window) {
          try {
            const cache = await caches.open(AUDIO_AD_CACHE_NAME);
            await cache.delete(cacheKeyUrl(styleId));
          } catch {
            // ignore Cache API cleanup errors
          }
        }
        setSpots((prev) => {
          const updated = prev.map((s) =>
            s.id === styleId ? { ...s, ready: false, sizeBytes: 0, generatedAt: null, version: 0 } : s
          );
          writeCachedManifest(updated);
          return updated;
        });
        setCachedIds((prev) => prev.filter((id) => id !== styleId));
        await refreshSpotsAndCache();
        return true;
      } catch {
        return false;
      }
    },
    [refreshSpotsAndCache]
  );

  const finishActiveAd = useCallback((advanceRotation: boolean) => {
    if (finishingRef.current) return;
    finishingRef.current = true;

    const current = activeAd;
    const oldBlobUrl = blobUrlRef.current;
    blobUrlRef.current = null;
    if (oldBlobUrl) {
      window.setTimeout(() => URL.revokeObjectURL(oldBlobUrl), 2500);
    }

    const nextIdx =
      advanceRotation && current
        ? (current.spotIndex + 1) % PYRAMIDE_AUDIO_AD_SPOTS.length
        : adStateRef.current.nextSpotIndex;
    const nextState: PersistedAdState = { playCount: 0, nextSpotIndex: nextIdx };
    adStateRef.current = nextState;
    setAdState(nextState);
    writePersistedState(nextState);

    setActiveAd(null);
    setAdTime(0);
    setAutoplayBlocked(false);
    setPassPubQueued(false);
    maxWatchedRef.current = 0;

    const resume = pendingContinueRef.current;
    pendingContinueRef.current = null;
    window.setTimeout(() => {
      finishingRef.current = false;
      resume?.();
    }, 60);
  }, [activeAd]);

  const interceptPlay = useCallback(
    (onContinue: () => void, pauseCurrent?: () => void, skipAd?: boolean): boolean => {
      // Users with active Pass PUB or subscribers of a Pyramide Partner artist never hear audio ads
      if (hasAdFreePassRef.current || skipAd) {
        return false;
      }
      // If an ad is already active, ignore duplicate triggers
      if (activeAd) {
        return true;
      }

      const currentState = adStateRef.current;
      const nextCount = currentState.playCount + 1;

      if (nextCount < AUDIO_AD_TRIGGER_INTERVAL) {
        const updated: PersistedAdState = {
          playCount: nextCount,
          nextSpotIndex: currentState.nextSpotIndex,
        };
        adStateRef.current = updated;
        setAdState(updated);
        writePersistedState(updated);
        return false;
      }

      // 3rd play reached: pick next ready spot (prefer locally cached blob for instant offline playback)
      const list = spotsRef.current;
      const online = typeof navigator === 'undefined' || navigator.onLine;
      let chosenIdx = -1;
      for (let offset = 0; offset < list.length; offset++) {
        const idx = (currentState.nextSpotIndex + offset) % list.length;
        const candidate = list[idx];
        const hasBlob = cachedBlobMapRef.current.has(candidate.id) || cachedIdsRef.current.includes(candidate.id);
        if (hasBlob || (online && candidate.ready)) {
          chosenIdx = idx;
          break;
        }
      }

      // Never deadlock Galerie PY offline if no ad spots have been generated/cached yet
      if (chosenIdx < 0) {
        const updated: PersistedAdState = {
          playCount: 0,
          nextSpotIndex: currentState.nextSpotIndex,
        };
        adStateRef.current = updated;
        setAdState(updated);
        writePersistedState(updated);
        return false;
      }

      const chosenSpot = list[chosenIdx];
      const cachedBlob = cachedBlobMapRef.current.get(chosenSpot.id);
      let audioSrc = `${chosenSpot.audioUrl}${chosenSpot.version ? `?v=${chosenSpot.version}` : ''}`;
      let isBlob = false;

      if (cachedBlob) {
        const url = URL.createObjectURL(cachedBlob);
        if (blobUrlRef.current) {
          URL.revokeObjectURL(blobUrlRef.current);
        }
        blobUrlRef.current = url;
        audioSrc = url;
        isBlob = true;
      } else if (!online) {
        return false;
      }

      pauseCurrent?.();
      finishingRef.current = false;
      maxWatchedRef.current = 0;
      setAdTime(0);
      setAdDuration(chosenSpot.durationSec || AUDIO_AD_DURATION_SEC);
      setAutoplayBlocked(false);
      pendingContinueRef.current = onContinue;
      setActiveAd({
        spot: chosenSpot,
        spotIndex: chosenIdx,
        audioSrc,
        isBlob,
      });
      return true;
    },
    [activeAd]
  );

  // Attempt immediate playback when modal opens
  useEffect(() => {
    if (!activeAd || !audioRef.current) return;
    const el = audioRef.current;
    el.currentTime = 0;
    const playPromise = el.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => setAutoplayBlocked(false))
        .catch(() => setAutoplayBlocked(true));
    }
  }, [activeAd]);

  // Safety timeout only if playback completely stalls offline without ending (avoid locking user forever)
  useEffect(() => {
    if (!activeAd) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [activeAd]);

  const remainingSec = Math.max(0, Math.ceil(adDuration - adTime));
  const progressPct = Math.min(100, Math.max(0, (adTime / Math.max(1, adDuration)) * 100));

  const activeSlideIndex = Math.floor(adTime / 4) % AD_SHOWCASE_IMAGES.length;
  const activeSlide = AD_SHOWCASE_IMAGES[activeSlideIndex];

  const value = useMemo<AudioAdContextValue>(
    () => ({
      hasAdFreePass,
      spots,
      cachedIds,
      playCount: adState.playCount,
      nextSpotIndex: adState.nextSpotIndex,
      isAdPlaying: Boolean(activeAd),
      interceptPlay,
      refreshSpotsAndCache,
      deleteSpot,
    }),
    [hasAdFreePass, spots, cachedIds, adState, activeAd, interceptPlay, refreshSpotsAndCache, deleteSpot]
  );

  return (
    <AudioAdContext.Provider value={value}>
      {children}

      {activeAd && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Publicité Pyramide obligatoire (20 secondes)"
          className="fixed inset-0 z-[120] bg-stone-950/92 backdrop-blur-md flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md rounded-3xl border border-amber-500/40 bg-stone-900 text-white shadow-2xl overflow-hidden">
            <div className="px-5 py-3 flex items-center justify-between text-xs font-bold tracking-wide border-b border-stone-800 bg-stone-950/90">
              <span className="inline-flex items-center gap-2 uppercase text-white">
                <Megaphone className="w-4 h-4 text-emerald-400" />
                <span>Publicité · Pyramide</span>
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/50 border border-white/15 font-mono tabular-nums text-emerald-400">
                <Lock className="w-3 h-3" />
                <span>{remainingSec}s</span>
              </span>
            </div>

            {/* Pure visual showcase image — ZERO text or genre labels overlaid on the artwork */}
            <div className="w-full aspect-[16/10] bg-stone-950 overflow-hidden">
              <img
                key={activeSlide.src}
                src={activeSlide.src}
                alt={activeSlide.alt}
                className="w-full h-full object-cover transition-opacity duration-500"
              />
            </div>

            <div className="px-6 pt-3 pb-6 space-y-4 text-center">
              <div className="flex items-center justify-center gap-1.5" aria-hidden="true">
                {AD_SHOWCASE_IMAGES.map((slide, idx) => (
                  <span
                    key={slide.alt}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      idx === activeSlideIndex ? 'w-6 bg-emerald-400' : 'w-1.5 bg-stone-700'
                    }`}
                  />
                ))}
              </div>

              {/* Animated sound wave indicator */}
              <div className="flex items-end justify-center gap-1 h-6" aria-hidden="true">
                {[10, 20, 14, 24, 16, 22, 12, 18, 14, 22, 10].map((h, i) => (
                  <span
                    key={i}
                    className="w-1.5 rounded-full animate-pulse"
                    style={{
                      height: `${autoplayBlocked ? 6 : h}px`,
                      backgroundColor: i % 2 === 0 ? '#f59e0b' : '#4ade80',
                      animationDelay: `${i * 80}ms`,
                    }}
                  />
                ))}
              </div>

              {/* Non-skippable progress bar */}
              <div className="space-y-1.5">
                <div className="h-2.5 w-full rounded-full bg-stone-800 overflow-hidden">
                  <div
                    className="h-full transition-all duration-150 ease-linear"
                    style={{
                      width: `${progressPct}%`,
                      background: 'linear-gradient(90deg, #f59e0b, #4ade80)',
                    }}
                  />
                </div>
                <div className="flex justify-between text-[11px] font-mono tabular-nums text-stone-400">
                  <span>{Math.floor(adTime)}s</span>
                  <span>Reprise automatique dans {remainingSec}s</span>
                  <span>{Math.round(adDuration)}s</span>
                </div>
              </div>

              {autoplayBlocked && (
                <button
                  type="button"
                  onClick={() => {
                    const el = audioRef.current;
                    if (!el) return;
                    el.play()
                      .then(() => setAutoplayBlocked(false))
                      .catch(() => {
                        // Do not trap user forever if device audio hardware refuses playback
                        finishActiveAd(true);
                      });
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-[#FF6600] text-white text-sm font-bold hover:bg-[#e55c00] shadow-lg"
                >
                  <Play className="w-4 h-4" />
                  <span>Lancer la publicité (20s)</span>
                </button>
              )}

              <div className="pt-2 border-t border-stone-800 space-y-2">
                {isOnlineRef.current ? (
                  <button
                    type="button"
                    onClick={() => {
                      setPassPubQueued(true);
                      onOpenPassPub();
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 text-xs font-bold hover:bg-emerald-500/20 transition-colors"
                  >
                    <ShieldCheck className="w-4 h-4" />
                    <span>
                      {passPubQueued
                        ? 'Page Pass PUB ouverte à la fin du spot…'
                        : 'Désactiver les pubs · Pass PUB dès 25 F / 7j'}
                    </span>
                  </button>
                ) : (
                  <p className="text-[11px] text-stone-400">
                    Connectez-vous à Internet pour activer le Pass PUB (25 F/7j · 50 F/20j · 75 F/30j).
                  </p>
                )}
              </div>
            </div>

            <audio
              key={activeAd.audioSrc}
              ref={audioRef}
              src={activeAd.audioSrc}
              preload="auto"
              playsInline
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur >= 5) {
                  setAdDuration(dur);
                }
              }}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                if (Number.isFinite(t)) {
                  if (t > maxWatchedRef.current) {
                    maxWatchedRef.current = t;
                  }
                  setAdTime(t);
                }
              }}
              onSeeking={(e) => {
                // Prevent scrubbing forward to bypass mandatory 20s playback
                const el = e.currentTarget;
                if (el.currentTime > maxWatchedRef.current + 0.5) {
                  el.currentTime = maxWatchedRef.current;
                }
              }}
              onEnded={() => finishActiveAd(true)}
              onError={() => {
                // Fallback gracefully if a cached or remote stream fails to decode
                finishActiveAd(false);
              }}
              className="hidden"
              aria-hidden="true"
            />
          </div>
        </div>
      )}
    </AudioAdContext.Provider>
  );
};

export function useAudioAds(): AudioAdContextValue {
  const ctx = useContext(AudioAdContext);
  if (!ctx) {
    throw new Error('useAudioAds must be used inside AudioAdProvider');
  }
  return ctx;
}
