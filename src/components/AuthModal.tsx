import React, { useEffect, useState } from 'react';
import { X, MailCheck, LogOut, UserCheck, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MASTER_ADMIN_EMAIL, MAX_DEVICE_ACCOUNTS, WORLD_COUNTRIES } from '../shared/pyramideLogic';
import { PyramideLogo } from './PyramideLogo';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
}

export const AuthModal: React.FC<AuthModalProps> = ({ open, onClose }) => {
  const {
    firebaseUser,
    userProfile,
    privateInfo,
    needsProfileCompletion,
    platformConfig,
    logoutSlot,
    signInWithGoogle,
    signInWithApple,
    completeUserProfile,
    refreshVerificationStatus,
    resendVerificationEmail,
  } = useAuth();

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [country, setCountry] = useState("Côte d'Ivoire");
  const [photoUrl, setPhotoUrl] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingVerification, setPendingVerification] = useState(false);

  useEffect(() => {
    if (open) {
      setError(null);
      setInfoMessage(null);
      setPendingVerification(false);
      if (firebaseUser?.displayName && needsProfileCompletion) {
        const parts = firebaseUser.displayName.trim().split(/\s+/);
        setFirstName(parts[0] || '');
        setLastName(parts.slice(1).join(' ') || '');
      }
    }
  }, [open, firebaseUser, needsProfileCompletion]);

  if (!open) return null;

  const handleGoogleOrGmailSignIn = async (label: 'Google' | 'Gmail') => {
    setError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      await signInWithGoogle(1);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : `Erreur lors de la connexion ${label}.`;
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleIcloudSignIn = async () => {
    setError(null);
    setInfoMessage(null);
    setBusy(true);
    try {
      await signInWithApple();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('operation-not-allowed') || msg.includes('unauthorized-domain')) {
        setError(
          'Le fournisseur iCloud (Apple) doit être activé dans Firebase Console (Authentication > Sign-in method > Apple), ou connectez-vous directement avec votre compte Google / Gmail.'
        );
      } else if (msg.includes('popup-closed-by-user')) {
        setError('Connexion iCloud annulée.');
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!firstName.trim() || !lastName.trim() || !birthDate) {
      setError('Nom, prénom et date de naissance sont obligatoires.');
      return;
    }
    if (!acceptedTerms) {
      setError("Veuillez accepter les Conditions d'Utilisation et la Charte.");
      return;
    }
    setBusy(true);
    try {
      await completeUserProfile({
        firstName,
        lastName,
        birthDate,
        addressId: firebaseUser?.email || '',
        country,
        acceptedTerms,
        photoUrl: photoUrl || firebaseUser?.photoURL || '',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la sauvegarde du profil.');
    } finally {
      setBusy(false);
    }
  };

  const showVerificationScreen =
    pendingVerification ||
    (platformConfig.preLaunchMode === false && Boolean(firebaseUser && !firebaseUser.emailVerified));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="w-full max-w-md rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 sm:p-8 shadow-2xl my-auto">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-3">
            <PyramideLogo
              size={38}
              logoUrl={platformConfig.logoUrl}
              primaryColor={platformConfig.primaryColor}
              secondaryColor={platformConfig.secondaryColor}
              appName={platformConfig.appName}
            />
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100">
                {showVerificationScreen
                  ? 'Vérification requise'
                  : needsProfileCompletion
                  ? 'Finaliser votre profil Pyramide'
                  : firebaseUser
                  ? 'Compte actif sur cet appareil'
                  : 'Créer / Connecter un compte'}
              </h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                Limite stricte : {MAX_DEVICE_ACCOUNTS} seul compte & 1 seule Page par appareil
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs sm:text-sm text-red-700 dark:text-red-300">
            {error}
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs sm:text-sm text-amber-800 dark:text-amber-200">
            {infoMessage}
          </div>
        )}

        {showVerificationScreen ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-stone-200 dark:border-stone-800 p-4 bg-stone-50 dark:bg-stone-950">
              <MailCheck className="w-5 h-5 text-[#FF6600] shrink-0 mt-0.5" />
              <div className="text-sm text-stone-700 dark:text-stone-300">
                Votre compte ({firebaseUser?.email}) nécessite une confirmation par e-mail pour activer la synchronisation cloud.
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
                  if (ok) onClose();
                  else setError('Adresse non encore vérifiée.');
                }}
                className="flex-1 py-2.5 px-4 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00]"
              >
                J’ai confirmé
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  await resendVerificationEmail();
                  setInfoMessage('Nouveau lien envoyé.');
                }}
                className="py-2.5 px-4 rounded-xl border border-stone-300 dark:border-stone-700 text-sm font-medium text-stone-700 dark:text-stone-200"
              >
                Renvoyer
              </button>
            </div>
          </div>
        ) : needsProfileCompletion && firebaseUser ? (
          <form onSubmit={handleCompleteProfile} className="space-y-4">
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 px-3.5 py-2.5 text-xs text-stone-600 dark:text-stone-300">
              Compte vérifié : <strong className="text-stone-900 dark:text-stone-100">{firebaseUser.email || 'iCloud / Apple'}</strong>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Nom *
                </label>
                <input
                  type="text"
                  required
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Prénom *
                </label>
                <input
                  type="text"
                  required
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Date de naissance (privée) *
                </label>
                <input
                  type="date"
                  required
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  Pays *
                </label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 px-3 py-2 text-sm"
                >
                  {WORLD_COUNTRIES.filter((c) => c !== 'Tous les pays').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {platformConfig.termsText && (
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-3 text-[11px] text-stone-600 dark:text-stone-300 max-h-24 overflow-y-auto whitespace-pre-line">
                {platformConfig.termsText}
              </div>
            )}
            <label className="flex items-start gap-2.5 text-xs text-stone-600 dark:text-stone-300 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 accent-[#FF6600]"
              />
              <span>
                J’accepte les Conditions d’Utilisation et la Charte officielle de {platformConfig.appName || 'Pyramide'}.
              </span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-xl bg-[#FF6600] text-white text-sm font-semibold hover:bg-[#e55c00] transition-colors"
            >
              {busy ? 'Enregistrement...' : 'Activer mon compte Pyramide (2 Go offerts)'}
            </button>
          </form>
        ) : firebaseUser ? (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#FF6600]/40 bg-orange-50/60 dark:bg-stone-950 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#FF6600]">
                  <UserCheck className="w-4 h-4" />
                  <span>1 / 1 compte connecté sur cet appareil</span>
                </span>
              </div>
              <div className="flex items-center gap-3">
                {userProfile?.photoUrl || firebaseUser.photoURL ? (
                  <img
                    src={userProfile?.photoUrl || firebaseUser.photoURL || ''}
                    alt={userProfile?.displayName || 'Profil'}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-xl object-cover border border-[#FF6600]"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-xl bg-[#FF6600] text-white font-bold flex items-center justify-center">
                    {(userProfile?.displayName || firebaseUser.email || 'P').slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                    {userProfile?.displayName || firebaseUser.displayName || 'Utilisateur Pyramide'}
                  </p>
                  <p className="text-xs text-stone-500 truncate">
                    {privateInfo?.addressId || firebaseUser.email || 'Compte iCloud'}
                  </p>
                </div>
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Conformément à la sécurité Pyramide, un seul compte utilisateur et une seule Page peuvent être associés à cet appareil à la fois.
              </p>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                await logoutSlot(1);
                setBusy(false);
                setInfoMessage('Compte déconnecté. Vous pouvez maintenant vous reconnecter via Email, Facebook, iCloud ou Google.');
              }}
              className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-red-300 dark:border-red-900 text-red-600 dark:text-red-400 text-sm font-semibold hover:bg-red-50 dark:hover:bg-red-950/30 transition-colors"
            >
              <LogOut className="w-4 h-4" />
              <span>Se déconnecter de cet appareil</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-3.5 text-xs text-stone-600 dark:text-stone-300 space-y-1">
              <p className="font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#FF6600]" />
                <span>Création &amp; connexion sécurisée uniquement via :</span>
              </p>
              <p className="text-[11px] text-stone-500">
                Google, Gmail ou iCloud · 1 seul compte utilisateur et 1 seule Page par appareil.
              </p>
              <p className="text-[11px] font-medium text-[#FF6600]">
                Accès Afrique · Orange Money, MTN MoMo, Moov Money &amp; Wave.
              </p>
            </div>

            <div className="space-y-2.5">
              {/* Google */}
              <button
                type="button"
                disabled={busy}
                onClick={() => handleGoogleOrGmailSignIn('Google')}
                className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 hover:border-[#4285F4] hover:bg-stone-50 dark:hover:bg-stone-800 text-sm font-bold text-stone-900 dark:text-stone-100 transition-colors"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                </svg>
                <span>Continuer avec Google</span>
              </button>

              {/* Gmail */}
              <button
                type="button"
                disabled={busy}
                onClick={() => handleGoogleOrGmailSignIn('Gmail')}
                className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-950 hover:border-[#EA4335] hover:bg-stone-50 dark:hover:bg-stone-800 text-sm font-bold text-stone-900 dark:text-stone-100 transition-colors"
              >
                <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M2 6v12a2 2 0 0 0 2 2h3V11.2L2 7.4V6Z" />
                  <path fill="#34A853" d="M22 6v12a2 2 0 0 1-2 2h-3v-8.8L22 7.4V6Z" />
                  <path fill="#FBBC04" d="M17 11.2V20H17V11.2l5-3.8V6a2 2 0 0 0-3.2-1.6L17 5.75l5 1.65-5 3.8Z" opacity="0.9" />
                  <path fill="#EA4335" d="M12 13.5 5.2 8.4 2 6a2 2 0 0 1 3.2-1.6L12 9.5l6.8-5.1A2 2 0 0 1 22 6l-3.2 2.4L12 13.5Z" />
                  <path fill="#C5221F" d="M2 6a2 2 0 0 1 3.2-1.6L7 5.75v5.45L2 7.4V6Z" />
                </svg>
                <span>Continuer avec Gmail</span>
              </button>

              {/* iCloud / Apple */}
              <button
                type="button"
                disabled={busy}
                onClick={handleIcloudSignIn}
                className="w-full flex items-center justify-center gap-3 py-3 px-4 rounded-xl border border-stone-800 dark:border-stone-200 bg-stone-950 dark:bg-white hover:opacity-90 text-sm font-bold text-white dark:text-stone-950 transition-opacity"
              >
                <svg className="w-5 h-5 shrink-0 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01ZM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25Z" />
                </svg>
                <span>Continuer avec iCloud (Apple)</span>
              </button>
            </div>

            <p className="pt-1 text-[11px] text-center text-stone-500">
              2 Go gratuits inclus · Accès PY bLOOd réservé au compte maître ({MASTER_ADMIN_EMAIL}).
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
