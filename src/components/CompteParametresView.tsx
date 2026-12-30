import React, { useEffect, useRef, useState } from 'react';
import { doc, increment, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  AlertTriangle,
  Bell,
  Cloud,
  CreditCard,
  FileText,
  LogOut,
  Scale,
  Shield,
  Sparkles,
  Star,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { db, formatShortDate, handleFirestoreError, OperationType } from '../lib/firebase';
import { uploadLocalMediaFile } from '../lib/mediaUpload';
import { useAuth } from '../context/AuthContext';
import {
  AD_FREE_PASS_PLANS,
  AD_FREE_PASS_PRICE_FCFA,
  ADMIN_DISPLAY_NAME,
  ALL_PAYMENT_OPERATORS,
  OPERATOR_LABELS,
  PAYMENT_OPERATOR_GROUPS,
  STORAGE_EXTENSION_TIERS,
  WORLD_COUNTRIES,
  formatBytes,
  formatFcfa,
  formatZoneAmount,
  getDefaultCurrencyForCountry,
  getDefaultOperatorForCountry,
  getPaymentOperatorsForCountry,
  sanitizeId,
  type AdFreePlanId,
  type PaymentOperator,
} from '../shared/pyramideLogic';

import { PaymentOperatorBadge } from './PaymentOperatorBadge';
import {
  PaymentRequestStatus,
  type PaymentRequestFeedback,
} from './PaymentRequestStatus';
import { UserDashboardPanel } from './UserDashboardPanel';
import { PWAHostingCard } from './PWAInstallPrompt';

interface CompteParametresViewProps {
  onOpenAuth: () => void;
  onNavigateBoutique: () => void;
  onNavigateGalerie: () => void;
}

type SettingsDocSection =
  | 'legal'
  | 'privacy'
  | 'ethics'
  | 'charter'
  | 'notifications'
  | 'storage';

export const CompteParametresView: React.FC<CompteParametresViewProps> = ({
  onOpenAuth,
  onNavigateBoutique,
  onNavigateGalerie,
}) => {
  const {
    firebaseUser,
    userProfile,
    privateInfo,
    platformConfig,
    notifications,
    activeSuperfanBadges,
    refreshUserData,
    logout,
    deleteAccount,
    displayCurrency,
    setDisplayCurrency,
  } = useAuth();

  const [displayName, setDisplayName] = useState(userProfile?.displayName || '');
  const [firstName, setFirstName] = useState(userProfile?.firstName || '');
  const [lastName, setLastName] = useState(userProfile?.lastName || '');
  const [country, setCountry] = useState(userProfile?.country || "Côte d'Ivoire");
  const [birthDate, setBirthDate] = useState(privateInfo?.birthDate || '');
  const [addressId, setAddressId] = useState(privateInfo?.addressId || '');
  const [photoUrl, setPhotoUrl] = useState(userProfile?.photoUrl || '');

  const [adFreePlan, setAdFreePlan] = useState<AdFreePlanId>('7d');
  const [adFreeOperator, setAdFreeOperator] = useState<PaymentOperator>(() =>
    getDefaultOperatorForCountry(userProfile?.country)
  );
  const [storageOperator, setStorageOperator] = useState<PaymentOperator>(() =>
    getDefaultOperatorForCountry(userProfile?.country)
  );
  useEffect(() => {
    if (userProfile?.country) {
      const defOp = getDefaultOperatorForCountry(userProfile.country);
      setAdFreeOperator(defOp);
      setStorageOperator(defOp);
    }
  }, [userProfile?.country]);
  const userCurrency = displayCurrency;
  const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsDocSection>('legal');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adFreeFeedback, setAdFreeFeedback] = useState<PaymentRequestFeedback>({ phase: 'idle' });
  const [storageFeedback, setStorageFeedback] = useState<PaymentRequestFeedback>({ phase: 'idle' });
  const [activeStorageTierId, setActiveStorageTierId] = useState<string | null>(null);
  const paymentLockRef = useRef(false);
  const adFreeKeyRef = useRef<{ sig: string; key: string } | null>(null);
  const storageKeyRef = useRef<{ sig: string; key: string } | null>(null);

  useEffect(() => {
    if (userProfile) {
      setDisplayName(userProfile.displayName || '');
      setFirstName(userProfile.firstName || '');
      setLastName(userProfile.lastName || '');
      setCountry(userProfile.country || "Côte d'Ivoire");
      setPhotoUrl(userProfile.photoUrl || '');
    }
  }, [userProfile]);

  useEffect(() => {
    if (privateInfo) {
      setBirthDate(privateInfo.birthDate || '');
      setAddressId(privateInfo.addressId || '');
    }
  }, [privateInfo]);

  const isPreLaunch = platformConfig.preLaunchMode !== false;

  if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch) || !userProfile) {
    return (
      <div className="space-y-6">
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-10 text-center space-y-4">
          <UserCheck className="w-10 h-10 text-[#FF6600] mx-auto" />
          <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
            Compte, Stockage Cloud &amp; Paramètres
          </h2>
          <p className="text-sm text-stone-500 max-w-md mx-auto">
            Connectez-vous pour gérer votre profil, activer le Pass Publicité ({formatZoneAmount(25, userCurrency)} / 7 j · {formatZoneAmount(50, userCurrency)} / 20 j · {formatZoneAmount(75, userCurrency)} / 30 j) ou gérer vos 2 Go offerts de stockage Galerie PY.
          </p>
          <button
            type="button"
            onClick={onOpenAuth}
            className="px-5 py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00]"
          >
            Connexion / Inscription
          </button>
        </div>
        <PWAHostingCard />
      </div>
    );
  }

  const adFreeActive = Boolean(
    userProfile.adFreeUntil && Date.parse(userProfile.adFreeUntil) > Date.now()
  );

  const storagePercent = Math.min(
    100,
    Math.round((userProfile.storageUsedBytes / Math.max(1, userProfile.storageLimitBytes)) * 100)
  );

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const uploaded = await uploadLocalMediaFile(file);
      setPhotoUrl(uploaded.mediaUrl);
      setStatusMessage('Photo prête. Cliquez sur « Enregistrer les modifications » pour valider.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors du chargement de la photo.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatusMessage(null);
    setErrorMsg(null);
    const uid = firebaseUser.uid;
    try {
      const nextFirst = (firstName.trim() || userProfile.firstName).slice(0, 60);
      const nextLast = (lastName.trim() || userProfile.lastName).slice(0, 60);
      const nextDisplay = (displayName.trim() || `${nextFirst} ${nextLast}`.trim()).slice(0, 100);
      await updateDoc(doc(db, 'users', uid), {
        firstName: nextFirst,
        lastName: nextLast,
        displayName: nextDisplay,
        country,
        photoUrl: photoUrl.slice(0, 200000),
        updatedAt: serverTimestamp(),
      });
      if (privateInfo) {
        const nextAddressId = (addressId.trim() || privateInfo.addressId).slice(0, 160);
        const nextBirth = (birthDate || privateInfo.birthDate).slice(0, 20);
        await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
          addressId: nextAddressId,
          birthDate: nextBirth,
          updatedAt: serverTimestamp(),
        });
      }
      setDisplayCurrency(getDefaultCurrencyForCountry(country), false);
      await refreshUserData();
      setStatusMessage('Informations personnelles mises à jour et devise synchronisée selon votre zone.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
    } finally {
      setBusy(false);
    }
  };

  const selectedAdFreeTier =
    AD_FREE_PASS_PLANS.find((p) => p.id === adFreePlan) ?? AD_FREE_PASS_PLANS[0];

  const handleActivateAdFreePass = async () => {
    if (paymentLockRef.current) return;
    const sig = `${adFreePlan}::${adFreeOperator}`;
    if (!adFreeKeyRef.current || adFreeKeyRef.current.sig !== sig) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
      adFreeKeyRef.current = { sig, key: `adp_${firebaseUser.uid.slice(0, 8)}_${rand}` };
    }
    const idempotencyKey = adFreeKeyRef.current.key;
    const startedAt = performance.now();

    paymentLockRef.current = true;
    setBusy(true);
    setStatusMessage(null);
    setErrorMsg(null);
    setAdFreeFeedback({
      phase: 'processing',
      message: 'Activation sécurisée du Pass Sans Publicité...',
    });
    try {
      const res = await fetch('/api/passes/ad-free', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: firebaseUser.uid,
          planId: adFreePlan,
          operator: adFreeOperator,
          displayCurrency: userCurrency,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erreur activation pass.');

      const paidAmountFcfa =
        typeof data.amountFcfa === 'number' ? data.amountFcfa : selectedAdFreeTier.priceFcfa;

      const txId = sanitizeId(`adp_${data.referenceCode}`);
      await Promise.all([
        setDoc(doc(db, 'transactions', txId), {
          buyerUid: firebaseUser.uid,
          txType: 'ad_free_pass',
          operator: adFreeOperator,
          grossAmountFcfa: paidAmountFcfa,
          operatorFeeFcfa: 0,
          operatorFeePercent: 0,
          groupedDiscountApplied: false,
          appRevenueFcfa: paidAmountFcfa,
          referenceCode: data.referenceCode,
          integritySeal: data.integritySeal || '',
          itemsCount: 1,
          displayCurrency: userCurrency,
          gatewayProvider: String(data.gatewayProvider || OPERATOR_LABELS[adFreeOperator]).slice(0, 80),
          status: 'completed',
          createdAt: serverTimestamp(),
        }),
        updateDoc(doc(db, 'users', firebaseUser.uid), {
          adFreeUntil: data.expiresAt,
          updatedAt: serverTimestamp(),
        }),
      ]);

      adFreeKeyRef.current = null;
      const elapsedMs = Math.round(performance.now() - startedAt);
      const okMsg = `Pass Sans Publicité (${selectedAdFreeTier.label}) activé jusqu’au ${formatShortDate(data.expiresAt)}.`;
      setStatusMessage(`${okMsg} (${data.referenceCode}).`);
      setAdFreeFeedback({
        phase: 'success',
        message: okMsg,
        referenceCode: data.referenceCode,
        integritySeal: data.integritySeal || '',
        deduplicated: Boolean(data.deduplicated),
        elapsedMs,
        externalCheckoutUrl:
          typeof data.externalCheckoutUrl === 'string' ? data.externalCheckoutUrl : undefined,
        gatewayMode: data.gatewayMode,
      });
      await refreshUserData();
    } catch (err) {
      setAdFreeFeedback({
        phase: 'error',
        message: err instanceof Error ? err.message : 'Erreur activation pass.',
      });
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
    } finally {
      paymentLockRef.current = false;
      setBusy(false);
    }
  };

  const handleUpgradeStorage = async (tierId: string) => {
    if (paymentLockRef.current) return;
    const sig = `${tierId}::${storageOperator}`;
    if (!storageKeyRef.current || storageKeyRef.current.sig !== sig) {
      const rand =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
      storageKeyRef.current = { sig, key: `stg_${firebaseUser.uid.slice(0, 8)}_${rand}` };
    }
    const idempotencyKey = storageKeyRef.current.key;
    const startedAt = performance.now();

    paymentLockRef.current = true;
    setActiveStorageTierId(tierId);
    setBusy(true);
    setStatusMessage(null);
    setErrorMsg(null);
    setStorageFeedback({
      phase: 'processing',
      message: 'Validation et ajout sécurisé de l’extension cloud...',
    });
    try {
      const res = await fetch('/api/storage/upgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: firebaseUser.uid,
          tierId,
          operator: storageOperator,
          displayCurrency: userCurrency,
          idempotencyKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Erreur extension stockage.');

      const txId = sanitizeId(`stg_${data.referenceCode}`);
      await Promise.all([
        setDoc(doc(db, 'transactions', txId), {
          buyerUid: firebaseUser.uid,
          txType: 'storage_extension',
          operator: storageOperator,
          grossAmountFcfa: data.tier.priceFcfa,
          operatorFeeFcfa: 0,
          operatorFeePercent: 0,
          groupedDiscountApplied: false,
          appRevenueFcfa: data.tier.priceFcfa,
          referenceCode: data.referenceCode,
          integritySeal: data.integritySeal || '',
          itemsCount: 1,
          displayCurrency: userCurrency,
          gatewayProvider: String(data.gatewayProvider || OPERATOR_LABELS[storageOperator]).slice(0, 80),
          status: 'completed',
          createdAt: serverTimestamp(),
        }),
        updateDoc(doc(db, 'users', firebaseUser.uid), {
          storageLimitBytes: increment(data.tier.addedBytes),
          updatedAt: serverTimestamp(),
        }),
      ]);

      storageKeyRef.current = null;
      const elapsedMs = Math.round(performance.now() - startedAt);
      const okMsg = `Extension ${data.tier.label} ajoutée via ${OPERATOR_LABELS[storageOperator]}.`;
      setStatusMessage(`${okMsg} (${data.referenceCode}).`);
      setStorageFeedback({
        phase: 'success',
        message: okMsg,
        referenceCode: data.referenceCode,
        integritySeal: data.integritySeal || '',
        deduplicated: Boolean(data.deduplicated),
        elapsedMs,
        externalCheckoutUrl:
          typeof data.externalCheckoutUrl === 'string' ? data.externalCheckoutUrl : undefined,
        gatewayMode: data.gatewayMode,
      });
      await refreshUserData();
    } catch (err) {
      setStorageFeedback({
        phase: 'error',
        message: err instanceof Error ? err.message : 'Erreur extension stockage.',
      });
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
    } finally {
      paymentLockRef.current = false;
      setBusy(false);
    }
  };

  const handleToggleNotifications = async () => {
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        notificationsEnabled: !(userProfile.notificationsEnabled ?? true),
        updatedAt: serverTimestamp(),
      });
      await refreshUserData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
    }
  };

  const handleMarkNotifRead = async (notifId: string) => {
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid, 'notifications', notifId), {
        read: true,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/notifications/${notifId}`);
    }
  };

  const handleDeleteOwnAccount = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteAccount();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors de la suppression du compte.');
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-4">
        <div className="flex items-center gap-4">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={userProfile.displayName}
              referrerPolicy="no-referrer"
              className="w-14 h-14 rounded-2xl object-cover border-2 border-[#FF6600]"
            />
          ) : (
            <div className="w-14 h-14 rounded-2xl bg-[#FF6600] text-white font-bold text-lg flex items-center justify-center">
              {userProfile.firstName.slice(0, 1)}
              {userProfile.lastName.slice(0, 1)}
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
                {userProfile.displayName}
              </h2>
              {activeSuperfanBadges.length > 0 && (
                <span
                  title={`Badge Superfan : ${activeSuperfanBadges.length} étoile(s) · -10% sur les œuvres des artistes certificateurs pendant 1 an`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FF6600]/15 text-[#FF6600] text-xs font-bold"
                >
                  {Array.from({ length: Math.min(5, activeSuperfanBadges.length) }).map((_, i) => (
                    <Star key={i} className="w-3.5 h-3.5 fill-[#FF6600]" />
                  ))}
                  {activeSuperfanBadges.length > 5 && <span>+{activeSuperfanBadges.length - 5}</span>}
                  <span>
                    Superfan ({activeSuperfanBadges.length}{' '}
                    {activeSuperfanBadges.length > 1 ? 'étoiles' : 'étoile'})
                  </span>
                </span>
              )}
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {userProfile.country} · Compte unique actif (1/1 · {userProfile.accountType}) · ID :{' '}
              {privateInfo?.addressId || firebaseUser.email}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <button
            type="button"
            onClick={onOpenAuth}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
          >
            <UserCheck className="w-4 h-4" />
            <span>Compte (1/1)</span>
          </button>
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <LogOut className="w-4 h-4" />
            <span>Déconnexion</span>
          </button>
        </div>
      </div>

      {activeSuperfanBadges.length > 0 && (
        <div className="rounded-2xl border border-[#FF6600]/40 bg-orange-50/70 dark:bg-stone-900 p-4 space-y-2">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-[#FF6600] flex items-center gap-1.5">
              <Star className="w-4 h-4 fill-[#FF6600]" />
              <span>
                Mes Badges Superfan certifiés ({activeSuperfanBadges.length}{' '}
                {activeSuperfanBadges.length > 1 ? 'étoiles' : 'étoile'} · -10% automatique pendant 1 an)
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeSuperfanBadges.map((b) => (
              <span
                key={b.artistId}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#FF6600]/30 bg-white dark:bg-stone-950 px-3 py-1.5 text-xs"
              >
                <Star className="w-3.5 h-3.5 fill-[#FF6600] text-[#FF6600]" />
                <strong className="text-stone-900 dark:text-stone-100">{b.artistName}</strong>
                <span className="text-[#FF6600] font-semibold">-10%</span>
                <span className="text-[11px] text-stone-500">
                  jusqu’au {formatShortDate(b.expiresAt)}
                </span>
              </span>
            ))}
          </div>
        </div>
      )}

      {statusMessage && (
        <div className="rounded-xl border border-emerald-400/50 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          {statusMessage}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      <UserDashboardPanel
        onNavigateBoutique={onNavigateBoutique}
        onNavigateGalerie={onNavigateGalerie}
      />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4"
          >
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              Modifier mon profil utilisateur
            </h3>
            <div>
              <label className="block text-[11px] font-medium text-stone-500 mb-1">
                Nom affiché / Pseudo public
              </label>
              <input
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-stone-500 mb-1">Nom</label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-stone-500 mb-1">Prénom</label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-stone-500 mb-1">
                  Date de naissance (privée)
                </label>
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-stone-500 mb-1">Pays</label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                >
                  {WORLD_COUNTRIES.filter((c) => c !== 'Tous les pays').map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-stone-500 mb-1">
                Adresse ID de contact (privée)
              </label>
              <input
                type="text"
                value={addressId}
                onChange={(e) => setAddressId(e.target.value)}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono"
              />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-medium cursor-pointer hover:border-[#FF6600]">
                <Upload className="w-4 h-4 text-[#A67B5B]" />
                <span>Importer une photo</span>
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
              {photoUrl && (
                <button
                  type="button"
                  onClick={() => setPhotoUrl('')}
                  className="px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs text-stone-500 hover:text-red-500"
                >
                  Retirer la photo
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00]"
            >
              {busy ? 'Enregistrement...' : 'Enregistrer les modifications'}
            </button>
          </form>

          {/* Pass Sans Publicité (En ligne & Hors-ligne) */}
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-[#FF6600]" />
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  Pass Sans Publicité (En ligne & Hors-ligne)
                </h3>
              </div>
              <span className="font-mono font-bold text-xs text-[#FF6600]">
                {formatZoneAmount(selectedAdFreeTier.priceFcfa, userCurrency)} · {selectedAdFreeTier.shortLabel}
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              {adFreeActive
                ? `Actif jusqu’au ${formatShortDate(userProfile.adFreeUntil)}. Écoute tranquille sans aucune publicité en ligne et hors-ligne.`
                : 'Écoutez tranquillement en ligne et hors-ligne sans aucune publicité : 7 jours (25 F), 20 jours (50 F) ou 30 jours (75 F).'}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {AD_FREE_PASS_PLANS.map((tier) => (
                <button
                  key={tier.id}
                  type="button"
                  onClick={() => setAdFreePlan(tier.id)}
                  className={`p-3 rounded-xl border text-left transition-colors ${
                    adFreePlan === tier.id
                      ? 'border-[#FF6600] bg-[#FF6600]/10'
                      : 'border-stone-200 dark:border-stone-800 hover:border-[#FF6600]/50'
                  }`}
                >
                  <div className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                    {tier.label}
                  </div>
                  <div className="text-sm font-bold font-mono text-stone-900 dark:text-stone-100 mt-0.5">
                    {formatZoneAmount(tier.priceFcfa, userCurrency)}
                  </div>
                </button>
              ))}
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-2">
              <div className="flex items-center gap-2">
                <PaymentOperatorBadge operator={adFreeOperator} size="sm" />
                <select
                  value={adFreeOperator}
                  onChange={(e) => setAdFreeOperator(e.target.value as PaymentOperator)}
                  className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
                >
                  {PAYMENT_OPERATOR_GROUPS.map((grp) => (
                    <optgroup key={grp.id} label={grp.title}>
                      {grp.operators.map((op) => (
                        <option key={op} value={op}>{OPERATOR_LABELS[op]}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleActivateAdFreePass}
                className="flex-1 py-2 px-4 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {busy && adFreeFeedback.phase === 'processing'
                  ? 'Traitement sécurisé...'
                  : adFreeActive
                  ? `Prolonger (+${selectedAdFreeTier.days} jours · ${formatZoneAmount(selectedAdFreeTier.priceFcfa, userCurrency, { compact: true })})`
                  : `Activer (${selectedAdFreeTier.shortLabel} · ${formatZoneAmount(selectedAdFreeTier.priceFcfa, userCurrency)})`}
              </button>
            </div>
            <PaymentRequestStatus feedback={adFreeFeedback} />
          </div>

          {/* Delete Account Zone */}
          <div className="rounded-2xl border border-red-200 dark:border-red-900/60 bg-white dark:bg-stone-900 p-6 space-y-3">
            <div className="flex items-center gap-2 text-red-600 dark:text-red-400">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="text-base font-bold">Supprimer définitivement mon compte</h3>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Cette action efface définitivement votre compte Pyramide, vos pages Artiste/Organisateur associées et vos téléchargements hors-ligne.
            </p>
            {!confirmDeleteAccount ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteAccount(true)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="w-4 h-4" />
                <span>Supprimer mon compte</span>
              </button>
            ) : (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/40 p-3 space-y-2.5">
                <p className="text-xs font-semibold text-red-800 dark:text-red-200">
                  Confirmez-vous la suppression irréversible de votre compte et de toutes vos pages ?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAccount(false)}
                    className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDeleteOwnAccount}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700"
                  >
                    {busy ? 'Suppression...' : 'Confirmer la suppression'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Settings Menu & Active Panels */}
        <div className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-6">
          <div className="flex flex-wrap gap-1.5 border-b border-stone-100 dark:border-stone-800 pb-4">
            {[
              { id: 'legal', label: 'Informations légales', icon: Scale },
              { id: 'privacy', label: 'Confidentialité', icon: Shield },
              { id: 'ethics', label: 'Standard éthique', icon: FileText },
              { id: 'charter', label: 'Charte', icon: FileText },
              { id: 'notifications', label: `Notifications (${notifications.filter((n) => !n.read).length})`, icon: Bell },
              { id: 'storage', label: 'Pass Go (2 Go+)', icon: Cloud },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveSettingsTab(item.id as SettingsDocSection)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                    activeSettingsTab === item.id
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

          {activeSettingsTab === 'legal' && (
            <div className="space-y-4 text-sm">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Informations légales & Contacts officiels
              </h3>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                  <dt className="text-stone-500">Statut juridique</dt>
                  <dd className="font-semibold mt-0.5">{platformConfig.legalStatus}</dd>
                </div>
                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                  <dt className="text-stone-500">URL Officielle</dt>
                  <dd className="font-mono mt-0.5">{platformConfig.officialUrl || 'Non renseignée'}</dd>
                </div>
                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                  <dt className="text-stone-500">RCCM</dt>
                  <dd className="font-mono mt-0.5">{platformConfig.rccm || 'Non renseigné'}</dd>
                </div>
                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                  <dt className="text-stone-500">CEPICI</dt>
                  <dd className="font-mono mt-0.5">{platformConfig.cepici || 'Non renseigné'}</dd>
                </div>
                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                  <dt className="text-stone-500">Téléphone unique</dt>
                  <dd className="font-mono mt-0.5">{platformConfig.phone || 'Non renseigné'}</dd>
                </div>
                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                  <dt className="text-stone-500">Gmail officiel</dt>
                  <dd className="font-mono mt-0.5">{platformConfig.gmail || 'Non renseigné'}</dd>
                </div>
                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                  <dt className="text-stone-500">WhatsApp / Fax</dt>
                  <dd className="font-mono mt-0.5">
                    {platformConfig.whatsapp || '—'} · Fax : {platformConfig.fax || '—'}
                  </dd>
                </div>
                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3">
                  <dt className="text-stone-500">Réseaux (FB · IG · TikTok)</dt>
                  <dd className="mt-0.5 truncate">
                    {[platformConfig.facebook, platformConfig.instagram, platformConfig.tiktok]
                      .filter(Boolean)
                      .join(' · ') || 'Non renseignés'}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {activeSettingsTab === 'privacy' && (
            <div className="space-y-3 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Politique de confidentialité Pyramide
              </h3>
              <p>
                Vos informations personnelles (date de naissance, adresse, contrats Artiste/Production) restent strictement confidentielles et réservées à leur titulaire.
              </p>
              <p>
                La date de naissance est strictement masquée sur l’ensemble des profils publics de la plateforme.
              </p>
            </div>
          )}

          {activeSettingsTab === 'ethics' && (
            <div className="space-y-3 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Standard éthique Pyramide
              </h3>
              <p>
                Pyramide s’engage à prélever 0% de commission sur la vente des œuvres musicales afin de soutenir au maximum les artistes et leurs maisons de production grâce à la répartition automatique transparente en 3 parts.
              </p>
            </div>
          )}

          {activeSettingsTab === 'charter' && (
            <div className="space-y-3 text-sm text-stone-700 dark:text-stone-300 leading-relaxed">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Charte & Conditions d’Utilisation — {platformConfig.appName}
              </h3>
              <p className="whitespace-pre-line">
                {platformConfig.termsText?.trim()
                  ? platformConfig.termsText
                  : 'Tout contenu publié doit respecter les droits d’auteur déclarés.'}
              </p>
            </div>
          )}

          {activeSettingsTab === 'notifications' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                    Gestion des notifications
                  </h3>
                  <p className="text-xs text-stone-500">
                    Alertes artistes suivis, réponses aux commentaires et offres partenaires.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleNotifications}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold ${
                    userProfile.notificationsEnabled ?? true
                      ? 'bg-[#FF6600] text-white'
                      : 'bg-stone-200 dark:bg-stone-800 text-stone-600'
                  }`}
                >
                  {(userProfile.notificationsEnabled ?? true) ? 'Activées' : 'Désactivées'}
                </button>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-stone-500 py-4">Aucune notification reçue pour le moment.</p>
              ) : (
                <div className="divide-y divide-stone-100 dark:divide-stone-800">
                  {notifications.map((n) => (
                    <div key={n.id} className="py-3 flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-stone-900 dark:text-stone-100">{n.title}</p>
                        <p className="text-xs text-stone-600 dark:text-stone-400">{n.body}</p>
                      </div>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => handleMarkNotifRead(n.id)}
                          className="text-[11px] font-semibold text-[#FF6600] shrink-0"
                        >
                          Marquer lu
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSettingsTab === 'storage' && (
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between text-xs font-semibold mb-2">
                  <span>Stockage Cloud Pyramide</span>
                  <span className="font-mono tabular-nums">
                    {formatBytes(userProfile.storageUsedBytes)} / {formatBytes(userProfile.storageLimitBytes)} ({storagePercent}%)
                  </span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-stone-200 dark:bg-stone-800 overflow-hidden">
                  <div
                    className="h-full bg-[#FF6600] transition-all"
                    style={{ width: `${storagePercent}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400">
                  Moyen de paiement — Mobile Money &amp; Cartes e-bancaires (CinetPay &amp; Flutterwave)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {ALL_PAYMENT_OPERATORS.map((op) => {
                    const isZoneLocal = getPaymentOperatorsForCountry(
                      userProfile?.country
                    ).includes(op);
                    return (
                      <button
                        key={op}
                        type="button"
                        onClick={() => setStorageOperator(op)}
                        className={`py-2 px-2.5 rounded-xl border text-[11px] font-semibold flex items-center gap-2 text-left ${
                          storageOperator === op
                            ? 'border-[#FF6600] bg-[#FF6600]/10 text-[#FF6600]'
                            : isZoneLocal
                            ? 'border-emerald-500/50 bg-emerald-500/5 text-stone-800 dark:text-stone-100'
                            : 'border-stone-200 dark:border-stone-700'
                        }`}
                      >
                        <PaymentOperatorBadge operator={op} size="sm" />
                        <span className="truncate">{OPERATOR_LABELS[op]}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2.5">
                <p className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                  Pass Go stockage Galerie PY — 2 Go offerts à la création du compte
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {STORAGE_EXTENSION_TIERS.map((tier) => (
                    <div
                      key={tier.id}
                      className="rounded-xl border border-stone-200 dark:border-stone-800 p-3.5 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-1">
                        <div className="text-sm font-bold text-stone-900 dark:text-stone-100">
                          +{tier.addedGb} Go
                        </div>
                        <div className="text-xs font-mono tabular-nums text-[#FF6600] font-semibold">
                          {formatZoneAmount(tier.priceFcfa, userCurrency)}
                          {userCurrency !== 'XOF' && (
                            <span className="block text-[10px] text-stone-500 font-normal">
                              Base : {formatFcfa(tier.priceFcfa)}
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleUpgradeStorage(tier.id)}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-2 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 text-xs font-semibold disabled:opacity-60 disabled:cursor-not-allowed"
                      >
                        <CreditCard className="w-3.5 h-3.5" />
                        <span>
                          {busy && activeStorageTierId === tier.id && storageFeedback.phase === 'processing'
                            ? 'Traitement...'
                            : 'Acheter'}
                        </span>
                      </button>
                    </div>
                  ))}
                </div>
              </div>
              <PaymentRequestStatus feedback={storageFeedback} />
            </div>
          )}
        </div>
      </div>

      <PWAHostingCard />
    </div>
  );
};
