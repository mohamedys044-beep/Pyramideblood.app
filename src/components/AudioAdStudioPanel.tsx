import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Loader2,
  Megaphone,
  RefreshCw,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useAudioAds } from '../context/AudioAdContext';
import { formatBytes } from '../shared/pyramideLogic';
import type { AudioAdStyleId } from '../shared/audioAdSpots';
import launch3dAbidjan from '../assets/images/launch_3d_abidjan_1798123243062.jpg';
import adVisualGalerie from '../assets/images/ad_visual_galerie_1798123243404.jpg';
import adVisualBoutique from '../assets/images/ad_visual_boutique_1798123258954.jpg';
import adVisualPages from '../assets/images/ad_visual_pages_1798123258575.jpg';

const SPOT_VISUALS: string[] = [adVisualGalerie, adVisualBoutique, adVisualPages];

export const AudioAdStudioPanel: React.FC = () => {
  const { spots, cachedIds, refreshSpotsAndCache, deleteSpot } = useAudioAds();
  const [busyStyle, setBusyStyle] = useState<AudioAdStyleId | 'all' | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedLaunchLink, setCopiedLaunchLink] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const launchAudioShareUrl = useMemo(() => {
    try {
      return `${window.location.origin}/#pub-audio-2027`;
    } catch {
      return 'https://pyramideblood.com/#pub-audio-2027';
    }
  }, []);

  const handleCopyLaunchLink = async () => {
    try {
      await navigator.clipboard.writeText(launchAudioShareUrl);
    } catch {
      // ignore clipboard errors
    }
    setCopiedLaunchLink(true);
    window.setTimeout(() => setCopiedLaunchLink(false), 2200);
  };

  const handleGenerate = async (style: AudioAdStyleId | 'all') => {
    setBusyStyle(style);
    setFeedback(null);
    try {
      const res = await fetch('/api/ads/audio/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ style }),
      });
      const data = (await res.json()) as {
        error?: string;
        results?: Array<{ id: AudioAdStyleId; ok: boolean; error?: string }>;
      };

      await refreshSpotsAndCache();

      if (!res.ok && !data.results) {
        setFeedback({ kind: 'err', text: data.error || 'Échec de la génération audio.' });
        return;
      }

      const failed = (data.results || []).filter((r) => !r.ok);
      const succeeded = (data.results || []).filter((r) => r.ok);

      if (failed.length === 0 && succeeded.length > 0) {
        setFeedback({
          kind: 'ok',
          text:
            style === 'all'
              ? 'Les 3 spots audio Pyramide (20s) ont été générés et mis en cache hors-ligne.'
              : 'Spot audio généré (20s MP3) et prêt hors-ligne.',
        });
      } else {
        const firstErr = failed[0]?.error || data.error || 'Erreur lors de la génération.';
        setFeedback({
          kind: 'err',
          text:
            succeeded.length > 0
              ? `${succeeded.length} spot(s) généré(s), ${failed.length} erreur(s) : ${firstErr}`
              : firstErr,
        });
      }
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Erreur réseau pendant la génération.',
      });
    } finally {
      setBusyStyle(null);
    }
  };

  const handleDeleteSpot = async (styleId: string, label: string) => {
    setDeletingId(styleId);
    setFeedback(null);
    try {
      const ok = await deleteSpot(styleId);
      setConfirmDeleteId(null);
      if (ok) {
        setFeedback({
          kind: 'ok',
          text: `${label} a été supprimé du serveur et du cache hors-ligne.`,
        });
      } else {
        setFeedback({
          kind: 'err',
          text: `Impossible de supprimer ${label}.`,
        });
      }
    } finally {
      setDeletingId(null);
    }
  };

  const readyCount = spots.filter((s) => s.ready).length;

  return (
    <section className="rounded-2xl border border-emerald-500/35 bg-gradient-to-br from-stone-950 via-stone-900 to-stone-950 text-white p-6 space-y-6">
      {/* Shareable January 2027 3D launch audio ad link card */}
      <div className="rounded-2xl border border-amber-500/40 bg-stone-950/90 overflow-hidden grid grid-cols-1 md:grid-cols-12">
        <div className="md:col-span-5 aspect-[16/9] md:aspect-auto bg-stone-900 overflow-hidden">
          <img
            src={launch3dAbidjan}
            alt="Scène 3D lancement Pyramide Janvier 2027"
            className="w-full h-full object-cover"
          />
        </div>
        <div className="md:col-span-7 p-5 flex flex-col justify-center gap-3">
          <div className="space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
              Lien publicitaire · Lancement Janvier 2027 (Scènes 3D &amp; Audio)
            </p>
            <h3 className="text-base sm:text-lg font-bold text-white">
              Publicité audio avec personnages et décor 3D
            </h3>
            <p className="text-xs text-stone-300 leading-relaxed">
              Partagez ce lien direct sur WhatsApp, Facebook, Instagram ou TikTok pour faire écouter le spot officiel de lancement de janvier 2027 avec visuels 3D propres sans texte sur les images.
            </p>
          </div>
          <p className="font-mono text-[11px] text-amber-300 bg-black/50 border border-stone-800 rounded-lg px-3 py-2 break-all">
            {launchAudioShareUrl}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleCopyLaunchLink()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors"
            >
              {copiedLaunchLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedLaunchLink ? 'Lien copié !' : 'Copier le lien 3D 2027'}</span>
            </button>
            <a
              href="#pub-audio-2027"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-600 hover:border-amber-400 text-white text-xs font-semibold transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Ouvrir la page pub 3D</span>
            </a>
          </div>
        </div>
      </div>

      {/* Studio Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-stone-800 pb-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 text-xs font-bold">
            <Volume2 className="w-3.5 h-3.5" />
            <span>Rotation automatique · 20s obligatoires après 3 lectures (Galerie PY &amp; Boutique)</span>
          </div>
          <h3 className="text-lg font-bold flex items-center gap-2">
            <Megaphone className="w-5 h-5 text-[#FF6600]" />
            <span>Gestion des Publicités Audio Pyramide</span>
          </h3>
          <p className="text-xs text-stone-300 max-w-2xl">
            Spots de 20 secondes diffusés en ligne et hors-ligne avec visuels des rubriques Pyramide.
            Tarifs Pass PUB annoncés : <strong>25 F / 7j · 50 F / 20j · 75 F / 30j</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <span className="px-3 py-1.5 rounded-xl bg-stone-800 border border-stone-700 text-xs font-mono">
            {readyCount}/3 actifs
          </span>
          <button
            type="button"
            disabled={busyStyle !== null}
            onClick={() => void handleGenerate('all')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-bold hover:bg-[#e55c00] disabled:opacity-60 transition-colors"
          >
            {busyStyle === 'all' ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Génération des 3 spots...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Générer les 3 spots (20s)</span>
              </>
            )}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-start gap-2.5 ${
            feedback.kind === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
              : 'border-red-500/40 bg-red-500/10 text-red-200'
          }`}
        >
          {feedback.kind === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {spots.map((spot, idx) => {
          const isCached = cachedIds.includes(spot.id);
          const isBusy = busyStyle === spot.id || busyStyle === 'all';
          const isDeleting = deletingId === spot.id;
          const neutralLabel = `Publicité Audio #${idx + 1}`;
          const visualSrc = SPOT_VISUALS[idx % SPOT_VISUALS.length];

          return (
            <article
              key={spot.id}
              className="rounded-2xl border border-stone-800 bg-stone-950/80 overflow-hidden flex flex-col justify-between"
            >
              {/* Pure artwork without any overlaid text or genre headers */}
              <div className="w-full aspect-square bg-stone-900 overflow-hidden">
                <img
                  src={visualSrc}
                  alt={neutralLabel}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-extrabold text-white">{neutralLabel} · 20s</span>
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                        spot.ready
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : 'bg-stone-800 text-stone-400 border border-stone-700'
                      }`}
                    >
                      {spot.ready ? (isCached ? 'Prêt + Hors-ligne' : 'Prêt serveur') : 'Non généré'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-400 font-mono">
                    {spot.ready ? `MP3 stéréo · ${formatBytes(spot.sizeBytes)}` : 'En attente de génération'}
                  </p>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-stone-800">
                  {spot.ready && (
                    <audio
                      controls
                      preload="metadata"
                      src={`${spot.audioUrl}${spot.version ? `?v=${spot.version}` : ''}`}
                      className="w-full h-9"
                    />
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busyStyle !== null || isDeleting}
                      onClick={() => void handleGenerate(spot.id)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-stone-700 bg-stone-900 hover:border-[#FF6600] text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {isBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <RefreshCw className="w-3.5 h-3.5" />
                      )}
                      <span>{spot.ready ? 'Régénérer' : 'Générer'}</span>
                    </button>
                    {spot.ready && (
                      <a
                        href={`${spot.downloadUrl}${spot.version ? `?v=${spot.version}` : ''}`}
                        download={`Pyramide_Pub_20s_${idx + 1}.mp3`}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-300 text-xs font-semibold hover:bg-emerald-600/30"
                        title="Télécharger MP3"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>MP3</span>
                      </a>
                    )}
                    {spot.ready && confirmDeleteId !== spot.id && (
                      <button
                        type="button"
                        disabled={isDeleting || busyStyle !== null}
                        onClick={() => setConfirmDeleteId(spot.id)}
                        className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-red-500/40 bg-red-500/10 text-red-300 text-xs font-semibold hover:bg-red-500/20 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Supprimer</span>
                      </button>
                    )}
                  </div>

                  {spot.ready && confirmDeleteId === spot.id && (
                    <div className="rounded-xl border border-red-500/50 bg-red-950/40 p-2.5 flex items-center justify-between gap-2 text-[11px]">
                      <span className="text-red-200 font-semibold">Supprimer ?</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void handleDeleteSpot(spot.id, neutralLabel)}
                          className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold disabled:opacity-50"
                        >
                          {isDeleting ? '...' : 'Confirmer'}
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2.5 py-1 rounded-lg border border-stone-600 text-stone-300 hover:bg-stone-800"
                        >
                          Annuler
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};
