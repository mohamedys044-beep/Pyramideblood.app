import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  Globe,
  Monitor,
  RefreshCw,
  Share,
  ShieldCheck,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { getAndroidChromeIntentUrl, usePWAInstall } from '../hooks/usePWAInstall';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { APP_BUILD_VERSION, forceAppUpdate } from '../lib/pwaUpdate';
import firebaseConfig from '../../firebase-applet-config.json';

export const CUSTOM_DOMAIN_URL = 'https://pyramideblood.com';
export const SPARK_HOSTING_URL = `https://${firebaseConfig.projectId}.web.app`;
export const SPARK_ALT_URL = `https://${firebaseConfig.projectId}.firebaseapp.com`;

export const InstallGuideModal: React.FC<{
  open: boolean;
  isIOS: boolean;
  onClose: () => void;
  onContinueInBrowser?: () => void;
  continueLabel?: string;
}> = ({ open, isIOS: iosProp, onClose, onContinueInBrowser, continueLabel }) => {
  const {
    isInstallable,
    isIOS: iosHook,
    isAndroid,
    isPC,
    isInAppBrowser,
    inAppBrowserName,
    isDevPreviewHost,
    install,
  } = usePWAInstall();
  const [copied, setCopied] = useState(false);

  if (!open) return null;

  const isIOS = iosProp || iosHook;
  const activeTab: 'ios' | 'android' | 'pc' = isIOS ? 'ios' : isAndroid ? 'android' : 'pc';
  const currentUrl = typeof window !== 'undefined' ? window.location.href : SPARK_HOSTING_URL;
  const chromeIntentUrl = isAndroid ? getAndroidChromeIntentUrl(currentUrl) : null;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore clipboard errors in restricted browsers
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 shadow-2xl space-y-4 my-auto">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="Icône Pyramide"
              className="w-12 h-12 rounded-[14px] shadow-md border border-[#D9B89A]/60 shrink-0 object-cover"
            />
            <div>
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100 leading-tight">
                Installer Pyramide sur l’écran
              </h3>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                {activeTab === 'ios'
                  ? 'Icône iPhone / iPad (Safari)'
                  : activeTab === 'android'
                  ? 'Icône Android / Tablette (Chrome / Edge)'
                  : 'Application PC / Mac / Tablette (Chrome / Edge)'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isInstallable && (
          <button
            type="button"
            onClick={async () => {
              const ok = await install();
              if (ok) onClose();
            }}
            className="w-full py-3 rounded-xl bg-[#FF6600] text-white text-xs sm:text-sm font-bold hover:bg-[#e55c00] inline-flex items-center justify-center gap-2"
          >
            <Download className="w-4 h-4" />
            <span>Lancer l’installation immédiate</span>
          </button>
        )}

        {isInAppBrowser && (
          <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/50 p-3.5 space-y-2.5 text-xs text-amber-950 dark:text-amber-100">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                Lien ouvert depuis <strong>{inAppBrowserName || 'un navigateur intégré'}</strong> : l’installation est bloquée ici. Ouvrez ce lien dans{' '}
                <strong>{isIOS ? 'Safari' : 'Google Chrome'}</strong>.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {isAndroid && chromeIntentUrl && (
                <a
                  href={chromeIntentUrl}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#FF6600] text-white text-[11px] font-bold hover:bg-[#e55c00]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Ouvrir dans Chrome</span>
                </a>
              )}
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-stone-900 text-[11px] font-semibold"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Lien copié !' : `Copier pour ${isIOS ? 'Safari' : 'Chrome'}`}</span>
              </button>
            </div>
          </div>
        )}

        {isDevPreviewHost && (
          <div className="rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 px-3 py-2.5 text-[11px] leading-relaxed text-red-800 dark:text-red-200">
            <strong>Attention (lien développeur) :</strong> cette adresse <span className="font-mono">ais-dev-*</span> est privée. Transférez aux testeurs le <strong>lien publié / partagé</strong> (pas le lien d’aperçu développeur) pour qu’ils puissent ouvrir et installer l’app.
          </div>
        )}

        {activeTab === 'ios' && (
          <ol className="space-y-2.5 text-xs text-stone-700 dark:text-stone-300">
            <li className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-[#FF6600] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                1
              </span>
              <span>
                Ouvrez le lien dans <strong>Safari</strong>, puis appuyez sur{' '}
                <strong className="inline-flex items-center gap-1">
                  Partager <Share className="w-3.5 h-3.5 text-[#FF6600]" />
                </strong>{' '}
                en bas de l’écran.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-[#FF6600] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                2
              </span>
              <span>
                Faites défiler vers le bas et choisissez <strong>« Sur l’écran d’accueil »</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-[#FF6600] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                3
              </span>
              <span>
                Touchez <strong>Ajouter</strong> : l’icône Pyramide apparaît sur l’iPhone en plein écran.
              </span>
            </li>
          </ol>
        )}

        {activeTab === 'android' && (
          <ol className="space-y-2.5 text-xs text-stone-700 dark:text-stone-300">
            <li className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-[#FF6600] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                1
              </span>
              <span>
                Ouvrez le lien dans <strong>Google Chrome</strong> (ou Samsung Internet / Edge).
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-[#FF6600] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                2
              </span>
              <span>
                Touchez le menu <strong>⋮</strong> en haut à droite puis{' '}
                <strong>« Installer l’application »</strong> ou <strong>« Ajouter à l’écran d’accueil »</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-[#FF6600] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                3
              </span>
              <span>
                Confirmez <strong>Installer</strong> : Pyramide s’installe sur votre Android en mode application.
              </span>
            </li>
          </ol>
        )}

        {activeTab === 'pc' && (
          <ol className="space-y-2.5 text-xs text-stone-700 dark:text-stone-300">
            <li className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-[#FF6600] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                1
              </span>
              <span>
                Ouvrez le lien dans <strong>Google Chrome</strong> ou <strong>Microsoft Edge</strong> sur votre ordinateur.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-[#FF6600] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                2
              </span>
              <span>
                Cliquez sur l’icône <strong>Installer</strong> à droite de la barre d’adresse, ou ouvrez le menu{' '}
                <strong>⋮</strong> (Chrome) / <strong>…</strong> (Edge) → <strong>« Installer Pyramide »</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2">
              <span className="w-5 h-5 rounded-full bg-[#FF6600] text-white font-bold text-[11px] flex items-center justify-center shrink-0">
                3
              </span>
              <span>
                Pyramide s’ouvre ensuite dans sa propre fenêtre comme un logiciel installé sur votre PC / Mac.
              </span>
            </li>
          </ol>
        )}

        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:border-[#FF6600]"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Lien copié' : 'Copier le lien'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-bold hover:bg-[#e55c00]"
            >
              Compris
            </button>
          </div>
          {onContinueInBrowser && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onContinueInBrowser();
              }}
              className="w-full py-2 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:text-[#FF6600] transition-colors"
            >
              {continueLabel || 'Déjà installée ? Accéder aux services dans le navigateur'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) setShowGuide(true);
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Installer Pyramide sur Android, iPhone ou PC (PWA)"
        className={`inline-flex items-center gap-1.5 rounded-xl border border-[#FF6600]/45 bg-[#FF6600]/10 text-[#FF6600] hover:bg-[#FF6600] hover:text-white font-semibold transition-colors whitespace-nowrap shrink-0 ${
          compact ? 'px-2.5 py-2 text-[11px]' : 'px-3 py-2 text-xs'
        }`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">Installer App</span>
        <span className="sm:hidden">Installer</span>
      </button>
      <InstallGuideModal open={showGuide} isIOS={isIOS} onClose={() => setShowGuide(false)} />
    </>
  );
};

export const PWAMobileBanner: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [dismissed, setDismissed] = useState(false);
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || dismissed) return null;

  const handleAction = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) setShowGuide(true);
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <div className="md:hidden fixed bottom-[70px] left-3 right-3 z-30 rounded-2xl border border-[#FF6600]/40 bg-stone-950/95 text-white px-3.5 py-2.5 shadow-xl backdrop-blur-md flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/pwa-192x192.png"
            alt="Pyramide PWA"
            className="w-10 h-10 rounded-[12px] shadow-sm border border-[#FF6600]/35 shrink-0 object-cover"
          />
          <div className="min-w-0">
            <p className="text-xs font-bold truncate">Pyramide sur votre téléphone</p>
            <p className="text-[10px] text-stone-300 truncate">
              Version test Web / PWA installable (Android &amp; iOS)
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleAction}
            className="px-3 py-1.5 rounded-xl bg-[#FF6600] text-white text-[11px] font-bold hover:bg-[#e55c00]"
          >
            Installer
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Masquer"
            className="p-1.5 rounded-lg text-stone-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
      <InstallGuideModal open={showGuide} isIOS={isIOS} onClose={() => setShowGuide(false)} />
    </>
  );
};

export const OfflineIndicator: React.FC<{ onOpenGalerie?: () => void }> = ({ onOpenGalerie }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 flex flex-wrap items-center justify-center gap-2 rounded-xl bg-amber-600 text-white px-3.5 py-1.5 text-xs font-semibold shadow-lg max-w-[92vw]">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Hors-ligne · Seule la Galerie PY est disponible</span>
      {onOpenGalerie && (
        <button
          type="button"
          onClick={onOpenGalerie}
          className="ml-1 px-2 py-0.5 rounded-md bg-white/20 hover:bg-white/30 text-[11px] font-bold whitespace-nowrap"
        >
          Ouvrir
        </button>
      )}
    </div>
  );
};

export const PWAHostingCard: React.FC = () => {
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isDevPreviewHost,
    isSecure,
    swActive,
    manifestOk,
    install,
  } = usePWAInstall();
  const [copiedKey, setCopiedKey] = useState<'live' | 'spark' | 'domain' | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [updatingApp, setUpdatingApp] = useState(false);

  const liveUrl =
    typeof window !== 'undefined' ? window.location.origin : SPARK_HOSTING_URL;

  const copyLink = async (text: string, key: 'live' | 'spark' | 'domain') => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2200);
    } catch {
      // ignore clipboard restriction
    }
  };

  return (
    <div className="rounded-2xl border border-[#FF6600]/30 bg-white dark:bg-stone-900 p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-[#FF6600]/15 text-[#FF6600] flex items-center justify-center">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
              Version Web / PWA Installable (Android, iOS, Tablette &amp; PC)
            </h3>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              Affichage plein écran avec icône dédiée, SEO Google.com prêt et mode hors-ligne pour tous les appareils.
            </p>
          </div>
        </div>
        {!isInstalled ? (
          <button
            type="button"
            onClick={async () => {
              if (isInstallable) {
                const ok = await install();
                if (!ok) setShowGuide(true);
              } else {
                setShowGuide(true);
              }
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF6600] text-white text-xs font-bold hover:bg-[#e55c00]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Installer sur cet appareil</span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-xs font-bold">
            <Check className="w-3.5 h-3.5" />
            <span>Installée en mode Application</span>
          </span>
        )}
      </div>

      {/* Live PWA readiness checklist */}
      <div className="flex flex-wrap items-center gap-2 text-[11px]">
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
            isSecure
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
          }`}
        >
          <ShieldCheck className="w-3 h-3" />
          <span>{isSecure ? 'HTTPS actif' : 'HTTPS requis'}</span>
        </span>
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
            manifestOk
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
          }`}
        >
          <Check className="w-3 h-3" />
          <span>{manifestOk ? 'Manifeste Web OK' : 'Manifeste en cours...'}</span>
        </span>
        <span
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-medium ${
            swActive
              ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
          }`}
        >
          <Check className="w-3 h-3" />
          <span>{swActive ? 'Service Worker actif' : 'Service Worker en cours...'}</span>
        </span>
      </div>

      {/* Force full update for installed PWA without deleting Galerie PY DRM vault */}
      <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5 text-xs">
          <p className="font-bold text-stone-900 dark:text-stone-100">
            Mise à jour de l’application installée (v{APP_BUILD_VERSION})
          </p>
          <p className="text-[11px] text-stone-600 dark:text-stone-300">
            Actualise immédiatement tous les écrans avec la dernière version sans supprimer vos sons, mixtapes, albums ou clips téléchargés dans la Galerie PY.
          </p>
        </div>
        <button
          type="button"
          disabled={updatingApp}
          onClick={() => {
            setUpdatingApp(true);
            void forceAppUpdate();
          }}
          className="shrink-0 inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-60 transition-colors"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${updatingApp ? 'animate-spin' : ''}`} />
          <span>{updatingApp ? 'Mise à jour...' : 'Mettre à jour maintenant'}</span>
        </button>
      </div>

      {isDevPreviewHost && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <span>
            Vous consultez le <strong>lien privé développeur</strong> (<span className="font-mono">ais-dev-*</span>). Les autres utilisateurs ne peuvent pas l’installer depuis ce lien. Utilisez le bouton <strong>Publier</strong> (en haut d’AI Studio) pour générer le lien public de test installable sur Android, iPhone et PC.
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-[#FF6600]" />
              <span>Lien actuel ouvert</span>
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                isDevPreviewHost
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {isDevPreviewHost ? 'Aperçu privé' : 'En ligne'}
            </span>
          </div>
          <p className="font-mono text-[11px] text-stone-600 dark:text-stone-300 break-all">
            {liveUrl}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copyLink(liveUrl, 'live')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px] font-semibold hover:border-[#FF6600]"
            >
              {copiedKey === 'live' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'live' ? 'Copié' : 'Copier le lien'}</span>
            </button>
            <button
              type="button"
              onClick={() => setShowGuide(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px] font-semibold hover:border-[#FF6600]"
            >
              <ExternalLink className="w-3 h-3" />
              <span>Guide Android / iOS / PC</span>
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-3.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[#FF6600]" />
              <span>Lien Firebase Hosting (Plan Spark Gratuit)</span>
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
              À déployer
            </span>
          </div>
          <p className="font-mono text-[11px] text-stone-600 dark:text-stone-300 break-all">
            {SPARK_HOSTING_URL}
          </p>
          <p className="text-[10px] text-stone-500">
            Projet configuré : <span className="font-mono">{firebaseConfig.projectId}</span> · Exécutez{' '}
            <span className="font-mono">npm run deploy:spark</span> depuis votre ordinateur pour activer ce domaine public permanent.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => copyLink(SPARK_HOSTING_URL, 'spark')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 text-[11px] font-semibold hover:border-[#FF6600]"
            >
              {copiedKey === 'spark' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              <span>{copiedKey === 'spark' ? 'Copié' : 'Copier lien Spark'}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#FF6600]/35 bg-[#FF6600]/5 p-4 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
            <Globe className="w-4 h-4 text-[#FF6600]" />
            <span>Domaine officiel Google.com : pyramideblood.com</span>
          </span>
          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
            À relier (DNS)
          </span>
        </div>
        <p className="font-mono text-[11px] text-[#FF6600] font-semibold">
          {CUSTOM_DOMAIN_URL}
        </p>
        <ol className="space-y-1 text-[11px] text-stone-700 dark:text-stone-300 list-decimal list-inside leading-relaxed">
          <li>
            Réservez le domaine <strong>pyramideblood.com</strong> chez un registraire (Hostinger, Namecheap, OVH, Cloudflare…).
          </li>
          <li>
            Déployez l’application puis reliez <strong>pyramideblood.com</strong> et <strong>www.pyramideblood.com</strong> dans <strong>Firebase Hosting → Domaine personnalisé</strong>.
          </li>
          <li>
            Ajoutez ces deux domaines dans <strong>Firebase Authentication → Domaines autorisés</strong> (Email, Facebook, iCloud, Google).
          </li>
          <li>
            Validez <strong>https://pyramideblood.com</strong> dans <strong>Google Search Console</strong> et envoyez{' '}
            <span className="font-mono">/sitemap.xml</span> pour l’indexation sur Google.com.
          </li>
        </ol>
        <button
          type="button"
          onClick={() => copyLink(CUSTOM_DOMAIN_URL, 'domain')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 text-[11px] font-semibold hover:border-[#FF6600]"
        >
          {copiedKey === 'domain' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          <span>{copiedKey === 'domain' ? 'Copié' : 'Copier pyramideblood.com'}</span>
        </button>
      </div>

      <InstallGuideModal open={showGuide} isIOS={isIOS} onClose={() => setShowGuide(false)} />
    </div>
  );
};
