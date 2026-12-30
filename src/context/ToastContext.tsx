import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { AlertCircle, CheckCircle2, Lock, ShoppingBag, X } from 'lucide-react';

export type ToastVariant = 'purchase' | 'offline_download' | 'success' | 'error';

export interface ToastInput {
  variant?: ToastVariant;
  title: string;
  description?: string;
  meta?: string;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

interface ToastItem extends Required<Pick<ToastInput, 'variant' | 'title'>> {
  id: string;
  description?: string;
  meta?: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastContextValue {
  showToast: (input: ToastInput) => string;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

export const useToast = (): ToastContextValue => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return ctx;
};

const VARIANT_CONFIG: Record<
  ToastVariant,
  {
    icon: React.FC<{ className?: string }>;
    iconWellClass: string;
    label: string;
    labelClass: string;
    borderClass: string;
  }
> = {
  purchase: {
    icon: ShoppingBag,
    iconWellClass: 'bg-[#FF6600]/15 text-[#FF6600]',
    label: 'Achat confirmé',
    labelClass: 'text-[#FF6600]',
    borderClass: 'border-[#FF6600]/35',
  },
  offline_download: {
    icon: Lock,
    iconWellClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    label: 'Disponible hors-ligne',
    labelClass: 'text-emerald-600 dark:text-emerald-400',
    borderClass: 'border-emerald-500/35',
  },
  success: {
    icon: CheckCircle2,
    iconWellClass: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
    label: 'Opération réussie',
    labelClass: 'text-emerald-600 dark:text-emerald-400',
    borderClass: 'border-stone-200 dark:border-stone-800',
  },
  error: {
    icon: AlertCircle,
    iconWellClass: 'bg-red-500/15 text-red-600 dark:text-red-400',
    label: 'Action requise',
    labelClass: 'text-red-600 dark:text-red-400',
    borderClass: 'border-red-300 dark:border-red-900',
  },
};

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Record<string, number>>({});
  const prefersReducedMotion = useReducedMotion();

  const dismissToast = useCallback((id: string) => {
    if (timersRef.current[id]) {
      window.clearTimeout(timersRef.current[id]);
      delete timersRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (input: ToastInput): string => {
      const id = `toast_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const next: ToastItem = {
        id,
        variant: input.variant ?? 'success',
        title: input.title,
        description: input.description,
        meta: input.meta,
        actionLabel: input.actionLabel,
        onAction: input.onAction,
      };
      setToasts((prev) => [...prev.slice(-3), next]);

      const duration = input.durationMs ?? 5500;
      if (duration > 0) {
        timersRef.current[id] = window.setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
      return id;
    },
    [dismissToast]
  );

  useEffect(() => {
    return () => {
      Object.values(timersRef.current).forEach((timerId) => {
        window.clearTimeout(timerId);
      });
      timersRef.current = {};
    };
  }, []);

  return (
    <ToastContext.Provider value={{ showToast, dismissToast }}>
      {children}

      <div
        aria-live="polite"
        aria-atomic="false"
        className="fixed bottom-20 md:bottom-5 right-4 left-4 sm:left-auto sm:w-[400px] z-50 pointer-events-none flex flex-col gap-2.5"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
            const cfg = VARIANT_CONFIG[toast.variant];
            const Icon = cfg.icon;
            return (
              <motion.div
                key={toast.id}
                layout
                initial={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: 20, scale: 0.96 }
                }
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : { opacity: 0, y: 12, scale: 0.96 }
                }
                transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                className={`pointer-events-auto rounded-2xl border ${cfg.borderClass} bg-white/95 dark:bg-stone-900/95 backdrop-blur-md shadow-xl p-4 flex items-start gap-3`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${cfg.iconWellClass}`}
                >
                  <Icon className="w-5 h-5" />
                </div>

                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`text-[11px] font-semibold tracking-wide uppercase ${cfg.labelClass}`}>
                      {cfg.label}
                    </span>
                    <button
                      type="button"
                      onClick={() => dismissToast(toast.id)}
                      aria-label="Fermer la notification"
                      className="p-1 -mr-1 -mt-1 rounded-lg text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 transition-colors"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="text-sm font-bold text-stone-900 dark:text-stone-100 leading-snug">
                    {toast.title}
                  </p>

                  {toast.description && (
                    <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                      {toast.description}
                    </p>
                  )}

                  {(toast.meta || (toast.actionLabel && toast.onAction)) && (
                    <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                      {toast.meta && (
                        <span className="text-[11px] font-mono tabular-nums text-stone-500 dark:text-stone-400">
                          {toast.meta}
                        </span>
                      )}
                      {toast.actionLabel && toast.onAction && (
                        <button
                          type="button"
                          onClick={() => {
                            toast.onAction?.();
                            dismissToast(toast.id);
                          }}
                          className="text-xs font-semibold text-[#FF6600] hover:underline"
                        >
                          {toast.actionLabel} →
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
};
