import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeReviewStats,
  filterAndSortFanReviews,
  getCountryShortCode,
  sanitizeReviewDocId,
  validateFanReviewDraft,
  type FanReviewRecord,
} from './fanReviews';

test('validateFanReviewDraft accepts valid West African fan review', () => {
  const res = validateFanReviewDraft({
    displayName: '  Awa  Koné ',
    country: "Côte d'Ivoire",
    city: 'Abidjan',
    rating: 5,
    comment: "Très belle plateforme, l'achat Mobile Money est rapide.",
    favoriteFeature: 'Boutique',
  });
  assert.equal(res.valid, true);
  assert.equal(res.normalized?.displayName, 'Awa Koné');
  assert.equal(res.normalized?.rating, 5);
  assert.equal(res.normalized?.favoriteFeature, 'Boutique');
});

test('validateFanReviewDraft rejects invalid ratings, short comments, and unsupported countries', () => {
  const res = validateFanReviewDraft({
    displayName: 'A',
    country: 'France',
    rating: 6,
    comment: 'Court',
  });
  assert.equal(res.valid, false);
  assert.ok(res.errors.displayName);
  assert.ok(res.errors.country);
  assert.ok(res.errors.rating);
  assert.ok(res.errors.comment);
});

test('computeReviewStats handles empty and mixed rating distributions accurately', () => {
  const empty = computeReviewStats([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.averageRating, 0);
  assert.deepEqual(empty.distribution, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });

  const stats = computeReviewStats([
    { rating: 5 },
    { rating: 4 },
    { rating: 5 },
  ]);
  assert.equal(stats.count, 3);
  assert.equal(stats.averageRating, 4.7);
  assert.equal(stats.distribution[5], 2);
  assert.equal(stats.distribution[4], 1);
  assert.equal(stats.distribution[3], 0);
});

test('filterAndSortFanReviews filters by West African country and sorts correctly', () => {
  const sample: FanReviewRecord[] = [
    {
      id: 'u1',
      uid: 'u1',
      displayName: 'Moussa',
      country: 'Sénégal',
      rating: 4,
      comment: 'Super qualité sonore même hors-ligne dans Dakar.',
      verifiedAccount: true,
      updatedAt: 100,
    },
    {
      id: 'u2',
      uid: 'u2',
      displayName: 'Mariam',
      country: "Côte d'Ivoire",
      rating: 5,
      comment: 'Simple et direct pour soutenir nos artistes préférés.',
      verifiedAccount: true,
      updatedAt: 200,
    },
    {
      id: 'u3',
      uid: 'u3',
      displayName: 'Kofi',
      country: 'Sénégal',
      rating: 5,
      comment: 'Excellent suivi des nouveautés et des concerts locaux.',
      verifiedAccount: true,
      updatedAt: 150,
    },
  ];

  const snHighest = filterAndSortFanReviews(sample, {
    country: 'Sénégal',
    sortBy: 'highest',
    getTimestampMs: (v) => Number(v) || 0,
  });
  assert.deepEqual(
    snHighest.map((r) => r.id),
    ['u3', 'u1']
  );

  const allRecent = filterAndSortFanReviews(sample, {
    country: 'Tous les pays',
    sortBy: 'recent',
    getTimestampMs: (v) => Number(v) || 0,
  });
  assert.deepEqual(
    allRecent.map((r) => r.id),
    ['u2', 'u3', 'u1']
  );
});

test('sanitizeReviewDocId and getCountryShortCode work safely', () => {
  assert.equal(sanitizeReviewDocId('uid:123/abc'), 'uid_123_abc');
  assert.equal(getCountryShortCode("Côte d'Ivoire"), 'CI');
  assert.equal(getCountryShortCode('Sénégal'), 'SN');
});
