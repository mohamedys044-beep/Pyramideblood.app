import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut,
  reload,
  deleteUser,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  limit,
} from 'firebase/firestore';
import {
  activeDeviceSlot,
  appleProvider,
  auth,
  db,
  facebookProvider,
  getSlotAuth,
  getSlotDb,
  googleProvider,
  handleFirestoreError,
  OperationType,
  setActiveDeviceSlot,
  slot1Auth,
  slot1Db,
  slot2Auth,
  type DeviceAccountSlot,
} from '../lib/firebase';
import { purgeWorkOffline } from '../lib/drmVault';
import {
  clearOfflineUserSnapshots,
  readOfflineLibrarySnapshot as readIdbOfflineLibrary,
  saveOfflineLibrarySnapshot,
} from '../lib/offlineCache';
import { computeConditionsDigest, sanitizeStrictText } from '../lib/cyberShield';
import {
  FREE_STORAGE_BYTES,
  MASTER_ADMIN_EMAIL,
  SUPPORTED_DISPLAY_CURRENCIES,
  detectBrowserZoneCurrency,
  getDefaultCurrencyForCountry,
  isValidEmailAddress,
  type DisplayCurrencyCode,
} from '../shared/pyramideLogic';
import type {
  ArtistPage,
  FollowRelation,
  GalerieItem,
  MusicalWork,
  OrganizerPage,
  PlatformConfig,
  SuperfanBadge,
  UserNotification,
  UserPrivateInfo,
  UserPublicProfile,
} from '../types/pyramide';

export const DEFAULT_PLATFORM_CONFIG: PlatformConfig = {
  appName: 'Pyramide',
  slogan: 'Soutenons aux max nos artistes.',
  legalStatus: 'Entreprise Indépendante',
  officialUrl: '',
  rccm: '',
  cepici: '',
  phone: '',
  gmail: '',
  facebook: '',
  whatsapp: '',
  instagram: '',
  tiktok: '',
  fax: '',
  primaryColor: '#FF6600',
  secondaryColor: '#A67B5B',
  backgroundColor: '',
  surfaceColor: '',
  logoUrl: '',
  themeStyle: 'cyber_pro',
  themeAnimationUrl: '',
  themeAnimationName: '',
  themeAnimationType: 'none',
  heroBannerTitle: 'Pyramide',
  heroBannerSubtitle:
    "Côte d'Ivoire, Mali, Burkina Faso, Sénégal, Togo, Bénin, Guinée, Ghana, Cameroun, Congo RD & Nigeria (Orange, MTN, Moov, Wave, Mixx/T-Money, Flooz, Telecel, Airtel, M-Pesa, OPay & Cartes Visa/MC via CinetPay & Flutterwave) · 0% commission sur les ventes",
  footerText: '',
  termsText:
    'Tout contenu publié respecte les droits d’auteur déclarés (contrat PyramideRightsDeclaration — Label : 25% Artiste, 40% Production, 10% Beatmaker, 5% Manager, 5% Éditeur si oui, 15% Featuring si oui ; Indépendant : 40% Artiste, 10% Manager si oui, 20% Beatmaker, 10% Éditeur si oui, 20% Featuring si oui ; frais d’agrégation -1,5% chez la production).',
  conditionsHash: '',
  cyberShieldEnabled: true,
  antiPiracyStrictMode: true,
  watermarkDrmEnabled: true,
  preLaunchMode: false,
};

export interface RecentAccountHint {
  uid: string;
  displayName: string;
  addressId: string;
  isGoogle: boolean;
}

export interface DeviceSlotAccountSummary {
  slot: DeviceAccountSlot;
  uid: string;
  displayName: string;
  email: string;
  photoUrl?: string;
  emailVerified: boolean;
}

export type FanInteractionMetric =
  | 'purchasesCount'
  | 'likesCount'
  | 'streamsCount'
  | 'commentsCount'
  | 'sharesCount';

interface RegisterInput {
  firstName: string;
  lastName: string;
  birthDate: string;
  addressId: string;
  password: string;
  country: string;
  acceptedTerms: boolean;
  photoUrl?: string;
}

interface AuthContextValue {
  authReady: boolean;
  activeSlot: DeviceAccountSlot;
  slotUsers: Record<DeviceAccountSlot, DeviceSlotAccountSummary | null>;
  switchDeviceSlot: (slot: DeviceAccountSlot) => void;
  logoutSlot: (slot: DeviceAccountSlot) => Promise<void>;
  firebaseUser: User | null;
  isSuperAdmin: boolean;
  needsProfileCompletion: boolean;
  userProfile: UserPublicProfile | null;
  privateInfo: UserPrivateInfo | null;
  platformConfig: PlatformConfig;
  myArtistPages: ArtistPage[];
  myOrganizerPages: OrganizerPage[];
  follows: FollowRelation[];
  notifications: UserNotification[];
  galerieItems: GalerieItem[];
  mySuperfanBadges: SuperfanBadge[];
  activeSuperfanBadges: SuperfanBadge[];
  recordFanInteraction: (artistId: string, metric: FanInteractionMetric) => Promise<void>;
  recentAccounts: RecentAccountHint[];
  removeRecentAccount: (uid: string) => void;
  cart: MusicalWork[];
  addToCart: (work: MusicalWork) => void;
  removeFromCart: (workId: string) => void;
  clearCart: () => void;
  signInWithGoogle: (targetSlot?: DeviceAccountSlot) => Promise<void>;
  signInWithFacebook: () => Promise<void>;
  signInWithApple: () => Promise<void>;
  signInWithCredentials: (addressId: string, password: string, targetSlot?: DeviceAccountSlot) => Promise<void>;
  registerUser: (input: RegisterInput, targetSlot?: DeviceAccountSlot) => Promise<{ needsVerification: boolean }>;
  completeUserProfile: (input: Omit<RegisterInput, 'password'>) => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  resendVerificationEmail: () => Promise<void>;
  refreshUserData: () => Promise<void>;
  displayCurrency: DisplayCurrencyCode;
  isManualCurrency: boolean;
  setDisplayCurrency: (code: DisplayCurrencyCode, manual?: boolean) => void;
  resetZoneCurrency: () => void;
  offlineLibraryUid: string | null;
  deleteAccount: () => Promise<void>;
  logout: () => Promise<void>;
}

const OFFLINE_LIBRARY_CACHE_KEY = 'pyramide_offline_library_v1';
const PLATFORM_CONFIG_CACHE_KEY = 'pyramide_platform_config_cache_v1';
const VERIFIED_LOGO_CACHE_KEY = 'pyramide_verified_logo_url_v1';

function readCachedPlatformConfig(): PlatformConfig {
  try {
    if (typeof window === 'undefined') return DEFAULT_PLATFORM_CONFIG;
    const raw = window.localStorage.getItem(PLATFORM_CONFIG_CACHE_KEY);
    if (!raw) return DEFAULT_PLATFORM_CONFIG;
    const parsed = JSON.parse(raw) as Partial<PlatformConfig>;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_PLATFORM_CONFIG;
    return {
      ...DEFAULT_PLATFORM_CONFIG,
      ...parsed,
    };
  } catch {
    return DEFAULT_PLATFORM_CONFIG;
  }
}

function writeCachedPlatformConfig(config: PlatformConfig): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(PLATFORM_CONFIG_CACHE_KEY, JSON.stringify(config));
    if (typeof config.logoUrl === 'string' && config.logoUrl.trim()) {
      window.localStorage.setItem(VERIFIED_LOGO_CACHE_KEY, config.logoUrl.trim());
    } else if (config.logoUrl === '') {
      window.localStorage.removeItem(VERIFIED_LOGO_CACHE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

interface OfflineLibrarySnapshot {
  uid: string;
  userProfile: UserPublicProfile | null;
  galerieItems: GalerieItem[];
  updatedAt: string;
}

function readOfflineLibrarySnapshot(): OfflineLibrarySnapshot | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_LIBRARY_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineLibrarySnapshot>;
    if (!parsed || typeof parsed.uid !== 'string' || !parsed.uid) return null;
    return {
      uid: parsed.uid,
      userProfile: parsed.userProfile || null,
      galerieItems: Array.isArray(parsed.galerieItems) ? parsed.galerieItems : [],
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    };
  } catch {
    return null;
  }
}

function writeOfflineLibrarySnapshot(snapshot: OfflineLibrarySnapshot): void {
  try {
    window.localStorage.setItem(OFFLINE_LIBRARY_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // ignore storage quota errors
  }
}

function clearOfflineLibrarySnapshot(): void {
  try {
    window.localStorage.removeItem(OFFLINE_LIBRARY_CACHE_KEY);
  } catch {
    // ignore storage errors
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [activeSlot, setActiveSlot] = useState<DeviceAccountSlot>(1);
  const [slot1User, setSlot1User] = useState<User | null>(slot1Auth.currentUser);
  const [slot1Ready, setSlot1Ready] = useState(false);
  const [slotProfileMeta, setSlotProfileMeta] = useState<
    Record<DeviceAccountSlot, { displayName?: string; photoUrl?: string } | null>
  >({ 1: null, 2: null });

  const [initialOfflineCache] = useState<OfflineLibrarySnapshot | null>(() =>
    readOfflineLibrarySnapshot()
  );
  const [offlineLibraryUid, setOfflineLibraryUid] = useState<string | null>(
    () => initialOfflineCache?.uid || null
  );
  const [userProfile, setUserProfile] = useState<UserPublicProfile | null>(
    () => initialOfflineCache?.userProfile || null
  );
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [needsProfileCompletion, setNeedsProfileCompletion] = useState(false);
  const [platformConfig, setPlatformConfig] = useState<PlatformConfig>(() => readCachedPlatformConfig());
  const [myArtistPages, setMyArtistPages] = useState<ArtistPage[]>([]);
  const [myOrganizerPages, setMyOrganizerPages] = useState<OrganizerPage[]>([]);
  const [follows, setFollows] = useState<FollowRelation[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [galerieItems, setGalerieItems] = useState<GalerieItem[]>(
    () => initialOfflineCache?.galerieItems || []
  );
  const [mySuperfanBadges, setMySuperfanBadges] = useState<SuperfanBadge[]>([]);

  const [recentAccounts, setRecentAccounts] = useState<RecentAccountHint[]>(() => {
    try {
      const saved = localStorage.getItem('pyramide_recent_accounts_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });
  const [cart, setCart] = useState<MusicalWork[]>(() => {
    try {
      const saved = localStorage.getItem('pyramide_cart_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        return Array.isArray(parsed) ? parsed : [];
      }
    } catch {
      // ignore storage errors
    }
    return [];
  });

  const [isManualCurrency, setIsManualCurrency] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('pyramide_display_currency_v1') as DisplayCurrencyCode | null;
      return Boolean(saved && SUPPORTED_DISPLAY_CURRENCIES.some((c) => c.code === saved));
    } catch {
      return false;
    }
  });

  const [displayCurrency, setDisplayCurrencyState] = useState<DisplayCurrencyCode>(() => {
    try {
      const saved = localStorage.getItem('pyramide_display_currency_v1') as DisplayCurrencyCode | null;
      if (saved && SUPPORTED_DISPLAY_CURRENCIES.some((c) => c.code === saved)) {
        return saved;
      }
    } catch {
      // ignore storage errors
    }
    return detectBrowserZoneCurrency();
  });

  useEffect(() => {
    if (!isManualCurrency && userProfile?.country) {
      setDisplayCurrencyState(getDefaultCurrencyForCountry(userProfile.country));
    }
  }, [userProfile?.country, isManualCurrency]);

  const setDisplayCurrency = useCallback((code: DisplayCurrencyCode, manual: boolean = true) => {
    setDisplayCurrencyState(code);
    setIsManualCurrency(manual);
    try {
      if (manual) {
        localStorage.setItem('pyramide_display_currency_v1', code);
      } else {
        localStorage.removeItem('pyramide_display_currency_v1');
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const resetZoneCurrency = useCallback(() => {
    setIsManualCurrency(false);
    try {
      localStorage.removeItem('pyramide_display_currency_v1');
    } catch {
      // ignore storage errors
    }
    const autoCode = userProfile?.country
      ? getDefaultCurrencyForCountry(userProfile.country)
      : detectBrowserZoneCurrency();
    setDisplayCurrencyState(autoCode);
  }, [userProfile?.country]);

  useEffect(() => {
    try {
      localStorage.setItem('pyramide_cart_v1', JSON.stringify(cart));
    } catch {
      // ignore storage errors
    }
  }, [cart]);

  useEffect(() => {
    try {
      localStorage.setItem('pyramide_recent_accounts_v1', JSON.stringify(recentAccounts));
    } catch {
      // ignore storage errors
    }
  }, [recentAccounts]);

  const rememberAccountHint = useCallback((hint: RecentAccountHint) => {
    if (!hint.uid || !hint.addressId) return;
    setRecentAccounts((prev) => {
      const filtered = prev.filter((item) => item.uid !== hint.uid);
      return [hint, ...filtered].slice(0, 6);
    });
  }, []);

  const removeRecentAccount = useCallback((uid: string) => {
    setRecentAccounts((prev) => prev.filter((item) => item.uid !== uid));
  }, []);

  const addToCart = useCallback((work: MusicalWork) => {
    setCart((prev) => (prev.some((c) => c.id === work.id) ? prev : [...prev, work]));
  }, []);

  const removeFromCart = useCallback((workId: string) => {
    setCart((prev) => prev.filter((c) => c.id !== workId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const [slot2User, setSlot2User] = useState<User | null>(slot2Auth.currentUser);
  const [slot2Ready, setSlot2Ready] = useState(false);

  const isSlot1SuperAdmin = Boolean(
    slot1User &&
      slot1User.emailVerified &&
      slot1User.email?.toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase()
  );

  // Slot 1 always active; Slot 2 strictly reserved for the verified Super Admin (2 accounts on 1 device)
  useEffect(() => {
    const unsub1 = onAuthStateChanged(slot1Auth, (u) => {
      setSlot1User(u);
      setSlot1Ready(true);
      if (u) {
        getDoc(doc(slot1Db, 'users', u.uid))
          .then((snap) => {
            if (snap.exists()) {
              const p = snap.data() as UserPublicProfile;
              setSlotProfileMeta((prev) => ({
                ...prev,
                1: { displayName: p.displayName, photoUrl: p.photoUrl },
              }));
            }
          })
          .catch(() => {});
      } else {
        setSlotProfileMeta({ 1: null, 2: null });
        if (slot2Auth.currentUser) {
          signOut(slot2Auth).catch(() => {});
        }
        setActiveDeviceSlot(1);
        setActiveSlot(1);
      }
    });

    const unsub2 = onAuthStateChanged(slot2Auth, (u) => {
      setSlot2User(u);
      setSlot2Ready(true);
      if (u) {
        getDoc(doc(getSlotDb(2), 'users', u.uid))
          .then((snap) => {
            if (snap.exists()) {
              const p = snap.data() as UserPublicProfile;
              setSlotProfileMeta((prev) => ({
                ...prev,
                2: { displayName: p.displayName, photoUrl: p.photoUrl },
              }));
            }
          })
          .catch(() => {});
      } else {
        setSlotProfileMeta((prev) => ({ ...prev, 2: null }));
        setActiveDeviceSlot(1);
        setActiveSlot((prev) => (prev === 2 ? 1 : prev));
      }
    });

    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  // Force sign out Slot 2 if Slot 1 is not the verified Super Admin
  useEffect(() => {
    if (slot1Ready && !isSlot1SuperAdmin && slot2Auth.currentUser) {
      signOut(slot2Auth).catch(() => {});
      setActiveDeviceSlot(1);
      setActiveSlot(1);
    }
  }, [slot1Ready, isSlot1SuperAdmin]);

  const effectiveSlot: DeviceAccountSlot = isSlot1SuperAdmin && activeSlot === 2 && slot2User ? 2 : 1;
  const firebaseUser = effectiveSlot === 2 ? slot2User : slot1User;
  const authReady = slot1Ready && (isSlot1SuperAdmin ? slot2Ready : true);

  const slotUsers = useMemo<Record<DeviceAccountSlot, DeviceSlotAccountSummary | null>>(() => {
    const build = (slot: DeviceAccountSlot, u: User | null): DeviceSlotAccountSummary | null => {
      if (!u) return null;
      const meta = slotProfileMeta[slot];
      return {
        slot,
        uid: u.uid,
        displayName: meta?.displayName || u.displayName || u.email || 'Compte Pyramide',
        email: u.email || '',
        photoUrl: meta?.photoUrl || u.photoURL || '',
        emailVerified: u.emailVerified,
      };
    };
    return {
      1: build(1, slot1User),
      2: isSlot1SuperAdmin ? build(2, slot2User) : null,
    };
  }, [slot1User, slot2User, slotProfileMeta, isSlot1SuperAdmin]);

  const isSuperAdmin = Boolean(
    isSlot1SuperAdmin ||
      (firebaseUser &&
        firebaseUser.emailVerified &&
        firebaseUser.email?.toLowerCase() === MASTER_ADMIN_EMAIL.toLowerCase())
  );

  useEffect(() => {
    const configRef = doc(getSlotDb(activeSlot), 'appConfig', 'platform');
    const unsub = onSnapshot(
      configRef,
      (snap) => {
        if (snap.exists()) {
          const mergedConfig: PlatformConfig = {
            ...DEFAULT_PLATFORM_CONFIG,
            ...(snap.data() as Partial<PlatformConfig>),
          };
          setPlatformConfig(mergedConfig);
          writeCachedPlatformConfig(mergedConfig);
        }
      },
      (err) => {
        console.warn('Config load info:', err.message);
      }
    );
    return unsub;
  }, [activeSlot]);

  const isPreLaunchActive = platformConfig.preLaunchMode !== false;

  const loadUserScopedCollections = useCallback(
    async (uid: string, verified: boolean, slotOverride?: DeviceAccountSlot) => {
      const targetSlot = slotOverride ?? activeSlot;
      const targetAuth = getSlotAuth(targetSlot);
      const targetDb = getSlotDb(targetSlot);

      if (!verified && !isPreLaunchActive) {
        if (targetSlot === activeSlot) {
          setUserProfile(null);
          setPrivateInfo(null);
          setNeedsProfileCompletion(false);
        }
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const cached = readOfflineLibrarySnapshot();
        if (cached && cached.uid === uid && targetSlot === activeSlot) {
          setOfflineLibraryUid(cached.uid);
          if (cached.userProfile) setUserProfile(cached.userProfile);
          setGalerieItems(cached.galerieItems);
          setNeedsProfileCompletion(false);
        }
        return;
      }

      try {
        const userSnap = await getDoc(doc(targetDb, 'users', uid));
        if (userSnap.exists()) {
          const loadedProfile = userSnap.data() as UserPublicProfile;
          setSlotProfileMeta((prev) => ({
            ...prev,
            [targetSlot]: { displayName: loadedProfile.displayName, photoUrl: loadedProfile.photoUrl },
          }));

          let loadedAddress = targetAuth.currentUser?.email || '';
          let loadedPriv: UserPrivateInfo | null = null;
          try {
            const privSnap = await getDoc(doc(targetDb, 'users', uid, 'private', 'info'));
            if (privSnap.exists()) {
              loadedPriv = privSnap.data() as UserPrivateInfo;
              loadedAddress = loadedPriv.addressId || loadedAddress;
            }
            const isGoogle = Boolean(
              targetAuth.currentUser?.providerData?.some((p) => p.providerId === 'google.com')
            );
            rememberAccountHint({
              uid,
              displayName: loadedProfile.displayName,
              addressId: loadedAddress,
              isGoogle,
            });
          } catch (err) {
            if (typeof navigator === 'undefined' || navigator.onLine) {
              handleFirestoreError(err, OperationType.GET, `users/${uid}/private/info`);
            }
          }

          if (targetSlot === activeSlot) {
            setUserProfile(loadedProfile);
            setPrivateInfo(loadedPriv);
            setNeedsProfileCompletion(false);
            setOfflineLibraryUid(uid);
            const existingCache = readOfflineLibrarySnapshot();
            writeOfflineLibrarySnapshot({
              uid,
              userProfile: loadedProfile,
              galerieItems: existingCache?.uid === uid ? existingCache.galerieItems : [],
              updatedAt: new Date().toISOString(),
            });
          }
        } else if (targetSlot === activeSlot) {
          setUserProfile(null);
          setPrivateInfo(null);
          setNeedsProfileCompletion(true);
        }

        if (targetSlot === activeSlot) {
          const [artistsSnap, orgsSnap] = await Promise.all([
            getDocs(query(collection(targetDb, 'artistPages'), where('ownerId', '==', uid), limit(20))),
            getDocs(query(collection(targetDb, 'organizerPages'), where('ownerId', '==', uid), limit(20))),
          ]);
          setMyArtistPages(artistsSnap.docs.map((d) => ({ ...(d.data() as ArtistPage), id: d.id })));
          setMyOrganizerPages(orgsSnap.docs.map((d) => ({ ...(d.data() as OrganizerPage), id: d.id })));
        }
      } catch (err) {
        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          const cached = readOfflineLibrarySnapshot();
          if (cached && cached.uid === uid && targetSlot === activeSlot) {
            setOfflineLibraryUid(cached.uid);
            if (cached.userProfile) setUserProfile(cached.userProfile);
            setGalerieItems(cached.galerieItems);
            setNeedsProfileCompletion(false);
          }
          return;
        }
        handleFirestoreError(err, OperationType.GET, `users/${uid}`);
      }
    },
    [activeSlot, isPreLaunchActive, rememberAccountHint]
  );

  useEffect(() => {
    if (!authReady) return;
    if (firebaseUser) {
      const cached = readOfflineLibrarySnapshot();
      if (cached && cached.uid === firebaseUser.uid) {
        setOfflineLibraryUid(cached.uid);
        setGalerieItems((prev) => (prev.length > 0 ? prev : cached.galerieItems));
        if (cached.userProfile) {
          setUserProfile((prev) => prev || cached.userProfile);
        }
      }
      loadUserScopedCollections(firebaseUser.uid, firebaseUser.emailVerified, activeSlot);
    } else {
      const isOfflineNow = typeof navigator !== 'undefined' && !navigator.onLine;
      const cached = readOfflineLibrarySnapshot();
      if (isOfflineNow && cached && cached.galerieItems.length > 0) {
        setOfflineLibraryUid(cached.uid);
        setUserProfile(cached.userProfile);
        setGalerieItems(cached.galerieItems);
        setNeedsProfileCompletion(false);
      } else {
        setUserProfile(null);
        setGalerieItems([]);
        setOfflineLibraryUid(null);
      }
      setPrivateInfo(null);
      setMyArtistPages([]);
      setMyOrganizerPages([]);
      setFollows([]);
      setNotifications([]);
      setMySuperfanBadges([]);
    }
  }, [authReady, firebaseUser, activeSlot, loadUserScopedCollections]);

  useEffect(() => {
    if (!authReady || !firebaseUser || (!firebaseUser.emailVerified && !isPreLaunchActive)) return;
    const uid = firebaseUser.uid;
    const currentDb = getSlotDb(activeSlot);

    const unsubFollows = onSnapshot(
      query(collection(currentDb, 'users', uid, 'follows'), limit(100)),
      (snap) => {
        setFollows(snap.docs.map((d) => d.data() as FollowRelation));
      },
      (err) => {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/follows`);
        }
      }
    );

    const unsubNotifs = onSnapshot(
      query(collection(currentDb, 'users', uid, 'notifications'), limit(50)),
      (snap) => {
        setNotifications(snap.docs.map((d) => ({ ...(d.data() as UserNotification), id: d.id })));
      },
      (err) => {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/notifications`);
        }
      }
    );

    const unsubLibrary = onSnapshot(
      query(collection(currentDb, 'users', uid, 'library'), limit(100)),
      (snap) => {
        const items = snap.docs.map((d) => ({ ...(d.data() as GalerieItem), id: d.id }));
        setGalerieItems(items);
        setOfflineLibraryUid(uid);
        const existing = readOfflineLibrarySnapshot();
        writeOfflineLibrarySnapshot({
          uid,
          userProfile: existing?.uid === uid ? existing.userProfile : userProfile,
          galerieItems: items,
          updatedAt: new Date().toISOString(),
        });
      },
      (err) => {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          handleFirestoreError(err, OperationType.LIST, `users/${uid}/library`);
        }
      }
    );

    const unsubSuperfan = onSnapshot(
      query(collection(currentDb, 'users', uid, 'superfanBadges'), limit(100)),
      (snap) => {
        setMySuperfanBadges(snap.docs.map((d) => d.data() as SuperfanBadge));
      },
      () => {
        // gracefully keep empty if rules/index still syncing
        setMySuperfanBadges([]);
      }
    );

    return () => {
      unsubFollows();
      unsubNotifs();
      unsubLibrary();
      unsubSuperfan();
    };
  }, [authReady, firebaseUser, activeSlot, isPreLaunchActive]);

  const activeSuperfanBadges = useMemo(() => {
    const nowMs = Date.now();
    return mySuperfanBadges.filter((b) => {
      const exp = Date.parse(b.expiresAt || '');
      return !Number.isNaN(exp) && exp > nowMs;
    });
  }, [mySuperfanBadges]);

  const switchDeviceSlot = useCallback(
    (slot: DeviceAccountSlot) => {
      if (slot === 2 && !isSlot1SuperAdmin) return;
      if (slot === 2 && !slot2Auth.currentUser) return;
      setActiveDeviceSlot(slot);
      setActiveSlot(slot);
      const targetUser = slot === 2 ? slot2Auth.currentUser : slot1Auth.currentUser;
      if (targetUser) {
        void loadUserScopedCollections(targetUser.uid, targetUser.emailVerified, slot);
      }
    },
    [isSlot1SuperAdmin, loadUserScopedCollections]
  );

  useEffect(() => {
    const uid = firebaseUser?.uid || offlineLibraryUid;
    if (!uid || (typeof navigator !== 'undefined' && !navigator.onLine)) return;
    if (!firebaseUser) return;
    if (!userProfile && galerieItems.length === 0 && myArtistPages.length === 0) return;
    void saveOfflineLibrarySnapshot({
      uid,
      userProfile,
      galerieItems,
      myArtistPages,
      myOrganizerPages,
      follows,
    });
  }, [firebaseUser, offlineLibraryUid, userProfile, galerieItems, myArtistPages, myOrganizerPages, follows]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine) return;
    void readIdbOfflineLibrary().then((snap) => {
      if (!snap) return;
      setOfflineLibraryUid((prev) => prev || snap.uid);
      setUserProfile((prev) => prev || snap.userProfile);
      setGalerieItems((prev) => (prev.length > 0 ? prev : snap.galerieItems));
      setMyArtistPages((prev) => (prev.length > 0 ? prev : snap.myArtistPages));
      setMyOrganizerPages((prev) => (prev.length > 0 ? prev : snap.myOrganizerPages));
      setFollows((prev) => (prev.length > 0 ? prev : snap.follows));
    });
  }, []);

  const logoutSlot = useCallback(
    async (slot: DeviceAccountSlot) => {
      if (slot === 2 && isSlot1SuperAdmin) {
        await signOut(slot2Auth).catch(() => {});
        setActiveDeviceSlot(1);
        setActiveSlot(1);
        if (slot1Auth.currentUser) {
          void loadUserScopedCollections(slot1Auth.currentUser.uid, slot1Auth.currentUser.emailVerified, 1);
        }
        return;
      }
      await signOut(slot1Auth);
      if (slot2Auth.currentUser) {
        await signOut(slot2Auth).catch(() => {});
      }
      try {
        window.localStorage.removeItem('pyramide_device_page_lock_v1');
      } catch {
        // ignore storage errors
      }
      clearOfflineLibrarySnapshot();
      void clearOfflineUserSnapshots();
      setOfflineLibraryUid(null);
      setGalerieItems([]);
      setActiveDeviceSlot(1);
      setActiveSlot(1);
    },
    [isSlot1SuperAdmin, loadUserScopedCollections]
  );

  const recordFanInteraction = useCallback(
    async (artistId: string, metric: FanInteractionMetric) => {
      if (!firebaseUser || !userProfile || !artistId) return;
      const uid = firebaseUser.uid;
      const currentDb = getSlotDb(activeSlot);
      const fanRef = doc(currentDb, 'artistPages', artistId, 'fans', uid);
      try {
        const existing = await getDoc(fanRef);
        if (existing.exists()) {
          await setDoc(
            fanRef,
            {
              [metric]: increment(1),
              fanName: userProfile.displayName,
              country: userProfile.country,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } else {
          await setDoc(fanRef, {
            artistId,
            fanUid: uid,
            fanName: userProfile.displayName,
            country: userProfile.country,
            purchasesCount: metric === 'purchasesCount' ? 1 : 0,
            likesCount: metric === 'likesCount' ? 1 : 0,
            streamsCount: metric === 'streamsCount' ? 1 : 0,
            commentsCount: metric === 'commentsCount' ? 1 : 0,
            sharesCount: metric === 'sharesCount' ? 1 : 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking engagement metric tracking
      }
    },
    [firebaseUser, userProfile, activeSlot]
  );

  const signInWithGoogle = async (targetSlot?: DeviceAccountSlot) => {
    if (targetSlot === 2) {
      if (!isSlot1SuperAdmin) {
        throw new Error('Seul l’administrateur PY bLOOd peut connecter 2 comptes sur cet appareil.');
      }
      setActiveDeviceSlot(2);
      setActiveSlot(2);
      const result = await signInWithPopup(slot2Auth, googleProvider);
      await loadUserScopedCollections(result.user.uid, result.user.emailVerified, 2);
      return;
    }
    if (slot1Auth.currentUser) {
      throw new Error('Un seul compte utilisateur est autorisé sur cet appareil. Déconnectez d’abord le compte actif.');
    }
    setActiveDeviceSlot(1);
    setActiveSlot(1);
    const result = await signInWithPopup(slot1Auth, googleProvider);
    await loadUserScopedCollections(result.user.uid, result.user.emailVerified, 1);
  };

  const signInWithFacebook = async () => {
    if (slot1Auth.currentUser) {
      throw new Error('Un seul compte utilisateur est autorisé sur cet appareil. Déconnectez d’abord le compte actif.');
    }
    setActiveDeviceSlot(1);
    setActiveSlot(1);
    const result = await signInWithPopup(slot1Auth, facebookProvider);
    await loadUserScopedCollections(result.user.uid, result.user.emailVerified, 1);
  };

  const signInWithApple = async () => {
    if (slot1Auth.currentUser) {
      throw new Error('Un seul compte utilisateur est autorisé sur cet appareil. Déconnectez d’abord le compte actif.');
    }
    setActiveDeviceSlot(1);
    setActiveSlot(1);
    const result = await signInWithPopup(slot1Auth, appleProvider);
    await loadUserScopedCollections(result.user.uid, result.user.emailVerified, 1);
  };

  const signInWithCredentials = async (
    addressId: string,
    password: string,
    _targetSlot?: DeviceAccountSlot
  ) => {
    if (slot1Auth.currentUser) {
      throw new Error('Un seul compte utilisateur est autorisé sur cet appareil. Déconnectez d’abord le compte actif.');
    }
    if (!isValidEmailAddress(addressId)) {
      throw new Error('Veuillez saisir une adresse email valide.');
    }
    setActiveDeviceSlot(1);
    setActiveSlot(1);
    const result = await signInWithEmailAndPassword(slot1Auth, addressId.trim(), password);
    await loadUserScopedCollections(result.user.uid, result.user.emailVerified, 1);
  };

  const registerUser = async (
    input: RegisterInput,
    _targetSlot?: DeviceAccountSlot
  ): Promise<{ needsVerification: boolean }> => {
    if (slot1Auth.currentUser) {
      throw new Error('Un seul compte utilisateur est autorisé sur cet appareil. Déconnectez d’abord le compte actif.');
    }
    if (!isValidEmailAddress(input.addressId)) {
      throw new Error('Veuillez saisir une adresse email valide.');
    }
    setActiveDeviceSlot(1);
    setActiveSlot(1);
    const slot = 1 as DeviceAccountSlot;
    const slotAuthInstance = getSlotAuth(slot);
    const cred = await createUserWithEmailAndPassword(
      slotAuthInstance,
      input.addressId.trim(),
      input.password
    );
    if (!cred.user.emailVerified && !isPreLaunchActive) {
      await sendEmailVerification(cred.user);
      sessionStorage.setItem(
        `pyr_pending_profile_${cred.user.uid}`,
        JSON.stringify({
          firstName: input.firstName.trim(),
          lastName: input.lastName.trim(),
          birthDate: input.birthDate,
          addressId: input.addressId.trim(),
          country: input.country,
          acceptedTerms: input.acceptedTerms,
          photoUrl: input.photoUrl || '',
        })
      );
      return { needsVerification: true };
    }
    if (!cred.user.emailVerified) {
      sendEmailVerification(cred.user).catch(() => {});
    }
    await completeUserProfile(
      {
        firstName: input.firstName,
        lastName: input.lastName,
        birthDate: input.birthDate,
        addressId: input.addressId,
        country: input.country,
        acceptedTerms: input.acceptedTerms,
        photoUrl: input.photoUrl,
      },
      slot
    );
    return { needsVerification: false };
  };

  const completeUserProfile = async (
    input: Omit<RegisterInput, 'password'>,
    targetSlot?: DeviceAccountSlot
  ) => {
    const slot = targetSlot ?? activeDeviceSlot;
    const slotAuthInstance = getSlotAuth(slot);
    const slotDbInstance = getSlotDb(slot);
    const user = slotAuthInstance.currentUser;
    if (!user) throw new Error('Utilisateur non connecté.');
    if (!user.emailVerified && !isPreLaunchActive) {
      throw new Error('Veuillez vérifier votre adresse e-mail avant de finaliser le profil.');
    }

    const uid = user.uid;
    const firstName = sanitizeStrictText(input.firstName, 60);
    const lastName = sanitizeStrictText(input.lastName, 60);
    const displayName = `${firstName} ${lastName}`.trim().slice(0, 100);
    const acceptedAt = new Date().toISOString();
    const conditionsHash = await computeConditionsDigest({
      termsText: platformConfig.termsText || DEFAULT_PLATFORM_CONFIG.termsText || '',
      uid,
      acceptedAt,
    });

    try {
      await setDoc(doc(slotDbInstance, 'users', uid), {
        uid,
        displayName,
        firstName,
        lastName,
        accountType: 'fan',
        country: input.country.slice(0, 80),
        photoUrl: (input.photoUrl || user.photoURL || '').slice(0, 200000),
        adFreeUntil: null,
        storageLimitBytes: FREE_STORAGE_BYTES,
        storageUsedBytes: 0,
        notificationsEnabled: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(slotDbInstance, 'users', uid, 'private', 'info'), {
        uid,
        addressId: sanitizeStrictText(input.addressId, 160),
        birthDate: input.birthDate.slice(0, 20),
        acceptedTerms: true,
        acceptedTermsAt: acceptedAt,
        conditionsHash,
        updatedAt: serverTimestamp(),
      });

      sessionStorage.removeItem(`pyr_pending_profile_${uid}`);
      await loadUserScopedCollections(uid, true, slot);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
    }
  };

  const refreshVerificationStatus = async (): Promise<boolean> => {
    const user = auth.currentUser;
    if (!user) return false;
    await reload(user);
    if (user.emailVerified) {
      const pendingRaw = sessionStorage.getItem(`pyr_pending_profile_${user.uid}`);
      if (pendingRaw) {
        const pending = JSON.parse(pendingRaw);
        await completeUserProfile(pending);
      } else {
        await loadUserScopedCollections(user.uid, true, activeSlot);
      }
      return true;
    }
    return false;
  };

  const resendVerificationEmail = async () => {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      await sendEmailVerification(auth.currentUser);
    }
  };

  const refreshUserData = useCallback(async () => {
    if (auth.currentUser) {
      await loadUserScopedCollections(
        auth.currentUser.uid,
        auth.currentUser.emailVerified,
        activeSlot
      );
    }
  }, [loadUserScopedCollections, activeSlot]);

  const deleteAccount = async () => {
    const user = auth.currentUser;
    if (!user) throw new Error('Utilisateur non connecté.');
    const uid = user.uid;

    try {
      for (const artist of myArtistPages) {
        const [worksSnap, postsSnap, storiesSnap, fansSnap] = await Promise.all([
          getDocs(query(collection(db, 'works'), where('artistId', '==', artist.id), limit(100))),
          getDocs(query(collection(db, 'artistPages', artist.id, 'posts'), limit(100))),
          getDocs(query(collection(db, 'artistPages', artist.id, 'stories'), limit(100))),
          getDocs(query(collection(db, 'artistPages', artist.id, 'fans'), limit(100))),
        ]);
        await Promise.all([
          ...worksSnap.docs.map((w) => deleteDoc(w.ref)),
          ...postsSnap.docs.map((p) => deleteDoc(p.ref)),
          ...storiesSnap.docs.map((s) => deleteDoc(s.ref)),
          ...fansSnap.docs.map((f) => deleteDoc(f.ref)),
        ]);
        await deleteDoc(doc(db, 'artistPages', artist.id, 'legal', 'contract')).catch(() => {});
        await deleteDoc(doc(db, 'artistPages', artist.id));
      }

      for (const org of myOrganizerPages) {
        const annSnap = await getDocs(
          query(collection(db, 'organizerPages', org.id, 'announcements'), limit(100))
        );
        await Promise.all(annSnap.docs.map((a) => deleteDoc(a.ref)));
        await deleteDoc(doc(db, 'organizerPages', org.id));
      }

      for (const item of galerieItems) {
        await purgeWorkOffline(uid, item.workId);
        await deleteDoc(doc(db, 'users', uid, 'library', item.id));
      }
      for (const f of follows) {
        await deleteDoc(doc(db, 'users', uid, 'follows', f.pageId));
      }
      for (const n of notifications) {
        await deleteDoc(doc(db, 'users', uid, 'notifications', n.id));
      }

      await deleteDoc(doc(db, 'users', uid, 'private', 'info')).catch(() => {});
      await deleteDoc(doc(db, 'users', uid));

      try {
        window.localStorage.removeItem('pyramide_device_page_lock_v1');
      } catch {
        // ignore storage errors
      }
      clearOfflineLibrarySnapshot();
      void clearOfflineUserSnapshots();
      setOfflineLibraryUid(null);

      await deleteUser(user);
    } catch (err) {
      if (err instanceof Error && err.message.includes('requires-recent-login')) {
        throw new Error(
          'Pour des raisons de sécurité, veuillez vous déconnecter puis vous reconnecter juste avant de supprimer définitivement votre compte.'
        );
      }
      handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
    }
  };

  const logout = async () => {
    await logoutSlot(activeSlot);
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        activeSlot,
        slotUsers,
        switchDeviceSlot,
        logoutSlot,
        firebaseUser,
        isSuperAdmin,
        needsProfileCompletion,
        userProfile,
        privateInfo,
        platformConfig,
        myArtistPages,
        myOrganizerPages,
        follows,
        notifications,
        galerieItems,
        mySuperfanBadges,
        activeSuperfanBadges,
        recordFanInteraction,
        recentAccounts,
        removeRecentAccount,
        cart,
        addToCart,
        removeFromCart,
        clearCart,
        signInWithGoogle,
        signInWithFacebook,
        signInWithApple,
        signInWithCredentials,
        registerUser,
        completeUserProfile,
        refreshVerificationStatus,
        resendVerificationEmail,
        refreshUserData,
        displayCurrency,
        isManualCurrency,
        setDisplayCurrency,
        resetZoneCurrency,
        offlineLibraryUid,
        deleteAccount,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
