import React, { useEffect, useMemo, useRef, useState } from 'react';
import { collection, limit, onSnapshot, query } from 'firebase/firestore';
import {
  Activity,
  BadgeCheck,
  BarChart3,
  Coins,
  Disc3,
  Eye,
  Headphones,
  Heart,
  TrendingUp,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  formatZoneAmount,
  type DisplayCurrencyCode,
} from '../shared/pyramideLogic';
import type { ArtistPage, MusicalWork, TransactionRecord } from '../types/pyramide';

interface AdminRealtimeAnalyticsProps {
  isSuperAdmin: boolean;
  displayCurrency: DisplayCurrencyCode;
}

type ChartMetricMode = 'revenue_split' | 'streams_sales' | 'total_volume';

interface ArtistAnalyticsRow {
  artistId: string;
  stageName: string;
  genre: string;
  country: string;
  isCertified: boolean;
  accentColor: string;
  streamsCount: number;
  viewsCount: number;
  likesCount: number;
  salesCount: number;
  followersCount: number;
  worksCount: number;
  grossWorkSalesFcfa: number;
  artistShareFcfa: number;
  productionShareFcfa: number;
  subscriptionRevenueFcfa: number;
  totalGeneratedFcfa: number;
}

export const AdminRealtimeAnalytics: React.FC<AdminRealtimeAnalyticsProps> = ({
  isSuperAdmin,
  displayCurrency,
}) => {
  const [artists, setArtists] = useState<ArtistPage[]>([]);
  const [works, setWorks] = useState<MusicalWork[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<Date | null>(null);

  const [chartMode, setChartMode] = useState<ChartMetricMode>('revenue_split');
  const [topLimit, setTopLimit] = useState<number>(8);
  const [selectedArtistId, setSelectedArtistId] = useState<string | null>(null);

  const baselineStreamsRef = useRef<number | null>(null);
  const baselineSalesRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isSuperAdmin) return;
    setLoading(true);
    let settledCount = 0;
    const markSettled = () => {
      settledCount += 1;
      if (settledCount >= 3) setLoading(false);
      setLastUpdatedAt(new Date());
    };

    const unsubArtists = onSnapshot(
      query(collection(db, 'artistPages'), limit(100)),
      (snap) => {
        setArtists(snap.docs.map((d) => ({ ...(d.data() as ArtistPage), id: d.id })));
        markSettled();
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'artistPages');
      }
    );

    const unsubWorks = onSnapshot(
      query(collection(db, 'works'), limit(100)),
      (snap) => {
        setWorks(snap.docs.map((d) => ({ ...(d.data() as MusicalWork), id: d.id })));
        markSettled();
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'works');
      }
    );

    const unsubTx = onSnapshot(
      query(collection(db, 'transactions'), limit(150)),
      (snap) => {
        setTransactions(
          snap.docs.map((d) => ({ ...(d.data() as TransactionRecord), id: d.id }))
        );
        markSettled();
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'transactions');
      }
    );

    return () => {
      unsubArtists();
      unsubWorks();
      unsubTx();
    };
  }, [isSuperAdmin]);

  const realtimeSummary = useMemo(() => {
    const artistTotalStreams = artists.reduce((s, a) => s + (a.streamsCount || 0), 0);
    const workTotalStreams = works.reduce((s, w) => s + (w.streamsCount || 0), 0);
    const totalStreams = Math.max(artistTotalStreams, workTotalStreams);

    const totalViews = artists.reduce((s, a) => s + (a.viewsCount || 0), 0);
    const totalLikes = artists.reduce((s, a) => s + (a.likesCount || 0), 0);
    const totalSales = artists.reduce((s, a) => s + (a.salesCount || 0), 0);

    if (
      (baselineStreamsRef.current === null || totalStreams < baselineStreamsRef.current) &&
      !loading
    ) {
      baselineStreamsRef.current = totalStreams;
    }
    if (
      (baselineSalesRef.current === null || totalSales < baselineSalesRef.current) &&
      !loading
    ) {
      baselineSalesRef.current = totalSales;
    }

    const sessionStreamDelta =
      baselineStreamsRef.current !== null ? Math.max(0, totalStreams - baselineStreamsRef.current) : 0;
    const sessionSalesDelta =
      baselineSalesRef.current !== null ? Math.max(0, totalSales - baselineSalesRef.current) : 0;

    const conversionRatePct = totalStreams > 0 ? (totalSales / totalStreams) * 100 : 0;

    return {
      totalStreams,
      totalViews,
      totalLikes,
      totalSales,
      sessionStreamDelta,
      sessionSalesDelta,
      conversionRatePct,
    };
  }, [artists, works, loading]);

  const artistRows = useMemo<ArtistAnalyticsRow[]>(() => {
    const map = new Map<string, ArtistAnalyticsRow>();

    for (const a of artists) {
      const safeAccent = /^#[0-9A-Fa-f]{6}$/.test(a.accentColor || '')
        ? (a.accentColor as string)
        : '#FF6600';
      map.set(a.id, {
        artistId: a.id,
        stageName: a.stageName,
        genre: a.genre,
        country: a.country,
        isCertified: Boolean(a.isCertified),
        accentColor: safeAccent,
        streamsCount: a.streamsCount || 0,
        viewsCount: a.viewsCount || 0,
        likesCount: a.likesCount || 0,
        salesCount: a.salesCount || 0,
        followersCount: a.followersCount || 0,
        worksCount: 0,
        grossWorkSalesFcfa: 0,
        artistShareFcfa: 0,
        productionShareFcfa: 0,
        subscriptionRevenueFcfa: 0,
        totalGeneratedFcfa: 0,
      });
    }

    const workStreamsByArtist = new Map<string, number>();
    for (const w of works) {
      const row = map.get(w.artistId);
      if (row) {
        row.worksCount += 1;
        workStreamsByArtist.set(
          w.artistId,
          (workStreamsByArtist.get(w.artistId) || 0) + (w.streamsCount || 0)
        );
      }
    }
    workStreamsByArtist.forEach((sumStreams, artistId) => {
      const row = map.get(artistId);
      if (row) {
        row.streamsCount = Math.max(row.streamsCount, sumStreams);
      }
    });

    for (const tx of transactions) {
      if (!tx.artistId) continue;
      let row = map.get(tx.artistId);
      if (!row) {
        row = {
          artistId: tx.artistId,
          stageName: tx.productionName || tx.artistId,
          genre: '—',
          country: '—',
          isCertified: false,
          accentColor: '#FF6600',
          streamsCount: 0,
          viewsCount: 0,
          likesCount: 0,
          salesCount: 0,
          followersCount: 0,
          worksCount: 0,
          grossWorkSalesFcfa: 0,
          artistShareFcfa: 0,
          productionShareFcfa: 0,
          subscriptionRevenueFcfa: 0,
          totalGeneratedFcfa: 0,
        };
        map.set(tx.artistId, row);
      }
      if (tx.txType === 'work_purchase') {
        row.grossWorkSalesFcfa += tx.grossAmountFcfa || 0;
        row.artistShareFcfa += tx.artistShareFcfa || 0;
        row.productionShareFcfa += tx.productionShareFcfa || 0;
      } else if (tx.txType === 'artist_subscription') {
        row.subscriptionRevenueFcfa += tx.grossAmountFcfa || 0;
      }
    }

    const list = Array.from(map.values()).map((r) => ({
      ...r,
      totalGeneratedFcfa: r.grossWorkSalesFcfa + r.subscriptionRevenueFcfa,
    }));

    return list.sort((a, b) => {
      if (chartMode === 'streams_sales') {
        return b.streamsCount - a.streamsCount || b.salesCount - a.salesCount;
      }
      return b.totalGeneratedFcfa - a.totalGeneratedFcfa || b.streamsCount - a.streamsCount;
    });
  }, [artists, works, transactions, chartMode]);

  const totalArtistRevenueVolume = useMemo(
    () => artistRows.reduce((sum, r) => sum + r.grossWorkSalesFcfa, 0),
    [artistRows]
  );

  const totalArtistNetPayouts = useMemo(
    () => artistRows.reduce((sum, r) => sum + r.artistShareFcfa, 0),
    [artistRows]
  );

  const genreBreakdown = useMemo(() => {
    const genreMap = new Map<string, { genre: string; streams: number; worksCount: number }>();
    for (const a of artists) {
      const key = a.genre || 'Autre';
      const entry = genreMap.get(key) || { genre: key, streams: 0, worksCount: 0 };
      entry.streams += a.streamsCount || 0;
      genreMap.set(key, entry);
    }
    for (const w of works) {
      const key = w.genre || 'Autre';
      const entry = genreMap.get(key) || { genre: key, streams: 0, worksCount: 0 };
      entry.worksCount += 1;
      genreMap.set(key, entry);
    }
    const items = Array.from(genreMap.values()).sort(
      (a, b) => b.streams - a.streams || b.worksCount - a.worksCount
    );
    const maxStreams = Math.max(1, ...items.map((i) => i.streams));
    return { items: items.slice(0, 6), maxStreams };
  }, [artists, works]);

  const topStreamedWorks = useMemo(
    () =>
      [...works]
        .sort((a, b) => (b.streamsCount || 0) - (a.streamsCount || 0) || (b.salesCount || 0) - (a.salesCount || 0))
        .slice(0, 6),
    [works]
  );

  const chartArtists = useMemo(() => artistRows.slice(0, topLimit), [artistRows, topLimit]);

  const activeArtist = useMemo(
    () =>
      chartArtists.find((a) => a.artistId === selectedArtistId) ||
      chartArtists[0] ||
      null,
    [chartArtists, selectedArtistId]
  );

  const svgChartData = useMemo(() => {
    const width = 760;
    const height = 260;
    const padLeft = 72;
    const padRight = 20;
    const padTop = 22;
    const padBottom = 46;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const getValues = (row: ArtistAnalyticsRow): [number, number] => {
      if (chartMode === 'revenue_split') {
        return [row.artistShareFcfa, row.productionShareFcfa];
      }
      if (chartMode === 'streams_sales') {
        return [row.streamsCount, row.salesCount];
      }
      return [row.grossWorkSalesFcfa, row.subscriptionRevenueFcfa];
    };

    const rawMax = Math.max(
      1,
      ...chartArtists.flatMap((r) => {
        const [v1, v2] = getValues(r);
        return [v1, v2];
      })
    );
    const maxVal = rawMax <= 1 ? 10 : Math.ceil(rawMax * 1.15);

    return {
      width,
      height,
      padLeft,
      padRight,
      padTop,
      padBottom,
      plotW,
      plotH,
      maxVal,
      getValues,
    };
  }, [chartArtists, chartMode]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div
              key={i}
              className="h-24 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 animate-pulse"
            />
          ))}
        </div>
        <div className="h-72 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Real-time Listening Telemetry Header */}
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 dark:border-stone-800 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#FF6600]/15 text-[#FF6600] flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Statistiques d’écoute en temps réel
              </h3>
              <p className="text-xs text-stone-500">
                Flux synchronisé en direct · {artists.length} artistes · {works.length} œuvres ·{' '}
                {transactions.length} transactions analysées
              </p>
            </div>
          </div>

          <div className="text-xs text-stone-500 font-mono tabular-nums">
            {lastUpdatedAt
              ? `Synchronisé à ${lastUpdatedAt.toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                })}`
              : 'Flux en direct actif'}
          </div>
        </div>

        {/* 4 Live Listening KPIs */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Écoutes en direct</span>
              <Headphones className="w-4 h-4 text-[#FF6600]" />
            </div>
            <p className="text-2xl font-extrabold font-mono tabular-nums text-stone-900 dark:text-stone-100">
              {realtimeSummary.totalStreams.toLocaleString('fr-FR')}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-stone-500">
              {realtimeSummary.sessionStreamDelta > 0
                ? `+${realtimeSummary.sessionStreamDelta} cette session`
                : 'Flux Firestore temps réel'}
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Vues & Engagement</span>
              <Eye className="w-4 h-4 text-[#A67B5B]" />
            </div>
            <p className="text-2xl font-extrabold font-mono tabular-nums text-stone-900 dark:text-stone-100">
              {realtimeSummary.totalViews.toLocaleString('fr-FR')}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-stone-500 inline-flex items-center gap-1">
              <Heart className="w-3 h-3 text-[#FF6600]" />
              <span>{realtimeSummary.totalLikes.toLocaleString('fr-FR')} mentions j’aime</span>
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Conversion écoute → achat</span>
              <TrendingUp className="w-4 h-4 text-emerald-600" />
            </div>
            <p className="text-2xl font-extrabold font-mono tabular-nums text-stone-900 dark:text-stone-100">
              {realtimeSummary.conversionRatePct.toFixed(1)}%
            </p>
            <p className="text-[11px] font-mono tabular-nums text-stone-500">
              {realtimeSummary.totalSales.toLocaleString('fr-FR')} ventes
              {realtimeSummary.sessionSalesDelta > 0
                ? ` (+${realtimeSummary.sessionSalesDelta} live)`
                : ''}
            </p>
          </div>

          <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 space-y-1">
            <div className="flex items-center justify-between text-xs text-stone-500">
              <span>Volume ventes œuvres (Parts Artistes)</span>
              <Coins className="w-4 h-4 text-[#FF6600]" />
            </div>
            <p className="text-xl font-extrabold font-mono tabular-nums text-[#FF6600] truncate">
              {formatZoneAmount(totalArtistRevenueVolume, displayCurrency)}
            </p>
            <p className="text-[11px] font-mono tabular-nums text-stone-500 truncate">
              Net artistes : {formatZoneAmount(totalArtistNetPayouts, displayCurrency)}
            </p>
          </div>
        </div>

        {/* Genre Breakdown + Live Top Streamed Works */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2">
          <div className="lg:col-span-5 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Écoutes par genre musical
            </h4>
            {genreBreakdown.items.length === 0 ? (
              <p className="text-xs text-stone-500 py-4">Aucune écoute enregistrée par genre.</p>
            ) : (
              <div className="space-y-3">
                {genreBreakdown.items.map((g, i) => {
                  const pct = Math.max(4, Math.round((g.streams / genreBreakdown.maxStreams) * 100));
                  return (
                    <div key={g.genre} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-stone-800 dark:text-stone-200 truncate">
                          {g.genre}
                        </span>
                        <span className="font-mono tabular-nums text-stone-500">
                          {g.streams.toLocaleString('fr-FR')} écoutes · {g.worksCount} œuvres
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: i === 0 ? '#FF6600' : i === 1 ? '#A67B5B' : '#78716C',
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wide text-stone-500">
              Œuvres les plus écoutées en temps réel
            </h4>
            {topStreamedWorks.length === 0 ? (
              <p className="text-xs text-stone-500 py-4">Aucune œuvre musicale publiée.</p>
            ) : (
              <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl overflow-hidden bg-stone-50 dark:bg-stone-950">
                {topStreamedWorks.map((w, idx) => (
                  <div
                    key={w.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono tabular-nums font-bold text-[#FF6600] w-5 shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <Disc3 className="w-4 h-4 text-stone-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {w.title}
                        </p>
                        <p className="text-[11px] text-stone-500 truncate">
                          {w.artistName} · {w.workType.toUpperCase()} · {w.genre}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums">
                      <span className="text-stone-700 dark:text-stone-200">
                        {(w.streamsCount || 0).toLocaleString('fr-FR')} éc.
                      </span>
                      <span className="text-[#A67B5B]">
                        {(w.salesCount || 0).toLocaleString('fr-FR')} v.
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Per-Artist Revenue Analysis Charts */}
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-stone-100 dark:border-stone-800 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#A67B5B]/15 text-[#A67B5B] flex items-center justify-center shrink-0">
              <BarChart3 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Graphiques d’analyse des revenus par artiste
              </h3>
              <p className="text-xs text-stone-500">
                Comparatif temps réel des parts Artistes, Productions &amp; ayants droit (Label &amp; Indépendant), abonnements et écoutes ({displayCurrency})
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'revenue_split', label: 'Artiste vs Prod & ayants droit' },
              { id: 'total_volume', label: 'Ventes vs Abonnements' },
              { id: 'streams_sales', label: 'Écoutes vs Ventes' },
            ].map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setChartMode(m.id as ChartMetricMode)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  chartMode === m.id
                    ? 'bg-[#FF6600] text-white'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                }`}
              >
                {m.label}
              </button>
            ))}

            <select
              aria-label="Nombre d'artistes dans le graphique"
              value={topLimit}
              onChange={(e) => setTopLimit(Number(e.target.value))}
              className="rounded-xl border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-2.5 py-1.5 text-xs font-semibold"
            >
              <option value={6}>Top 6</option>
              <option value={8}>Top 8</option>
              <option value={12}>Top 12</option>
            </select>
          </div>
        </div>

        {chartArtists.length === 0 ? (
          <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 p-8 text-center text-xs text-stone-500">
            Aucun artiste ou transaction financière enregistré pour le moment.
          </div>
        ) : (
          <>
            {/* Interactive SVG Grouped Bar Chart */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-4">
                  <span className="inline-flex items-center gap-1.5 text-stone-700 dark:text-stone-200 font-medium">
                    <span className="w-3 h-3 rounded-sm bg-[#FF6600] inline-block" />
                    {chartMode === 'revenue_split'
                      ? 'Part nette Artiste'
                      : chartMode === 'streams_sales'
                      ? 'Écoutes streaming'
                      : 'Volume brut ventes œuvres'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-stone-700 dark:text-stone-200 font-medium">
                    <span className="w-3 h-3 rounded-sm bg-[#A67B5B] inline-block" />
                    {chartMode === 'revenue_split'
                      ? 'Part Prod. & ayants droit'
                      : chartMode === 'streams_sales'
                      ? 'Ventes d’œuvres'
                      : 'Abonnements Page Artiste'}
                  </span>
                </div>
                <span className="text-[11px] text-stone-500">
                  Cliquez ou survolez une colonne pour inspecter l’artiste
                </span>
              </div>

              <div className="w-full overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-3">
                <svg
                  viewBox={`0 0 ${svgChartData.width} ${svgChartData.height}`}
                  className="w-full min-w-[540px] h-64 select-none"
                  role="img"
                  aria-label="Graphique des revenus et écoutes par artiste"
                >
                  {/* Horizontal Gridlines & Y-Axis Ticks */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = svgChartData.padTop + svgChartData.plotH * (1 - ratio);
                    const tickVal = Math.round(svgChartData.maxVal * ratio);
                    const label =
                      chartMode === 'streams_sales'
                        ? tickVal.toLocaleString('fr-FR')
                        : formatZoneAmount(tickVal, displayCurrency, { compact: true });
                    return (
                      <g key={ratio}>
                        <line
                          x1={svgChartData.padLeft}
                          y1={y}
                          x2={svgChartData.width - svgChartData.padRight}
                          y2={y}
                          stroke="currentColor"
                          strokeOpacity={0.12}
                          strokeDasharray={ratio === 0 ? undefined : '4 4'}
                        />
                        <text
                          x={svgChartData.padLeft - 8}
                          y={y + 4}
                          textAnchor="end"
                          className="fill-stone-500 text-[10px] font-mono"
                        >
                          {label}
                        </text>
                      </g>
                    );
                  })}

                  {/* Artist Grouped Bars */}
                  {chartArtists.map((artist, idx) => {
                    const slotW = svgChartData.plotW / chartArtists.length;
                    const groupCenter = svgChartData.padLeft + slotW * (idx + 0.5);
                    const barW = Math.min(22, Math.max(10, slotW * 0.28));
                    const gap = 4;

                    const [v1, v2] = svgChartData.getValues(artist);
                    const h1 = Math.max(v1 > 0 ? 4 : 0, (v1 / svgChartData.maxVal) * svgChartData.plotH);
                    const h2 = Math.max(v2 > 0 ? 4 : 0, (v2 / svgChartData.maxVal) * svgChartData.plotH);

                    const baseY = svgChartData.padTop + svgChartData.plotH;
                    const isSelected = activeArtist?.artistId === artist.artistId;
                    const shortName =
                      artist.stageName.length > 11
                        ? `${artist.stageName.slice(0, 10)}…`
                        : artist.stageName;

                    return (
                      <g
                        key={artist.artistId}
                        onClick={() => setSelectedArtistId(artist.artistId)}
                        onMouseEnter={() => setSelectedArtistId(artist.artistId)}
                        className="cursor-pointer"
                      >
                        {isSelected && (
                          <rect
                            x={groupCenter - slotW * 0.44}
                            y={svgChartData.padTop - 4}
                            width={slotW * 0.88}
                            height={svgChartData.plotH + 8}
                            rx={8}
                            fill={artist.accentColor}
                            fillOpacity={0.08}
                          />
                        )}
                        <rect
                          x={groupCenter - barW - gap / 2}
                          y={baseY - h1}
                          width={barW}
                          height={h1}
                          rx={4}
                          fill={artist.accentColor}
                          fillOpacity={isSelected ? 1 : 0.88}
                        />
                        <rect
                          x={groupCenter + gap / 2}
                          y={baseY - h2}
                          width={barW}
                          height={h2}
                          rx={4}
                          fill="#A67B5B"
                          fillOpacity={isSelected ? 1 : 0.82}
                        />
                        <text
                          x={groupCenter}
                          y={baseY + 18}
                          textAnchor="middle"
                          className={`text-[10px] ${
                            isSelected
                              ? 'fill-stone-900 dark:fill-white font-bold'
                              : 'fill-stone-500'
                          }`}
                        >
                          {shortName}
                        </text>
                        <text
                          x={groupCenter}
                          y={baseY + 32}
                          textAnchor="middle"
                          className="fill-stone-400 text-[9px] font-mono"
                        >
                          {artist.country.slice(0, 8)}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Selected Artist Financial Inspector */}
            {activeArtist && (
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className="w-3.5 h-10 rounded-full shrink-0"
                    style={{ backgroundColor: activeArtist.accentColor }}
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                        {activeArtist.stageName}
                      </h4>
                      {activeArtist.isCertified && (
                        <BadgeCheck className="w-4 h-4 text-[#FF6600] shrink-0" />
                      )}
                    </div>
                    <p className="text-xs text-stone-500 truncate">
                      {activeArtist.genre} · {activeArtist.country} ·{' '}
                      <span className="font-mono tabular-nums">{activeArtist.worksCount}</span> œuvres ·{' '}
                      <span className="font-mono tabular-nums">{activeArtist.followersCount}</span> abonnés
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div>
                    <p className="text-[11px] text-stone-500">Part Artiste</p>
                    <p className="font-bold font-mono tabular-nums text-[#FF6600]">
                      {formatZoneAmount(activeArtist.artistShareFcfa, displayCurrency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-stone-500">Prod. &amp; ayants droit</p>
                    <p className="font-bold font-mono tabular-nums text-[#A67B5B]">
                      {formatZoneAmount(activeArtist.productionShareFcfa, displayCurrency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-stone-500">Abonnements Page</p>
                    <p className="font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100">
                      {formatZoneAmount(activeArtist.subscriptionRevenueFcfa, displayCurrency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-stone-500">Écoutes / Ventes</p>
                    <p className="font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100">
                      {activeArtist.streamsCount.toLocaleString('fr-FR')} / {activeArtist.salesCount.toLocaleString('fr-FR')}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Complete Per-Artist Revenue Table */}
            <div className="overflow-x-auto rounded-xl border border-stone-200 dark:border-stone-800">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 text-stone-500">
                    <th className="py-3 px-4 font-semibold">Artiste</th>
                    <th className="py-3 px-3 font-semibold text-right">Écoutes</th>
                    <th className="py-3 px-3 font-semibold text-right">Ventes</th>
                    <th className="py-3 px-3 font-semibold text-right">Brut Œuvres</th>
                    <th className="py-3 px-3 font-semibold text-right">Part Artiste</th>
                    <th className="py-3 px-3 font-semibold text-right">Prod. &amp; ayants droit</th>
                    <th className="py-3 px-4 font-semibold text-right">Abonnements</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {artistRows.map((row) => (
                    <tr
                      key={row.artistId}
                      onClick={() => setSelectedArtistId(row.artistId)}
                      className={`cursor-pointer transition-colors hover:bg-stone-50 dark:hover:bg-stone-950 ${
                        activeArtist?.artistId === row.artistId
                          ? 'bg-stone-50 dark:bg-stone-950/70'
                          : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-2.5 h-2.5 rounded-sm shrink-0"
                            style={{ backgroundColor: row.accentColor }}
                          />
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {row.stageName}
                          </span>
                          {row.isCertified && (
                            <BadgeCheck className="w-3.5 h-3.5 text-[#FF6600] shrink-0" />
                          )}
                        </div>
                        <p className="text-[11px] text-stone-500 pl-4">
                          {row.genre} · {row.country}
                        </p>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {row.streamsCount.toLocaleString('fr-FR')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {row.salesCount.toLocaleString('fr-FR')}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        {formatZoneAmount(row.grossWorkSalesFcfa, displayCurrency)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#FF6600]">
                        {formatZoneAmount(row.artistShareFcfa, displayCurrency)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A67B5B]">
                        {formatZoneAmount(row.productionShareFcfa, displayCurrency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatZoneAmount(row.subscriptionRevenueFcfa, displayCurrency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
