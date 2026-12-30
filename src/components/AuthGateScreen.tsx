import React, { useEffect, useState } from 'react';
import { AlertTriangle, Download, ExternalLink, Eye, EyeOff, LogOut, Mail, MailCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getAndroidChromeIntentUrl, usePWAInstall } from '../hooks/usePWAInstall';
import { WEST_AFRICA_COUNTRIES } from '../shared/pyramideLogic';
import { PyramideLogo } from './PyramideLogo';
import { InstallGuideModal } from './PWAInstallPrompt';

function translateAuthError(rawMessage: string, providerLabel: string): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('popup-closed-by-user')) {
    return `Connexion ${providerLabel} annulée.`;
  }
  if (lower.includes('popup-blocked')) {
    return 'La fenêtre de connexion a été bloquée par votre navigateur. Autorisez les pop-ups puis réessayez.';
  }
  if (lower.includes('operation-not-allowed')) {
    return `Le mode ${providerLabel} doit être activé dans la console Firebase (Authentication > Sign-in method) avant de fonctionner.`;
  }
  if (lower.includes('unauthorized-domain')) {
    return 'Ce domaine n’est pas encore autorisé dans Firebase Authentication (Settings > Authorized domains).';
  }
  if (lower.includes('email-already-in-use')) {
    return 'Cette adresse email possède déjà un compte Pyramide. Passez sur l’onglet Connexion.';
  }
  if (lower.includes('invalid-credential') || lower.includes('wrong-password') || lower.includes('user-not-found')) {
    return 'Email ou mot de passe incorrect.';
  }
  if (lower.includes('weak-password')) {
    return 'Le mot de passe doit contenir au moins 6 caractères.';
  }
  if (lower.includes('too-many-requests')) {
    return 'Trop de tentatives récentes. Veuillez patienter quelques instants avant de réessayer.';
  }
  if (lower.includes('account-exists-with-different-credential')) {
    return 'Un compte existe déjà avec cet email via une autre méthode de connexion.';
  }
  return rawMessage || `Erreur lors de la connexion ${providerLabel}.`;
}

interface AuthGateScreenProps {
  initialMode?: 'register' | 'login';
  actionPrompt?: string | null;
  onBack?: () => void;
}

export const AuthGateScreen: React.FC<AuthGateScreenProps> = ({
  initialMode = 'register',
  actionPrompt = null,
  onBack,
}) => {
  const {
    firebaseUser,
    needsProfileCompletion,
    platformConfig,
    signInWithCredentials,
    registerUser,
    signInWithFacebook,
    signInWithApple,
    signInWithGoogle,
    completeUserProfile,
    refreshVerificationStatus,
    resendVerificationEmail,
    logoutSlot,
  } = useAuth();

  const [mode, setMode] = useState<'register' | 'login'>(initialMode);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [birthDate, setBirthDate] = useState('');
  const [country, setCountry] = useState("Côte d'Ivoire");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [pendingVerification, setPendingVerification] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const {
    isInstallable,
    isInstalled,
    isIOS,
    isAndroid,
    isInAppBrowser,
    inAppBrowserName,
    install,
  } = usePWAInstall();
  const chromeIntentUrl = isAndroid ? getAndroidChromeIntentUrl() : null;
  const installLabel = isIOS
    ? 'Installer sur iPhone / iPad'
    : isAndroid
    ? 'Installer sur Android'
    : 'Installer Pyramide sur PC / Mobile';

  useEffect(() => {
    if (firebaseUser?.displayName && needsProfileCompletion) {
      const parts = firebaseUser.displayName.trim().split(/\s+/);
      if (!firstName) setFirstName(parts[0] || '');
      if (!lastName) setLastName(parts.slice(1).join(' ') || '');
    }
  }, [firebaseUser, needsProfileCompletion, firstName, lastName]);

  const showVerificationScreen =
    pendingVerification ||
    (platformConfig.preLaunchMode === false && Boolean(firebaseUser && !firebaseUser.emailVerified));

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    if (!email.trim()) {
      setError('Veuillez saisir votre adresse email.');
      return;
    }

    if (mode === 'login') {
      if (!password) {
        setError('Veuillez saisir votre mot de passe.');
        return;
      }
      setBusy(true);
      try {
        await signInWithCredentials(email.trim(), password, 1);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setError(translateAuthError(msg, 'Email'));
      } finally {
        setBusy(false);
      }
      return;
    }

    if (!firstName.trim() || !lastName.trim() || !birthDate) {
      setError('Prénom, nom et date de naissance sont obligatoires.');
      return;
    }
    if (password.length < 6) {
      setError('Choisissez un mot de passe d’au moins 6 caractères.');
      return;
    }
    if (!acceptedTerms) {
      setError("Veuillez accepter les Conditions d'Utilisation de Pyramide.");
      return;
    }

    setBusy(true);
    try {
      const result = await registerUser(
        {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          birthDate,
          addressId: email.trim(),
          password,
          country,
          acceptedTerms,
        },
        1
      );
      if (result.needsVerification) {
        setPendingVerification(true);
        setInfoMessage('Un email de confirmation vient de vous être envoyé.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(translateAuthError(msg, 'Email'));
    } finally {
      setBusy(false);
    }
  };

  const handleSocialSignIn = async (provider: 'facebook' | 'icloud' | 'google') => {
    setError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      if (provider === 'facebook') await signInWithFacebook();
      else if (provider === 'icloud') await signInWithApple();
      else await signInWithGoogle(1);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const label = provider === 'facebook' ? 'Facebook' : provider === 'icloud' ? 'iCloud' : 'Google';
      setError(translateAuthError(msg, label));
    } finally {
      setBusy(false);
    }
  };

  const handleInstagramNotice = () => {
    setError(null);
    setInfoMessage(
      'La connexion directe via Instagram nécessite la configuration d’une application Meta OAuth dédiée. En attendant son activation, inscrivez-vous avec Facebook (compte Meta lié), Email ou iCloud.'
    );
  };

  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);
    if (!firstName.trim() || !lastName.trim() || !birthDate) {
      setError('Prénom, nom et date de naissance sont obligatoires.');
      return;
    }
    if (!acceptedTerms) {
      setError("Veuillez accepter les Conditions d'Utilisation de Pyramide.");
      return;
    }
    setBusy(true);
    try {
      await completeUserProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        birthDate,
        addressId: firebaseUser?.email || '',
        country,
        acceptedTerms,
        photoUrl: firebaseUser?.photoURL || '',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la finalisation du profil.');
    } finally {
      setBusy(false);
    }
  };

  const appName = (platformConfig.appName || 'Pyramide').trim();
  const slogan = (platformConfig.slogan || 'Soutenons aux max nos artistes.').trim();

  return (
    <div
      className="min-h-screen w-full flex flex-col justify-between overflow-x-hidden"
      style={{
        background: 'linear-gradient(145deg, #FFECD6 0%, #F6DFC5 48%, #E6CBB0 100%)',
        color: '#2D1A0E',
      }}
    >
      <main className="flex-1 w-full flex flex-col items-center justify-center px-4 py-6 sm:px-6 sm:py-10 gap-3">
        {onBack && (
          <div className="w-full max-w-5xl flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[40px] px-3 rounded-xl inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#4A2B18] hover:bg-[#F3DFC8] transition-colors"
            >
              <span>← Retour à la vitrine</span>
            </button>
            {actionPrompt && (
              <p className="text-xs font-medium text-[#6B472E] text-right">
                {actionPrompt}
              </p>
            )}
          </div>
        )}
        <div
          className="w-full max-w-5xl rounded-3xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch shadow-[0_24px_60px_-20px_rgba(92,50,20,0.28)]"
          style={{ border: '1px solid #DCBA99', backgroundColor: '#FFF9F2' }}
        >
          {/* Brand Column: Light Orange & Light Brown */}
          <section
            className="lg:col-span-5 p-7 sm:p-10 flex flex-col justify-between gap-8"
            style={{
              background: 'linear-gradient(165deg, #FFC385 0%, #F0AD74 52%, #C9986E 100%)',
              color: '#2A160B',
            }}
          >
            <div className="space-y-6">
              <div className="flex items-center gap-4">
                <div
                  className="rounded-2xl p-2 shrink-0"
                  style={{ backgroundColor: 'rgba(255, 249, 242, 0.72)' }}
                >
                  <PyramideLogo
                    size={68}
                    logoUrl={platformConfig.logoUrl}
                    primaryColor="#E8620C"
                    secondaryColor="#8B5A37"
                    appName={appName}
                  />
                </div>
                <div className="min-w-0">
                  <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight leading-none text-[#2A160B]">
                    {appName}
                  </h1>
                  <p className="mt-1.5 text-sm sm:text-base font-medium text-[#4A2B18]">
                    {slogan}
                  </p>
                </div>
              </div>

              <div
                className="pt-6 space-y-3"
                style={{ borderTop: '1px solid rgba(42, 22, 11, 0.16)' }}
              >
                <p
                  className="font-display text-2xl sm:text-[28px] font-bold leading-snug tracking-tight text-[#2A160B]"
                  style={{ textWrap: 'balance' }}
                >
                  « C’est sur Pyramide qu’on voit les vrais fans ! »
                </p>
                <p className="text-sm leading-relaxed text-[#432615]">
                  Inscrivez-vous pour accéder à l’accueil, suivre vos artistes, acheter vos œuvres et écouter hors-ligne dans votre Galerie PY sécurisée.
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-4" style={{ borderTop: '1px solid rgba(42, 22, 11, 0.16)' }}>
              {!isInstalled && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={async () => {
                      if (isInstallable) {
                        const ok = await install();
                        if (!ok) setShowInstallGuide(true);
                      } else {
                        setShowInstallGuide(true);
                      }
                    }}
                    className="w-full min-h-[48px] px-3.5 rounded-xl inline-flex items-center justify-center gap-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition-opacity hover:opacity-95"
                    style={{
                      backgroundColor: '#2A160B',
                      color: '#FFF9F2',
                    }}
                  >
                    <img
                      src="/pwa-192x192.png"
                      alt=""
                      className="w-6 h-6 rounded-[7px] shrink-0 object-cover"
                    />
                    <span>{installLabel}</span>
                    <Download className="w-4 h-4 shrink-0 opacity-85" />
                  </button>
                  {isInAppBrowser && (
                    <div
                      className="rounded-xl px-3 py-2 text-[11px] leading-relaxed flex flex-col gap-1.5"
                      style={{
                        backgroundColor: 'rgba(255, 249, 242, 0.78)',
                        border: '1px solid rgba(42, 22, 11, 0.2)',
                        color: '#2A160B',
                      }}
                    >
                      <span className="inline-flex items-start gap-1.5 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#C8560C]" />
                        <span>
                          Ouvert via <strong>{inAppBrowserName || 'un navigateur intégré'}</strong> : ouvrez dans{' '}
                          <strong>{isIOS ? 'Safari' : 'Chrome'}</strong> pour installer.
                        </span>
                      </span>
                      {isAndroid && chromeIntentUrl && (
                        <a
                          href={chromeIntentUrl}
                          className="inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-[#C8560C] text-white font-semibold"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Ouvrir dans Chrome</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}
              <p className="text-xs font-medium text-[#3F2312]">
                11 pays d’Afrique · 2 Go offerts · 0 % commission créateurs
              </p>
              <p className="hidden lg:block text-xs font-semibold tracking-wide text-[#2A160B]">
                Streaming Plate-forme monétisé - 2027 FAMYSLabel
              </p>
            </div>
          </section>

          {/* Auth Column */}
          <section className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center bg-[#FFF9F2] text-[#2D1A0E]">
            {error && (
              <div
                role="alert"
                className="mb-5 rounded-xl px-4 py-3 text-xs sm:text-sm leading-relaxed"
                style={{
                  backgroundColor: '#FDECE8',
                  border: '1px solid #E8A798',
                  color: '#842415',
                }}
              >
                {error}
              </div>
            )}

            {infoMessage && (
              <div
                role="status"
                className="mb-5 rounded-xl px-4 py-3 text-xs sm:text-sm leading-relaxed"
                style={{
                  backgroundColor: '#FFF0DD',
                  border: '1px solid #DFB07E',
                  color: '#633716',
                }}
              >
                {infoMessage}
              </div>
            )}

            {showVerificationScreen ? (
              <div className="space-y-5">
                <div className="flex items-start gap-3">
                  <MailCheck className="w-6 h-6 text-[#C8560C] shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <h2 className="font-display text-xl font-bold text-[#2D1A0E]">
                      Vérifiez votre adresse email
                    </h2>
                    <p className="text-sm text-[#5C3D28]">
                      Un lien de confirmation a été envoyé à{' '}
                      <strong className="text-[#2D1A0E]">{firebaseUser?.email}</strong>. Confirmez-le pour ouvrir l’accueil.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      const ok = await refreshVerificationStatus();
                      setBusy(false);
                      if (!ok) setError('Adresse non encore vérifiée. Ouvrez votre boîte mail et réessayez.');
                    }}
                    className="flex-1 min-h-[46px] px-5 rounded-xl text-sm font-semibold text-white transition-colors"
                    style={{ backgroundColor: '#C8560C' }}
                  >
                    J’ai confirmé
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      await resendVerificationEmail();
                      setInfoMessage('Nouveau lien de confirmation envoyé.');
                    }}
                    className="min-h-[46px] px-5 rounded-xl text-sm font-semibold transition-colors"
                    style={{
                      border: '1px solid #CFA987',
                      color: '#4E2F1A',
                      backgroundColor: '#FFFDF9',
                    }}
                  >
                    Renvoyer
                  </button>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={async () => {
                    setPendingVerification(false);
                    await logoutSlot(1);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7A5134] hover:text-[#2D1A0E] min-h-[40px]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Changer de compte</span>
                </button>
              </div>
            ) : needsProfileCompletion && firebaseUser ? (
              <form onSubmit={handleCompleteProfile} className="space-y-4">
                <div className="space-y-1">
                  <h2 className="font-display text-2xl font-bold text-[#2D1A0E]">
                    Finalisez votre inscription
                  </h2>
                  <p className="text-xs sm:text-sm text-[#6B472E]">
                    Compte connecté : <strong className="text-[#2D1A0E]">{firebaseUser.email || 'iCloud / Facebook'}</strong>
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#563722] mb-1">
                      Prénom *
                    </label>
                    <input
                      type="text"
                      required
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl px-3.5 py-2 text-sm bg-[#FFFDF9] text-[#2D1A0E] focus:outline-none focus:ring-2 focus:ring-[#E57A2E]"
                      style={{ border: '1px solid #D9B89A' }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#563722] mb-1">
                      Nom *
                    </label>
                    <input
                      type="text"
                      required
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl px-3.5 py-2 text-sm bg-[#FFFDF9] text-[#2D1A0E] focus:outline-none focus:ring-2 focus:ring-[#E57A2E]"
                      style={{ border: '1px solid #D9B89A' }}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#563722] mb-1">
                      Date de naissance *
                    </label>
                    <input
                      type="date"
                      required
                      value={birthDate}
                      onChange={(e) => setBirthDate(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl px-3.5 py-2 text-sm bg-[#FFFDF9] text-[#2D1A0E] focus:outline-none focus:ring-2 focus:ring-[#E57A2E]"
                      style={{ border: '1px solid #D9B89A' }}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#563722] mb-1">
                      Pays (Afrique de l’Ouest) *
                    </label>
                    <select
                      value={country}
                      onChange={(e) => setCountry(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl px-3.5 py-2 text-sm bg-[#FFFDF9] text-[#2D1A0E] focus:outline-none focus:ring-2 focus:ring-[#E57A2E]"
                      style={{ border: '1px solid #D9B89A' }}
                    >
                      {WEST_AFRICA_COUNTRIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <label className="flex items-start gap-2.5 text-xs text-[#5C3D28] cursor-pointer py-1">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 w-4 h-4 accent-[#C8560C]"
                  />
                  <span>
                    J’accepte les Conditions d’Utilisation et la Charte officielle de {appName}.
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[48px] rounded-xl text-sm font-bold text-white transition-opacity hover:opacity-95 disabled:opacity-60"
                  style={{ background: 'linear-gradient(90deg, #D96414 0%, #9E623A 100%)' }}
                >
                  {busy ? 'Enregistrement...' : 'Entrer sur Pyramide'}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => logoutSlot(1)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7A5134] hover:text-[#2D1A0E] min-h-[40px]"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Utiliser un autre compte</span>
                </button>
              </form>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl font-bold tracking-tight text-[#2D1A0E]">
                      {mode === 'register' ? 'Créer votre compte' : 'Connexion'}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#6B472E]">
                      Accès obligatoire avant d’entrer sur la page d’accueil.
                    </p>
                  </div>

                  {/* Interactive mode toggle */}
                  <div
                    className="inline-flex items-center gap-1 p-1 rounded-xl"
                    style={{ backgroundColor: '#F3E2CF' }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setError(null);
                        setInfoMessage(null);
                      }}
                      className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        mode === 'register'
                          ? 'bg-[#FFFDF9] text-[#2D1A0E] shadow-sm'
                          : 'text-[#6B472E] hover:text-[#2D1A0E]'
                      }`}
                    >
                      Inscription
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                        setInfoMessage(null);
                      }}
                      className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        mode === 'login'
                          ? 'bg-[#FFFDF9] text-[#2D1A0E] shadow-sm'
                          : 'text-[#6B472E] hover:text-[#2D1A0E]'
                      }`}
                    >
                      Connexion
                    </button>
                  </div>
                </div>

                {/* Email Registration / Login Form */}
                <form onSubmit={handleEmailSubmit} className="space-y-3">
                  {mode === 'register' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        placeholder="Prénom *"
                        aria-label="Prénom"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl px-3.5 py-2 text-sm bg-[#FFFDF9] text-[#2D1A0E] placeholder:text-[#9C785B] focus:outline-none focus:ring-2 focus:ring-[#E57A2E]"
                        style={{ border: '1px solid #D9B89A' }}
                      />
                      <input
                        type="text"
                        required
                        placeholder="Nom *"
                        aria-label="Nom"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        className="w-full min-h-[44px] rounded-xl px-3.5 py-2 text-sm bg-[#FFFDF9] text-[#2D1A0E] placeholder:text-[#9C785B] focus:outline-none focus:ring-2 focus:ring-[#E57A2E]"
                        style={{ border: '1px solid #D9B89A' }}
                      />
                    </div>
                  )}

                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#9C6C46] pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      placeholder="Adresse email *"
                      aria-label="Adresse email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl pl-10 pr-3.5 py-2 text-sm bg-[#FFFDF9] text-[#2D1A0E] placeholder:text-[#9C785B] focus:outline-none focus:ring-2 focus:ring-[#E57A2E]"
                      style={{ border: '1px solid #D9B89A' }}
                    />
                  </div>

                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                      placeholder={mode === 'register' ? 'Mot de passe (6 caractères min.) *' : 'Mot de passe *'}
                      aria-label="Mot de passe"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl pl-3.5 pr-11 py-2 text-sm bg-[#FFFDF9] text-[#2D1A0E] placeholder:text-[#9C785B] focus:outline-none focus:ring-2 focus:ring-[#E57A2E]"
                      style={{ border: '1px solid #D9B89A' }}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center absolute right-0 top-0 text-[#8A6142] hover:text-[#2D1A0E]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  {mode === 'register' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-medium text-[#6B472E] mb-1">
                            Date de naissance *
                          </label>
                          <input
                            type="date"
                            required
                            value={birthDate}
                            onChange={(e) => setBirthDate(e.target.value)}
                            className="w-full min-h-[44px] rounded-xl px-3.5 py-2 text-sm bg-[#FFFDF9] text-[#2D1A0E] focus:outline-none focus:ring-2 focus:ring-[#E57A2E]"
                            style={{ border: '1px solid #D9B89A' }}
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-[#6B472E] mb-1">
                            Pays *
                          </label>
                          <select
                            value={country}
                            onChange={(e) => setCountry(e.target.value)}
                            className="w-full min-h-[44px] rounded-xl px-3.5 py-2 text-sm bg-[#FFFDF9] text-[#2D1A0E] focus:outline-none focus:ring-2 focus:ring-[#E57A2E]"
                            style={{ border: '1px solid #D9B89A' }}
                          >
                            {WEST_AFRICA_COUNTRIES.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <label className="flex items-start gap-2.5 text-xs text-[#5C3D28] cursor-pointer pt-0.5">
                        <input
                          type="checkbox"
                          checked={acceptedTerms}
                          onChange={(e) => setAcceptedTerms(e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-[#C8560C]"
                        />
                        <span>
                          J’accepte les Conditions d’Utilisation et la Charte de {appName}.
                        </span>
                      </label>
                    </>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full min-h-[48px] rounded-xl text-sm font-bold text-white shadow-sm transition-opacity hover:opacity-95 disabled:opacity-60"
                    style={{ background: 'linear-gradient(90deg, #D96414 0%, #9E623A 100%)' }}
                  >
                    {busy
                      ? 'Validation en cours...'
                      : mode === 'register'
                      ? 'S’inscrire par email'
                      : 'Se connecter par email'}
                  </button>
                </form>

                {/* Divider */}
                <div className="flex items-center gap-3 text-xs text-[#7D5A3E]">
                  <span className="flex-1 h-px bg-[#E3C8AE]" />
                  <span className="whitespace-nowrap">Ou continuer avec</span>
                  <span className="flex-1 h-px bg-[#E3C8AE]" />
                </div>

                {/* Facebook, Instagram, iCloud Buttons */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSocialSignIn('facebook')}
                    className="min-h-[46px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors hover:bg-[#FFF0DF] disabled:opacity-60"
                    style={{
                      backgroundColor: '#FFFDF9',
                      border: '1px solid #D9B89A',
                      color: '#2D1A0E',
                    }}
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#1877F2"
                        d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.025 1.792-4.697 4.533-4.697 1.312 0 2.686.236 2.686.236v2.97h-1.513c-1.491 0-1.956.93-1.956 1.886v2.267h3.328l-.532 3.49h-2.796V24C19.612 23.094 24 18.1 24 12.073Z"
                      />
                    </svg>
                    <span>Facebook</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleInstagramNotice}
                    className="min-h-[46px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors hover:bg-[#FFF0DF] disabled:opacity-60"
                    style={{
                      backgroundColor: '#FFFDF9',
                      border: '1px solid #D9B89A',
                      color: '#2D1A0E',
                    }}
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <defs>
                        <linearGradient id="igGateGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                          <stop offset="0%" stopColor="#F58529" />
                          <stop offset="50%" stopColor="#DD2A7B" />
                          <stop offset="100%" stopColor="#8134AF" />
                        </linearGradient>
                      </defs>
                      <path
                        fill="url(#igGateGrad)"
                        d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069ZM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98C8.333 23.986 8.741 24 12 24c3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.668.014 15.259 0 12 0Zm0 5.838a6.162 6.162 0 1 0 0 12.324 6.162 6.162 0 0 0 0-12.324ZM12 16a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm6.406-11.845a1.44 1.44 0 1 0 0 2.881 1.44 1.44 0 0 0 0-2.881Z"
                      />
                    </svg>
                    <span>Instagram</span>
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSocialSignIn('icloud')}
                    className="min-h-[46px] px-3 rounded-xl flex items-center justify-center gap-2 text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-opacity hover:opacity-90 disabled:opacity-60"
                    style={{
                      backgroundColor: '#2A1A10',
                      color: '#FFF9F2',
                    }}
                  >
                    <svg className="w-4 h-4 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01ZM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z" />
                    </svg>
                    <span>iCloud</span>
                  </button>
                </div>

                {/* Quiet Google fallback for instant access & super admin */}
                <div className="text-center pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleSocialSignIn('google')}
                    className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3 text-xs font-medium text-[#6B472E] hover:text-[#2D1A0E] underline underline-offset-4 decoration-[#D4B08E] transition-colors"
                  >
                    <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                    </svg>
                    <span>Continuer avec Google (accès rapide)</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Bottom brand tagline */}
      <footer className="w-full px-4 py-4 text-center">
        <p className="text-xs sm:text-sm font-semibold tracking-wide text-[#4A2D1A]">
          C&apos;est sur Pyramide qu&apos;on voit les vrais fans
        </p>
      </footer>

      <InstallGuideModal
        open={showInstallGuide}
        isIOS={isIOS}
        onClose={() => setShowInstallGuide(false)}
      />
    </div>
  );
};
