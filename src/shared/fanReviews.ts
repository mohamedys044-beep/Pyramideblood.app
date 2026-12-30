import { WEST_AFRICA_COUNTRIES } from './pyramideLogic';

export const FAN_REVIEW_MIN_COMMENT_LENGTH = 10;
export const FAN_REVIEW_MAX_COMMENT_LENGTH = 500;
export const FAN_REVIEW_MAX_CITY_LENGTH = 60;
export const FAN_REVIEW_MAX_NAME_LENGTH = 80;

export const FAN_REVIEW_FEATURES = [
  'Boutique',
  'Galerie PY',
  'Pages',
  'Radio PY',
] as const;

export type FanReviewFeature = (typeof FAN_REVIEW_FEATURES)[number];

export interface FanReviewRecord {
  id: string;
  uid: string;
  displayName: string;
  country: string;
  city?: string;
  rating: number;
  comment: string;
  favoriteFeature?: FanReviewFeature;
  verifiedAccount: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FanReviewDraftInput {
  displayName: string;
  country: string;
  city?: string;
  rating: number;
  comment: string;
  favoriteFeature?: string;
}

export interface FanReviewValidationResult {
  valid: boolean;
  errors: Record<string, string>;
  normalized?: {
    displayName: string;
    country: string;
    city: string;
    rating: number;
    comment: string;
    favoriteFeature: FanReviewFeature;
  };
}

export interface FanReviewStats {
  count: number;
  averageRating: number;
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

const COUNTRY_CODES: Record<string, string> = {
  "Côte d'Ivoire": 'CI',
  Mali: 'ML',
  'Burkina Faso': 'BF',
  Guinée: 'GN',
  Ghana: 'GH',
  Cameroun: 'CM',
  'Congo RD': 'CD',
  Sénégal: 'SN',
  Nigeria: 'NG',
  Togo: 'TG',
  Bénin: 'BJ',
};

export const FAN_REVIEW_COUNTRIES = WEST_AFRICA_COUNTRIES;

export function getCountryShortCode(country: string): string {
  return COUNTRY_CODES[country] || 'AO';
}

export function sanitizeReviewDocId(uid: string): string {
  const cleaned = String(uid || '')
    .trim()
    .replace(/[^a-zA-Z0-9_\-]/g, '_');
  return cleaned.slice(0, 128);
}

export function validateFanReviewDraft(input: FanReviewDraftInput): FanReviewValidationResult {
  const errors: Record<string, string> = {};
  const displayName = String(input.displayName || '').trim().replace(/\s+/g, ' ');
  const country = String(input.country || '').trim();
  const city = String(input.city || '').trim().replace(/\s+/g, ' ');
  const comment = String(input.comment || '').trim();
  const rating = Math.round(Number(input.rating));
  const rawFeature = String(input.favoriteFeature || 'Boutique').trim();
  const favoriteFeature: FanReviewFeature = (FAN_REVIEW_FEATURES as readonly string[]).includes(
    rawFeature
  )
    ? (rawFeature as FanReviewFeature)
    : 'Boutique';

  if (displayName.length < 2) {
    errors.displayName = 'Indiquez votre prénom ou pseudo (2 caractères minimum).';
  } else if (displayName.length > FAN_REVIEW_MAX_NAME_LENGTH) {
    errors.displayName = `Le nom ne peut pas dépasser ${FAN_REVIEW_MAX_NAME_LENGTH} caractères.`;
  }

  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    errors.rating = 'Choisissez une note entre 1 et 5 étoiles.';
  }

  if (!(FAN_REVIEW_COUNTRIES as readonly string[]).includes(country)) {
    errors.country = "Sélectionnez un pays d'Afrique de l'Ouest dans la liste.";
  }

  if (city.length > FAN_REVIEW_MAX_CITY_LENGTH) {
    errors.city = `La ville ne peut pas dépasser ${FAN_REVIEW_MAX_CITY_LENGTH} caractères.`;
  }

  if (comment.length < FAN_REVIEW_MIN_COMMENT_LENGTH) {
    errors.comment = `Écrivez au moins ${FAN_REVIEW_MIN_COMMENT_LENGTH} caractères pour partager votre expérience.`;
  } else if (comment.length > FAN_REVIEW_MAX_COMMENT_LENGTH) {
    errors.comment = `Votre témoignage est limité à ${FAN_REVIEW_MAX_COMMENT_LENGTH} caractères.`;
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    normalized: {
      displayName,
      country,
      city,
      rating,
      comment,
      favoriteFeature,
    },
  };
}

export function computeReviewStats(reviews: Pick<FanReviewRecord, 'rating'>[]): FanReviewStats {
  const distribution: Record<1 | 2 | 3 | 4 | 5, number> = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  if (!reviews.length) {
    return { count: 0, averageRating: 0, distribution };
  }

  let sum = 0;
  let validCount = 0;

  for (const r of reviews) {
    const score = Math.round(Number(r.rating));
    if (score >= 1 && score <= 5) {
      distribution[score as 1 | 2 | 3 | 4 | 5] += 1;
      sum += score;
      validCount += 1;
    }
  }

  return {
    count: validCount,
    averageRating: validCount > 0 ? Math.round((sum / validCount) * 10) / 10 : 0,
    distribution,
  };
}

export interface FanReviewFilterOptions {
  country: string;
  sortBy: 'recent' | 'highest';
  getTimestampMs?: (value: unknown) => number;
}

export function filterAndSortFanReviews(
  reviews: FanReviewRecord[],
  options: FanReviewFilterOptions
): FanReviewRecord[] {
  const getMs = options.getTimestampMs || (() => 0);
  const filtered = reviews.filter((r) => {
    if (options.country && options.country !== 'Tous les pays' && r.country !== options.country) {
      return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (options.sortBy === 'highest') {
      if (b.rating !== a.rating) return b.rating - a.rating;
    }
    return getMs(b.updatedAt ?? b.createdAt) - getMs(a.updatedAt ?? a.createdAt);
  });
}
