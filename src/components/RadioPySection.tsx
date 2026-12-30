import React from 'react';
import { ArrowLeft, Clock, PauseCircle, Radio } from 'lucide-react';
import type { MusicalWork } from '../types/pyramide';

interface RadioPySectionProps {
  works: MusicalWork[];
  onOpenAuth?: () => void;
  onBackToCatalogue?: () => void;
}

export const RadioPySection: React.FC<RadioPySectionProps> = ({ onBackToCatalogue }) => {
  return (
    <section
      aria-label="Radio PY — En stand-by"
      className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-8 sm:p-12"
    >
      <div className="max-w-2xl mx-auto text-center space-y-6">
        <div className="w-16 h-16 rounded-2xl bg-[#FF6600]/10 border border-[#FF6600]/25 text-[#FF6600] flex items-center justify-center mx-auto">
          <Radio className="w-8 h-8" />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-center gap-2 text-xs font-semibold text-stone-500 dark:text-stone-400">
            <PauseCircle className="w-4 h-4 text-[#FF6600]" />
            <span>Stand-by</span>
            <span aria-hidden="true">·</span>
            <span>Nouveau projet à venir</span>
          </div>
          <h3 className="text-2xl font-bold tracking-tight text-stone-900 dark:text-stone-100">
            Radio PY — En stand-by
          </h3>
          <p className="text-sm text-stone-600 dark:text-stone-400 leading-relaxed max-w-xl mx-auto">
            Cette rubrique est volontairement laissée vierge et en attente. La fonction Radio PY sera
            mise en œuvre ultérieurement comme nouveau projet sur nouvel ordre de l’administration.
          </p>
        </div>

        <div className="border-t border-b border-stone-200 dark:border-stone-800 py-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-xs text-stone-500 dark:text-stone-400">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-[#A67B5B]" />
            <span>Diffusion : en attente d’activation</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>Lecteur, appels et programmation désactivés pour le moment</span>
        </div>

        {onBackToCatalogue && (
          <div className="pt-1">
            <button
              type="button"
              onClick={onBackToCatalogue}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#FF6600] text-white text-xs font-semibold hover:bg-[#e55c00] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Retourner au Catalogue Boutique</span>
            </button>
          </div>
        )}
      </div>
    </section>
  );
};
