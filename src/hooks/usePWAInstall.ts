import { useCallback, useEffect, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __pyramideDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

export function detectInAppBrowser(ua: string): { isInApp: boolean; name: string | null } {
  const lower = ua.toLowerCase();
  if (lower.includes('whatsapp')) return { isInApp: true, name: 'WhatsApp' };
  if (lower.includes('fban') || lower.includes('fbav') || lower.includes('fb_iab')) {
    return { isInApp: true, name: 'Facebook / Messenger' };
  }
  if (lower.includes('instagram')) return { isInApp: true, name: 'Instagram' };
  if (lower.includes('tiktok') || lower.includes('bytedance')) {
    return { isInApp: true, name: 'TikTok' };
  }
  if (lower.includes('snapchat')) return { isInApp: true, name: 'Snapchat' };
  if (lower.includes('telegram')) return { isInApp: true, name: 'Telegram' };
  if (lower.includes('twitter') || lower.includes('x-twitter')) {
    return { isInApp: true, name: 'X / Twitter' };
  }
  if (lower.includes('linkedin')) return { isInApp: true, name: 'LinkedIn' };
  if (lower.includes('; wv)') || /\bwv\b/.test(lower)) {
    return { isInApp: true, name: 'navigateur intégré' };
  }
  return { isInApp: false, name: null };
}

export function getAndroidChromeIntentUrl(targetUrl?: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const u = new URL(targetUrl || window.location.href);
    const scheme = u.protocol.replace(':', '') || 'https';
    return `intent://${u.host}${u.pathname}${u.search}${u.hash}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.href)};end`;
  } catch {
    return null;
  }
}

export function isPWAAlreadyInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  if (standalone) {
    return true;
  }
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('source') === 'pwa') {
      return true;
    }
    window.localStorage.removeItem('pyramide_pwa_installed');
  } catch {
    // ignore URL/storage errors
  }
  return false;
}

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? window.__pyramideDeferredPrompt ?? null : null
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => isPWAAlreadyInstalled());
  const [isIOS, setIsIOS] = useState(false);
  const [isAndroid, setIsAndroid] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [inAppBrowserName, setInAppBrowserName] = useState<string | null>(null);
  const [isDevPreviewHost, setIsDevPreviewHost] = useState(false);
  const [isSecure, setIsSecure] = useState(true);
  const [swActive, setSwActive] = useState(false);
  const [manifestOk, setManifestOk] = useState<boolean | null>(null);

  useEffect(() => {
    setIsInstalled(isPWAAlreadyInstalled());
    setIsSecure(window.isSecureContext);
    setIsDevPreviewHost(window.location.hostname.startsWith('ais-dev-'));

    const ua = window.navigator.userAgent;
    const lower = ua.toLowerCase();
    const ios =
      /iphone|ipad|ipod/.test(lower) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    setIsIOS(ios);
    setIsAndroid(/android/.test(lower));

    const inApp = detectInAppBrowser(ua);
    setIsInAppBrowser(inApp.isInApp);
    setInAppBrowserName(inApp.name);

    // Sync any prompt captured early in index.html before React mounted
    if (window.__pyramideDeferredPrompt) {
      setDeferredPrompt(window.__pyramideDeferredPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      window.__pyramideDeferredPrompt = e as BeforeInstallPromptEvent;
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleGlobalReady = () => {
      if (window.__pyramideDeferredPrompt) {
        setDeferredPrompt(window.__pyramideDeferredPrompt);
      }
    };

    const handleAppInstalled = () => {
      window.__pyramideDeferredPrompt = null;
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayModeChange = () => setIsInstalled(isPWAAlreadyInstalled());

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('pyramide-pwa-ready', handleGlobalReady);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('pyramide-pwa-installed', handleAppInstalled);
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleDisplayModeChange);
    }

    // Check live SW & manifest status for diagnostics
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => setSwActive(Boolean(reg && (reg.active || reg.installing || reg.waiting))))
        .catch(() => setSwActive(false));
    }
    fetch('/manifest.webmanifest', { credentials: 'include' })
      .then((res) => setManifestOk(res.ok))
      .catch(() => setManifestOk(false));

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('pyramide-pwa-ready', handleGlobalReady);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('pyramide-pwa-installed', handleAppInstalled);
      if (typeof mediaQuery.removeEventListener === 'function') {
        mediaQuery.removeEventListener('change', handleDisplayModeChange);
      }
    };
  }, []);

  const install = useCallback(async () => {
    const promptEvent = deferredPrompt || window.__pyramideDeferredPrompt;
    if (!promptEvent) return false;
    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      if (outcome === 'accepted') {
        window.__pyramideDeferredPrompt = null;
        setIsInstalled(true);
        setDeferredPrompt(null);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }, [deferredPrompt]);

  const isPC = !isIOS && !isAndroid;

  return {
    isInstallable: !!(deferredPrompt || (typeof window !== 'undefined' && window.__pyramideDeferredPrompt)),
    isInstalled,
    isIOS,
    isAndroid,
    isPC,
    isInAppBrowser,
    inAppBrowserName,
    isDevPreviewHost,
    isSecure,
    swActive,
    manifestOk,
    install,
  };
}
