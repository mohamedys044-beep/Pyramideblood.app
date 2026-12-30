import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Disc3,
  FileSignature,
  Globe,
  Home,
  Lock,
  Moon,
  ShieldCheck,
  Sun,
  User,
  UserPlus,
} from 'lucide-react';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { GlobalMediaProvider, useGlobalMedia } from './context/GlobalMediaContext';
import { AudioAdProvider } from './context/AudioAdContext';
import { db } from './lib/firebase';
import {
  SUPPORTED_DISPLAY_CURRENCIES,
  OPERATOR_LABELS,
  getCountryPaymentSubtitle,
  getPageDesignTheme,
  getPaymentOperatorsForCountry,
  type DisplayCurrencyCode,
} from './shared/pyramideLogic';
import { isSafeMediaOrWebUrl } from './lib/cyberShield';
import { extractWorkIdFromHash, isBoutiqueHash } from './shared/workShare';
import type { PageDesignThemeId } from './types/pyramide';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PageThemeAnimatedOverlay } from './components/PageThemeAnimatedOverlay';
import { PyramideLogo } from './components/PyramideLogo';
import { Currency3DCoin, GoogleOfficialLogo } from './components/Pyramide3DBadges';
import { PaymentOperatorBadge } from './components/PaymentOperatorBadge';
import { AuthModal } from './components/AuthModal';
import { AuthGateScreen } from './components/AuthGateScreen';
import { PublicShowcaseView } from './components/PublicShowcaseView';
import { PromoCampaignView, type PromoRouteId } from './components/PromoCampaignView';
import { StaffServicePortalView } from './components/StaffServicePortalView';
import { AccueilView } from './components/AccueilView';
import { DiscothequeView } from './components/DiscothequeView';
import { GaleriePyView } from './components/GaleriePyView';
import { PagesCreatorView } from './components/PagesCreatorView';
import { CompteParametresView } from './components/CompteParametresView';
import { AdminDashboardView } from './components/AdminDashboardView';
import {
  OfflineIndicator,
  PWAInstallButton,
  PWAMobileBanner,
} from './components/PWAInstallPrompt';
import { PersistentMiniPlayer } from './components/PersistentMiniPlayer';
import { OfflineGateCard } from './components/OfflineGateCard';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useOnlineStatus } from './hooks/useOnlineStatus';

type NavTab = 'accueil' | 'discotheque' | 'galerie' | 'pages' | 'compte' | 'admin';

const TAB_LABELS: Record<NavTab, string> = {
  accueil: 'Accueil',
  discotheque: 'Boutique',
  galerie: 'Galerie PY',
  pages: 'Pages',
  compte: 'Compte',
  admin: 'PY bLOOd',
};

const AUTHOR_THEME_CACHE_KEY = 'pyramide_author_theme_cache_v1';

interface AuthorThemePayload {
  ownerId: string;
  pageId: string;
  pageType: 'artist' | 'organizer';
  designThemeId: PageDesignThemeId;
  designThemeMode: 'day' | 'night';
  accentColor?: string;
  secondaryColor?: string;
}

const PyramideShell: React.FC = () => {
  const {
    authReady,
    firebaseUser,
    offlineLibraryUid,
    userProfile,
    isSuperAdmin,
    needsProfileCompletion,
    platformConfig,
    displayCurrency,
    setDisplayCurrency,
    myArtistPages,
    myOrganizerPages,
    refreshUserData,
  } = useAuth();
  const [liveThemePreview, setLiveThemePreview] = useState<{
    designThemeId: PageDesignThemeId | '';
    designThemeMode: 'day' | 'night';
    accentColor?: string;
    secondaryColor?: string;
  } | null>(null);
  const [cachedAuthorTheme, setCachedAuthorTheme] = useState<AuthorThemePayload | null>(() => {
    try {
      const raw = localStorage.getItem(AUTHOR_THEME_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as AuthorThemePayload;
      if (parsed && parsed.ownerId && parsed.designThemeId) {
        return {
          ...parsed,
          designThemeMode: parsed.designThemeMode === 'day' ? 'day' : 'night',
        };
      }
    } catch {
      // ignore storage errors
    }
    return null;
  });
  const { activeItem: globalActiveItem, playbackUrl: globalPlaybackUrl } = useGlobalMedia();
  const { isInstalled } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const [activeTab, setActiveTab] = useState<NavTab>(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return 'galerie';
    }
    try {
      const rawHash = window.location.hash;
      if (isBoutiqueHash(rawHash)) return 'discotheque';
      const hashTab = rawHash.replace('#', '') as NavTab;
      if (hashTab && TAB_LABELS[hashTab]) return hashTab;
      const saved = sessionStorage.getItem('pyramide_active_tab') as NavTab | null;
      if (saved && TAB_LABELS[saved]) return saved;
    } catch {
      // ignore storage errors
    }
    return 'accueil';
  });
  const [sharedWorkId, setSharedWorkId] = useState<string | null>(() => {
    try {
      return extractWorkIdFromHash(window.location.hash);
    } catch {
      return null;
    }
  });
  const hasMiniPlayer = Boolean(
    globalActiveItem &&
      globalPlaybackUrl &&
      (activeTab === 'discotheque' || (activeTab === 'galerie' && globalActiveItem.workType === 'clip'))
  );
  const activeTabRef = useRef<NavTab>(activeTab);
  const [tabHistory, setTabHistory] = useState<NavTab[]>([]);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [darkMode, setDarkMode] = useState(true);
  const [showAuthGate, setShowAuthGate] = useState(false);
  const [authGateMode, setAuthGateMode] = useState<'login' | 'register'>('login');
  const isPromoHash = (h: string): h is PromoRouteId =>
    h === 'pub-audio-2027' ||
    h === 'promo-lancement' ||
    h === 'affiche-1' ||
    h === 'affiche-2' ||
    h === 'pub-ouverture-1' ||
    h === 'pub-ouverture-2' ||
    h === 'pub-ouverture-3' ||
    h === 'pub-pass-1' ||
    h === 'pub-pass-2' ||
    h === 'pub-pass-3';

  const [promoRoute, setPromoRoute] = useState<PromoRouteId | null>(() => {
    try {
      const h = window.location.hash.replace('#', '');
      if (isPromoHash(h)) return h;
    } catch {
      // ignore
    }
    return null;
  });
  const [staffAgentId, setStaffAgentId] = useState<string | null>(() => {
    try {
      const h = window.location.hash.replace('#', '');
      if (h.startsWith('service-agent/') && h.slice('service-agent/'.length).trim()) {
        return decodeURIComponent(h.slice('service-agent/'.length).trim());
      }
    } catch {
      // ignore
    }
    return null;
  });

  useEffect(() => {
    activeTabRef.current = activeTab;
    try {
      sessionStorage.setItem('pyramide_active_tab', activeTab);
    } catch {
      // ignore storage errors
    }
  }, [activeTab]);

  const openAuthModal = useCallback((mode: 'login' | 'register' = 'login') => {
    setAuthInitialMode(mode);
    setAuthModalOpen(true);
  }, []);

  const navigateToTab = useCallback((nextTab: NavTab) => {
    const current = activeTabRef.current;
    if (nextTab === current) return;
    activeTabRef.current = nextTab;
    setTabHistory((prev) => [...prev.slice(-19), current]);
    setActiveTab(nextTab);
    try {
      window.history.pushState({ tab: nextTab }, '', `#${nextTab}`);
    } catch {
      // ignore sandbox history errors
    }
  }, []);

  const goBackTab = useCallback(() => {
    setTabHistory((prev) => {
      if (prev.length === 0) {
        activeTabRef.current = 'accueil';
        setActiveTab('accueil');
        return [];
      }
      const next = [...prev];
      const previousTab = next.pop() || 'accueil';
      activeTabRef.current = previousTab;
      setActiveTab(previousTab);
      try {
        window.history.replaceState({ tab: previousTab }, '', `#${previousTab}`);
      } catch {
        // ignore sandbox history errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    try {
      const initialHash = window.location.hash.replace('#', '');
      const isInitialPromo = isPromoHash(initialHash);
      const isInitialAgent = initialHash.startsWith('service-agent/');
      const isInitialDeepBoutique = Boolean(extractWorkIdFromHash(window.location.hash));
      if (!isInitialPromo && !isInitialAgent && !isInitialDeepBoutique) {
        window.history.replaceState({ tab: activeTabRef.current }, '', `#${activeTabRef.current}`);
      }
    } catch {
      // ignore sandbox history errors
    }
    const onPopState = (event: PopStateEvent) => {
      const currentHash = window.location.hash.replace('#', '');
      if (currentHash.startsWith('service-agent/') && currentHash.slice('service-agent/'.length).trim()) {
        setStaffAgentId(decodeURIComponent(currentHash.slice('service-agent/'.length).trim()));
        setPromoRoute(null);
        return;
      }
      setStaffAgentId(null);
      if (isPromoHash(currentHash)) {
        setPromoRoute(currentHash);
        return;
      }
      setPromoRoute(null);
      const deepWorkId = extractWorkIdFromHash(window.location.hash);
      if (isBoutiqueHash(window.location.hash)) {
        activeTabRef.current = 'discotheque';
        setActiveTab('discotheque');
        setSharedWorkId(deepWorkId);
        return;
      }
      setSharedWorkId(null);
      const stateTab = event.state?.tab as NavTab | undefined;
      const target: NavTab = stateTab && TAB_LABELS[stateTab] ? stateTab : 'accueil';
      activeTabRef.current = target;
      setActiveTab(target);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const h = window.location.hash.replace('#', '');
      if (h.startsWith('service-agent/') && h.slice('service-agent/'.length).trim()) {
        setStaffAgentId(decodeURIComponent(h.slice('service-agent/'.length).trim()));
        setPromoRoute(null);
        return;
      }
      setStaffAgentId(null);
      if (isPromoHash(h)) {
        setPromoRoute(h);
        return;
      }
      setPromoRoute(null);
      const deepWorkId = extractWorkIdFromHash(window.location.hash);
      if (isBoutiqueHash(window.location.hash)) {
        activeTabRef.current = 'discotheque';
        setActiveTab('discotheque');
        setSharedWorkId(deepWorkId);
      } else {
        setSharedWorkId(null);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    const onOpenPassPub = () => navigateToTab('compte');
    window.addEventListener('pyramide:open-pass-pub', onOpenPassPub);
    return () => window.removeEventListener('pyramide:open-pass-pub', onOpenPassPub);
  }, [navigateToTab]);

  // Réouverture / actualisation automatique uniquement après 30 minutes hors de l'application
  useEffect(() => {
    const THIRTY_MINUTES_MS = 30 * 60 * 1000;
    let hiddenAt: number | null = null;
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (document.visibilityState === 'visible' && hiddenAt !== null) {
        const awayMs = Date.now() - hiddenAt;
        hiddenAt = null;
        if (awayMs >= THIRTY_MINUTES_MS) {
          window.location.reload();
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  useEffect(() => {
    const onThemePreview = (evt: Event) => {
      const custom = evt as CustomEvent<{
        designThemeId: PageDesignThemeId | '';
        designThemeMode: 'day' | 'night';
        accentColor?: string;
        secondaryColor?: string;
      } | null>;
      setLiveThemePreview(custom.detail ?? null);
    };
    window.addEventListener('pyramide:author-theme-preview', onThemePreview);
    return () => window.removeEventListener('pyramide:author-theme-preview', onThemePreview);
  }, []);

  const currentUid = firebaseUser?.uid || offlineLibraryUid || null;
  const savedArtistThemePage = myArtistPages.find((p) => Boolean(getPageDesignTheme(p.designThemeId)));
  const savedOrgThemePage = myOrganizerPages.find((p) => Boolean(getPageDesignTheme(p.designThemeId)));

  const resolvedSavedAuthorTheme: AuthorThemePayload | null = (() => {
    if (savedArtistThemePage && savedArtistThemePage.designThemeId) {
      return {
        ownerId: savedArtistThemePage.ownerId,
        pageId: savedArtistThemePage.id,
        pageType: 'artist',
        designThemeId: savedArtistThemePage.designThemeId as PageDesignThemeId,
        designThemeMode: savedArtistThemePage.designThemeMode === 'day' ? 'day' : 'night',
        accentColor: savedArtistThemePage.accentColor,
        secondaryColor: savedArtistThemePage.secondaryColor,
      };
    }
    if (savedOrgThemePage && savedOrgThemePage.designThemeId) {
      return {
        ownerId: savedOrgThemePage.ownerId,
        pageId: savedOrgThemePage.id,
        pageType: 'organizer',
        designThemeId: savedOrgThemePage.designThemeId as PageDesignThemeId,
        designThemeMode: savedOrgThemePage.designThemeMode === 'day' ? 'day' : 'night',
        accentColor: savedOrgThemePage.accentColor,
        secondaryColor: savedOrgThemePage.secondaryColor,
      };
    }
    if (
      cachedAuthorTheme &&
      ((currentUid && cachedAuthorTheme.ownerId === currentUid) || (!isOnline && !firebaseUser))
    ) {
      return cachedAuthorTheme;
    }
    return null;
  })();

  useEffect(() => {
    try {
      if (savedArtistThemePage && savedArtistThemePage.designThemeId) {
        const next: AuthorThemePayload = {
          ownerId: savedArtistThemePage.ownerId,
          pageId: savedArtistThemePage.id,
          pageType: 'artist',
          designThemeId: savedArtistThemePage.designThemeId as PageDesignThemeId,
          designThemeMode: savedArtistThemePage.designThemeMode === 'day' ? 'day' : 'night',
          accentColor: savedArtistThemePage.accentColor,
          secondaryColor: savedArtistThemePage.secondaryColor,
        };
        localStorage.setItem(AUTHOR_THEME_CACHE_KEY, JSON.stringify(next));
        setCachedAuthorTheme(next);
      } else if (savedOrgThemePage && savedOrgThemePage.designThemeId) {
        const next: AuthorThemePayload = {
          ownerId: savedOrgThemePage.ownerId,
          pageId: savedOrgThemePage.id,
          pageType: 'organizer',
          designThemeId: savedOrgThemePage.designThemeId as PageDesignThemeId,
          designThemeMode: savedOrgThemePage.designThemeMode === 'day' ? 'day' : 'night',
          accentColor: savedOrgThemePage.accentColor,
          secondaryColor: savedOrgThemePage.secondaryColor,
        };
        localStorage.setItem(AUTHOR_THEME_CACHE_KEY, JSON.stringify(next));
        setCachedAuthorTheme(next);
      } else if (firebaseUser && myArtistPages.length + myOrganizerPages.length > 0 && isOnline) {
        localStorage.removeItem(AUTHOR_THEME_CACHE_KEY);
        setCachedAuthorTheme(null);
      } else if (!firebaseUser && isOnline && authReady) {
        localStorage.removeItem(AUTHOR_THEME_CACHE_KEY);
        setCachedAuthorTheme(null);
      }
    } catch {
      // ignore storage errors
    }
  }, [
    savedArtistThemePage,
    savedOrgThemePage,
    firebaseUser,
    myArtistPages.length,
    myOrganizerPages.length,
    isOnline,
    authReady,
  ]);

  const effectiveThemeId = liveThemePreview
    ? liveThemePreview.designThemeId
    : resolvedSavedAuthorTheme?.designThemeId || '';
  const activeAuthorTheme = getPageDesignTheme(effectiveThemeId);
  const activeAuthorThemeMode: 'day' | 'night' = liveThemePreview
    ? liveThemePreview.designThemeMode
    : resolvedSavedAuthorTheme?.designThemeMode === 'day'
      ? 'day'
      : 'night';
  const candidateAccent = liveThemePreview
    ? liveThemePreview.accentColor
    : resolvedSavedAuthorTheme?.accentColor;
  const candidateSecondary = liveThemePreview
    ? liveThemePreview.secondaryColor
    : resolvedSavedAuthorTheme?.secondaryColor;
  const activeAuthorAccent = activeAuthorTheme
    ? /^#[0-9A-Fa-f]{6}$/.test(candidateAccent || '')
      ? (candidateAccent as string)
      : activeAuthorTheme.accentColor
    : undefined;
  const activeAuthorSecondary = activeAuthorTheme
    ? /^#[0-9A-Fa-f]{6}$/.test(candidateSecondary || '')
      ? (candidateSecondary as string)
      : activeAuthorTheme.secondaryColor
    : undefined;

  useEffect(() => {
    if (activeAuthorTheme) {
      setDarkMode(activeAuthorThemeMode === 'night');
    }
  }, [activeAuthorTheme, activeAuthorThemeMode]);

  const handleToggleDayNight = useCallback(async () => {
    if (activeAuthorTheme && resolvedSavedAuthorTheme) {
      const nextMode: 'day' | 'night' = activeAuthorThemeMode === 'day' ? 'night' : 'day';
      setDarkMode(nextMode === 'night');
      const updatedCache: AuthorThemePayload = {
        ...resolvedSavedAuthorTheme,
        designThemeMode: nextMode,
      };
      setCachedAuthorTheme(updatedCache);
      try {
        localStorage.setItem(AUTHOR_THEME_CACHE_KEY, JSON.stringify(updatedCache));
      } catch {
        // ignore storage errors
      }
      if (firebaseUser && isOnline) {
        const colName =
          resolvedSavedAuthorTheme.pageType === 'artist' ? 'artistPages' : 'organizerPages';
        try {
          await updateDoc(doc(db, colName, resolvedSavedAuthorTheme.pageId), {
            designThemeMode: nextMode,
            updatedAt: serverTimestamp(),
          });
          await refreshUserData();
        } catch {
          // keep local visual switch responsive even if Firestore rejects briefly
        }
      }
      return;
    }
    setDarkMode((d) => !d);
  }, [activeAuthorTheme, activeAuthorThemeMode, resolvedSavedAuthorTheme, firebaseUser, isOnline, refreshUserData]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  useEffect(() => {
    const root = document.documentElement;
    const primary = /^#[0-9A-Fa-f]{6}$/.test(platformConfig.primaryColor || '')
      ? platformConfig.primaryColor
      : '#FF6600';
    const secondary = /^#[0-9A-Fa-f]{6}$/.test(platformConfig.secondaryColor || '')
      ? platformConfig.secondaryColor
      : '#A67B5B';

    if (activeAuthorTheme && activeAuthorAccent && activeAuthorSecondary) {
      root.setAttribute('data-page-theme-mode', activeAuthorThemeMode);
      root.style.setProperty('--page-theme-accent', activeAuthorAccent);
      root.style.setProperty('--page-theme-secondary', activeAuthorSecondary);
      root.style.setProperty('--pyramide-orange', activeAuthorAccent);
      root.style.setProperty('--pyramide-orange-bright', activeAuthorAccent);
      root.style.setProperty(
        '--pyramide-orange-hover',
        `color-mix(in srgb, ${activeAuthorAccent} 84%, #000000)`
      );
      root.style.setProperty('--pyramide-brown', activeAuthorSecondary);
      root.style.setProperty('--pyramide-sand', activeAuthorSecondary);
    } else {
      root.removeAttribute('data-page-theme-mode');
      root.style.removeProperty('--page-theme-accent');
      root.style.removeProperty('--page-theme-secondary');
      if (darkMode) {
        root.style.setProperty('--pyramide-orange', '#4ADE80');
        root.style.setProperty('--pyramide-orange-bright', '#4ADE80');
        root.style.setProperty('--pyramide-orange-hover', '#16A34A');
      } else {
        root.style.setProperty('--pyramide-orange', primary);
        root.style.setProperty('--pyramide-orange-bright', primary);
        root.style.setProperty('--pyramide-orange-hover', primary);
      }
      root.style.setProperty('--pyramide-brown', secondary);
      root.style.setProperty('--pyramide-sand', secondary);
    }

    if (
      !activeAuthorTheme &&
      platformConfig.backgroundColor &&
      /^#[0-9A-Fa-f]{6}$/.test(platformConfig.backgroundColor)
    ) {
      root.style.setProperty('--pyramide-custom-bg', platformConfig.backgroundColor);
    } else {
      root.style.removeProperty('--pyramide-custom-bg');
    }

    if (
      !activeAuthorTheme &&
      platformConfig.surfaceColor &&
      /^#[0-9A-Fa-f]{6}$/.test(platformConfig.surfaceColor)
    ) {
      root.style.setProperty('--pyramide-custom-surface', platformConfig.surfaceColor);
    } else {
      root.style.removeProperty('--pyramide-custom-surface');
    }

    const appTitle = (platformConfig.appName || 'Pyramide').trim();
    const appSlogan = (platformConfig.slogan || 'Soutenons aux max nos artistes.').trim();
    document.title = `${appTitle} — ${appSlogan}`;
  }, [
    platformConfig,
    darkMode,
    activeAuthorTheme,
    activeAuthorThemeMode,
    activeAuthorAccent,
    activeAuthorSecondary,
  ]);

  useEffect(() => {
    if (platformConfig.antiPiracyStrictMode === false) return;
    const handleKeyGuard = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (isEditable) return;
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 's' || e.key.toLowerCase() === 'u')) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', handleKeyGuard);
    return () => window.removeEventListener('keydown', handleKeyGuard);
  }, [platformConfig.antiPiracyStrictMode]);

  useEffect(() => {
    if (needsProfileCompletion) {
      setAuthModalOpen(true);
    }
  }, [needsProfileCompletion]);

  const navItems: { id: NavTab; label: string }[] = [
    { id: 'accueil', label: 'Accueil' },
    { id: 'discotheque', label: 'Boutique' },
    { id: 'galerie', label: 'Galerie PY' },
    { id: 'pages', label: 'Pages' },
    { id: 'compte', label: 'Compte' },
  ];

  if (isSuperAdmin) {
    navItems.push({ id: 'admin', label: 'PY bLOOd' });
  }

  const backDestinationTab: NavTab =
    activeTab === 'discotheque'
      ? 'accueil'
      : activeTab === 'galerie'
        ? 'discotheque'
        : activeTab === 'pages'
          ? 'galerie'
          : tabHistory.length > 0
            ? tabHistory[tabHistory.length - 1]
            : 'accueil';

  const previousLabel = TAB_LABELS[backDestinationTab];

  const hasCustomBg = Boolean(
    platformConfig.backgroundColor && /^#[0-9A-Fa-f]{6}$/.test(platformConfig.backgroundColor)
  );
  const hasCustomSurface = Boolean(
    platformConfig.surfaceColor && /^#[0-9A-Fa-f]{6}$/.test(platformConfig.surfaceColor)
  );
  const safeThemeAnimationUrl =
    platformConfig.themeAnimationUrl &&
    platformConfig.themeAnimationUrl.trim() &&
    isSafeMediaOrWebUrl(platformConfig.themeAnimationUrl.trim())
      ? platformConfig.themeAnimationUrl.trim()
      : '';

  const requiresVerification =
    platformConfig.preLaunchMode === false && Boolean(firebaseUser && !firebaseUser.emailVerified);

  // Dedicated shareable promo routes (#promo-lancement, #affiche-1, #affiche-2)
  if (promoRoute) {
    return (
      <PromoCampaignView
        route={promoRoute}
        onNavigateRoute={(next) => {
          setPromoRoute(next);
          try {
            window.history.pushState({ promo: next }, '', `#${next}`);
          } catch {
            // ignore
          }
        }}
        onBackHome={() => {
          setPromoRoute(null);
          try {
            window.history.pushState({ tab: 'accueil' }, '', '#accueil');
          } catch {
            // ignore
          }
        }}
      />
    );
  }

  if (staffAgentId) {
    return (
      <StaffServicePortalView
        agentId={staffAgentId}
        onBackHome={() => {
          setStaffAgentId(null);
          try {
            window.history.pushState({ tab: 'accueil' }, '', '#accueil');
          } catch {
            // ignore
          }
        }}
      />
    );
  }

  // Splash screen matching index.html pre-React splash so there is zero flash or jump.
  if (!authReady) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-between bg-[#4E3728] text-[#FBF4EC] px-6 pt-8 pb-[max(28px,env(safe-area-inset-bottom))] text-center">
        <div aria-hidden="true" className="h-6" />
        <div className="flex flex-col items-center gap-5">
          <PyramideLogo
            size={88}
            logoUrl={platformConfig.logoUrl}
            primaryColor={platformConfig.primaryColor}
            secondaryColor={platformConfig.secondaryColor}
            appName={platformConfig.appName || 'Pyramide'}
          />
          <div
            aria-label="Chargement"
            className="w-[26px] h-[26px] rounded-full border-2 border-emerald-400/30 border-t-emerald-400 animate-spin"
          />
        </div>
        <div className="flex flex-col items-center gap-1.5">
          <p className="font-display text-sm font-bold tracking-wide text-[#E6C29F]">
            Streaming Plate-forme monétisé, FAMYS Label 2027
          </p>
          <p className="font-display text-[13px] font-extrabold tracking-wider text-emerald-400">
            Pyramide blood
          </p>
        </div>
      </div>
    );
  }

  const canUseOfflineShell = !isOnline;

  // If the app is already installed on the device, skip the pre-download promo page completely.
  // When offline, allow entering the app shell directly so Galerie PY stays usable without connection.
  if (!firebaseUser && !canUseOfflineShell) {
    if (isInstalled || showAuthGate) {
      return (
        <AuthGateScreen
          initialMode={authGateMode}
          onBack={isInstalled ? undefined : () => setShowAuthGate(false)}
        />
      );
    }
    return (
      <PublicShowcaseView
        onOpenAuth={(mode, targetTab) => {
          if (targetTab && TAB_LABELS[targetTab]) {
            activeTabRef.current = targetTab;
            setActiveTab(targetTab);
          }
          setAuthGateMode(mode);
          setShowAuthGate(true);
        }}
      />
    );
  }

  // Authenticated accounts needing verification or profile completion stay on the auth screen when online.
  if (isOnline && firebaseUser && (needsProfileCompletion || requiresVerification)) {
    return <AuthGateScreen initialMode="login" />;
  }

  return (
    <div
      data-pyramide-theme={activeAuthorTheme ? undefined : platformConfig.themeStyle || 'cyber_pro'}
      data-custom-bg={!activeAuthorTheme && hasCustomBg ? 'true' : undefined}
      data-custom-surface={!activeAuthorTheme && hasCustomSurface ? 'true' : undefined}
      className="relative min-h-screen w-full overflow-x-hidden flex flex-col bg-stone-50 dark:bg-stone-950 text-stone-900 dark:text-stone-100 pb-20 md:pb-0 transition-colors duration-300"
    >
      {/* Arrière-plan du thème de page choisi (visible uniquement par l'auteur sur Accueil, Boutique, Galerie PY, Pages et Compte) */}
      {activeAuthorTheme && activeAuthorAccent && activeAuthorSecondary ? (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
          <img
            src={activeAuthorTheme.coverImageUrl}
            alt=""
            className={`w-full h-full object-cover transition-all duration-500 ${
              activeAuthorThemeMode === 'day'
                ? 'brightness-110 saturate-125 opacity-60'
                : 'brightness-75 saturate-125 opacity-80'
            }`}
          />
          <div
            className="absolute inset-0 backdrop-blur-md transition-all duration-500"
            style={{
              background:
                activeAuthorThemeMode === 'day'
                  ? `linear-gradient(155deg, color-mix(in srgb, ${activeAuthorAccent} 20%, rgba(255,252,248,0.72)) 0%, color-mix(in srgb, ${activeAuthorSecondary} 18%, rgba(255,250,244,0.68)) 52%, color-mix(in srgb, ${activeAuthorAccent} 16%, rgba(255,252,248,0.76)) 100%)`
                  : `linear-gradient(155deg, color-mix(in srgb, ${activeAuthorAccent} 26%, rgba(16,12,10,0.78)) 0%, color-mix(in srgb, ${activeAuthorSecondary} 24%, rgba(14,11,16,0.74)) 52%, color-mix(in srgb, ${activeAuthorAccent} 22%, rgba(12,10,10,0.84)) 100%)`,
            }}
          />
          <PageThemeAnimatedOverlay theme={activeAuthorTheme} />
        </div>
      ) : safeThemeAnimationUrl ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-20 dark:opacity-25"
        >
          {platformConfig.themeAnimationType === 'video' ? (
            <video
              src={safeThemeAnimationUrl}
              autoPlay
              loop
              muted
              playsInline
              className="w-full h-full object-cover"
            />
          ) : (
            <img
              src={safeThemeAnimationUrl}
              alt=""
              className="w-full h-full object-cover"
            />
          )}
        </div>
      ) : (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden pyr-global-aura"
          style={{
            background: `radial-gradient(circle at 20% 18%, color-mix(in srgb, var(--pyramide-orange, #FF6600) 10%, transparent), transparent 45%), radial-gradient(circle at 80% 82%, color-mix(in srgb, var(--pyramide-brown, #A67B5B) 10%, transparent), transparent 45%)`,
          }}
        />
      )}

      {/* Three-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 w-full overflow-hidden border-b border-stone-200 dark:border-stone-800 bg-white/90 dark:bg-stone-950/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-2.5 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4 min-w-0">
          {/* Zone 1: Single-line Brand Title with 3D Rotating Logo */}
          <button
            type="button"
            onClick={() => navigateToTab('accueil')}
            className="flex items-center gap-2 sm:gap-2.5 whitespace-nowrap shrink-0 min-w-0 text-left"
          >
            <PyramideLogo
              size={34}
              logoUrl={platformConfig.logoUrl}
              primaryColor={platformConfig.primaryColor}
              secondaryColor={platformConfig.secondaryColor}
              appName={platformConfig.appName}
            />
            <span className="font-display text-base sm:text-xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100 truncate max-w-[135px] sm:max-w-none">
              {platformConfig.appName || 'Pyramide'} 💿📀
            </span>
          </button>

          {/* Zone 2: Concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-3 lg:gap-6 min-w-0">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToTab(item.id)}
                className={`inline-flex items-center gap-1.5 text-xs lg:text-sm font-medium whitespace-nowrap shrink-0 pb-0.5 transition-colors ${
                  activeTab === item.id
                    ? 'text-[#FF6600] border-b-2 border-[#FF6600]'
                    : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
                }`}
              >
                <span>{item.label}</span>
                {!isOnline && item.id === 'galerie' && (
                  <span className="w-2 h-2 rounded-full bg-emerald-500" title="Disponible hors-ligne" />
                )}
              </button>
            ))}
          </nav>

          {/* Zone 3: 3D Currency Coin + PWA + 3D Day/Night + Account */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div
              title="Devises Afrique de l’Ouest : XOF (FCFA), GHS, NGN, GNF"
              className="min-h-[40px] flex items-center gap-1.5 px-2 rounded-xl border border-stone-200 dark:border-stone-800 text-stone-700 dark:text-stone-200 bg-white dark:bg-stone-900 shadow-sm"
            >
              <Currency3DCoin code={displayCurrency} size={20} />
              <select
                aria-label="Choisir la devise de votre zone"
                value={displayCurrency}
                onChange={(e) => setDisplayCurrency(e.target.value as DisplayCurrencyCode, true)}
                className="bg-transparent text-xs font-bold focus:outline-none cursor-pointer"
              >
                {SUPPORTED_DISPLAY_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code} className="bg-white dark:bg-stone-900">
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>
            </div>

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={handleToggleDayNight}
              aria-label="Basculer le mode Jour / Nuit"
              title={activeAuthorTheme ? (activeAuthorThemeMode === 'day' ? 'Passer en Mode Nuit' : 'Passer en Mode Jour') : (darkMode ? 'Passer en mode jour' : 'Passer en mode nuit')}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-stone-700 dark:text-amber-300 hover:bg-stone-100 dark:hover:bg-stone-800 transition-colors"
            >
              {(activeAuthorTheme ? activeAuthorThemeMode === 'night' : darkMode) ? (
                <Moon className="w-4 h-4" />
              ) : (
                <Sun className="w-4 h-4 text-amber-500" />
              )}
            </button>

            {userProfile && (firebaseUser || !isOnline) ? (
              <>
                <button
                  type="button"
                  onClick={() => openAuthModal('login')}
                  className="inline-flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 text-[11px] sm:text-xs font-semibold text-stone-700 dark:text-stone-200 hover:border-[#FF6600] hover:text-[#FF6600] whitespace-nowrap shrink-0 transition-colors"
                >
                  {userProfile.photoUrl ? (
                    <img
                      src={userProfile.photoUrl}
                      alt={userProfile.firstName || 'Profil'}
                      referrerPolicy="no-referrer"
                      className="w-6 h-6 rounded-full object-cover shrink-0 border border-emerald-400/50"
                    />
                  ) : (
                    <User className="w-3.5 h-3.5 text-[#FF6600]" />
                  )}
                  <span className="hidden sm:inline">Compte (1/1)</span>
                  <span className="sm:hidden">1/1</span>
                </button>
                {!isSuperAdmin && (
                  <button
                    type="button"
                    onClick={() => navigateToTab('compte')}
                    className="hidden xl:inline-flex px-3 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] whitespace-nowrap shrink-0 transition-colors"
                  >
                    {userProfile.firstName}
                  </button>
                )}
              </>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal('login')}
                className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-4 py-2 rounded-xl bg-[#FF6600] text-white text-[11px] sm:text-xs font-semibold hover:bg-[#e55c00] whitespace-nowrap shrink-0 transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Google · Gmail · iCloud</span>
                <span className="sm:hidden">Connexion</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main
        className={`relative z-10 flex-1 max-w-7xl w-full min-w-0 mx-auto px-3 sm:px-6 pt-5 sm:py-8 space-y-8 ${
          hasMiniPlayer ? 'pb-44 md:pb-28' : 'pb-24 md:pb-8'
        }`}
      >
        {activeTab !== 'accueil' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() =>
                activeTab === 'discotheque' || activeTab === 'galerie' || activeTab === 'pages'
                  ? navigateToTab(backDestinationTab)
                  : goBackTab()
              }
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:border-[#FF6600] hover:text-[#FF6600] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Retour {previousLabel}</span>
            </button>

            {platformConfig.preLaunchMode !== false && (
              <span className="text-xs font-medium text-[#FF6600]">
                Mode Test Pré-lancement actif · Toutes les validations sont ouvertes
              </span>
            )}
          </div>
        )}

        {/* Download Banner on Accueil with static official Google logo + short link pyramidebloodstream */}
        {activeTab === 'accueil' && (
          <div className="rounded-xl border border-emerald-600/30 bg-emerald-50 dark:bg-[#3F2C20] px-4 py-2.5 flex flex-wrap items-center justify-center gap-2 text-center text-xs sm:text-sm font-bold text-emerald-900 dark:text-[#E6C29F]">
            <span>Téléchargez gratuitement sur Google</span>
            <GoogleOfficialLogo size={18} />
            <a
              href="https://pyramideblood.com/"
              className="font-mono font-extrabold underline decoration-emerald-500/70 underline-offset-2 text-emerald-800 dark:text-emerald-300"
            >
              pyramidebloodstream
            </a>
            <span className="text-[11px] font-mono opacity-80">(pyramideblood.com)</span>
          </div>
        )}

        {/* Compact Brand Hero on Accueil (ONLY logo with rotating inner 3D pyramid + fireworks) */}
        {activeTab === 'accueil' && (
          <section className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-center gap-5 min-w-0">
              <PyramideLogo
                size={76}
                className="shrink-0"
                logoUrl={platformConfig.logoUrl}
                primaryColor={platformConfig.primaryColor}
                secondaryColor={platformConfig.secondaryColor}
                appName={platformConfig.appName}
                animate3D
                showFireworks
              />
              <div className="space-y-1.5 min-w-0">
                <h1 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight text-stone-900 dark:text-stone-100">
                  PYRAMIDE bLOOd 💿📀
                </h1>
                <p className="text-sm sm:text-base font-medium text-[#A67B5B] dark:text-[#E6C29F]">
                  {platformConfig.slogan || 'Soutenons aux max nos artistes.'}
                </p>
                <p className="text-xs text-stone-600 dark:text-stone-300 font-medium">
                  {getCountryPaymentSubtitle(userProfile?.country)}
                </p>
                <div className="flex items-center gap-1.5 pt-1 flex-nowrap overflow-x-auto pb-1 max-w-full">
                  {getPaymentOperatorsForCountry(userProfile?.country).map((op) => (
                    <span
                      key={op}
                      title={OPERATOR_LABELS[op]}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800/80 pr-2 py-0.5 pl-0.5 text-[10px] font-semibold text-stone-700 dark:text-stone-200"
                    >
                      <PaymentOperatorBadge operator={op} size="sm" />
                      <span className="whitespace-nowrap">
                        {op === 'bank_card' ? 'Visa / MC' : op === 'orange_money' ? 'OM' : OPERATOR_LABELS[op]}
                      </span>
                    </span>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 pt-0.5 text-[10px] font-bold text-stone-500 dark:text-stone-400 flex-nowrap overflow-x-auto">
                  {SUPPORTED_DISPLAY_CURRENCIES.map((c) => (
                    <span
                      key={c.code}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-stone-200 dark:border-stone-700 px-1.5 py-0.5"
                    >
                      <Currency3DCoin code={c.code} size={14} />
                      <span>{c.code}</span>
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => navigateToTab('discotheque')}
                className="px-4 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] whitespace-nowrap"
              >
                Ouvrir la Boutique
              </button>
              <button
                type="button"
                onClick={() => navigateToTab('pages')}
                className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-stone-800 whitespace-nowrap"
              >
                Espace Créateur
              </button>
              <button
                type="button"
                onClick={() => openAuthModal('register')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold hover:border-[#FF6600] hover:text-[#FF6600] whitespace-nowrap"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#FF6600]" />
                <span>Inscription / Connexion</span>
              </button>
            </div>
          </section>
        )}

        {activeTab === 'accueil' && (
          <AccueilView
            onOpenAuth={() => openAuthModal('login')}
            onNavigateTab={navigateToTab}
          />
        )}
        {activeTab === 'discotheque' &&
          (isOnline ? (
            <DiscothequeView
              onOpenAuth={() => openAuthModal('login')}
              onNavigateGalerie={() => navigateToTab('galerie')}
              highlightedWorkId={sharedWorkId}
              onClearHighlightedWork={() => setSharedWorkId(null)}
            />
          ) : (
            <OfflineGateCard
              showLogo
              appName={platformConfig.appName}
              sectionLabel="Boutique indisponible hors-ligne"
              description="La consultation du catalogue de la Boutique, les extraits gratuits et les achats Mobile Money nécessitent une connexion Internet. Vos œuvres déjà achetées et téléchargées restent disponibles dans Galerie PY."
              onOpenGalerie={() => navigateToTab('galerie')}
            />
          ))}
        {activeTab === 'galerie' && (
          <GaleriePyView
            onOpenAuth={() => openAuthModal('login')}
            onNavigateBoutique={() => navigateToTab('discotheque')}
          />
        )}
        {activeTab === 'pages' &&
          (isOnline ? (
            <PagesCreatorView onOpenAuth={() => openAuthModal('login')} />
          ) : (
            <OfflineGateCard
              showLogo
              appName={platformConfig.appName}
              sectionLabel="Pages indisponibles hors-ligne"
              description="La consultation et la gestion des pages artistes et organisateurs nécessitent une connexion Internet. Ouvrez votre Galerie PY pour écouter vos titres sans connexion."
              onOpenGalerie={() => navigateToTab('galerie')}
            />
          ))}
        {activeTab === 'compte' &&
          (isOnline ? (
            <CompteParametresView
              onOpenAuth={() => openAuthModal('login')}
              onNavigateBoutique={() => navigateToTab('discotheque')}
              onNavigateGalerie={() => navigateToTab('galerie')}
            />
          ) : (
            <OfflineGateCard
              showLogo
              appName={platformConfig.appName}
              sectionLabel="Compte indisponible hors-ligne"
              description="L’accès à votre compte, vos paramètres et l’extension de stockage nécessite une connexion Internet. Vos œuvres téléchargées restent lisibles dans Galerie PY."
              onOpenGalerie={() => navigateToTab('galerie')}
            />
          ))}
        {activeTab === 'admin' &&
          (isOnline ? (
            <AdminDashboardView />
          ) : (
            <OfflineGateCard
              showLogo
              appName={platformConfig.appName}
              sectionLabel="Administration indisponible hors-ligne"
              description="Le tableau de bord PY bLOOd nécessite une connexion Internet active."
              onOpenGalerie={() => navigateToTab('galerie')}
            />
          ))}
      </main>

      {/* Clean Editorial Footer */}
      <footer className="hidden md:block border-t border-stone-200 dark:border-stone-800 py-6 text-xs text-stone-500 dark:text-stone-400">
        <div className="max-w-7xl mx-auto px-6 flex flex-wrap items-center justify-between gap-4">
          <span>
            {platformConfig.footerText?.trim()
              ? platformConfig.footerText
              : `${platformConfig.appName} · ${platformConfig.legalStatus} · ${platformConfig.slogan}`}
          </span>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => navigateToTab('compte')} className="hover:text-[#FF6600]">
              Informations légales & Retours
            </button>
            {platformConfig.rccm && <span className="font-mono">RCCM: {platformConfig.rccm}</span>}
          </div>
        </div>
      </footer>

      {/* Mobile Bottom Thumb-Zone Navigation (< 15% mobile height) */}
      <nav
        aria-label="Navigation principale mobile"
        className={`md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 w-full max-w-full overflow-hidden border-t border-stone-200 dark:border-stone-800 bg-white/95 dark:bg-stone-950/95 backdrop-blur-md grid items-center px-0.5 ${
          isSuperAdmin ? 'grid-cols-6' : 'grid-cols-5'
        }`}
      >
        {[
          { id: 'accueil', label: 'Accueil', icon: Home },
          { id: 'discotheque', label: 'Boutique', icon: Disc3 },
          { id: 'galerie', label: 'Galerie', icon: Lock },
          { id: 'pages', label: 'Pages', icon: FileSignature },
          { id: 'compte', label: 'Compte', icon: User },
          ...(isSuperAdmin ? [{ id: 'admin', label: 'PY bLOOd', icon: ShieldCheck }] : []),
        ].map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateToTab(item.id as NavTab)}
              className={`relative min-w-0 w-full min-h-[44px] px-0.5 flex flex-col items-center justify-center gap-0.5 ${
                active ? 'text-[#FF6600]' : 'text-stone-500 dark:text-stone-400'
              }`}
            >
              <Icon className="w-[18px] h-[18px] sm:w-5 sm:h-5 shrink-0" />
              {!isOnline && item.id === 'galerie' && (
                <span className="absolute top-1.5 right-3 w-2 h-2 rounded-full bg-emerald-500" />
              )}
              <span className="text-[9.5px] sm:text-[10px] font-medium leading-tight tracking-tight truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </nav>

      <PersistentMiniPlayer
        activeTab={activeTab}
        onOpenGalerie={() => navigateToTab('galerie')}
      />
      {activeTab !== 'galerie' && (
        <OfflineIndicator onOpenGalerie={() => navigateToTab('galerie')} />
      )}
      <PWAMobileBanner />

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        initialMode={authInitialMode}
      />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <GlobalMediaProvider>
            <AudioAdProvider
              onOpenPassPub={() => window.dispatchEvent(new CustomEvent('pyramide:open-pass-pub'))}
            >
              <PyramideShell />
            </AudioAdProvider>
          </GlobalMediaProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
