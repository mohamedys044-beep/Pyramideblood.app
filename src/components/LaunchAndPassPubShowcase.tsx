import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  Copy,
  Disc3,
  Heart,
  Loader2,
  Music2,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Sparkles,
  TrendingUp,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  PASS_PUB_CAMPAIGNS,
  PROMO_PARTNERS_LIST,
  PROMO_PROTOTYPE_ARTISTS,
  PROMO_SLIDESHOW_SCENES,
  type PromoPrototypeArtist,
} from '../data/promoShowcaseData';
import { createBiamaBeatController, type BiamaBeatController } from '../lib/biamaBeatEngine';

export type NewPromoAdRoute =
  | 'pub-ouverture-1'
  | 'pub-ouverture-2'
  | 'pub-ouverture-3'
  | 'pub-pass-1'
  | 'pub-pass-2'
  | 'pub-pass-3';

interface LaunchAndPassPubShowcaseProps {
  route: NewPromoAdRoute;
  onNavigateRoute: (next: NewPromoAdRoute) => void;
  onBackHome: () => void;
}

const ALL_NEW_TABS: { id: NewPromoAdRoute; label: string; group: 'ouverture' | 'pass' }[] = [
  { id: 'pub-ouverture-1', label: 'Pub Ouverture #1', group: 'ouverture' },
  { id: 'pub-ouverture-2', label: 'Pub Ouverture #2', group: 'ouverture' },
  { id: 'pub-ouverture-3', label: 'Pub Ouverture #3', group: 'ouverture' },
  { id: 'pub-pass-1', label: 'Pass Pub #1', group: 'pass' },
  { id: 'pub-pass-2', label: 'Pass Pub #2', group: 'pass' },
  { id: 'pub-pass-3', label: 'Pass Pub #3', group: 'pass' },
];

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export const LaunchAndPassPubShowcase: React.FC<LaunchAndPassPubShowcaseProps> = ({
  route,
  onNavigateRoute,
  onBackHome,
}) => {
  const beatRef = useRef<BiamaBeatController | null>(null);
  const voiceAudioRef = useRef<HTMLAudioElement | null>(null);
  const voiceCacheRef = useRef<Map<string, string>>(new Map());
  const timerRef = useRef<number | null>(null);

  const [beatVolume, setBeatVolume] = useState(0.28);
  const [beatMuted, setBeatMuted] = useState(false);
  const [isPlayingSpot, setIsPlayingSpot] = useState(false);
  const [loadingVoice, setLoadingVoice] = useState(false);
  const [voiceUrl, setVoiceUrl] = useState<string | null>(null);
  const [voiceScript, setVoiceScript] = useState<string>('');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(60);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeStoryArtist, setActiveStoryArtist] = useState<PromoPrototypeArtist | null>(null);
  const [selectedArtistId, setSelectedArtistId] = useState<string>(PROMO_PROTOTYPE_ARTISTS[0].id);

  const scenes = useMemo(
    () => PROMO_SLIDESHOW_SCENES[route] ?? PROMO_SLIDESHOW_SCENES['pub-ouverture-1'],
    [route]
  );

  // Stop audio & reset cleanly when switching ad route
  const stopAllPlayback = useCallback(() => {
    setIsPlayingSpot(false);
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (voiceAudioRef.current) {
      try {
        voiceAudioRef.current.pause();
      } catch {
        // ignore
      }
    }
    beatRef.current?.stop();
  }, []);

  useEffect(() => {
    beatRef.current = createBiamaBeatController(beatMuted ? 0 : beatVolume * 0.65);
    return () => {
      stopAllPlayback();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    // Duck Biama slightly during active voice-over so urban voice cuts clearly
    const duckFactor = isPlayingSpot ? 0.52 : 0.85;
    beatRef.current?.setVolume(beatMuted ? 0 : beatVolume * duckFactor);
  }, [beatVolume, beatMuted, isPlayingSpot]);

  useEffect(() => {
    stopAllPlayback();
    setCurrentTime(0);
    setActiveSlideIdx(0);
    setDuration(60);
    const cached = voiceCacheRef.current.get(route) || null;
    setVoiceUrl(cached);
    setVoiceScript('');
  }, [route, stopAllPlayback]);

  // Keep slide index synchronized to audio playback time across the 6 scenes
  useEffect(() => {
    const d = duration > 1 ? duration : 60;
    const progress = Math.max(0, Math.min(0.999, currentTime / d));
    const idx = Math.min(scenes.length - 1, Math.floor(progress * scenes.length));
    setActiveSlideIdx(idx);
  }, [currentTime, duration, scenes.length]);

  const fetchVoiceIfNeeded = useCallback(
    async (targetRoute: NewPromoAdRoute): Promise<{ url: string | null; script: string }> => {
      const hit = voiceCacheRef.current.get(targetRoute);
      if (hit) return { url: hit, script: voiceScript };

      setLoadingVoice(true);
      try {
        const resp = await fetch('/api/ads/campaign-voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ routeId: targetRoute }),
        });
        if (!resp.ok) return { url: null, script: '' };
        const data = (await resp.json()) as {
          audioBase64?: string | null;
          mimeType?: string | null;
          script?: string;
        };
        const freshScript = data.script || '';
        if (freshScript) setVoiceScript(freshScript);
        if (data.audioBase64) {
          const url = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
          voiceCacheRef.current.set(targetRoute, url);
          setVoiceUrl(url);
          return { url, script: freshScript };
        }
        return { url: null, script: freshScript };
      } catch {
        return { url: null, script: '' };
      } finally {
        setLoadingVoice(false);
      }
    },
    [voiceScript]
  );

  const startFallbackNarration = useCallback(
    (scriptText: string) => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
      timerRef.current = window.setInterval(() => {
        setCurrentTime((t) => {
          if (t + 0.25 >= 60) {
            stopAllPlayback();
            return 60;
          }
          return t + 0.25;
        });
      }, 250);

      if (scriptText && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(scriptText);
          utter.lang = 'fr-FR';
          utter.rate = 1.02;
          utter.pitch = 0.94;
          const voices = window.speechSynthesis.getVoices();
          const frVoice = voices.find((v) => v.lang.toLowerCase().startsWith('fr'));
          if (frVoice) utter.voice = frVoice;
          window.speechSynthesis.speak(utter);
        } catch {
          // keep slideshow running with Biama beat
        }
      }
    },
    [stopAllPlayback]
  );

  const handleTogglePlaySpot = async (restart = false) => {
    if (isPlayingSpot && !restart) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // ignore
        }
      }
      stopAllPlayback();
      return;
    }

    if (restart) {
      setCurrentTime(0);
      setActiveSlideIdx(0);
      if (voiceAudioRef.current) voiceAudioRef.current.currentTime = 0;
    }

    const { url, script } = await fetchVoiceIfNeeded(route);
    beatRef.current?.setVolume(beatMuted ? 0 : beatVolume * 0.52);
    beatRef.current?.start();
    setIsPlayingSpot(true);

    if (url) {
      requestAnimationFrame(() => {
        const el = voiceAudioRef.current;
        if (!el) return;
        if (restart || el.currentTime >= (el.duration || 60) - 0.2) {
          el.currentTime = 0;
        }
        el.play().catch(() => {
          startFallbackNarration(script);
        });
      });
    } else {
      startFallbackNarration(script);
    }
  };

  const handleSeek = (nextSec: number) => {
    const maxD = duration > 0 ? duration : 60;
    const clamped = Math.max(0, Math.min(maxD, nextSec));
    setCurrentTime(clamped);
    if (voiceAudioRef.current && voiceUrl) {
      voiceAudioRef.current.currentTime = clamped;
    }
  };

  const handleJumpToScene = (idx: number) => {
    const d = duration > 1 ? duration : 60;
    const targetSec = (idx / scenes.length) * d + 0.1;
    handleSeek(targetSec);
    setActiveSlideIdx(idx);
  };

  const baseUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://pyramideblood.com/';
    return `${window.location.origin}${window.location.pathname}`;
  }, []);

  const copyLink = async (id: NewPromoAdRoute) => {
    const url = `${baseUrl}#${id}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 2200);
    } catch {
      // ignore clipboard errors
    }
  };

  const isPassPub = route.startsWith('pub-pass-');
  const activePassCampaign = useMemo(
    () => PASS_PUB_CAMPAIGNS.find((c) => c.id === route) ?? PASS_PUB_CAMPAIGNS[0],
    [route]
  );

  const totalProtoStreams = useMemo(
    () => PROMO_PROTOTYPE_ARTISTS.reduce((s, a) => s + a.streams, 0),
    []
  );
  const totalProtoSales = useMemo(
    () => PROMO_PROTOTYPE_ARTISTS.reduce((s, a) => s + a.sales, 0),
    []
  );

  const selectedArtist = useMemo(
    () => PROMO_PROTOTYPE_ARTISTS.find((a) => a.id === selectedArtistId) ?? PROMO_PROTOTYPE_ARTISTS[0],
    [selectedArtistId]
  );

  const activeScene = scenes[activeSlideIdx] ?? scenes[0];

  return (
    <div className="min-h-screen bg-[#120d0a] text-stone-100 pb-20">
      {voiceUrl && (
        <audio
          ref={voiceAudioRef}
          src={voiceUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = (e.currentTarget as HTMLAudioElement).duration;
            if (Number.isFinite(d) && d > 5) setDuration(d);
          }}
          onTimeUpdate={(e) => {
            setCurrentTime((e.currentTarget as HTMLAudioElement).currentTime || 0);
          }}
          onEnded={() => {
            setIsPlayingSpot(false);
            beatRef.current?.stop();
            setCurrentTime(duration);
          }}
          className="hidden"
        />
      )}

      {/* Top sticky bar */}
      <header className="sticky top-0 z-40 border-b border-orange-500/25 bg-[#16100c]/95 backdrop-blur-md">
        <div className="mx-auto max-w-6xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                stopAllPlayback();
                onBackHome();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold hover:border-orange-500"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Application</span>
            </button>
            <div className="leading-tight">
              <p className="text-sm font-black tracking-tight text-white">
                Pyramide <span className="text-[#FF6600]">bL💿📀d</span>
              </p>
              <p className="text-[10px] text-[#d6a980]">
                {isPassPub ? 'Campagne Audio Pass Pub' : 'Spot Audio Officiel d’Ouverture'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 rounded-full border border-[#FF6600]/40 bg-[#FF6600]/10 px-3 py-1.5">
            <button
              type="button"
              onClick={() => setBeatMuted((m) => !m)}
              className="text-stone-300 hover:text-white"
              aria-label="Couper ou remettre l'instru Biama"
            >
              {beatMuted || beatVolume === 0 ? (
                <VolumeX className="h-3.5 w-3.5" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#FF6600]" />
              )}
            </button>
            <span className="text-[11px] font-bold text-stone-200 hidden sm:inline">Instru Biama</span>
            <input
              type="range"
              min={0}
              max={0.8}
              step={0.05}
              value={beatMuted ? 0 : beatVolume}
              onChange={(e) => {
                setBeatMuted(false);
                setBeatVolume(Number(e.target.value));
              }}
              aria-label="Volume instru Biama"
              className="w-16 accent-[#FF6600]"
            />
          </div>

          <button
            type="button"
            onClick={() => void copyLink(route)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF6600] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#e55c00]"
          >
            {copiedId === route ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copiedId === route ? 'Lien copié !' : 'Copier le lien pub'}</span>
          </button>
        </div>

        {/* Route selector tabs */}
        <div className="mx-auto max-w-6xl px-4 pb-2.5 flex gap-1.5 overflow-x-auto">
          {ALL_NEW_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onNavigateRoute(t.id)}
              className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold border transition ${
                route === t.id
                  ? t.group === 'pass'
                    ? 'border-amber-400 bg-amber-500 text-stone-950'
                    : 'border-[#FF6600] bg-[#FF6600] text-white'
                  : 'border-white/15 bg-white/5 text-stone-300 hover:border-orange-400/60'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 space-y-10">
        {/* ======================== CINEMATIC 60S AUDIO SLIDESHOW PLAYER ======================== */}
        <section className="overflow-hidden rounded-3xl border border-[#FF6600]/40 bg-[#18110c] shadow-2xl">
          <div className="relative h-[340px] sm:h-[440px] w-full overflow-hidden">
            {/* Crossfading background slide image */}
            <img
              key={activeScene.id}
              src={activeScene.imageUrl}
              alt={activeScene.title}
              referrerPolicy="no-referrer"
              className={`h-full w-full object-cover transition-all duration-1000 ${
                isPlayingSpot ? 'scale-105' : 'scale-100'
              }`}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#120d0a] via-[#120d0a]/55 to-black/30" />

            {/* Top slide badge */}
            <div className="absolute left-5 right-5 top-4 flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FF6600]/60 bg-black/60 px-3 py-1 text-[11px] font-bold text-[#ff944d] backdrop-blur-md">
                <Music2 className="h-3.5 w-3.5" />
                <span>{activeScene.badge || `Diaporama audio · Scène ${activeSlideIdx + 1}/${scenes.length}`}</span>
              </span>
              <span className="rounded-full border border-white/20 bg-black/60 px-3 py-1 font-mono text-[11px] font-bold tabular-nums text-white backdrop-blur-md">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>

            {/* Slide foreground copy + dynamic overlays */}
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-8 space-y-3">
              <p className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                {activeScene.kicker}
              </p>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white max-w-3xl leading-tight">
                {activeScene.title}
              </h1>
              <p className="text-xs sm:text-sm text-stone-200 max-w-2xl leading-relaxed">
                {activeScene.subtitle}
              </p>

              {/* Live artists portrait strip inside slide when relevant */}
              {activeScene.showArtistsStrip && (
                <div className="flex gap-2 overflow-x-auto pt-1 pb-0.5">
                  {PROMO_PROTOTYPE_ARTISTS.map((a) => (
                    <div
                      key={a.id}
                      className="shrink-0 flex items-center gap-1.5 rounded-full border border-white/25 bg-black/60 pr-2.5 pl-1 py-1 backdrop-blur-md"
                    >
                      <img
                        src={a.avatarUrl}
                        alt={a.name}
                        className="h-6 w-6 rounded-full object-cover"
                      />
                      <span className="text-[10px] font-bold text-white whitespace-nowrap">{a.name}</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Live partners strip inside slide when relevant */}
              {activeScene.showPartnersStrip && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {PROMO_PARTNERS_LIST.slice(0, 10).map((p) => (
                    <span
                      key={p.name}
                      className="rounded-lg border border-white/25 px-2 py-0.5 text-[10px] font-black backdrop-blur-md"
                      style={{ backgroundColor: p.bgTint, color: '#fff' }}
                    >
                      {p.name}
                    </span>
                  ))}
                  <span className="rounded-lg border border-white/20 bg-black/50 px-2 py-0.5 text-[10px] font-bold text-amber-300">
                    +4 enseignes
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Interactive Audio Slideshow Controls */}
          <div className="border-t border-white/10 bg-[#140e0a] p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void handleTogglePlaySpot(false)}
                disabled={loadingVoice}
                className="inline-flex h-11 items-center gap-2 rounded-2xl bg-[#FF6600] px-5 text-xs sm:text-sm font-black text-white shadow-lg hover:bg-[#e55c00] disabled:opacity-60 transition"
              >
                {loadingVoice ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : isPlayingSpot ? (
                  <Pause className="h-4 w-4" />
                ) : (
                  <Play className="h-4 w-4" />
                )}
                <span>
                  {loadingVoice
                    ? 'Préparation voix ivoirienne…'
                    : isPlayingSpot
                    ? 'Pause du spot'
                    : 'Lancer la pub audio + diaporama'}
                </span>
              </button>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleSeek(currentTime - 5)}
                  title="Reculer de 5s"
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 text-[11px] font-bold hover:border-[#FF6600]"
                >
                  <SkipBack className="h-3.5 w-3.5" />
                  <span>-5s</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSeek(currentTime + 5)}
                  title="Avancer de 5s"
                  className="inline-flex h-9 items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-2.5 text-[11px] font-bold hover:border-[#FF6600]"
                >
                  <span>+5s</span>
                  <SkipForward className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleTogglePlaySpot(true)}
                  title="Recommencer depuis le début"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-white/5 hover:border-[#FF6600]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="flex-1 min-w-[180px] flex items-center gap-2">
                <input
                  type="range"
                  min={0}
                  max={duration || 60}
                  step={0.1}
                  value={Math.min(currentTime, duration || 60)}
                  onChange={(e) => handleSeek(Number(e.target.value))}
                  aria-label="Barre de progression du diaporama audio"
                  className="w-full accent-[#FF6600] cursor-pointer"
                />
                <span className="shrink-0 font-mono text-[11px] tabular-nums text-stone-300">
                  {formatTime(currentTime)} / {formatTime(duration)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  stopAllPlayback();
                  onBackHome();
                  if (isPassPub) window.dispatchEvent(new CustomEvent('pyramide:open-pass-pub'));
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/15 px-3.5 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
              >
                <span>{isPassPub ? activePassCampaign.ctaText : 'Entrer dans l’app'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* 6 scene timeline thumbnails */}
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {scenes.map((sc, i) => {
                const active = i === activeSlideIdx;
                return (
                  <button
                    key={sc.id}
                    type="button"
                    onClick={() => handleJumpToScene(i)}
                    className={`group relative overflow-hidden rounded-xl border text-left transition ${
                      active
                        ? 'border-[#FF6600] ring-1 ring-[#FF6600]'
                        : 'border-white/10 opacity-75 hover:opacity-100 hover:border-amber-400/50'
                    }`}
                  >
                    <img
                      src={sc.imageUrl}
                      alt={sc.kicker}
                      className="h-14 w-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                    <div className="absolute bottom-1 left-1.5 right-1.5">
                      <p className="text-[9px] font-black text-amber-300 truncate">
                        {i + 1}. {sc.kicker}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {voiceScript && (
              <details className="rounded-xl border border-white/10 bg-black/30 px-3 py-2 text-[11px] text-stone-300">
                <summary className="cursor-pointer font-bold text-amber-300">
                  Lire le texte de la voix off urbaine ivoirienne
                </summary>
                <p className="mt-1.5 leading-relaxed">{voiceScript}</p>
              </details>
            )}
          </div>
        </section>

        {/* ======================== OPENING ADS DETAILS ======================== */}
        {!isPassPub && (
          <>
            {/* Compact KPI snapshot */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-white/10 bg-[#1a130e] p-4 space-y-1">
                <p className="text-[11px] text-stone-400">Écoutes vitrine (10 artistes)</p>
                <p className="text-2xl font-black font-mono tabular-nums text-[#FF6600]">
                  {totalProtoStreams.toLocaleString('fr-FR')}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#1a130e] p-4 space-y-1">
                <p className="text-[11px] text-stone-400">Ventes cumulées (proto)</p>
                <p className="text-2xl font-black font-mono tabular-nums text-amber-300">
                  {totalProtoSales.toLocaleString('fr-FR')}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#1a130e] p-4 space-y-1">
                <p className="text-[11px] text-stone-400">Pages partenaires (aperçu)</p>
                <p className="text-2xl font-black font-mono tabular-nums text-white">
                  {PROMO_PARTNERS_LIST.length}
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-[#1a130e] p-4 space-y-1">
                <p className="text-[11px] text-stone-400">Mix Projet / Album</p>
                <p className="text-lg font-black text-emerald-300">500 F / 1 000 F</p>
              </div>
            </div>

            {/* Stories 24h strip with REAL artist portraits */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#FF6600]" />
                  <span>Stories 24h des 10 artistes</span>
                </h2>
                <span className="text-xs text-stone-400">Thème Pyramide Orange &amp; Marron clair</span>
              </div>
              <div className="flex gap-3 overflow-x-auto pb-2">
                {PROMO_PROTOTYPE_ARTISTS.map((artist) => (
                  <button
                    key={artist.id}
                    type="button"
                    onClick={() => setActiveStoryArtist(artist)}
                    className="shrink-0 w-44 overflow-hidden rounded-2xl border border-[#A67B5B]/50 bg-[#1c130d] text-left hover:border-[#FF6600] transition"
                  >
                    <div className="relative h-28 w-full overflow-hidden">
                      <img
                        src={artist.mixCoverUrl}
                        alt={artist.storyTitle}
                        className="h-full w-full object-cover"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                      <img
                        src={artist.avatarUrl}
                        alt={artist.name}
                        className="absolute left-2.5 bottom-2 h-10 w-10 rounded-full object-cover ring-2 ring-[#FF6600]"
                      />
                      <span className="absolute right-2 top-2 rounded-md bg-black/65 px-1.5 py-0.5 text-[10px] font-mono font-bold text-amber-300">
                        #{artist.rank}
                      </span>
                    </div>
                    <div className="p-2.5 space-y-0.5">
                      <p className="text-xs font-bold text-white truncate">{artist.name}</p>
                      <p className="text-[10px] text-stone-300 truncate">{artist.storyTitle}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* Top 10 Ranking Table + Selected Artist with real covers */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 rounded-3xl border border-white/10 bg-[#1a130e] p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-amber-400" />
                    <span>Classement Top 10 · Photos &amp; Notes réalistes</span>
                  </h2>
                  <span className="text-[11px] text-stone-400">Stream · Ventes · Rang</span>
                </div>
                <div className="space-y-2">
                  {PROMO_PROTOTYPE_ARTISTS.map((artist) => {
                    const active = artist.id === selectedArtistId;
                    return (
                      <button
                        key={artist.id}
                        type="button"
                        onClick={() => setSelectedArtistId(artist.id)}
                        className={`w-full flex items-center justify-between gap-3 rounded-2xl border px-3 py-2 text-left transition ${
                          active
                            ? 'border-[#FF6600] bg-[#FF6600]/15'
                            : 'border-white/10 bg-black/25 hover:border-[#A67B5B]/60'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 text-center text-xs font-black font-mono tabular-nums text-amber-300 shrink-0">
                            #{artist.rank}
                          </span>
                          <img
                            src={artist.avatarUrl}
                            alt={artist.name}
                            className="w-10 h-10 rounded-full object-cover border border-white/20 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                              <span>{artist.name}</span>
                              {artist.discBadge && (
                                <span className="rounded px-1.5 py-0.5 text-[9px] font-black bg-amber-500/20 text-amber-300 border border-amber-400/40">
                                  Disc {artist.discBadge}
                                </span>
                              )}
                            </p>
                            <p className="text-[11px] text-stone-400 truncate">
                              {artist.genre} · {artist.city}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xs font-mono tabular-nums font-bold text-[#ff944d]">
                            {artist.streams.toLocaleString('fr-FR')} str.
                          </p>
                          <p className="text-[10px] font-mono tabular-nums text-stone-400">
                            {artist.sales.toLocaleString('fr-FR')} ventes
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Artist Live Preview with REAL Portrait + REAL Project Covers */}
              <div className="lg:col-span-5 overflow-hidden rounded-3xl border border-[#A67B5B]/45 bg-[#1c130d]">
                <div className="relative h-32 w-full overflow-hidden">
                  <img
                    src={selectedArtist.albumCoverUrl}
                    alt={selectedArtist.albumTitle}
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#1c130d] via-black/40 to-transparent" />
                </div>

                <div className="p-5 pt-0 space-y-4">
                  <div className="-mt-10 relative z-10 flex items-end justify-between gap-3">
                    <div className="flex items-end gap-3">
                      <img
                        src={selectedArtist.avatarUrl}
                        alt={selectedArtist.name}
                        className="w-16 h-16 rounded-2xl object-cover border-2 border-[#FF6600] shadow-lg"
                      />
                      <div className="pb-1">
                        <h3 className="text-lg font-black text-white">{selectedArtist.name}</h3>
                        <p className="text-xs text-[#d6a980]">
                          Rang #{selectedArtist.rank} · {selectedArtist.followers.toLocaleString('fr-FR')} abonnés
                        </p>
                      </div>
                    </div>
                    <BadgeCheck className="h-5 w-5 text-[#FF6600] mb-1" />
                  </div>

                  {/* Fil d'actu card */}
                  <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#FF6600]">
                      Fil d’actualité
                    </p>
                    <p className="text-sm font-bold text-white">{selectedArtist.feedTitle}</p>
                    <p className="text-xs text-stone-300 leading-relaxed">{selectedArtist.feedText}</p>
                  </div>

                  {/* Anonymous Mix Projet & Album with REAL cover artwork */}
                  <div className="space-y-2.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                      Catalogue Galerie PY (Covers &amp; titres anonymes)
                    </p>
                    <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-white/5 p-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={selectedArtist.mixCoverUrl}
                          alt={selectedArtist.mixProjectTitle}
                          className="h-12 w-12 rounded-xl object-cover shrink-0 border border-white/15"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {selectedArtist.mixProjectTitle}
                          </p>
                          <p className="text-[10px] text-stone-400">Mix Projet · Cover unique</p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-[#FF6600]/20 px-2.5 py-1 text-xs font-mono font-bold text-[#ff944d]">
                        {selectedArtist.mixPriceFcfa} F
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2.5 rounded-2xl border border-white/10 bg-white/5 p-2.5">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={selectedArtist.albumCoverUrl}
                          alt={selectedArtist.albumTitle}
                          className="h-12 w-12 rounded-xl object-cover shrink-0 border border-white/15"
                        />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-white truncate">
                            {selectedArtist.albumTitle}
                          </p>
                          <p className="text-[10px] text-stone-400">Album · Cover unique</p>
                        </div>
                      </div>
                      <span className="shrink-0 rounded-lg bg-amber-500/20 px-2.5 py-1 text-xs font-mono font-bold text-amber-300">
                        {selectedArtist.albumPriceFcfa.toLocaleString('fr-FR')} F
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveStoryArtist(selectedArtist)}
                    className="w-full rounded-xl border border-[#A67B5B]/60 bg-[#A67B5B]/15 py-2.5 text-xs font-bold text-[#f3dac2] hover:bg-[#A67B5B]/25"
                  >
                    Ouvrir la Story 24h de {selectedArtist.name}
                  </button>
                </div>
              </div>
            </section>

            {/* 14 Real Partners / Companies Grid with Authentic Brand Identity Badges */}
            <section className="rounded-3xl border border-white/10 bg-[#18120e] p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
                  <Building2 className="h-5 w-5 text-[#FF6600]" />
                  <span>Pages Organisateurs, Sociétés &amp; Partenaires (14 enseignes)</span>
                </h2>
                <span className="text-xs text-stone-400">Aperçu de démonstration</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7 gap-2.5">
                {PROMO_PARTNERS_LIST.map((partner) => (
                  <div
                    key={partner.name}
                    className="rounded-2xl border border-white/10 p-3 space-y-2 hover:border-[#FF6600]/60 transition"
                    style={{ backgroundColor: partner.bgTint }}
                  >
                    <span
                      className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-[11px] font-black shadow-md"
                      style={{
                        backgroundColor: partner.color,
                        color: partner.textColor || '#FFFFFF',
                      }}
                    >
                      {partner.monogram}
                    </span>
                    <div>
                      <p className="text-xs font-black text-white truncate">{partner.name}</p>
                      <p className="text-[10px] text-stone-200/80 truncate">{partner.tag}</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {/* ======================== PASS PUB DETAILS ======================== */}
        {isPassPub && (
          <div className="space-y-8">
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 rounded-3xl border border-amber-500/35 bg-[#1c130d] p-6 space-y-4">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{activePassCampaign.badge}</span>
                </span>
                <h2 className="text-2xl font-black text-white">{activePassCampaign.title}</h2>
                <p className="text-sm text-stone-300 leading-relaxed">{activePassCampaign.subtitle}</p>
                <p className="inline-block rounded-xl border border-[#FF6600]/50 bg-[#FF6600]/15 px-4 py-2 text-sm font-black text-[#ff944d]">
                  {activePassCampaign.priceTag}
                </p>
              </div>
              <div className="lg:col-span-5 rounded-3xl border border-white/10 bg-[#1a130e] p-6 space-y-3">
                <p className="text-xs font-extrabold uppercase tracking-wide text-amber-300">
                  Inclus dans cette offre
                </p>
                <ul className="space-y-2.5 text-xs text-stone-200">
                  {activePassCampaign.perks.map((perk) => (
                    <li key={perk} className="flex items-start gap-2">
                      <Check className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{perk}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </section>

            {/* Quick comparison across all 3 Pass Pub links */}
            <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {PASS_PUB_CAMPAIGNS.map((c) => {
                const isCurrent = c.id === route;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => onNavigateRoute(c.id as NewPromoAdRoute)}
                    className={`rounded-2xl border p-5 text-left transition space-y-2 ${
                      isCurrent
                        ? 'border-[#FF6600] bg-[#FF6600]/15'
                        : 'border-white/10 bg-[#1a130e] hover:border-amber-400/50'
                    }`}
                  >
                    <p className="text-[11px] font-bold text-amber-300">{c.badge}</p>
                    <p className="text-sm font-black text-white">{c.priceTag}</p>
                    <p className="text-xs text-stone-400">{c.subtitle}</p>
                  </button>
                );
              })}
            </section>

            {/* Core Services strip */}
            <section className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { icon: Users, title: 'Communauté', desc: 'Pages Artistes & Organisateurs' },
                { icon: Disc3, title: 'Boutique & Galerie', desc: 'Mix Projet 500F · Album 1000F' },
                { icon: TrendingUp, title: 'Visibilité', desc: 'Bannières 7j & Stories 24h' },
                { icon: ShieldCheck, title: 'Paiements locaux', desc: 'Orange, MTN, Moov, Wave, Carte' },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.title}
                    className="rounded-2xl border border-white/10 bg-[#18120e] p-4 space-y-1.5"
                  >
                    <Icon className="h-5 w-5 text-[#FF6600]" />
                    <p className="text-xs font-bold text-white">{item.title}</p>
                    <p className="text-[11px] text-stone-400">{item.desc}</p>
                  </div>
                );
              })}
            </section>
          </div>
        )}

        <p className="text-[11px] text-center text-stone-500">
          Démonstration promotionnelle d’ouverture : portraits, pochettes et chiffres raisonnables présentés à titre de vitrine interactive avec voix off urbaine ivoirienne et instru Biama.
        </p>
      </main>

      {/* Story preview modal with REAL portrait & cover */}
      {activeStoryArtist && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
          onClick={() => setActiveStoryArtist(null)}
        >
          <div
            className="max-w-sm w-full overflow-hidden rounded-3xl border-2 border-[#A67B5B]/70 bg-[#1c130d] text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative h-80 w-full overflow-hidden">
              <img
                src={activeStoryArtist.mixCoverUrl}
                alt={activeStoryArtist.storyTitle}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-black/40" />
              <div className="absolute left-4 right-4 top-4 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <img
                    src={activeStoryArtist.avatarUrl}
                    alt={activeStoryArtist.name}
                    className="h-8 w-8 rounded-full object-cover ring-2 ring-[#FF6600]"
                  />
                  <span className="font-bold">{activeStoryArtist.name}</span>
                </div>
                <span className="rounded bg-black/60 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                  #{activeStoryArtist.rank}
                </span>
              </div>
              <div className="absolute bottom-4 left-4 right-4 space-y-2 text-center">
                <h3 className="text-lg font-black">{activeStoryArtist.storyTitle}</h3>
                <p className="text-xs text-stone-200">{activeStoryArtist.storyCaption}</p>
                <p className="inline-flex items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold backdrop-blur-md">
                  <Heart className="h-3.5 w-3.5 text-rose-400 fill-current" />
                  <span>{Math.max(42, Math.round(activeStoryArtist.followers * 0.14))} J’aime</span>
                </p>
              </div>
            </div>
            <div className="p-3">
              <button
                type="button"
                onClick={() => setActiveStoryArtist(null)}
                className="w-full rounded-xl bg-white/10 hover:bg-white/20 py-2.5 text-xs font-bold"
              >
                Fermer la Story
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
