import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Award,
  BadgeCheck,
  BarChart3,
  Briefcase,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Film,
  Globe,
  Image as ImageIcon,
  Inbox,
  Lock,
  Megaphone,
  MessageCircle,
  Palette,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
} from 'lucide-react';
import { db, formatShortDate, handleFirestoreError, OperationType, toDateMs } from '../lib/firebase';
import { uploadLocalMediaFile } from '../lib/mediaUpload';
import {
  computeConditionsDigest,
  evaluateSecurityPosture,
  isSafeMediaOrWebUrl,
  sanitizeStrictText,
  type SecurityPostureReport,
} from '../lib/cyberShield';
import { useAuth } from '../context/AuthContext';
import { PyramideLogo } from './PyramideLogo';
import { AdminRealtimeAnalytics } from './AdminRealtimeAnalytics';
import { AudioAdStudioPanel } from './AudioAdStudioPanel';
import { DiscCertificationShowcase } from './DiscCertificationShowcase';
import { PyramideExecutiveCabinet } from './PyramideExecutiveCabinet';
import { AdminRightsDeclarationsPanel } from './AdminRightsDeclarationsPanel';
import {
  ADMIN_DISPLAY_NAME,
  AI_AUTO_APPROVAL_DELAY_MS,
  DISC_CERTIFICATION_TIERS,
  MASTER_ADMIN_EMAIL,
  OPERATOR_LABELS,
  PAGE_CERTIFICATION_CRITERIA,
  PARTNER_SPONSORS,
  SUPPORTED_DISPLAY_CURRENCIES,
  formatZoneAmount,
  sanitizeId,
} from '../shared/pyramideLogic';
import type {
  AdCampaign,
  ArtistPage,
  DiscCertificationRecord,
  DiscTier,
  OrganizerPage,
  PlatformConfig,
  PlatformFinanceConfig,
  PlatformThemeStyle,
  SupportRequest,
  SupportRequestStatus,
  TransactionRecord,
  UserPublicProfile,
} from '../types/pyramide';

type AdminTab =
  | 'stats'
  | 'accounts'
  | 'finance'
  | 'pages'
  | 'discs'
  | 'support'
  | 'cabinet'
  | 'ads'
  | 'design';

export const AdminDashboardView: React.FC = () => {
  const {
    firebaseUser,
    isSuperAdmin,
    platformConfig,
    refreshUserData,
    displayCurrency,
    activeSlot,
    slotUsers,
    switchDeviceSlot,
    signInWithGoogle,
    logoutSlot,
  } = useAuth();

  const [tab, setTab] = useState<AdminTab>('stats');
  const [users, setUsers] = useState<UserPublicProfile[]>([]);
  const [artists, setArtists] = useState<ArtistPage[]>([]);
  const [organizers, setOrganizers] = useState<OrganizerPage[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [ads, setAds] = useState<AdCampaign[]>([]);
  const [supportRequests, setSupportRequests] = useState<SupportRequest[]>([]);
  const [discCertifications, setDiscCertifications] = useState<DiscCertificationRecord[]>([]);
  const [discArtistId, setDiscArtistId] = useState('');
  const [discProjectTitle, setDiscProjectTitle] = useState('');
  const [discTier, setDiscTier] = useState<DiscTier>('or');
  const [discNote, setDiscNote] = useState('');
  const [discRefreshKey, setDiscRefreshKey] = useState(0);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, SupportRequestStatus>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteArtistId, setConfirmDeleteArtistId] = useState<string | null>(null);
  const [confirmDeleteOrgId, setConfirmDeleteOrgId] = useState<string | null>(null);
  const [confirmDeleteAllPages, setConfirmDeleteAllPages] = useState(false);
  const [confirmResetCounters, setConfirmResetCounters] = useState(false);
  const [confirmDeleteAdId, setConfirmDeleteAdId] = useState<string | null>(null);
  const [confirmDeleteAllAds, setConfirmDeleteAllAds] = useState(false);
  const [confirmDeletePromoId, setConfirmDeletePromoId] = useState<string | null>(null);
  const [copiedLegalDossier, setCopiedLegalDossier] = useState(false);
  const [accountSearch, setAccountSearch] = useState('');
  const [slot2Busy, setSlot2Busy] = useState(false);

  const [financeConfig, setFinanceConfig] = useState<PlatformFinanceConfig>({
    bankName: '',
    accountHolder: '',
    ibanOrAccountNumber: '',
    swiftBic: '',
    mobileMoneySettlementNumber: '',
    apiCleAccountLabel: '',
    apiCleAccountNumber: '',
    cinetpayAccountLabel: '',
    cinetpayAccountNumber: '',
    flutterwaveAccountLabel: '',
    flutterwaveAccountNumber: '',
    gatewayFeeTransparencyNote: '',
  });

  const [designForm, setDesignForm] = useState<PlatformConfig>(platformConfig);
  const [securityReport, setSecurityReport] = useState<SecurityPostureReport | null>(null);
  const [serverSealResult, setServerSealResult] = useState<string | null>(null);
  const [logoUploading, setLogoUploading] = useState(false);
  const [themeAnimationUploading, setThemeAnimationUploading] = useState(false);
  const [gatewayStatus, setGatewayStatus] = useState<{
    officialLiveMode?: boolean;
    transparentFeesEnabled?: boolean;
    hasRealMerchantKeys?: boolean;
    aggregators?: {
      apiCle?: boolean;
      cinetpay: boolean;
      flutterwave: boolean;
      paystack: boolean;
      stripe: boolean;
    };
    apiCleChecklist?: {
      merchantIdConfigured: boolean;
      secretKeyConfigured: boolean;
      endpointUrlConfigured: boolean;
      endpointUrlValid: boolean;
      settlementAccountConfigured: boolean;
    };
    settlementAccounts?: {
      apiCle?: { provider: string; configured: boolean; accountRefMasked: string; covers: string };
      cinetpay?: { provider: string; configured: boolean; accountRefMasked: string; covers: string };
      flutterwave?: { provider: string; configured: boolean; accountRefMasked: string; covers: string };
    };
    liveGateways: {
      orangeMoney: boolean;
      mtnMomo: boolean;
      moovMoney: boolean;
      wave: boolean;
      tmoney?: boolean;
      flooz?: boolean;
      telecelCash?: boolean;
      airtelMoney?: boolean;
      mpesa?: boolean;
      opay?: boolean;
      bankCard?: boolean;
    };
  } | null>(null);
  const [apiCleTestBusy, setApiCleTestBusy] = useState(false);
  const [apiCleTestError, setApiCleTestError] = useState<string | null>(null);
  const [apiCleTestResult, setApiCleTestResult] = useState<{
    ok: boolean;
    statusLabel: string;
    httpStatus: number | null;
    latencyMs: number;
    checkedAt: string;
    message: string;
    checks: Array<{
      key: string;
      label: string;
      required: boolean;
      ok: boolean;
      detail: string;
    }>;
  } | null>(null);

  // Campagne Pub (WhatsApp PY bLOOd -> 1 semaine sous bannière PY bLOOd)
  const [adPartnerName, setAdPartnerName] = useState('Orange');
  const [adTitle, setAdTitle] = useState('');
  const [adBody, setAdBody] = useState('');
  const [adMediaFile, setAdMediaFile] = useState<File | null>(null);
  const [adLogoFile, setAdLogoFile] = useState<File | null>(null);

  useEffect(() => {
    setDesignForm(platformConfig);
  }, [platformConfig]);

  useEffect(() => {
    let cancelled = false;
    evaluateSecurityPosture(designForm)
      .then((report) => {
        if (!cancelled) setSecurityReport(report);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [designForm]);

  const loadAdminData = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      const [uSnap, aSnap, oSnap, tSnap, adSnap, reqSnap, discSnap, finSnap] = await Promise.all([
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'artistPages'), limit(100))),
        getDocs(query(collection(db, 'organizerPages'), limit(100))),
        getDocs(query(collection(db, 'transactions'), limit(100))),
        getDocs(query(collection(db, 'ads'), limit(50))),
        getDocs(query(collection(db, 'supportRequests'), limit(100))),
        getDocs(query(collection(db, 'discCertifications'), limit(50))),
        getDoc(doc(db, 'appConfig', 'finance')),
      ]);
      setUsers(uSnap.docs.map((d) => d.data() as UserPublicProfile));
      setArtists(aSnap.docs.map((d) => ({ ...(d.data() as ArtistPage), id: d.id })));
      setOrganizers(oSnap.docs.map((d) => ({ ...(d.data() as OrganizerPage), id: d.id })));
      setTransactions(
        tSnap.docs
          .map((d) => ({ ...(d.data() as TransactionRecord), id: d.id }))
          .sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt))
      );
      setAds(adSnap.docs.map((d) => ({ ...(d.data() as AdCampaign), id: d.id })));
      setSupportRequests(
        reqSnap.docs
          .map((d) => ({ ...(d.data() as SupportRequest), id: d.id }))
          .sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt))
      );
      setDiscCertifications(
        discSnap.docs.map((d) => ({ ...(d.data() as Omit<DiscCertificationRecord, 'id'>), id: d.id }))
      );
      if (finSnap.exists()) {
        setFinanceConfig(finSnap.data() as PlatformFinanceConfig);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'adminDashboard');
    }
  }, [isSuperAdmin]);

  const refreshGatewayStatus = useCallback(() => {
    fetch('/api/payments/gateways')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.liveGateways) setGatewayStatus(data);
      })
      .catch(() => {});
  }, []);

  const handleTestApiCleConnection = useCallback(async () => {
    if (!firebaseUser) {
      setApiCleTestError('Reconnectez-vous avec votre compte administrateur pour lancer le test.');
      return;
    }
    setApiCleTestBusy(true);
    setApiCleTestError(null);
    try {
      const idToken = await firebaseUser.getIdToken();
      const resp = await fetch('/api/payments/gateways/test', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
      });
      const data = await resp.json().catch(() => null);
      if (!resp.ok) {
        setApiCleTestError(data?.error || 'Impossible de lancer la vérification serveur.');
        return;
      }
      setApiCleTestResult(data);
      refreshGatewayStatus();
    } catch {
      setApiCleTestError('Erreur réseau lors de la vérification serveur.');
    } finally {
      setApiCleTestBusy(false);
    }
  }, [firebaseUser, refreshGatewayStatus]);

  useEffect(() => {
    loadAdminData();
    refreshGatewayStatus();
  }, [loadAdminData, refreshGatewayStatus]);

  // Protocole de continuité : auto-approbation IA après 1 heure sans réponse du Fondateur
  useEffect(() => {
    if (!isSuperAdmin || (artists.length === 0 && organizers.length === 0)) return;
    const nowMs = Date.now();
    const expiredArtists = artists.filter((a) => {
      const pending =
        a.authenticityStatus === 'pending' ||
        a.eligibilityStatus === 'pending' ||
        (!a.isCertified && a.certificationStatus === 'pending');
      if (!pending) return false;
      const submittedMs = toDateMs(a.authenticitySubmittedAt || a.updatedAt || a.createdAt);
      return submittedMs > 0 && nowMs - submittedMs >= AI_AUTO_APPROVAL_DELAY_MS;
    });
    const expiredOrganizers = organizers.filter((o) => {
      const pending =
        o.eligibilityStatus === 'pending' ||
        (!o.isCertified && o.certificationStatus === 'pending');
      if (!pending) return false;
      const submittedMs = toDateMs(o.updatedAt || o.createdAt);
      return submittedMs > 0 && nowMs - submittedMs >= AI_AUTO_APPROVAL_DELAY_MS;
    });
    if (expiredArtists.length === 0 && expiredOrganizers.length === 0) return;

    let cancelled = false;
    const runAutoApproval = async () => {
      const nowIso = new Date().toISOString();
      for (const a of expiredArtists) {
        try {
          await updateDoc(doc(db, 'artistPages', a.id), {
            eligibilityStatus: 'approved',
            isCertified: true,
            certificationStatus: 'approved',
            authenticityStatus: 'verified',
            autoApprovedByAi: true,
            autoApprovedAt: nowIso,
            updatedAt: serverTimestamp(),
          });
          if (a.ownerId) {
            await addDoc(collection(db, 'users', a.ownerId, 'notifications'), {
              uid: a.ownerId,
              title: '✅ Certification & éligibilité approuvées (Direction IA)',
              body: `Votre dossier pour « ${a.stageName} » a été traité et approuvé par la Direction IA Pyramide après 1 heure sans réponse du Fondateur, conformément au protocole et à la légalité.`,
              category: 'system',
              read: false,
              createdAt: serverTimestamp(),
            }).catch(() => {});
          }
        } catch {
          // ignore individual failure
        }
      }
      for (const o of expiredOrganizers) {
        try {
          await updateDoc(doc(db, 'organizerPages', o.id), {
            eligibilityStatus: 'approved',
            isCertified: true,
            certificationStatus: 'approved',
            autoApprovedByAi: true,
            autoApprovedAt: nowIso,
            updatedAt: serverTimestamp(),
          });
          if (o.ownerId) {
            await addDoc(collection(db, 'users', o.ownerId, 'notifications'), {
              uid: o.ownerId,
              title: '✅ Certification & éligibilité approuvées (Direction IA)',
              body: `Votre page « ${o.organizationName} » a été approuvée par la Direction IA Pyramide après 1 heure sans réponse du Fondateur, conformément au protocole et à la légalité.`,
              category: 'system',
              read: false,
              createdAt: serverTimestamp(),
            }).catch(() => {});
          }
        } catch {
          // ignore individual failure
        }
      }
      if (!cancelled) {
        const artistIds = new Set(expiredArtists.map((x) => x.id));
        const orgIds = new Set(expiredOrganizers.map((x) => x.id));
        setArtists((prev) =>
          prev.map((a) =>
            artistIds.has(a.id)
              ? {
                  ...a,
                  eligibilityStatus: 'approved',
                  isCertified: true,
                  certificationStatus: 'approved',
                  authenticityStatus: 'verified',
                  autoApprovedByAi: true,
                  autoApprovedAt: nowIso,
                }
              : a
          )
        );
        setOrganizers((prev) =>
          prev.map((o) =>
            orgIds.has(o.id)
              ? {
                  ...o,
                  eligibilityStatus: 'approved',
                  isCertified: true,
                  certificationStatus: 'approved',
                  autoApprovedByAi: true,
                  autoApprovedAt: nowIso,
                }
              : o
          )
        );
        setStatusMsg(
          `Protocole 1h : ${expiredArtists.length + expiredOrganizers.length} dossier(s) approuvé(s) par la Direction IA en votre absence.`
        );
      }
    };
    void runAutoApproval();
    return () => {
      cancelled = true;
    };
  }, [isSuperAdmin, artists, organizers]);

  const stats = useMemo(() => {
    const totalStreams = artists.reduce((sum, a) => sum + (a.streamsCount || 0), 0);
    const totalSales = artists.reduce((sum, a) => sum + (a.salesCount || 0), 0);
    const totalAppRevenue = transactions.reduce((sum, t) => sum + (t.appRevenueFcfa || 0), 0);
    const totalGrossVolume = transactions.reduce((sum, t) => sum + (t.grossAmountFcfa || 0), 0);

    const usersByCountry: Record<string, number> = {};
    users.forEach((u) => {
      usersByCountry[u.country] = (usersByCountry[u.country] || 0) + 1;
    });
    return { totalStreams, totalSales, totalAppRevenue, totalGrossVolume, usersByCountry };
  }, [artists, transactions, users]);

  if (!isSuperAdmin) {
    return (
      <div className="rounded-2xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-8 text-center space-y-2">
        <ShieldCheck className="w-8 h-8 text-red-600 mx-auto" />
        <h2 className="text-lg font-bold text-red-800 dark:text-red-200">
          Accès strictement réservé à {ADMIN_DISPLAY_NAME}
        </h2>
        <p className="text-xs text-red-700 dark:text-red-300">
          Authentification Google OAuth 2.0 requise avec le compte maître ({MASTER_ADMIN_EMAIL}).
        </p>
      </div>
    );
  }

  const handleSaveFinance = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await setDoc(doc(db, 'appConfig', 'finance'), {
        bankName: financeConfig.bankName.trim(),
        accountHolder: financeConfig.accountHolder.trim(),
        ibanOrAccountNumber: financeConfig.ibanOrAccountNumber.trim(),
        swiftBic: financeConfig.swiftBic.trim(),
        mobileMoneySettlementNumber: financeConfig.mobileMoneySettlementNumber.trim(),
        apiCleAccountLabel: (financeConfig.apiCleAccountLabel || '').trim().slice(0, 120),
        apiCleAccountNumber: (financeConfig.apiCleAccountNumber || '').trim().slice(0, 120),
        cinetpayAccountLabel: (financeConfig.cinetpayAccountLabel || '').trim().slice(0, 120),
        cinetpayAccountNumber: (financeConfig.cinetpayAccountNumber || '').trim().slice(0, 120),
        flutterwaveAccountLabel: (financeConfig.flutterwaveAccountLabel || '').trim().slice(0, 120),
        flutterwaveAccountNumber: (financeConfig.flutterwaveAccountNumber || '').trim().slice(0, 120),
        gatewayFeeTransparencyNote: (financeConfig.gatewayFeeTransparencyNote || '').trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
      setStatusMsg('Comptes dédiés (API clé, CinetPay, Flutterwave) et compte de réception sauvegardés.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appConfig/finance');
    } finally {
      setBusy(false);
    }
  };

  const buildSanitizedPlatformPayload = async (
    form: PlatformConfig,
    preLaunchOverride?: boolean
  ) => {
    const safeAppName = sanitizeStrictText(form.appName, 80) || 'Pyramide';
    const safeTerms = sanitizeStrictText(form.termsText || '', 4500);
    const safeLogo = (form.logoUrl || '').trim();
    if (safeLogo && !isSafeMediaOrWebUrl(safeLogo)) {
      throw new Error('URL du logo non autorisée pour des raisons de sécurité.');
    }
    const conditionsHash = await computeConditionsDigest({
      termsText: safeTerms || sanitizeStrictText(form.slogan, 160),
    });

    return {
      appName: safeAppName,
      slogan: sanitizeStrictText(form.slogan, 160),
      legalStatus: sanitizeStrictText(form.legalStatus, 120),
      officialUrl: sanitizeStrictText(form.officialUrl, 240),
      rccm: sanitizeStrictText(form.rccm, 120),
      cepici: sanitizeStrictText(form.cepici, 120),
      phone: sanitizeStrictText(form.phone, 60),
      gmail: sanitizeStrictText(form.gmail, 120),
      facebook: sanitizeStrictText(form.facebook, 240),
      whatsapp: sanitizeStrictText(form.whatsapp, 120),
      instagram: sanitizeStrictText(form.instagram, 240),
      tiktok: sanitizeStrictText(form.tiktok, 240),
      fax: sanitizeStrictText(form.fax, 60),
      primaryColor: /^#[0-9A-Fa-f]{6}$/.test(form.primaryColor || '') ? form.primaryColor : '#FF6600',
      secondaryColor: /^#[0-9A-Fa-f]{6}$/.test(form.secondaryColor || '')
        ? form.secondaryColor
        : '#A67B5B',
      backgroundColor: /^#[0-9A-Fa-f]{6}$/.test(form.backgroundColor || '')
        ? form.backgroundColor
        : '',
      surfaceColor: /^#[0-9A-Fa-f]{6}$/.test(form.surfaceColor || '') ? form.surfaceColor : '',
      logoUrl: safeLogo.slice(0, 200000),
      themeStyle: (form.themeStyle || 'cyber_pro') as PlatformThemeStyle,
      themeAnimationUrl:
        form.themeAnimationUrl && isSafeMediaOrWebUrl(form.themeAnimationUrl.trim())
          ? form.themeAnimationUrl.trim().slice(0, 200000)
          : '',
      themeAnimationName: sanitizeStrictText(form.themeAnimationName || '', 120),
      themeAnimationType:
        form.themeAnimationType === 'video' || form.themeAnimationType === 'image'
          ? form.themeAnimationType
          : 'none',
      heroBannerTitle: sanitizeStrictText(form.heroBannerTitle, 140),
      heroBannerSubtitle: sanitizeStrictText(form.heroBannerSubtitle, 280),
      footerText: sanitizeStrictText(form.footerText || '', 300),
      termsText: safeTerms,
      conditionsHash,
      cyberShieldEnabled: form.cyberShieldEnabled !== false,
      antiPiracyStrictMode: form.antiPiracyStrictMode !== false,
      watermarkDrmEnabled: form.watermarkDrmEnabled !== false,
      preLaunchMode: preLaunchOverride !== undefined ? preLaunchOverride : form.preLaunchMode !== false,
      hiddenPromoIds: Array.isArray(form.hiddenPromoIds) ? form.hiddenPromoIds.slice(0, 30) : [],
      updatedAt: serverTimestamp(),
    };
  };

  const handleSaveDesignAndLegal = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload = await buildSanitizedPlatformPayload(designForm);
      await setDoc(doc(db, 'appConfig', 'platform'), payload, { merge: true });
      await refreshUserData();
      setStatusMsg(
        `Design, logo, textes et paramètres globaux enregistrés et synchronisés pour tous les appareils.`
      );
    } catch (err) {
      if (err instanceof Error && !err.message.includes('permission')) {
        setErrorMsg(err.message);
      } else {
        handleFirestoreError(err, OperationType.WRITE, 'appConfig/platform');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogoFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLogoUploading(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const uploaded = await uploadLocalMediaFile(file, { fastUpload: true });
      const newLogoUrl = uploaded.mediaUrl;
      setDesignForm((prev) => ({ ...prev, logoUrl: newLogoUrl }));
      try {
        window.localStorage.setItem('pyramide_verified_logo_url_v1', newLogoUrl);
      } catch {
        // ignore storage errors
      }
      await setDoc(
        doc(db, 'appConfig', 'platform'),
        { logoUrl: newLogoUrl, updatedAt: serverTimestamp() },
        { merge: true }
      );
      await refreshUserData();
      setStatusMsg(
        uploaded.storageProvider === 'server'
          ? 'Logo importé et appliqué immédiatement sur tous les appareils.'
          : 'Logo sauvegardé sur le cloud et appliqué immédiatement sur tous les appareils.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur lors de l'import du logo.");
    } finally {
      setLogoUploading(false);
    }
  };

  const handleThemeAnimationUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setThemeAnimationUploading(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadLocalMediaFile(file);
      const isVideo =
        file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name);
      setDesignForm((prev) => ({
        ...prev,
        themeAnimationUrl: uploaded.mediaUrl,
        themeAnimationName: file.name.slice(0, 120),
        themeAnimationType: isVideo ? 'video' : 'image',
      }));
      setStatusMsg(
        `Modèle d’animation "${file.name}" importé ! Cliquez sur "Enregistrer la configuration globale" pour l’appliquer à tous les comptes.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Erreur lors de l'import du fichier d'animation."
      );
    } finally {
      setThemeAnimationUploading(false);
    }
  };

  const handleVerifyServerConditionsSeal = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/security/verify-conditions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appName: designForm.appName,
          primaryColor: designForm.primaryColor,
          termsText: designForm.termsText || designForm.slogan,
        }),
      });
      if (!res.ok) throw new Error('Échec de vérification cryptographique serveur.');
      const data = await res.json();
      setDesignForm((prev) => ({ ...prev, conditionsHash: data.conditionsHash }));
      setServerSealResult(`Sceau serveur validé : ${data.conditionsHash} · Signature ${data.serverHmac}`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur de vérification.');
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePreLaunchMode = async () => {
    const nextPreLaunch = !(platformConfig.preLaunchMode !== false);
    setBusy(true);
    setStatusMsg(null);
    try {
      const payload = await buildSanitizedPlatformPayload(designForm, nextPreLaunch);
      await setDoc(doc(db, 'appConfig', 'platform'), payload);
      await refreshUserData();
      setStatusMsg(
        nextPreLaunch
          ? 'Mode Test Pré-lancement activé : toutes les validations et publications de test sont ouvertes.'
          : 'Mode Lancement Officiel activé : validations manuelles et vérifications email strictes.'
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'appConfig/platform');
    } finally {
      setBusy(false);
    }
  };

  const handleResetAllCountersAndGoLive = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const [artistsSnap, orgsSnap, worksSnap, txSnap, adsSnap] = await Promise.all([
        getDocs(collection(db, 'artistPages')),
        getDocs(collection(db, 'organizerPages')),
        getDocs(collection(db, 'works')),
        getDocs(collection(db, 'transactions')),
        getDocs(collection(db, 'ads')),
      ]);

      let resetOps = 0;

      // 1. Reset artist pages + their posts + fan interaction counters
      for (const artistDoc of artistsSnap.docs) {
        const [postsSnap, fansSnap] = await Promise.all([
          getDocs(collection(db, 'artistPages', artistDoc.id, 'posts')),
          getDocs(collection(db, 'artistPages', artistDoc.id, 'fans')),
        ]);
        await Promise.all([
          updateDoc(artistDoc.ref, {
            streamsCount: 0,
            salesCount: 0,
            viewsCount: 0,
            likesCount: 0,
            followersCount: 0,
            updatedAt: serverTimestamp(),
          }),
          ...postsSnap.docs.map((p) =>
            updateDoc(p.ref, {
              likesCount: 0,
              viewsCount: 0,
              commentsCount: 0,
              sharesCount: 0,
              updatedAt: serverTimestamp(),
            })
          ),
          ...fansSnap.docs.map((f) =>
            updateDoc(f.ref, {
              purchasesCount: 0,
              likesCount: 0,
              streamsCount: 0,
              commentsCount: 0,
              sharesCount: 0,
              updatedAt: serverTimestamp(),
            })
          ),
        ]);
        resetOps += 1 + postsSnap.size + fansSnap.size;
      }

      // 2. Reset organizer announcement counters
      for (const orgDoc of orgsSnap.docs) {
        const annSnap = await getDocs(collection(db, 'organizerPages', orgDoc.id, 'announcements'));
        await Promise.all(
          annSnap.docs.map((a) =>
            updateDoc(a.ref, {
              likesCount: 0,
              viewsCount: 0,
              commentsCount: 0,
              sharesCount: 0,
              updatedAt: serverTimestamp(),
            })
          )
        );
        resetOps += annSnap.size;
      }

      // 3. Reset works, ads impressions, and delete pre-launch test transactions
      await Promise.all([
        ...worksSnap.docs.map((w) =>
          updateDoc(w.ref, {
            streamsCount: 0,
            salesCount: 0,
            viewsCount: 0,
            likesCount: 0,
            updatedAt: serverTimestamp(),
          })
        ),
        ...adsSnap.docs.map((ad) =>
          updateDoc(ad.ref, {
            impressions: 0,
            updatedAt: serverTimestamp(),
          })
        ),
        ...txSnap.docs.map((tx) => deleteDoc(tx.ref)),
      ]);
      resetOps += worksSnap.size + adsSnap.size;

      // 4. Switch global config to Official Live Mode (preLaunchMode: false)
      const payload = await buildSanitizedPlatformPayload(designForm, false);
      await setDoc(doc(db, 'appConfig', 'platform'), payload);

      setConfirmResetCounters(false);
      await Promise.all([loadAdminData(), refreshUserData()]);
      setStatusMsg(
        `Remise à zéro terminée et Mode Officiel activé : ${txSnap.size} transaction(s) de test supprimée(s), ${resetOps} compteur(s) remis à 0 sur tous les tableaux de bord.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'resetAllCounters');
    } finally {
      setBusy(false);
    }
  };

  const handleArtistEligibility = async (
    artistId: string,
    eligibilityStatus: 'approved' | 'suspended'
  ) => {
    try {
      await updateDoc(doc(db, 'artistPages', artistId), {
        eligibilityStatus,
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadAdminData(), refreshUserData()]);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artistPages/${artistId}`);
    }
  };

  const handleActivateArtistFullValidation = async (artist: ArtistPage) => {
    const expiresAt =
      artist.subscriptionPlan !== 'none' && artist.subscriptionExpiresAt
        ? artist.subscriptionExpiresAt
        : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    try {
      await updateDoc(doc(db, 'artistPages', artist.id), {
        eligibilityStatus: 'approved',
        isCertified: true,
        certificationStatus: 'approved',
        subscriptionPlan: artist.subscriptionPlan === 'none' ? '12m' : artist.subscriptionPlan,
        subscriptionExpiresAt: expiresAt,
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadAdminData(), refreshUserData()]);
      setStatusMsg(`Page Artiste "${artist.stageName}" entièrement validée (éligibilité, certification et abonnement).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artistPages/${artist.id}`);
    }
  };

  const handleToggleCertification = async (artist: ArtistPage) => {
    const nextCert = !artist.isCertified;
    try {
      await updateDoc(doc(db, 'artistPages', artist.id), {
        isCertified: nextCert,
        certificationStatus: nextCert ? 'approved' : 'none',
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadAdminData(), refreshUserData()]);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artistPages/${artist.id}`);
    }
  };

  const handleOrganizerEligibility = async (
    orgId: string,
    eligibilityStatus: 'approved' | 'suspended'
  ) => {
    try {
      await updateDoc(doc(db, 'organizerPages', orgId), {
        eligibilityStatus,
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadAdminData(), refreshUserData()]);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `organizerPages/${orgId}`);
    }
  };

  const handleActivateOrganizerFullValidation = async (org: OrganizerPage) => {
    const expiresAt =
      org.subscriptionPlan !== 'none' && org.subscriptionExpiresAt
        ? org.subscriptionExpiresAt
        : new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    try {
      await updateDoc(doc(db, 'organizerPages', org.id), {
        eligibilityStatus: 'approved',
        isCertified: true,
        certificationStatus: 'approved',
        subscriptionPlan: org.subscriptionPlan === 'none' ? '12m' : org.subscriptionPlan,
        subscriptionExpiresAt: expiresAt,
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadAdminData(), refreshUserData()]);
      setStatusMsg(`Page Organisateur "${org.organizationName}" entièrement validée (éligibilité, certification et abonnement).`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `organizerPages/${org.id}`);
    }
  };

  const handleToggleOrganizerCertification = async (org: OrganizerPage) => {
    const nextCert = !org.isCertified;
    try {
      await updateDoc(doc(db, 'organizerPages', org.id), {
        isCertified: nextCert,
        certificationStatus: nextCert ? 'approved' : 'none',
        updatedAt: serverTimestamp(),
      });
      await Promise.all([loadAdminData(), refreshUserData()]);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `organizerPages/${org.id}`);
    }
  };

  const handleValidateAllPages = async () => {
    setBusy(true);
    setStatusMsg(null);
    const defaultExpires = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    try {
      await Promise.all([
        ...artists.map((a) =>
          updateDoc(doc(db, 'artistPages', a.id), {
            eligibilityStatus: 'approved',
            isCertified: true,
            certificationStatus: 'approved',
            subscriptionPlan: a.subscriptionPlan === 'none' ? '12m' : a.subscriptionPlan,
            subscriptionExpiresAt:
              a.subscriptionPlan !== 'none' && a.subscriptionExpiresAt
                ? a.subscriptionExpiresAt
                : defaultExpires,
            updatedAt: serverTimestamp(),
          })
        ),
        ...organizers.map((o) =>
          updateDoc(doc(db, 'organizerPages', o.id), {
            eligibilityStatus: 'approved',
            isCertified: true,
            certificationStatus: 'approved',
            subscriptionPlan: o.subscriptionPlan === 'none' ? '12m' : o.subscriptionPlan,
            subscriptionExpiresAt:
              o.subscriptionPlan !== 'none' && o.subscriptionExpiresAt
                ? o.subscriptionExpiresAt
                : defaultExpires,
            updatedAt: serverTimestamp(),
          })
        ),
      ]);
      await Promise.all([loadAdminData(), refreshUserData()]);
      setStatusMsg(
        `Toutes les validations ont été activées (${artists.length} page(s) artiste(s) et ${organizers.length} page(s) organisateur(s)).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'validateAllPages');
    } finally {
      setBusy(false);
    }
  };

  const deleteArtistPageCascade = async (
    artist: ArtistPage,
    remainingArtists: ArtistPage[],
    remainingOrganizers: OrganizerPage[]
  ) => {
    const [postsSnap, storiesSnap, changesSnap, fansSnap, worksSnap] = await Promise.all([
      getDocs(collection(db, 'artistPages', artist.id, 'posts')),
      getDocs(collection(db, 'artistPages', artist.id, 'stories')),
      getDocs(collection(db, 'artistPages', artist.id, 'productionChanges')),
      getDocs(collection(db, 'artistPages', artist.id, 'fans')),
      getDocs(query(collection(db, 'works'), where('artistId', '==', artist.id))),
    ]);

    for (const postDoc of postsSnap.docs) {
      const commentsSnap = await getDocs(
        collection(db, 'artistPages', artist.id, 'posts', postDoc.id, 'comments')
      );
      await Promise.all(commentsSnap.docs.map((c) => deleteDoc(c.ref)));
      await deleteDoc(postDoc.ref);
    }

    await Promise.all([
      ...storiesSnap.docs.map((s) => deleteDoc(s.ref)),
      ...changesSnap.docs.map((c) => deleteDoc(c.ref)),
      ...fansSnap.docs.map((f) => deleteDoc(f.ref)),
      ...worksSnap.docs.map((w) => deleteDoc(w.ref)),
      deleteDoc(doc(db, 'artistPages', artist.id, 'legal', 'contract')).catch(() => {}),
    ]);

    await deleteDoc(doc(db, 'artistPages', artist.id));

    const stillHasArtist = remainingArtists.some(
      (a) => a.ownerId === artist.ownerId && a.id !== artist.id
    );
    const stillHasOrg = remainingOrganizers.some((o) => o.ownerId === artist.ownerId);
    const nextType = stillHasArtist ? 'artist' : stillHasOrg ? 'organizer' : 'fan';
    await updateDoc(doc(db, 'users', artist.ownerId), {
      accountType: nextType,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  };

  const deleteOrganizerPageCascade = async (
    org: OrganizerPage,
    remainingArtists: ArtistPage[],
    remainingOrganizers: OrganizerPage[]
  ) => {
    const annSnap = await getDocs(collection(db, 'organizerPages', org.id, 'announcements'));
    await Promise.all(annSnap.docs.map((a) => deleteDoc(a.ref)));
    await deleteDoc(doc(db, 'organizerPages', org.id));

    const stillHasArtist = remainingArtists.some((a) => a.ownerId === org.ownerId);
    const stillHasOrg = remainingOrganizers.some(
      (o) => o.ownerId === org.ownerId && o.id !== org.id
    );
    const nextType = stillHasArtist ? 'artist' : stillHasOrg ? 'organizer' : 'fan';
    await updateDoc(doc(db, 'users', org.ownerId), {
      accountType: nextType,
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  };

  const clearDeviceLockIfMatches = (pageId?: string) => {
    try {
      if (!pageId) {
        window.localStorage.removeItem('pyramide_device_page_lock_v1');
        return;
      }
      const raw = window.localStorage.getItem('pyramide_device_page_lock_v1');
      if (!raw) return;
      const parsed = JSON.parse(raw) as { pageId?: string };
      if (!parsed.pageId || parsed.pageId === pageId) {
        window.localStorage.removeItem('pyramide_device_page_lock_v1');
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleDeleteArtistPage = async (artist: ArtistPage) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteArtistPageCascade(artist, artists, organizers);
      clearDeviceLockIfMatches(artist.id);
      setConfirmDeleteArtistId(null);
      await Promise.all([loadAdminData(), refreshUserData()]);
      setStatusMsg(`La Page Artiste "${artist.stageName}" et ses œuvres ont été supprimées.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `artistPages/${artist.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteOrganizerPage = async (org: OrganizerPage) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteOrganizerPageCascade(org, artists, organizers);
      clearDeviceLockIfMatches(org.id);
      setConfirmDeleteOrgId(null);
      await Promise.all([loadAdminData(), refreshUserData()]);
      setStatusMsg(`La Page Organisateur "${org.organizationName}" et ses annonces ont été supprimées.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `organizerPages/${org.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAllExistingPages = async () => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      for (const a of artists) {
        await deleteArtistPageCascade(a, [], []);
      }
      for (const o of organizers) {
        await deleteOrganizerPageCascade(o, [], []);
      }
      // Nettoyer d'éventuelles œuvres orphelines restantes
      const remainingWorksSnap = await getDocs(query(collection(db, 'works'), limit(100)));
      if (!remainingWorksSnap.empty) {
        await Promise.all(remainingWorksSnap.docs.map((w) => deleteDoc(w.ref)));
      }
      clearDeviceLockIfMatches();
      setConfirmDeleteAllPages(false);
      await Promise.all([loadAdminData(), refreshUserData()]);
      setStatusMsg('Toutes les pages existantes et leurs contenus associés ont été supprimés de l’application.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'deleteAllExistingPages');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAd = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!adMediaFile || !adLogoFile || !adPartnerName.trim() || !adTitle.trim()) {
      setErrorMsg('Veuillez renseigner le nom du partenaire, son logo, le titre et le fichier image ou vidéo.');
      return;
    }

    setBusy(true);
    const adId = sanitizeId(`ad_${Date.now()}`);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 1 semaine exacte
    const mediaType: 'image' | 'video' = adMediaFile.type.startsWith('video/') ? 'video' : 'image';

    try {
      const [mediaRes, logoRes] = await Promise.all([
        uploadLocalMediaFile(adMediaFile),
        uploadLocalMediaFile(adLogoFile),
      ]);

      await setDoc(doc(db, 'ads', adId), {
        partnerName: adPartnerName.trim(),
        partnerLogoUrl: logoRes.mediaUrl,
        mediaType,
        mediaUrl: mediaRes.mediaUrl,
        title: adTitle.trim(),
        body: adBody.trim(),
        ctaLabel: 'Partenaire officiel',
        active: true,
        impressions: 0,
        expiresAt,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setAdTitle('');
      setAdBody('');
      setAdMediaFile(null);
      setAdLogoFile(null);
      setStatusMsg(`Campagne partenaire publiée pour 1 semaine sous la bannière ${ADMIN_DISPLAY_NAME}.`);
      await loadAdminData();
    } catch (err) {
      if (err instanceof Error && !err.message.includes('permission')) {
        setErrorMsg(err.message);
      } else {
        handleFirestoreError(err, OperationType.CREATE, `ads/${adId}`);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAd = async (ad: AdCampaign) => {
    try {
      await updateDoc(doc(db, 'ads', ad.id), {
        active: !ad.active,
        updatedAt: serverTimestamp(),
      });
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `ads/${ad.id}`);
    }
  };

  const handleDeleteAd = async (adId: string) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await deleteDoc(doc(db, 'ads', adId));
      setConfirmDeleteAdId(null);
      setStatusMsg('Campagne publicitaire supprimée définitivement.');
      await loadAdminData();
    } catch (err) {
      setErrorMsg('Impossible de supprimer cette campagne publicitaire.');
      handleFirestoreError(err, OperationType.DELETE, `ads/${adId}`);
    } finally {
      setBusy(false);
    }
  };

  const hiddenPromoIds = useMemo(
    () => new Set(Array.isArray(platformConfig.hiddenPromoIds) ? platformConfig.hiddenPromoIds : []),
    [platformConfig.hiddenPromoIds]
  );

  const handleDeleteInternalPromo = async (promoId: 'locodjro-90s' | 'official-90s' | 'radio-py-20s', label: string) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await fetch(`/api/promo/${promoId}`, { method: 'DELETE' }).catch(() => {});
      const nextHidden = Array.from(new Set([...(platformConfig.hiddenPromoIds || []), promoId]));
      await setDoc(
        doc(db, 'appConfig', 'platform'),
        {
          ...platformConfig,
          hiddenPromoIds: nextHidden,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setConfirmDeletePromoId(null);
      await refreshUserData();
      setStatusMsg(`Publicité interne « ${label} » supprimée.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Impossible de supprimer cette publicité.');
    } finally {
      setBusy(false);
    }
  };

  const handleConnectAdminSlot2 = async () => {
    setSlot2Busy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await signInWithGoogle(2);
      setStatusMsg('2e compte connecté avec succès sur cet appareil (réservé administrateur PY bLOOd).');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Connexion du 2e compte annulée.');
    } finally {
      setSlot2Busy(false);
    }
  };

  const handleDeleteAllAds = async () => {
    if (ads.length === 0) return;
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await Promise.all(ads.map((ad) => deleteDoc(doc(db, 'ads', ad.id))));
      setConfirmDeleteAllAds(false);
      setConfirmDeleteAdId(null);
      setStatusMsg(`${ads.length} campagne(s) publicitaire(s) supprimée(s).`);
      await loadAdminData();
    } catch (err) {
      setErrorMsg('Erreur lors de la suppression globale des campagnes.');
      handleFirestoreError(err, OperationType.DELETE, 'ads');
    } finally {
      setBusy(false);
    }
  };

  const legalDossierText = useMemo(() => {
    const email = (designForm.gmail || MASTER_ADMIN_EMAIL || 'mohamedys044@gmail.com').trim();
    const officialUrl = (designForm.officialUrl || 'https://pyramideblood.com').trim();
    const appName = (designForm.appName || 'Pyramide').trim();
    const holder = (financeConfig.accountHolder || ADMIN_DISPLAY_NAME).trim();
    const status = (designForm.legalStatus || 'Plateforme musicale et événementielle — Entreprise individuelle / À compléter').trim();
    const rccm = (designForm.rccm || 'À renseigner (ex: CI-ABJ-...)').trim();
    const cepici = (designForm.cepici || 'À renseigner (numéro CEPICI)').trim();
    const phone = (designForm.phone || 'À renseigner (+225...)').trim();
    const whatsapp = (designForm.whatsapp || phone).trim();
    const bank = (financeConfig.bankName || 'À renseigner').trim();
    const iban = (financeConfig.ibanOrAccountNumber || 'À renseigner').trim();
    const swift = (financeConfig.swiftBic || 'À renseigner').trim();
    const momo = (financeConfig.mobileMoneySettlementNumber || 'À renseigner').trim();

    return [
      `DOSSIER MARCHAND & COORDONNÉES LÉGALES — ${appName.toUpperCase()}`,
      `Généré le : ${new Date().toLocaleDateString('fr-FR')}`,
      `Destinataires : CinetPay · Flutterwave · API clé (activation des débits réels)`,
      ``,
      `1. IDENTITÉ DE L'ENTREPRISE`,
      `- Nom commercial : ${appName} (${ADMIN_DISPLAY_NAME})`,
      `- Titulaire / Responsable : ${holder}`,
      `- Statut juridique : ${status}`,
      `- Site officiel : ${officialUrl}`,
      `- RCCM : ${rccm}`,
      `- CEPICI / Identifiant fiscal : ${cepici}`,
      ``,
      `2. COORDONNÉES DE CONTACT`,
      `- Email officiel : ${email}`,
      `- Téléphone : ${phone}`,
      `- WhatsApp support : ${whatsapp}`,
      `- Facebook : ${designForm.facebook || 'Non renseigné'}`,
      `- Instagram : ${designForm.instagram || 'Non renseigné'}`,
      `- TikTok : ${designForm.tiktok || 'Non renseigné'}`,
      ``,
      `3. COMPTES DE RÈGLEMENT & REVERSEMENT`,
      `- Banque : ${bank}`,
      `- Titulaire du compte : ${holder}`,
      `- IBAN / N° de compte : ${iban}`,
      `- SWIFT / BIC : ${swift}`,
      `- Mobile Money règlement : ${momo}`,
      `- Compte API clé : ${financeConfig.apiCleAccountNumber || 'À attribuer par le prestataire'}`,
      `- Compte CinetPay : ${financeConfig.cinetpayAccountNumber || 'À attribuer par CinetPay'}`,
      `- Compte Flutterwave : ${financeConfig.flutterwaveAccountNumber || 'À attribuer par Flutterwave'}`,
      ``,
      `4. ACTIVITÉ & GRILLE TARIFAIRE DÉCLARÉE`,
      `- Nature : Distribution digitale musicale, clips, abonnements pages créateurs, Pass PUB.`,
      `- Tarifs indicatifs : Single 50 F · Mix Projet 500 F · Album 1 000 F · Clip 200 F · Pass PUB 25 F/7j, 50 F/20j, 75 F/30j.`,
      `- Transparence frais : Les frais d'agrégateur sont affichés et déduits de façon transparente.`,
      ``,
      `5. PIÈCES JUSTIFICATIVES À JOINDRE AU PRESTATAIRE`,
      `- Pièce d'identité du dirigeant (${holder})`,
      `- Registre de commerce (RCCM) et fiche CEPICI (si personne morale)`,
      `- RIB / Relevé de compte Mobile Money marchand`,
      `- URL publique en ligne : ${officialUrl}`,
    ].join('\n');
  }, [designForm, financeConfig]);

  const handleCopyLegalDossier = async () => {
    try {
      await navigator.clipboard.writeText(legalDossierText);
    } catch {
      // ignore clipboard fallback issues
    }
    setCopiedLegalDossier(true);
    setStatusMsg('Fiche de coordonnées légales copiée dans le presse-papiers.');
    window.setTimeout(() => setCopiedLegalDossier(false), 2400);
  };

  const handleDownloadLegalDossier = () => {
    const blob = new Blob([legalDossierText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Pyramide_Dossier_Legal_Marchand.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatusMsg('Dossier légal marchand téléchargé (Pyramide_Dossier_Legal_Marchand.txt).');
  };

  const evaluateArtistCertificationScore = (a: ArtistPage) => {
    const checks: Record<string, boolean> = {
      identity_cni: Boolean(a.cniNumber && a.cniNumber.trim().length >= 5),
      selfie_30s: Boolean(a.selfieVideoUrl && a.selfieVideoUrl.trim().length > 0),
      email_confirmed: Boolean(a.emailConfirmed && a.authenticityEmail),
      payout_ready: Boolean(a.artistTransactionNumber && a.productionTransactionNumber),
      active_audience: (a.followersCount || 0) >= 50 || (a.streamsCount || 0) + (a.viewsCount || 0) >= 100,
      clean_compliance: a.eligibilityStatus !== 'suspended',
    };
    const score = PAGE_CERTIFICATION_CRITERIA.reduce(
      (sum, crit) => sum + (checks[crit.id] ? crit.weight : 0),
      0
    );
    const recommendation =
      score >= 80
        ? 'Recommandé pour Certification officielle'
        : score >= 50
          ? 'Dossier partiel — vérifier les preuves manquantes'
          : 'Preuves insuffisantes avant certification';
    return { checks, score, recommendation };
  };

  const handleApproveAuthenticityAndPage = async (a: ArtistPage) => {
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await updateDoc(doc(db, 'artistPages', a.id), {
        authenticityStatus: 'verified',
        eligibilityStatus: 'approved',
        updatedAt: serverTimestamp(),
      });
      if (a.ownerId) {
        await addDoc(collection(db, 'users', a.ownerId, 'notifications'), {
          uid: a.ownerId,
          title: 'Authenticité vérifiée par PY bLOOd',
          body: `Votre page artiste « ${a.stageName} » a passé la vérification d’authenticité et est approuvée.`,
          category: 'system',
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      setStatusMsg(`Authenticité et éligibilité validées pour « ${a.stageName} ».`);
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artistPages/${a.id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleAwardDisc = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetArtist = artists.find((a) => a.id === discArtistId);
    if (!targetArtist) {
      setErrorMsg('Sélectionnez un artiste à mettre en vitrine.');
      return;
    }
    if (!discProjectTitle.trim()) {
      setErrorMsg('Saisissez le titre du projet certifié.');
      return;
    }
    const tierMeta = DISC_CERTIFICATION_TIERS.find((t) => t.id === discTier) ?? DISC_CERTIFICATION_TIERS[0];
    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await addDoc(collection(db, 'discCertifications'), {
        artistId: targetArtist.id,
        artistOwnerId: targetArtist.ownerId,
        artistName: targetArtist.stageName,
        projectTitle: discProjectTitle.trim().slice(0, 140),
        tier: discTier,
        streamsAtAward: targetArtist.streamsCount || 0,
        salesAtAward: targetArtist.salesCount || 0,
        awardedBy: 'Mamadou SY (027PYB0001) · PY bLOOd',
        note: discNote.trim().slice(0, 300),
        awardedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'artistPages', targetArtist.id), {
        awardedDiscsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      if (targetArtist.ownerId) {
        await addDoc(collection(db, 'users', targetArtist.ownerId, 'notifications'), {
          uid: targetArtist.ownerId,
          title: `${tierMeta.emoji} Félicitations ! ${tierMeta.label} en vitrine`,
          body: `PY bLOOd met en vitrine honorifique votre exploit « ${discProjectTitle.trim()} » avec le ${tierMeta.label} (${(targetArtist.streamsCount || 0).toLocaleString('fr-FR')} streams). Distinction sans récompense financière ni matérielle.`,
          category: 'system',
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
      }
      setDiscProjectTitle('');
      setDiscNote('');
      setDiscRefreshKey((k) => k + 1);
      setStatusMsg(`${tierMeta.label} publié en vitrine honorifique pour « ${targetArtist.stageName} » (aucune récompense).`);
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'discCertifications');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDisc = async (rec: DiscCertificationRecord) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await deleteDoc(doc(db, 'discCertifications', rec.id));
      setDiscRefreshKey((k) => k + 1);
      setStatusMsg(`Certification « ${rec.projectTitle} » retirée de la vitrine.`);
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `discCertifications/${rec.id}`);
    } finally {
      setBusy(false);
    }
  };

  const buildAiSupportReply = (req: SupportRequest): string => {
    const opener = `Bonjour ${req.pageName}, merci d'avoir contacté PY bLOOd (traité avec l'assistance de Monguibi Roxane SY · 027PYB0800).`;
    if (req.category === 'certification') {
      return `${opener} Nous avons bien reçu votre demande de certification pour « ${req.subject} ». Assurez-vous que votre numéro CNI, votre selfie vidéo 30s, votre courriel confirmé et vos coordonnées Mobile Money sont bien renseignés dans votre onglet Authenticité afin que nous finalisions votre validation.`;
    }
    if (req.category === 'paiement') {
      return `${opener} Votre demande financière concernant « ${req.subject} » est en cours de vérification auprès de la DGF (Cheick Oumar SY · 027PYB0201). Rappel : Label (25% Artiste / 40% Prod / 10% Beatmaker / 5% Manager / 5% Éditeur / 15% Feat) ou Indépendant (40% Artiste / 10% Manager / 20% Beatmaker / 10% Éditeur / 20% Feat) avec -1,5% frais d’agrégation chez la production. Nous revenons vers vous dès confirmation du flux.`;
    }
    if (req.category === 'reclamation') {
      return `${opener} Nous comprenons votre réclamation concernant « ${req.subject} » et prenons le dossier en priorité. Notre équipe vérifie les éléments enregistrés et mettra tout en œuvre pour apporter une solution rapide et équitable.`;
    }
    return `${opener} Votre demande « ${req.subject} » est bien prise en compte. Nous effectuons les vérifications nécessaires et restons à votre écoute pour toute précision complémentaire. L’équipe Pyramide bL💿📀d.`;
  };

  const handleRespondSupportRequest = async (req: SupportRequest) => {
    const nextStatus = statusDrafts[req.id] || (replyDrafts[req.id]?.trim() ? 'resolved' : req.status);
    const replyText = (replyDrafts[req.id] ?? req.adminReply ?? '').trim();

    setBusy(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (replyText) {
        payload.adminReply = replyText.slice(0, 2500);
        payload.respondedAt = new Date().toISOString();
      }
      await updateDoc(doc(db, 'supportRequests', req.id), payload);
      setStatusMsg(`Réponse enregistrée pour la requête "${req.subject}".`);
      await loadAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `supportRequests/${req.id}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#FF6600] mb-1">
            <ShieldCheck className="w-4 h-4" />
            <span>{ADMIN_DISPLAY_NAME} · Administrateur Maître OAuth 2.0</span>
          </div>
          <h2 className="text-2xl font-bold text-stone-900 dark:text-stone-100">
            Console {ADMIN_DISPLAY_NAME} — Pyramide
          </h2>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'stats', label: 'Utilisation globale', icon: BarChart3 },
            { id: 'cabinet', label: 'Cabinet IA (8 Dir.)', icon: Briefcase },
            { id: 'pages', label: 'Validations & Pages', icon: Building2 },
            { id: 'discs', label: `Certification Disc (${discCertifications.length})`, icon: Award },
            { id: 'support', label: `Retours & Réclamations (${supportRequests.filter((r) => r.status === 'open').length})`, icon: Inbox },
            { id: 'accounts', label: `Comptes & 2e Accès (${users.length})`, icon: Lock },
            { id: 'finance', label: 'Finances & Banque', icon: Wallet },
            { id: 'ads', label: 'Campagne Pub', icon: Megaphone },
            { id: 'design', label: 'Design, Logo & Paramètres', icon: Palette },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id as AdminTab)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  tab === item.id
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

      {statusMsg && (
        <div className="rounded-xl border border-emerald-400/50 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {tab === 'accounts' && (
        <div className="space-y-6">
          {/* Double Compte exclusif Admin */}
          <div className="rounded-2xl border border-[#FF6600]/40 bg-orange-50/70 dark:bg-stone-900 p-6 space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Double compte exclusif Administrateur (2 comptes / 2 pages sur cet appareil)
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Seul votre compte administrateur ({MASTER_ADMIN_EMAIL}) peut connecter et basculer entre 2 comptes et gérer jusqu’à 2 pages sur le même appareil. Les autres utilisateurs restent strictement limités à 1 compte et 1 page.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {([1, 2] as const).map((slotNum) => {
                const summary = slotUsers[slotNum];
                const isActive = activeSlot === slotNum;
                return (
                  <div
                    key={slotNum}
                    className={`rounded-xl border p-4 space-y-3 ${
                      isActive
                        ? 'border-[#FF6600] bg-white dark:bg-stone-950'
                        : 'border-stone-200 dark:border-stone-700 bg-white/80 dark:bg-stone-950/60'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#FF6600]">
                        Compte #{slotNum} {isActive ? '· Actif' : ''}
                      </span>
                      {summary && (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          Connecté
                        </span>
                      )}
                    </div>
                    {summary ? (
                      <>
                        <div>
                          <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                            {summary.displayName}
                          </p>
                          <p className="text-xs text-stone-500 truncate">{summary.email}</p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {!isActive && (
                            <button
                              type="button"
                              onClick={() => switchDeviceSlot(slotNum)}
                              className="px-3 py-1.5 rounded-lg bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
                            >
                              Basculer sur ce compte
                            </button>
                          )}
                          {slotNum === 2 && (
                            <button
                              type="button"
                              onClick={() => void logoutSlot(2)}
                              className="px-3 py-1.5 rounded-lg border border-red-400 text-red-600 dark:text-red-400 text-xs font-semibold"
                            >
                              Déconnecter Compte #2
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-xs text-stone-500">Aucun 2e compte connecté pour le moment.</p>
                        <button
                          type="button"
                          disabled={slot2Busy}
                          onClick={() => void handleConnectAdminSlot2()}
                          className="px-3.5 py-2 rounded-lg bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] disabled:opacity-50"
                        >
                          {slot2Busy ? 'Connexion...' : 'Connecter un 2e compte Google'}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Liste complète des comptes & données */}
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-bold">
                  Tous les comptes enregistrés ({users.length})
                </h3>
                <p className="text-xs text-stone-500">
                  Accès administrateur complet aux profils, rôles, pays, Pass PUB et stockage.
                </p>
              </div>
              <input
                type="text"
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
                placeholder="Rechercher un nom, pays ou rôle..."
                className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs w-full sm:w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 dark:border-stone-800 text-stone-500">
                    <th className="py-2 pr-3 font-semibold">Utilisateur</th>
                    <th className="py-2 pr-3 font-semibold">Rôle</th>
                    <th className="py-2 pr-3 font-semibold">Pays</th>
                    <th className="py-2 pr-3 font-semibold">Stockage</th>
                    <th className="py-2 pr-3 font-semibold">Pass PUB</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                  {users
                    .filter((u) => {
                      const s = accountSearch.trim().toLowerCase();
                      if (!s) return true;
                      return (
                        (u.displayName || '').toLowerCase().includes(s) ||
                        (u.country || '').toLowerCase().includes(s) ||
                        (u.accountType || '').toLowerCase().includes(s) ||
                        (u.uid || '').toLowerCase().includes(s)
                      );
                    })
                    .map((u) => {
                      const hasPass = u.adFreeUntil && Date.parse(u.adFreeUntil) > Date.now();
                      return (
                        <tr key={u.uid}>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-stone-900 dark:text-stone-100">{u.displayName || 'Sans nom'}</p>
                            <p className="text-[10px] font-mono text-stone-400">{u.uid.slice(0, 12)}...</p>
                          </td>
                          <td className="py-2.5 pr-3 capitalize">{u.accountType || 'fan'}</td>
                          <td className="py-2.5 pr-3">{u.country || '—'}</td>
                          <td className="py-2.5 pr-3 font-mono">
                            {((u.storageUsedBytes || 0) / (1024 * 1024)).toFixed(1)} Mo / {((u.storageLimitBytes || 0) / (1024 * 1024 * 1024)).toFixed(1)} Go
                          </td>
                          <td className="py-2.5 pr-3">
                            {hasPass ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-semibold">Actif</span>
                            ) : (
                              <span className="text-stone-400">Standard</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'stats' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
              <p className="text-xs text-stone-500">Utilisateurs inscrits</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1">{users.length}</p>
            </div>
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
              <p className="text-xs text-stone-500">Écoutes streaming totales</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1">{stats.totalStreams}</p>
            </div>
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
              <p className="text-xs text-stone-500">Ventes d’œuvres</p>
              <p className="text-2xl font-bold font-mono tabular-nums mt-1">{stats.totalSales}</p>
            </div>
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5">
              <p className="text-xs text-stone-500">Revenus Pyramide (Abos/Pass/Cloud)</p>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#FF6600] mt-1">
                {formatZoneAmount(stats.totalAppRevenue, displayCurrency)}
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-[#FF6600]/35 bg-orange-50/70 dark:bg-stone-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#FF6600]">
                <RefreshCw className="w-4 h-4" />
                <span>
                  {platformConfig.preLaunchMode !== false
                    ? 'Fin des tests · Passer en Mode Officiel'
                    : 'Mode Lancement Officiel ACTIF'}
                </span>
              </div>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                Remet à zéro tous les compteurs (vues, likes, écoutes, ventes, abonnés, impressions pub, statistiques fans) et supprime les transactions de test pour démarrer tous les tableaux de bord à 0.
              </p>
            </div>
            {!confirmResetCounters ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmResetCounters(true)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Remettre tous les compteurs à zéro</span>
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleResetAllCountersAndGoLive}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold whitespace-nowrap"
                >
                  {busy ? 'Remise à zéro...' : 'Confirmer la remise à zéro'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmResetCounters(false)}
                  className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold whitespace-nowrap"
                >
                  Annuler
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-3">
            <h3 className="text-base font-bold">Répartition des comptes par pays</h3>
            {Object.keys(stats.usersByCountry).length === 0 ? (
              <p className="text-xs text-stone-500">Aucune donnée utilisateur enregistrée.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {Object.entries(stats.usersByCountry).map(([c, count]) => (
                  <div key={c} className="rounded-xl bg-stone-50 dark:bg-stone-950 p-3 flex justify-between text-xs">
                    <span>{c}</span>
                    <strong className="font-mono tabular-nums">{count}</strong>
                  </div>
                ))}
              </div>
            )}
          </div>

          <AdminRealtimeAnalytics
            isSuperAdmin={isSuperAdmin}
            displayCurrency={displayCurrency}
          />
        </div>
      )}

      {tab === 'finance' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Globe className="w-5 h-5 text-[#FF6600]" />
                <div>
                  <h3 className="text-base font-bold">
                    Passerelles Afrique de l’Ouest &amp; Accessibilité Régionale
                  </h3>
                  <p className="text-xs text-stone-500">
                    Accès Afrique · Paiements directs ou transferts programmés artiste sur Orange Money, MTN MoMo, Moov Money et Wave.
                  </p>
                </div>
              </div>
              <span
                className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                  gatewayStatus?.hasRealMerchantKeys
                    ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                }`}
              >
                {gatewayStatus?.hasRealMerchantKeys
                  ? `Mode Officiel Live connecté · ${SUPPORTED_DISPLAY_CURRENCIES.length} devises`
                  : `Mode Officiel prêt · Clés marchand serveur en attente`}
              </span>
            </div>

            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/35 px-4 py-3 text-xs leading-relaxed text-amber-900 dark:text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span>
                <strong>Débits réels sécurisés :</strong> aucun débit bancaire ou Mobile Money réel ne peut légalement ni techniquement être exécuté sans clés API marchandes valides délivrées par un prestataire agréé (<strong>API clé</strong>, <strong>CinetPay</strong> ou <strong>Flutterwave</strong>). Préparez votre dossier marchand à partir de vos coordonnées légales pour obtenir ces clés et activer le mode réel automatiquement.
              </span>
              <button
                type="button"
                onClick={() => setTab('design')}
                className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-bold"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Ouvrir la fiche légale</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              {[
                {
                  key: 'apiCle',
                  name: 'API clé',
                  desc: gatewayStatus?.settlementAccounts?.apiCle?.covers || 'Agrégation Mobile Money & cartes multi-pays.',
                  live: Boolean(gatewayStatus?.aggregators?.apiCle),
                  envRef: gatewayStatus?.settlementAccounts?.apiCle?.accountRefMasked,
                  savedAccount: financeConfig.apiCleAccountNumber,
                },
                {
                  key: 'cinetpay',
                  name: 'CinetPay',
                  desc: gatewayStatus?.settlementAccounts?.cinetpay?.covers || 'Orange, MTN, Moov, Wave, T-Money, Flooz, Cartes.',
                  live: Boolean(gatewayStatus?.aggregators?.cinetpay),
                  envRef: gatewayStatus?.settlementAccounts?.cinetpay?.accountRefMasked,
                  savedAccount: financeConfig.cinetpayAccountNumber,
                },
                {
                  key: 'flutterwave',
                  name: 'Flutterwave',
                  desc: gatewayStatus?.settlementAccounts?.flutterwave?.covers || 'Visa, Mastercard, Verve, Telecel, Airtel, M-Pesa, OPay.',
                  live: Boolean(gatewayStatus?.aggregators?.flutterwave),
                  envRef: gatewayStatus?.settlementAccounts?.flutterwave?.accountRefMasked,
                  savedAccount: financeConfig.flutterwaveAccountNumber,
                },
              ].map((inst) => (
                <div
                  key={inst.key}
                  className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-3.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-stone-900 dark:text-stone-100">{inst.name}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                        inst.live
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      }`}
                    >
                      {inst.live ? 'Live actif' : 'Clés serveur requises'}
                    </span>
                  </div>
                  <p className="text-[11px] text-stone-600 dark:text-stone-400">{inst.desc}</p>
                  <p className="text-[10px] font-mono text-stone-500">
                    Compte spécial : {inst.savedAccount || inst.envRef || 'Non renseigné'}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
              {[
                { name: 'Orange Money', live: Boolean(gatewayStatus?.liveGateways.orangeMoney) },
                { name: 'MTN MoMo', live: Boolean(gatewayStatus?.liveGateways.mtnMomo) },
                { name: 'Moov Money / Flooz', live: Boolean(gatewayStatus?.liveGateways.moovMoney) },
                { name: 'Wave / T-Money', live: Boolean(gatewayStatus?.liveGateways.wave || gatewayStatus?.liveGateways.tmoney) },
                { name: 'Telecel Cash', live: Boolean(gatewayStatus?.liveGateways.telecelCash) },
                { name: 'Airtel Money', live: Boolean(gatewayStatus?.liveGateways.airtelMoney) },
                { name: 'M-Pesa / OPay', live: Boolean(gatewayStatus?.liveGateways.mpesa || gatewayStatus?.liveGateways.opay) },
                { name: 'Cartes e-bancaires', live: Boolean(gatewayStatus?.liveGateways.bankCard) },
              ].map((gw) => (
                <div
                  key={gw.name}
                  className="rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3 py-2 flex items-center justify-between gap-2"
                >
                  <span className="font-semibold truncate">{gw.name}</span>
                  <span className={gw.live ? 'text-emerald-600 font-bold' : 'text-amber-600 font-semibold'}>
                    {gw.live ? '● Live' : '○ Attente'}
                  </span>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-[#FF6600]/25 bg-stone-50 dark:bg-stone-950 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <h4 className="text-xs font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-[#FF6600]" />
                    Connexion &amp; vérification — Passerelle API Clé
                  </h4>
                  <p className="text-[11px] text-stone-600 dark:text-stone-400">
                    Ajoutez vos identifiants dans <strong>AI Studio → Paramètres → Secrets</strong> (jamais dans le code ni dans la discussion), puis lancez la vérification serveur sans aucun débit.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleTestApiCleConnection}
                  disabled={apiCleTestBusy}
                  className="shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FF6600] hover:bg-[#e55c00] disabled:opacity-60 text-white text-[11px] font-bold"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${apiCleTestBusy ? 'animate-spin' : ''}`} />
                  <span>{apiCleTestBusy ? 'Vérification en cours...' : 'Tester la connexion serveur'}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
                {[
                  {
                    key: 'API_CLE_MERCHANT_ID',
                    label: 'Identifiant marchand',
                    ok: Boolean(gatewayStatus?.apiCleChecklist?.merchantIdConfigured),
                    required: true,
                    badge: gatewayStatus?.apiCleChecklist?.merchantIdConfigured ? 'Configuré' : 'Manquant',
                  },
                  {
                    key: 'API_CLE_SECRET_KEY',
                    label: 'Clé secrète',
                    ok: Boolean(gatewayStatus?.apiCleChecklist?.secretKeyConfigured),
                    required: true,
                    badge: gatewayStatus?.apiCleChecklist?.secretKeyConfigured ? 'Configuré' : 'Manquant',
                  },
                  {
                    key: 'API_CLE_ENDPOINT_URL',
                    label: 'URL HTTPS passerelle',
                    ok: Boolean(gatewayStatus?.apiCleChecklist?.endpointUrlValid),
                    required: true,
                    badge: !gatewayStatus?.apiCleChecklist?.endpointUrlConfigured
                      ? 'Manquant'
                      : gatewayStatus?.apiCleChecklist?.endpointUrlValid
                        ? 'HTTPS valide'
                        : 'URL invalide',
                  },
                  {
                    key: 'API_CLE_SETTLEMENT_ACCOUNT',
                    label: 'Compte de règlement',
                    ok: Boolean(gatewayStatus?.apiCleChecklist?.settlementAccountConfigured),
                    required: false,
                    badge: gatewayStatus?.apiCleChecklist?.settlementAccountConfigured ? 'Configuré' : 'Optionnel',
                  },
                ].map((item) => (
                  <div
                    key={item.key}
                    className="rounded-lg border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 px-3 py-2 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold text-stone-800 dark:text-stone-200 truncate">
                        {item.key}
                      </span>
                      <span
                        className={`shrink-0 px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          item.ok
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : item.required
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    </div>
                    <p className="text-[10px] text-stone-500">{item.label}</p>
                  </div>
                ))}
              </div>

              {apiCleTestError && (
                <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-[11px] text-red-700 dark:text-red-300">
                  {apiCleTestError}
                </div>
              )}

              {apiCleTestResult && (
                <div
                  className={`rounded-lg border px-3.5 py-3 text-[11px] space-y-1.5 ${
                    apiCleTestResult.ok
                      ? 'border-emerald-300 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                      : 'border-amber-300 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold flex items-center gap-1.5">
                      {apiCleTestResult.ok ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <ShieldAlert className="w-3.5 h-3.5" />
                      )}
                      {apiCleTestResult.statusLabel}
                    </span>
                    <span className="font-mono text-[10px] opacity-80">
                      {apiCleTestResult.httpStatus !== null ? `HTTP ${apiCleTestResult.httpStatus} · ` : ''}
                      {apiCleTestResult.latencyMs} ms ·{' '}
                      {new Date(apiCleTestResult.checkedAt).toLocaleTimeString('fr-FR')}
                    </span>
                  </div>
                  <p className="leading-relaxed">{apiCleTestResult.message}</p>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <form
              onSubmit={handleSaveFinance}
              className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4"
            >
              <h3 className="text-base font-bold">Comptes spéciaux &amp; Réception Pyramide</h3>
              <input type="text" required placeholder="Banque réceptrice *" value={financeConfig.bankName} onChange={(e) => setFinanceConfig({ ...financeConfig, bankName: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
              <input type="text" required placeholder="Titulaire du compte *" value={financeConfig.accountHolder} onChange={(e) => setFinanceConfig({ ...financeConfig, accountHolder: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
              <input type="text" required placeholder="IBAN / Numéro de compte *" value={financeConfig.ibanOrAccountNumber} onChange={(e) => setFinanceConfig({ ...financeConfig, ibanOrAccountNumber: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono" />
              <input type="text" placeholder="Code SWIFT / BIC" value={financeConfig.swiftBic} onChange={(e) => setFinanceConfig({ ...financeConfig, swiftBic: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono" />
              <input type="text" placeholder="N° Mobile Money de centralisation" value={financeConfig.mobileMoneySettlementNumber} onChange={(e) => setFinanceConfig({ ...financeConfig, mobileMoneySettlementNumber: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono" />

              <div className="pt-3 border-t border-stone-200 dark:border-stone-800 space-y-2.5">
                <p className="text-xs font-bold text-[#FF6600]">
                  Comptes dédiés des institutions (sans clés secrètes)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input type="text" maxLength={120} placeholder="Intitulé compte API clé" value={financeConfig.apiCleAccountLabel || ''} onChange={(e) => setFinanceConfig({ ...financeConfig, apiCleAccountLabel: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs" />
                  <input type="text" maxLength={120} placeholder="N° compte spécial API clé" value={financeConfig.apiCleAccountNumber || ''} onChange={(e) => setFinanceConfig({ ...financeConfig, apiCleAccountNumber: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs font-mono" />
                  <input type="text" maxLength={120} placeholder="Intitulé compte CinetPay" value={financeConfig.cinetpayAccountLabel || ''} onChange={(e) => setFinanceConfig({ ...financeConfig, cinetpayAccountLabel: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs" />
                  <input type="text" maxLength={120} placeholder="N° compte spécial CinetPay" value={financeConfig.cinetpayAccountNumber || ''} onChange={(e) => setFinanceConfig({ ...financeConfig, cinetpayAccountNumber: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs font-mono" />
                  <input type="text" maxLength={120} placeholder="Intitulé compte Flutterwave" value={financeConfig.flutterwaveAccountLabel || ''} onChange={(e) => setFinanceConfig({ ...financeConfig, flutterwaveAccountLabel: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs" />
                  <input type="text" maxLength={120} placeholder="N° compte spécial Flutterwave" value={financeConfig.flutterwaveAccountNumber || ''} onChange={(e) => setFinanceConfig({ ...financeConfig, flutterwaveAccountNumber: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs font-mono" />
                </div>
                <textarea
                  rows={2}
                  maxLength={400}
                  placeholder="Note de transparence des frais (API clé, CinetPay, Flutterwave)"
                  value={financeConfig.gatewayFeeTransparencyNote || ''}
                  onChange={(e) => setFinanceConfig({ ...financeConfig, gatewayFeeTransparencyNote: e.target.value })}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
                />
              </div>

              <button type="submit" disabled={busy} className="w-full py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold">
                Enregistrer les comptes spéciaux &amp; réception
              </button>
            </form>

            <div className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
              <h3 className="text-base font-bold">Journal des transactions financières ({transactions.length})</h3>
              {transactions.length === 0 ? (
                <p className="text-xs text-stone-500">Aucune transaction enregistrée pour le moment.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b border-stone-200 dark:border-stone-800 text-stone-500">
                        <th className="py-2 pr-3">Référence</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Passerelle</th>
                        <th className="py-2 pr-3 text-right">Total</th>
                        <th className="py-2 pr-3 text-right">Frais (Prod.)</th>
                        <th className="py-2 pr-3 text-right">Part Artiste</th>
                        <th className="py-2 pr-3 text-right">Prod. / ayants droit net</th>
                        <th className="py-2 text-right">Pyramide</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                      {transactions.map((t) => (
                        <tr key={t.id}>
                          <td className="py-2 pr-3 font-mono">{t.referenceCode}</td>
                          <td className="py-2 pr-3">{t.txType}</td>
                          <td className="py-2 pr-3">
                            {OPERATOR_LABELS[t.operator] || t.operator}
                            {t.displayCurrency && t.displayCurrency !== 'XOF' ? ` (${t.displayCurrency})` : ''}
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatZoneAmount(t.grossAmountFcfa, displayCurrency)}</td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">
                            {formatZoneAmount(t.operatorFeeFcfa, displayCurrency)} ({t.operatorFeePercent}%)
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatZoneAmount(t.artistShareFcfa || 0, displayCurrency)}</td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums">{formatZoneAmount(t.productionShareFcfa || 0, displayCurrency)}</td>
                          <td className="py-2 text-right font-mono tabular-nums text-[#FF6600]">{formatZoneAmount(t.appRevenueFcfa, displayCurrency)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'pages' && (
        <div className="space-y-6">
          <div className="rounded-2xl border border-[#FF6600]/40 bg-orange-50/70 dark:bg-stone-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold text-[#FF6600]">
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {platformConfig.preLaunchMode !== false
                    ? 'Mode Test Pré-lancement ACTIF'
                    : 'Mode Lancement Officiel ACTIF'}
                </span>
              </div>
              <p className="text-xs text-stone-600 dark:text-stone-300">
                {platformConfig.preLaunchMode !== false
                  ? 'Les testeurs peuvent publier leurs œuvres, activer leurs pages, tester les paiements et envoyer des retours avant la sortie officielle.'
                  : 'Validation manuelle stricte des pages, abonnements et vérifications email requises.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleValidateAllPages}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                Tout valider en 1 clic ({artists.length + organizers.length} page(s))
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleTogglePreLaunchMode}
                className="px-4 py-2 rounded-xl bg-[#FF6600] hover:bg-[#e55c00] text-white text-xs font-semibold"
              >
                {platformConfig.preLaunchMode !== false
                  ? 'Passer en Mode Officiel'
                  : 'Réactiver Mode Pré-lancement'}
              </button>
              {artists.length + organizers.length > 0 && !confirmDeleteAllPages && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDeleteAllPages(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-red-300 dark:border-red-900 bg-white dark:bg-stone-950 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Supprimer toutes les pages existantes</span>
                </button>
              )}
            </div>
          </div>

          {confirmDeleteAllPages && (
            <div className="rounded-2xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-red-800 dark:text-red-200 font-medium">
                Confirmer la suppression définitive de toutes les pages existantes ({artists.length} Artiste(s), {organizers.length} Organisateur(s)) ainsi que leurs œuvres, stories, posts et annonces ?
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleDeleteAllExistingPages}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                >
                  {busy ? 'Suppression...' : 'Confirmer tout supprimer'}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDeleteAllPages(false)}
                  className="px-4 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs font-semibold"
                >
                  Annuler
                </button>
              </div>
            </div>
          )}

          <AdminRightsDeclarationsPanel artists={artists} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
              <h3 className="text-base font-bold">Pages Artistes ({artists.length})</h3>
              {artists.length === 0 ? (
                <p className="text-xs text-stone-500">Aucune demande de Page Artiste reçue.</p>
              ) : (
                <div className="space-y-3">
                  {artists.map((a) => {
                    const evalScore = evaluateArtistCertificationScore(a);
                    return (
                    <div key={a.id} className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-sm">{a.stageName}</span>
                          {a.isCertified && <BadgeCheck className="w-4 h-4 text-[#FF6600]" />}
                        </div>
                        <span className="text-xs text-stone-500">
                          Éligibilité : <strong>{a.eligibilityStatus}</strong> · Authenticité :{' '}
                          <strong>{a.authenticityStatus || 'none'}</strong>
                        </span>
                      </div>
                      {(a.autoApprovedByAi ||
                        a.authenticityStatus === 'pending' ||
                        a.eligibilityStatus === 'pending' ||
                        (!a.isCertified && a.certificationStatus === 'pending')) && (
                        <div className="flex flex-wrap gap-1.5">
                          {a.autoApprovedByAi && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-sky-500/15 border border-sky-500/30 px-2.5 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-300">
                              Approuvé par Direction IA (protocole 1h)
                            </span>
                          )}
                          {!a.autoApprovedByAi &&
                            (a.authenticityStatus === 'pending' ||
                              a.eligibilityStatus === 'pending' ||
                              (!a.isCertified && a.certificationStatus === 'pending')) && (() => {
                              const submittedMs = toDateMs(a.authenticitySubmittedAt || a.updatedAt || a.createdAt);
                              const minsLeft = Math.max(
                                1,
                                Math.ceil((AI_AUTO_APPROVAL_DELAY_MS - (Date.now() - submittedMs)) / 60000)
                              );
                              return (
                                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300">
                                  Auto-approbation IA dans ~{minsLeft} min
                                </span>
                              );
                            })()}
                        </div>
                      )}
                      <p className="text-xs text-stone-500">
                        {a.genre} · {a.country} · Audience : <strong>{(a.followersCount || 0).toLocaleString('fr-FR')}</strong> abonnés · Streams : <strong>{(a.streamsCount || 0).toLocaleString('fr-FR')}</strong> · Abo : {a.subscriptionPlan}
                      </p>
                      <div className="rounded-lg bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-2.5 space-y-1.5 text-[11px]">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-stone-700 dark:text-stone-200">
                            Score Critères Pyramide :{' '}
                            <span className={evalScore.score >= 80 ? 'text-emerald-600' : 'text-amber-600'}>
                              {evalScore.score}%
                            </span>
                          </span>
                          <span className="font-semibold text-[#FF6600]">{evalScore.recommendation}</span>
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-stone-600 dark:text-stone-400">
                          <span>CNI : {a.cniNumber ? a.cniNumber : 'Manquante'}</span>
                          <span>
                            Selfie 30s :{' '}
                            {a.selfieVideoUrl ? (
                              <a href={a.selfieVideoUrl} target="_blank" rel="noopener noreferrer" className="text-[#FF6600] underline">
                                Voir vidéo
                              </a>
                            ) : (
                              'Non fourni'
                            )}
                          </span>
                          <span>
                            Courriel : {a.authenticityEmail || '—'} ({a.emailConfirmed ? 'confirmé' : 'non confirmé'})
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleApproveAuthenticityAndPage(a)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 text-white text-xs font-semibold"
                        >
                          Approuver authenticité (IA)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleActivateArtistFullValidation(a)}
                          className="px-3 py-1.5 rounded-lg bg-[#FF6600] text-white text-xs font-semibold"
                        >
                          Tout valider (Éligibilité + Certif + Abo)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleArtistEligibility(a.id, 'approved')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                        >
                          Approuver éligibilité
                        </button>
                        <button
                          type="button"
                          onClick={() => handleArtistEligibility(a.id, 'suspended')}
                          className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold"
                        >
                          Suspendre
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCertification(a)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            a.isCertified
                              ? 'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-200'
                              : 'bg-[#A67B5B] text-white'
                          }`}
                        >
                          {a.isCertified ? 'Retirer Certification' : 'Attribuer Certification'}
                        </button>
                        {confirmDeleteArtistId === a.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteArtistPage(a)}
                              className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                            >
                              Confirmer suppression
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteArtistId(null)}
                              className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold"
                            >
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteArtistId(a.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Supprimer la page</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                  })}
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
              <h3 className="text-base font-bold">Pages Organisateurs & Sociétés ({organizers.length})</h3>
              {organizers.length === 0 ? (
                <p className="text-xs text-stone-500">Aucune Page Organisateur ou Société enregistrée.</p>
              ) : (
                <div className="space-y-3">
                  {organizers.map((o) => (
                    <div key={o.id} className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-sm">{o.organizationName}</span>
                          {o.isCertified && <BadgeCheck className="w-4 h-4 text-[#FF6600]" />}
                          <span className="px-2 py-0.5 rounded-md bg-stone-100 dark:bg-stone-800 text-[10px] font-semibold text-[#A67B5B]">
                            {o.pageCategory === 'company_enterprise' ? 'Société / Entreprise' : 'Organisateur'}
                          </span>
                          {o.autoApprovedByAi && (
                            <span className="px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-700 dark:text-sky-300 text-[10px] font-bold">
                              Approuvé par Direction IA (protocole 1h)
                            </span>
                          )}
                          {!o.isCertified && o.certificationStatus === 'pending' && (() => {
                            const submittedMs = toDateMs(o.updatedAt || o.createdAt);
                            const minsLeft = Math.max(
                              1,
                              Math.ceil((AI_AUTO_APPROVAL_DELAY_MS - (Date.now() - submittedMs)) / 60000)
                            );
                            return (
                              <span className="px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-bold">
                                Auto-approbation IA dans ~{minsLeft} min
                              </span>
                            );
                          })()}
                        </div>
                        <span className="text-xs text-stone-500">{o.eligibilityStatus}</span>
                      </div>
                      <p className="text-xs text-stone-500">
                        {o.country} · Abo : {o.subscriptionPlan} · Créée le {formatShortDate(o.createdAt)}
                      </p>
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleActivateOrganizerFullValidation(o)}
                          className="px-3 py-1.5 rounded-lg bg-[#FF6600] text-white text-xs font-semibold"
                        >
                          Tout valider (Éligibilité + Certif + Abo)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOrganizerEligibility(o.id, 'approved')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                        >
                          Approuver
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOrganizerEligibility(o.id, 'suspended')}
                          className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold"
                        >
                          Suspendre
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleOrganizerCertification(o)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                            o.isCertified
                              ? 'bg-stone-200 dark:bg-stone-800 text-stone-700 dark:text-stone-200'
                              : 'bg-[#A67B5B] text-white'
                          }`}
                        >
                          {o.isCertified ? 'Retirer Certification' : 'Attribuer Certification'}
                        </button>
                        {confirmDeleteOrgId === o.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDeleteOrganizerPage(o)}
                              className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                            >
                              Confirmer suppression
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteOrgId(null)}
                              className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold"
                            >
                              Annuler
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteOrgId(o.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Supprimer la page</span>
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {tab === 'support' && (
        <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-base font-bold">
                Retours testeurs, Réclamations & Demandes ({supportRequests.length})
              </h3>
              <p className="text-xs text-stone-500">
                Examinez les retours des utilisateurs testeurs, Artistes et Organisateurs puis envoyez la réponse officielle de {ADMIN_DISPLAY_NAME}.
              </p>
            </div>
          </div>

          {supportRequests.length === 0 ? (
            <p className="text-xs text-stone-500 py-4">
              Aucun retour ou réclamation reçu pour le moment.
            </p>
          ) : (
            <div className="space-y-4">
              {supportRequests.map((req) => (
                <article
                  key={req.id}
                  className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#FF6600]">
                      {req.pageName} ({req.pageType === 'artist' ? 'Artiste' : req.pageType === 'user' ? 'Utilisateur / Testeur' : 'Organisateur'}) · {req.category === 'retour_test' ? 'Retour test pré-lancement' : req.category}
                    </span>
                    <span className="text-stone-500">
                      Statut actuel : <strong>{req.status}</strong> · {formatShortDate(req.createdAt)}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100">
                    {req.subject}
                  </h4>
                  <p className="text-xs text-stone-600 dark:text-stone-300 whitespace-pre-line">
                    {req.message}
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                    <select
                      value={statusDrafts[req.id] || req.status}
                      onChange={(e) =>
                        setStatusDrafts((prev) => ({
                          ...prev,
                          [req.id]: e.target.value as SupportRequestStatus,
                        }))
                      }
                      className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
                    >
                      <option value="open">Ouverte</option>
                      <option value="in_review">En cours d’examen</option>
                      <option value="resolved">Résolue</option>
                      <option value="closed">Clôturée</option>
                    </select>
                    <input
                      type="text"
                      placeholder={`Réponse officielle de ${ADMIN_DISPLAY_NAME}...`}
                      value={replyDrafts[req.id] ?? req.adminReply ?? ''}
                      onChange={(e) =>
                        setReplyDrafts((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      className="flex-1 rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setReplyDrafts((prev) => ({
                          ...prev,
                          [req.id]: buildAiSupportReply(req),
                        }))
                      }
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-orange-500/40 bg-orange-500/10 text-[#FF6600] text-xs font-semibold hover:bg-orange-500/20 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Réponse IA (Ayra)</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRespondSupportRequest(req)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] whitespace-nowrap"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Répondre</span>
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'discs' && (
        <div className="space-y-6">
          <form
            onSubmit={handleAwardDisc}
            className="rounded-2xl border border-amber-500/40 bg-white dark:bg-stone-900 p-6 space-y-4"
          >
            <div>
              <h3 className="text-base font-bold flex items-center gap-2">
                <Award className="w-5 h-5 text-amber-500" />
                <span>Certification Disc Officielle (Attribution & Notification PY bLOOd)</span>
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                Mettez en vitrine honorifique un Disc d’Or, de Platine ou de Diamant pour saluer l’exploit d’un projet artistique. Pyramide bLOOd ne donne aucune récompense financière ni matérielle — il s’agit uniquement d’une mise en valeur publique en lecture seule.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <select
                required
                value={discArtistId}
                onChange={(e) => setDiscArtistId(e.target.value)}
                className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
              >
                <option value="">Choisir un artiste *</option>
                {artists.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.stageName} ({(a.streamsCount || 0).toLocaleString('fr-FR')} streams · {a.salesCount || 0} ventes)
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={discProjectTitle}
                onChange={(e) => setDiscProjectTitle(e.target.value)}
                placeholder="Titre du projet / single / album *"
                className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
              />
              <select
                value={discTier}
                onChange={(e) => setDiscTier(e.target.value as DiscTier)}
                className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs font-semibold"
              >
                {DISC_CERTIFICATION_TIERS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.emoji} {t.label} ({t.minStreams.toLocaleString('fr-FR')} str.)
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={discNote}
                onChange={(e) => setDiscNote(e.target.value)}
                placeholder="Mot officiel PY bLOOd (optionnel)"
                className="rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold disabled:opacity-50"
            >
              <Award className="w-4 h-4" />
              <span>Certifier & notifier l’artiste</span>
            </button>
          </form>

          <DiscCertificationShowcase refreshKey={discRefreshKey} />

          {discCertifications.length > 0 && (
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 space-y-2.5">
              <h4 className="text-sm font-bold">Gestion des Discs attribués ({discCertifications.length})</h4>
              {discCertifications.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200 dark:border-stone-800 px-3 py-2 text-xs"
                >
                  <span>
                    <strong>{rec.projectTitle}</strong> — {rec.artistName} ({rec.tier.toUpperCase()} · {rec.streamsAtAward.toLocaleString('fr-FR')} streams)
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteDisc(rec)}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-red-500 hover:bg-red-500/10 font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Retirer
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'cabinet' && (
        <PyramideExecutiveCabinet
          users={users}
          artists={artists}
          organizers={organizers}
          transactions={transactions}
          supportRequests={supportRequests}
          discCertifications={discCertifications}
          displayCurrency={displayCurrency}
          founderEmail={MASTER_ADMIN_EMAIL}
        />
      )}

      {tab === 'ads' && (
        <div className="space-y-8">
          <div className="rounded-2xl border border-[#FF6600]/40 bg-gradient-to-br from-[#23150c] via-stone-950 to-[#18110c] p-5 text-white space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-black">
                  Liens de Publicité d’Ouverture & Pass Pub (Instru Biama intégré)
                </h3>
                <p className="text-xs text-stone-300">
                  3 publicités d’ouverture (10 artistes prototypes + 14 partenaires) et 3 publicités Pass Pub avec offres promotionnelles.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF7900]">
                  3 Pubs d’ouverture
                </p>
                {[
                  { id: 'pub-ouverture-1', label: 'Ouverture #1 · Top 10, Stories & Fil d’actu' },
                  { id: 'pub-ouverture-2', label: 'Ouverture #2 · Galerie PY, Mix Projet & Albums' },
                  { id: 'pub-ouverture-3', label: 'Ouverture #3 · Écosystème & 14 Partenaires' },
                ].map((ad) => (
                  <a
                    key={ad.id}
                    href={`#${ad.id}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold hover:border-[#FF6600] hover:bg-[#FF6600]/15 transition"
                  >
                    <span className="truncate">{ad.label}</span>
                    <span className="font-mono text-[10px] text-[#ff944d] shrink-0">#{ad.id}</span>
                  </a>
                ))}
              </div>
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  3 Pubs Pass Pub & Offres Promo
                </p>
                {[
                  { id: 'pub-pass-1', label: 'Pass Pub #1 · Écoute Sans Pub' },
                  { id: 'pub-pass-2', label: 'Pass Pub #2 · Visibilité 7 jours (-20%)' },
                  { id: 'pub-pass-3', label: 'Pass Pub #3 · Pack Lancement Tout-en-Un' },
                ].map((ad) => (
                  <a
                    key={ad.id}
                    href={`#${ad.id}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold hover:border-amber-400 hover:bg-amber-500/15 transition"
                  >
                    <span className="truncate">{ad.label}</span>
                    <span className="font-mono text-[10px] text-amber-300 shrink-0">#{ad.id}</span>
                  </a>
                ))}
              </div>
            </div>
          </div>

          <AudioAdStudioPanel />
          {!hiddenPromoIds.has('locodjro-90s') && (
          <div className="rounded-2xl border border-[#FF6600]/40 bg-gradient-to-br from-stone-950 via-[#1a120c] to-stone-950 text-white p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FF6600]/20 border border-[#FF6600]/40 text-[#FF7900] text-xs font-bold">
                <Film className="w-3.5 h-3.5" />
                <span>Spot Dynamique V2 · 90s · Cité Addoha Locodjro</span>
              </div>
              <h3 className="text-xl font-bold">
                Lil Pouke — Mixtape EP « Massa Jersey » · Disponible sur Google (pyramideblood.com)
              </h3>
              <p className="text-xs text-stone-300 leading-relaxed">
                Montage dynamique en 18 plans caméra (travellings, panoramiques, zoom avant/arrière rythmés sur la basse Drill et léger balancement porté) avec transitions directionnelles fluides et bandeaux d’information discrets glissants qui laissent les jeunes pleinement visibles. Bande-son ivoirienne multi-voix et instru Drill conservées : découverte du post de Lil Pouke, achat via Wave, refus AirDrop, réplique « C’est sur Pyramide qu’on voit les vrais fans ! » et final Google / https://pyramideblood.com.
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="/api/promo/download-locodjro-90s?v=2"
                  download="Pyramide_Pub_Locodjro_Lil_Pouke_Massa_Jersey_90s.mp4"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00] transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Télécharger la Pub Locodjro / Lil Pouke (90s · MP4)</span>
                </a>
                <a
                  href="/api/media/pyramide_pub_locodjro_lil_pouke_90s.mp4?v=2"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-stone-700 text-stone-200 text-xs font-semibold hover:border-[#FF6600] hover:text-white transition-colors"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ouvrir le lien vidéo direct</span>
                </a>
                <span className="text-[11px] text-stone-400">
                  90s exact · 720×1280 (9:16 HD) · 18 plans dynamiques · MP4 H.264 + AAC
                </span>
                {confirmDeletePromoId === 'locodjro-90s' ? (
                  <span className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteInternalPromo('locodjro-90s', 'Spot Locodjro 90s')}
                      className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold"
                    >
                      Confirmer suppression
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePromoId(null)}
                      className="px-3 py-1.5 rounded-lg border border-stone-600 text-xs text-stone-200"
                    >
                      Annuler
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePromoId('locodjro-90s')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/50 text-red-300 hover:bg-red-600/20 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Supprimer cette pub</span>
                  </button>
                )}
              </div>
            </div>
            <div className="lg:col-span-5">
              <div className="rounded-xl overflow-hidden border border-[#FF6600]/40 bg-black aspect-[9/16] max-h-[520px] w-full max-w-[300px] mx-auto">
                <video
                  src="/api/media/pyramide_pub_locodjro_lil_pouke_90s.mp4?v=2"
                  controls
                  preload="metadata"
                  className="w-full h-full object-contain"
                />
              </div>
            </div>
          </div>
          )}

          {!hiddenPromoIds.has('official-90s') && (
          <div className="rounded-2xl border border-[#FF6600]/30 bg-gradient-to-br from-stone-950 via-stone-900 to-stone-950 text-white p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FF6600]/20 border border-[#FF6600]/40 text-[#FF7900] text-xs font-bold">
                <Film className="w-3.5 h-3.5" />
                <span>Publicité Officielle Pyramide · 90s iPhone HD · Janvier 2027</span>
              </div>
              <h3 className="text-xl font-bold">
                Spot Mobile iPhone (9:16 HD) — Disponible en Janvier 2027 sur Play Store &amp; Apple Store
              </h3>
              <p className="text-xs text-stone-300 leading-relaxed">
                Voix urbaine féminine avec accent à l’ivoirienne sur instru Drill/Trap 138 BPM originale, vrais logos Google Play Store &amp; Apple App Store, présentation iPhone détaillée de chaque rubrique (Accueil, 26 profils d’artistes certifiés 0% commission avec versement direct ou programmé, 12 pages sociétés &amp; organisateurs visibles 7j, Boutique détaillée avec 5 singles = 100 F, Galerie PY 2 Go hors-ligne et Pass Publicité, Radio PY en stand-by) sans citer aucun nom. Mot de fin : « C’est sur Pyramide qu’on voit les vrais fans ! ».
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="/api/promo/download-official-90s"
                  download="Pyramide_Pub_Officielle_Janvier_2027_90s.mp4"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00] transition-colors"
                >
                  <Download className="w-4 h-4" />
                  <span>Télécharger la Pub Officielle (90s · MP4 9:16 HD)</span>
                </a>
                <span className="text-[11px] text-stone-400">
                  90s exact · 720×1280 (iPhone) · MP4 H.264 + AAC Stéréo
                </span>
                {confirmDeletePromoId === 'official-90s' ? (
                  <span className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteInternalPromo('official-90s', 'Pub Officielle 90s')}
                      className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold"
                    >
                      Confirmer suppression
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePromoId(null)}
                      className="px-3 py-1.5 rounded-lg border border-stone-600 text-xs text-stone-200"
                    >
                      Annuler
                    </button>
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePromoId('official-90s')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/50 text-red-300 hover:bg-red-600/20 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Supprimer cette pub</span>
                  </button>
                )}
              </div>
            </div>
            <div className="lg:col-span-5">
              <div className="rounded-xl overflow-hidden border border-stone-700 bg-black aspect-[9/16] max-h-[520px] w-full max-w-[300px] mx-auto">
                <video
                  src="/api/media/pyramide_pub_officielle_90s.mp4"
                  controls
                  preload="metadata"
                  className="w-full h-full object-contain"
                />
              </div>
            </div>
          </div>
          )}

          {!hiddenPromoIds.has('radio-py-20s') && (
          <div className="rounded-2xl border border-[#FF6600]/30 bg-white dark:bg-stone-900 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FF6600]/15 text-[#FF6600] text-xs font-bold">
                <Megaphone className="w-3.5 h-3.5" />
                <span>Pub Audio Officielle Radio PY · 20s · MP3 Stéréo</span>
              </div>
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Spot Radio PY Côte d’Ivoire (Gabriel Cosmo &amp; La Djadja Pro max)
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-400">
                Spot prêt à diffuser (20 secondes · 44.1 kHz stéréo · 192 kbps) présentant Mix Variété 10h, 14h, 19h, les 30 sons, Samedi Top Hits et les appels directs à 100 FCFA.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <audio
                controls
                preload="metadata"
                src="/api/media/radio_py_pub_20s.mp3"
                className="h-10 max-w-full"
              />
              <a
                href="/api/radio/promo-ad-20s/download"
                download="Radio_PY_Pub_20s_Cote_dIvoire.mp3"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-bold hover:bg-[#e55c00] transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>Télécharger Pub Audio (20s MP3)</span>
              </a>
              {confirmDeletePromoId === 'radio-py-20s' ? (
                <span className="inline-flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteInternalPromo('radio-py-20s', 'Pub Radio PY 20s')}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold"
                  >
                    Confirmer
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeletePromoId(null)}
                    className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs"
                  >
                    Annuler
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeletePromoId('radio-py-20s')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-red-400 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Supprimer</span>
                </button>
              )}
            </div>
          </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handleCreateAd}
            className="lg:col-span-5 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4"
          >
            <h3 className="text-base font-bold">
              Campagne Pub WhatsApp → Bannière {ADMIN_DISPLAY_NAME} (1 semaine)
            </h3>
            <div className="rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 p-3.5 text-xs text-stone-600 dark:text-stone-300 space-y-1.5">
              <p className="flex items-center gap-1.5 font-semibold text-[#FF6600]">
                <MessageCircle className="w-4 h-4" />
                <span>Réception via WhatsApp de {ADMIN_DISPLAY_NAME}</span>
              </p>
              <p>
                Les opérateurs partenaires envoient leurs visuels/vidéos et annonces sur le WhatsApp officiel ({platformConfig.whatsapp || 'à configurer dans Design & Légal'}). Publiez-les ici : elles s’affichent 7 jours sous la bannière {ADMIN_DISPLAY_NAME}.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-500 mb-1">
                Nom du partenaire *
              </label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {PARTNER_SPONSORS.map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setAdPartnerName(s)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                      adPartnerName === s
                        ? 'bg-[#FF6600] text-white'
                        : 'bg-stone-100 dark:bg-stone-800 text-stone-700 dark:text-stone-300'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <input
                type="text"
                required
                placeholder="Nom du partenaire *"
                value={adPartnerName}
                onChange={(e) => setAdPartnerName(e.target.value)}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
              />
            </div>

            <label className="block rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 p-3.5 cursor-pointer text-xs space-y-1">
              <span className="flex items-center gap-2 font-semibold text-stone-800 dark:text-stone-200">
                <ImageIcon className="w-4 h-4 text-[#A67B5B]" />
                <span>Logo du partenaire (par fichier image) *</span>
              </span>
              <p className="text-[11px] text-stone-500 truncate">
                {adLogoFile ? adLogoFile.name : 'Sélectionner le logo reçu sur WhatsApp'}
              </p>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setAdLogoFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>

            <input
              type="text"
              required
              placeholder="Titre / Annonce envoyée sur WhatsApp *"
              value={adTitle}
              onChange={(e) => setAdTitle(e.target.value)}
              className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
            />

            <textarea
              rows={2}
              placeholder="Texte complémentaire de l’annonce (optionnel)"
              value={adBody}
              onChange={(e) => setAdBody(e.target.value)}
              className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
            />

            <label className="block rounded-xl border border-dashed border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 p-3.5 cursor-pointer text-xs space-y-1">
              <span className="flex items-center gap-2 font-semibold text-stone-800 dark:text-stone-200">
                {adMediaFile?.type.startsWith('video/') ? (
                  <Film className="w-4 h-4 text-[#FF6600]" />
                ) : (
                  <Upload className="w-4 h-4 text-[#FF6600]" />
                )}
                <span>Fichier publicitaire (Image ou Vidéo) *</span>
              </span>
              <p className="text-[11px] text-stone-500 truncate">
                {adMediaFile ? adMediaFile.name : 'Importer image ou vidéo depuis votre appareil'}
              </p>
              <input
                type="file"
                accept="image/*,video/*"
                onChange={(e) => setAdMediaFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00]"
            >
              {busy ? 'Publication...' : `Publier sous bannière ${ADMIN_DISPLAY_NAME} (7 jours)`}
            </button>
          </form>

          <div className="lg:col-span-7 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold">Campagnes actives et archivées ({ads.length})</h3>
              {ads.length > 1 && !confirmDeleteAllAds && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmDeleteAllAds(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 text-xs font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Tout supprimer</span>
                </button>
              )}
            </div>

            {confirmDeleteAllAds && (
              <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-red-800 dark:text-red-200">
                  Supprimer définitivement les {ads.length} campagnes publicitaires ?
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDeleteAllAds()}
                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold"
                  >
                    {busy ? 'Suppression...' : 'Confirmer'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAllAds(false)}
                    className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}

            {ads.length === 0 ? (
              <p className="text-xs text-stone-500">Application vierge : aucune campagne publicitaire active.</p>
            ) : (
              <div className="space-y-3">
                {ads.map((ad) => (
                  <div key={ad.id} className="rounded-xl border border-stone-200 dark:border-stone-800 p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        {ad.partnerLogoUrl && (
                          <img
                            src={ad.partnerLogoUrl}
                            alt={ad.partnerName}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-xl object-cover border border-stone-200 dark:border-stone-700 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[#FF6600]">
                            {ad.partnerName} · {ad.mediaType} · {ad.active ? 'Active' : 'En pause'} · Expire le{' '}
                            {formatShortDate(ad.expiresAt)}
                          </p>
                          <p className="text-sm font-bold break-words">{ad.title}</p>
                          {ad.body && <p className="text-xs text-stone-500 break-words">{ad.body}</p>}
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleToggleAd(ad)}
                          className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:border-[#FF6600]"
                        >
                          {ad.active ? 'Mettre en pause' : 'Activer'}
                        </button>
                        {confirmDeleteAdId !== ad.id && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmDeleteAdId(ad.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-300 dark:border-red-900 bg-red-50/70 dark:bg-red-950/30 text-red-600 dark:text-red-400 hover:bg-red-100 dark:hover:bg-red-950/50 text-xs font-semibold"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Supprimer</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {confirmDeleteAdId === ad.id && (
                      <div className="rounded-lg border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-red-800 dark:text-red-200 font-semibold">
                          Confirmer la suppression définitive de cette campagne ?
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleDeleteAd(ad.id)}
                            className="px-3 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold"
                          >
                            {busy ? '...' : 'Confirmer'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAdId(null)}
                            className="px-3 py-1 rounded-lg border border-stone-300 dark:border-stone-700"
                          >
                            Annuler
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>
        </div>
      )}

      {tab === 'design' && (
        <form
          onSubmit={handleSaveDesignAndLegal}
          className="space-y-8"
        >
          {/* Bloc 1 : Identité Visuelle, Logo & Couleurs */}
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-stone-100 dark:border-stone-800 pb-4">
              <div>
                <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                  Studio Design, Logo & Couleurs de l’application
                </h3>
                <p className="text-xs text-stone-500">
                  Personnalisez en temps réel le logo, les couleurs, les textes et le style graphique global de {designForm.appName || 'Pyramide'}.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  {
                    label: 'Pyramide Orange',
                    primary: '#FF6600',
                    secondary: '#A67B5B',
                    bg: '',
                    surface: '',
                    style: 'classic' as PlatformThemeStyle,
                  },
                  {
                    label: 'PybLood Officiel (Orange & Marron clair)',
                    primary: '#FF6600',
                    secondary: '#A67B5B',
                    bg: '',
                    surface: '',
                    style: 'pyblood' as PlatformThemeStyle,
                  },
                  {
                    label: 'Cyber-Shield Pro',
                    primary: '#FF6600',
                    secondary: '#38BDF8',
                    bg: '',
                    surface: '',
                    style: 'cyber_pro' as PlatformThemeStyle,
                  },
                  {
                    label: 'Obsidienne & Or',
                    primary: '#F59E0B',
                    secondary: '#D97706',
                    bg: '#09090B',
                    surface: '#18181B',
                    style: 'obsidian_gold' as PlatformThemeStyle,
                  },
                  {
                    label: 'Forteresse Émeraude',
                    primary: '#10B981',
                    secondary: '#6EE7B7',
                    bg: '',
                    surface: '',
                    style: 'emerald_vault' as PlatformThemeStyle,
                  },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setDesignForm((prev) => ({
                        ...prev,
                        primaryColor: preset.primary,
                        secondaryColor: preset.secondary,
                        backgroundColor: preset.bg,
                        surfaceColor: preset.surface,
                        themeStyle: preset.style,
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-stone-200 dark:border-stone-700 text-[11px] font-semibold hover:border-[#FF6600]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Logo Uploader + Preview */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <PyramideLogo
                  size={56}
                  logoUrl={designForm.logoUrl}
                  primaryColor={designForm.primaryColor}
                  secondaryColor={designForm.secondaryColor}
                  appName={designForm.appName}
                />
                <div className="space-y-1">
                  <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                    Logo officiel de la plateforme
                  </p>
                  <p className="text-[11px] text-stone-500">
                    {designForm.logoUrl
                      ? 'Logo officiel figé sur l’écran de chargement, l’accueil, le header et la connexion.'
                      : 'Icône officielle par défaut affichée jusqu’à l’import de votre image.'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold cursor-pointer hover:bg-[#e55c00]">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{logoUploading ? 'Import...' : 'Changer le logo'}</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    onChange={handleLogoFileUpload}
                    className="hidden"
                  />
                </label>
                {designForm.logoUrl && (
                  <button
                    type="button"
                    onClick={async () => {
                      setDesignForm((prev) => ({ ...prev, logoUrl: '' }));
                      try {
                        window.localStorage.removeItem('pyramide_verified_logo_url_v1');
                        await setDoc(
                          doc(db, 'appConfig', 'platform'),
                          { logoUrl: '', updatedAt: serverTimestamp() },
                          { merge: true }
                        );
                        await refreshUserData();
                        setStatusMsg('Logo réinitialisé sur l’image officielle par défaut.');
                      } catch (err) {
                        setErrorMsg(err instanceof Error ? err.message : 'Erreur de réinitialisation du logo.');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:text-red-500"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Image par défaut</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-stone-500 mb-1">Nom de l’application</label>
                <input
                  type="text"
                  value={designForm.appName}
                  onChange={(e) => setDesignForm({ ...designForm, appName: e.target.value })}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">Style graphique global</label>
                <select
                  value={designForm.themeStyle || 'cyber_pro'}
                  onChange={(e) =>
                    setDesignForm({ ...designForm, themeStyle: e.target.value as PlatformThemeStyle })
                  }
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                >
                  <option value="pyblood">Thème officiel PybLood (Orange & Marron clair)</option>
                  <option value="cyber_pro">Style Cybersécurité Professionnelle</option>
                  <option value="classic">Style Pyramide Classique</option>
                  <option value="obsidian_gold">Style Obsidienne & Or</option>
                  <option value="emerald_vault">Style Coffre Émeraude</option>
                </select>
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">Slogan principal</label>
                <input
                  type="text"
                  value={designForm.slogan}
                  onChange={(e) => setDesignForm({ ...designForm, slogan: e.target.value })}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">Titre bannière Accueil</label>
                <input
                  type="text"
                  value={designForm.heroBannerTitle}
                  onChange={(e) => setDesignForm({ ...designForm, heroBannerTitle: e.target.value })}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-stone-500 mb-1">Sous-titre bannière Accueil</label>
                <input
                  type="text"
                  value={designForm.heroBannerSubtitle}
                  onChange={(e) =>
                    setDesignForm({ ...designForm, heroBannerSubtitle: e.target.value })
                  }
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-3">
                <label className="block text-xs text-stone-500 mb-1">
                  Texte personnalisé du pied de page (Footer)
                </label>
                <input
                  type="text"
                  placeholder="Laisser vide pour afficher automatiquement : Nom · Statut juridique · Slogan"
                  value={designForm.footerText || ''}
                  onChange={(e) => setDesignForm({ ...designForm, footerText: e.target.value })}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs text-stone-500 mb-1">Couleur principale ({designForm.primaryColor})</label>
                <input
                  type="color"
                  value={designForm.primaryColor}
                  onChange={(e) => setDesignForm({ ...designForm, primaryColor: e.target.value })}
                  className="w-full h-10 rounded-xl border border-stone-300 dark:border-stone-700 cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">Couleur secondaire ({designForm.secondaryColor})</label>
                <input
                  type="color"
                  value={designForm.secondaryColor}
                  onChange={(e) => setDesignForm({ ...designForm, secondaryColor: e.target.value })}
                  className="w-full h-10 rounded-xl border border-stone-300 dark:border-stone-700 cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">
                  Fond personnalisé {designForm.backgroundColor ? `(${designForm.backgroundColor})` : '(Adaptatif)'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={designForm.backgroundColor || '#0C0A09'}
                    onChange={(e) =>
                      setDesignForm({ ...designForm, backgroundColor: e.target.value })
                    }
                    className="flex-1 h-10 rounded-xl border border-stone-300 dark:border-stone-700 cursor-pointer"
                  />
                  {designForm.backgroundColor && (
                    <button
                      type="button"
                      onClick={() => setDesignForm({ ...designForm, backgroundColor: '' })}
                      className="px-2.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px]"
                    >
                      Auto
                    </button>
                  )}
                </div>
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">
                  Surface des cartes {designForm.surfaceColor ? `(${designForm.surfaceColor})` : '(Adaptatif)'}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={designForm.surfaceColor || '#1C1917'}
                    onChange={(e) =>
                      setDesignForm({ ...designForm, surfaceColor: e.target.value })
                    }
                    className="flex-1 h-10 rounded-xl border border-stone-300 dark:border-stone-700 cursor-pointer"
                  />
                  {designForm.surfaceColor && (
                    <button
                      type="button"
                      onClick={() => setDesignForm({ ...designForm, surfaceColor: '' })}
                      className="px-2.5 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px]"
                    >
                      Auto
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Thème Modèle Animation Global à insérer comme fichier (contrôlé uniquement par PY bLOOd) */}
            <div className="rounded-xl border border-[#FF6600]/30 bg-stone-50 dark:bg-stone-950 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-xs font-bold text-stone-900 dark:text-stone-100">
                    Thèmes : Modèle d’animation à insérer comme fichier (Interface de tous les comptes)
                  </p>
                  <p className="text-[11px] text-stone-500">
                    Seule l’application ({ADMIN_DISPLAY_NAME}) peut modifier le design global et charger un fichier animé (GIF, WebP, SVG animé, MP4 ou WebM) visible sur tous les comptes utilisateurs.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold cursor-pointer hover:bg-[#e55c00]">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{themeAnimationUploading ? 'Import...' : 'Importer fichier animation'}</span>
                    <input
                      type="file"
                      accept="image/gif,image/webp,image/png,image/svg+xml,video/mp4,video/webm,.gif,.webp,.svg,.mp4,.webm"
                      onChange={handleThemeAnimationUpload}
                      className="hidden"
                    />
                  </label>
                  {designForm.themeAnimationUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setDesignForm((prev) => ({
                          ...prev,
                          themeAnimationUrl: '',
                          themeAnimationName: '',
                          themeAnimationType: 'none',
                        }))
                      }
                      className="px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:text-red-500"
                    >
                      Retirer l’animation
                    </button>
                  )}
                </div>
              </div>

              {designForm.themeAnimationUrl && (
                <div className="flex items-center gap-3 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-2.5">
                  <div className="w-20 h-12 rounded-lg overflow-hidden bg-stone-950 shrink-0">
                    {designForm.themeAnimationType === 'video' ? (
                      <video
                        src={designForm.themeAnimationUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={designForm.themeAnimationUrl}
                        alt="Aperçu animation globale"
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>
                  <div className="min-w-0 text-xs">
                    <p className="font-bold text-stone-900 dark:text-stone-100 truncate">
                      {designForm.themeAnimationName || 'Modèle animation globale actif'}
                    </p>
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                      Animation globale prête pour tous les utilisateurs
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Bloc 2 : Conditions d’Utilisation & Charte (sécurité technique gérée en arrière-plan) */}
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-8 space-y-4">
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              Conditions d’Utilisation, Règles &amp; Charte Officielle
            </h3>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                Texte affiché aux utilisateurs lors de l’inscription et dans le compte
              </label>
              <textarea
                rows={4}
                value={designForm.termsText || ''}
                onChange={(e) => setDesignForm({ ...designForm, termsText: e.target.value })}
                placeholder="Rédigez ici les conditions d'utilisation et règles officielles..."
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3.5 py-2.5 text-xs text-stone-900 dark:text-stone-100 leading-relaxed"
              />
            </div>
          </div>

          {/* Bloc 3 : Informations Légales & Réseaux */}
          <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-8 space-y-6">
            <h3 className="text-base font-bold">Informations Légales, Contacts & Réseaux Officiels</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs text-stone-500 mb-1">Statut juridique</label>
                <input type="text" value={designForm.legalStatus} onChange={(e) => setDesignForm({ ...designForm, legalStatus: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">URL Officielle</label>
                <input type="text" value={designForm.officialUrl} onChange={(e) => setDesignForm({ ...designForm, officialUrl: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">RCCM</label>
                <input type="text" value={designForm.rccm} onChange={(e) => setDesignForm({ ...designForm, rccm: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">CEPICI</label>
                <input type="text" value={designForm.cepici} onChange={(e) => setDesignForm({ ...designForm, cepici: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">Téléphone unique</label>
                <input type="text" value={designForm.phone} onChange={(e) => setDesignForm({ ...designForm, phone: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm font-mono" />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">Gmail officiel</label>
                <input type="text" value={designForm.gmail} onChange={(e) => setDesignForm({ ...designForm, gmail: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">WhatsApp {ADMIN_DISPLAY_NAME}</label>
                <input type="text" value={designForm.whatsapp} onChange={(e) => setDesignForm({ ...designForm, whatsapp: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">Fax</label>
                <input type="text" value={designForm.fax} onChange={(e) => setDesignForm({ ...designForm, fax: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">Facebook</label>
                <input type="text" value={designForm.facebook} onChange={(e) => setDesignForm({ ...designForm, facebook: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">Instagram</label>
                <input type="text" value={designForm.instagram} onChange={(e) => setDesignForm({ ...designForm, instagram: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
              </div>
              <div>
                <label className="block text-xs text-stone-500 mb-1">TikTok</label>
                <input type="text" value={designForm.tiktok} onChange={(e) => setDesignForm({ ...designForm, tiktok: e.target.value })} className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3 py-2 text-sm" />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="px-6 py-3 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00]"
            >
              {busy ? 'Enregistrement sécurisé...' : 'Enregistrer la configuration globale'}
            </button>

            {/* Fiche de Coordonnées Légales & Dossier Marchand généré automatiquement */}
            <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/5 p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-2">
                    <FileText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    <span>Fiche de Coordonnées Légales &amp; Dossier Marchand</span>
                  </h4>
                  <p className="text-xs text-stone-600 dark:text-stone-300">
                    Générée automatiquement à partir de vos données ci-dessus pour ouvrir vos comptes marchands officiels auprès de <strong>CinetPay</strong>, <strong>Flutterwave</strong> et <strong>API clé</strong> (les débits réels ne peuvent pas démarrer sans clés API validées).
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleCopyLegalDossier()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold"
                  >
                    {copiedLegalDossier ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLegalDossier ? 'Dossier copié' : 'Copier le dossier'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadLegalDossier}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-emerald-600/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10 text-xs font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Télécharger (.txt)</span>
                  </button>
                </div>
              </div>
              <pre className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-950 p-4 text-[11px] font-mono text-stone-700 dark:text-stone-300 whitespace-pre-wrap max-h-64 overflow-y-auto">
                {legalDossierText}
              </pre>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
