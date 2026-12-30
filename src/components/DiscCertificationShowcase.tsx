import React, { useEffect, useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Award, Disc3, Eye, Lock, Sparkles, TrendingUp } from 'lucide-react';
import { db } from '../lib/firebase';
import type { DiscCertificationRecord } from '../types/pyramide';
import { DISC_CERTIFICATION_TIERS } from '../shared/pyramideLogic';
import { Disc3DMedallion } from './Pyramide3DBadges';

interface DiscCertificationShowcaseProps {
  artistId?: string;
  compact?: boolean;
  refreshKey?: number;
  initialRecords?: DiscCertificationRecord[];
}

function getTierMeta(tier: DiscCertificationRecord['tier']) {
  return (
    DISC_CERTIFICATION_TIERS.find((t) => t.id === tier) ?? DISC_CERTIFICATION_TIERS[0]
  );
}

function getTierWeight(tier: DiscCertificationRecord['tier']): number {
  if (tier === 'diamant') return 3;
  if (tier === 'platine') return 2;
  return 1;
}

export const DiscCertificationShowcase: React.FC<DiscCertificationShowcaseProps> = ({
  artistId,
  compact = false,
  refreshKey = 0,
  initialRecords,
}) => {
  const [records, setRecords] = useState<DiscCertificationRecord[]>(initialRecords ?? []);
  const [loading, setLoading] = useState<boolean>(!initialRecords);

  useEffect(() => {
    if (initialRecords) {
      const filtered = artistId
        ? initialRecords.filter((r) => r.artistId === artistId)
        : initialRecords;
      setRecords(
        [...filtered].sort((a, b) => getTierWeight(b.tier) - getTierWeight(a.tier))
      );
      setLoading(false);
      return;
    }

    let cancelled = false;
    const load = async () => {
      setLoading(true);
      try {
        const q = artistId
          ? query(
              collection(db, 'discCertifications'),
              where('artistId', '==', artistId),
              limit(30)
            )
          : query(collection(db, 'discCertifications'), limit(50));
        const snap = await getDocs(q);
        if (cancelled) return;
        const rows = snap.docs
          .map((d) => ({ ...(d.data() as Omit<DiscCertificationRecord, 'id'>), id: d.id }))
          .sort((a, b) => getTierWeight(b.tier) - getTierWeight(a.tier));
        setRecords(rows);
      } catch {
        if (!cancelled) setRecords([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [artistId, refreshKey, initialRecords]);

  if (compact) {
    if (loading || records.length === 0) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        {records.slice(0, 4).map((rec) => {
          const meta = getTierMeta(rec.tier);
          return (
            <span
              key={rec.id}
              title={`${meta.label} — ${rec.projectTitle} (${rec.streamsAtAward.toLocaleString('fr-FR')} streams)`}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
            >
              <Disc3DMedallion tier={rec.tier} size={18} />
              <span>{meta.label}</span>
              {records.length === 1 && (
                <span className="max-w-[110px] truncate opacity-80">· {rec.projectTitle}</span>
              )}
            </span>
          );
        })}
        {records.length > 4 && (
          <span className="inline-flex items-center rounded-full border border-orange-500/30 bg-orange-500/10 px-2 py-0.5 text-[10px] font-bold text-orange-600 dark:text-orange-300">
            +{records.length - 4} disc{records.length - 4 > 1 ? 's' : ''}
          </span>
        )}
      </div>
    );
  }

  return (
    <section className="rounded-3xl border border-amber-500/30 bg-gradient-to-br from-amber-500/10 via-white/95 to-orange-500/10 p-5 shadow-lg dark:from-[#1f1610] dark:via-[#15110e] dark:to-[#12161f]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-[11px] font-bold text-amber-800 dark:text-amber-200">
            <Award className="h-3.5 w-3.5" />
            Vitrine officielle - Certification Disc sur Pyramide bLOOd
          </div>
          <h3 className="mt-2 text-lg font-extrabold text-neutral-900 dark:text-white">
            Discs certifiés Or, Platine &amp; Diamant
          </h3>
          <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-300">
            Vitrine honorifique uniquement — Pyramide bLOOd met en valeur l’exploit artistique de chaque projet (Or, Platine &amp; Diamant).
          </p>
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-full border border-neutral-300 bg-white/80 px-3 py-1.5 text-[11px] font-semibold text-neutral-700 dark:border-white/15 dark:bg-white/5 dark:text-neutral-200">
          <Lock className="h-3.5 w-3.5 text-amber-500" />
          <Eye className="h-3.5 w-3.5 text-neutral-400" />
          Vitrine en lecture seule
        </span>
      </div>

      {/* Paliers officiels avec Disques 3D */}
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        {DISC_CERTIFICATION_TIERS.map((tier) => (
          <div
            key={tier.id}
            className="flex items-center gap-3 rounded-2xl border border-neutral-200/80 bg-white/85 p-3.5 shadow-sm dark:border-white/10 dark:bg-black/30"
          >
            <Disc3DMedallion tier={tier.id} size={48} />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-neutral-900 dark:text-white">{tier.label}</p>
              <p className="mt-0.5 text-[11px] text-neutral-600 dark:text-neutral-300">
                {tier.minStreams.toLocaleString('fr-FR')} streams · {tier.minSales.toLocaleString('fr-FR')} ventes
              </p>
            </div>
          </div>
        ))}
      </div>

      {/* Liste des distinctions */}
      <div className="mt-4">
        {loading ? (
          <div className="rounded-2xl border border-dashed border-neutral-300 bg-white/50 p-6 text-center text-xs text-neutral-500 dark:border-white/15 dark:bg-white/5 dark:text-neutral-400">
            Chargement de la vitrine des certifications…
          </div>
        ) : records.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-amber-400/40 bg-white/60 p-6 text-center dark:bg-black/20">
            <Disc3 className="mx-auto h-8 w-8 text-amber-500/80" />
            <p className="mt-2 text-sm font-bold text-neutral-800 dark:text-neutral-100">
              La vitrine attend ses premiers Discs certifiés
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              Dès qu’un projet atteint les paliers Pyramide et est validé par PY bLOOd, sa distinction honorifique apparaît ici publiquement (sans récompense financière ni matérielle).
            </p>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {records.map((rec) => {
              const meta = getTierMeta(rec.tier);
              return (
                <article
                  key={rec.id}
                  className="group relative overflow-hidden rounded-2xl border border-neutral-200 bg-white p-3.5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-white/10 dark:bg-[#191512]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                    >
                      <Disc3DMedallion tier={rec.tier} size={22} />
                      <span>{meta.label}</span>
                    </span>
                    <Sparkles className="h-3.5 w-3.5 text-amber-400 opacity-80" />
                  </div>
                  <h4 className="mt-2 truncate text-sm font-extrabold text-neutral-900 dark:text-white">
                    {rec.projectTitle}
                  </h4>
                  <p className="truncate text-xs font-semibold text-orange-600 dark:text-orange-300">
                    {rec.artistName}
                  </p>
                  <div className="mt-2.5 flex items-center gap-3 text-[11px] text-neutral-600 dark:text-neutral-300">
                    <span className="inline-flex items-center gap-1">
                      <TrendingUp className="h-3 w-3 text-emerald-500" />
                      {rec.streamsAtAward.toLocaleString('fr-FR')} streams
                    </span>
                    <span>{rec.salesAtAward.toLocaleString('fr-FR')} ventes</span>
                  </div>
                  {rec.note && (
                    <p className="mt-2 line-clamp-2 border-t border-neutral-100 pt-2 text-[11px] italic text-neutral-500 dark:border-white/10 dark:text-neutral-400">
                      « {rec.note} »
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
