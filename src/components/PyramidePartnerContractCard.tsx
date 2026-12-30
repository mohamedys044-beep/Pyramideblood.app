import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  CreditCard,
  FileSignature,
  Handshake,
  ShieldCheck,
  ShieldOff,
  TrendingUp,
  VolumeX,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { PYRAMIDE_PARTNER_FEE_PERCENT } from '../shared/pyramideLogic';
import type { ArtistLegalContract, ArtistPage } from '../types/pyramide';

interface PyramidePartnerContractCardProps {
  artist: ArtistPage;
  contract: ArtistLegalContract | null;
  ownerUid: string;
  onUpdated: () => Promise<void> | void;
}

export const PyramidePartnerContractCard: React.FC<PyramidePartnerContractCardProps> = ({
  artist,
  contract,
  ownerUid,
  onUpdated,
}) => {
  const isActive = Boolean(artist.pyramidePartnerActive);
  const [signature, setSignature] = useState(artist.pyramidePartnerSignature || '');
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const syncContractDoc = async (payload: Record<string, unknown>) => {
    if (!contract) return;
    try {
      await setDoc(
        doc(db, 'artistPages', artist.id, 'legal', 'contract'),
        {
          ...contract,
          artistId: artist.id,
          ownerId: ownerUid,
          artistSharePercent: artist.artistSharePercent,
          prodSharePercent: artist.productionSharePercent,
          ...payload,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch {
      // Non-blocking secondary contract mirror
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    const cleanSig = signature.trim();
    if (!accepted) {
      setErrorMsg('Veuillez cocher votre accord pour activer le partenariat facultatif de 10%.');
      return;
    }
    if (cleanSig.length < 3) {
      setErrorMsg('Veuillez saisir votre nom complet ou nom de scène pour signer ce contrat.');
      return;
    }

    const nowIso = new Date().toISOString();
    const oneYearLater = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const expiresAt =
      artist.subscriptionExpiresAt && Date.parse(artist.subscriptionExpiresAt) > Date.parse(oneYearLater)
        ? artist.subscriptionExpiresAt
        : oneYearLater;

    setBusy(true);
    try {
      await updateDoc(doc(db, 'artistPages', artist.id), {
        pyramidePartnerActive: true,
        pyramideFeePercent: PYRAMIDE_PARTNER_FEE_PERCENT,
        pyramidePartnerAcceptedAt: nowIso,
        pyramidePartnerSignature: cleanSig,
        pyramideBoostEnabled: true,
        pyramideFreeSubscription: true,
        pyramideSubscribersAdFree: true,
        subscriptionIsFreePartner: true,
        subscriptionPlan: '12m',
        subscriptionExpiresAt: expiresAt,
        updatedAt: serverTimestamp(),
      });
      await syncContractDoc({
        pyramidePartnerActive: true,
        pyramideFeePercent: PYRAMIDE_PARTNER_FEE_PERCENT,
        pyramidePartnerAcceptedAt: nowIso,
        pyramidePartnerSignature: cleanSig,
      });
      setStatusMsg(
        'Partenariat Pyramide activé (10%) : Boost de visibilité, abonnement gratuit 12 mois et suppression du Pass Pub pour vos abonnés.'
      );
      setAccepted(false);
      await onUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible d'activer le contrat de partenariat pour le moment."
      );
    } finally {
      setBusy(false);
    }
  };

  const handleDeactivate = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setBusy(true);
    try {
      await updateDoc(doc(db, 'artistPages', artist.id), {
        pyramidePartnerActive: false,
        pyramideFeePercent: 0,
        pyramideBoostEnabled: false,
        pyramideFreeSubscription: false,
        pyramideSubscribersAdFree: false,
        subscriptionIsFreePartner: false,
        updatedAt: serverTimestamp(),
      });
      await syncContractDoc({
        pyramidePartnerActive: false,
        pyramideFeePercent: 0,
      });
      setConfirmCancel(false);
      setStatusMsg(
        'Contrat de partenariat résilié : votre page repasse à 0% de frais Pyramide (vous conservez votre indépendance).'
      );
      await onUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossible de résilier le contrat de partenariat pour le moment.'
      );
    } finally {
      setBusy(false);
    }
  };

  const acceptedDateLabel = artist.pyramidePartnerAcceptedAt
    ? new Date(artist.pyramidePartnerAcceptedAt).toLocaleDateString('fr-FR')
    : '';

  return (
    <section
      aria-label="Contrat facultatif de partenariat avec la structure Pyramide"
      className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isActive
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
            }`}
          >
            <Handshake className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                Contrat de partenariat avec la structure Pyramide
              </h3>
              <span className="inline-flex items-center rounded-full border border-stone-300 dark:border-stone-700 bg-stone-100 dark:bg-stone-800 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-stone-700 dark:text-stone-300">
                Facultatif · Non obligatoire
              </span>
            </div>
            <p className="text-xs text-stone-500 dark:text-stone-400 mt-1 max-w-2xl">
              Vous êtes libre de travailler seul (<strong>0% de frais Pyramide</strong>) ou de collaborer avec la structure Pyramide moyennant{' '}
              <strong className="text-stone-800 dark:text-stone-200">
                {PYRAMIDE_PARTNER_FEE_PERCENT}% de frais Pyramide sur vos ventes
              </strong>{' '}
              en échange des 3 avantages ci-dessous.
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold shrink-0 ${
            isActive
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'bg-stone-100 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
          }`}
        >
          {isActive ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Actif · 10% Pyramide</span>
            </>
          ) : (
            <>
              <ShieldOff className="w-3.5 h-3.5" />
              <span>Non actif · 0% Pyramide</span>
            </>
          )}
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-stone-900 dark:text-stone-100">
            <TrendingUp className="w-4 h-4 text-[#FF6600] shrink-0" />
            <span>Boost de visibilité</span>
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Mise en avant prioritaire de vos œuvres et badge Partenaire dans la Boutique et les classements.
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-stone-900 dark:text-stone-100">
            <CreditCard className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>Abonnement gratuit</span>
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Votre abonnement de Page Artiste est offert (0 FCFA) tant que le contrat partenaire reste actif.
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-bold text-stone-900 dark:text-stone-100">
            <VolumeX className="w-4 h-4 text-amber-500 shrink-0" />
            <span>Sans Pass Pub pour vos abonnés</span>
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Les auditeurs abonnés à votre page écoutent vos extraits et morceaux sans coupure publicitaire Pass Pub.
          </p>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/30 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-emerald-300 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-700 dark:text-emerald-300">
          {statusMsg}
        </div>
      )}

      {isActive ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="space-y-0.5">
              <p className="font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4" />
                <span>Partenariat structure Pyramide signé et actif</span>
              </p>
              <p className="text-[11px] text-stone-600 dark:text-stone-400">
                Signataire : <strong>{artist.pyramidePartnerSignature || artist.stageName}</strong>
                {acceptedDateLabel ? ` · Signé le ${acceptedDateLabel}` : ''} · Frais Pyramide appliqués :{' '}
                <strong className="font-mono">{artist.pyramideFeePercent || PYRAMIDE_PARTNER_FEE_PERCENT}%</strong>
              </p>
            </div>

            {!confirmCancel ? (
              <button
                type="button"
                onClick={() => setConfirmCancel(true)}
                className="px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs font-semibold text-stone-700 dark:text-stone-300 hover:border-red-500 hover:text-red-600 transition-colors"
              >
                Résilier ce contrat (0% frais)
              </button>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmCancel(false)}
                  className="px-3 py-1.5 rounded-xl border border-stone-300 dark:border-stone-700 text-xs"
                >
                  Conserver
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDeactivate()}
                  className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-60"
                >
                  {busy ? 'Résiliation...' : 'Confirmer la résiliation'}
                </button>
              </div>
            )}
          </div>
          <p className="text-[11px] text-stone-500 dark:text-stone-400">
            Répartition sur chaque vente partenaire : <strong>10% structure Pyramide</strong>, puis les{' '}
            <strong>90% restants</strong> sont répartis selon votre contrat ({artist.artistSharePercent}% Artiste /{' '}
            {artist.productionSharePercent}% Ayants droit &amp; Prod, -1,5% frais d’agrégation chez la production).
          </p>
        </div>
      ) : (
        <form onSubmit={handleActivate} className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-950 p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <label className="block text-[11px] font-medium text-stone-600 dark:text-stone-400 mb-1">
                Signature électronique (Nom complet ou nom de scène)
              </label>
              <input
                type="text"
                value={signature}
                onChange={(e) => setSignature(e.target.value)}
                placeholder={`Ex : ${artist.stageName}`}
                className="w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-3 py-2 text-sm"
              />
            </div>
            <label className="flex items-start gap-2.5 text-xs text-stone-700 dark:text-stone-300 cursor-pointer pb-1">
              <input
                type="checkbox"
                checked={accepted}
                onChange={(e) => setAccepted(e.target.checked)}
                className="mt-0.5 accent-[#FF6600]"
              />
              <span>
                J’accepte librement les <strong>10% de frais Pyramide</strong> sur mes ventes en retour du Boost, de l’abonnement gratuit et du sans Pass Pub pour mes abonnés.
              </span>
            </label>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-stone-500">
              Non obligatoire : si vous ne signez pas, vous restez à 0% de frais Pyramide.
            </span>
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#FF6600] hover:bg-[#e55c00] text-white text-xs font-semibold disabled:opacity-60 transition-colors"
            >
              <FileSignature className="w-4 h-4" />
              <span>{busy ? 'Activation...' : 'Signer et activer le partenariat (10%)'}</span>
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
