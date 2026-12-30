import React, { useMemo } from 'react';
import {
  Loader2,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatPlaybackTime, useGlobalMedia } from '../context/GlobalMediaContext';
import { formatDrmWatermarkTag } from '../lib/cyberShield';

interface PersistentMiniPlayerProps {
  activeTab: string;
  onOpenGalerie: () => void;
}

export const PersistentMiniPlayer: React.FC<PersistentMiniPlayerProps> = ({
  activeTab,
  onOpenGalerie,
}) => {
  const { firebaseUser, offlineLibraryUid, platformConfig } = useAuth();
  const effectiveUid = firebaseUser?.uid || offlineLibraryUid || null;
  const {
    activeItem,
    activeTrackIndex,
    playbackUrl,
    isPlaying,
    isBuffering,
    currentTime,
    duration,
    isOnline,
    clipExpanded,
    setClipExpanded,
    videoRef,
    togglePlayPause,
    seekTo,
    playNext,
    playPrevious,
    stopPlayback,
    handleMediaCanPlay,
    handleMediaPlay,
    handleMediaPause,
    handleMediaLoadedMetadata,
    handleMediaTimeUpdate,
    handleMediaEnded,
    handleMediaError,
  } = useGlobalMedia();

  const currentTrackObj =
    activeItem?.tracks && activeItem.tracks[activeTrackIndex]
      ? activeItem.tracks[activeTrackIndex]
      : null;

  const lyricsLines = useMemo(() => {
    const raw = (currentTrackObj?.lyrics || activeItem?.lyrics || '').trim();
    if (!raw) return [];
    return raw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
  }, [currentTrackObj?.lyrics, activeItem?.lyrics]);

  const activeLyricIndex = useMemo(() => {
    if (lyricsLines.length === 0 || duration <= 0) return -1;
    const ratio = Math.min(0.999, Math.max(0, currentTime / duration));
    return Math.floor(ratio * lyricsLines.length);
  }, [lyricsLines, currentTime, duration]);

  if (!activeItem || !playbackUrl) return null;

  const isClip = activeItem.workType === 'clip';
  const isOnGalerie = activeTab === 'galerie';
  const isOnBoutique = activeTab === 'discotheque';
  const currentTrack =
    activeItem.tracks && activeItem.tracks[activeTrackIndex]
      ? activeItem.tracks[activeTrackIndex]
      : null;
  const displayTitle = currentTrack ? currentTrack.title : activeItem.title;
  const displayCover = currentTrack?.coverUrl || activeItem.coverUrl || '';
  const hasMultipleTracks = Boolean(activeItem.tracks && activeItem.tracks.length > 1);
  const progressMax = duration > 0 ? duration : 1;
  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  // L'affichage audio/vidéo en bas n'apparaît QUE dans Galerie PY et Boutique.
  // Hors de ces deux rubriques, la lecture continue discrètement sans gêner la navigation.
  const showDock = (isOnBoutique || (isOnGalerie && isClip));
  if (!showDock && !isClip) return null;

  return (
    <div
      aria-hidden={!showDock}
      className={
        !showDock
          ? 'sr-only pointer-events-none'
          : `fixed z-40 transition-all duration-200 ${
              clipExpanded && isClip
                ? 'left-3 right-3 bottom-20 md:left-auto md:right-6 md:bottom-6 md:w-[440px]'
                : 'left-2 right-2 bottom-[68px] md:left-auto md:right-5 md:bottom-5 md:w-[430px]'
            }`
      }
    >
      <div className="rounded-2xl border border-[#FF6600]/45 bg-white/95 dark:bg-stone-900/95 backdrop-blur-md shadow-2xl overflow-hidden">
        {/* Persistent <video> element for clips: NEVER unmounts when switching tabs */}
        {isClip && (
          <div
            className={`relative bg-black transition-all duration-200 ${
              clipExpanded ? 'w-full aspect-video' : 'w-full h-28 sm:h-32'
            }`}
          >
            <video
              key={`${activeItem.id}-${activeTrackIndex}-${playbackUrl.startsWith('blob:') ? 'off' : 'on'}`}
              ref={videoRef}
              src={playbackUrl}
              preload="auto"
              playsInline
              controls={clipExpanded}
              controlsList="nodownload noplaybackrate"
              disablePictureInPicture
              onContextMenu={(e) => e.preventDefault()}
              onCanPlay={(e) => handleMediaCanPlay(e.currentTarget)}
              onPlay={handleMediaPlay}
              onPause={handleMediaPause}
              onLoadedMetadata={(e) => handleMediaLoadedMetadata(e.currentTarget)}
              onTimeUpdate={(e) => handleMediaTimeUpdate(e.currentTarget)}
              onEnded={handleMediaEnded}
              onError={() => {
                void handleMediaError();
              }}
              className="w-full h-full object-contain bg-black"
            />
            {effectiveUid && platformConfig.watermarkDrmEnabled !== false && (
              <div className="pointer-events-none absolute top-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[9px] font-mono tracking-wider text-white/75 border border-white/15">
                {formatDrmWatermarkTag(effectiveUid, activeItem.drmToken)}
              </div>
            )}
            {clipExpanded && isOnline && lyricsLines.length > 0 && (
              <div className="pointer-events-none absolute bottom-10 left-2 right-2 flex justify-center">
                <div className="rounded-md bg-black/75 px-2.5 py-1 text-center border border-[#FF6600]/40 max-w-full">
                  <p className="text-[11px] font-semibold text-white truncate">
                    {lyricsLines[Math.max(0, activeLyricIndex)]}
                  </p>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => setClipExpanded((v) => !v)}
              aria-label={clipExpanded ? 'Réduire le clip' : 'Agrandir le clip'}
              className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/65 text-white hover:bg-black/85"
            >
              {clipExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        )}

        {/* Thin interactive progress bar */}
        <div className="relative h-1 bg-stone-200 dark:bg-stone-800">
          <div
            className="h-full bg-[#FF6600] transition-all duration-150"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        {/* Main mini-player row */}
        <div className="px-3 py-2.5 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenGalerie}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
          >
            {displayCover ? (
              <img
                src={displayCover}
                alt={displayTitle}
                referrerPolicy="no-referrer"
                className="w-10 h-10 rounded-lg object-cover shrink-0 border border-stone-200 dark:border-stone-800"
              />
            ) : (
              <div className="w-10 h-10 rounded-lg bg-[#FF6600]/15 text-[#FF6600] flex items-center justify-center shrink-0 font-bold text-xs">
                PY
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                {displayTitle}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                {activeItem.artistName}
                {hasMultipleTracks
                  ? ` · Piste ${activeTrackIndex + 1}/${activeItem.tracks!.length}`
                  : isClip
                  ? ' · Clip'
                  : ''}
                {duration > 0 ? ` · ${formatPlaybackTime(currentTime)}/${formatPlaybackTime(duration)}` : ''}
              </p>
            </div>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={playPrevious}
              aria-label="Piste précédente"
              className="p-1.5 rounded-lg text-stone-600 dark:text-stone-300 hover:text-[#FF6600]"
            >
              <SkipBack className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => void togglePlayPause()}
              aria-label={isPlaying ? 'Pause' : 'Lire'}
              className="w-8 h-8 rounded-lg bg-[#FF6600] text-white flex items-center justify-center hover:opacity-90"
            >
              {isBuffering ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : isPlaying ? (
                <Pause className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={playNext}
              aria-label="Piste suivante"
              className="p-1.5 rounded-lg text-stone-600 dark:text-stone-300 hover:text-[#FF6600]"
            >
              <SkipForward className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={stopPlayback}
              aria-label="Fermer le lecteur"
              className="p-1.5 rounded-lg text-stone-400 hover:text-red-500"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Interactive seek slider */}
        {duration > 0 && !clipExpanded && (
          <div className="px-3 pb-2 -mt-1">
            <input
              type="range"
              min={0}
              max={progressMax}
              value={Math.min(currentTime, progressMax)}
              onChange={(e) => seekTo(Number(e.target.value))}
              aria-label="Position de lecture"
              className="w-full h-1 accent-[#FF6600] cursor-pointer"
            />
          </div>
        )}
      </div>
    </div>
  );
};
