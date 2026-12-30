import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Download,
  ExternalLink,
  Monitor,
  Music2,
  Share,
  Smartphone,
} from 'lucide-react';
import showcaseHeroImg from '../assets/images/pyramide_showcase_hero_1797763971101.jpg';
import { useAuth } from '../context/AuthContext';
import { getAndroidChromeIntentUrl, usePWAInstall } from '../hooks/usePWAInstall';
import { PyramideLogo } from './PyramideLogo';
import { GoogleOfficialLogo } from './Pyramide3DBadges';
import { InstallGuideModal } from './PWAInstallPrompt';
import { FanReviewsSection } from './FanReviewsSection';

export type ShowcaseTargetTab = 'accueil' | 'discotheque' | 'galerie' | 'pages' | 'compte';

interface PublicShowcaseViewProps {
  onOpenAuth: (mode: 'register' | 'login', targetTab?: ShowcaseTargetTab, reason?: string) => void;
}

type DeviceKey = 'android' | 'ios' | 'pc';

interface PendingAuthTarget {
  mode: 'register' | 'login';
  tab: ShowcaseTargetTab;
  reason: string;
}

const DEFAULT_AUTH_TARGET: PendingAuthTarget = {
  mode: 'register',
  tab: 'accueil',
  reason: 'Connectez-vous ou créez votre compte pour accéder à tous les services Pyramide.',
};

const INSTALL_STEPS: Record<DeviceKey, { title: string; subtitle: string; steps: { label: string; detail: string }[] }> = {
  android: {
    title: 'Android & Tablette Android',
    subtitle: 'Installation directe via Google Chrome, Edge ou Samsung Internet',
    steps: [
      {
        label: 'Cliquez sur « Télécharger l’application »',
        detail: 'Une fenêtre de confirmation apparaît automatiquement si votre navigateur le permet.',
      },
      {
        label: 'Confirmez « Installer »',
        detail: 'Sinon, touchez le menu ⋮ en haut à droite du navigateur puis « Installer l’application ».',
      },
      {
        label: 'Ouvrez Pyramide depuis l’écran d’accueil',
        detail: 'L’icône officielle s’ajoute à côté de vos autres applications et s’ouvre en plein écran.',
      },
    ],
  },
  ios: {
    title: 'iPhone & iPad (Safari)',
    subtitle: 'Ajout direct sur l’écran d’accueil sans boutique payante',
    steps: [
      {
        label: 'Ouvrez pyramideblood.com dans Safari',
        detail: 'Si le lien s’est ouvert depuis WhatsApp, TikTok ou Instagram, transférez-le dans Safari.',
      },
      {
        label: 'Appuyez sur Partager puis « Sur l’écran d’accueil »',
        detail: 'Le bouton Partager se trouve en bas de l’écran sur iPhone et en haut sur iPad.',
      },
      {
        label: 'Touchez « Ajouter »',
        detail: 'Pyramide s’installe sur votre écran d’accueil pour accéder à vos titres et services.',
      },
    ],
  },
  pc: {
    title: 'Ordinateur (Windows, macOS, Linux)',
    subtitle: 'Fenêtre dédiée via Google Chrome ou Microsoft Edge',
    steps: [
      {
        label: 'Cliquez sur « Télécharger l’application »',
        detail: 'Validez l’invite native d’installation proposée par Chrome ou Edge.',
      },
      {
        label: 'Ou cliquez sur l’icône Installer dans la barre d’adresse',
        detail: 'Accessible également depuis le menu ⋮ (Chrome) ou … (Edge) → « Installer Pyramide ».',
      },
      {
        label: 'Lancez Pyramide depuis le bureau ou la barre des tâches',
        detail: 'Retrouvez toute la Boutique Mobile Money, la Galerie PY et vos Pages créateurs.',
      },
    ],
  },
};

export const PublicShowcaseView: React.FC<PublicShowcaseViewProps> = ({ onOpenAuth }) => {
  const { platformConfig } = useAuth();
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    inAppBrowserName,
    install,
  } = usePWAInstall();

  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [deviceTab, setDeviceTab] = useState<DeviceKey>('android');
  const [pendingTarget, setPendingTarget] = useState<PendingAuthTarget>(DEFAULT_AUTH_TARGET);

  useEffect(() => {
    if (isIOS) setDeviceTab('ios');
    else if (isAndroid) setDeviceTab('android');
    else setDeviceTab('pc');
  }, [isIOS, isAndroid]);

  const appName = (platformConfig.appName || 'Pyramide').trim();
  const slogan = (platformConfig.slogan || 'Soutenons aux max nos artistes.').trim();
  const chromeIntentUrl = isAndroid ? getAndroidChromeIntentUrl() : null;

  const triggerDownloadAndInstall = async (fallbackTarget?: PendingAuthTarget) => {
    if (fallbackTarget) {
      setPendingTarget(fallbackTarget);
    } else {
      setPendingTarget(DEFAULT_AUTH_TARGET);
    }

    if (isInstalled) {
      const target = fallbackTarget || DEFAULT_AUTH_TARGET;
      onOpenAuth(target.mode, target.tab, target.reason);
      return;
    }

    // Triggers native 1-click install prompt (window.__pyramideDeferredPrompt) when ready;
    // otherwise shows the clear device-specific installation guide.
    if (isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowInstallGuide(true);
  };

  const activeGuide = INSTALL_STEPS[deviceTab];

  return (
    <div
      className="min-h-screen w-full flex flex-col overflow-x-hidden"
      style={{ backgroundColor: '#FFF9F2', color: '#2A160B' }}
    >
      {/* Required Top Text (1er en haut) */}
      <div
        className="w-full py-2.5 px-4 flex flex-wrap items-center justify-center gap-2 text-center text-xs sm:text-sm font-bold tracking-wide text-white"
        style={{ background: 'linear-gradient(90deg, #6E4B30 0%, #15803D 50%, #6E4B30 100%)' }}
      >
        <span>Téléchargez gratuitement sur Google</span>
        <GoogleOfficialLogo size={18} />
        <a
          href="https://pyramideblood.com/"
          className="underline decoration-emerald-200/70 underline-offset-2 font-mono font-extrabold text-emerald-100 hover:text-white"
        >
          pyramidebloodstream
        </a>
        <span className="text-[11px] font-mono opacity-85 hidden sm:inline">(pyramideblood.com)</span>
      </div>

      {/* Top Bar Contract: 3 zones, single line, zero subtitle clutter */}
      <header
        className="sticky top-0 z-40 w-full backdrop-blur-md"
        style={{
          backgroundColor: 'rgba(255, 249, 242, 0.94)',
          borderBottom: '1px solid #E5CEB8',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand lockup */}
          <a
            href="/"
            className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0 text-[#2A160B]"
          >
            <PyramideLogo
              size={30}
              logoUrl={platformConfig.logoUrl}
              primaryColor="#E8620C"
              secondaryColor="#8B5A37"
              appName={appName}
            />
            <span className="font-display text-lg font-extrabold tracking-tight">
              {appName}
            </span>
          </a>

          {/* Zone 2: Concise single-line navigation links */}
          <nav
            aria-label="Navigation principale"
            className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5A3822]"
          >
            <a
              href="#services"
              className="hover:text-[#C8560C] transition-colors whitespace-nowrap shrink-0"
            >
              Services
            </a>
            <a
              href="#boutique"
              className="hover:text-[#C8560C] transition-colors whitespace-nowrap shrink-0"
            >
              Boutique
            </a>
            <a
              href="#galerie"
              className="hover:text-[#C8560C] transition-colors whitespace-nowrap shrink-0"
            >
              Galerie PY
            </a>
            <a
              href="#avis-fans"
              className="hover:text-[#C8560C] transition-colors whitespace-nowrap shrink-0"
            >
              Avis
            </a>
            <a
              href="#installer"
              className="hover:text-[#C8560C] transition-colors whitespace-nowrap shrink-0"
            >
              Installation
            </a>
          </nav>

          {/* Zone 3: Single access control */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() =>
                onOpenAuth('login', 'accueil', 'Connectez-vous pour accéder à votre espace Pyramide.')
              }
              className="min-h-[40px] px-4 rounded-xl text-xs sm:text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
              style={{ backgroundColor: '#2A160B' }}
            >
              Se connecter
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        {/* Hero Split: Complete Presentation + 1-Click Download CTA */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 pb-12 sm:pt-12 sm:pb-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
              <div className="space-y-4">
                <p className="text-xs sm:text-sm font-medium text-[#8B5A37]">
                  Application officielle · pyramideblood.com
                </p>
                <h1
                  className="font-display font-extrabold tracking-tight text-[#2A160B] leading-[1.08]"
                  style={{
                    fontSize: 'clamp(2.25rem, 4.1vw, 3.45rem)',
                    textWrap: 'balance',
                  }}
                >
                  {appName} — Soutenons aux max nos artistes
                </h1>
                <p
                  className="font-display text-xl sm:text-2xl font-bold text-[#C8560C] leading-snug"
                  style={{ textWrap: 'balance' }}
                >
                  « C’est sur Pyramide qu’on voit les vrais fans ! »
                </p>
                <p className="text-sm sm:text-base leading-relaxed text-[#4F311E] max-w-[54ch]">
                  Découvrez toute la plateforme musicale et événementielle disponible en Côte d’Ivoire, Mali, Burkina Faso, Sénégal, Togo, Bénin, Guinée, Ghana, Cameroun, Congo RD et Nigeria : Boutique Mobile Money &amp; cartes e-bancaires (CinetPay &amp; Flutterwave), Galerie PY hors-ligne et Pages créateurs. Téléchargez et installez l’application en un clic avant de créer votre compte.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                {!isInstalled ? (
                  <button
                    type="button"
                    onClick={() => triggerDownloadAndInstall(DEFAULT_AUTH_TARGET)}
                    className="min-h-[50px] px-6 rounded-xl inline-flex items-center justify-center gap-2.5 text-sm sm:text-base font-bold text-white whitespace-nowrap shrink-0 transition-opacity hover:opacity-95"
                    style={{
                      background: 'linear-gradient(90deg, #E8620C 0%, #B85A24 100%)',
                    }}
                  >
                    <Download className="w-4 h-4 shrink-0" />
                    <span>Télécharger l&apos;application</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenAuth(
                        'register',
                        'accueil',
                        'Pyramide est installée : créez votre compte ou connectez-vous pour accéder aux services.'
                      )
                    }
                    className="min-h-[50px] px-6 rounded-xl inline-flex items-center justify-center gap-2.5 text-sm sm:text-base font-bold text-white whitespace-nowrap shrink-0 transition-opacity hover:opacity-95"
                    style={{
                      background: 'linear-gradient(90deg, #E8620C 0%, #B85A24 100%)',
                    }}
                  >
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Accéder aux services</span>
                  </button>
                )}

                <a
                  href="#installer"
                  className="min-h-[50px] px-5 rounded-xl inline-flex items-center justify-center gap-2 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors hover:bg-[#F6E6D4]"
                  style={{
                    border: '1px solid #CFA987',
                    color: '#2A160B',
                    backgroundColor: '#FFFDF9',
                  }}
                >
                  <span>Comment installer</span>
                  <ArrowRight className="w-4 h-4 shrink-0" />
                </a>
              </div>

              {isInstalled && (
                <p className="text-xs font-medium text-[#1E5B37]">
                  Application déjà installée sur cet appareil — tous les services sont prêts.
                </p>
              )}

              {isInAppBrowser && !isInstalled && (
                <div
                  className="rounded-xl px-4 py-3 text-xs leading-relaxed flex flex-wrap items-center justify-between gap-2.5"
                  style={{
                    backgroundColor: '#FFF1DE',
                    border: '1px solid #E2B887',
                    color: '#4F2F18',
                  }}
                >
                  <span className="inline-flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#C8560C]" />
                    <span>
                      Ouvert via <strong>{inAppBrowserName || 'un navigateur intégré'}</strong> : ouvrez dans{' '}
                      <strong>{isIOS ? 'Safari' : 'Google Chrome'}</strong> pour télécharger et installer.
                    </span>
                  </span>
                  {isAndroid && chromeIntentUrl && (
                    <a
                      href={chromeIntentUrl}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#C8560C] text-white font-semibold whitespace-nowrap"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Ouvrir dans Chrome</span>
                    </a>
                  )}
                </div>
              )}

              <p className="text-xs text-[#6B472E]">
                {slogan} · Gratuit · Android, iPhone, iPad, Tablette &amp; Ordinateur
              </p>
            </div>

            <div className="lg:col-span-6">
              <div
                className="relative h-full min-h-[280px] sm:min-h-[380px] rounded-2xl overflow-hidden"
                style={{
                  border: '1px solid #DCBA99',
                  background: 'linear-gradient(155deg, #FFC385 0%, #C9986E 60%, #4E2F1A 100%)',
                }}
              >
                {!heroImgFailed ? (
                  <img
                    src={showcaseHeroImg}
                    alt="Artiste ouest-africain en concert live devant ses fans au coucher du soleil"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center text-[#FFF9F2] gap-3">
                    <Music2 className="w-12 h-12 opacity-90" />
                    <p className="font-display text-2xl font-bold">{appName}</p>
                  </div>
                )}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/75 via-black/35 to-transparent"
                />
                <div className="absolute bottom-4 left-4 right-4 flex items-end justify-between gap-4 text-white">
                  <div className="min-w-0">
                    <p className="font-display text-sm sm:text-base font-bold leading-tight truncate">
                      La musique d’Afrique de l’Ouest en direct
                    </p>
                    <p className="text-xs text-white/85 truncate">
                      Boutique Mobile Money · Galerie PY · Pages créateurs
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Full-width quantified proof strip below hero split */}
          <div
            className="mt-10 pt-8 grid grid-cols-2 lg:grid-cols-4 gap-6"
            style={{ borderTop: '1px solid #E5CEB8' }}
          >
            <div>
              <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[#2A160B]">
                0 %
              </p>
              <p className="mt-1 text-xs sm:text-sm text-[#5E3C24]">
                Commission sur les ventes d’œuvres
              </p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[#2A160B]">
                2 Go
              </p>
              <p className="mt-1 text-xs sm:text-sm text-[#5E3C24]">
                Stockage offert dans la Galerie PY
              </p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[#2A160B]">
                5
              </p>
              <p className="mt-1 text-xs sm:text-sm text-[#5E3C24]">
                Réseaux Mobile Money &amp; cartes intégrés
              </p>
            </div>
            <div>
              <p className="font-display text-2xl sm:text-3xl font-extrabold tabular-nums text-[#2A160B]">
                4 écrans
              </p>
              <p className="mt-1 text-xs sm:text-sm text-[#5E3C24]">
                Installable Android, iOS, tablette &amp; PC
              </p>
            </div>
          </div>
        </section>

        {/* Complete Services Overview */}
        <section
          id="services"
          className="w-full py-14 sm:py-20"
          style={{
            backgroundColor: '#FFF3E4',
            borderTop: '1px solid #E5CEB8',
            borderBottom: '1px solid #E5CEB8',
          }}
        >
          <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-12">
            <div className="max-w-2xl space-y-2">
              <h2 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[#2A160B]">
                Tout ce qui vous attend dans Pyramide
              </h2>
              <p className="text-sm sm:text-base text-[#5A3822]">
                Une fois l’application téléchargée et installée sur votre appareil, vous accédez immédiatement à l’ensemble des services pensés pour les artistes et leurs vrais fans.
              </p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
              {/* Pillar 01: Prominent 2-col card */}
              <article
                id="boutique"
                className="lg:col-span-2 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6"
                style={{
                  backgroundColor: '#FFFDF9',
                  border: '1px solid #DCBA99',
                }}
              >
                <div className="space-y-3">
                  <p className="text-xs font-semibold tabular-nums text-[#C8560C]">
                    01. Boutique Mobile Money
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#2A160B]">
                    Achetez singles, albums et clips en quelques secondes
                  </h3>
                  <p className="text-sm sm:text-base leading-relaxed text-[#4F311E] max-w-[62ch]">
                    Réglez directement en XOF, GHS, NGN ou GNF avec Orange Money, MTN, Moov Money ou Wave. Chaque achat est instantanément disponible dans votre Galerie PY avec 0 % de commission Pyramide.
                  </p>
                </div>
                <div
                  className="flex flex-wrap items-center justify-between gap-4 pt-4"
                  style={{ borderTop: '1px solid #EFE0CF' }}
                >
                  <p className="text-xs text-[#6B472E]">
                    Orange · MTN · Moov · Wave
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      triggerDownloadAndInstall({
                        mode: 'login',
                        tab: 'discotheque',
                        reason: 'Connectez-vous pour acheter des œuvres dans la Boutique Mobile Money.',
                      })
                    }
                    className="min-h-[42px] px-4 rounded-xl inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
                    style={{ backgroundColor: '#C8560C' }}
                  >
                    <span>{isInstalled ? 'Ouvrir la Boutique' : 'Télécharger pour acheter'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>

              {/* Pillar 02: 1-col card */}
              <article
                id="galerie"
                className="rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6"
                style={{
                  backgroundColor: '#FFFDF9',
                  border: '1px solid #DCBA99',
                }}
              >
                <div className="space-y-3">
                  <p className="text-xs font-semibold tabular-nums text-[#C8560C]">
                    02. Galerie PY hors-ligne
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#2A160B]">
                    Vos œuvres protégées, même sans réseau
                  </h3>
                  <p className="text-sm leading-relaxed text-[#4F311E]">
                    Retrouvez tous vos singles, albums et clips achetés dans votre Galerie PY avec 2 Go offerts. Écoutez vos titres dans les transports ou hors connexion partout.
                  </p>
                </div>
                <div className="pt-4" style={{ borderTop: '1px solid #EFE0CF' }}>
                  <button
                    type="button"
                    onClick={() =>
                      triggerDownloadAndInstall({
                        mode: 'login',
                        tab: 'galerie',
                        reason: 'Connectez-vous pour ouvrir votre espace hors-ligne Galerie PY.',
                      })
                    }
                    className="min-h-[42px] px-4 rounded-xl inline-flex items-center gap-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors hover:bg-[#F6E6D4]"
                    style={{
                      border: '1px solid #CFA987',
                      color: '#2A160B',
                    }}
                  >
                    <span>{isInstalled ? 'Accéder à Galerie PY' : 'Télécharger pour écouter'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>

              {/* Pillar 03: Full-width split band */}
              <article
                id="createurs"
                className="lg:col-span-3 rounded-2xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-6 items-center"
                style={{
                  backgroundColor: '#FFFDF9',
                  border: '1px solid #DCBA99',
                }}
              >
                <div className="md:col-span-8 space-y-2.5">
                  <p className="text-xs font-semibold tabular-nums text-[#C8560C]">
                    03. Pages créateurs
                  </p>
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#2A160B]">
                    Des pages officielles pour artistes, organisateurs et sociétés
                  </h3>
                  <p className="text-sm sm:text-base leading-relaxed text-[#4F311E] max-w-[68ch]">
                    Publiez vos annonces, concerts, nouveautés et sorties directement auprès de vos abonnés. Vos fans suivent votre actualité, aiment, commentent et achètent vos œuvres depuis un seul espace.
                  </p>
                </div>
                <div className="md:col-span-4 flex md:justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      triggerDownloadAndInstall({
                        mode: 'register',
                        tab: 'pages',
                        reason: 'Connectez-vous ou inscrivez-vous pour créer une page artiste ou organisateur.',
                      })
                    }
                    className="min-h-[46px] px-5 rounded-xl inline-flex items-center gap-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 transition-opacity hover:opacity-90"
                    style={{ backgroundColor: '#2A160B' }}
                  >
                    <span>{isInstalled ? 'Créer une page' : 'Télécharger pour créer'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </article>
            </div>

            {/* Secondary Complete App Details (unboxed hairline columns) */}
            <div
              className="pt-8 grid grid-cols-1 md:grid-cols-3 gap-8"
              style={{ borderTop: '1px solid #DFC4A8' }}
            >
              <div className="space-y-2">
                <h3 className="font-display text-base font-bold text-[#2A160B]">
                  Communauté &amp; fil d’actualité
                </h3>
                <p className="text-sm leading-relaxed text-[#4F311E]">
                  Suivez vos artistes favoris, découvrez les nouvelles sorties, réagissez avec vos likes et commentaires et consultez les classements de la scène ouest-africaine.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="font-display text-base font-bold text-[#2A160B]">
                  Paiements multi-pays simplifiés
                </h3>
                <p className="text-sm leading-relaxed text-[#4F311E]">
                  Transactions simples en XOF, GHS, NGN et GNF avec Mobile Money. Connexion facile par email, Google ou iCloud.
                </p>
              </div>
              <div className="space-y-2">
                <h3 className="font-display text-base font-bold text-[#2A160B]">
                  Confort d’écoute &amp; évolutions
                </h3>
                <p className="text-sm leading-relaxed text-[#4F311E]">
                  Pass sans publicité disponible dans l’application, extension de stockage Galerie PY selon vos besoins et préparation du flux Radio PY.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Live Verified Fan Reviews from West Africa */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14">
          <FanReviewsSection
            variant="showcase"
            onRequestAuth={() =>
              onOpenAuth(
                'register',
                'accueil',
                'Connectez-vous ou créez votre compte pour publier un avis vérifié sur Pyramide.'
              )
            }
          />
        </section>

        {/* Step-by-Step Download & Install Section */}
        <section id="installer" className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 space-y-8">
          <div
            className="rounded-3xl p-7 sm:p-12 space-y-8"
            style={{
              background: 'linear-gradient(155deg, #FFC385 0%, #F0AD74 55%, #C9986E 100%)',
              color: '#2A160B',
            }}
          >
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="flex items-start gap-4 max-w-2xl">
                <img
                  src="/pwa-192x192.png"
                  alt="Icône officielle 3D de l’application Pyramide"
                  className="w-16 h-16 sm:w-[72px] sm:h-[72px] rounded-2xl shrink-0 object-cover shadow-md"
                />
                <div className="space-y-1.5">
                  <h2 className="font-display text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                    Télécharger et installer Pyramide
                  </h2>
                  <p className="text-sm sm:text-base leading-relaxed text-[#3F2312]">
                    Gratuit, léger et sans passage payant par un store : l’icône Pyramide s’affiche directement sur votre écran d’accueil pour lancer la plateforme comme une application native.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => triggerDownloadAndInstall(DEFAULT_AUTH_TARGET)}
                  className="min-h-[50px] px-6 rounded-xl inline-flex items-center gap-2 text-sm sm:text-base font-bold text-[#FFF9F2] whitespace-nowrap shrink-0 transition-opacity hover:opacity-95"
                  style={{ backgroundColor: '#2A160B' }}
                >
                  {isInstalled ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
                  <span>{isInstalled ? 'Accéder aux services' : "Télécharger l'application"}</span>
                </button>
              </div>
            </div>

            {/* Interactive Device Tabs */}
            <div className="space-y-5 pt-6" style={{ borderTop: '1px solid rgba(42, 22, 11, 0.16)' }}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div
                  role="tablist"
                  aria-label="Choisir votre appareil"
                  className="inline-flex items-center gap-1 p-1 rounded-xl"
                  style={{ backgroundColor: 'rgba(255, 249, 242, 0.55)' }}
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={deviceTab === 'android'}
                    onClick={() => setDeviceTab('android')}
                    className={`min-h-[40px] px-3.5 rounded-lg inline-flex items-center gap-2 text-xs sm:text-sm font-semibold transition-colors ${
                      deviceTab === 'android'
                        ? 'bg-[#2A160B] text-[#FFF9F2]'
                        : 'text-[#3F2312] hover:bg-white/60'
                    }`}
                  >
                    <Smartphone className="w-4 h-4 shrink-0" />
                    <span>Android</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={deviceTab === 'ios'}
                    onClick={() => setDeviceTab('ios')}
                    className={`min-h-[40px] px-3.5 rounded-lg inline-flex items-center gap-2 text-xs sm:text-sm font-semibold transition-colors ${
                      deviceTab === 'ios'
                        ? 'bg-[#2A160B] text-[#FFF9F2]'
                        : 'text-[#3F2312] hover:bg-white/60'
                    }`}
                  >
                    <Share className="w-4 h-4 shrink-0" />
                    <span>iPhone / iPad</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={deviceTab === 'pc'}
                    onClick={() => setDeviceTab('pc')}
                    className={`min-h-[40px] px-3.5 rounded-lg inline-flex items-center gap-2 text-xs sm:text-sm font-semibold transition-colors ${
                      deviceTab === 'pc'
                        ? 'bg-[#2A160B] text-[#FFF9F2]'
                        : 'text-[#3F2312] hover:bg-white/60'
                    }`}
                  >
                    <Monitor className="w-4 h-4 shrink-0" />
                    <span>Ordinateur</span>
                  </button>
                </div>

                <p className="text-xs sm:text-sm font-medium text-[#3F2312]">
                  {activeGuide.subtitle}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {activeGuide.steps.map((step, index) => (
                  <div
                    key={step.label}
                    className="space-y-2 pt-4"
                    style={{ borderTop: '1px solid rgba(42, 22, 11, 0.2)' }}
                  >
                    <p className="text-xs font-bold tabular-nums text-[#4F260B]">
                      0{index + 1}. {step.label}
                    </p>
                    <p className="text-sm leading-relaxed text-[#3F2312]">
                      {step.detail}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 pt-2 text-xs sm:text-sm text-[#3F2312]">
              <span>
                Déjà installée ou déjà membre de Pyramide ?
              </span>
              <button
                type="button"
                onClick={() =>
                  onOpenAuth('login', 'accueil', 'Connectez-vous pour accéder à votre espace.')
                }
                className="font-bold text-[#2A160B] underline underline-offset-4 hover:opacity-80"
              >
                Se connecter à la plateforme
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Editorial Footer */}
      <footer
        className="w-full py-8"
        style={{
          borderTop: '1px solid #E5CEB8',
          backgroundColor: '#FFF9F2',
        }}
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm text-[#5A3822]">
          <p className="font-bold text-[#2A160B]">
            C&apos;est sur Pyramide qu&apos;on voit les vrais fans
          </p>
          <div className="flex flex-wrap items-center justify-center gap-5">
            <a href="#services" className="hover:text-[#C8560C]">
              Services
            </a>
            <a href="#boutique" className="hover:text-[#C8560C]">
              Boutique
            </a>
            <a href="#galerie" className="hover:text-[#C8560C]">
              Galerie PY
            </a>
            <a href="#installer" className="hover:text-[#C8560C]">
              Installation
            </a>
            <a href="#promo-lancement" className="font-semibold text-emerald-700 hover:underline">
              Pub Lancement
            </a>
            <a href="#affiche-1" className="font-semibold text-emerald-700 hover:underline">
              Affiche 1
            </a>
            <a href="#affiche-2" className="font-semibold text-emerald-700 hover:underline">
              Affiche 2
            </a>
            <span className="text-[#8B5A37]">pyramideblood.com</span>
          </div>
        </div>
      </footer>

      <InstallGuideModal
        open={showInstallGuide}
        isIOS={isIOS}
        onClose={() => setShowInstallGuide(false)}
        onContinueInBrowser={() =>
          onOpenAuth(pendingTarget.mode, pendingTarget.tab, pendingTarget.reason)
        }
        continueLabel="Déjà installée ? Continuer vers les services"
      />
    </div>
  );
};
