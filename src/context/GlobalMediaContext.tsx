import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useAuth } from './AuthContext';
import { unlockOfflinePlaybackUrl } from '../lib/drmVault';
import {
  setLockScreenPlaybackState,
  updateLockScreenMediaSession,
  updateLockScreenPositionState,
} from '../lib/mediaSessionLockScreen';
import type { GalerieItem } from '../types/pyramide';

export function formatPlaybackTime(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(totalSeconds) ? totalSeconds : 0));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

interface GlobalMediaContextValue {
  activeItem: GalerieItem | null;
  activeTrackIndex: number;
  playbackUrl: string | null;
  isPlaying: boolean;
  isBuffering: boolean;
  currentTime: number;
  duration: number;
  playbackError: string | null;
  isOnline: boolean;
  clipExpanded: boolean;
  setClipExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  audioRef: React.RefObject<HTMLAudioElement | null>;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  playItem: (item: GalerieItem, trackIdx?: number, queue?: GalerieItem[]) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  seekTo: (timeSec: number) => void;
  playNext: () => void;
  playPrevious: () => void;
  stopPlayback: () => void;
  clearPlaybackError: () => void;
  setQueue: (items: GalerieItem[]) => void;
  handleMediaCanPlay: (el: HTMLMediaElement) => void;
  handleMediaPlay: () => void;
  handleMediaPause: () => void;
  handleMediaLoadedMetadata: (el: HTMLMediaElement) => void;
  handleMediaTimeUpdate: (el: HTMLMediaElement) => void;
  handleMediaEnded: () => void;
  handleMediaError: () => Promise<void>;
}

const GlobalMediaContext = createContext<GlobalMediaContextValue | null>(null);

export const GlobalMediaProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { firebaseUser, offlineLibraryUid, platformConfig, recordFanInteraction } = useAuth();
  const effectiveUid = firebaseUser?.uid || offlineLibraryUid || null;

  const [activeItem, setActiveItem] = useState<GalerieItem | null>(null);
  const [activeTrackIndex, setActiveTrackIndex] = useState<number>(0);
  const [playbackUrl, setPlaybackUrl] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackError, setPlaybackError] = useState<string | null>(null);
  const [clipExpanded, setClipExpanded] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const queueRef = useRef<GalerieItem[]>([]);
  const activeItemRef = useRef<GalerieItem | null>(null);
  const activeTrackIdxRef = useRef<number>(0);
  const playbackUrlRef = useRef<string | null>(null);
  const shouldAutoPlayRef = useRef<boolean>(false);
  const offlineFallbackTriedRef = useRef<boolean>(false);
  const offlineRescueInFlightRef = useRef<boolean>(false);
  const pendingSeekTimeRef = useRef<number | null>(null);
  const lastTimeSecRef = useRef<number>(-1);
  const durationRef = useRef<number>(0);
  const revokeTimersRef = useRef<number[]>([]);
  const effectiveUidRef = useRef<string | null>(effectiveUid);

  useEffect(() => {
    activeItemRef.current = activeItem;
  }, [activeItem]);

  useEffect(() => {
    activeTrackIdxRef.current = activeTrackIndex;
  }, [activeTrackIndex]);

  useEffect(() => {
    playbackUrlRef.current = playbackUrl;
  }, [playbackUrl]);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  useEffect(() => {
    effectiveUidRef.current = effectiveUid;
  }, [effectiveUid]);

  // Safely revoke ONLY blob: URLs with a 5s delay so mobile audio/video hardware flushes cleanly with zero pop/crackle
  useEffect(() => {
    const currentUrl = playbackUrl;
    return () => {
      if (currentUrl && currentUrl.startsWith('blob:')) {
        const timerId = window.setTimeout(() => {
          try {
            URL.revokeObjectURL(currentUrl);
          } catch {
            // ignore
          }
          revokeTimersRef.current = revokeTimersRef.current.filter((id) => id !== timerId);
        }, 5000);
        revokeTimersRef.current.push(timerId);
      }
    };
  }, [playbackUrl]);

  useEffect(() => {
    return () => {
      revokeTimersRef.current.forEach((id) => window.clearTimeout(id));
      revokeTimersRef.current = [];
    };
  }, []);

  const getActiveMediaEl = useCallback((): HTMLMediaElement | null => {
    const item = activeItemRef.current;
    if (!item) return null;
    return item.workType === 'clip' ? videoRef.current : audioRef.current;
  }, []);

  // Seamless online HTTP -> local encrypted vault switch preserving exact playback timestamp
  const rescueToOfflineVault = useCallback(async (): Promise<boolean> => {
    const item = activeItemRef.current;
    const url = playbackUrlRef.current;
    const uid = effectiveUidRef.current;
    if (!item || !uid || !url || url.startsWith('blob:')) return false;
    if (offlineRescueInFlightRef.current || offlineFallbackTriedRef.current) return false;

    offlineRescueInFlightRef.current = true;
    offlineFallbackTriedRef.current = true;
    try {
      const el = getActiveMediaEl();
      const resumeAt = el && Number.isFinite(el.currentTime) && el.currentTime > 0 ? el.currentTime : 0;
      const wasPlaying = el ? !el.paused || shouldAutoPlayRef.current : true;
      const idx = activeTrackIdxRef.current;
      const trackNum = item.tracks?.[idx]?.trackNumber || idx + 1;

      const unlocked = await unlockOfflinePlaybackUrl({
        uid,
        workId: item.workId,
        drmToken: item.drmToken,
        trackNumber: trackNum,
      });
      if (!unlocked) return false;

      // Guard against the user switching tracks while decrypting
      if (activeItemRef.current?.id !== item.id || activeTrackIdxRef.current !== idx) {
        try {
          URL.revokeObjectURL(unlocked.objectUrl);
        } catch {
          // ignore
        }
        return false;
      }

      pendingSeekTimeRef.current = resumeAt > 0.25 ? resumeAt : null;
      shouldAutoPlayRef.current = wasPlaying;
      setPlaybackError(null);
      setPlaybackUrl(unlocked.objectUrl);
      return true;
    } catch {
      return false;
    } finally {
      offlineRescueInFlightRef.current = false;
    }
  }, [getActiveMediaEl]);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => {
      setIsOnline(false);
      // Proactively rescue any playing HTTP stream into the local encrypted vault before buffer starves
      const url = playbackUrlRef.current;
      if (activeItemRef.current && url && !url.startsWith('blob:')) {
        void rescueToOfflineVault();
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [rescueToOfflineVault]);

  const syncLockScreen = useCallback(
    (
      item: GalerieItem,
      trackIdx: number,
      playing: boolean,
      handlers: {
        onNext: () => void;
        onPrevious: () => void;
      }
    ) => {
      const trackObj = item.tracks && item.tracks[trackIdx];
      const trackCover = trackObj?.coverUrl || item.coverUrl || '';
      const trackTitle = trackObj ? `${trackObj.title} (${item.title})` : item.title;
      void updateLockScreenMediaSession({
        title: trackTitle,
        artist: item.artistName,
        album: `${platformConfig.appName || 'Pyramide'} · ${item.workType.toUpperCase()}`,
        trackCoverUrl: trackCover,
        appLogoUrl: platformConfig.logoUrl,
        isPlaying: playing,
        onPlay: () => {
          const el = getActiveMediaEl();
          el?.play().then(() => setIsPlaying(true)).catch(() => {});
        },
        onPause: () => {
          const el = getActiveMediaEl();
          el?.pause();
          setIsPlaying(false);
        },
        onNext: handlers.onNext,
        onPrevious: handlers.onPrevious,
        onSeekBackward: (offsetSec) => {
          const el = getActiveMediaEl();
          if (!el) return;
          el.currentTime = Math.max(0, el.currentTime - offsetSec);
        },
        onSeekForward: (offsetSec) => {
          const el = getActiveMediaEl();
          if (!el) return;
          const max = Number.isFinite(el.duration) ? el.duration : el.currentTime + offsetSec;
          el.currentTime = Math.min(max, el.currentTime + offsetSec);
        },
        onSeekTo: (timeSec) => {
          const el = getActiveMediaEl();
          if (!el) return;
          const max = Number.isFinite(el.duration) ? el.duration : timeSec;
          el.currentTime = Math.max(0, Math.min(max, timeSec));
        },
      });
    },
    [getActiveMediaEl, platformConfig.appName, platformConfig.logoUrl]
  );

  // Stop playback cleanly when user signs out (but keep playing offline cached tracks while disconnected)
  useEffect(() => {
    if (!effectiveUid && activeItemRef.current) {
      audioRef.current?.pause();
      videoRef.current?.pause();
      pendingSeekTimeRef.current = null;
      setActiveItem(null);
      setPlaybackUrl(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setPlaybackError(null);
      setClipExpanded(false);
      setLockScreenPlaybackState('none');
    }
  }, [effectiveUid]);

  // Keep lock-screen state accurate when returning from locked screen / background tab
  useEffect(() => {
    const onVisibility = () => {
      const el = getActiveMediaEl();
      if (!el) return;
      setLockScreenPlaybackState(el.paused ? 'paused' : 'playing');
      if (Number.isFinite(el.duration) && el.duration > 0) {
        updateLockScreenPositionState({
          duration: el.duration,
          position: el.currentTime,
          playbackRate: el.playbackRate || 1,
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [getActiveMediaEl]);

  const setQueue = useCallback((items: GalerieItem[]) => {
    queueRef.current = items;
  }, []);

  const playNextRef = useRef<() => void>(() => {});
  const playPreviousRef = useRef<() => void>(() => {});

  const playItem = useCallback(
    async (item: GalerieItem, trackIdx = 0, queue?: GalerieItem[]) => {
      if (!effectiveUid) return;
      if (queue && queue.length > 0) {
        queueRef.current = queue;
      }

      const currentItem = activeItemRef.current;
      const currentIdx = activeTrackIdxRef.current;
      const currentEl = getActiveMediaEl();

      // Toggle play/pause if clicking the currently loaded item & track
      if (currentItem?.id === item.id && currentIdx === trackIdx && currentEl && playbackUrlRef.current) {
        if (!currentEl.paused) {
          currentEl.pause();
          setIsPlaying(false);
          setLockScreenPlaybackState('paused');
        } else {
          try {
            await currentEl.play();
            setIsPlaying(true);
            setLockScreenPlaybackState('playing');
          } catch {
            // Browser autoplay restriction handled gracefully
          }
        }
        return;
      }

      // Pause whichever media element was previously active so audio and video never overlap
      if (item.workType === 'clip') {
        audioRef.current?.pause();
      } else {
        videoRef.current?.pause();
        setClipExpanded(false);
      }

      setPlaybackError(null);
      setIsBuffering(true);
      offlineFallbackTriedRef.current = false;
      offlineRescueInFlightRef.current = false;
      pendingSeekTimeRef.current = null;
      lastTimeSecRef.current = -1;

      const trackObj = item.tracks && item.tracks[trackIdx];
      const targetStreamUrl = (trackObj ? trackObj.audioUrl : item.mediaSourceUrl || '').trim();
      const targetTrackNumber = trackObj ? trackObj.trackNumber || trackIdx + 1 : 1;

      try {
        shouldAutoPlayRef.current = true;
        const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;

        // VAULT-FIRST (local-first): always decrypt & play from the local IndexedDB vault
        // whenever available — even while online — eliminating crackling, buffering and dropouts
        // when Wi-Fi or mobile data is turned off mid-song.
        let unlockedUrl: string | null = null;
        try {
          const unlocked = await unlockOfflinePlaybackUrl({
            uid: effectiveUid,
            workId: item.workId,
            drmToken: item.drmToken,
            trackNumber: targetTrackNumber,
          });
          if (unlocked) {
            unlockedUrl = unlocked.objectUrl;
          }
        } catch {
          unlockedUrl = null;
        }

        if (unlockedUrl) {
          offlineFallbackTriedRef.current = true;
          setActiveItem(item);
          setActiveTrackIndex(trackIdx);
          setPlaybackUrl(unlockedUrl);
          setCurrentTime(0);
          setDuration(0);
        } else if (onlineNow && targetStreamUrl) {
          setActiveItem(item);
          setActiveTrackIndex(trackIdx);
          setPlaybackUrl(targetStreamUrl);
          setCurrentTime(0);
          setDuration(0);
        } else {
          offlineFallbackTriedRef.current = true;
          shouldAutoPlayRef.current = false;
          setIsBuffering(false);
          setPlaybackError(
            onlineNow
              ? "Fichier média introuvable. Re-téléchargez ce titre depuis votre Galerie PY."
              : "Titre non téléchargé pour l'écoute hors ligne. Reconnectez-vous une fois pour le sécuriser dans votre Galerie PY."
          );
          return;
        }

        syncLockScreen(item, trackIdx, true, {
          onNext: () => playNextRef.current(),
          onPrevious: () => playPreviousRef.current(),
        });
        if (onlineNow && firebaseUser) {
          void recordFanInteraction(item.artistId, 'streamsCount');
        }
      } catch (err) {
        shouldAutoPlayRef.current = false;
        setIsBuffering(false);
        setPlaybackError(err instanceof Error ? err.message : 'Impossible de lire ce média.');
      }
    },
    [effectiveUid, firebaseUser, getActiveMediaEl, recordFanInteraction, syncLockScreen]
  );

  const playNext = useCallback(() => {
    const item = activeItemRef.current;
    if (!item) return;
    const idx = activeTrackIdxRef.current;
    if (item.tracks && idx + 1 < item.tracks.length) {
      void playItem(item, idx + 1);
      return;
    }
    const list = queueRef.current;
    if (list.length > 0) {
      const qIdx = list.findIndex((i) => i.id === item.id);
      const next = list[(qIdx + 1) % list.length];
      if (next && (next.id !== item.id || list.length > 1)) {
        void playItem(next, 0);
      }
    }
  }, [playItem]);

  const playPrevious = useCallback(() => {
    const item = activeItemRef.current;
    const el = getActiveMediaEl();
    if (!item) return;
    // If more than 3 seconds into a track, restart it cleanly
    if (el && el.currentTime > 3) {
      el.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const idx = activeTrackIdxRef.current;
    if (item.tracks && idx > 0) {
      void playItem(item, idx - 1);
      return;
    }
    const list = queueRef.current;
    if (list.length > 0) {
      const qIdx = list.findIndex((i) => i.id === item.id);
      const prevIdx = qIdx <= 0 ? list.length - 1 : qIdx - 1;
      const prev = list[prevIdx];
      if (prev) {
        const lastTrack = prev.tracks && prev.tracks.length > 0 ? prev.tracks.length - 1 : 0;
        void playItem(prev, lastTrack);
      }
    }
  }, [getActiveMediaEl, playItem]);

  useEffect(() => {
    playNextRef.current = playNext;
    playPreviousRef.current = playPrevious;
  }, [playNext, playPrevious]);

  const togglePlayPause = useCallback(async () => {
    const el = getActiveMediaEl();
    if (!el) return;
    if (!el.paused) {
      el.pause();
      setIsPlaying(false);
      setLockScreenPlaybackState('paused');
    } else {
      try {
        await el.play();
        setIsPlaying(true);
        setLockScreenPlaybackState('playing');
      } catch {
        // Ignore transient play rejections
      }
    }
  }, [getActiveMediaEl]);

  const seekTo = useCallback(
    (timeSec: number) => {
      const el = getActiveMediaEl();
      if (!el || !Number.isFinite(timeSec)) return;
      const max = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : timeSec;
      const clamped = Math.max(0, Math.min(max, timeSec));
      try {
        el.currentTime = clamped;
      } catch {
        // Ignore seek error before metadata
      }
      lastTimeSecRef.current = Math.floor(clamped);
      setCurrentTime(Math.floor(clamped));
      updateLockScreenPositionState({
        duration: max,
        position: clamped,
        playbackRate: el.playbackRate || 1,
      });
    },
    [getActiveMediaEl]
  );

  const stopPlayback = useCallback(() => {
    audioRef.current?.pause();
    videoRef.current?.pause();
    shouldAutoPlayRef.current = false;
    pendingSeekTimeRef.current = null;
    offlineFallbackTriedRef.current = false;
    offlineRescueInFlightRef.current = false;
    setActiveItem(null);
    setActiveTrackIndex(0);
    setPlaybackUrl(null);
    setIsPlaying(false);
    setIsBuffering(false);
    setCurrentTime(0);
    setDuration(0);
    setPlaybackError(null);
    setClipExpanded(false);
    setLockScreenPlaybackState('none');
  }, []);

  const clearPlaybackError = useCallback(() => setPlaybackError(null), []);

  const handleMediaCanPlay = useCallback((el: HTMLMediaElement) => {
    setIsBuffering(false);
    setPlaybackError(null);
    if (shouldAutoPlayRef.current) {
      shouldAutoPlayRef.current = false;
      el.play()
        .then(() => {
          setIsPlaying(true);
          setLockScreenPlaybackState('playing');
        })
        .catch(() => {
          setIsPlaying(false);
          setLockScreenPlaybackState('paused');
        });
    }
  }, []);

  const handleMediaPlay = useCallback(() => {
    setIsPlaying(true);
    setIsBuffering(false);
    setLockScreenPlaybackState('playing');
  }, []);

  const handleMediaPause = useCallback(() => {
    setIsPlaying(false);
    setLockScreenPlaybackState('paused');
  }, []);

  const handleMediaLoadedMetadata = useCallback((el: HTMLMediaElement) => {
    const dur = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : 0;
    setDuration(dur);

    // Restore exact playback position after an online HTTP -> local vault rescue swap
    const pendingSeek = pendingSeekTimeRef.current;
    if (pendingSeek !== null && pendingSeek > 0) {
      pendingSeekTimeRef.current = null;
      const clamped = dur > 0 ? Math.min(pendingSeek, Math.max(0, dur - 0.5)) : pendingSeek;
      try {
        el.currentTime = clamped;
        lastTimeSecRef.current = Math.floor(clamped);
        setCurrentTime(Math.floor(clamped));
      } catch {
        // Ignore transient seek errors
      }
    }

    if (dur > 0) {
      updateLockScreenPositionState({
        duration: dur,
        position: el.currentTime || 0,
        playbackRate: el.playbackRate || 1,
      });
    }
  }, []);

  const handleMediaTimeUpdate = useCallback((el: HTMLMediaElement) => {
    const whole = Math.floor(el.currentTime || 0);
    if (whole !== lastTimeSecRef.current) {
      lastTimeSecRef.current = whole;
      setCurrentTime(whole);
      if (durationRef.current > 0) {
        updateLockScreenPositionState({
          duration: durationRef.current,
          position: el.currentTime || 0,
          playbackRate: el.playbackRate || 1,
        });
      }
    }
  }, []);

  const handleMediaEnded = useCallback(() => {
    setIsPlaying(false);
    setLockScreenPlaybackState('paused');
    playNextRef.current();
  }, []);

  const handleMediaError = useCallback(async () => {
    const item = activeItemRef.current;
    const rescued = await rescueToOfflineVault();
    if (rescued) return;

    shouldAutoPlayRef.current = false;
    pendingSeekTimeRef.current = null;
    setIsBuffering(false);
    setIsPlaying(false);
    setLockScreenPlaybackState('paused');
    const onlineNow = typeof navigator === 'undefined' ? true : navigator.onLine;
    setPlaybackError(
      !onlineNow
        ? "Titre non disponible hors ligne. Reconnectez-vous une fois pour le sauvegarder dans votre Galerie PY."
        : item?.workType === 'clip'
        ? "Impossible de lire cette vidéo. Essayez de re-télécharger le titre ou vérifiez qu'il est toujours disponible."
        : "Impossible de lire cet audio. Essayez de re-télécharger le titre ou vérifiez qu'il est toujours disponible."
    );
  }, [rescueToOfflineVault]);

  const value = useMemo<GlobalMediaContextValue>(
    () => ({
      activeItem,
      activeTrackIndex,
      playbackUrl,
      isPlaying,
      isBuffering,
      currentTime,
      duration,
      playbackError,
      isOnline,
      clipExpanded,
      setClipExpanded,
      audioRef,
      videoRef,
      playItem,
      togglePlayPause,
      seekTo,
      playNext,
      playPrevious,
      stopPlayback,
      clearPlaybackError,
      setQueue,
      handleMediaCanPlay,
      handleMediaPlay,
      handleMediaPause,
      handleMediaLoadedMetadata,
      handleMediaTimeUpdate,
      handleMediaEnded,
      handleMediaError,
    }),
    [
      activeItem,
      activeTrackIndex,
      playbackUrl,
      isPlaying,
      isBuffering,
      currentTime,
      duration,
      playbackError,
      isOnline,
      clipExpanded,
      playItem,
      togglePlayPause,
      seekTo,
      playNext,
      playPrevious,
      stopPlayback,
      clearPlaybackError,
      setQueue,
      handleMediaCanPlay,
      handleMediaPlay,
      handleMediaPause,
      handleMediaLoadedMetadata,
      handleMediaTimeUpdate,
      handleMediaEnded,
      handleMediaError,
    ]
  );

  const isAudioActive = Boolean(activeItem && activeItem.workType !== 'clip' && playbackUrl);
  const isLocalBlob = Boolean(playbackUrl && playbackUrl.startsWith('blob:'));

  return (
    <GlobalMediaContext.Provider value={value}>
      {children}
      {/* Persistent root <audio> element: never unmounts when switching tabs or locking phone */}
      {isAudioActive && playbackUrl && activeItem && (
        <audio
          key={`${activeItem.id}-${activeTrackIndex}-${isLocalBlob ? 'off' : 'on'}`}
          ref={audioRef}
          src={playbackUrl}
          preload="auto"
          playsInline
          onWaiting={() => {
            if (!isLocalBlob) {
              setIsBuffering(true);
            }
          }}
          onStalled={() => {
            if (!isLocalBlob && typeof navigator !== 'undefined' && !navigator.onLine) {
              void rescueToOfflineVault();
            }
          }}
          onCanPlay={(e) => handleMediaCanPlay(e.currentTarget)}
          onPlay={handleMediaPlay}
          onPause={handleMediaPause}
          onLoadedMetadata={(e) => handleMediaLoadedMetadata(e.currentTarget)}
          onTimeUpdate={(e) => handleMediaTimeUpdate(e.currentTarget)}
          onEnded={handleMediaEnded}
          onError={() => {
            void handleMediaError();
          }}
          className="hidden"
          aria-hidden="true"
        />
      )}
    </GlobalMediaContext.Provider>
  );
};

export function useGlobalMedia(): GlobalMediaContextValue {
  const ctx = useContext(GlobalMediaContext);
  if (!ctx) {
    throw new Error('useGlobalMedia must be used inside GlobalMediaProvider');
  }
  return ctx;
}
