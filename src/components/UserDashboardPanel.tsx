import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { collection, doc, getDocs, limit, query, serverTimestamp, setDoc, where } from 'firebase/firestore';
import {
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Lock,
  MessageSquarePlus,
  Send,
  ShoppingBag,
  Star,
  Trash2,
  Wallet,
} from 'lucide-react';
import { db, formatShortDate, handleFirestoreError, OperationType, toDateMs } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import {
  ADMIN_DISPLAY_NAME,
  AD_FREE_PASS_PRICE_FCFA,
  OPERATOR_LABELS,
  formatBytes,
  formatZoneAmount,
  getMultiContentDiscountPercent,
  sanitizeId,
} from '../shared/pyramideLogic';
import type {
  SupportRequest,
  SupportRequestCategory,
  SupportRequestStatus,
  TransactionRecord,
} from '../types/pyramide';
import { PyramideAssistantPanel } from './PyramideAssistantPanel';

interface UserDashboardPanelProps {
  onNavigateBoutique: () => void;
  onNavigateGalerie: () => void;
}

type UserDashTab = 'purchases' | 'cart' | 'specs' | 'retours' | 'assistant';

const USER_FEEDBACK_CATEGORIES: Array<{ value: SupportRequestCategory; label: string }> = [
  { value: 'retour_test', label: 'Retour test pré-lancement' },
  { value: 'demande', label: 'Suggestion / Demande' },
  { value: 'reclamation', label: 'Réclamation achat / accès' },
  { value: 'technique', label: 'Signalement bug technique' },
];

const CATEGORY_LABELS: Record<SupportRequestCategory, string> = {
  reclamation: 'Réclamation officielle',
  demande: 'Suggestion / Demande',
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

const TX_TYPE_LABELS: Record<TransactionRecord['txType'], string> = {
  work_purchase: 'Achat œuvre (Galerie PY)',
  artist_subscription: 'Abonnement Page Artiste',
  organizer_subscription: 'Abonnement Organisateur / Société',
  ad_free_pass: 'Pass Sans Pub (En ligne & Hors-ligne)',
  storage_extension: 'Extension Cloud Pyramide',
};

export const UserDashboardPanel: React.FC<UserDashboardPanelProps> = ({
  onNavigateBoutique,
  onNavigateGalerie,
}) => {
  const {
    firebaseUser,
    userProfile,
    privateInfo,
    galerieItems,
    follows,
    cart,
    removeFromCart,
    clearCart,
    platformConfig,
    activeSuperfanBadges,
    displayCurrency,
  } = useAuth();

  const isPreLaunch = platformConfig.preLaunchMode !== false;

  const [subTab, setSubTab] = useState<UserDashTab>('purchases');
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [showAllTransactions, setShowAllTransactions] = useState(false);
  const [supportRequests, setSupportRequests] = useState<SupportRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [category, setCategory] = useState<SupportRequestCategory>('retour_test');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const loadUserDashboardData = useCallback(async () => {
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch)) return;
    setLoading(true);
    try {
      const [txSnap, reqSnap] = await Promise.all([
        getDocs(
          query(collection(db, 'transactions'), where('buyerUid', '==', firebaseUser.uid), limit(100))
        ),
        getDocs(
          query(collection(db, 'supportRequests'), where('ownerId', '==', firebaseUser.uid), limit(50))
        ),
      ]);
      setTransactions(
        txSnap.docs
          .map((d) => ({ ...(d.data() as TransactionRecord), id: d.id }))
          .sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt))
      );
      setSupportRequests(
        reqSnap.docs
          .map((d) => ({ ...(d.data() as SupportRequest), id: d.id }))
          .sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'userDashboard');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, isPreLaunch]);

  useEffect(() => {
    loadUserDashboardData();
  }, [loadUserDashboardData]);

  const purchaseSummary = useMemo(() => {
    const totalSpent = transactions.reduce((sum, t) => sum + (t.grossAmountFcfa || 0), 0);
    const totalSaved = transactions.reduce(
      (sum, t) => sum + (t.discountFcfa || 0) + (t.superfanDiscountFcfa || 0),
      0
    );
    const totalFees = transactions.reduce((sum, t) => sum + (t.operatorFeeFcfa || 0), 0);
    return { totalSpent, totalSaved, totalFees };
  }, [transactions]);

  const superfanArtistIds = useMemo(
    () => new Set(activeSuperfanBadges.map((b) => b.artistId)),
    [activeSuperfanBadges]
  );

  const cartStats = useMemo(() => {
    let superfanDiscount = 0;
    let afterSuperfanTotal = 0;
    for (const item of cart) {
      const sf = superfanArtistIds.has(item.artistId) ? Math.round(item.priceFcfa * 0.1) : 0;
      superfanDiscount += sf;
      afterSuperfanTotal += Math.max(0, item.priceFcfa - sf);
    }
    const gross = cart.reduce((sum, item) => sum + item.priceFcfa, 0);
    const discountPct = getMultiContentDiscountPercent(cart.length);
    const discountAmount = Math.round(afterSuperfanTotal * (discountPct / 100));
    const afterDiscount = Math.max(0, afterSuperfanTotal - discountAmount);
    const operatorFee1Pct = Math.round(afterDiscount * 0.01);
    const estimatedTotal = afterDiscount;
    return {
      gross,
      superfanDiscount,
      discountPct,
      discountAmount,
      afterDiscount,
      operatorFee1Pct,
      estimatedTotal,
    };
  }, [cart, superfanArtistIds]);

  const visibleTransactions = showAllTransactions ? transactions : transactions.slice(0, 3);

  if (!firebaseUser || !userProfile) return null;

  const adFreeActive = Boolean(
    userProfile.adFreeUntil && Date.parse(userProfile.adFreeUntil) > Date.now()
  );

  const storagePercent = Math.min(
    100,
    Math.round((userProfile.storageUsedBytes / Math.max(1, userProfile.storageLimitBytes)) * 100)
  );

  const specsChecklist = [
    {
      label: 'Identité vérifiée & synchronisation multi-appareils',
      detail: `Adresse ID : ${privateInfo?.addressId || firebaseUser.email} · Date de naissance masquée publiquement`,
      done: Boolean((firebaseUser.emailVerified || isPreLaunch) && privateInfo?.acceptedTerms),
    },
    {
      label: 'Acceptation de la Charte & Standard éthique 0% commission',
      detail: privateInfo?.acceptedTermsAt
        ? `Signée le ${formatShortDate(privateInfo.acceptedTermsAt)}`
        : 'Charte validée à l’inscription',
      done: Boolean(privateInfo?.acceptedTerms),
    },
    {
      label: 'Écoute hors-ligne Galerie PY',
      detail: `${galerieItems.length} œuvre(s) achetée(s) · ${galerieItems.filter((g) => g.isFavorite).length} favori(s)`,
      done: galerieItems.length > 0,
    },
    {
      label: 'Quota de stockage Cloud Pyramide (2 Go offerts)',
      detail: `${formatBytes(userProfile.storageUsedBytes)} utilisés sur ${formatBytes(userProfile.storageLimitBytes)} (${storagePercent}%)`,
      done: storagePercent < 95,
    },
    {
      label: `Pass Publicité (${formatZoneAmount(25, displayCurrency)} / 7j · ${formatZoneAmount(50, displayCurrency)} / 20j · ${formatZoneAmount(75, displayCurrency)} / 30j)`,
      detail: adFreeActive
        ? `Actif jusqu’au ${formatShortDate(userProfile.adFreeUntil)}`
        : 'Non actif (publicités partenaires actives pendant les écoutes)',
      done: adFreeActive,
    },
    {
      label: 'Abonnements aux Artistes & Stories 24h exclusives',
      detail: `${follows.length} artiste(s) suivi(s) · catalogue Galerie PY organisé par artiste`,
      done: follows.length > 0,
    },
  ];

  return (
    <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-stone-100 dark:border-stone-800 pb-4">
        <div>
          <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
            Tableau de bord personnel — {userProfile.displayName}
          </h3>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Suivi de vos achats, panier actif, cahier de charges et assistant IA Pyramide
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'purchases', label: `Achats (${transactions.length})`, icon: Wallet },
            { id: 'cart', label: `Panier (${cart.length})`, icon: ShoppingBag },
            { id: 'specs', label: 'Cahier de charges', icon: ClipboardList },
            { id: 'retours', label: `Retours & Avis (${supportRequests.length})`, icon: MessageSquarePlus },
            { id: 'assistant', label: 'Assistant IA', icon: Bot },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id as UserDashTab)}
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-4">
          <p className="text-xs text-stone-500">Total dépensé</p>
          <p className="text-lg font-bold font-mono tabular-nums text-[#FF6600] mt-0.5">
            {formatZoneAmount(purchaseSummary.totalSpent, displayCurrency)}
          </p>
        </div>
        <div className="rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-4">
          <p className="text-xs text-stone-500">Économies multi-achats</p>
          <p className="text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5">
            {formatZoneAmount(purchaseSummary.totalSaved, displayCurrency)}
          </p>
        </div>
        <div className="rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-4">
          <p className="text-xs text-stone-500">Œuvres dans Galerie PY</p>
          <p className="text-lg font-bold font-mono tabular-nums mt-0.5">
            {galerieItems.length}
          </p>
        </div>
        <div className="rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-4">
          <p className="text-xs text-stone-500">Panier en cours</p>
          <p className="text-lg font-bold font-mono tabular-nums mt-0.5">
            {cart.length} contenu(s)
          </p>
        </div>
      </div>

      {/* TAB 1: MES ACHATS & GALERIE PY */}
      {subTab === 'purchases' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Historique de mes achats et paiements ({transactions.length})
            </h4>
            <button
              type="button"
              onClick={onNavigateGalerie}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#FF6600] hover:underline"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Ouvrir ma Galerie PY ({galerieItems.length})</span>
            </button>
          </div>

          {loading ? (
            <div className="h-28 rounded-xl bg-stone-100 dark:bg-stone-800/60 animate-pulse" />
          ) : transactions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 p-6 text-center space-y-2">
              <p className="text-xs text-stone-500">
                Vous n’avez encore effectué aucun achat sur Pyramide.
              </p>
              <button
                type="button"
                onClick={onNavigateBoutique}
                className="px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
              >
                Découvrir la Boutique
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-stone-200 dark:border-stone-800 text-stone-500">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Référence</th>
                      <th className="py-2 pr-3">Nature</th>
                      <th className="py-2 pr-3">Opérateur</th>
                      <th className="py-2 pr-3 text-right">Réduction</th>
                      <th className="py-2 pr-3 text-right">Frais 1,5% (Prod.)</th>
                      <th className="py-2 text-right">Payé</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                    {visibleTransactions.map((t) => {
                      const totalDisc = (t.discountFcfa || 0) + (t.superfanDiscountFcfa || 0);
                      return (
                        <tr key={t.id}>
                          <td className="py-2.5 pr-3 text-stone-500">{formatShortDate(t.createdAt)}</td>
                          <td className="py-2.5 pr-3 font-mono">{t.referenceCode}</td>
                          <td className="py-2.5 pr-3">{TX_TYPE_LABELS[t.txType] || t.txType}</td>
                          <td className="py-2.5 pr-3">{OPERATOR_LABELS[t.operator] || t.operator}</td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            {totalDisc > 0 ? `-${formatZoneAmount(totalDisc, displayCurrency)}` : '—'}
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-stone-500">
                            {formatZoneAmount(t.operatorFeeFcfa, displayCurrency)}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums font-bold text-[#FF6600]">
                            {formatZoneAmount(t.grossAmountFcfa, displayCurrency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {transactions.length > 3 && (
                <div className="flex justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setShowAllTransactions((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:border-[#FF6600] hover:text-[#FF6600] transition-colors"
                  >
                    {showAllTransactions ? (
                      <>
                        <ChevronUp className="w-4 h-4" />
                        <span>Afficher moins</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown className="w-4 h-4" />
                        <span>Afficher plus ({transactions.length - 3} autres reçus)</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MON PANIER ACTIF */}
      {subTab === 'cart' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Panier en attente de paiement ({cart.length})
            </h4>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={clearCart}
                className="text-xs text-stone-500 hover:text-red-500"
              >
                Vider le panier
              </button>
            )}
          </div>

          {cart.length === 0 ? (
            <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 p-6 text-center space-y-2">
              <p className="text-xs text-stone-500">
                Votre panier est vide. Sélectionnez plusieurs œuvres dans la Boutique pour profiter jusqu’à -10% de réduction automatique.
              </p>
              <button
                type="button"
                onClick={onNavigateBoutique}
                className="px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
              >
                Parcourir la Boutique
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-7 divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl px-4">
                {cart.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                        {item.title}
                      </p>
                      <p className="text-[11px] text-stone-500 truncate">
                        {item.artistName} · {item.workType.toUpperCase()} · {formatZoneAmount(item.priceFcfa, displayCurrency)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFromCart(item.id)}
                      aria-label="Retirer du panier"
                      className="p-1.5 text-stone-400 hover:text-red-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="lg:col-span-5 rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-stone-500">Sous-total brut</span>
                  <span className="font-mono tabular-nums">{formatZoneAmount(cartStats.gross, displayCurrency)}</span>
                </div>
                {cartStats.superfanDiscount > 0 && (
                  <div className="flex justify-between text-[#FF6600] font-semibold">
                    <span className="inline-flex items-center gap-1">
                      <Star className="w-3 h-3 fill-[#FF6600]" />
                      <span>Réduction Superfan (-10%)</span>
                    </span>
                    <span className="font-mono tabular-nums">
                      -{formatZoneAmount(cartStats.superfanDiscount, displayCurrency)}
                    </span>
                  </div>
                )}
                {cartStats.discountPct > 0 && (
                  <div className="flex justify-between text-emerald-600 dark:text-emerald-400 font-semibold">
                    <span>Réduction multi-contenus (-{cartStats.discountPct}%)</span>
                    <span className="font-mono tabular-nums">-{formatZoneAmount(cartStats.discountAmount, displayCurrency)}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-stone-500">Frais opérateur (1,5% déduit Production)</span>
                  <span className="font-mono tabular-nums">{formatZoneAmount(0, displayCurrency)} ajoutés</span>
                </div>
                <div className="flex justify-between font-bold text-sm pt-2 border-t border-stone-200 dark:border-stone-800">
                  <span>Total estimé à payer</span>
                  <span className="font-mono tabular-nums text-[#FF6600]">
                    {formatZoneAmount(cartStats.estimatedTotal, displayCurrency)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onNavigateBoutique}
                  className="w-full mt-2 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
                >
                  Finaliser le paiement dans la Boutique
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: CAHIER DE CHARGES */}
      {subTab === 'specs' && (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Cahier de charges & conformité du compte utilisateur
            </h4>
            <p className="text-xs text-stone-500 mt-0.5">
              Suivi de vos engagements, droits d’accès, stockage cloud et protection de vos données personnelles.
            </p>
          </div>
          <div className="divide-y divide-stone-100 dark:divide-stone-800 border border-stone-200 dark:border-stone-800 rounded-xl px-4">
            {specsChecklist.map((item) => (
              <div key={item.label} className="py-3 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2
                    className={`w-4 h-4 mt-0.5 shrink-0 ${
                      item.done ? 'text-emerald-600 dark:text-emerald-400' : 'text-stone-400'
                    }`}
                  />
                  <div>
                    <p className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                      {item.label}
                    </p>
                    <p className="text-[11px] text-stone-500">{item.detail}</p>
                  </div>
                </div>
                <span className="text-[11px] font-medium text-stone-500 shrink-0">
                  {item.done ? 'Conforme' : 'À activer'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: RETOURS & AVIS TESTEURS */}
      {subTab === 'retours' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setFeedbackError(null);
              setFeedbackSuccess(null);
              if (subject.trim().length < 2 || message.trim().length < 5) {
                setFeedbackError('Renseignez un objet et un retour détaillé (au moins 5 caractères).');
                return;
              }
              setSubmittingFeedback(true);
              const reqId = sanitizeId(`ret_${Date.now()}_${firebaseUser.uid.slice(0, 6)}`);
              try {
                await setDoc(doc(db, 'supportRequests', reqId), {
                  id: reqId,
                  ownerId: firebaseUser.uid,
                  pageId: firebaseUser.uid,
                  pageType: 'user',
                  pageName: (userProfile.displayName || 'Testeur Pyramide').slice(0, 120),
                  category,
                  subject: subject.trim().slice(0, 160),
                  message: message.trim().slice(0, 2500),
                  status: 'open',
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
                setSubject('');
                setMessage('');
                setFeedbackSuccess(`Votre retour a bien été transmis à ${ADMIN_DISPLAY_NAME}.`);
                await loadUserDashboardData();
              } catch (err) {
                handleFirestoreError(err, OperationType.CREATE, `supportRequests/${reqId}`);
              } finally {
                setSubmittingFeedback(false);
              }
            }}
            className="lg:col-span-5 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-5 space-y-3.5"
          >
            <div>
              <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                Envoyer un retour ou avis à {ADMIN_DISPLAY_NAME}
              </h4>
              <p className="text-xs text-stone-500 mt-0.5">
                Signalez un bug, notez vos impressions pré-lancement ou posez une question directe.
              </p>
            </div>

            {feedbackSuccess && (
              <div className="rounded-xl border border-emerald-400/50 bg-emerald-50 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-200">
                {feedbackSuccess}
              </div>
            )}
            {feedbackError && (
              <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {feedbackError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                Catégorie du retour
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportRequestCategory)}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs"
              >
                {USER_FEEDBACK_CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <input
              type="text"
              required
              placeholder="Objet de votre retour *"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
            />

            <textarea
              rows={4}
              required
              placeholder={`Décrivez votre test, remarque ou suggestion pour ${ADMIN_DISPLAY_NAME}...`}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
            />

            <button
              type="submit"
              disabled={submittingFeedback}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
            >
              <Send className="w-4 h-4" />
              <span>{submittingFeedback ? 'Envoi...' : `Transmettre à ${ADMIN_DISPLAY_NAME}`}</span>
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
              Mes retours envoyés et réponses de {ADMIN_DISPLAY_NAME} ({supportRequests.length})
            </h4>
            {loading ? (
              <div className="h-28 rounded-xl bg-stone-100 dark:bg-stone-800/60 animate-pulse" />
            ) : supportRequests.length === 0 ? (
              <div className="rounded-xl border border-dashed border-stone-300 dark:border-stone-700 p-6 text-center text-xs text-stone-500">
                Aucun retour envoyé pour le moment. Testez l’application et partagez vos remarques ci-contre.
              </div>
            ) : (
              <div className="space-y-3">
                {supportRequests.map((req) => (
                  <article
                    key={req.id}
                    className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#FF6600]">
                        {CATEGORY_LABELS[req.category] || req.category}
                      </span>
                      <span className="text-stone-500">
                        {STATUS_LABELS[req.status] || req.status} · {formatShortDate(req.createdAt)}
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
                          Réponse de {ADMIN_DISPLAY_NAME}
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

      {/* TAB 5: ASSISTANT IA UTILISATEUR */}
      {subTab === 'assistant' && (
        <PyramideAssistantPanel
          mode="user"
          title="Assistant IA Pyramide — Espace Utilisateur"
          subtitle="Aide personnalisée pour vos achats, votre panier multi-contenus, Galerie PY hors-ligne et votre cahier de charges."
          context={{
            displayName: userProfile.displayName,
            country: userProfile.country,
            accountType: userProfile.accountType,
            cartItemsCount: cart.length,
            cartEstimatedTotalFcfa: cartStats.estimatedTotal,
            galerieItemsCount: galerieItems.length,
            followsCount: follows.length,
            adFreeActive,
            storageUsedBytes: userProfile.storageUsedBytes,
            storageLimitBytes: userProfile.storageLimitBytes,
            totalSpentFcfa: purchaseSummary.totalSpent,
          }}
          quickPrompts={[
            'Calcule la réduction de mon panier actuel avec les frais de 1,5%',
            'Comment écouter mes titres achetés hors-ligne dans Galerie PY ?',
            `Explique les avantages du Pass Publicité (${formatZoneAmount(25, displayCurrency)} / 7j · ${formatZoneAmount(50, displayCurrency)} / 20j · ${formatZoneAmount(75, displayCurrency)} / 30j) en ligne et hors-ligne`,
            'Que couvre mon cahier de charges et mes 2 Go de stockage ?',
          ]}
        />
      )}
    </div>
  );
};
