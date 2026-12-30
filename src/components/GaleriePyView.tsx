import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Archive,
  ArchiveRestore,
  BadgeCheck,
  DownloadCloud,
  Film,
  Heart,
  ListMusic,
  Loader2,
  Lock,
  Maximize2,
  Mic2,
  Music,
  Pause,
  Play,
  Share2,
  ShieldAlert,
  SkipBack,
  SkipForward,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { db, formatShortDate, handleFirestoreError, OperationType } from '../lib/firebase';
import { PyramideLogo } from './PyramideLogo';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatPlaybackTime, useGlobalMedia } from '../context/GlobalMediaContext';
import { useAudioAds } from '../context/AudioAdContext';
import {
  isWorkSealedOffline,
  listSealedWorkIds,
  purgeWorkOffline,
  sealWorkOffline,
  toFastPreviewUrl,
} from '../lib/drmVault';
import {
  readOfflineGalerieCatalogues,
  saveOfflineGalerieCatalogues,
} from '../lib/offlineCache';
import { formatDrmWatermarkTag } from '../lib/cyberShield';
import {
  LOCK_SCREEN_HEADER_TEXT,
  LOCK_SCREEN_MARQUEE_TEXT,
  updateLockScreenMediaSession,
} from '../lib/mediaSessionLockScreen';
import { DiscCertificationShowcase } from './DiscCertificationShowcase';
import {
  formatBytes,
  formatZoneAmount,
  getPageDesignTheme,
} from '../shared/pyramideLogic';
import type { ArtistPage, GalerieItem, MusicalWork } from '../types/pyramide';

interface GaleriePyViewProps {
  onOpenAuth: () => void;
  onNavigateBoutique: () => void;
}

export const GaleriePyView: React.FC<GaleriePyViewProps> = ({
  onOpenAuth,
  onNavigateBoutique,
}) => {
  const {
    firebaseUser,
    offlineLibraryUid,
    userProfile,
    platformConfig,
    follows,
    galerieItems,
    myArtistPages,
    isSuperAdmin,
    refreshUserData,
    recordFanInteraction,
    displayCurrency,
  } = useAuth();
  const effectiveUid = firebaseUser?.uid || offlineLibraryUid || null;
  const { showToast } = useToast();
  const { interceptPlay } = useAudioAds();
  const {
    activeItem,
    activeTrackIndex,
    playbackUrl,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    playbackError,
    isOnline,
    setClipExpanded,
    playItem: playGlobalItem,
    togglePlayPause,
    seekTo,
    playNext,
    playPrevious,
    stopPlayback,
    clearPlaybackError,
    setQueue,
  } = useGlobalMedia();

  const [tab, setTab] = useState<'catalogues' | 'favoris' | 'all' | 'archived'>(() =>
    typeof navigator !== 'undefined' && !navigator.onLine ? 'all' : 'catalogues'
  );
  const [followedArtists, setFollowedArtists] = useState<ArtistPage[]>([]);
  const [catalogueWorksByArtist, setCatalogueWorksByArtist] = useState<Record<string, MusicalWork[]>>({});
  const [sealedMap, setSealedMap] = useState<Record<string, boolean>>({});
  const [showLyrics, setShowLyrics] = useState(true);

  // 10s free trailer on unpurchased works
  const [trailerWork, setTrailerWork] = useState<MusicalWork | null>(null);
  const [trailerSrc, setTrailerSrc] = useState<string>('');
  const [trailerSec, setTrailerSec] = useState(0);
  const [trailerError, setTrailerError] = useState<string | null>(null);
  const trailerMediaRef = useRef<HTMLAudioElement | HTMLVideoElement | null>(null);
  const trailerFallbackUsedRef = useRef(false);
  const lastTrailerSecRef = useRef(-1);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [sealProgress, setSealProgress] = useState<{ workId: string; percent: number; label: string } | null>(null);
  const [expandedProjectIds, setExpandedProjectIds] = useState<Record<string, boolean>>({});
  const toggleProjectExpanded = (id: string) =>
    setExpandedProjectIds((prev) => ({ ...prev, [id]: !prev[id] }));

  const followedArtistIds = useMemo(
    () => follows.filter((f) => f.pageType === 'artist').map((f) => f.pageId),
    [follows]
  );

  // Load followed artist profiles + own test artist pages + their works (online only)
  const loadArtistCatalogues = useCallback(async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return;
    }
    try {
      const [artistsSnap, worksSnap] = await Promise.all([
        getDocs(
          isSuperAdmin
            ? query(collection(db, 'artistPages'), limit(100))
            : query(collection(db, 'artistPages'), where('eligibilityStatus', '==', 'approved'), limit(100))
        ),
        getDocs(query(collection(db, 'works'), limit(100))),
      ]);

      const purchasedArtistIds = new Set(galerieItems.map((g) => g.artistId));
      const myArtistIds = new Set(myArtistPages.map((a) => a.id));
      const relevantIds = new Set([...followedArtistIds, ...purchasedArtistIds, ...myArtistIds]);

      const artistMap = new Map<string, ArtistPage>();
      artistsSnap.docs.forEach((d) => {
        if (relevantIds.has(d.id)) {
          artistMap.set(d.id, { ...(d.data() as ArtistPage), id: d.id });
        }
      });
      myArtistPages.forEach((a) => artistMap.set(a.id, a));

      const nextArtists = Array.from(artistMap.values());
      setFollowedArtists(nextArtists);

      const grouped: Record<string, MusicalWork[]> = {};
      worksSnap.docs.forEach((d) => {
        const w = { ...(d.data() as MusicalWork), id: d.id };
        if (relevantIds.has(w.artistId)) {
          if (!grouped[w.artistId]) grouped[w.artistId] = [];
          grouped[w.artistId].push(w);
        }
      });
      setCatalogueWorksByArtist(grouped);
      if (effectiveUid) {
        void saveOfflineGalerieCatalogues({
          uid: effectiveUid,
          followedArtists: nextArtists,
          catalogueWorksByArtist: grouped,
        });
      }
    } catch (err) {
      if (typeof navigator === 'undefined' || navigator.onLine) {
        handleFirestoreError(err, OperationType.LIST, 'galerieCatalogues');
      }
    }
  }, [followedArtistIds, galerieItems, myArtistPages, isSuperAdmin, effectiveUid]);

  // Restore cached artist pages & photos offline so profile and page photos remain visible
  useEffect(() => {
    if (!effectiveUid) return;
    if (!isOnline) {
      void readOfflineGalerieCatalogues().then((snap) => {
        if (snap && snap.uid === effectiveUid) {
          setFollowedArtists((prev) => (prev.length > 0 ? prev : snap.followedArtists));
          setCatalogueWorksByArtist((prev) =>
            Object.keys(prev).length > 0 ? prev : snap.catalogueWorksByArtist
          );
        }
      });
    }
  }, [effectiveUid, isOnline]);

  useEffect(() => {
    if (!isOnline && tab === 'catalogues' && followedArtists.length === 0) {
      setTab('all');
    }
  }, [isOnline, tab, followedArtists.length]);

  useEffect(() => {
    if (firebaseUser && isOnline) loadArtistCatalogues();
  }, [firebaseUser, isOnline, loadArtistCatalogues]);

  const refreshSealedStatuses = useCallback(async () => {
    if (!effectiveUid) return;
    const [sealedIds, perItem] = await Promise.all([
      listSealedWorkIds(effectiveUid),
      Promise.all(
        galerieItems.map(async (item) => [
          item.workId,
          await isWorkSealedOffline(effectiveUid, item.workId),
        ])
      ),
    ]);
    const nextMap: Record<string, boolean> = Object.fromEntries(perItem);
    sealedIds.forEach((wid) => {
      nextMap[wid] = true;
    });
    setSealedMap(nextMap);
  }, [effectiveUid, galerieItems]);

  useEffect(() => {
    refreshSealedStatuses();
  }, [refreshSealedStatuses]);

  const purchasedByWorkId = useMemo(() => {
    const map: Record<string, GalerieItem> = {};
    galerieItems.forEach((g) => {
      map[g.workId] = g;
    });
    return map;
  }, [galerieItems]);

  const favoriteItems = useMemo(
    () => galerieItems.filter((g) => g.isFavorite && !g.archived && sealedMap[g.workId]),
    [galerieItems, sealedMap]
  );

  const visibleItems = useMemo(() => {
    if (tab === 'archived') return galerieItems.filter((i) => i.archived);
    if (tab === 'favoris') return favoriteItems;
    return galerieItems.filter((i) => !i.archived);
  }, [galerieItems, tab, favoriteItems]);

  const activeTrack = activeItem?.tracks?.[activeTrackIndex] ?? null;
  const activeTrackCover = activeTrack?.coverUrl || activeItem?.coverUrl || '';

  const lyricsLines = useMemo(() => {
    const rawLyrics = (activeTrack?.lyrics || activeItem?.lyrics || '').trim();
    if (!rawLyrics) return [];
    return rawLyrics.split('\n').map((l) => l.trim()).filter(Boolean);
  }, [activeTrack?.lyrics, activeItem?.lyrics]);

  const activeLyricIndex = useMemo(() => {
    if (lyricsLines.length === 0 || duration <= 0) return -1;
    const ratio = Math.min(0.999, Math.max(0, currentTime / duration));
    return Math.floor(ratio * lyricsLines.length);
  }, [lyricsLines, currentTime, duration]);

  const handleSealOffline = async (item: GalerieItem): Promise<boolean> => {
    if (!isOnline) {
      setStatusMessage("Connexion Internet requise pour télécharger cette œuvre.");
      return false;
    }
    if (!firebaseUser || !userProfile) return false;
    const alreadySealed = Boolean(sealedMap[item.workId]);
    if (!alreadySealed && userProfile.storageUsedBytes + item.sizeBytes > userProfile.storageLimitBytes) {
      const quotaMsg =
        "Espace de stockage Pyramide insuffisant. Étendez votre quota dans l'onglet Compte.";
      setStatusMessage(quotaMsg);
      showToast({
        variant: 'error',
        title: 'Stockage hors-ligne insuffisant',
        description: quotaMsg,
      });
      return false;
    }
    setBusyId(item.id);
    setStatusMessage(null);
    setSealProgress({ workId: item.workId, percent: 1, label: item.title });
    try {
      const tracksToSeal =
        item.tracks && item.tracks.length > 0
          ? item.tracks.map((t, idx) => ({
              trackNumber: t.trackNumber || idx + 1,
              audioUrl: t.audioUrl,
              fallbackAudioUrl: t.backupAudioUrl,
              title: t.title,
            }))
          : undefined;
      await sealWorkOffline({
        uid: firebaseUser.uid,
        workId: item.workId,
        drmToken: item.drmToken,
        title: item.title,
        mediaSourceUrl: item.mediaSourceUrl,
        fallbackMediaSourceUrl: item.backupMediaSourceUrl,
        tracks: tracksToSeal,
        onProgress: (percent, label) => {
          setSealProgress({ workId: item.workId, percent, label: label || item.title });
        },
      });
      if (!alreadySealed) {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          storageUsedBytes: userProfile.storageUsedBytes + item.sizeBytes,
          updatedAt: serverTimestamp(),
        });
        await refreshUserData();
      }
      await refreshSealedStatuses();
      setStatusMessage(`"${item.title}" téléchargé pour l’écoute hors-ligne.`);
      showToast({
        variant: 'offline_download',
        title: `"${item.title}" prêt hors-ligne`,
        description: `${item.artistName} · Disponible dans votre Galerie PY sans connexion.`,
        meta: `${formatBytes(item.sizeBytes)} · ${item.workType.toUpperCase()}`,
      });
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur de téléchargement hors-ligne.';
      setStatusMessage(msg);
      showToast({
        variant: 'error',
        title: 'Erreur de téléchargement',
        description: msg,
      });
      return false;
    } finally {
      setBusyId(null);
      setSealProgress(null);
    }
  };

  const handlePlayItem = async (item: GalerieItem, trackIdx = 0) => {
    if (!effectiveUid) return;
    if (!sealedMap[item.workId]) {
      setStatusMessage("Veuillez d'abord télécharger cette œuvre hors-ligne avant de la lire.");
      return;
    }

    setStatusMessage(null);
    // Avoid overlapping audio between the 10s trailer player and the persistent player
    if (trailerMediaRef.current && !trailerMediaRef.current.paused) {
      trailerMediaRef.current.pause();
    }
    setTrailerWork(null);
    setTrailerSrc('');
    setTrailerError(null);

    const startTrack = () => {
      const queue = tab === 'favoris' ? favoriteItems : visibleItems.filter((i) => sealedMap[i.workId]);
      setQueue(queue);
      void playGlobalItem(item, trackIdx, queue);
    };

    const partnerArtist = followedArtists.find((a) => a.id === item.artistId);
    const skipForPartnerSubscriber = Boolean(
      partnerArtist?.pyramidePartnerActive && partnerArtist?.pyramideSubscribersAdFree !== false
    );
    const intercepted = interceptPlay(
      startTrack,
      () => {
        if (trailerMediaRef.current && !trailerMediaRef.current.paused) {
          trailerMediaRef.current.pause();
        }
        if (isPlaying) void togglePlayPause();
      },
      skipForPartnerSubscriber
    );
    if (intercepted) {
      return;
    }

    startTrack();
  };

  const handleShareItem = async (item: GalerieItem) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(`${item.title} — ${item.artistName} sur Pyramide`);
      }
    } catch {
      // ignore clipboard errors
    }
    setStatusMessage(`Lien de partage pour "${item.title}" copié.`);
    if (isOnline && firebaseUser) {
      await recordFanInteraction(item.artistId, 'sharesCount');
    }
  };

  const handleNextFavorite = () => {
    if (!activeItem || favoriteItems.length === 0) return;
    const idx = favoriteItems.findIndex((f) => f.id === activeItem.id);
    const nextItem = favoriteItems[(idx + 1) % favoriteItems.length];
    if (nextItem) handlePlayItem(nextItem, 0);
  };

  const handleToggleFavorite = async (item: GalerieItem) => {
    if (!isOnline) {
      setStatusMessage("Connexion Internet requise pour synchroniser vos Favoris.");
      return;
    }
    if (!firebaseUser) return;
    if (!sealedMap[item.workId]) {
      setStatusMessage("Téléchargez l'œuvre hors-ligne avant de l'ajouter aux Favoris.");
      return;
    }
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid, 'library', item.id), {
        isFavorite: !item.isFavorite,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/library/${item.id}`);
    }
  };

  const handleToggleArchive = async (item: GalerieItem) => {
    if (!isOnline) {
      setStatusMessage("Connexion Internet requise pour archiver ou restaurer une œuvre.");
      return;
    }
    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid, 'library', item.id), {
        archived: !item.archived,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/library/${item.id}`);
    }
  };

  const handleDeleteFromGalerie = async (item: GalerieItem) => {
    if (!isOnline) {
      setStatusMessage("Connexion Internet requise pour supprimer une œuvre de votre compte.");
      return;
    }
    if (!firebaseUser) return;
    try {
      const wasSealed = sealedMap[item.workId];
      await purgeWorkOffline(firebaseUser.uid, item.workId);
      await deleteDoc(doc(db, 'users', firebaseUser.uid, 'library', item.id));
      if (wasSealed && userProfile) {
        const nextUsed = Math.max(0, userProfile.storageUsedBytes - item.sizeBytes);
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          storageUsedBytes: nextUsed,
          updatedAt: serverTimestamp(),
        });
        await refreshUserData();
      }
      if (activeItem?.id === item.id) {
        stopPlayback();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `users/${firebaseUser.uid}/library/${item.id}`);
    }
  };

  if (!effectiveUid) {
    return (
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-10 text-center space-y-4">
        <Lock className="w-10 h-10 text-[#FF6600] mx-auto" />
        <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
          Galerie PY
        </h2>
        <p className="text-sm text-stone-500 max-w-md mx-auto">
          {isOnline
            ? 'Connectez-vous pour retrouver les catalogues des artistes suivis, vos œuvres achetées hors-ligne et vos favoris.'
            : 'Aucune œuvre téléchargée hors-ligne n’a été détectée sur cet appareil. Connectez-vous à Internet pour accéder à votre compte et télécharger vos titres.'}
        </p>
        {isOnline && (
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-5 py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00]"
          >
            Se connecter
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8 select-none" onContextMenu={(e) => e.preventDefault()}>
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FF6600] mb-1">
            <Lock className="w-3.5 h-3.5" />
            <span>Écoute hors-ligne · Achat et téléchargement requis avant lecture complète · Extraits 10s gratuits</span>
          </div>
          <h2 className="inline-flex items-center gap-2.5 text-2xl font-bold text-stone-900 dark:text-stone-100">
            <PyramideLogo size={30} />
            <span>Galerie PY</span>
          </h2>
        </div>

        <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800 self-start">
          {[
            { id: 'catalogues', label: 'Catalogues Artistes' },
            { id: 'favoris', label: `Favoris (${favoriteItems.length})` },
            { id: 'all', label: 'Tous mes achats' },
            { id: 'archived', label: 'Archivés' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {!isOnline && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/35 px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm font-medium text-emerald-900 dark:text-emerald-200">
          <WifiOff className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>
            Mode hors-connexion actif : vos œuvres déjà achetées et téléchargées dans Galerie PY restent lisibles sans Internet. Connectez-vous pour accéder aux stories, au fil d’actualité, à la Boutique, aux Pages et à votre Compte.
          </span>
        </div>
      )}

      {statusMessage && (
        <div className="rounded-xl border border-[#A67B5B]/40 bg-[#C19A6B]/10 px-4 py-3 text-sm text-stone-800 dark:text-stone-200">
          {statusMessage}
        </div>
      )}

      {sealProgress && (
        <div className="rounded-xl border border-[#A67B5B]/40 bg-[#C19A6B]/10 px-4 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-stone-800 dark:text-stone-200">
            <span className="truncate">Téléchargement hors-ligne : {sealProgress.label}</span>
            <span className="font-mono tabular-nums">{sealProgress.percent}%</span>
          </div>
          <div className="h-2 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-[#FF6600] transition-all duration-200"
              style={{ width: `${sealProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* 10s Free Trailer Banner for Non-Purchased Works */}
      {trailerWork && (
        <div className="rounded-2xl border border-[#FF6600] bg-white dark:bg-stone-900 p-4 space-y-2.5">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#FF6600]">
                Bande d’annonce gratuite (10s) · {Math.min(10, Math.floor(trailerSec))}s / 10s
              </p>
              <p className="text-sm font-bold truncate">
                {trailerWork.title} — {trailerWork.artistName}
              </p>
            </div>
            <div className="flex items-center gap-3 w-full sm:w-auto">
              {trailerSrc && (
                trailerWork.workType === 'clip' ? (
                  <video
                    key={`${trailerWork.id}:${trailerSrc}`}
                    ref={(el) => { trailerMediaRef.current = el; }}
                    src={trailerSrc}
                    preload="auto"
                    playsInline
                    autoPlay
                    controls
                    controlsList="nodownload noplaybackrate"
                    disablePictureInPicture
                    onContextMenu={(e) => e.preventDefault()}
                    onCanPlay={() => setTrailerError(null)}
                    onError={() => {
                      if (
                        !trailerFallbackUsedRef.current &&
                        trailerWork.mediaSourceUrl &&
                        trailerSrc !== trailerWork.mediaSourceUrl
                      ) {
                        trailerFallbackUsedRef.current = true;
                        setTrailerSrc(trailerWork.mediaSourceUrl);
                        return;
                      }
                      setTrailerError("Impossible de lire cet extrait. Le fichier est introuvable ou corrompu.");
                    }}
                    onPlay={(e) => {
                      if (e.currentTarget.currentTime >= 9.95) {
                        try { e.currentTarget.currentTime = 0; } catch { /* ignore */ }
                        lastTrailerSecRef.current = 0;
                        setTrailerSec(0);
                      }
                    }}
                    onTimeUpdate={(e) => {
                      const el = e.currentTarget;
                      const t = el.currentTime;
                      if (t >= 10) {
                        if (lastTrailerSecRef.current !== 10) {
                          lastTrailerSecRef.current = 10;
                          setTrailerSec(10);
                        }
                        if (!el.paused) el.pause();
                        return;
                      }
                      const whole = Math.floor(t);
                      if (whole !== lastTrailerSecRef.current) {
                        lastTrailerSecRef.current = whole;
                        setTrailerSec(whole);
                      }
                    }}
                    className="w-48 h-20 rounded-xl bg-black"
                  />
                ) : (
                  <audio
                    key={`${trailerWork.id}:${trailerSrc}`}
                    ref={(el) => { trailerMediaRef.current = el; }}
                    src={trailerSrc}
                    preload="auto"
                    playsInline
                    autoPlay
                    controls
                    controlsList="nodownload noplaybackrate"
                    onContextMenu={(e) => e.preventDefault()}
                    onCanPlay={() => setTrailerError(null)}
                    onError={() => {
                      if (
                        !trailerFallbackUsedRef.current &&
                        trailerWork.mediaSourceUrl &&
                        trailerSrc !== trailerWork.mediaSourceUrl
                      ) {
                        trailerFallbackUsedRef.current = true;
                        setTrailerSrc(trailerWork.mediaSourceUrl);
                        return;
                      }
                      setTrailerError("Impossible de lire cet extrait. Le fichier audio est introuvable ou corrompu.");
                    }}
                    onPlay={(e) => {
                      if (e.currentTarget.currentTime >= 9.95) {
                        try { e.currentTarget.currentTime = 0; } catch { /* ignore */ }
                        lastTrailerSecRef.current = 0;
                        setTrailerSec(0);
                      }
                    }}
                    onTimeUpdate={(e) => {
                      const el = e.currentTarget;
                      const t = el.currentTime;
                      if (t >= 10) {
                        if (lastTrailerSecRef.current !== 10) {
                          lastTrailerSecRef.current = 10;
                          setTrailerSec(10);
                        }
                        if (!el.paused) el.pause();
                        return;
                      }
                      const whole = Math.floor(t);
                      if (whole !== lastTrailerSecRef.current) {
                        lastTrailerSecRef.current = whole;
                        setTrailerSec(whole);
                      }
                    }}
                    className="flex-1 sm:w-64"
                  />
                )
              )}
              <button
                type="button"
                onClick={onNavigateBoutique}
                className="px-3 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold shrink-0"
              >
                Acheter
              </button>
            </div>
          </div>
          {trailerError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">
              {trailerError}
            </p>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-7 space-y-6">
          {tab === 'catalogues' ? (
            followedArtists.length === 0 ? (
              <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-10 text-center space-y-3">
                <ShieldAlert className="w-9 h-9 text-[#A67B5B] mx-auto" />
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  Aucun catalogue d’artiste suivi
                </h3>
                <p className="text-sm text-stone-500 max-w-md mx-auto">
                  Suivez un artiste depuis l’Accueil ou achetez une œuvre dans la Boutique pour voir apparaître son bloc complet (Informations, Singles + Clips, Mix Projet, Albums).
                </p>
              </div>
            ) : (
              followedArtists.map((artist) => {
                const works = catalogueWorksByArtist[artist.id] || [];
                const byTitle = (a: MusicalWork, b: MusicalWork) =>
                  (a.title || '').localeCompare(b.title || '', 'fr', { sensitivity: 'base' });
                const singles = works.filter((w) => w.workType === 'single').sort(byTitle);
                const clips = works.filter((w) => w.workType === 'clip').sort(byTitle);
                const mixtapes = works.filter((w) => w.workType === 'mixtape').sort(byTitle);
                const albums = works.filter((w) => w.workType === 'album').sort(byTitle);

                const renderWorkRow = (w: MusicalWork, indent = false) => {
                  const owned = purchasedByWorkId[w.id];
                  const isSealed = owned ? Boolean(sealedMap[w.id]) : false;
                  const isProject =
                    (w.workType === 'mixtape' || w.workType === 'album') &&
                    Boolean(w.tracks && w.tracks.length > 0);
                  const isExpanded = Boolean(expandedProjectIds[w.id]);

                  return (
                    <div
                      key={w.id}
                      className={`rounded-xl border border-stone-200 dark:border-stone-800 p-3.5 space-y-2.5 ${
                        indent ? 'ml-5 bg-stone-50 dark:bg-stone-950' : 'bg-white dark:bg-stone-900'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {w.coverUrl ? (
                          <img
                            src={w.coverUrl}
                            alt={w.title}
                            referrerPolicy="no-referrer"
                            className="w-11 h-11 rounded-lg object-cover shrink-0"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-lg bg-stone-200 dark:bg-stone-800 flex items-center justify-center shrink-0">
                            {w.workType === 'clip' ? <Film className="w-4 h-4" /> : <Music className="w-4 h-4" />}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                            {indent ? `Clip lié : ${w.title}` : w.title}
                          </p>
                          <p className="text-[11px] text-stone-500 truncate">
                            {w.workType.toUpperCase()}
                            {w.projectGenre ? ` · ${w.projectGenre}` : ''}
                            {w.tracks && w.tracks.length > 0 ? ` · ${w.tracks.length} piste(s)` : ''} ·{' '}
                            {formatZoneAmount(w.priceFcfa, displayCurrency)} · {owned ? (isSealed ? 'Téléchargé hors-ligne' : 'Acheté (à télécharger)') : 'Non acheté'}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {isProject && (
                          <button
                            type="button"
                            onClick={() => toggleProjectExpanded(w.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-orange-500/40 bg-orange-500/10 text-[#FF6600] text-xs font-semibold"
                          >
                            <ListMusic className="w-3.5 h-3.5" />
                            <span>{isExpanded ? 'Fermer' : 'Ouvrir'}</span>
                          </button>
                        )}
                        {owned ? (
                          isSealed ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handlePlayItem(owned, 0)}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FF6600] text-white text-xs font-semibold"
                              >
                                <Play className="w-3.5 h-3.5" />
                                <span>Lire</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleFavorite(owned)}
                                title="Favori"
                                className={`p-1.5 rounded-lg border ${
                                  owned.isFavorite
                                    ? 'border-[#FF6600] text-[#FF6600] bg-[#FF6600]/10'
                                    : 'border-stone-300 dark:border-stone-700 text-stone-500'
                                }`}
                              >
                                <Heart className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={busyId === owned.id}
                              onClick={() => handleSealOffline(owned)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#A67B5B] text-white text-xs font-semibold"
                            >
                              <DownloadCloud className="w-3.5 h-3.5" />
                              <span>Télécharger avant lecture</span>
                            </button>
                          )
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                const launchTrailer = () => {
                                  if (isPlaying) {
                                    void togglePlayPause();
                                  }
                                  setTrailerError(
                                    w.mediaSourceUrl
                                      ? null
                                      : "Aucun fichier audio ou vidéo n'est disponible pour cet extrait."
                                  );
                                  trailerFallbackUsedRef.current = false;
                                  lastTrailerSecRef.current = -1;
                                  setTrailerWork(w);
                                  setTrailerSrc(toFastPreviewUrl(w.mediaSourceUrl));
                                  setTrailerSec(0);
                                  void updateLockScreenMediaSession({
                                    title: `${w.title} (Extrait 10s)`,
                                    artist: w.artistName,
                                    album: `${platformConfig.appName || 'Pyramide'} · Extrait`,
                                    trackCoverUrl: w.coverUrl,
                                    appLogoUrl: platformConfig.logoUrl,
                                    isPlaying: true,
                                    onPlay: () => trailerMediaRef.current?.play().catch(() => {}),
                                    onPause: () => trailerMediaRef.current?.pause(),
                                  });
                                };

                                const partnerArtist = followedArtists.find((a) => a.id === w.artistId);
                                const skipForPartnerSubscriber = Boolean(
                                  partnerArtist?.pyramidePartnerActive &&
                                    partnerArtist?.pyramideSubscribersAdFree !== false
                                );
                                const intercepted = interceptPlay(
                                  launchTrailer,
                                  () => {
                                    trailerMediaRef.current?.pause();
                                    if (isPlaying) void togglePlayPause();
                                  },
                                  skipForPartnerSubscriber
                                );
                                if (!intercepted) {
                                  launchTrailer();
                                }
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold"
                            >
                              <Play className="w-3.5 h-3.5 text-[#FF6600]" />
                              <span>Extrait 10s gratuit</span>
                            </button>
                            <button
                              type="button"
                              onClick={onNavigateBoutique}
                              className="px-3 py-1.5 rounded-lg bg-[#FF6600] text-white text-xs font-semibold"
                            >
                              Acheter
                            </button>
                          </>
                        )}
                      </div>
                      </div>
                      {isProject && isExpanded && w.tracks && (
                        <div className="border-t border-stone-100 dark:border-stone-800 pt-2 space-y-1.5">
                          <p className="text-[10px] font-semibold text-stone-500">
                            Sélectionnez un titre pour lancer la lecture (aucune lecture automatique à l’ouverture).
                          </p>
                          {w.tracks.map((trk, tIdx) => (
                            <div
                              key={`${w.id}_t_${trk.trackNumber}`}
                              className="flex items-center justify-between gap-2 rounded-lg bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs"
                            >
                              <span className="truncate font-medium text-stone-700 dark:text-stone-200">
                                {String(trk.trackNumber).padStart(2, '0')} · {trk.title}
                              </span>
                              {owned && isSealed ? (
                                <button
                                  type="button"
                                  onClick={() => handlePlayItem(owned, tIdx)}
                                  className="inline-flex items-center gap-1 rounded bg-[#FF6600] px-2 py-1 text-[10px] font-bold text-white shrink-0"
                                >
                                  <Play className="w-3 h-3" />
                                  Lire
                                </button>
                              ) : (
                                <span className="text-[10px] font-mono text-stone-400 shrink-0">
                                  {owned ? 'À télécharger' : 'Acheter'}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                };

                const artistTheme = getPageDesignTheme(artist.designThemeId);
                const artistAccent = /^#[0-9A-Fa-f]{6}$/.test(artist.accentColor || '')
                  ? (artist.accentColor as string)
                  : artistTheme?.accentColor || '#FF6600';
                const artistSecondary = /^#[0-9A-Fa-f]{6}$/.test(artist.secondaryColor || '')
                  ? (artist.secondaryColor as string)
                  : artistTheme?.secondaryColor || '#A67B5B';
                const isFollowed = followedArtistIds.includes(artist.id);
                const standaloneClips = clips.filter((c) => !c.linkedSingleId);

                const coverImage = artist.bannerUrl || artistTheme?.coverImageUrl;

                return (
                  <section
                    key={artist.id}
                    className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 overflow-hidden"
                    style={{ borderColor: artistTheme ? `${artistAccent}66` : undefined }}
                  >
                    {/* Bannière & Couverture Profil Artiste */}
                    <div
                      className="relative h-36 sm:h-40 w-full overflow-hidden bg-stone-950"
                      style={{
                        background: `linear-gradient(135deg, ${artistAccent} 0%, ${artistSecondary} 100%)`,
                      }}
                    >
                      {coverImage && (
                        <img
                          src={coverImage}
                          alt={`Couverture profil de ${artist.stageName}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15" />
                      <div className="absolute top-2.5 right-4 flex items-center gap-1.5">
                        {isFollowed && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-600/90 text-[10px] font-bold text-white">
                            Abonné
                          </span>
                        )}
                      </div>
                      <div className="absolute bottom-3 left-5 right-5 flex items-end gap-3 text-white">
                        <div
                          className="w-11 h-11 rounded-xl overflow-hidden shrink-0 flex items-center justify-center font-bold text-base ring-2 ring-white/80"
                          style={{
                            background: `linear-gradient(135deg, ${artistAccent}, ${artistSecondary})`,
                          }}
                        >
                          {artist.photoUrl ? (
                            <img
                              src={artist.photoUrl}
                              alt={artist.stageName}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            artist.stageName.charAt(0).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-lg font-extrabold tracking-tight truncate">
                              {artist.stageName}
                            </h3>
                            {artist.isCertified && (
                              <BadgeCheck className="w-4 h-4 shrink-0" style={{ color: artistAccent }} />
                            )}
                          </div>
                          <p className="text-xs text-white/85 truncate">
                            {artist.genre} · {artist.country} ·{' '}
                            <span className="tabular-nums">{(artist.followersCount || 0).toLocaleString('fr-FR')}</span> abonnés ·{' '}
                            <span className="tabular-nums">{(artist.streamsCount || 0).toLocaleString('fr-FR')}</span> streams
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="p-6 space-y-5">
                      <DiscCertificationShowcase artistId={artist.id} compact />
                      {artist.bio && (
                        <p className="text-xs text-stone-600 dark:text-stone-300 border-b border-stone-100 dark:border-stone-800 pb-3">
                          {artist.bio}
                        </p>
                      )}

                      <div className="space-y-4">
                        {/* Single (tous les singles rangés ensemble par titre) */}
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-extrabold uppercase tracking-wide" style={{ color: artistAccent }}>
                              Single
                            </h4>
                            <span className="text-[11px] font-mono text-stone-400">
                              {singles.length} single(s) · {clips.length} clip(s)
                            </span>
                          </div>
                          {singles.length === 0 && standaloneClips.length === 0 ? (
                            <p className="text-[11px] text-stone-500 italic">
                              Aucun single ou clip publié pour le moment.
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {singles.map((s) => {
                                const linkedClips = clips.filter((c) => c.linkedSingleId === s.id);
                                return (
                                  <div key={s.id} className="space-y-2">
                                    {renderWorkRow(s, false)}
                                    {linkedClips.map((c) => renderWorkRow(c, true))}
                                  </div>
                                );
                              })}
                              {standaloneClips.map((c) => renderWorkRow(c, false))}
                            </div>
                          )}
                        </div>

                        {/* Mix (Mixtapes rangées ensemble par titre) */}
                        <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-extrabold uppercase tracking-wide" style={{ color: artistAccent }}>
                              Mix
                            </h4>
                            <span className="text-[11px] font-mono text-stone-400">
                              {mixtapes.length} projet(s)
                            </span>
                          </div>
                          {mixtapes.length === 0 ? (
                            <p className="text-[11px] text-stone-500 italic">
                              Aucune mixtape publiée pour le moment.
                            </p>
                          ) : (
                            mixtapes.map((m) => renderWorkRow(m, false))
                          )}
                        </div>

                        {/* Album (Albums rangés ensemble par titre) */}
                        <div className="space-y-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                          <div className="flex items-center justify-between">
                            <h4 className="text-xs font-extrabold uppercase tracking-wide" style={{ color: artistSecondary }}>
                              Album
                            </h4>
                            <span className="text-[11px] font-mono text-stone-400">
                              {albums.length} album(s)
                            </span>
                          </div>
                          {albums.length === 0 ? (
                            <p className="text-[11px] text-stone-500 italic">
                              Aucun album publié pour le moment.
                            </p>
                          ) : (
                            albums.map((a) => renderWorkRow(a, false))
                          )}
                        </div>
                      </div>
                    </div>
                  </section>
                );
              })
            )
          ) : (
            <div className="space-y-4">
              {tab === 'favoris' && favoriteItems.length > 0 && (
                <div className="flex items-center justify-between rounded-xl bg-[#FF6600]/10 border border-[#FF6600]/30 p-3">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#FF6600]">
                    <ListMusic className="w-4 h-4" />
                    <span>Liste d’écoute Favoris ({favoriteItems.length} œuvres hors-ligne)</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => handlePlayItem(favoriteItems[0], 0)}
                    className="px-3 py-1.5 rounded-lg bg-[#FF6600] text-white text-xs font-semibold"
                  >
                    Lire la liste
                  </button>
                </div>
              )}

              {visibleItems.length === 0 ? (
                <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-10 text-center space-y-3">
                  <ShieldAlert className="w-9 h-9 text-[#A67B5B] mx-auto" />
                  <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    {tab === 'favoris'
                      ? 'Aucun favori sélectionné'
                      : tab === 'archived'
                      ? 'Aucune œuvre archivée'
                      : 'Aucune œuvre achetée'}
                  </h3>
                  <p className="text-sm text-stone-500 max-w-md mx-auto">
                    {tab === 'favoris'
                      ? 'Ajoutez des œuvres achetées et téléchargées à vos Favoris pour composer votre liste d’écoute hors-ligne.'
                      : 'Les œuvres acquises dans la Boutique apparaîtront ici.'}
                  </p>
                </div>
              ) : (
                visibleItems.map((item) => {
                  const isSealed = Boolean(sealedMap[item.workId]);
                  const isCurrent = activeItem?.id === item.id;
                  const isProject =
                    (item.workType === 'mixtape' || item.workType === 'album') &&
                    Boolean(item.tracks && item.tracks.length > 0);
                  const isExpanded = Boolean(expandedProjectIds[`owned_${item.id}`]);
                  return (
                    <div
                      key={item.id}
                      className={`rounded-2xl border p-5 bg-white dark:bg-stone-900 space-y-3 ${
                        isCurrent ? 'border-[#FF6600]' : 'border-stone-200 dark:border-stone-800'
                      }`}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="text-[11px] text-stone-500">
                          {item.workType.toUpperCase()}
                          {item.projectGenre ? ` · ${item.projectGenre}` : ''} · {item.productionName} · {formatShortDate(item.purchasedAt)}
                        </div>
                        <h3 className="text-base font-bold truncate">{item.title}</h3>
                        <div className="text-xs text-stone-600 dark:text-stone-300">
                          {item.artistName} · <span className="font-mono">{item.transactionNumber}</span> ·{' '}
                          <span className="tabular-nums">{formatBytes(item.sizeBytes)}</span>
                          {item.tracks && item.tracks.length > 0 ? ` · ${item.tracks.length} pistes` : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isProject && (
                          <button
                            type="button"
                            onClick={() => toggleProjectExpanded(`owned_${item.id}`)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-orange-500/40 bg-orange-500/10 text-[#FF6600] text-xs font-semibold"
                          >
                            <ListMusic className="w-3.5 h-3.5" />
                            <span>{isExpanded ? 'Fermer' : 'Ouvrir'}</span>
                          </button>
                        )}
                        {isSealed ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handlePlayItem(item, 0)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold"
                            >
                              {isCurrent && isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                              <span>{isCurrent && isPlaying ? 'Pause' : 'Lire'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleFavorite(item)}
                              title="Ajouter aux Favoris"
                              className={`p-2 rounded-xl border ${
                                item.isFavorite
                                  ? 'border-[#FF6600] text-[#FF6600] bg-[#FF6600]/10'
                                  : 'border-stone-200 dark:border-stone-800 text-stone-500'
                              }`}
                            >
                              <Heart className="w-4 h-4" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => handleSealOffline(item)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#A67B5B] text-white text-xs font-semibold"
                          >
                            <DownloadCloud className="w-3.5 h-3.5" />
                            <span>Télécharger hors-ligne</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleShareItem(item)}
                          title="Partager"
                          className="p-2 rounded-xl border border-stone-200 dark:border-stone-800 text-stone-500 hover:text-[#FF6600]"
                        >
                          <Share2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleArchive(item)}
                          className="p-2 rounded-xl border border-stone-200 dark:border-stone-800 text-stone-500"
                        >
                          {item.archived ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteFromGalerie(item)}
                          className="p-2 rounded-xl border border-stone-200 dark:border-stone-800 text-stone-500 hover:text-red-500"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      </div>
                      {isProject && isExpanded && item.tracks && (
                        <div className="border-t border-stone-100 dark:border-stone-800 pt-2.5 space-y-1.5">
                          <p className="text-[10px] font-semibold text-stone-500">
                            Cliquez sur un titre pour lancer la lecture (aucune lecture automatique).
                          </p>
                          {item.tracks.map((trk, tIdx) => (
                            <div
                              key={`${item.id}_ot_${trk.trackNumber}`}
                              className="flex items-center justify-between gap-2 rounded-xl bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
                            >
                              <span className="truncate font-medium">
                                {String(trk.trackNumber).padStart(2, '0')} · {trk.title}
                              </span>
                              {isSealed ? (
                                <button
                                  type="button"
                                  onClick={() => handlePlayItem(item, tIdx)}
                                  className="inline-flex items-center gap-1 rounded-lg bg-[#FF6600] px-2.5 py-1 text-[10px] font-bold text-white shrink-0"
                                >
                                  <Play className="w-3 h-3" />
                                  Lire
                                </button>
                              ) : (
                                <span className="text-[10px] text-stone-400 shrink-0">À télécharger</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>

        {/* Lecteur & Mode Lyrics */}
        <aside className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-5 sticky top-20">
          <div className="flex items-center justify-between border-b border-stone-100 dark:border-stone-800 pb-3">
            <div className="flex items-center gap-2.5">
              <PyramideLogo size={24} />
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Lecteur en mode Lyrics
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-stone-500">
              {isOnline ? (
                <>
                  <Wifi className="w-3.5 h-3.5 text-emerald-600" />
                  <span>En ligne</span>
                </>
              ) : (
                <>
                  <WifiOff className="w-3.5 h-3.5 text-[#FF6600]" />
                  <span>Hors-ligne</span>
                </>
              )}
            </span>
          </div>

          {!activeItem || !playbackUrl ? (
            <p className="text-xs text-stone-500 dark:text-stone-400 py-8 text-center">
              Sélectionnez une œuvre achetée et téléchargée pour lancer la lecture.
            </p>
          ) : (
            <div className="space-y-4">
              {/* Pochette écran éteint / verrouillé avec en-tête Pyramide bLOOd.com et message défilant */}
              <div className="relative mx-auto w-full max-w-[280px] aspect-square rounded-2xl overflow-hidden bg-stone-950 border border-stone-800 shadow-lg">
                {activeTrackCover ? (
                  <img
                    src={activeTrackCover}
                    alt={activeTrack?.title || activeItem.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[#A67B5B] via-stone-900 to-emerald-900">
                    <Music className="w-16 h-16 text-white/70" />
                  </div>
                )}

                {/* En-tête pochette écran éteint */}
                <div className="absolute inset-x-0 top-0 bg-gradient-to-b from-black/85 via-black/45 to-transparent pt-3 pb-7 px-3 flex justify-center">
                  <span className="inline-flex items-center px-3.5 py-1 rounded-full bg-black/60 border border-amber-400/70 backdrop-blur-sm text-xs font-extrabold tracking-wide text-white shadow">
                    {LOCK_SCREEN_HEADER_TEXT}
                  </span>
                </div>

                {/* Bandeau bas message défilant */}
                <div className="absolute inset-x-0 bottom-0 bg-black/80 border-t-2 border-emerald-400 py-1.5 overflow-hidden">
                  <div className="pyr-marquee-track text-[11px] font-bold text-white tracking-wide">
                    <span className="pr-10">{LOCK_SCREEN_MARQUEE_TEXT}</span>
                    <span className="pr-10" aria-hidden="true">{LOCK_SCREEN_MARQUEE_TEXT}</span>
                  </div>
                </div>
              </div>

              <div className="text-center space-y-0.5">
                <p className="text-xs text-[#A67B5B] font-semibold truncate">{activeItem.artistName}</p>
                <h4 className="text-base font-bold text-stone-900 dark:text-stone-100 truncate">
                  {activeTrack?.title || activeItem.title}
                </h4>
                {activeTrack && (
                  <p className="text-[11px] text-stone-500 truncate">
                    {activeItem.title} · Piste {activeTrack.trackNumber}
                  </p>
                )}
              </div>

              {/* Unified Persistent Controls synced with GlobalMediaProvider (continues playing across tabs & lock screen) */}
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 space-y-3">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-stone-500">
                  <span>{formatPlaybackTime(currentTime)}</span>
                  <span className="text-[#FF6600] font-sans font-semibold">
                    Lecture continue active (autres rubriques & écran éteint)
                  </span>
                  <span>{duration > 0 ? formatPlaybackTime(duration) : '--:--'}</span>
                </div>

                <input
                  type="range"
                  min={0}
                  max={duration > 0 ? duration : 1}
                  value={Math.min(currentTime, duration > 0 ? duration : 1)}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label="Position de lecture"
                  className="w-full h-1.5 accent-[#FF6600] cursor-pointer"
                />

                <div className="flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={playPrevious}
                    aria-label="Piste précédente"
                    className="p-2.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:border-[#FF6600] hover:text-[#FF6600]"
                  >
                    <SkipBack className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void togglePlayPause()}
                    aria-label={isPlaying ? 'Pause' : 'Lire'}
                    className="w-12 h-12 rounded-2xl bg-[#FF6600] text-white flex items-center justify-center hover:opacity-90 shadow-md"
                  >
                    {isBuffering ? (
                      <Loader2 className="w-5 h-5 animate-spin" />
                    ) : isPlaying ? (
                      <Pause className="w-5 h-5" />
                    ) : (
                      <Play className="w-5 h-5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={playNext}
                    aria-label="Piste suivante"
                    className="p-2.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-700 dark:text-stone-200 hover:border-[#FF6600] hover:text-[#FF6600]"
                  >
                    <SkipForward className="w-4 h-4" />
                  </button>
                </div>

                {activeItem.workType === 'clip' && (
                  <button
                    type="button"
                    onClick={() => setClipExpanded((v) => !v)}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-lg border border-[#FF6600]/40 text-xs font-semibold text-[#FF6600] hover:bg-[#FF6600]/10"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Agrandir / Réduire le clip vidéo</span>
                  </button>
                )}

                {platformConfig.watermarkDrmEnabled !== false && effectiveUid && (
                  <p className="text-[10px] font-mono text-stone-400 text-right">
                    Licence protégée · {formatDrmWatermarkTag(effectiveUid, activeItem.drmToken)}
                  </p>
                )}
              </div>

              {playbackError && (
                <div className="rounded-xl border border-red-300 dark:border-red-900/60 bg-red-50 dark:bg-red-950/30 p-3 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-red-700 dark:text-red-300">
                    {playbackError}
                  </p>
                  <button
                    type="button"
                    disabled={busyId === activeItem.id}
                    onClick={async () => {
                      clearPlaybackError();
                      const ok = await handleSealOffline(activeItem);
                      if (ok) {
                        void handlePlayItem(activeItem, activeTrackIndex);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[#A67B5B] text-white text-xs font-semibold shrink-0 disabled:opacity-50"
                  >
                    Re-télécharger
                  </button>
                </div>
              )}

              {tab === 'favoris' && favoriteItems.length > 1 && (
                <button
                  type="button"
                  onClick={handleNextFavorite}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF6600]"
                >
                  <SkipForward className="w-4 h-4" />
                  <span>Piste suivante dans Favoris</span>
                </button>
              )}

              {/* Multi-track list for Mixtapes & Albums */}
              {activeItem.tracks && activeItem.tracks.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-stone-100 dark:border-stone-800 max-h-44 overflow-y-auto">
                  <p className="text-xs font-semibold text-stone-500">
                    Pistes ({activeItem.tracks.length})
                  </p>
                  {activeItem.tracks.map((trk, idx) => (
                    <button
                      key={`${trk.trackNumber}-${trk.title}`}
                      type="button"
                      onClick={() => handlePlayItem(activeItem, idx)}
                      className={`w-full flex items-center gap-2.5 p-2 rounded-lg text-left text-xs ${
                        idx === activeTrackIndex
                          ? 'bg-[#FF6600]/10 text-[#FF6600] font-semibold'
                          : 'hover:bg-stone-50 dark:hover:bg-stone-950'
                      }`}
                    >
                      {trk.coverUrl && (
                        <img src={trk.coverUrl} alt={trk.title} className="w-7 h-7 rounded object-cover" />
                      )}
                      <span className="font-mono text-[11px]">{String(trk.trackNumber).padStart(2, '0')}</span>
                      <span className="truncate flex-1">{trk.title}</span>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  {activeItem.workType === 'clip'
                    ? 'Mode Lyrics (en bas du clip · Forfait requis)'
                    : 'Mode Lyrics audio (Forfait requis)'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowLyrics((v) => !v)}
                  className="text-xs font-semibold text-[#FF6600]"
                >
                  {showLyrics ? 'Masquer' : 'Afficher'}
                </button>
              </div>

              {showLyrics && (
                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-4 max-h-56 overflow-y-auto space-y-2">
                  {!isOnline ? (
                    <p className="text-xs text-amber-700 dark:text-amber-300 font-medium">
                      Mode hors-ligne actif : la lecture audio et vidéo reste disponible sans connexion, mais seul un forfait internet ou Wi-Fi permet l’affichage synchronisé des paroles.
                    </p>
                  ) : lyricsLines.length === 0 ? (
                    <p className="text-xs text-stone-500">
                      Aucune parole fournie pour cette œuvre.
                    </p>
                  ) : (
                    lyricsLines.map((line, idx) => (
                      <p
                        key={`${idx}-${line.slice(0, 8)}`}
                        className={`text-sm transition-colors ${
                          idx === activeLyricIndex
                            ? 'font-bold text-[#FF6600]'
                            : 'text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        {line}
                      </p>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};
