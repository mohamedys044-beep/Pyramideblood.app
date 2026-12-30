import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react';
import type { ExecutiveMemberId } from '../types/pyramide';
import {
  EXECUTIVE_VOICE_PROFILES,
  cleanSpeechText,
  fetchExecutiveVoiceUrl,
  pickDistinctBrowserVoice,
  registerActiveExecutiveAudio,
} from '../lib/executiveVoice';

interface ExecutiveAudioPlayerProps {
  memberId: ExecutiveMemberId;
  text: string;
  compact?: boolean;
  label?: string;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const ExecutiveAudioPlayer: React.FC<ExecutiveAudioPlayerProps> = ({
  memberId,
  text,
  compact = false,
  label,
}) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [source, setSource] = useState<'neural' | 'browser' | null>(null);

  const meta = EXECUTIVE_VOICE_PROFILES[memberId];

  useEffect(() => {
    setAudioUrl(null);
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setSource(null);
  }, [memberId, text]);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
    };
  }, []);

  const fallbackSpeak = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const clean = cleanSpeechText(text);
    if (!clean) return;
    registerActiveExecutiveAudio(null);
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = 'fr-FR';
    const voice = pickDistinctBrowserVoice(memberId);
    if (voice) utter.voice = voice;
    utter.pitch = meta.fallbackPitch;
    utter.rate = meta.fallbackRate;
    setSource('browser');
    setPlaying(true);
    utter.onend = () => setPlaying(false);
    utter.onerror = () => setPlaying(false);
    window.speechSynthesis.speak(utter);
  }, [memberId, meta.fallbackPitch, meta.fallbackRate, text]);

  const ensureLoadedAndPlay = async (restart = false) => {
    if (playing && !restart && audioRef.current && audioUrl) {
      audioRef.current.pause();
      setPlaying(false);
      return;
    }

    if (source === 'browser' && playing && !restart) {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      setPlaying(false);
      return;
    }

    if (audioUrl && audioRef.current) {
      registerActiveExecutiveAudio(audioRef.current);
      if (restart || audioRef.current.currentTime >= (audioRef.current.duration || 0) - 0.15) {
        audioRef.current.currentTime = 0;
        setCurrentTime(0);
      }
      audioRef.current.volume = 1;
      try {
        await audioRef.current.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
      return;
    }

    registerActiveExecutiveAudio(null);
    setLoading(true);
    const result = await fetchExecutiveVoiceUrl(memberId, text);
    setLoading(false);

    if (result?.url) {
      setAudioUrl(result.url);
      setSource('neural');
      requestAnimationFrame(() => {
        const el = audioRef.current;
        if (!el) return;
        registerActiveExecutiveAudio(el);
        el.currentTime = 0;
        el.volume = 1;
        el.play()
          .then(() => setPlaying(true))
          .catch(() => fallbackSpeak());
      });
    } else {
      fallbackSpeak();
    }
  };

  const handleSeek = (val: number) => {
    if (!audioRef.current || !duration) return;
    const clamped = Math.max(0, Math.min(duration, val));
    audioRef.current.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const handleSkip = (deltaSec: number) => {
    if (!audioRef.current || !audioUrl) {
      if (deltaSec < 0) void ensureLoadedAndPlay(true);
      return;
    }
    const maxD = audioRef.current.duration || duration || 0;
    const next = Math.max(0, Math.min(maxD, audioRef.current.currentTime + deltaSec));
    audioRef.current.currentTime = next;
    setCurrentTime(next);
  };

  const handleReplay = () => {
    void ensureLoadedAndPlay(true);
  };

  return (
    <div
      className={`rounded-xl border border-orange-500/25 bg-orange-500/5 ${
        compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
      } space-y-1.5`}
    >
      {audioUrl && (
        <audio
          ref={audioRef}
          src={audioUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            setDuration((e.currentTarget as HTMLAudioElement).duration || 0);
          }}
          onTimeUpdate={(e) => {
            setCurrentTime((e.currentTarget as HTMLAudioElement).currentTime || 0);
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(duration);
          }}
          className="hidden"
        />
      )}

      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void ensureLoadedAndPlay(false)}
          disabled={loading}
          title={playing ? 'Pause' : 'Écouter la voix'}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-orange-500 text-white hover:bg-orange-600 disabled:opacity-60 transition"
        >
          {loading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : playing ? (
            <Pause className="h-3.5 w-3.5" />
          ) : (
            <Play className="h-3.5 w-3.5 translate-x-[0.5px]" />
          )}
        </button>

        <button
          type="button"
          onClick={() => handleSkip(-5)}
          disabled={!audioUrl || loading}
          title="Reculer de 5 secondes"
          className="inline-flex h-6 items-center gap-0.5 rounded-lg border border-neutral-300/70 bg-white/80 px-1.5 text-[10px] font-bold text-neutral-700 hover:border-orange-500 disabled:opacity-40 dark:border-white/15 dark:bg-white/5 dark:text-neutral-200"
        >
          <SkipBack className="h-3 w-3" />
          <span>5s</span>
        </button>

        <button
          type="button"
          onClick={() => handleSkip(5)}
          disabled={!audioUrl || loading}
          title="Avancer de 5 secondes"
          className="inline-flex h-6 items-center gap-0.5 rounded-lg border border-neutral-300/70 bg-white/80 px-1.5 text-[10px] font-bold text-neutral-700 hover:border-orange-500 disabled:opacity-40 dark:border-white/15 dark:bg-white/5 dark:text-neutral-200"
        >
          <span>5s</span>
          <SkipForward className="h-3 w-3" />
        </button>

        <button
          type="button"
          onClick={handleReplay}
          disabled={loading}
          title="Relire depuis le début"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border border-neutral-300/70 bg-white/80 text-neutral-700 hover:border-orange-500 disabled:opacity-40 dark:border-white/15 dark:bg-white/5 dark:text-neutral-200"
        >
          <RotateCcw className="h-3 w-3" />
        </button>

        <div className="min-w-0 flex-1 flex items-center gap-2 pl-1">
          <input
            type="range"
            min={0}
            max={duration || 1}
            step={0.1}
            value={Math.min(currentTime, duration || 1)}
            disabled={!audioUrl || !duration}
            onChange={(e) => handleSeek(Number(e.target.value))}
            aria-label="Progression de la lecture vocale"
            className="w-full accent-[#FF6600] h-1.5 cursor-pointer disabled:opacity-40"
          />
          <span className="shrink-0 font-mono text-[10px] tabular-nums text-neutral-600 dark:text-neutral-300">
            {audioUrl ? `${formatTime(currentTime)}/${formatTime(duration)}` : loading ? 'Charg…' : label || (meta.gender === 'female' ? 'Femme' : 'Homme')}
          </span>
        </div>
      </div>

      {!compact && (
        <div className="flex items-center justify-between text-[10px] text-neutral-500 dark:text-neutral-400">
          <span className="truncate">{meta.accentLabel}</span>
          {source === 'browser' && <span className="shrink-0 text-amber-600 dark:text-amber-300">Voix locale</span>}
        </div>
      )}
    </div>
  );
};
