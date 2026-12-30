import React, { useEffect, useMemo, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  BadgeCheck,
  MessageSquareQuote,
  Pencil,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { db, formatShortDate, toDateMs } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  FAN_REVIEW_COUNTRIES,
  FAN_REVIEW_FEATURES,
  FAN_REVIEW_MAX_CITY_LENGTH,
  FAN_REVIEW_MAX_COMMENT_LENGTH,
  FAN_REVIEW_MAX_NAME_LENGTH,
  computeReviewStats,
  filterAndSortFanReviews,
  getCountryShortCode,
  sanitizeReviewDocId,
  validateFanReviewDraft,
  type FanReviewFeature,
  type FanReviewRecord,
} from '../shared/fanReviews';

interface FanReviewsSectionProps {
  variant?: 'app' | 'showcase';
  onRequestAuth?: () => void;
}

export const FanReviewsSection: React.FC<FanReviewsSectionProps> = ({
  variant = 'app',
  onRequestAuth,
}) => {
  const { firebaseUser, userProfile, isSuperAdmin } = useAuth();
  const { showToast } = useToast();

  const isShowcase = variant === 'showcase';

  const [reviews, setReviews] = useState<FanReviewRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [countryFilter, setCountryFilter] = useState<string>('Tous les pays');
  const [sortBy, setSortBy] = useState<'recent' | 'highest'>('recent');

  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [country, setCountry] = useState<string>("Côte d'Ivoire");
  const [city, setCity] = useState('');
  const [rating, setRating] = useState<number>(5);
  const [hoverRating, setHoverRating] = useState<number>(0);
  const [favoriteFeature, setFavoriteFeature] = useState<FanReviewFeature>('Boutique');
  const [comment, setComment] = useState('');
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    const q = query(collection(db, 'fanReviews'), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const rows: FanReviewRecord[] = snapshot.docs.map((docItem) => {
          const data = docItem.data() as Omit<FanReviewRecord, 'id'>;
          return {
            ...data,
            id: docItem.id,
          };
        });
        setReviews(rows);
        setLoadError(null);
        setLoading(false);
      },
      () => {
        setLoadError("Les avis en direct ne sont pas accessibles pour le moment.");
        setLoading(false);
      }
    );
    return () => unsubscribe();
  }, []);

  const myReview = useMemo(() => {
    if (!firebaseUser) return null;
    const myDocId = sanitizeReviewDocId(firebaseUser.uid);
    return reviews.find((r) => r.id === myDocId || r.uid === firebaseUser.uid) || null;
  }, [firebaseUser, reviews]);

  const stats = useMemo(() => computeReviewStats(reviews), [reviews]);

  const visibleReviews = useMemo(
    () =>
      filterAndSortFanReviews(reviews, {
        country: countryFilter,
        sortBy,
        getTimestampMs: toDateMs,
      }),
    [reviews, countryFilter, sortBy]
  );

  const openEditor = () => {
    if (!firebaseUser) {
      onRequestAuth?.();
      return;
    }
    if (myReview) {
      setDisplayName(myReview.displayName);
      setCountry(myReview.country);
      setCity(myReview.city || '');
      setRating(myReview.rating);
      setFavoriteFeature(myReview.favoriteFeature || 'Boutique');
      setComment(myReview.comment);
    } else {
      const defaultName =
        userProfile?.displayName ||
        `${userProfile?.firstName || ''} ${userProfile?.lastName || ''}`.trim() ||
        firebaseUser.displayName ||
        '';
      setDisplayName(defaultName);
      const userCountry = userProfile?.country || "Côte d'Ivoire";
      setCountry(
        (FAN_REVIEW_COUNTRIES as readonly string[]).includes(userCountry)
          ? userCountry
          : "Côte d'Ivoire"
      );
      setCity('');
      setRating(5);
      setFavoriteFeature('Boutique');
      setComment('');
    }
    setFormErrors({});
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) {
      onRequestAuth?.();
      return;
    }

    const validation = validateFanReviewDraft({
      displayName,
      country,
      city,
      rating,
      comment,
      favoriteFeature,
    });

    if (!validation.valid || !validation.normalized) {
      setFormErrors(validation.errors);
      return;
    }

    const docId = sanitizeReviewDocId(firebaseUser.uid);
    if (!docId) return;

    setSaving(true);
    setFormErrors({});
    try {
      const ref = doc(db, 'fanReviews', docId);
      const payload = {
        id: docId,
        uid: firebaseUser.uid,
        displayName: validation.normalized.displayName,
        country: validation.normalized.country,
        city: validation.normalized.city,
        rating: validation.normalized.rating,
        comment: validation.normalized.comment,
        favoriteFeature: validation.normalized.favoriteFeature,
        verifiedAccount: Boolean(firebaseUser.emailVerified),
      };

      if (myReview) {
        await updateDoc(ref, {
          displayName: payload.displayName,
          country: payload.country,
          city: payload.city,
          rating: payload.rating,
          comment: payload.comment,
          favoriteFeature: payload.favoriteFeature,
          verifiedAccount: payload.verifiedAccount,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          ...payload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      setFormOpen(false);
      showToast({
        variant: 'success',
        title: myReview ? 'Avis mis à jour' : 'Avis vérifié publié',
        description: 'Merci pour votre témoignage auprès de la communauté Pyramide.',
      });
    } catch {
      showToast({
        variant: 'error',
        title: 'Publication impossible',
        description: "Votre avis n'a pas pu être enregistré. Vérifiez votre connexion puis réessayez.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (reviewId: string) => {
    if (!firebaseUser) return;
    setDeletingId(reviewId);
    try {
      await deleteDoc(doc(db, 'fanReviews', reviewId));
      setConfirmDeleteId(null);
      if (myReview?.id === reviewId) {
        setFormOpen(false);
      }
      showToast({
        variant: 'success',
        title: 'Avis supprimé',
        description: 'Le témoignage a été retiré.',
      });
    } catch {
      showToast({
        variant: 'error',
        title: 'Suppression impossible',
        description: "Impossible de supprimer cet avis pour le moment.",
      });
    } finally {
      setDeletingId(null);
    }
  };

  const sectionCardClass = isShowcase
    ? 'rounded-3xl border border-[#DCBA99] bg-[#FFFDF9] p-6 sm:p-10 space-y-8 text-[#2A160B]'
    : 'rounded-2xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900 p-5 sm:p-7 space-y-6';

  const mutedTextClass = isShowcase
    ? 'text-[#5A3822]'
    : 'text-stone-500 dark:text-stone-400';

  const bodyTextClass = isShowcase
    ? 'text-[#3F2312]'
    : 'text-stone-700 dark:text-stone-200';

  const dividerClass = isShowcase
    ? 'border-[#EFE0CF]'
    : 'border-stone-200 dark:border-stone-800';

  const inputClass = isShowcase
    ? 'w-full rounded-xl border border-[#DCBA99] bg-white px-3.5 py-2.5 text-sm text-[#2A160B] focus:outline-none focus:ring-2 focus:ring-[#C8560C]'
    : 'w-full rounded-xl border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-950 px-3.5 py-2.5 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-[#FF6600]';

  const primaryBtnClass = isShowcase
    ? 'min-h-[44px] px-5 rounded-xl bg-[#2A160B] text-[#FFF9F2] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-90 transition-opacity whitespace-nowrap shrink-0'
    : 'min-h-[44px] px-5 rounded-xl bg-[#FF6600] hover:bg-[#e55c00] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap shrink-0';

  const secondaryBtnClass = isShowcase
    ? 'min-h-[42px] px-4 rounded-xl border border-[#CFA987] text-[#2A160B] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:bg-[#F6E6D4] transition-colors whitespace-nowrap shrink-0'
    : 'min-h-[42px] px-4 rounded-xl border border-stone-300 dark:border-stone-700 text-stone-700 dark:text-stone-200 text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:border-[#FF6600] hover:text-[#FF6600] transition-colors whitespace-nowrap shrink-0';

  const starActiveClass = isShowcase
    ? 'fill-[#C8560C] text-[#C8560C]'
    : 'fill-[#FF6600] text-[#FF6600]';

  const starIdleClass = isShowcase
    ? 'text-[#E0C3A4]'
    : 'text-stone-300 dark:text-stone-600';

  const accentTextClass = isShowcase ? 'text-[#C8560C]' : 'text-[#FF6600]';
  const barFillClass = isShowcase ? 'bg-[#C8560C]' : 'bg-[#FF6600]';
  const barTrackClass = isShowcase ? 'bg-[#F3E5D5]' : 'bg-stone-100 dark:bg-stone-800';

  return (
    <section
      id="avis-fans"
      aria-labelledby="avis-fans-heading"
      className={sectionCardClass}
    >
      {/* Header row */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div className="space-y-2 max-w-2xl">
          <p className={`text-xs font-semibold tracking-wide ${accentTextClass}`}>
            Témoignages en direct · Afrique de l’Ouest
          </p>
          <h2
            id="avis-fans-heading"
            className={`font-display text-2xl sm:text-3xl font-extrabold tracking-tight ${
              isShowcase ? 'text-[#2A160B]' : 'text-stone-900 dark:text-stone-100'
            }`}
            style={{ textWrap: 'balance' }}
          >
            Avis vérifiés des fans
          </h2>
          <p className={`text-sm leading-relaxed ${mutedTextClass}`}>
            Notes et retours authentiques publiés en temps réel par les membres connectés depuis la Côte d’Ivoire, le Sénégal, le Mali, le Ghana, le Nigeria et toute la sous-région.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {myReview ? (
            <button type="button" onClick={openEditor} className={secondaryBtnClass}>
              <Pencil className="w-3.5 h-3.5 shrink-0" />
              <span>Modifier mon avis</span>
            </button>
          ) : (
            <button type="button" onClick={openEditor} className={primaryBtnClass}>
              <Star className="w-4 h-4 shrink-0" />
              <span>Publier mon avis vérifié</span>
            </button>
          )}
        </div>
      </div>

      {/* Rating Summary + Distribution (single hairline divider, no nested boxes) */}
      <div className={`pt-6 border-t ${dividerClass} grid grid-cols-1 md:grid-cols-12 gap-6 items-center`}>
        <div className="md:col-span-4 space-y-2">
          <div className="flex items-baseline gap-2.5">
            <span
              className={`font-display text-4xl font-extrabold tabular-nums ${
                isShowcase ? 'text-[#2A160B]' : 'text-stone-900 dark:text-stone-100'
              }`}
            >
              {stats.count > 0 ? stats.averageRating.toFixed(1) : '—'}
            </span>
            <span className={`text-sm font-medium ${mutedTextClass}`}>/ 5</span>
          </div>
          <div className="flex items-center gap-1" aria-label={`Note moyenne ${stats.averageRating} sur 5`}>
            {[1, 2, 3, 4, 5].map((s) => (
              <Star
                key={s}
                className={`w-4 h-4 ${
                  stats.count > 0 && Math.round(stats.averageRating) >= s
                    ? starActiveClass
                    : starIdleClass
                }`}
              />
            ))}
          </div>
          <p className={`text-xs tabular-nums ${mutedTextClass}`}>
            {stats.count === 0
              ? 'Aucun avis publié pour le moment'
              : `${stats.count} avis ${stats.count > 1 ? 'vérifiés' : 'vérifié'} en direct`}
          </p>
        </div>

        <div className="md:col-span-5 space-y-1.5">
          {([5, 4, 3, 2, 1] as const).map((starLevel) => {
            const count = stats.distribution[starLevel];
            const pct = stats.count > 0 ? Math.round((count / stats.count) * 100) : 0;
            return (
              <div key={starLevel} className="flex items-center gap-3 text-xs">
                <span className={`w-9 font-mono tabular-nums shrink-0 ${mutedTextClass}`}>
                  {starLevel} ★
                </span>
                <div className={`flex-1 h-2 rounded-full overflow-hidden ${barTrackClass}`}>
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barFillClass}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className={`w-8 text-right font-mono tabular-nums shrink-0 ${mutedTextClass}`}>
                  {count}
                </span>
              </div>
            );
          })}
        </div>

        <div className="md:col-span-3 flex flex-col gap-2.5">
          <label className={`text-[11px] font-semibold ${mutedTextClass}`} htmlFor={`fan-review-country-${variant}`}>
            Filtrer par pays
          </label>
          <select
            id={`fan-review-country-${variant}`}
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
            className={inputClass}
          >
            <option value="Tous les pays">Toute l’Afrique de l’Ouest</option>
            {FAN_REVIEW_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Trier les avis"
            className={`inline-flex items-center gap-1 p-1 rounded-xl ${
              isShowcase ? 'bg-[#F5E8D9]' : 'bg-stone-100 dark:bg-stone-800'
            }`}
          >
            <button
              type="button"
              onClick={() => setSortBy('recent')}
              className={`flex-1 min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                sortBy === 'recent'
                  ? isShowcase
                    ? 'bg-[#2A160B] text-[#FFF9F2]'
                    : 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                  : mutedTextClass
              }`}
            >
              Plus récents
            </button>
            <button
              type="button"
              onClick={() => setSortBy('highest')}
              className={`flex-1 min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                sortBy === 'highest'
                  ? isShowcase
                    ? 'bg-[#2A160B] text-[#FFF9F2]'
                    : 'bg-white dark:bg-stone-900 text-stone-900 dark:text-stone-100 shadow-sm'
                  : mutedTextClass
              }`}
            >
              Mieux notés
            </button>
          </div>
        </div>
      </div>

      {/* Inline submission / edit form */}
      {formOpen && (
        <form
          onSubmit={handleSubmit}
          className={`pt-6 border-t ${dividerClass} space-y-4`}
          noValidate
        >
          <div className="flex items-center justify-between gap-3">
            <h3
              className={`font-display text-base font-bold ${
                isShowcase ? 'text-[#2A160B]' : 'text-stone-900 dark:text-stone-100'
              }`}
            >
              {myReview ? 'Modifier mon avis vérifié' : 'Partager mon témoignage'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              aria-label="Fermer le formulaire d'avis"
              className={`min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl ${mutedTextClass} hover:opacity-80`}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2">
            <span className={`block text-xs font-semibold ${bodyTextClass}`}>
              Votre note
            </span>
            <div className="flex items-center gap-1" role="radiogroup" aria-label="Note de 1 à 5 étoiles">
              {[1, 2, 3, 4, 5].map((starValue) => {
                const isLit = (hoverRating || rating) >= starValue;
                return (
                  <button
                    key={starValue}
                    type="button"
                    role="radio"
                    aria-checked={rating === starValue}
                    aria-label={`${starValue} étoile${starValue > 1 ? 's' : ''} sur 5`}
                    onMouseEnter={() => setHoverRating(starValue)}
                    onMouseLeave={() => setHoverRating(0)}
                    onClick={() => setRating(starValue)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-transform active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6600]"
                  >
                    <Star className={`w-7 h-7 transition-colors ${isLit ? starActiveClass : starIdleClass}`} />
                  </button>
                );
              })}
              <span className={`ml-2 text-xs font-mono tabular-nums ${mutedTextClass}`}>
                {rating} / 5
              </span>
            </div>
            {formErrors.rating && (
              <p className="text-xs font-medium text-red-600 dark:text-red-400">
                {formErrors.rating}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor={`review-name-${variant}`} className={`block text-xs font-semibold mb-1 ${bodyTextClass}`}>
                Prénom ou pseudo
              </label>
              <input
                id={`review-name-${variant}`}
                type="text"
                maxLength={FAN_REVIEW_MAX_NAME_LENGTH}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Ex. Awa Koné"
                className={inputClass}
              />
              {formErrors.displayName && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.displayName}</p>
              )}
            </div>

            <div>
              <label htmlFor={`review-country-${variant}`} className={`block text-xs font-semibold mb-1 ${bodyTextClass}`}>
                Pays
              </label>
              <select
                id={`review-country-${variant}`}
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className={inputClass}
              >
                {FAN_REVIEW_COUNTRIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {formErrors.country && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.country}</p>
              )}
            </div>

            <div>
              <label htmlFor={`review-city-${variant}`} className={`block text-xs font-semibold mb-1 ${bodyTextClass}`}>
                Ville (optionnel)
              </label>
              <input
                id={`review-city-${variant}`}
                type="text"
                maxLength={FAN_REVIEW_MAX_CITY_LENGTH}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Ex. Abidjan, Dakar..."
                className={inputClass}
              />
              {formErrors.city && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.city}</p>
              )}
            </div>

            <div>
              <label htmlFor={`review-feature-${variant}`} className={`block text-xs font-semibold mb-1 ${bodyTextClass}`}>
                Service préféré
              </label>
              <select
                id={`review-feature-${variant}`}
                value={favoriteFeature}
                onChange={(e) => setFavoriteFeature(e.target.value as FanReviewFeature)}
                className={inputClass}
              >
                {FAN_REVIEW_FEATURES.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <label htmlFor={`review-comment-${variant}`} className={`text-xs font-semibold ${bodyTextClass}`}>
                Votre témoignage
              </label>
              <span className={`text-[11px] font-mono tabular-nums ${mutedTextClass}`}>
                {comment.length} / {FAN_REVIEW_MAX_COMMENT_LENGTH}
              </span>
            </div>
            <textarea
              id={`review-comment-${variant}`}
              rows={3}
              maxLength={FAN_REVIEW_MAX_COMMENT_LENGTH}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Racontez ce que vous appréciez sur Pyramide (achats Mobile Money, écoute hors-ligne, artistes suivis...)"
              className={`${inputClass} resize-none`}
            />
            {formErrors.comment && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{formErrors.comment}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className={`inline-flex items-center gap-1.5 text-xs ${mutedTextClass}`}>
              <BadgeCheck className={`w-4 h-4 shrink-0 ${accentTextClass}`} />
              <span>
                {firebaseUser?.emailVerified
                  ? 'Publié avec votre compte vérifié'
                  : 'Publié avec votre compte membre connecté'}
              </span>
            </span>

            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setFormOpen(false)} className={secondaryBtnClass}>
                Annuler
              </button>
              <button type="submit" disabled={saving} className={primaryBtnClass}>
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span>{saving ? 'Envoi...' : myReview ? 'Enregistrer' : 'Publier'}</span>
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Live Reviews List */}
      <div className={`pt-6 border-t ${dividerClass}`}>
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className={`h-28 rounded-xl animate-pulse ${
                  isShowcase ? 'bg-[#F3E5D5]/70' : 'bg-stone-100 dark:bg-stone-800/70'
                }`}
              />
            ))}
          </div>
        ) : loadError ? (
          <p className={`text-sm ${mutedTextClass}`}>{loadError}</p>
        ) : visibleReviews.length === 0 ? (
          <div className="py-8 text-center space-y-3">
            <MessageSquareQuote className={`w-8 h-8 mx-auto ${mutedTextClass}`} />
            <p
              className={`text-sm font-semibold ${
                isShowcase ? 'text-[#2A160B]' : 'text-stone-800 dark:text-stone-100'
              }`}
            >
              {countryFilter !== 'Tous les pays'
                ? `Aucun avis vérifié depuis ${countryFilter} pour le moment`
                : 'Soyez le premier fan d’Afrique de l’Ouest à laisser un avis vérifié'}
            </p>
            <p className={`text-xs max-w-md mx-auto leading-relaxed ${mutedTextClass}`}>
              Tous les témoignages affichés ici proviennent exclusivement en direct des comptes authentifiés de la communauté Pyramide.
            </p>
            {countryFilter !== 'Tous les pays' ? (
              <button
                type="button"
                onClick={() => setCountryFilter('Tous les pays')}
                className={secondaryBtnClass}
              >
                Voir tous les pays
              </button>
            ) : (
              <button type="button" onClick={openEditor} className={primaryBtnClass}>
                <Star className="w-4 h-4 shrink-0" />
                <span>Laisser le premier avis</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-6">
            {visibleReviews.map((review) => {
              const canManage = Boolean(
                firebaseUser && (review.uid === firebaseUser.uid || isSuperAdmin)
              );
              const dateLabel = formatShortDate(review.updatedAt ?? review.createdAt);
              const shortCode = getCountryShortCode(review.country);

              return (
                <article
                  key={review.id}
                  className={`pb-6 border-b ${dividerClass} flex flex-col justify-between gap-3`}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div
                        className="flex items-center gap-0.5"
                        aria-label={`Note ${review.rating} sur 5`}
                      >
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-3.5 h-3.5 ${
                              review.rating >= s ? starActiveClass : starIdleClass
                            }`}
                          />
                        ))}
                      </div>
                      {review.favoriteFeature && (
                        <span className={`text-[11px] font-medium ${mutedTextClass}`}>
                          {review.favoriteFeature}
                        </span>
                      )}
                    </div>

                    <p className={`text-sm leading-relaxed ${bodyTextClass}`}>
                      « {review.comment} »
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className={`text-xs font-bold truncate ${
                            isShowcase ? 'text-[#2A160B]' : 'text-stone-900 dark:text-stone-100'
                          }`}
                        >
                          {review.displayName}
                        </span>
                        {review.verifiedAccount && (
                          <BadgeCheck
                            className={`w-3.5 h-3.5 shrink-0 ${accentTextClass}`}
                            aria-label="Compte vérifié"
                          />
                        )}
                      </div>
                      <p className={`text-[11px] truncate ${mutedTextClass}`}>
                        {shortCode} · {review.city ? `${review.city}, ` : ''}
                        {review.country}
                        {dateLabel && dateLabel !== '—' ? ` · ${dateLabel}` : ''}
                      </p>
                    </div>

                    {canManage && (
                      <div className="flex items-center gap-1 shrink-0">
                        {review.uid === firebaseUser?.uid && (
                          <button
                            type="button"
                            onClick={openEditor}
                            aria-label={`Modifier l'avis de ${review.displayName}`}
                            className={`min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg ${mutedTextClass} hover:opacity-80`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {confirmDeleteId === review.id ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={deletingId === review.id}
                              onClick={() => handleDelete(review.id)}
                              className="px-2 py-1 rounded-lg bg-red-600 text-white text-[10px] font-semibold"
                            >
                              Confirmer
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-semibold ${mutedTextClass}`}
                            >
                              Non
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(review.id)}
                            aria-label={`Supprimer l'avis de ${review.displayName}`}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-stone-400 hover:text-red-500 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};
