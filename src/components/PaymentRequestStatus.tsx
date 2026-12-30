import React from 'react';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck } from 'lucide-react';

export type PaymentRequestPhase = 'idle' | 'processing' | 'success' | 'error';

export interface PaymentRequestFeedback {
  phase: PaymentRequestPhase;
  message?: string;
  referenceCode?: string;
  integritySeal?: string;
  deduplicated?: boolean;
  elapsedMs?: number;
  externalCheckoutUrl?: string;
  gatewayMode?: 'live' | 'official_pending_keys';
}

interface PaymentRequestStatusProps {
  feedback: PaymentRequestFeedback;
  className?: string;
}

export const PaymentRequestStatus: React.FC<PaymentRequestStatusProps> = ({
  feedback,
  className = '',
}) => {
  if (feedback.phase === 'idle') return null;

  if (feedback.phase === 'processing') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={`mt-2.5 rounded-xl border border-[#FF6600]/40 bg-[#FF6600]/10 dark:bg-[#FF6600]/15 px-3.5 py-2.5 flex items-start gap-2.5 text-xs ${className}`}
      >
        <Loader2 className="w-4 h-4 text-[#FF6600] animate-spin shrink-0 mt-0.5" />
        <div className="min-w-0 space-y-0.5">
          <p className="font-semibold text-stone-900 dark:text-stone-100">
            {feedback.message || 'Traitement sécurisé et signature en cours...'}
          </p>
          <p className="text-[11px] text-stone-600 dark:text-stone-300">
            Ne validez pas une deuxième fois : protection anti-double paiement active.
          </p>
        </div>
      </div>
    );
  }

  if (feedback.phase === 'success') {
    const shortSeal =
      feedback.integritySeal && feedback.integritySeal.length > 22
        ? `${feedback.integritySeal.slice(0, 22)}…`
        : feedback.integritySeal;
    const safeExternalUrl =
      typeof feedback.externalCheckoutUrl === 'string' &&
      feedback.externalCheckoutUrl.startsWith('https://')
        ? feedback.externalCheckoutUrl
        : undefined;
    return (
      <div
        role="status"
        aria-live="polite"
        className={`mt-2.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-2.5 space-y-1.5 text-xs ${className}`}
      >
        <div className="flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="font-semibold text-emerald-900 dark:text-emerald-200">
              {feedback.deduplicated
                ? 'Requête déjà traitée (double paiement évité)'
                : safeExternalUrl
                  ? 'Transaction réelle initialisée (API clé / CinetPay / Flutterwave) — finalisez la validation'
                  : 'Opération enregistrée et signée'}
            </p>
            {feedback.message && (
              <p className="text-[11px] text-emerald-800/90 dark:text-emerald-200/90 leading-relaxed">
                {feedback.message}
              </p>
            )}
          </div>
        </div>
        {safeExternalUrl && (
          <a
            href={safeExternalUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center w-full mt-1 py-2 px-3 rounded-lg bg-[#FF6600] text-white text-xs font-bold hover:bg-[#e55c00]"
          >
            Ouvrir la passerelle de paiement sécurisée
          </a>
        )}
        {!safeExternalUrl && feedback.gatewayMode === 'official_pending_keys' && (
          <p className="text-[10px] text-amber-800 dark:text-amber-200 bg-amber-100/80 dark:bg-amber-950/60 border border-amber-300/70 dark:border-amber-800 rounded-lg px-2.5 py-1.5 leading-snug">
            Mode réel activé — en attente des clés marchandes serveur (<span className="font-mono">API_CLE_*</span>, <span className="font-mono">CINETPAY_*</span> ou <span className="font-mono">FLUTTERWAVE_*</span>) pour le débit réel et le prélèvement transparent des frais d’institution.
          </p>
        )}
        {(feedback.referenceCode || shortSeal) && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 border-t border-emerald-200/80 dark:border-emerald-900/70 text-[10px] font-mono text-emerald-800 dark:text-emerald-300">
            {feedback.referenceCode && <span>Réf : {feedback.referenceCode}</span>}
            {shortSeal && (
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3 h-3 shrink-0" />
                {shortSeal}
              </span>
            )}
            {typeof feedback.elapsedMs === 'number' && (
              <span>{feedback.elapsedMs} ms</span>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      role="alert"
      className={`mt-2.5 rounded-xl border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 flex items-start gap-2 text-xs ${className}`}
    >
      <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
      <div className="min-w-0 space-y-0.5">
        <p className="font-semibold text-red-800 dark:text-red-300">
          Échec de l’opération
        </p>
        <p className="text-[11px] text-red-700 dark:text-red-300/90">
          {feedback.message || 'Une erreur est survenue. Aucun double paiement n’a été enregistré.'}
        </p>
      </div>
    </div>
  );
};
