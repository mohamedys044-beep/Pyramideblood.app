import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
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
  Disc3,
  Globe,
  Heart,
  Pause,
  Play,
  Search,
  ShoppingBag,
  Trash2,
  CheckCircle2,
  ShieldCheck,
  Music,
  Film,
  Sparkles,
  Radio,
  Star,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType, toDateMs } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useGlobalMedia } from '../context/GlobalMediaContext';
import { useAudioAds } from '../context/AudioAdContext';
import { useToast } from '../context/ToastContext';
import {
  AD_FREE_PASS_PRICE_FCFA,
  DEFAULT_ARTIST_SHARE_PERCENT,
  DEFAULT_PRODUCTION_SHARE_PERCENT,
  MUSICAL_GENRES,
  OPERATOR_BASE_FEE_PERCENT,
  OPERATOR_LABELS,
  OPERATOR_ZONE_DESCRIPTIONS,
  PAYMENT_OPERATOR_GROUPS,
  STANDARD_WORK_PRICES_FCFA,
  SUPPORTED_DISPLAY_CURRENCIES,
  WORLD_COUNTRIES,
  formatFcfa,
  formatZoneAmount,
  getDefaultOperatorForCountry,
  getPaymentOperatorsForCountry,
  sanitizeId,
  type DisplayCurrencyCode,
  type PaymentOperator,
  type ThreeWaySplitSummary,
} from '../shared/pyramideLogic';
import type { AdCampaign, ArtistPage, MusicalWork, WorkType } from '../types/pyramide';
import { computeCheckoutPayloadDigest } from '../lib/cyberShield';
import { sealWorkOffline, toFastPreviewUrl } from '../lib/drmVault';
import { setLockScreenPlaybackState, updateLockScreenMediaSession } from '../lib/mediaSessionLockScreen';
import { PaymentOperatorBadge } from './PaymentOperatorBadge';
import { PyramideLogo } from './PyramideLogo';
import {
  PaymentRequestStatus,
  type PaymentRequestFeedback,
} from './PaymentRequestStatus';
import { RadioPySection } from './RadioPySection';
import { WorkSharePopover } from './WorkSharePopover';

interface DiscothequeViewProps {
  onOpenAuth: () => void;
  onNavigateGalerie: () => void;
  highlightedWorkId?: string | null;
  onClearHighlightedWork?: () => void;
}

export const DiscothequeView: React.FC<DiscothequeViewProps> = ({
  onOpenAuth,
  onNavigateGalerie,
  highlightedWorkId = null,
  onClearHighlightedWork,
}) => {
  const {
    firebaseUser,
    userProfile,
    galerieItems,
    cart,
    addToCart,
    removeFromCart,
    clearCart,
    refreshUserData,
    platformConfig,
    myArtistPages,
    isSuperAdmin,
    follows,
    activeSuperfanBadges,
    recordFanInteraction,
    displayCurrency,
    isManualCurrency,
    setDisplayCurrency,
    resetZoneCurrency,
  } = useAuth();
  const { showToast } = useToast();
  const { isPlaying: isGlobalPlaying, togglePlayPause: toggleGlobalPlayPause } = useGlobalMedia();

  const isPreLaunch = platformConfig.preLaunchMode !== false;

  const [boutiqueMode, setBoutiqueMode] = useState<'catalogue' | 'radio'>(() => {
    try {
      return sessionStorage.getItem('pyramide_boutique_mode') === 'radio' ? 'radio' : 'catalogue';
    } catch {
      return 'catalogue';
    }
  });

  useEffect(() => {
    try {
      sessionStorage.setItem('pyramide_boutique_mode', boutiqueMode);
    } catch {
      // ignore storage errors
    }
  }, [boutiqueMode]);
  const [works, setWorks] = useState<MusicalWork[]>([]);
  const [artistsMap, setArtistsMap] = useState<Record<string, ArtistPage>>({});
  const [activeAds, setActiveAds] = useState<AdCampaign[]>([]);
  const [searchDraft, setSearchDraft] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [genreFilter, setGenreFilter] = useState<string>('Tous');
  const [typeFilter, setTypeFilter] = useState<WorkType | 'all'>('all');
  const [countryFilter, setCountryFilter] = useState<string>('Tous les pays');
  const [operator, setOperator] = useState<PaymentOperator>(() =>
    getDefaultOperatorForCountry(userProfile?.country)
  );
  useEffect(() => {
    if (userProfile?.country) {
      setOperator(getDefaultOperatorForCountry(userProfile.country));
    }
  }, [userProfile?.country]);
  const [splitPreview, setSplitPreview] = useState<ThreeWaySplitSummary | null>(null);
  const [checkoutReceipt, setCheckoutReceipt] = useState<string | null>(null);
  const [externalCheckoutUrl, setExternalCheckoutUrl] = useState<string | null>(null);
  const [previewWork, setPreviewWork] = useState<MusicalWork | null>(null);
  const [previewMode, setPreviewMode] = useState<'preview10' | 'online_full'>('preview10');
  const [onlineTrackIdx, setOnlineTrackIdx] = useState<number>(0);
  const [previewSrc, setPreviewSrc] = useState<string>('');
  const [previewSeconds, setPreviewSeconds] = useState<number>(0);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [userRatings, setUserRatings] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('pyramide_user_ratings_v1');
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });
  const previewCandidatesRef = useRef<string[]>([]);
  const previewCandidateIdxRef = useRef(0);
  const lastPreviewSecRef = useRef(-1);
  const [streamingAdBanner, setStreamingAdBanner] = useState<AdCampaign | null>(null);
  const [busy, setBusy] = useState(false);
  const [checkoutFeedback, setCheckoutFeedback] = useState<PaymentRequestFeedback>({
    phase: 'idle',
  });
  const checkoutLockRef = useRef(false);
  const checkoutIdempotencyRef = useRef<{ sig: string; key: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [likedWorkIds, setLikedWorkIds] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem('pyramide_liked_works_v1');
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const superfanArtistIds = useMemo(
    () => new Set(activeSuperfanBadges.map((b) => b.artistId)),
    [activeSuperfanBadges]
  );

  const followedArtistIds = useMemo(
    () => new Set(follows.filter((f) => f.pageType === 'artist').map((f) => f.pageId)),
    [follows]
  );

  const previewMediaRef = useRef<HTMLAudioElement | HTMLVideoElement | null>(null);

  const ownedWorkIds = useMemo(() => new Set(galerieItems.map((g) => g.workId)), [galerieItems]);

  const { interceptPlay } = useAudioAds();
  const hasAdFreePass = useMemo(() => {
    if (!userProfile?.adFreeUntil) return false;
    return Date.parse(userProfile.adFreeUntil) > Date.now();
  }, [userProfile?.adFreeUntil]);

  const loadCatalogue = useCallback(async () => {
    setLoading(true);
    try {
      const [wSnap, aSnap, adSnap] = await Promise.all([
        getDocs(query(collection(db, 'works'), limit(100))),
        getDocs(
          isSuperAdmin
            ? query(collection(db, 'artistPages'), limit(100))
            : query(collection(db, 'artistPages'), where('eligibilityStatus', '==', 'approved'), limit(100))
        ),
        getDocs(query(collection(db, 'ads'), where('active', '==', true), limit(10))),
      ]);
      const loadedWorks = wSnap.docs
        .map((d) => ({ ...(d.data() as MusicalWork), id: d.id }))
        .sort((a, b) => toDateMs(b.createdAt) - toDateMs(a.createdAt));
      setWorks(loadedWorks);

      const map: Record<string, ArtistPage> = {};
      aSnap.docs.forEach((d) => {
        map[d.id] = { ...(d.data() as ArtistPage), id: d.id };
      });
      myArtistPages.forEach((a) => {
        map[a.id] = a;
      });
      setArtistsMap(map);
      setActiveAds(adSnap.docs.map((d) => ({ ...(d.data() as AdCampaign), id: d.id })));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'works');
    } finally {
      setLoading(false);
    }
  }, [isSuperAdmin, myArtistPages]);

  useEffect(() => {
    loadCatalogue();
  }, [loadCatalogue]);

  useEffect(() => {
    if (!highlightedWorkId || loading || works.length === 0) return;
    setBoutiqueMode('catalogue');
    const exists = works.some((w) => w.id === highlightedWorkId);
    if (!exists) return;
    const raf = window.requestAnimationFrame(() => {
      const el = document.getElementById(`boutique-work-${highlightedWorkId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [highlightedWorkId, loading, works]);

  useEffect(() => {
    if (cart.length === 0) {
      setSplitPreview(null);
      return;
    }
    const items = cart.map((w) => {
      const artist = artistsMap[w.artistId];
      return {
        workId: w.id,
        title: w.title,
        artistId: w.artistId,
        artistOwnerId: w.ownerId,
        artistName: w.artistName,
        productionName: w.productionName,
        priceFcfa: w.priceFcfa,
        artistSharePercent: artist?.artistSharePercent ?? DEFAULT_ARTIST_SHARE_PERCENT,
        productionSharePercent: artist?.productionSharePercent ?? DEFAULT_PRODUCTION_SHARE_PERCENT,
        isSuperfan: superfanArtistIds.has(w.artistId),
        pyramidePartnerActive: Boolean(artist?.pyramidePartnerActive),
        pyramideFeePercent: artist?.pyramidePartnerActive ? 10 : 0,
        artistTransactionNumber: artist?.artistTransactionNumber || '',
        productionTransactionNumber:
          artist?.productionTransactionNumber || w.transactionNumber || '',
      };
    });

    fetch('/api/payments/preview-split', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, operator, displayCurrency }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setSplitPreview(data as ThreeWaySplitSummary);
      })
      .catch(() => {});
  }, [cart, operator, displayCurrency, artistsMap, superfanArtistIds]);

  const filteredWorks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return works
      .filter((w) => {
        if (genreFilter !== 'Tous' && w.genre !== genreFilter) return false;
        if (typeFilter !== 'all' && w.workType !== typeFilter) return false;
        if (countryFilter !== 'Tous les pays' && w.country !== countryFilter) return false;
        if (
          q &&
          !w.title.toLowerCase().includes(q) &&
          !w.artistName.toLowerCase().includes(q) &&
          !w.productionName.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const aBoosted = Boolean(artistsMap[a.artistId]?.pyramidePartnerActive && artistsMap[a.artistId]?.pyramideBoostEnabled !== false);
        const bBoosted = Boolean(artistsMap[b.artistId]?.pyramidePartnerActive && artistsMap[b.artistId]?.pyramideBoostEnabled !== false);
        if (aBoosted !== bBoosted) return aBoosted ? -1 : 1;
        return 0;
      });
  }, [works, genreFilter, typeFilter, countryFilter, searchQuery, artistsMap]);

  const handleTogglePreview10s = async (work: MusicalWork) => {
    if (previewWork?.id === work.id && previewMode === 'preview10') {
      previewMediaRef.current?.pause();
      setLockScreenPlaybackState('paused');
      setPreviewWork(null);
      setPreviewSrc('');
      setPreviewSeconds(0);
      setPreviewError(null);
      previewCandidatesRef.current = [];
      previewCandidateIdxRef.current = 0;
      lastPreviewSecRef.current = -1;
      setStreamingAdBanner(null);
      return;
    }

    const previewCandidates = Array.from(
      new Set(
        [
          toFastPreviewUrl(work.mediaSourceUrl),
          work.mediaSourceUrl,
          work.backupMediaSourceUrl ? toFastPreviewUrl(work.backupMediaSourceUrl) : '',
          work.backupMediaSourceUrl || '',
        ]
          .map((u) => (u || '').trim())
          .filter(Boolean)
      )
    );

    if (previewCandidates.length === 0) {
      setPreviewWork(work);
      setPreviewMode('preview10');
      setPreviewSrc('');
      setPreviewSeconds(0);
      setPreviewError("Aucun fichier audio ou vidéo n'est disponible pour cet extrait.");
      return;
    }

    const launchPreview = () => {
      if (isGlobalPlaying) {
        void toggleGlobalPlayPause();
      }
      previewCandidatesRef.current = previewCandidates;
      previewCandidateIdxRef.current = 0;
      lastPreviewSecRef.current = -1;
      setPreviewWork(work);
      setPreviewMode('preview10');
      setOnlineTrackIdx(0);
      setPreviewSrc(previewCandidates[0]);
      setPreviewSeconds(0);
      setPreviewError(null);
    };

    const workArtist = artistsMap[work.artistId];
    const partnerSubscriberAdFree = Boolean(
      workArtist?.pyramidePartnerActive &&
        workArtist?.pyramideSubscribersAdFree !== false &&
        followedArtistIds.has(work.artistId)
    );
    const intercepted = interceptPlay(
      launchPreview,
      () => {
        previewMediaRef.current?.pause();
        if (isGlobalPlaying) void toggleGlobalPlayPause();
      },
      partnerSubscriberAdFree
    );
    if (intercepted) {
      return;
    }

    launchPreview();

    if (!hasAdFreePass && activeAds.length > 0) {
      const nowMs = Date.now();
      const validAds = activeAds.filter((a) => !a.expiresAt || toDateMs(a.expiresAt) > nowMs);
      if (validAds.length > 0) {
        const ad = validAds[Math.floor(Math.random() * validAds.length)];
        setStreamingAdBanner(ad);
        if (firebaseUser && (firebaseUser.emailVerified || isPreLaunch)) {
          updateDoc(doc(db, 'ads', ad.id), {
            impressions: increment(1),
            updatedAt: serverTimestamp(),
          }).catch(() => {});
        }
      }
    } else {
      setStreamingAdBanner(null);
    }

    if (firebaseUser && (firebaseUser.emailVerified || isPreLaunch)) {
      updateDoc(doc(db, 'works', work.id), {
        streamsCount: increment(1),
        viewsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      updateDoc(doc(db, 'artistPages', work.artistId), {
        streamsCount: increment(1),
        viewsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      recordFanInteraction(work.artistId, 'streamsCount').catch(() => {});
    }
  };

  const handleLikeWork = async (work: MusicalWork) => {
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch)) {
      onOpenAuth();
      return;
    }
    const alreadyLiked = Boolean(likedWorkIds[work.id]);
    const delta = alreadyLiked ? (work.likesCount > 0 ? -1 : 0) : 1;
    try {
      if (delta !== 0) {
        await updateDoc(doc(db, 'works', work.id), {
          likesCount: increment(delta),
          updatedAt: serverTimestamp(),
        });
        await updateDoc(doc(db, 'artistPages', work.artistId), {
          likesCount: increment(delta),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      setLikedWorkIds((prev) => {
        const next = { ...prev };
        if (alreadyLiked) delete next[work.id];
        else next[work.id] = true;
        try {
          localStorage.setItem('pyramide_liked_works_v1', JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
      setWorks((prev) =>
        prev.map((w) =>
          w.id === work.id ? { ...w, likesCount: Math.max(0, w.likesCount + delta) } : w
        )
      );
      if (!alreadyLiked) {
        await recordFanInteraction(work.artistId, 'likesCount');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `works/${work.id}`);
    }
  };

  const handleStartOnlineListening = (work: MusicalWork, trackIdx = 0) => {
    if (previewWork?.id === work.id && previewMode === 'online_full' && onlineTrackIdx === trackIdx) {
      previewMediaRef.current?.pause();
      setLockScreenPlaybackState('paused');
      setPreviewWork(null);
      setPreviewSrc('');
      setPreviewSeconds(0);
      setPreviewError(null);
      return;
    }

    const targetTrack = work.tracks && work.tracks[trackIdx];
    const onlineCandidates = Array.from(
      new Set(
        [
          targetTrack?.audioUrl || work.mediaSourceUrl,
          targetTrack?.backupAudioUrl || work.backupMediaSourceUrl || '',
        ]
          .map((u) => (u || '').trim())
          .filter(Boolean)
      )
    );
    if (onlineCandidates.length === 0) {
      setPreviewWork(work);
      setPreviewMode('online_full');
      setPreviewSrc('');
      setPreviewError("Aucun fichier audio ou vidéo n'est disponible pour l'écoute en ligne.");
      return;
    }

    const launchOnline = () => {
      if (isGlobalPlaying) void toggleGlobalPlayPause();
      previewCandidatesRef.current = onlineCandidates;
      previewCandidateIdxRef.current = 0;
      lastPreviewSecRef.current = -1;
      setPreviewWork(work);
      setPreviewMode('online_full');
      setOnlineTrackIdx(trackIdx);
      setPreviewSrc(onlineCandidates[0]);
      setPreviewSeconds(0);
      setPreviewError(null);
    };

    const onlineArtist = artistsMap[work.artistId];
    const partnerSubscriberAdFreeOnline = Boolean(
      onlineArtist?.pyramidePartnerActive &&
        onlineArtist?.pyramideSubscribersAdFree !== false &&
        followedArtistIds.has(work.artistId)
    );
    const intercepted = interceptPlay(
      launchOnline,
      () => {
        previewMediaRef.current?.pause();
        if (isGlobalPlaying) void toggleGlobalPlayPause();
      },
      partnerSubscriberAdFreeOnline
    );
    if (intercepted) return;

    launchOnline();

    if (firebaseUser && (firebaseUser.emailVerified || isPreLaunch)) {
      updateDoc(doc(db, 'works', work.id), {
        streamsCount: increment(1),
        viewsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      updateDoc(doc(db, 'artistPages', work.artistId), {
        streamsCount: increment(1),
        viewsCount: increment(1),
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      recordFanInteraction(work.artistId, 'streamsCount').catch(() => {});
    }
  };

  const handleRateWork = async (work: MusicalWork, score: number) => {
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch)) {
      onOpenAuth();
      return;
    }
    const cleanScore = Math.max(1, Math.min(5, Math.round(score)));
    const prevScore = userRatings[work.id] || 0;
    const sumDelta = cleanScore - prevScore;
    const countDelta = prevScore === 0 ? 1 : 0;

    try {
      await setDoc(doc(db, 'works', work.id, 'ratings', firebaseUser.uid), {
        uid: firebaseUser.uid,
        workId: work.id,
        score: cleanScore,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'works', work.id), {
        ratingSum: increment(sumDelta),
        ...(countDelta > 0 ? { ratingCount: increment(countDelta) } : {}),
        updatedAt: serverTimestamp(),
      });
      setUserRatings((prev) => {
        const next = { ...prev, [work.id]: cleanScore };
        try {
          localStorage.setItem('pyramide_user_ratings_v1', JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setWorks((prev) =>
        prev.map((w) =>
          w.id === work.id
            ? {
                ...w,
                ratingSum: Math.max(0, (w.ratingSum || 0) + sumDelta),
                ratingCount: Math.max(0, (w.ratingCount || 0) + countDelta),
              }
            : w
        )
      );
      showToast({
        variant: 'success',
        title: `Note enregistrée : ${cleanScore}/5 étoiles`,
        description: `Merci d’avoir noté « ${work.title} » !`,
      });
    } catch {
      showToast({
        variant: 'error',
        title: 'Note non enregistrée',
        description: "Impossible d'enregistrer votre note pour le moment.",
      });
    }
  };

  const handleAddToCart = (work: MusicalWork) => {
    if (ownedWorkIds.has(work.id)) return;
    addToCart(work);
    setCheckoutReceipt(null);
  };

  const handleCheckout = async () => {
    if (checkoutLockRef.current) return;
    if (!firebaseUser || (!firebaseUser.emailVerified && !isPreLaunch) || !userProfile) {
      onOpenAuth();
      return;
    }
    if (cart.length === 0) return;

    const cartSig = `${cart
      .map((w) => w.id)
      .sort()
      .join('|')}::${operator}`;
    if (!checkoutIdempotencyRef.current || checkoutIdempotencyRef.current.sig !== cartSig) {
      const randomPart =
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
      checkoutIdempotencyRef.current = {
        sig: cartSig,
        key: `chk_${firebaseUser.uid.slice(0, 8)}_${randomPart}`,
      };
    }
    const idempotencyKey = checkoutIdempotencyRef.current.key;
    const startedAt = performance.now();

    checkoutLockRef.current = true;
    setBusy(true);
    setCheckoutReceipt(null);
    setExternalCheckoutUrl(null);
    setCheckoutFeedback({
      phase: 'processing',
      message: 'Validation de votre achat en cours...',
    });
    try {
      const payloadItems = cart.map((w) => {
        const artist = artistsMap[w.artistId];
        return {
          workId: w.id,
          title: w.title,
          artistId: w.artistId,
          artistOwnerId: w.ownerId,
          artistName: w.artistName,
          productionName: w.productionName,
          priceFcfa: w.priceFcfa,
          artistSharePercent: artist?.artistSharePercent ?? DEFAULT_ARTIST_SHARE_PERCENT,
          productionSharePercent: artist?.productionSharePercent ?? DEFAULT_PRODUCTION_SHARE_PERCENT,
          isSuperfan: superfanArtistIds.has(w.artistId),
          pyramidePartnerActive: Boolean(artist?.pyramidePartnerActive),
          pyramideFeePercent: artist?.pyramidePartnerActive ? 10 : 0,
          artistTransactionNumber: artist?.artistTransactionNumber || '',
          productionTransactionNumber:
            artist?.productionTransactionNumber || w.transactionNumber || '',
        };
      });

      const payloadDigest = await computeCheckoutPayloadDigest({
        uid: firebaseUser.uid,
        operator,
        items: payloadItems,
      });

      const res = await fetch('/api/payments/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          uid: firebaseUser.uid,
          items: payloadItems,
          operator,
          displayCurrency,
          customerEmail: firebaseUser.email || '',
          customerCountry: userProfile.country || '',
          payloadDigest,
          idempotencyKey,
        }),
      });
      if (!res.ok) {
        const errBody = await res.json();
        throw new Error(errBody.error || 'Échec du paiement.');
      }

      const data = await res.json();
      const split: ThreeWaySplitSummary = data.split;
      const uid = firebaseUser.uid;
      let addedStorageBytes = 0;
      let sealedOfflineCount = 0;

      // Read user quota once before the loop for faster checkout
      const userSnap = await getDoc(doc(db, 'users', uid));
      const currentUser = userSnap.data();

      for (let i = 0; i < cart.length; i++) {
        const work = cart[i];
        const line = split.items[i];
        const license = data.drmLicenses[i];
        const artist = artistsMap[work.artistId];
        const uniqueProdTxNumber =
          line.productionTransactionNumber ||
          artist?.productionTransactionNumber ||
          work.transactionNumber ||
          data.referenceCode;

        const txId = sanitizeId(`tx_${data.referenceCode}_${i}`);
        const itemId = sanitizeId(`gal_${work.id}`);

        await Promise.all([
          setDoc(doc(db, 'transactions', txId), {
            buyerUid: uid,
            txType: 'work_purchase',
            operator,
            grossAmountFcfa: line.customerTotalFcfa,
            discountFcfa: line.discountFcfa,
            superfanDiscountFcfa: line.superfanDiscountFcfa || 0,
            operatorFeeFcfa: line.operatorFeeFcfa,
            operatorFeePercent: split.effectiveOperatorFeePercent,
            groupedDiscountApplied: split.groupedDiscountApplied,
            artistId: work.artistId,
            artistOwnerId: work.ownerId,
            artistShareFcfa: line.artistShareFcfa,
            artistSharePercent: line.artistSharePercent,
            artistTransactionNumber:
              line.artistTransactionNumber || artist?.artistTransactionNumber || '',
            productionName: work.productionName,
            productionShareFcfa: line.productionShareFcfa,
            productionSharePercent: line.productionSharePercent,
            productionTransactionNumber: uniqueProdTxNumber,
            pyramideFeeFcfa: line.pyramideFeeFcfa || 0,
            pyramideFeePercent: line.pyramideFeePercent || 0,
            appRevenueFcfa: line.appRevenueFcfa || 0,
            referenceCode: data.referenceCode,
            itemsCount: cart.length,
            integritySeal: data.integritySeal || '',
            displayCurrency,
            gatewayProvider: String(data.gatewayProvider || OPERATOR_LABELS[operator]).slice(0, 80),
            status: 'completed',
            createdAt: serverTimestamp(),
          }),
          setDoc(doc(db, 'users', uid, 'library', itemId), {
            id: itemId,
            uid,
            workId: work.id,
            artistId: work.artistId,
            title: work.title,
            artistName: work.artistName,
            productionName: work.productionName,
            workType: work.workType,
            linkedSingleId: work.linkedSingleId || '',
            transactionNumber: uniqueProdTxNumber,
            pricePaidFcfa: line.customerTotalFcfa,
            archived: false,
            isFavorite: false,
            sizeBytes: work.sizeBytes,
            lyrics: work.lyrics || '',
            coverUrl: work.coverUrl || '',
            mediaSourceUrl: work.mediaSourceUrl || '',
            backupMediaSourceUrl: work.backupMediaSourceUrl || '',
            tracks: work.tracks || [],
            tracksCount: work.tracks?.length || 1,
            drmToken: license.drmToken,
            purchasedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          }),
          updateDoc(doc(db, 'works', work.id), {
            salesCount: increment(1),
            updatedAt: serverTimestamp(),
          }),
          updateDoc(doc(db, 'artistPages', work.artistId), {
            salesCount: increment(1),
            updatedAt: serverTimestamp(),
          }),
          recordFanInteraction(work.artistId, 'purchasesCount'),
        ]);

        if (
          currentUser &&
          currentUser.storageUsedBytes + addedStorageBytes + work.sizeBytes <=
            currentUser.storageLimitBytes
        ) {
          try {
            await sealWorkOffline({
              uid,
              workId: work.id,
              drmToken: license.drmToken,
              title: work.title,
              mediaSourceUrl: work.mediaSourceUrl,
              fallbackMediaSourceUrl: work.backupMediaSourceUrl,
              tracks: work.tracks?.map((t, i) => ({
                trackNumber: t.trackNumber || i + 1,
                audioUrl: t.audioUrl,
                fallbackAudioUrl: t.backupAudioUrl,
                title: t.title,
              })),
            });
            addedStorageBytes += work.sizeBytes;
            sealedOfflineCount += 1;
          } catch {
            // L'achat reste validé : l'utilisateur pourra télécharger le titre depuis sa Galerie PY
          }
        }
      }

      if (addedStorageBytes > 0) {
        await updateDoc(doc(db, 'users', uid), {
          storageUsedBytes: increment(addedStorageBytes),
          updatedAt: serverTimestamp(),
        });
      }

      checkoutIdempotencyRef.current = null;
      clearCart();
      const elapsedMs = Math.round(performance.now() - startedAt);
      const firstArtistPct = split.items[0]?.artistSharePercent ?? DEFAULT_ARTIST_SHARE_PERCENT;
      const firstProdPct = split.items[0]?.productionSharePercent ?? DEFAULT_PRODUCTION_SHARE_PERCENT;
      const netProdPct = Math.max(0, firstProdPct - split.effectiveOperatorFeePercent);
      const refFcfa =
        displayCurrency !== 'XOF'
          ? ` (${formatFcfa(split.totalToPayFcfa)})`
          : '';
      if (typeof data.externalCheckoutUrl === 'string' && data.externalCheckoutUrl.startsWith('https://')) {
        setExternalCheckoutUrl(data.externalCheckoutUrl);
      }
      const receiptText = `Achat validé via ${OPERATOR_LABELS[operator]} (${data.referenceCode}) — Total payé : ${formatZoneAmount(split.totalToPayFcfa, displayCurrency)}${refFcfa}. Répartition auto : ${firstArtistPct}% Artiste · ${netProdPct}% net Prod. / ayants droit (${split.effectiveOperatorFeePercent}% frais d’agrégation déduits chez la prod., 0% commission Pyramide). ${split.itemsCount} œuvre(s) envoyée(s) vers Galerie PY.`;
      setCheckoutReceipt(receiptText);
      setCheckoutFeedback({
        phase: 'success',
        message: `${split.itemsCount} œuvre(s) ajoutée(s) à Galerie PY via ${OPERATOR_LABELS[operator]}.`,
        referenceCode: data.referenceCode,
        integritySeal: data.integritySeal || '',
        deduplicated: Boolean(data.deduplicated),
        elapsedMs,
        externalCheckoutUrl:
          typeof data.externalCheckoutUrl === 'string' ? data.externalCheckoutUrl : undefined,
        gatewayMode: data.gatewayMode,
      });
      showToast({
        variant: 'purchase',
        title: `${split.itemsCount} œuvre${split.itemsCount > 1 ? 's' : ''} achetée${split.itemsCount > 1 ? 's' : ''} avec succès`,
        description: `Paiement validé via ${OPERATOR_LABELS[operator]} · Répartition ${firstArtistPct}% Artiste / ${netProdPct}% net Prod. & ayants droit.`,
        meta: `${formatZoneAmount(split.totalToPayFcfa, displayCurrency)} · ${data.referenceCode}`,
        actionLabel: 'Ouvrir Galerie PY',
        onAction: onNavigateGalerie,
      });
      if (sealedOfflineCount > 0) {
        showToast({
          variant: 'offline_download',
          title: `${sealedOfflineCount} fichier${sealedOfflineCount > 1 ? 's' : ''} prêt${sealedOfflineCount > 1 ? 's' : ''} hors-ligne`,
          description: 'Votre achat est disponible dans votre Galerie PY.',
          actionLabel: 'Écouter hors-ligne',
          onAction: onNavigateGalerie,
        });
      }
      await refreshUserData();
      await loadCatalogue();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Échec du paiement.';
      setCheckoutFeedback({
        phase: 'error',
        message,
      });
      showToast({
        variant: 'error',
        title: 'Paiement interrompu',
        description: message,
      });
      handleFirestoreError(err, OperationType.WRITE, 'checkout');
    } finally {
      checkoutLockRef.current = false;
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-stone-200 dark:border-stone-800 pb-4">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="inline-flex items-center gap-2.5 text-2xl font-bold text-stone-900 dark:text-stone-100">
              <PyramideLogo size={30} />
              <span>Boutique &amp; Discothèque PY</span>
            </h2>
            <div className="inline-flex gap-1 p-1 rounded-xl bg-stone-100 dark:bg-stone-800">
              <button
                type="button"
                onClick={() => setBoutiqueMode('catalogue')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  boutiqueMode === 'catalogue'
                    ? 'bg-white dark:bg-stone-900 text-[#FF6600] shadow-sm'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                <Disc3 className="w-3.5 h-3.5" />
                <span>Catalogue Boutique</span>
              </button>
              <button
                type="button"
                onClick={() => setBoutiqueMode('radio')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  boutiqueMode === 'radio'
                    ? 'bg-[#FF6600] text-white shadow-sm'
                    : 'text-stone-600 dark:text-stone-400 hover:text-[#FF6600]'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                <span>Radio PY (Stand-by)</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm text-stone-500 dark:text-stone-400">
              Single : <strong>{formatZoneAmount(STANDARD_WORK_PRICES_FCFA.single, displayCurrency, { compact: true })}</strong> · Clip officiel : <strong>{formatZoneAmount(STANDARD_WORK_PRICES_FCFA.clip, displayCurrency, { compact: true })}</strong> · Mix Projet : <strong>{formatZoneAmount(STANDARD_WORK_PRICES_FCFA.mixtape, displayCurrency, { compact: true })}</strong> · Album : <strong>{formatZoneAmount(STANDARD_WORK_PRICES_FCFA.album, displayCurrency, { compact: true })}</strong> · Badge Superfan : <strong className="text-[#FF6600]">-10% (1 an)</strong>
            </p>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900">
              <Globe className="w-3.5 h-3.5 text-[#FF6600]" />
              <label htmlFor="boutique-currency" className="text-[11px] font-medium text-stone-500">
                Zone :
              </label>
              <select
                id="boutique-currency"
                value={displayCurrency}
                onChange={(e) => setDisplayCurrency(e.target.value as DisplayCurrencyCode, true)}
                className="bg-transparent text-xs font-bold text-stone-900 dark:text-stone-100 focus:outline-none"
              >
                {SUPPORTED_DISPLAY_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code} className="bg-white dark:bg-stone-900">
                    {c.code} · {c.label}
                  </option>
                ))}
              </select>
              {isManualCurrency && (
                <button
                  type="button"
                  onClick={resetZoneCurrency}
                  title="Revenir à la devise automatique de votre zone"
                  className="text-[10px] font-semibold text-[#FF6600] hover:underline ml-1"
                >
                  Auto
                </button>
              )}
            </div>
          </div>
        </div>

        {boutiqueMode === 'catalogue' && (
          <div className="flex flex-wrap gap-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setSearchQuery(searchDraft);
              }}
              className="flex items-center gap-1.5"
            >
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Rechercher titre, artiste..."
                  value={searchDraft}
                  onChange={(e) => {
                    setSearchDraft(e.target.value);
                    setSearchQuery(e.target.value);
                  }}
                  className="pl-9 pr-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-xs w-48"
                />
              </div>
              <button
                type="submit"
                className="px-3 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
              >
                Rechercher
              </button>
              {(searchDraft || searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchDraft('');
                    setSearchQuery('');
                  }}
                  aria-label="Effacer"
                  className="p-2 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-500 hover:text-stone-900"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </form>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as WorkType | 'all')}
              className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-medium"
            >
              <option value="all">Tous formats</option>
              <option value="single">Singles ({formatZoneAmount(STANDARD_WORK_PRICES_FCFA.single, displayCurrency, { compact: true })})</option>
              <option value="mixtape">Mix Projet ({formatZoneAmount(STANDARD_WORK_PRICES_FCFA.mixtape, displayCurrency, { compact: true })})</option>
              <option value="album">Album ({formatZoneAmount(STANDARD_WORK_PRICES_FCFA.album, displayCurrency, { compact: true })})</option>
              <option value="clip">Clips officiels ({formatZoneAmount(STANDARD_WORK_PRICES_FCFA.clip, displayCurrency, { compact: true })})</option>
            </select>
            <select
              value={genreFilter}
              onChange={(e) => setGenreFilter(e.target.value)}
              className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-medium"
            >
              <option value="Tous">Tous genres</option>
              {MUSICAL_GENRES.map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
            <select
              value={countryFilter}
              onChange={(e) => setCountryFilter(e.target.value)}
              className="rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-xs font-medium"
            >
              {WORLD_COUNTRIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {boutiqueMode === 'radio' && (
        <RadioPySection
          works={works}
          onOpenAuth={onOpenAuth}
          onBackToCatalogue={() => setBoutiqueMode('catalogue')}
        />
      )}

      {/* 10s Trailer Player Bar */}
      {previewWork && (
        <div className="rounded-2xl border border-[#FF6600] bg-white dark:bg-stone-900 p-4 space-y-2.5">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {previewWork.coverUrl && (
                <img
                  src={previewWork.coverUrl}
                  alt={previewWork.title}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-xl object-cover shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#FF6600]">
                  {previewMode === 'online_full'
                    ? `Mode Écoute en ligne (sans achat ni téléchargement) · ${Math.floor(previewSeconds)}s`
                    : `Bande d’annonce gratuite (10s max) · ${Math.min(10, Math.floor(previewSeconds))}s / 10s`}
                </p>
                <p className="text-sm font-bold truncate">
                  {previewMode === 'online_full' && previewWork.tracks && previewWork.tracks[onlineTrackIdx]
                    ? `${previewWork.tracks[onlineTrackIdx].title} — ${previewWork.artistName}`
                    : `${previewWork.title} — ${previewWork.artistName}`}
                </p>
                {previewMode === 'online_full' && previewWork.tracks && previewWork.tracks.length > 1 && (
                  <div className="flex flex-wrap gap-1 pt-1.5">
                    {previewWork.tracks.map((trk, idx) => (
                      <button
                        key={trk.trackNumber}
                        type="button"
                        onClick={() => handleStartOnlineListening(previewWork, idx)}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                          onlineTrackIdx === idx
                            ? 'bg-[#FF6600] text-white'
                            : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
                        }`}
                      >
                        {idx + 1}. {trk.title}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {previewSrc && (
              previewWork.workType === 'clip' ? (
                <video
                  key={`${previewWork.id}:${previewSrc}`}
                  ref={(el) => { previewMediaRef.current = el; }}
                  src={previewSrc}
                  preload="auto"
                  playsInline
                  autoPlay
                  controls
                  controlsList="nodownload noplaybackrate"
                  disablePictureInPicture
                  onContextMenu={(e) => e.preventDefault()}
                  onCanPlay={() => setPreviewError(null)}
                  onError={() => {
                    const nextIdx = previewCandidateIdxRef.current + 1;
                    if (nextIdx < previewCandidatesRef.current.length) {
                      previewCandidateIdxRef.current = nextIdx;
                      setPreviewSrc(previewCandidatesRef.current[nextIdx]);
                      return;
                    }
                    setPreviewError("Impossible de lire cet extrait. Le fichier est introuvable ou son format n'est pas supporté.");
                    setLockScreenPlaybackState('paused');
                  }}
                  onPlay={(e) => {
                    if (e.currentTarget.currentTime >= 9.95) {
                      try { e.currentTarget.currentTime = 0; } catch { /* ignore */ }
                      lastPreviewSecRef.current = 0;
                      setPreviewSeconds(0);
                    }
                    setLockScreenPlaybackState('playing');
                    void updateLockScreenMediaSession({
                      title: `${previewWork.title} (Extrait 10s)`,
                      artist: previewWork.artistName,
                      album: `${platformConfig.appName || 'Pyramide'} · Boutique`,
                      trackCoverUrl: previewWork.coverUrl,
                      appLogoUrl: platformConfig.logoUrl,
                      isPlaying: true,
                      onPlay: () => previewMediaRef.current?.play().catch(() => {}),
                      onPause: () => {
                        previewMediaRef.current?.pause();
                        setLockScreenPlaybackState('paused');
                      },
                    });
                  }}
                  onPause={() => setLockScreenPlaybackState('paused')}
                  onTimeUpdate={(e) => {
                    const el = e.currentTarget;
                    const t = el.currentTime;
                    if (previewMode === 'preview10' && t >= 10) {
                      if (lastPreviewSecRef.current !== 10) {
                        lastPreviewSecRef.current = 10;
                        setPreviewSeconds(10);
                      }
                      if (!el.paused) {
                        el.pause();
                        setLockScreenPlaybackState('paused');
                      }
                      return;
                    }
                    const whole = Math.floor(t);
                    if (whole !== lastPreviewSecRef.current) {
                      lastPreviewSecRef.current = whole;
                      setPreviewSeconds(whole);
                    }
                  }}
                  className="w-full sm:w-64 h-24 rounded-xl bg-black"
                />
              ) : (
                <audio
                  key={`${previewWork.id}:${previewSrc}`}
                  ref={(el) => { previewMediaRef.current = el; }}
                  src={previewSrc}
                  preload="auto"
                  playsInline
                  autoPlay
                  controls
                  controlsList="nodownload noplaybackrate"
                  onContextMenu={(e) => e.preventDefault()}
                  onCanPlay={() => setPreviewError(null)}
                  onError={() => {
                    const nextIdx = previewCandidateIdxRef.current + 1;
                    if (nextIdx < previewCandidatesRef.current.length) {
                      previewCandidateIdxRef.current = nextIdx;
                      setPreviewSrc(previewCandidatesRef.current[nextIdx]);
                      return;
                    }
                    setPreviewError("Impossible de lire cet extrait. Le fichier audio est introuvable ou corrompu.");
                    setLockScreenPlaybackState('paused');
                  }}
                  onPlay={(e) => {
                    if (e.currentTarget.currentTime >= 9.95) {
                      try { e.currentTarget.currentTime = 0; } catch { /* ignore */ }
                      lastPreviewSecRef.current = 0;
                      setPreviewSeconds(0);
                    }
                    setLockScreenPlaybackState('playing');
                    void updateLockScreenMediaSession({
                      title: `${previewWork.title} (Extrait 10s)`,
                      artist: previewWork.artistName,
                      album: `${platformConfig.appName || 'Pyramide'} · Boutique`,
                      trackCoverUrl: previewWork.coverUrl,
                      appLogoUrl: platformConfig.logoUrl,
                      isPlaying: true,
                      onPlay: () => previewMediaRef.current?.play().catch(() => {}),
                      onPause: () => {
                        previewMediaRef.current?.pause();
                        setLockScreenPlaybackState('paused');
                      },
                    });
                  }}
                  onPause={() => setLockScreenPlaybackState('paused')}
                  onTimeUpdate={(e) => {
                    const el = e.currentTarget;
                    const t = el.currentTime;
                    if (previewMode === 'preview10' && t >= 10) {
                      if (lastPreviewSecRef.current !== 10) {
                        lastPreviewSecRef.current = 10;
                        setPreviewSeconds(10);
                      }
                      if (!el.paused) {
                        el.pause();
                        setLockScreenPlaybackState('paused');
                      }
                      return;
                    }
                    const whole = Math.floor(t);
                    if (whole !== lastPreviewSecRef.current) {
                      lastPreviewSecRef.current = whole;
                      setPreviewSeconds(whole);
                    }
                  }}
                  className="w-full sm:w-72"
                />
              )
            )}
          </div>

          {previewError && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400">
              {previewError}
            </p>
          )}
        </div>
      )}

      {streamingAdBanner && (
        <div className="rounded-2xl border border-[#FF6600]/40 bg-[#FF6600]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#FF6600]">
              Bannière PY bLOOd · Partenaire {streamingAdBanner.partnerName}
            </p>
            <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
              {streamingAdBanner.title}
            </p>
          </div>
          <span className="text-xs text-stone-600 dark:text-stone-300">
            Pass Publicité (en ligne & hors-ligne) : {formatZoneAmount(25, displayCurrency)} / 7j · {formatZoneAmount(50, displayCurrency)} / 20j · {formatZoneAmount(75, displayCurrency)} / 30j dans Compte
          </span>
        </div>
      )}

      {checkoutReceipt && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-sm font-medium text-emerald-800 dark:text-emerald-200">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{checkoutReceipt}</span>
          </div>
          <button
            type="button"
            onClick={onNavigateGalerie}
            className="px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00]"
          >
            Ouvrir ma Galerie PY
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Catalogue */}
        <div className="lg:col-span-8">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="h-52 rounded-2xl bg-stone-200/70 dark:bg-stone-800/60 animate-pulse" />
              <div className="h-52 rounded-2xl bg-stone-200/70 dark:bg-stone-800/60 animate-pulse" />
            </div>
          ) : filteredWorks.length === 0 ? (
            <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-10 text-center space-y-3">
              <Disc3 className="w-10 h-10 text-[#A67B5B] mx-auto" />
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Boutique vierge
              </h3>
              <p className="text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto">
                Aucune œuvre n’est encore publiée. Dès qu’un artiste importe des fichiers locaux depuis sa Bibliothèque (Single, Mix Projet, Album, Clip), ils s’afficheront ici.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {filteredWorks.map((work) => {
                const isOwned = ownedWorkIds.has(work.id);
                const inCart = cart.some((c) => c.id === work.id);
                const isPreviewing = previewWork?.id === work.id;
                const isSuperfanEligible = superfanArtistIds.has(work.artistId);
                const effectivePrice = isSuperfanEligible
                  ? Math.max(0, work.priceFcfa - Math.round(work.priceFcfa * 0.1))
                  : work.priceFcfa;
                const tracksLabel =
                  work.tracks && work.tracks.length > 1
                    ? `${work.tracks.length} titres`
                    : work.workType === 'clip'
                    ? 'Clip officiel'
                    : '1 titre';

                const isHighlighted = Boolean(highlightedWorkId && highlightedWorkId === work.id);

                return (
                  <article
                    key={work.id}
                    id={`boutique-work-${work.id}`}
                    className={`rounded-2xl border bg-white dark:bg-stone-900 p-5 flex flex-col justify-between gap-4 transition-all ${
                      isHighlighted
                        ? 'border-[#FF6600] ring-2 ring-[#FF6600]/40 shadow-lg'
                        : 'border-stone-200 dark:border-stone-800 hover:border-[#FF6600]/60'
                    }`}
                  >
                    {isHighlighted && (
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#FF6600]/25 text-[11px] font-semibold text-[#FF6600]">
                        <span>Œuvre partagée par lien direct</span>
                        {onClearHighlightedWork && (
                          <button
                            type="button"
                            onClick={onClearHighlightedWork}
                            className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
                            aria-label="Fermer la mise en avant"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                    <div className="space-y-3">
                      <div className="flex items-start gap-3">
                        {work.coverUrl ? (
                          <img
                            src={work.coverUrl}
                            alt={work.title}
                            referrerPolicy="no-referrer"
                            className="w-14 h-14 rounded-xl object-cover shrink-0 border border-stone-200 dark:border-stone-800"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-[#FF6600] to-[#A67B5B] text-white flex items-center justify-center shrink-0">
                            {work.workType === 'clip' ? <Film className="w-6 h-6" /> : <Music className="w-6 h-6" />}
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1 text-[11px] font-medium text-stone-500 dark:text-stone-400">
                            <span className="truncate">
                              {work.workType.toUpperCase()}
                              {work.projectGenre ? ` · ${work.projectGenre}` : ''} · {tracksLabel} · {work.genre}
                            </span>
                            {isSuperfanEligible && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] font-bold text-[#FF6600] shrink-0">
                                <Star className="w-3 h-3 fill-[#FF6600]" />
                                <span>-10% Superfan</span>
                              </span>
                            )}
                          </div>
                          <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 truncate">
                            {work.title}
                          </h3>
                          {work.projectName && work.projectName !== work.title && (
                            <p className="text-[11px] font-semibold text-orange-600 dark:text-orange-300 truncate">
                              Projet : {work.projectName}
                            </p>
                          )}
                          <p className="text-xs font-medium text-[#A67B5B] truncate">
                            {work.artistName} · {work.country}
                          </p>
                        </div>
                      </div>

                      <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs pt-2 border-t border-stone-100 dark:border-stone-800">
                        <div>
                          <dt className="text-stone-500">Date de sortie</dt>
                          <dd className="font-medium text-stone-800 dark:text-stone-200">
                            {work.releaseDate}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-stone-500">Production</dt>
                          <dd className="font-medium text-stone-800 dark:text-stone-200 truncate">
                            {work.productionName}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-stone-500">N° Unique Production</dt>
                          <dd className="font-mono text-[11px] text-stone-800 dark:text-stone-200 truncate">
                            {work.transactionNumber}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-stone-500">Prix</dt>
                          <dd className="font-bold font-mono tabular-nums text-[#FF6600]">
                            {formatZoneAmount(effectivePrice, displayCurrency)}
                            {isSuperfanEligible && (
                              <span className="ml-1.5 text-[10px] line-through text-stone-400">
                                {formatZoneAmount(work.priceFcfa, displayCurrency)}
                              </span>
                            )}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    {/* Notes d'audience (1 à 5 étoiles) */}
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                      <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400">
                        Note d’audience
                      </span>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => {
                          const avg =
                            work.ratingCount && work.ratingCount > 0
                              ? (work.ratingSum || 0) / work.ratingCount
                              : 0;
                          const activeStar = (userRatings[work.id] || Math.round(avg)) >= star;
                          return (
                            <button
                              key={star}
                              type="button"
                              onClick={() => handleRateWork(work, star)}
                              aria-label={`Noter ${star} sur 5`}
                              className="p-0.5 text-[#FF6600] hover:scale-110 transition-transform"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  activeStar ? 'fill-[#FF6600] text-[#FF6600]' : 'text-stone-300 dark:text-stone-600'
                                }`}
                              />
                            </button>
                          );
                        })}
                        <span className="text-[11px] font-mono text-stone-600 dark:text-stone-300 ml-1">
                          {work.ratingCount && work.ratingCount > 0
                            ? `${((work.ratingSum || 0) / work.ratingCount).toFixed(1)} (${work.ratingCount})`
                            : 'Nouveau'}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100 dark:border-stone-800">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTogglePreview10s(work)}
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-[11px] font-semibold hover:bg-stone-50 dark:hover:bg-stone-800"
                        >
                          {isPreviewing && previewMode === 'preview10' ? (
                            <Pause className="w-3.5 h-3.5 text-[#FF6600]" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-[#FF6600]" />
                          )}
                          <span>{isPreviewing && previewMode === 'preview10' ? 'Stop' : 'Extrait 10s'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleStartOnlineListening(work, 0)}
                          className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-[11px] font-semibold transition-colors ${
                            isPreviewing && previewMode === 'online_full'
                              ? 'border-[#FF6600] bg-[#FF6600]/15 text-[#FF6600]'
                              : 'border-[#A67B5B]/50 text-[#A67B5B] dark:text-[#E6C29F] hover:border-[#FF6600] hover:text-[#FF6600]'
                          }`}
                        >
                          {isPreviewing && previewMode === 'online_full' ? (
                            <Pause className="w-3.5 h-3.5" />
                          ) : (
                            <Radio className="w-3.5 h-3.5" />
                          )}
                          <span>{isPreviewing && previewMode === 'online_full' ? 'Arrêter écoute' : 'Écouter en ligne'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLikeWork(work)}
                          aria-label={likedWorkIds[work.id] ? 'Retirer mon like' : 'Aimer cette œuvre'}
                          className={`inline-flex items-center gap-1 px-2 py-2 rounded-xl text-xs transition-colors ${
                            likedWorkIds[work.id]
                              ? 'text-[#FF6600]'
                              : 'text-stone-500 hover:text-[#FF6600]'
                          }`}
                        >
                          <Heart
                            className="w-3.5 h-3.5"
                            fill={likedWorkIds[work.id] ? 'currentColor' : 'none'}
                          />
                          <span className="tabular-nums">{work.likesCount}</span>
                        </button>
                        <WorkSharePopover
                          work={work}
                          formattedPrice={formatZoneAmount(effectivePrice, displayCurrency)}
                          appName={platformConfig.appName || 'Pyramide'}
                        />
                      </div>

                      {isOwned ? (
                        <button
                          type="button"
                          onClick={onNavigateGalerie}
                          className="px-3 py-2 rounded-xl bg-stone-100 dark:bg-stone-800 text-xs font-semibold text-stone-800 dark:text-stone-200"
                        >
                          Dans Galerie PY
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleAddToCart(work)}
                          disabled={inCart}
                          className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors ${
                            inCart
                              ? 'bg-[#C19A6B]/20 text-[#A67B5B]'
                              : 'bg-[#FF6600] text-white hover:bg-[#e55c00]'
                          }`}
                        >
                          {inCart ? 'Au panier' : 'Ajouter au panier'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* Panier avec Frais Opérateur 1,5% + Réduction Auto Multi-Contenus */}
        <aside className="lg:col-span-4 rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-5 sticky top-20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShoppingBag className="w-5 h-5 text-[#FF6600]" />
              <h3 className="text-lg font-bold text-stone-900 dark:text-stone-100">
                Panier Boutique
              </h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-stone-500">
              {cart.length} contenu(s)
            </span>
          </div>

          <div className="rounded-xl bg-[#FF6600]/10 border border-[#FF6600]/30 p-3 text-xs text-stone-800 dark:text-stone-200 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-[#FF6600]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Label (25/40/10/5/5/15) · Indépendant (40/10/20/10/20)</span>
            </div>
            <p className="text-[11px] text-stone-600 dark:text-stone-400">
              Répartition automatique selon le contrat artiste : frais d’agrégation -1,5% déduits chez la production, 0% commission Pyramide. Superfan certifié : -10% pendant 1 an !
            </p>
          </div>

          {cart.length === 0 ? (
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Sélectionnez un ou plusieurs contenus pour voir la répartition instantanée et passer commande.
            </p>
          ) : (
            <>
              <div className="divide-y divide-stone-100 dark:divide-stone-800 max-h-56 overflow-y-auto">
                {cart.map((item) => {
                  const isSf = superfanArtistIds.has(item.artistId);
                  return (
                    <div key={item.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
                          {item.title} {isSf ? '★ -10%' : ''}
                        </p>
                        <p className="text-[11px] text-stone-500 truncate">
                          {item.artistName} · {formatZoneAmount(item.priceFcfa, displayCurrency)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(item.id)}
                        aria-label="Retirer"
                        className="p-1.5 text-stone-400 hover:text-red-500"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    Moyen de paiement ({userProfile?.country || 'Afrique'})
                  </label>
                  <span className="text-[10px] font-mono text-stone-500">
                    {OPERATOR_BASE_FEE_PERCENT[operator]}% frais Prod.
                  </span>
                </div>

                {PAYMENT_OPERATOR_GROUPS.map((group) => (
                  <div key={group.id} className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] uppercase tracking-wide text-stone-500 font-semibold">
                      <span>{group.title}</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {group.operators.map((op) => {
                        const isZoneLocal = getPaymentOperatorsForCountry(
                          userProfile?.country
                        ).includes(op);
                        return (
                          <button
                            key={op}
                            type="button"
                            onClick={() => setOperator(op)}
                            title={OPERATOR_ZONE_DESCRIPTIONS[op]}
                            className={`py-2 px-2.5 rounded-xl text-[11px] font-semibold border text-left transition-colors flex items-center gap-2 ${
                              operator === op
                                ? 'border-[#FF6600] bg-[#FF6600]/10 text-[#FF6600]'
                                : isZoneLocal
                                ? 'border-emerald-500/50 bg-emerald-500/5 text-stone-800 dark:text-stone-100 hover:border-emerald-500'
                                : 'border-stone-200 dark:border-stone-700 text-stone-700 dark:text-stone-200 hover:border-stone-400'
                            }`}
                          >
                            <PaymentOperatorBadge operator={op} size="sm" />
                            <div className="min-w-0 flex-1">
                              <div className="truncate flex items-center gap-1">
                                <span>{OPERATOR_LABELS[op]}</span>
                                {isZoneLocal && (
                                  <span className="text-[9px] font-bold text-emerald-600 dark:text-emerald-400">
                                    • Local
                                  </span>
                                )}
                              </div>
                              <div className="text-[9px] font-normal opacity-75 truncate">
                                {OPERATOR_ZONE_DESCRIPTIONS[op]}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {splitPreview && (
                <div className="rounded-xl bg-stone-50 dark:bg-stone-950 p-4 space-y-2 text-xs">
                  <div className="flex justify-between text-stone-600 dark:text-stone-400">
                    <span>Sous-total contenus ({splitPreview.itemsCount})</span>
                    <span className="font-mono tabular-nums">
                      {formatZoneAmount(splitPreview.grossTotalFcfa, displayCurrency)}
                    </span>
                  </div>
                  {(splitPreview.totalSuperfanDiscountFcfa || 0) > 0 && (
                    <div className="flex justify-between text-[#FF6600] font-semibold">
                      <span>Réduction Superfan (-10%)</span>
                      <span className="font-mono tabular-nums">
                        -{formatZoneAmount(splitPreview.totalSuperfanDiscountFcfa || 0, displayCurrency)}
                      </span>
                    </div>
                  )}
                  {splitPreview.groupedDiscountApplied && (
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-semibold">
                      <span>Réduction multi-contenus (-{splitPreview.multiItemDiscountPercent}%)</span>
                      <span className="font-mono tabular-nums">
                        -{formatZoneAmount(splitPreview.totalDiscountFcfa, displayCurrency)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-sm text-stone-900 dark:text-stone-100 pt-2 border-t border-stone-200 dark:border-stone-800">
                    <span>Total à payer (0% frais ajoutés)</span>
                    <div className="text-right">
                      <span className="font-mono tabular-nums text-[#FF6600] block">
                        {formatZoneAmount(splitPreview.totalToPayFcfa, displayCurrency)}
                      </span>
                      {displayCurrency !== 'XOF' && (
                        <span className="text-[10px] font-mono text-stone-500 dark:text-stone-400 block">
                          Base officielle : {formatFcfa(splitPreview.totalToPayFcfa)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-stone-200 dark:border-stone-800 space-y-1 text-[11px] text-stone-500">
                    <div className="flex justify-between">
                      <span>Part Artiste(s)</span>
                      <span className="font-mono tabular-nums">
                        {formatZoneAmount(splitPreview.totalArtistShareFcfa, displayCurrency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>
                        Part Production &amp; ayants droit nette (-{splitPreview.effectiveOperatorFeePercent}%)
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatZoneAmount(splitPreview.totalProductionShareFcfa, displayCurrency)}
                      </span>
                    </div>
                    {splitPreview.totalAppCommissionFcfa > 0 && (
                      <div className="flex justify-between text-amber-600 dark:text-amber-400 font-semibold">
                        <span>Frais structure Pyramide (Partenaire 10%)</span>
                        <span className="font-mono tabular-nums">
                          {formatZoneAmount(splitPreview.totalAppCommissionFcfa, displayCurrency)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-stone-500">
                      <span>
                        Frais {OPERATOR_LABELS[operator]} ({splitPreview.effectiveOperatorFeePercent}% déduit Prod.)
                      </span>
                      <span className="font-mono tabular-nums">
                        {formatZoneAmount(splitPreview.totalOperatorFeeFcfa, displayCurrency)}
                      </span>
                    </div>
                    <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                      <span>Commission Pyramide</span>
                      <span className="font-mono tabular-nums font-bold">
                        {formatZoneAmount(0, displayCurrency)}
                      </span>
                    </div>
                    <p className="pt-1.5 border-t border-stone-200/70 dark:border-stone-800/70 text-[10px] leading-relaxed text-stone-500 dark:text-stone-400">
                      <strong>Transparence institutionnelle :</strong> achat en mode réel via API clé, CinetPay ou Flutterwave. Les frais opérateur et de création/règlement de compte sont prélevés de manière transparente jusqu’au montant total facturé ({formatZoneAmount(splitPreview.totalToPayFcfa, displayCurrency)}).
                    </p>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={handleCheckout}
                className="w-full py-3 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00] disabled:opacity-60 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  {busy
                    ? 'Traitement sécurisé...'
                    : `Payer ${splitPreview ? formatZoneAmount(splitPreview.totalToPayFcfa, displayCurrency) : ''}`}
                </span>
              </button>
              <PaymentRequestStatus feedback={checkoutFeedback} />
              {externalCheckoutUrl && (
                <a
                  href={externalCheckoutUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block w-full text-center py-2 rounded-xl border border-[#FF6600] text-[#FF6600] text-xs font-semibold hover:bg-[#FF6600]/10"
                >
                  Ouvrir le portail de paiement sécurisé ({OPERATOR_LABELS[operator]})
                </a>
              )}
            </>
          )}
        </aside>
      </div>
    </div>
  );
};
