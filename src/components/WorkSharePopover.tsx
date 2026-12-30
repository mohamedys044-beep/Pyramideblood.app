import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, MessageCircle, Share2, X } from 'lucide-react';
import {
  buildWhatsAppShareUrl,
  buildWorkShareMessage,
  buildWorkShareUrl,
  type ShareableWorkSummary,
} from '../shared/workShare';
import { useToast } from '../context/ToastContext';

interface WorkSharePopoverProps {
  work: ShareableWorkSummary;
  formattedPrice: string;
  appName?: string;
}

function copyTextFallback(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const WorkSharePopover: React.FC<WorkSharePopoverProps> = ({
  work,
  formattedPrice,
  appName = 'Pyramide',
}) => {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const copiedTimerRef = useRef<number | null>(null);

  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://pyramideblood.com';
  const shareUrl = buildWorkShareUrl(origin, work.id);
  const shareMessage = buildWorkShareMessage(work, formattedPrice, shareUrl, appName);
  const whatsappUrl = buildWhatsAppShareUrl(shareMessage);
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (evt: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(evt.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (evt: KeyboardEvent) => {
      if (evt.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const handleCopyLink = async () => {
    let ok = false;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(shareUrl);
        ok = true;
      } catch {
        ok = copyTextFallback(shareUrl);
      }
    } else {
      ok = copyTextFallback(shareUrl);
    }

    if (ok) {
      setCopied(true);
      if (copiedTimerRef.current) window.clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = window.setTimeout(() => setCopied(false), 2200);
      showToast({
        variant: 'success',
        title: 'Lien direct copié',
        description: `Le lien de « ${work.title} » est prêt à être partagé.`,
      });
    } else {
      showToast({
        variant: 'error',
        title: 'Copie impossible',
        description: 'Sélectionnez et copiez le lien affiché manuellement.',
      });
    }
  };

  const handleNativeShare = async () => {
    try {
      await navigator.share({
        title: `${work.title} — ${work.artistName}`,
        text: shareMessage,
        url: shareUrl,
      });
      setOpen(false);
    } catch {
      // L'utilisateur a annulé le partage natif
    }
  };

  return (
    <div ref={wrapperRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Partager « ${work.title} »`}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`inline-flex items-center gap-1 min-h-[36px] px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6600] ${
          open
            ? 'border-[#FF6600] bg-[#FF6600]/10 text-[#FF6600]'
            : 'border-stone-200 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:border-[#FF6600] hover:text-[#FF6600]'
        }`}
      >
        <Share2 className="w-3.5 h-3.5 shrink-0" />
        <span>Partager</span>
      </button>

      {open && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setOpen(false)}
            className="sm:hidden fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px]"
          />
          <div
            role="dialog"
            aria-label={`Options de partage pour ${work.title}`}
            className="fixed inset-x-4 bottom-20 z-50 sm:inset-x-auto sm:absolute sm:right-0 sm:bottom-full sm:mb-2 sm:w-72 rounded-2xl border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900 shadow-2xl p-4 sm:p-3.5 sm:z-30 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-stone-900 dark:text-stone-100 truncate">
                Partager « {work.title} »
              </p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Fermer le menu de partage"
                className="p-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors"
              >
                <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
              </button>
            </div>

            <div className="rounded-xl bg-stone-50 dark:bg-stone-950 border border-stone-200 dark:border-stone-800 px-2.5 py-2 flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                aria-label={`Lien direct de ${work.title}`}
                onFocus={(e) => e.currentTarget.select()}
                className="flex-1 min-w-0 bg-transparent text-[11px] font-mono text-stone-600 dark:text-stone-300 focus:outline-none truncate"
              />
            </div>

            <div className="grid grid-cols-1 gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className={`w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap ${
                  copied
                    ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                    : 'border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-800 text-stone-800 dark:text-stone-100 hover:border-[#FF6600] hover:text-[#FF6600]'
                }`}
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4 shrink-0" />
                    <span>Lien direct copié</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4 shrink-0" />
                    <span>Copier le lien direct</span>
                  </>
                )}
              </button>

              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpen(false)}
                className="w-full min-h-[44px] sm:min-h-[40px] px-3 rounded-xl bg-[#15803D] hover:bg-[#166534] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span>Partager sur WhatsApp</span>
              </a>

              {canNativeShare && (
                <button
                  type="button"
                  onClick={handleNativeShare}
                  className="w-full min-h-[40px] sm:min-h-[38px] px-3 rounded-xl text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800 inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                >
                  <Share2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Autres applications</span>
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
