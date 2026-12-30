import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  Award,
  BadgeCheck,
  BarChart3,
  Bot,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  MessageSquarePlus,
  Send,
  Star,
  Trophy,
  Users,
  Wallet,
} from 'lucide-react';
import { db, formatShortDate, handleFirestoreError, OperationType, toDateMs } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import {
  ADMIN_DISPLAY_NAME,
  OPERATOR_LABELS,
  SUBSCRIPTION_PLANS,
  SUPERFAN_DISCOUNT_PERCENT,
  SUPERFAN_DURATION_DAYS,
  computeArtistRankingScore,
  formatZoneAmount,
  getDefaultCurrencyForCountry,
  sanitizeId,
} from '../shared/pyramideLogic';
import type {
  ArtistPage,
  MusicalWork,
  OrganizerPage,
  PageFanRecord,
  SupportRequest,
  SupportRequestCategory,
  SupportRequestStatus,
  TransactionRecord,
} from '../types/pyramide';
import { PyramideAssistantPanel } from './PyramideAssistantPanel';

interface PageDashboardPanelProps {
  activeSection: 'artist' | 'organizer';
  activeArtist: ArtistPage | null;
  activeOrganizer: OrganizerPage | null;
  myWorks: MusicalWork[];
  myPostsCount: number;
  myStoriesCount: number;
  myAnnouncementsCount: number;
  onGoToManage: () => void;
}

type DashboardSubTab = 'overview' | 'transactions' | 'fans_charts' | 'claims' | 'assistant';

const CATEGORY_LABELS: Record<SupportRequestCategory, string> = {
  reclamation: 'Réclamation officielle',
  demande: 'Demande générale',
  paiement: 'Paiement & Répartition',
  certification: 'Badge Certification',
  technique: 'Support technique',
  retour_test: 'Retour test pré-lancement',
};

const STATUS_LABELS: Record<SupportRequestStatus, string> = {
  open: 'Ouverte',
  in_review: 'En cours d’examen',
  resolved: 'Résolue',
  closed: 'Clôturée',
};

export const PageDashboardPanel: React.FC<PageDashboardPanelProps> = ({
  activeSection,
  activeArtist,
  activeOrganizer,
  myWorks,
  myPostsCount,
  myStoriesCount,
  myAnnouncementsCount,
  onGoToManage,
}) => {
  const { firebaseUser, platformConfig, displayCurrency, isManualCurrency } = useAuth();
  const isPreLaunch = platformConfig.preLaunchMode !== false;
  const pageCountry = activeSection === 'artist' ? activeArtist?.country : activeOrganizer?.country;
  const pageCurrency = isManualCurrency
    ? displayCurrency
    : pageCountry
      ? getDefaultCurrencyForCountry(pageCountry)
      : displayCurrency;

  const [subTab, setSubTab] = useState<DashboardSubTab>('overview');
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [showAllTransactions, setShowAllTransactions] = useState(false);
  const [fans, setFans] = useState<PageFanRecord[]>([]);
  const [certifyingFanUid, setCertifyingFanUid] = useState<string | null>(null);
  const [approvedArtists, setApprovedArtists] = useState<ArtistPage[]>([]);
  const [supportRequests, setSupportRequests] = useState<SupportRequest[]>([]);
  const [loading, setLoading] = useState(true);

  // Claim / Request form to PY bLOOd
  const [category, setCategory] = useState<SupportRequestCategory>('demande');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentPageName =
    activeSection === 'artist'
      ? activeArtist?.stageName || 'Page Artiste'
      : activeOrganizer?.organizationName || 'Page Organisateur / Société';

  const currentPageId =
    activeSection === 'artist' ? activeArtist?.id || '' : activeOrganizer?.id || '';

  const loadDashboardData = useCallback(async () => {
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch)) return;
    setLoading(true);
    const uid = firebaseUser.uid;
    try {
      const [artistTxSnap, buyerTxSnap, approvedSnap, reqSnap] = await Promise.all([
        getDocs(query(collection(db, 'transactions'), where('artistOwnerId', '==', uid), limit(100))),
        getDocs(query(collection(db, 'transactions'), where('buyerUid', '==', uid), limit(100))),
        getDocs(
          query(
            collection(db, 'artistPages'),
            where('eligibilityStatus', '==', 'approved'),
            limit(100)
          )
        ),
        getDocs(query(collection(db, 'supportRequests'), where('ownerId', '==', uid), limit(50))),
      ]);

      const txMap = new Map<string, TransactionRecord>();
      artistTxSnap.docs.forEach((d) =>
        txMap.set(d.id, { ...(d.data() as TransactionRecord), id: d.id })
      );
      buyerTxSnap.docs.forEach((d) => {
        const tx = { ...(d.data() as TransactionRecord), id: d.id };
        if (
          tx.txType === 'artist_subscription' ||
          tx.txType === 'organizer_subscription' ||
          tx.artistOwnerId === uid
        ) {
          txMap.set(d.id, tx);
        }
      });
      setTransactions(
        Array.from(txMap.values()).sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt))
      );

      setApprovedArtists(
        approvedSnap.docs.map((d) => ({ ...(d.data() as ArtistPage), id: d.id }))
      );

      setSupportRequests(
        reqSnap.docs
          .map((d) => ({ ...(d.data() as SupportRequest), id: d.id }))
          .sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt))
      );

      if (activeArtist) {
        const fansSnap = await getDocs(
          query(collection(db, 'artistPages', activeArtist.id, 'fans'), limit(100))
        );
        setFans(
          fansSnap.docs
            .map((d) => d.data() as PageFanRecord)
            .sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt))
        );
      } else {
        setFans([]);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'pageDashboard');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, activeArtist, isPreLaunch]);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const artistRevenueStats = useMemo(() => {
    const workTxs = transactions.filter((t) => t.txType === 'work_purchase');
    const totalGross = workTxs.reduce((sum, t) => sum + (t.grossAmountFcfa || 0), 0);
    const totalArtistShare = workTxs.reduce((sum, t) => sum + (t.artistShareFcfa || 0), 0);
    const totalProductionShare = workTxs.reduce((sum, t) => sum + (t.productionShareFcfa || 0), 0);
    const subscriptionTxs = transactions.filter(
      (t) => t.txType === 'artist_subscription' || t.txType === 'organizer_subscription'
    );
    const totalSubPaid = subscriptionTxs.reduce((sum, t) => sum + (t.grossAmountFcfa || 0), 0);
    return {
      workTxs,
      subscriptionTxs,
      totalGross,
      totalArtistShare,
      totalProductionShare,
      totalSubPaid,
    };
  }, [transactions]);

  const rankingInfo = useMemo(() => {
    if (!activeArtist) return null;
    const sortedGlobal = [...approvedArtists]
      .map((a) => ({ ...a, score: computeArtistRankingScore(a) }))
      .sort((a, b) => b.score - a.score);
    const globalIndex = sortedGlobal.findIndex((a) => a.id === activeArtist.id);

    const countryArtists = sortedGlobal.filter((a) => a.country === activeArtist.country);
    const countryIndex = countryArtists.findIndex((a) => a.id === activeArtist.id);

    return {
      myScore: computeArtistRankingScore(activeArtist),
      globalRank: globalIndex >= 0 ? globalIndex + 1 : null,
      totalGlobal: sortedGlobal.length,
      countryRank: countryIndex >= 0 ? countryIndex + 1 : null,
      totalCountry: countryArtists.length,
      topGlobal: sortedGlobal.slice(0, 10),
    };
  }, [activeArtist, approvedArtists]);

  const fansByCountry = useMemo(() => {
    const counts: Record<string, number> = {};
    fans.forEach((f) => {
      counts[f.country] = (counts[f.country] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]);
  }, [fans]);

  const handleSubmitSupportRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !currentPageId) return;
    setErrorMsg(null);
    setFeedbackMsg(null);

    if (subject.trim().length < 2 || message.trim().length < 5) {
      setErrorMsg('Renseignez un objet et un message détaillé (au moins 5 caractères).');
      return;
    }

    setSubmitting(true);
    const reqId = sanitizeId(`req_${Date.now()}_${firebaseUser.uid.slice(0, 6)}`);
    try {
      await setDoc(doc(db, 'supportRequests', reqId), {
        id: reqId,
        ownerId: firebaseUser.uid,
        pageId: currentPageId,
        pageType: activeSection,
        pageName: currentPageName.slice(0, 120),
        category,
        subject: subject.trim().slice(0, 160),
        message: message.trim().slice(0, 2500),
        status: 'open',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSubject('');
      setMessage('');
      setFeedbackMsg(`Votre demande a été transmise à ${ADMIN_DISPLAY_NAME}.`);
      await loadDashboardData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `supportRequests/${reqId}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleSuperfan = async (fan: PageFanRecord) => {
    if (!activeArtist || !firebaseUser) return;
    setCertifyingFanUid(fan.fanUid);
    const fanRef = doc(db, 'artistPages', activeArtist.id, 'fans', fan.fanUid);
    const badgeRef = doc(db, 'users', fan.fanUid, 'superfanBadges', activeArtist.id);

    const isCurrentlyActive = Boolean(
      fan.superfanCertified &&
        (!fan.superfanExpiresAt || Date.parse(fan.superfanExpiresAt) > Date.now())
    );

    try {
      if (isCurrentlyActive) {
        await Promise.all([
          setDoc(
            fanRef,
            {
              superfanCertified: false,
              superfanExpiresAt: null,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          ),
          deleteDoc(badgeRef).catch(() => {}),
        ]);
      } else {
        const nowIso = new Date().toISOString();
        const expiresIso = new Date(
          Date.now() + SUPERFAN_DURATION_DAYS * 86400 * 1000
        ).toISOString();
        await Promise.all([
          setDoc(
            fanRef,
            {
              superfanCertified: true,
              superfanCertifiedAt: nowIso,
              superfanExpiresAt: expiresIso,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          ),
          setDoc(badgeRef, {
            artistId: activeArtist.id,
            artistName: activeArtist.stageName,
            fanUid: fan.fanUid,
            discountPercent: SUPERFAN_DISCOUNT_PERCENT,
            certifiedAt: nowIso,
            expiresAt: expiresIso,
            updatedAt: serverTimestamp(),
          }),
        ]);
      }
      await loadDashboardData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `artistPages/${activeArtist.id}/fans/${fan.fanUid}`);
    } finally {
      setCertifyingFanUid(null);
    }
  };

  if (
    (activeSection === 'artist' && !activeArtist) ||
    (activeSection === 'organizer' && !activeOrganizer)
  ) {
    return (
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-8 text-center space-y-3">
        <BarChart3 className="w-9 h-9 text-[#A67B5B] mx-auto" />
        <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
          Aucune Page active pour ce profil
        </h3>
        <p className="text-xs text-stone-500 max-w-md mx-auto">
          Créez d’abord votre Page {activeSection === 'artist' ? 'Artiste' : 'Organisateur'} pour accéder à votre tableau de bord personnel, suivre vos transactions, classements et contacter {ADMIN_DISPLAY_NAME}.
        </p>
        <button
          type="button"
          onClick={onGoToManage}
          className="px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
        >
          Créer ma Page
        </button>
      </div>
    );
  }

  const activeSubPlan =
    activeSection === 'artist' ? activeArtist?.subscriptionPlan : activeOrganizer?.subscriptionPlan;
  const activeSubExpires =
    activeSection === 'artist'
      ? activeArtist?.subscriptionExpiresAt
      : activeOrganizer?.subscriptionExpiresAt;
  const activeEligibility =
    activeSection === 'artist'
      ? activeArtist?.eligibilityStatus
      : activeOrganizer?.eligibilityStatus;

  const planMeta = SUBSCRIPTION_PLANS.find((p) => p.id === activeSubPlan);

  return (
    <div className="space-y-6">
      {/* Page Dashboard Header & Navigation */}
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
              Tableau de bord — {currentPageName}
            </h3>
            {activeSection === 'artist' && activeArtist?.isCertified && (
              <BadgeCheck className="w-5 h-5 text-[#FF6600]" />
            )}
          </div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {activeSection === 'artist'
              ? `Artiste (${(activeArtist?.artistRegime || 'label') === 'label' ? 'Label' : 'Indépendant'}) · ${activeArtist?.country} · Répartition ${activeArtist?.artistSharePercent}% Artiste / ${activeArtist?.productionSharePercent}% Prod. & ayants droit (-1,5% frais d’agrégation)`
              : `${activeOrganizer?.pageCategory === 'company_enterprise' ? 'Société / Entreprise' : 'Organisateur'} · ${activeOrganizer?.country}`}{' '}
            · Éligibilité : <strong>{activeEligibility}</strong>
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'overview', label: 'Développement & Abonnement', icon: BarChart3 },
            { id: 'transactions', label: `Transactions (${transactions.length})`, icon: Wallet },
            {
              id: 'fans_charts',
              label:
                activeSection === 'artist'
                  ? `Fans (${activeArtist?.followersCount ?? 0}) & Classements`
                  : 'Classements',
              icon: Trophy,
            },
            {
              id: 'claims',
              label: `Retours & Réclamations ${ADMIN_DISPLAY_NAME} (${supportRequests.length})`,
              icon: MessageSquarePlus,
            },
            { id: 'assistant', label: 'Assistant IA Page', icon: Bot },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id as DashboardSubTab)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap ${
                  subTab === item.id
                    ? 'bg-[#FF6600] text-white'
                    : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="h-24 rounded-2xl bg-stone-200/70 dark:bg-stone-800/60 animate-pulse" />
          <div className="h-24 rounded-2xl bg-stone-200/70 dark:bg-stone-800/60 animate-pulse" />
          <div className="h-24 rounded-2xl bg-stone-200/70 dark:bg-stone-800/60 animate-pulse" />
          <div className="h-24 rounded-2xl bg-stone-200/70 dark:bg-stone-800/60 animate-pulse" />
        </div>
      ) : (
        <>
          {/* TAB 1: DÉVELOPPEMENT DU COMPTE & ABONNEMENT */}
          {subTab === 'overview' && (
            <div className="space-y-6">
              {activeSection === 'artist' && activeArtist ? (
                <>
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
                      <p className="text-xs text-stone-500">Revenus nets Artiste</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-[#FF6600] mt-1">
                        {formatZoneAmount(artistRevenueStats.totalArtistShare, pageCurrency)}
                      </p>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        Part contrat : {activeArtist.artistSharePercent}%
                      </p>
                    </div>
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
                      <p className="text-xs text-stone-500">Part Production reversée</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100 mt-1">
                        {formatZoneAmount(artistRevenueStats.totalProductionShare, pageCurrency)}
                      </p>
                      <p className="text-[11px] text-stone-500 mt-0.5 truncate">
                        {activeArtist.productionName} ({activeArtist.productionSharePercent}%)
                      </p>
                    </div>
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
                      <p className="text-xs text-stone-500">Écoutes & Ventes</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100 mt-1">
                        {activeArtist.streamsCount} / {activeArtist.salesCount}
                      </p>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        {activeArtist.viewsCount} vues · {activeArtist.likesCount} likes
                      </p>
                    </div>
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
                      <p className="text-xs text-stone-500">Classement & Fans</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-stone-900 dark:text-stone-100 mt-1">
                        {rankingInfo?.globalRank ? `#${rankingInfo.globalRank} Afr. Ouest` : 'En attente'}
                      </p>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        {activeArtist.followersCount} fan(s) abonné(s)
                      </p>
                    </div>
                  </div>

                  {activeArtist && (
                    <div className="rounded-2xl border border-[#FF6600]/30 bg-white dark:bg-stone-900 p-5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                            Mode de versement des ventes :{' '}
                            <span className="text-[#FF6600]">
                              {activeArtist.payoutMode === 'scheduled'
                                ? 'Transfert programmé par montant'
                                : 'Paiement direct sur chaque vente'}
                            </span>
                          </p>
                          <p className="text-[11px] text-stone-500">
                            {activeArtist.payoutMode === 'scheduled'
                              ? 'Vos ventes s’accumulent sans frais opérateurs répétés jusqu’à atteindre le seuil programmé.'
                              : 'Chaque vente est versée directement selon la répartition contractuelle.'}
                          </p>
                        </div>
                        {activeArtist.payoutMode === 'scheduled' && (
                          <span className="font-mono text-xs font-bold text-[#FF6600]">
                            {formatZoneAmount(artistRevenueStats.totalArtistShare, pageCurrency)} /{' '}
                            {formatZoneAmount(activeArtist.scheduledPayoutAmountFcfa || 10000, pageCurrency)}
                          </span>
                        )}
                      </div>
                      {activeArtist.payoutMode === 'scheduled' && (
                        <div className="w-full h-2 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                          <div
                            className="h-full bg-[#FF6600] transition-all"
                            style={{
                              width: `${Math.min(
                                100,
                                Math.round(
                                  (artistRevenueStats.totalArtistShare /
                                    Math.max(1000, activeArtist.scheduledPayoutAmountFcfa || 10000)) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {/* Subscription + Growth Checklist */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <CalendarClock className="w-5 h-5 text-[#FF6600]" />
                          <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">
                            Statut d’abonnement Page Artiste
                          </h4>
                        </div>
                        <button
                          type="button"
                          onClick={onGoToManage}
                          className="text-xs font-semibold text-[#FF6600] hover:underline"
                        >
                          Gérer / Renouveler
                        </button>
                      </div>
                      <dl className="grid grid-cols-2 gap-3 text-xs">
                        <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                          <dt className="text-stone-500">Formule active</dt>
                          <dd className="font-bold mt-0.5">
                            {planMeta ? planMeta.label : 'Aucun abonnement actif'}
                          </dd>
                        </div>
                        <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                          <dt className="text-stone-500">Expiration</dt>
                          <dd className="font-mono mt-0.5">
                            {activeSubExpires ? formatShortDate(activeSubExpires) : '—'}
                          </dd>
                        </div>
                        <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                          <dt className="text-stone-500">Certification</dt>
                          <dd className="font-semibold mt-0.5">
                            {activeArtist.isCertified
                              ? 'Certifié (-5% abo & prix libres)'
                              : activeArtist.certificationStatus === 'pending'
                              ? `En examen par ${ADMIN_DISPLAY_NAME}`
                              : 'Standard (tarifs officiels)'}
                          </dd>
                        </div>
                        <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                          <dt className="text-stone-500">Total abonnements payés</dt>
                          <dd className="font-mono font-bold mt-0.5 tabular-nums">
                            {formatZoneAmount(artistRevenueStats.totalSubPaid, pageCurrency)}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
                      <div className="flex items-center gap-2">
                        <Award className="w-5 h-5 text-[#A67B5B]" />
                        <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">
                          Développement de la Page Artiste
                        </h4>
                      </div>
                      <ul className="space-y-2.5 text-xs">
                        <li className="flex items-center justify-between py-1.5 border-b border-stone-100 dark:border-stone-800">
                          <span>Éligibilité {ADMIN_DISPLAY_NAME}</span>
                          <span className="font-semibold text-stone-900 dark:text-stone-100">
                            {activeArtist.eligibilityStatus === 'approved' ? 'Validée' : activeArtist.eligibilityStatus}
                          </span>
                        </li>
                        <li className="flex items-center justify-between py-1.5 border-b border-stone-100 dark:border-stone-800">
                          <span>Œuvres publiées en Boutique</span>
                          <span className="font-mono tabular-nums font-semibold">{myWorks.length}</span>
                        </li>
                        <li className="flex items-center justify-between py-1.5 border-b border-stone-100 dark:border-stone-800">
                          <span>Publications Fil Actu & Stories 24h</span>
                          <span className="font-mono tabular-nums font-semibold">
                            {myPostsCount} posts · {myStoriesCount} stories
                          </span>
                        </li>
                        <li className="flex items-center justify-between py-1.5">
                          <span>Score de classement actuel</span>
                          <span className="font-mono tabular-nums font-bold text-[#FF6600]">
                            {rankingInfo?.myScore.toFixed(1)} pts
                          </span>
                        </li>
                      </ul>
                    </div>
                  </div>

                  {/* Works Performance Table */}
                  <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
                    <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      Performance par œuvre publiée ({myWorks.length})
                    </h4>
                    {myWorks.length === 0 ? (
                      <p className="text-xs text-stone-500">
                        Aucune œuvre importée pour le moment. Publiez depuis votre Bibliothèque pour suivre vos écoutes et ventes ici.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left">
                          <thead>
                            <tr className="border-b border-stone-200 dark:border-stone-800 text-stone-500">
                              <th className="py-2 pr-3">Titre</th>
                              <th className="py-2 pr-3">Format</th>
                              <th className="py-2 pr-3 text-right">Tarif</th>
                              <th className="py-2 pr-3 text-right">Écoutes</th>
                              <th className="py-2 pr-3 text-right">Vues</th>
                              <th className="py-2 pr-3 text-right">Likes</th>
                              <th className="py-2 text-right">Ventes</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                            {myWorks.map((w) => (
                              <tr key={w.id}>
                                <td className="py-2.5 pr-3 font-semibold text-stone-900 dark:text-stone-100">
                                  {w.title}
                                </td>
                                <td className="py-2.5 pr-3 uppercase text-stone-500">{w.workType}</td>
                                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                                  {formatZoneAmount(w.priceFcfa, pageCurrency)}
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                                  {w.streamsCount}
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                                  {w.viewsCount}
                                </td>
                                <td className="py-2.5 pr-3 text-right font-mono tabular-nums">
                                  {w.likesCount}
                                </td>
                                <td className="py-2.5 text-right font-mono tabular-nums font-bold text-[#FF6600]">
                                  {w.salesCount}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                activeOrganizer && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
                      <p className="text-xs text-stone-500">Abonnement Organisateur</p>
                      <p className="text-xl font-bold mt-1">
                        {planMeta ? planMeta.label : 'Aucun actif'}
                      </p>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        {activeSubExpires ? `Expire le ${formatShortDate(activeSubExpires)}` : 'Activez un forfait'}
                      </p>
                    </div>
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
                      <p className="text-xs text-stone-500">Annonces 7 jours publiées</p>
                      <p className="text-xl font-bold font-mono tabular-nums text-[#FF6600] mt-1">
                        {myAnnouncementsCount}
                      </p>
                      <p className="text-[11px] text-stone-500 mt-0.5">Diffusion Afrique de l’Ouest Fil Actu</p>
                    </div>
                    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
                      <p className="text-xs text-stone-500">Total abonnements payés</p>
                      <p className="text-xl font-bold font-mono tabular-nums mt-1">
                        {formatZoneAmount(artistRevenueStats.totalSubPaid, pageCurrency)}
                      </p>
                      <p className="text-[11px] text-stone-500 mt-0.5">
                        Éligibilité : {activeOrganizer.eligibilityStatus}
                      </p>
                    </div>
                  </div>
                )
              )}
            </div>
          )}

          {/* TAB 2: TRANSACTIONS & ABONNEMENTS */}
          {subTab === 'transactions' && (
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  Historique des transactions & abonnements ({transactions.length})
                </h4>
                <span className="text-xs text-stone-500">
                  Commission Pyramide sur ventes : {formatZoneAmount(0, pageCurrency)}
                </span>
              </div>
              {transactions.length === 0 ? (
                <p className="text-xs text-stone-500 py-4">
                  Aucune transaction enregistrée sur cette Page pour le moment.
                </p>
              ) : (
                <div className="space-y-3">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead>
                        <tr className="border-b border-stone-200 dark:border-stone-800 text-stone-500">
                          <th className="py-2 pr-3">Date</th>
                          <th className="py-2 pr-3">Référence</th>
                          <th className="py-2 pr-3">Type</th>
                          <th className="py-2 pr-3">Opérateur</th>
                          <th className="py-2 pr-3 text-right">Montant total</th>
                          <th className="py-2 pr-3 text-right">Part Artiste</th>
                          <th className="py-2 text-right">Prod. / ayants droit net</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {(showAllTransactions ? transactions : transactions.slice(0, 5)).map((t) => (
                          <tr key={t.id}>
                            <td className="py-2.5 pr-3 text-stone-500">{formatShortDate(t.createdAt)}</td>
                            <td className="py-2.5 pr-3 font-mono">{t.referenceCode}</td>
                            <td className="py-2.5 pr-3">
                              {t.txType === 'work_purchase'
                                ? 'Vente œuvre'
                                : t.txType === 'artist_subscription'
                                ? 'Abonnement Artiste'
                                : 'Abonnement Organisateur / Société'}
                            </td>
                            <td className="py-2.5 pr-3">{OPERATOR_LABELS[t.operator] || t.operator}</td>
                            <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold">
                              {formatZoneAmount(t.grossAmountFcfa, pageCurrency)}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#FF6600]">
                              {t.txType === 'work_purchase' ? formatZoneAmount(t.artistShareFcfa || 0, pageCurrency) : '—'}
                            </td>
                            <td className="py-2.5 text-right font-mono tabular-nums text-[#A67B5B]">
                              {t.txType === 'work_purchase' ? formatZoneAmount(t.productionShareFcfa || 0, pageCurrency) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {transactions.length > 5 && (
                    <div className="flex justify-center pt-1">
                      <button
                        type="button"
                        onClick={() => setShowAllTransactions((v) => !v)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:border-[#FF6600] hover:text-[#FF6600]"
                      >
                        {showAllTransactions ? (
                          <>
                            <ChevronUp className="w-4 h-4" />
                            <span>Afficher moins</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-4 h-4" />
                            <span>Afficher plus ({transactions.length - 5} autres)</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: FANS & CLASSEMENTS */}
          {subTab === 'fans_charts' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-6 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="w-5 h-5 text-[#FF6600]" />
                    <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">
                      Fans abonnés & Certification Superfan
                    </h4>
                  </div>
                  <span className="font-mono tabular-nums text-xs font-semibold text-stone-500">
                    {activeArtist?.followersCount ?? 0} total
                  </span>
                </div>
                <p className="text-[11px] text-stone-500">
                  Certifiez Superfan vos abonnés les plus actifs (achats, likes, écoutes, commentaires, partages) pour leur offrir 1 étoile de profil et -10% sur vos œuvres pendant 1 an.
                </p>

                {fansByCountry.length > 0 && (
                  <div className="flex flex-wrap gap-2 text-xs text-stone-600 dark:text-stone-300">
                    {fansByCountry.map(([c, count]) => (
                      <span key={c} className="rounded-lg bg-stone-50 dark:bg-stone-950 px-2.5 py-1 border border-stone-200 dark:border-stone-800">
                        {c} : <strong className="font-mono tabular-nums">{count}</strong>
                      </span>
                    ))}
                  </div>
                )}

                {fans.length === 0 ? (
                  <p className="text-xs text-stone-500 py-4">
                    Aucun fan récent enregistré dans le répertoire détaillé. Les nouveaux abonnés depuis Accueil apparaîtront ici avec leur pays et cumul d’interactions.
                  </p>
                ) : (
                  <div className="divide-y divide-stone-100 dark:divide-stone-800 max-h-96 overflow-y-auto">
                    {fans.map((f) => {
                      const isSfActive = Boolean(
                        f.superfanCertified &&
                          (!f.superfanExpiresAt || Date.parse(f.superfanExpiresAt) > Date.now())
                      );
                      const scoreSum =
                        (f.purchasesCount || 0) +
                        (f.likesCount || 0) +
                        (f.streamsCount || 0) +
                        (f.commentsCount || 0) +
                        (f.sharesCount || 0);
                      return (
                        <div key={f.fanUid} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex items-center gap-1.5">
                              <span className="font-semibold text-stone-900 dark:text-stone-100 truncate">
                                {f.fanName}
                              </span>
                              {isSfActive && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#FF6600]">
                                  <Star className="w-3 h-3 fill-[#FF6600]" />
                                  <span>Superfan -10%</span>
                                </span>
                              )}
                            </div>
                            <p className="text-stone-500">
                              {f.country} · Score fidélité : <strong className="font-mono">{scoreSum}</strong> ({f.purchasesCount || 0} achats · {f.likesCount || 0} likes · {f.streamsCount || 0} écoutes · {f.commentsCount || 0} com. · {f.sharesCount || 0} part.)
                            </p>
                          </div>
                          {activeSection === 'artist' && activeArtist && (
                            <button
                              type="button"
                              disabled={certifyingFanUid === f.fanUid}
                              onClick={() => handleToggleSuperfan(f)}
                              className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                                isSfActive
                                  ? 'border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-red-500 hover:text-red-500'
                                  : 'border-[#FF6600] bg-[#FF6600] text-white hover:bg-[#e55c00]'
                              }`}
                            >
                              <Star className="w-3 h-3" />
                              <span>
                                {certifyingFanUid === f.fanUid
                                  ? '...'
                                  : isSfActive
                                  ? 'Révoquer Superfan'
                                  : 'Certifier Superfan (1 an)'}
                              </span>
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="lg:col-span-6 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <Trophy className="w-5 h-5 text-[#FF6600]" />
                  <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    Classements Pyramide (Afrique de l’Ouest &amp; Pays)
                  </h4>
                </div>

                {rankingInfo && activeArtist ? (
                  <>
                    <div className="grid grid-cols-3 gap-3 text-xs">
                      <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                        <p className="text-stone-500">Rang Afrique de l’Ouest</p>
                        <p className="text-base font-bold font-mono tabular-nums text-[#FF6600] mt-0.5">
                          {rankingInfo.globalRank
                            ? `#${rankingInfo.globalRank} / ${rankingInfo.totalGlobal}`
                            : 'Non classé'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                        <p className="text-stone-500">Rang {activeArtist.country}</p>
                        <p className="text-base font-bold font-mono tabular-nums mt-0.5">
                          {rankingInfo.countryRank
                            ? `#${rankingInfo.countryRank} / ${rankingInfo.totalCountry}`
                            : 'Non classé'}
                        </p>
                      </div>
                      <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                        <p className="text-stone-500">Score Total</p>
                        <p className="text-base font-bold font-mono tabular-nums mt-0.5">
                          {rankingInfo.myScore.toFixed(1)}
                        </p>
                      </div>
                    </div>

                    <div className="divide-y divide-stone-100 dark:divide-stone-800">
                      {rankingInfo.topGlobal.map((item, idx) => (
                        <div
                          key={item.id}
                          className={`py-2.5 flex items-center justify-between text-xs ${
                            item.id === activeArtist.id ? 'text-[#FF6600] font-bold' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-5 font-mono tabular-nums">
                              {String(idx + 1).padStart(2, '0')}
                            </span>
                            <span className="truncate">{item.stageName}</span>
                            <span className="text-stone-400">· {item.country}</span>
                          </div>
                          <span className="font-mono tabular-nums shrink-0">
                            {item.score.toFixed(1)} pts
                          </span>
                        </div>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-stone-500">
                    Les classements musicaux concernent les Pages Artistes approuvées par {ADMIN_DISPLAY_NAME}.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* TAB 4: RÉCLAMATIONS & DEMANDES À PY bLOOd */}
          {subTab === 'claims' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleSubmitSupportRequest}
                className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4"
              >
                <div>
                  <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    Adresser une réclamation ou demande à {ADMIN_DISPLAY_NAME}
                  </h4>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Page concernée : <strong>{currentPageName}</strong>
                  </p>
                </div>

                {feedbackMsg && (
                  <div className="rounded-xl border border-emerald-400/50 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
                    {feedbackMsg}
                  </div>
                )}
                {errorMsg && (
                  <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                    {errorMsg}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-medium text-stone-500 mb-1">
                    Type de requête
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SupportRequestCategory)}
                    className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <input
                  type="text"
                  required
                  placeholder="Objet de votre demande / réclamation *"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                />

                <textarea
                  rows={4}
                  required
                  placeholder={`Expliquez votre demande à ${ADMIN_DISPLAY_NAME}...`}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                />

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Envoi...' : `Envoyer à ${ADMIN_DISPLAY_NAME}`}</span>
                </button>
              </form>

              <div className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
                <h4 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  Suivi de vos requêtes auprès de {ADMIN_DISPLAY_NAME} ({supportRequests.length})
                </h4>
                {supportRequests.length === 0 ? (
                  <p className="text-xs text-stone-500 py-4">
                    Aucune réclamation ou demande envoyée pour le moment.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {supportRequests.map((req) => (
                      <article
                        key={req.id}
                        className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#FF6600]">
                            {CATEGORY_LABELS[req.category]} · {req.pageName}
                          </span>
                          <span className="text-stone-500">
                            {STATUS_LABELS[req.status]} · {formatShortDate(req.createdAt)}
                          </span>
                        </div>
                        <h5 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                          {req.subject}
                        </h5>
                        <p className="text-xs text-stone-600 dark:text-stone-300 whitespace-pre-line">
                          {req.message}
                        </p>
                        {req.adminReply && (
                          <div className="rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-3 text-xs space-y-1">
                            <p className="font-semibold text-[#FF6600]">
                              Réponse officielle de {ADMIN_DISPLAY_NAME}
                              {req.respondedAt ? ` · ${formatShortDate(req.respondedAt)}` : ''}
                            </p>
                            <p className="text-stone-700 dark:text-stone-200 whitespace-pre-line">
                              {req.adminReply}
                            </p>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 5: ASSISTANT IA PAGE */}
          {subTab === 'assistant' && (
            <PyramideAssistantPanel
              mode="page"
              title={`Assistant IA Pyramide — Espace Page (${currentPageName})`}
              subtitle="Accompagnement stratégie, répartition droits d’auteur, classements, fichiers locaux et rédaction de demandes à PY bLOOd."
              context={{
                pageType: activeSection,
                pageName: currentPageName,
                eligibilityStatus: activeEligibility,
                subscriptionPlan: activeSubPlan,
                isCertified: activeArtist?.isCertified ?? false,
                streamsCount: activeArtist?.streamsCount ?? 0,
                salesCount: activeArtist?.salesCount ?? 0,
                followersCount: activeArtist?.followersCount ?? 0,
                globalRank: rankingInfo?.globalRank ?? null,
                countryRank: rankingInfo?.countryRank ?? null,
                worksCount: myWorks.length,
                artistSharePercent: activeArtist?.artistSharePercent ?? null,
              }}
              quickPrompts={[
                'Comment améliorer mon classement Pyramide cette semaine ?',
                'Rédige une demande de certification à PY bLOOd',
                'Vérifie les formats requis pour importer un Album ou une Mixtape',
                'Comment fonctionne la répartition Artiste / Production sur mes ventes ?',
              ]}
            />
          )}
        </>
      )}
    </div>
  );
};
