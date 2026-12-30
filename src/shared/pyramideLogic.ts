import type { PageDesignThemeId } from '../types/pyramide';

export const MASTER_ADMIN_EMAIL = 'mohamedys044@gmail.com';
export const ADMIN_DISPLAY_NAME = 'PY bLOOd';

export const MAX_DEVICE_ACCOUNTS = 1;
export const MAX_PAGES_PER_DEVICE = 1;
export const DEFAULT_ARTIST_SHARE_PERCENT = 25;
export const DEFAULT_PRODUCTION_SHARE_PERCENT = 75;
export const OPERATOR_FEE_PERCENT = 1.5;
export const SUPERFAN_DISCOUNT_PERCENT = 10;
export const SUPERFAN_DURATION_DAYS = 365;

export const LABEL_SPLIT_RULES = {
  regime: 'label' as const,
  label: 'Artiste de Label',
  artistPct: 25,
  productionPct: 40,
  beatmakerPct: 10,
  managerPct: 5,
  publisherPct: 5,
  featuredPct: 15,
  aggregationFeePct: 1.5,
  note: "Frais d'agrégation (-1,5%) déduits exclusivement chez la production.",
};

export const INDEPENDENT_SPLIT_RULES = {
  regime: 'independent' as const,
  label: 'Artiste Indépendant',
  artistPct: 40,
  productionPct: 0,
  beatmakerPct: 20,
  managerPct: 10,
  publisherPct: 10,
  featuredPct: 20,
  aggregationFeePct: 1.5,
  note: "Frais d'agrégation (-1,5%) déduits chez la production / auto-production.",
};

export function computeArtistRegimeSplits(params: {
  regime: 'label' | 'independent';
  hasManager: boolean;
  hasPublisher: boolean;
  hasFeaturing: boolean;
}) {
  const { regime, hasManager, hasPublisher, hasFeaturing } = params;
  if (regime === 'label') {
    let productionPct = LABEL_SPLIT_RULES.productionPct;
    const artistPct = LABEL_SPLIT_RULES.artistPct;
    const beatmakerPct = LABEL_SPLIT_RULES.beatmakerPct;
    const managerPct = hasManager ? LABEL_SPLIT_RULES.managerPct : 0;
    const publisherPct = hasPublisher ? LABEL_SPLIT_RULES.publisherPct : 0;
    const featuredPct = hasFeaturing ? LABEL_SPLIT_RULES.featuredPct : 0;
    if (!hasManager) productionPct += LABEL_SPLIT_RULES.managerPct;
    if (!hasPublisher) productionPct += LABEL_SPLIT_RULES.publisherPct;
    if (!hasFeaturing) productionPct += LABEL_SPLIT_RULES.featuredPct;
    const aggregationFeePct = LABEL_SPLIT_RULES.aggregationFeePct;
    const productionNetPct = Math.max(0, Number((productionPct - aggregationFeePct).toFixed(2)));
    return {
      regime,
      artistPct,
      productionPct,
      beatmakerPct,
      managerPct,
      publisherPct,
      featuredPct,
      aggregationFeePct,
      productionNetPct,
      hasManager,
      hasPublisher,
      hasFeaturing,
      totalPct: artistPct + productionPct + beatmakerPct + managerPct + publisherPct + featuredPct,
    };
  }

  // Indépendant : si manager / éditeur / featuring absent, la part revient à l'artiste principal (auto-production)
  let artistPct = INDEPENDENT_SPLIT_RULES.artistPct;
  const productionPct = 0;
  const beatmakerPct = INDEPENDENT_SPLIT_RULES.beatmakerPct;
  const managerPct = hasManager ? INDEPENDENT_SPLIT_RULES.managerPct : 0;
  const publisherPct = hasPublisher ? INDEPENDENT_SPLIT_RULES.publisherPct : 0;
  const featuredPct = hasFeaturing ? INDEPENDENT_SPLIT_RULES.featuredPct : 0;
  if (!hasManager) artistPct += INDEPENDENT_SPLIT_RULES.managerPct;
  if (!hasPublisher) artistPct += INDEPENDENT_SPLIT_RULES.publisherPct;
  if (!hasFeaturing) artistPct += INDEPENDENT_SPLIT_RULES.featuredPct;
  const aggregationFeePct = INDEPENDENT_SPLIT_RULES.aggregationFeePct;
  const productionNetPct = 0;
  return {
    regime,
    artistPct,
    productionPct,
    beatmakerPct,
    managerPct,
    publisherPct,
    featuredPct,
    aggregationFeePct,
    productionNetPct,
    hasManager,
    hasPublisher,
    hasFeaturing,
    totalPct: artistPct + productionPct + beatmakerPct + managerPct + publisherPct + featuredPct,
  };
}

export function formatSplitRuleSummary(regime: 'label' | 'independent' = 'label'): string {
  if (regime === 'independent') {
    return 'Indépendant : 40% Artiste · 20% Beatmaker · 10% Manager (si oui) · 10% Éditeur (si oui) · 20% Featuring (si oui) · -1,5% frais d’agrégation chez la production.';
  }
  return 'Label : 25% Artiste · 40% Production (-1,5% frais d’agrégation) · 10% Beatmaker · 5% Manager · 5% Éditeur (si oui) · 15% Featuring (si oui).';
}

export function isAllowedGoogleOrIcloudEmail(email?: string | null): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) return false;
  const domain = normalized.split('@')[1] || '';
  return [
    'gmail.com',
    'googlemail.com',
    'icloud.com',
    'me.com',
    'mac.com',
    'privaterelay.appleid.com',
  ].includes(domain);
}

export function isValidEmailAddress(email?: string | null): boolean {
  const normalized = String(email || '').trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized);
}

export const MUSICAL_GENRES = [
  'Rap',
  'Drill',
  'Trap',
  'Afro',
  'Gospel',
  'Reggae',
  'Pop',
  'RnB',
  'Rock',
  'Jazz',
  'Coupé Décalé',
  'Zouglou',
  'Rumba',
  'Hip-hop',
] as const;

export type MusicalGenre = (typeof MUSICAL_GENRES)[number];

export const WEST_AFRICA_COUNTRIES = [
  "Côte d'Ivoire",
  'Mali',
  'Burkina Faso',
  'Guinée',
  'Ghana',
  'Cameroun',
  'Congo RD',
  'Sénégal',
  'Nigeria',
  'Togo',
  'Bénin',
] as const;

export const WORLD_COUNTRIES = ['Tous les pays', ...WEST_AFRICA_COUNTRIES] as const;

export type SubscriptionPlanId = '3m' | '6m' | '9m' | '12m';

export interface SubscriptionPlanMeta {
  id: SubscriptionPlanId;
  label: string;
  months: number;
  days: number;
  basePriceFcfa: number;
}

export type SubscriptionTargetType = 'artist' | 'organizer';

export const ARTIST_SUBSCRIPTION_PLANS: SubscriptionPlanMeta[] = [
  { id: '3m', label: '3 mois', months: 3, days: 90, basePriceFcfa: 2000 },
  { id: '6m', label: '6 mois', months: 6, days: 180, basePriceFcfa: 4000 },
  { id: '9m', label: '9 mois', months: 9, days: 270, basePriceFcfa: 5000 },
  { id: '12m', label: '12 mois', months: 12, days: 365, basePriceFcfa: 7500 },
];

export const ORGANIZER_SUBSCRIPTION_PLANS: SubscriptionPlanMeta[] = [
  { id: '3m', label: '3 mois', months: 3, days: 90, basePriceFcfa: 1000 },
  { id: '6m', label: '6 mois', months: 6, days: 180, basePriceFcfa: 2000 },
  { id: '9m', label: '9 mois', months: 9, days: 270, basePriceFcfa: 2500 },
  { id: '12m', label: '12 mois', months: 12, days: 365, basePriceFcfa: 3000 },
];

export const SUBSCRIPTION_PLANS: SubscriptionPlanMeta[] = ARTIST_SUBSCRIPTION_PLANS;

export type AdFreePlanId = '7d' | '20d' | '30d';

export interface AdFreePlanMeta {
  id: AdFreePlanId;
  label: string;
  shortLabel: string;
  days: number;
  priceFcfa: number;
}

export const AD_FREE_PASS_PLANS: AdFreePlanMeta[] = [
  { id: '7d', label: '7 jours', shortLabel: '7 j', days: 7, priceFcfa: 25 },
  { id: '20d', label: '20 jours', shortLabel: '20 j', days: 20, priceFcfa: 50 },
  { id: '30d', label: '30 jours', shortLabel: '30 j', days: 30, priceFcfa: 75 },
];

export const AD_FREE_PASS_PRICE_FCFA = 25; // 7j 25 FCFA · 20j 50 FCFA · 30j 75 FCFA
export const AD_FREE_PASS_DAYS = 7;

export const MIN_WORK_PRICE_FCFA = 50;

export const STANDARD_WORK_PRICES_FCFA = {
  single: 50,
  mixtape: 500,
  album: 1000,
  clip: 200,
} as const;

export const FREE_STORAGE_BYTES = 2 * 1024 * 1024 * 1024; // 2 Go

export interface StorageExtensionTier {
  id: 'ext_2gb' | 'ext_5gb' | 'ext_10gb' | 'ext_25gb' | 'ext_50gb';
  label: string;
  addedGb: number;
  addedBytes: number;
  priceFcfa: number;
}

export const STORAGE_EXTENSION_TIERS: StorageExtensionTier[] = [
  {
    id: 'ext_2gb',
    label: 'Pass +2 Go Galerie PY',
    addedGb: 2,
    addedBytes: 2 * 1024 * 1024 * 1024,
    priceFcfa: 500,
  },
  {
    id: 'ext_5gb',
    label: 'Pass +5 Go Galerie PY',
    addedGb: 5,
    addedBytes: 5 * 1024 * 1024 * 1024,
    priceFcfa: 1000,
  },
  {
    id: 'ext_10gb',
    label: 'Pass +10 Go Galerie PY',
    addedGb: 10,
    addedBytes: 10 * 1024 * 1024 * 1024,
    priceFcfa: 1500,
  },
  {
    id: 'ext_25gb',
    label: 'Pass +25 Go Galerie PY',
    addedGb: 25,
    addedBytes: 25 * 1024 * 1024 * 1024,
    priceFcfa: 2500,
  },
  {
    id: 'ext_50gb',
    label: 'Pass +50 Go Galerie PY',
    addedGb: 50,
    addedBytes: 50 * 1024 * 1024 * 1024,
    priceFcfa: 4000,
  },
];

export type MobilePaymentOperator =
  | 'orange_money'
  | 'mtn_momo'
  | 'moov_money'
  | 'wave'
  | 'tmoney'
  | 'flooz'
  | 'telecel_cash'
  | 'airtel_money'
  | 'mpesa'
  | 'opay';
export type PaymentOperator = MobilePaymentOperator | 'bank_card';

export const ALL_PAYMENT_OPERATORS: PaymentOperator[] = [
  'orange_money',
  'mtn_momo',
  'moov_money',
  'wave',
  'tmoney',
  'flooz',
  'telecel_cash',
  'airtel_money',
  'mpesa',
  'opay',
  'bank_card',
];

export function isAcceptedPaymentOperator(op: unknown): op is PaymentOperator {
  return typeof op === 'string' && (ALL_PAYMENT_OPERATORS as string[]).includes(op);
}

export const OPERATOR_LABELS: Record<PaymentOperator, string> = {
  orange_money: 'Orange Money',
  mtn_momo: 'MTN MoMo',
  moov_money: 'Moov Money',
  wave: 'Wave',
  tmoney: 'Mixx by Yas (T-Money)',
  flooz: 'Flooz (Moov)',
  telecel_cash: 'Telecel Cash',
  airtel_money: 'Airtel Money',
  mpesa: 'M-Pesa',
  opay: 'OPay / USSD',
  bank_card: 'Carte e-bancaire (Visa · MC · Verve)',
};

export const OPERATOR_ZONE_DESCRIPTIONS: Record<PaymentOperator, string> = {
  orange_money: 'CI, ML, BF, SN, GN, CM, CD · 1,5%',
  mtn_momo: 'CI, BJ, GN, GH, CM, NG · 1,5%',
  moov_money: 'CI, ML, BF, BJ · 1,5%',
  wave: 'CI, SN, ML, BF · 1,5%',
  tmoney: 'Togo (Mixx by Yas) · 1,5%',
  flooz: 'Togo (Moov Money) · 1,5%',
  telecel_cash: 'Ghana (ex-Vodafone Cash) · 1,5%',
  airtel_money: 'GH, CD, NG · 1,5%',
  mpesa: 'Congo RD (Vodacom) · 1,5%',
  opay: 'Nigeria (OPay / Virement USSD) · 1,5%',
  bank_card: 'CinetPay & Flutterwave (Visa, Mastercard, Verve) · 1,5%',
};

export const COUNTRY_PAYMENT_OPERATORS: Record<string, PaymentOperator[]> = {
  "Côte d'Ivoire": ['orange_money', 'mtn_momo', 'moov_money', 'wave', 'bank_card'],
  Mali: ['orange_money', 'moov_money', 'wave', 'bank_card'],
  'Burkina Faso': ['orange_money', 'moov_money', 'wave', 'bank_card'],
  Sénégal: ['orange_money', 'wave', 'bank_card'],
  Togo: ['tmoney', 'flooz', 'bank_card'],
  Bénin: ['mtn_momo', 'moov_money', 'bank_card'],
  Guinée: ['orange_money', 'mtn_momo', 'bank_card'],
  Ghana: ['mtn_momo', 'telecel_cash', 'airtel_money', 'bank_card'],
  Cameroun: ['orange_money', 'mtn_momo', 'bank_card'],
  'Congo RD': ['orange_money', 'mpesa', 'airtel_money', 'bank_card'],
  Nigeria: ['mtn_momo', 'airtel_money', 'opay', 'bank_card'],
};

export function getPaymentOperatorsForCountry(country?: string | null): PaymentOperator[] {
  const normalized = (country || '').trim();
  if (normalized && COUNTRY_PAYMENT_OPERATORS[normalized]) {
    return COUNTRY_PAYMENT_OPERATORS[normalized];
  }
  return ['orange_money', 'mtn_momo', 'moov_money', 'wave', 'bank_card'];
}

export function getDefaultOperatorForCountry(country?: string | null): PaymentOperator {
  const ops = getPaymentOperatorsForCountry(country);
  return ops[0] || 'orange_money';
}

export function getCountryPaymentSubtitle(country?: string | null): string {
  const label = (country || '').trim() || "Côte d'Ivoire";
  const ops = getPaymentOperatorsForCountry(label);
  const mobileNames = ops
    .filter((op) => op !== 'bank_card')
    .map((op) => OPERATOR_LABELS[op]);
  return `${label} : ${mobileNames.join(' · ')} + Cartes e-bancaires (CinetPay & Flutterwave) · 0% commission`;
}

export const PAYMENT_OPERATOR_GROUPS: ReadonlyArray<{
  id: 'uemoa_mobile' | 'africa_other_mobile' | 'bank_cards';
  title: string;
  subtitle: string;
  operators: PaymentOperator[];
}> = [
  {
    id: 'uemoa_mobile',
    title: 'Mobile Money — UEMOA (CI, SN, ML, BF, TG, BJ)',
    subtitle: 'Orange Money, MTN MoMo, Moov Money, Wave, Mixx by Yas (T-Money) & Flooz',
    operators: ['orange_money', 'mtn_momo', 'moov_money', 'wave', 'tmoney', 'flooz'],
  },
  {
    id: 'africa_other_mobile',
    title: 'Mobile Money — Ghana, Nigeria, Cameroun, Congo RD & Guinée',
    subtitle: 'Telecel Cash, Airtel Money, M-Pesa & OPay / Virement USSD',
    operators: ['telecel_cash', 'airtel_money', 'mpesa', 'opay'],
  },
  {
    id: 'bank_cards',
    title: 'Cartes e-bancaires (CinetPay & Flutterwave)',
    subtitle: 'Visa, Mastercard & Verve · 11 pays couverts',
    operators: ['bank_card'],
  },
];

// Frais opérateur déduits de la part Production (0% majoration client, 0% commission Pyramide)
export const OPERATOR_BASE_FEE_PERCENT: Record<PaymentOperator, number> = {
  orange_money: 1.5,
  mtn_momo: 1.5,
  moov_money: 1.5,
  wave: 1.5,
  tmoney: 1.5,
  flooz: 1.5,
  telecel_cash: 1.5,
  airtel_money: 1.5,
  mpesa: 1.5,
  opay: 1.5,
  bank_card: 1.5,
};

export type DisplayCurrencyCode = 'XOF' | 'GHS' | 'NGN' | 'GNF';

export interface DisplayCurrencyMeta {
  code: DisplayCurrencyCode;
  label: string;
  symbol: string;
  region: string;
  unitsPerFcfa: number;
  decimals: number;
}

export const SUPPORTED_DISPLAY_CURRENCIES: DisplayCurrencyMeta[] = [
  { code: 'XOF', label: 'FCFA (UEMOA)', symbol: 'FCFA', region: 'Afrique (UEMOA)', unitsPerFcfa: 1, decimals: 0 },
  { code: 'GHS', label: 'Cedi (₵)', symbol: '₵', region: 'Ghana', unitsPerFcfa: 1 / 40, decimals: 2 },
  { code: 'NGN', label: 'Naira (₦)', symbol: '₦', region: 'Nigeria', unitsPerFcfa: 2.65, decimals: 0 },
  { code: 'GNF', label: 'Franc Guinéen (GNF)', symbol: 'GNF', region: 'Guinée', unitsPerFcfa: 14.2, decimals: 0 },
];

export const DEFAULT_SCHEDULED_PAYOUT_AMOUNT_FCFA = 10000;
export const MIN_SCHEDULED_PAYOUT_AMOUNT_FCFA = 1000;

export type PayoutChannelId =
  | 'orange_money_payout'
  | 'mtn_momo_payout'
  | 'moov_money_payout'
  | 'wave_payout'
  | 'tmoney_payout'
  | 'flooz_payout'
  | 'telecel_cash_payout'
  | 'airtel_money_payout'
  | 'mpesa_payout'
  | 'opay_payout';

export const PAYOUT_CHANNELS: ReadonlyArray<{
  id: PayoutChannelId;
  label: string;
  placeholder: string;
  coverage: string;
}> = [
  {
    id: 'orange_money_payout',
    label: 'Orange Money',
    placeholder: 'Ex: +225 07 XX XX XX XX',
    coverage: 'CI, ML, BF, SN, GN, CM, CD',
  },
  {
    id: 'mtn_momo_payout',
    label: 'MTN MoMo',
    placeholder: 'Ex: +225 05 / +229 97 / +233 24 ...',
    coverage: 'CI, BJ, GN, GH, CM, NG',
  },
  {
    id: 'moov_money_payout',
    label: 'Moov Money',
    placeholder: 'Ex: +225 01 / +229 95 ...',
    coverage: 'CI, ML, BF, BJ',
  },
  {
    id: 'wave_payout',
    label: 'Wave',
    placeholder: 'Ex: +225 07 / +221 77 ...',
    coverage: 'CI, SN, ML, BF',
  },
  {
    id: 'tmoney_payout',
    label: 'Mixx by Yas (T-Money)',
    placeholder: 'Ex: +228 90 XX XX XX',
    coverage: 'Togo',
  },
  {
    id: 'flooz_payout',
    label: 'Flooz (Moov)',
    placeholder: 'Ex: +228 98 XX XX XX',
    coverage: 'Togo',
  },
  {
    id: 'telecel_cash_payout',
    label: 'Telecel Cash',
    placeholder: 'Ex: +233 20 XX XX XX',
    coverage: 'Ghana',
  },
  {
    id: 'airtel_money_payout',
    label: 'Airtel Money',
    placeholder: 'Ex: +243 99 / +233 27 / +234 80 ...',
    coverage: 'CD, GH, NG',
  },
  {
    id: 'mpesa_payout',
    label: 'M-Pesa (Vodacom)',
    placeholder: 'Ex: +243 81 XX XX XX XX',
    coverage: 'Congo RD',
  },
  {
    id: 'opay_payout',
    label: 'OPay / Compte USSD',
    placeholder: 'Ex: +234 80 / N° compte OPay',
    coverage: 'Nigeria',
  },
];

export const PARTNER_SPONSORS = ['Pyramide', 'Orange', 'MTN', 'Moov', 'Wave', 'T-Money', 'Airtel', 'M-Pesa', 'Flutterwave', 'CinetPay'] as const;
export type PartnerSponsor = (typeof PARTNER_SPONSORS)[number];

export interface SplitLineInput {
  workId: string;
  title: string;
  artistId: string;
  artistOwnerId: string;
  artistName: string;
  productionName: string;
  priceFcfa: number;
  artistSharePercent: number;
  productionSharePercent: number;
  artistTransactionNumber?: string;
  productionTransactionNumber?: string;
  isSuperfan?: boolean;
  pyramidePartnerActive?: boolean;
  pyramideFeePercent?: number;
}

export const PYRAMIDE_PARTNER_FEE_PERCENT = 10;

export interface SplitLineResult extends SplitLineInput {
  discountFcfa: number;
  superfanDiscountFcfa: number;
  discountedPriceFcfa: number;
  operatorFeeFcfa: number;
  pyramideFeePercent: number;
  pyramideFeeFcfa: number;
  customerTotalFcfa: number;
  artistShareFcfa: number;
  grossProductionShareFcfa: number;
  productionShareFcfa: number;
  appRevenueFcfa: number;
}

export interface ThreeWaySplitSummary {
  operator: PaymentOperator;
  itemsCount: number;
  groupedDiscountApplied: boolean;
  multiItemDiscountPercent: number;
  superfanDiscountApplied: boolean;
  totalSuperfanDiscountFcfa: number;
  baseOperatorFeePercent: number;
  effectiveOperatorFeePercent: number;
  grossTotalFcfa: number;
  totalDiscountFcfa: number;
  discountedSubtotalFcfa: number;
  totalOperatorFeeFcfa: number;
  totalToPayFcfa: number;
  totalArtistShareFcfa: number;
  totalProductionShareFcfa: number;
  totalAppCommissionFcfa: number;
  savingsFromGroupingFcfa: number;
  items: SplitLineResult[];
}

export function getMultiContentDiscountPercent(itemsCount: number): number {
  if (itemsCount < 2) return 0;
  // 2 œuvres = 2%, 3 œuvres = 4%, 4 œuvres = 6%, 5 œuvres = 8%, 6+ œuvres = 10%
  return Math.min(10, (itemsCount - 1) * 2);
}

export function calculateSubscriptionAmount(
  planId: SubscriptionPlanId,
  isCertified: boolean,
  pageType: SubscriptionTargetType = 'artist'
): { basePriceFcfa: number; discountFcfa: number; finalPriceFcfa: number; days: number } {
  const plans = pageType === 'organizer' ? ORGANIZER_SUBSCRIPTION_PLANS : ARTIST_SUBSCRIPTION_PLANS;
  const plan = plans.find((p) => p.id === planId) ?? plans[0];
  const discountFcfa = isCertified && pageType === 'artist' ? Math.round(plan.basePriceFcfa * 0.05) : 0;
  return {
    basePriceFcfa: plan.basePriceFcfa,
    discountFcfa,
    finalPriceFcfa: plan.basePriceFcfa - discountFcfa,
    days: plan.days,
  };
}

export function calculateThreeWaySplit(
  items: SplitLineInput[],
  operator: PaymentOperator
): ThreeWaySplitSummary {
  const operatorFeePercent = OPERATOR_BASE_FEE_PERCENT[operator] ?? 1.5; // Déduit de la Production
  const multiItemDiscountPercent = getMultiContentDiscountPercent(items.length);
  const groupedDiscountApplied = multiItemDiscountPercent > 0;

  let grossTotalFcfa = 0;
  let totalDiscountFcfa = 0;
  let totalSuperfanDiscountFcfa = 0;
  let superfanDiscountApplied = false;
  let discountedSubtotalFcfa = 0;
  let totalOperatorFeeFcfa = 0;
  let totalToPayFcfa = 0;
  let totalArtistShareFcfa = 0;
  let totalProductionShareFcfa = 0;
  let totalAppCommissionFcfa = 0;

  const resultItems: SplitLineResult[] = items.map((item) => {
    const safePrice = Math.max(0, Math.round(item.priceFcfa));
    const safeArtistPct = Math.min(100, Math.max(0, item.artistSharePercent));
    const safeProdPct = 100 - safeArtistPct;

    // 1. Remise Superfan (-10% pendant 1 an sur les produits de l'artiste certifiant)
    const superfanDiscountFcfa = item.isSuperfan
      ? Math.round(safePrice * (SUPERFAN_DISCOUNT_PERCENT / 100))
      : 0;
    if (superfanDiscountFcfa > 0) superfanDiscountApplied = true;
    const afterSuperfan = Math.max(0, safePrice - superfanDiscountFcfa);

    // 2. Remise multi-contenus au panier
    const multiDiscountFcfa = Math.round(afterSuperfan * (multiItemDiscountPercent / 100));
    const discountFcfa = superfanDiscountFcfa + multiDiscountFcfa;
    const discountedPriceFcfa = Math.max(0, safePrice - discountFcfa);

    // 3. Frais optionnels structure Pyramide (10% uniquement si contrat partenaire actif)
    const isPartner = Boolean(item.pyramidePartnerActive);
    const pyramideFeePercent = isPartner
      ? Math.min(25, Math.max(0, Number(item.pyramideFeePercent) || PYRAMIDE_PARTNER_FEE_PERCENT))
      : 0;
    const pyramideFeeFcfa = isPartner
      ? Math.round(discountedPriceFcfa * (pyramideFeePercent / 100))
      : 0;
    const netAfterPyramide = Math.max(0, discountedPriceFcfa - pyramideFeeFcfa);

    // 4. Frais 1,5% déduits de la part Production (aucune majoration côté acheteur)
    const operatorFeeFcfa = Math.round(discountedPriceFcfa * (operatorFeePercent / 100));
    const customerTotalFcfa = discountedPriceFcfa;

    const artistShareFcfa = Math.round(netAfterPyramide * (safeArtistPct / 100));
    const grossProductionShareFcfa = Math.max(0, netAfterPyramide - artistShareFcfa);
    const productionShareFcfa = Math.max(0, grossProductionShareFcfa - operatorFeeFcfa);

    grossTotalFcfa += safePrice;
    totalDiscountFcfa += discountFcfa;
    totalSuperfanDiscountFcfa += superfanDiscountFcfa;
    discountedSubtotalFcfa += discountedPriceFcfa;
    totalOperatorFeeFcfa += operatorFeeFcfa;
    totalToPayFcfa += customerTotalFcfa;
    totalArtistShareFcfa += artistShareFcfa;
    totalProductionShareFcfa += productionShareFcfa;
    totalAppCommissionFcfa += pyramideFeeFcfa;

    return {
      ...item,
      artistSharePercent: safeArtistPct,
      productionSharePercent: safeProdPct,
      discountFcfa,
      superfanDiscountFcfa,
      discountedPriceFcfa,
      operatorFeeFcfa,
      pyramideFeePercent,
      pyramideFeeFcfa,
      customerTotalFcfa,
      artistShareFcfa,
      grossProductionShareFcfa,
      productionShareFcfa,
      appRevenueFcfa: pyramideFeeFcfa,
    };
  });

  return {
    operator,
    itemsCount: items.length,
    groupedDiscountApplied,
    multiItemDiscountPercent,
    superfanDiscountApplied,
    totalSuperfanDiscountFcfa,
    baseOperatorFeePercent: operatorFeePercent,
    effectiveOperatorFeePercent: operatorFeePercent,
    grossTotalFcfa,
    totalDiscountFcfa,
    discountedSubtotalFcfa,
    totalOperatorFeeFcfa,
    totalToPayFcfa,
    totalArtistShareFcfa,
    totalProductionShareFcfa,
    totalAppCommissionFcfa,
    savingsFromGroupingFcfa: Math.max(0, totalDiscountFcfa - totalSuperfanDiscountFcfa),
    items: resultItems,
  };
}

export function computeArtistRankingScore(metrics: {
  streamsCount: number;
  salesCount: number;
  viewsCount: number;
  likesCount: number;
  followersCount: number;
}): number {
  return (
    metrics.streamsCount * 1 +
    metrics.viewsCount * 0.5 +
    metrics.likesCount * 3 +
    metrics.followersCount * 5 +
    metrics.salesCount * 20
  );
}

export type RadioPyBroadcastMode = 'weekday_varied' | 'saturday_charts' | 'offline';

export type RadioPySaturdayChartId =
  | 'top_afrique'
  | 'top_amerique'
  | 'top_europe'
  | 'top_cote_ivoire';

export interface RadioPySaturdayChartMeta {
  id: RadioPySaturdayChartId;
  label: string;
  shortLabel: string;
  description: string;
}

export const RADIO_PY_SATURDAY_CHARTS: RadioPySaturdayChartMeta[] = [
  {
    id: 'top_afrique',
    label: 'Top Afrique',
    shortLabel: 'Afrique',
    description: 'Les hits les plus écoutés et achetés à travers tout le continent africain.',
  },
  {
    id: 'top_amerique',
    label: 'Top Amérique',
    shortLabel: 'Amérique',
    description: 'Les plus gros succès musicaux des Amériques.',
  },
  {
    id: 'top_europe',
    label: 'Top Europe',
    shortLabel: 'Europe',
    description: 'Les tendances et meilleurs classements européens de la semaine.',
  },
  {
    id: 'top_cote_ivoire',
    label: "Spéciale Top Côte d'Ivoire",
    shortLabel: "Côte d'Ivoire",
    description: "L'émission spéciale 100% hits de Côte d'Ivoire tous les samedis.",
  },
];

export type RadioPyContinent = 'afrique' | 'amerique' | 'europe' | 'autre';

const AFRICA_COUNTRIES = new Set<string>([
  'Afrique du Sud',
  'Algérie',
  'Angola',
  'Bénin',
  'Burkina Faso',
  'Burundi',
  'Cameroun',
  'Cap-Vert',
  'Centrafrique',
  'Comores',
  'Congo',
  "Côte d'Ivoire",
  'Djibouti',
  'Égypte',
  'Éthiopie',
  'Gabon',
  'Gambie',
  'Ghana',
  'Guinée',
  'Guinée-Bissau',
  'Guinée équatoriale',
  'Kenya',
  'Liberia',
  'Libye',
  'Madagascar',
  'Mali',
  'Maroc',
  'Maurice',
  'Mauritanie',
  'Mozambique',
  'Namibie',
  'Niger',
  'Nigeria',
  'Nigéria',
  'Ouganda',
  'Congo RD',
  'RD Congo',
  'Rwanda',
  'Sénégal',
  'Seychelles',
  'Sierra Leone',
  'Somalie',
  'Soudan',
  'Tanzanie',
  'Tchad',
  'Togo',
  'Tunisie',
  'Zambie',
  'Zimbabwe',
]);

const AMERICA_COUNTRIES = new Set<string>([
  'Argentine',
  'Brésil',
  'Canada',
  'Chili',
  'Colombie',
  'États-Unis',
  'Haïti',
  'Jamaïque',
  'Mexique',
  'Pérou',
  'Uruguay',
]);

const EUROPE_COUNTRIES = new Set<string>([
  'Allemagne',
  'Autriche',
  'Belgique',
  'Danemark',
  'Espagne',
  'Finlande',
  'France',
  'Grèce',
  'Irlande',
  'Italie',
  'Luxembourg',
  'Norvège',
  'Pays-Bas',
  'Pologne',
  'Portugal',
  'Royaume-Uni',
  'Russie',
  'Suède',
  'Suisse',
  'Turquie',
  'Ukraine',
]);

export function getContinentForCountry(country: string): RadioPyContinent {
  if (AFRICA_COUNTRIES.has(country)) return 'afrique';
  if (AMERICA_COUNTRIES.has(country)) return 'amerique';
  if (EUROPE_COUNTRIES.has(country)) return 'europe';
  return 'autre';
}

export const RADIO_PY_CALL_COST_FCFA = 100;
export const RADIO_PY_CALL_DURATION_SECONDS = 60;
export const RADIO_PY_MIN_AD_SPOTS = 10;
export const RADIO_PY_MAX_AD_SPOTS = 10;
export const RADIO_PY_MAX_PROGRAM_AUDIO = 30;
export const RADIO_PY_DEFAULT_PHONE = '+225 27 22 00 88 88';

export interface RadioPyVoicePersona {
  id: 'gabriel_cosmo' | 'lemoronaba' | 'la_djadja' | 'sali_skinny';
  name: string;
  gender: 'male' | 'female';
  geminiVoice: 'Puck' | 'Fenrir' | 'Kore' | 'Zephyr';
  role: string;
  stylePrompt: string;
}

export const RADIO_PY_AI_VOICES: RadioPyVoicePersona[] = [
  {
    id: 'gabriel_cosmo',
    name: 'Gabriel Cosmo',
    gender: 'male',
    geminiVoice: 'Puck',
    role: 'Voix Urbaine Ivoirienne Homme · Chaleur d’Abidjan, punch & humour',
    stylePrompt:
      'Authentic urban Ivorian Abidjan French male radio host, warm rhythmic Côte d’Ivoire accent, infectious Nouchi street-smart humor, upbeat studio charisma and friendly banter',
  },
  {
    id: 'lemoronaba',
    name: 'LeMoronaba',
    gender: 'male',
    geminiVoice: 'Fenrir',
    role: 'Voix Urbaine Ivoirienne Homme · Vieux père stylé, grave & blagueur',
    stylePrompt:
      'Deep grounded urban Ivorian Abidjan male radio star, laid-back Côte d’Ivoire cadence, clever witty dry Ivorian humor, warm baritone presence',
  },
  {
    id: 'la_djadja',
    name: 'La Djadja Pro max',
    gender: 'female',
    geminiVoice: 'Kore',
    role: 'Voix Urbaine Ivoirienne Femme · Pétillante, ambiance & humour à l’ivoirienne',
    stylePrompt:
      'Vibrant expressive urban Abidjan Côte d’Ivoire female radio host, playful Ivorian French inflection, joyful laughter and sharp witty banter, confident entertainment energy',
  },
  {
    id: 'sali_skinny',
    name: 'Sali Skinny',
    gender: 'female',
    geminiVoice: 'Zephyr',
    role: 'Voix Urbaine Ivoirienne Femme · Douce, complice & taquine à l’ivoirienne',
    stylePrompt:
      'Silky charming urban Côte d’Ivoire Abidjan female presenter, natural warm West African French melody, subtle playful Ivorian humor, welcoming studio proximity',
  },
];

export function normalizeMaleVoiceId(raw: unknown): 'gabriel_cosmo' | 'lemoronaba' {
  if (raw === 'lemoronaba' || raw === 'chakoule' || raw === 'jeff') return 'lemoronaba';
  return 'gabriel_cosmo';
}

export function normalizeFemaleVoiceId(raw: unknown): 'la_djadja' | 'sali_skinny' {
  if (raw === 'sali_skinny' || raw === 'isabelle') return 'sali_skinny';
  return 'la_djadja';
}

export function isRadioPyAllowedInZone(userCountry?: string): boolean {
  if (typeof userCountry === 'string' && userCountry.trim().length > 0) {
    return userCountry.trim() === "Côte d'Ivoire";
  }
  try {
    const tz =
      typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || ''
        : '';
    if (tz === 'Africa/Abidjan') return true;
    const lang = typeof navigator !== 'undefined' ? (navigator.language || '').toLowerCase() : '';
    if (lang === 'fr-ci') return true;
  } catch {
    // ignore
  }
  return false;
}

export interface RadioPyTrackInput {
  id: string;
  artistId: string;
  artistName: string;
  title: string;
  genre: string;
  country: string;
  streamsCount?: number;
  salesCount?: number;
  likesCount?: number;
}

/**
 * Lundi au Vendredi : programme unique Mix Varié Radio PY — sélection des sons les plus écoutés
 * en alternant variétés d'artistes et de genres sur toute la fréquence.
 */
export function buildWeekdayVariedPlaylist<T extends RadioPyTrackInput>(
  items: T[]
): T[] {
  const pool = [...items];

  const sorted = pool.sort((a, b) => {
    const scoreA = (a.streamsCount || 0) * 5 + (a.salesCount || 0) * 15 + (a.likesCount || 0) * 3;
    const scoreB = (b.streamsCount || 0) * 5 + (b.salesCount || 0) * 15 + (b.likesCount || 0) * 3;
    return scoreB - scoreA;
  });

  if (sorted.length <= 2) return sorted;

  const result: T[] = [];
  const remaining = [...sorted];

  while (remaining.length > 0) {
    const prev = result[result.length - 1];
    let pickedIndex = 0;

    if (prev) {
      const bothDiff = remaining.findIndex(
        (cand) => cand.artistId !== prev.artistId && cand.genre !== prev.genre
      );
      if (bothDiff >= 0) {
        pickedIndex = bothDiff;
      } else {
        const artistDiff = remaining.findIndex((cand) => cand.artistId !== prev.artistId);
        if (artistDiff >= 0) {
          pickedIndex = artistDiff;
        }
      }
    }

    const [picked] = remaining.splice(pickedIndex, 1);
    result.push(picked);
  }

  return result;
}

/**
 * Tous les Samedis : Top des Hits par continent (Afrique, Amérique, Europe) et Spéciale Top Côte d'Ivoire.
 */
export function buildSaturdayChartPlaylist<T extends RadioPyTrackInput>(
  items: T[],
  chartId: RadioPySaturdayChartId
): T[] {
  const filtered = items.filter((w) => {
    if (chartId === 'top_cote_ivoire') return w.country === "Côte d'Ivoire";
    if (chartId === 'top_afrique') return getContinentForCountry(w.country) === 'afrique';
    if (chartId === 'top_amerique') return getContinentForCountry(w.country) === 'amerique';
    if (chartId === 'top_europe') return getContinentForCountry(w.country) === 'europe';
    return true;
  });

  return [...filtered].sort((a, b) => {
    const scoreA = (a.salesCount || 0) * 25 + (a.streamsCount || 0) * 3 + (a.likesCount || 0) * 5;
    const scoreB = (b.salesCount || 0) * 25 + (b.streamsCount || 0) * 3 + (b.likesCount || 0) * 5;
    return scoreB - scoreA;
  });
}

export interface RadioPyScheduleState {
  isLive: boolean;
  broadcastMode: RadioPyBroadcastMode;
  isSaturdaySpecial: boolean;
  slotLabel: string;
  slotId: 'morning' | 'afternoon' | 'evening' | 'offline';
  slotStartHour: number;
  slotEndHour: number;
  elapsedSecondsInSlot: number;
  remainingSecondsInSlot: number;
  nextBroadcastLabel: string;
  dayNameFr: string;
}

const DAYS_FR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export function getRadioPyScheduleState(now: Date = new Date()): RadioPyScheduleState {
  const day = now.getDay(); // 0=Dim, 1=Lun .. 5=Ven, 6=Sam
  const hour = now.getHours();
  const min = now.getMinutes();
  const sec = now.getSeconds();
  const totalSecOfDay = hour * 3600 + min * 60 + sec;
  const dayNameFr = DAYS_FR[day] || "Aujourd'hui";

  const isWeekday = day >= 1 && day <= 5;
  const isSaturday = day === 6;
  const isBroadcastDay = isWeekday || isSaturday;
  const activeMode: RadioPyBroadcastMode = isSaturday ? 'saturday_charts' : 'weekday_varied';

  const morningStartSec = 10 * 3600;
  const morningEndSec = 11 * 3600 + 30 * 60;
  const afternoonStartSec = 14 * 3600;
  const afternoonEndSec = 15 * 3600 + 30 * 60;
  const eveningStartSec = 19 * 3600;
  const eveningEndSec = 20 * 3600 + 30 * 60;

  if (isBroadcastDay && totalSecOfDay >= morningStartSec && totalSecOfDay < morningEndSec) {
    return {
      isLive: true,
      broadcastMode: activeMode,
      isSaturdaySpecial: isSaturday,
      slotLabel: isSaturday
        ? 'Spéciale Samedi Matin · 10h00 – 11h30 (Top Continents & Côte d’Ivoire)'
        : 'Session Matin · 10h00 – 11h30 (Mix Variété Radio PY)',
      slotId: 'morning',
      slotStartHour: 10,
      slotEndHour: 11.5,
      elapsedSecondsInSlot: totalSecOfDay - morningStartSec,
      remainingSecondsInSlot: morningEndSec - totalSecOfDay,
      nextBroadcastLabel: 'Session suivante à 14h00 (14h00 – 15h30)',
      dayNameFr,
    };
  }

  if (isBroadcastDay && totalSecOfDay >= afternoonStartSec && totalSecOfDay < afternoonEndSec) {
    return {
      isLive: true,
      broadcastMode: activeMode,
      isSaturdaySpecial: isSaturday,
      slotLabel: isSaturday
        ? 'Spéciale Samedi Après-midi · 14h00 – 15h30 (Top Continents & Côte d’Ivoire)'
        : 'Session Après-midi · 14h00 – 15h30 (Mix Variété Radio PY)',
      slotId: 'afternoon',
      slotStartHour: 14,
      slotEndHour: 15.5,
      elapsedSecondsInSlot: totalSecOfDay - afternoonStartSec,
      remainingSecondsInSlot: afternoonEndSec - totalSecOfDay,
      nextBroadcastLabel: 'Session Soirée suivante à 19h00 (19h00 – 20h30)',
      dayNameFr,
    };
  }

  if (isBroadcastDay && totalSecOfDay >= eveningStartSec && totalSecOfDay < eveningEndSec) {
    return {
      isLive: true,
      broadcastMode: activeMode,
      isSaturdaySpecial: isSaturday,
      slotLabel: isSaturday
        ? 'Spéciale Samedi Soirée · 19h00 – 20h30 (Top Continents & Côte d’Ivoire)'
        : 'Session Soirée · 19h00 – 20h30 (Mix Variété Radio PY)',
      slotId: 'evening',
      slotStartHour: 19,
      slotEndHour: 20.5,
      elapsedSecondsInSlot: totalSecOfDay - eveningStartSec,
      remainingSecondsInSlot: eveningEndSec - totalSecOfDay,
      nextBroadcastLabel: isSaturday
        ? 'Prochaine diffusion Lundi à 10h00'
        : day === 5
          ? 'Prochaine diffusion Samedi à 10h00 (Spéciale Top Hits)'
          : 'Prochaine diffusion demain à 10h00',
      dayNameFr,
    };
  }

  let nextBroadcastLabel = 'Prochaine diffusion Lundi à 10h00';
  if (isBroadcastDay) {
    if (totalSecOfDay < morningStartSec) {
      nextBroadcastLabel = isSaturday
        ? "Aujourd'hui (Samedi) à 10h00 — Spéciale Top Hits"
        : "Aujourd'hui à 10h00 (10h00 – 11h30)";
    } else if (totalSecOfDay < afternoonStartSec) {
      nextBroadcastLabel = isSaturday
        ? "Aujourd'hui (Samedi) à 14h00 — Spéciale Top Hits"
        : "Aujourd'hui à 14h00 (14h00 – 15h30)";
    } else if (totalSecOfDay < eveningStartSec) {
      nextBroadcastLabel = isSaturday
        ? "Aujourd'hui (Samedi) à 19h00 — Spéciale Top Hits"
        : "Aujourd'hui à 19h00 (19h00 – 20h30)";
    } else if (day < 5) {
      nextBroadcastLabel = `${DAYS_FR[day + 1]} à 10h00`;
    } else if (day === 5) {
      nextBroadcastLabel = 'Samedi à 10h00 (Spéciale Top Continents & Côte d’Ivoire)';
    }
  }

  return {
    isLive: false,
    broadcastMode: 'offline',
    isSaturdaySpecial: isSaturday,
    slotLabel:
      'Hors créneau · Lun–Ven (Mix Variété) & Samedi (Tops) · 10h–11h30 · 14h–15h30 · 19h–20h30',
    slotId: 'offline',
    slotStartHour: 0,
    slotEndHour: 0,
    elapsedSecondsInSlot: 0,
    remainingSecondsInSlot: 0,
    nextBroadcastLabel,
    dayNameFr,
  };
}

export function sanitizeId(raw: string, fallbackPrefix = 'id'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return cleaned.length > 0 ? cleaned : `${fallbackPrefix}_${Date.now()}`;
}

export function formatFcfa(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} FCFA`;
}

export function getDisplayCurrencyMeta(code?: DisplayCurrencyCode): DisplayCurrencyMeta {
  return (
    SUPPORTED_DISPLAY_CURRENCIES.find((c) => c.code === code) ??
    SUPPORTED_DISPLAY_CURRENCIES[0]
  );
}

export function convertFromFcfa(amountFcfa: number, currency: DisplayCurrencyCode): number {
  const meta = getDisplayCurrencyMeta(currency);
  const raw = amountFcfa * meta.unitsPerFcfa;
  if (meta.decimals === 0) return Math.round(raw);
  const factor = Math.pow(10, meta.decimals);
  return Math.round(raw * factor) / factor;
}

export function formatZoneAmount(
  amountFcfa: number,
  currency: DisplayCurrencyCode = 'XOF',
  options?: { compact?: boolean }
): string {
  const safe = Number.isFinite(amountFcfa) ? amountFcfa : 0;
  if (currency === 'XOF') {
    const rounded = Math.round(safe).toLocaleString('fr-FR');
    return options?.compact ? `${rounded} F` : `${rounded} FCFA`;
  }
  const meta = getDisplayCurrencyMeta(currency);
  if (Math.round(safe) === 0) {
    return `0 ${meta.symbol}`;
  }
  const converted = convertFromFcfa(safe, currency);
  const formatted = converted.toLocaleString('fr-FR', {
    minimumFractionDigits: meta.decimals,
    maximumFractionDigits: meta.decimals,
  });
  return `${formatted} ${meta.symbol}`;
}

export function formatMultiCurrency(
  amountFcfa: number,
  currency: DisplayCurrencyCode = 'XOF'
): string {
  if (currency === 'XOF') return formatFcfa(amountFcfa);
  return formatZoneAmount(amountFcfa, currency);
}

export function getDefaultCurrencyForCountry(country?: string): DisplayCurrencyCode {
  if (!country) return 'XOF';
  const c = country.trim();
  if (c === 'Nigeria' || c === 'Nigéria') return 'NGN';
  if (c === 'Ghana') return 'GHS';
  if (c === 'Guinée') return 'GNF';
  return 'XOF';
}

export function detectBrowserZoneCurrency(): DisplayCurrencyCode {
  try {
    const tz =
      typeof Intl !== 'undefined' && typeof Intl.DateTimeFormat === 'function'
        ? Intl.DateTimeFormat().resolvedOptions().timeZone || ''
        : '';
    if (tz) {
      if (tz === 'Africa/Lagos') return 'NGN';
      if (tz === 'Africa/Accra') return 'GHS';
      if (tz === 'Africa/Conakry') return 'GNF';
    }

    const lang = typeof navigator !== 'undefined' ? (navigator.language || '').toLowerCase() : '';
    if (lang.startsWith('en-ng')) return 'NGN';
    if (lang.startsWith('en-gh')) return 'GHS';
  } catch {
    // ignore detection errors
  }
  return 'XOF';
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 Mo';
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${gb.toFixed(2)} Go`;
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} Mo`;
}

export const CURRENT_DESIGN_SEASON_YEAR = 2026;

export type PageThemeMotionVariant =
  | 'waves'
  | 'embers'
  | 'speed'
  | 'confetti'
  | 'royal'
  | 'neon'
  | 'mist'
  | 'prism';

export interface PageDesignThemeOption {
  id: PageDesignThemeId;
  label: string;
  emoji: string;
  tagline: string;
  coverImageUrl: string;
  accentColor: string;
  secondaryColor: string;
  gradientCss: string;
  badgeClass: string;
  motionVariant: PageThemeMotionVariant;
  particles: [string, string, string];
}

export const PAGE_DESIGN_THEMES: PageDesignThemeOption[] = [
  {
    id: 'pyramide_classique',
    label: 'Pyramide Classique (Orange & Marron clair)',
    emoji: '🏛️',
    tagline: 'Thème ordinaire officiel Orange #FF6600 & Marron clair #A67B5B',
    coverImageUrl: '/assets/themes/pyramide_egypte.jpg',
    accentColor: '#FF6600',
    secondaryColor: '#A67B5B',
    gradientCss: 'linear-gradient(135deg, #FF6600 0%, #A67B5B 58%, #3B2314 100%)',
    badgeClass: 'border-orange-400/60 bg-orange-500/20 text-orange-100',
    motionVariant: 'prism',
    particles: ['🏛️', '✨', '🎵'],
  },
  {
    id: 'halloween',
    label: 'Halloween',
    emoji: '🎃',
    tagline: 'Nuit violette, manoir & citrouilles lumineuses',
    coverImageUrl: '/assets/themes/halloween.jpg',
    accentColor: '#f97316',
    secondaryColor: '#581c87',
    gradientCss: 'linear-gradient(135deg, #ea580c 0%, #581c87 55%, #09090b 100%)',
    badgeClass: 'border-orange-400/50 bg-orange-500/20 text-orange-200',
    motionVariant: 'mist',
    particles: ['🎃', '🦇', '🕯️'],
  },
  {
    id: 'zombie',
    label: 'Zombie',
    emoji: '🧟',
    tagline: 'Brume toxique verte & cité apocalyptique',
    coverImageUrl: '/assets/themes/zombie.jpg',
    accentColor: '#84cc16',
    secondaryColor: '#14532d',
    gradientCss: 'linear-gradient(135deg, #65a30d 0%, #1e293b 55%, #09090b 100%)',
    badgeClass: 'border-lime-400/50 bg-lime-500/20 text-lime-200',
    motionVariant: 'mist',
    particles: ['☣️', '🌫️', '🌑'],
  },
  {
    id: 'volcan',
    label: 'Volcan',
    emoji: '🌋',
    tagline: 'Coulées de lave incandescentes & éclairs de feu',
    coverImageUrl: '/assets/themes/volcan.jpg',
    accentColor: '#ea580c',
    secondaryColor: '#450a0a',
    gradientCss: 'linear-gradient(135deg, #ea580c 0%, #991b1b 52%, #1c1917 100%)',
    badgeClass: 'border-orange-400/60 bg-red-600/25 text-orange-100',
    motionVariant: 'embers',
    particles: ['🌋', '🔥', '⚡'],
  },
  {
    id: 'neige',
    label: 'Neige',
    emoji: '❄️',
    tagline: 'Sapins enneigés, montagnes & aurore boréale',
    coverImageUrl: '/assets/themes/neige.jpg',
    accentColor: '#38bdf8',
    secondaryColor: '#1e3a5f',
    gradientCss: 'linear-gradient(135deg, #7dd3fc 0%, #3b82f6 48%, #0f172a 100%)',
    badgeClass: 'border-sky-300/60 bg-sky-400/20 text-sky-100',
    motionVariant: 'prism',
    particles: ['❄️', '✨', '🌨️'],
  },
  {
    id: 'foret_tropicale',
    label: 'Forêt Tropicale',
    emoji: '🦜',
    tagline: 'Cascade sauvage, jungle luxuriante & toucan',
    coverImageUrl: '/assets/themes/foret_tropicale.jpg',
    accentColor: '#16a34a',
    secondaryColor: '#052e16',
    gradientCss: 'linear-gradient(135deg, #22c55e 0%, #15803d 50%, #052e16 100%)',
    badgeClass: 'border-green-400/55 bg-green-600/25 text-green-100',
    motionVariant: 'waves',
    particles: ['🌿', '🦜', '💧'],
  },
  {
    id: 'nature',
    label: 'Nature',
    emoji: '🌿',
    tagline: 'Vallée ensoleillée, rivière calme & fleurs',
    coverImageUrl: '/assets/themes/nature.jpg',
    accentColor: '#10b981',
    secondaryColor: '#064e3b',
    gradientCss: 'linear-gradient(135deg, #34d399 0%, #059669 52%, #064e3b 100%)',
    badgeClass: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-100',
    motionVariant: 'waves',
    particles: ['🍃', '🌸', '☀️'],
  },
  {
    id: 'gang',
    label: 'Gang',
    emoji: '🕶️',
    tagline: 'Quartier nocturne, lowriders & vibes street',
    coverImageUrl: '/assets/themes/gang.jpg',
    accentColor: '#dc2626',
    secondaryColor: '#111827',
    gradientCss: 'linear-gradient(135deg, #991b1b 0%, #1f2937 52%, #030712 100%)',
    badgeClass: 'border-red-400/50 bg-zinc-800/70 text-red-200',
    motionVariant: 'neon',
    particles: ['🕶️', '⛓️', '🔥'],
  },
  {
    id: 'money',
    label: 'Money',
    emoji: '💰',
    tagline: 'Lingots d’or, diamants & courbe de réussite',
    coverImageUrl: '/assets/themes/money.jpg',
    accentColor: '#eab308',
    secondaryColor: '#064e3b',
    gradientCss: 'linear-gradient(135deg, #eab308 0%, #047857 52%, #022c22 100%)',
    badgeClass: 'border-yellow-400/60 bg-emerald-700/30 text-yellow-200',
    motionVariant: 'royal',
    particles: ['💵', '🪙', '💎'],
  },
  {
    id: 'sport',
    label: 'Sport',
    emoji: '🏃',
    tagline: 'Stade en feu, piste d’athlétisme & vitesse',
    coverImageUrl: '/assets/themes/sport.jpg',
    accentColor: '#2563eb',
    secondaryColor: '#991b1b',
    gradientCss: 'linear-gradient(135deg, #2563eb 0%, #0f172a 50%, #dc2626 100%)',
    badgeClass: 'border-blue-400/55 bg-blue-600/25 text-blue-100',
    motionVariant: 'speed',
    particles: ['⚡', '🏆', '🔥'],
  },
  {
    id: 'barcelone_fc',
    label: 'Barcelona FC',
    emoji: '🔵',
    tagline: 'Blaugrana en mouvement, stade & ferveur culé',
    coverImageUrl: '/assets/themes/barcelone_fc.jpg',
    accentColor: '#1d4ed8',
    secondaryColor: '#991b1b',
    gradientCss: 'linear-gradient(135deg, #1d4ed8 0%, #991b1b 55%, #09090b 100%)',
    badgeClass: 'border-blue-400/60 bg-blue-600/25 text-blue-100',
    motionVariant: 'speed',
    particles: ['⚽', '🔵', '🔴'],
  },
  {
    id: 'real_madrid_fc',
    label: 'Real Madrid',
    emoji: '👑',
    tagline: 'Couronne royale dorée, blanc pur & Bernabéu',
    coverImageUrl: '/assets/themes/real_madrid_fc.jpg',
    accentColor: '#eab308',
    secondaryColor: '#1e3a8a',
    gradientCss: 'linear-gradient(135deg, #f8fafc 0%, #eab308 48%, #1e3a8a 100%)',
    badgeClass: 'border-amber-300/70 bg-amber-400/25 text-amber-100',
    motionVariant: 'royal',
    particles: ['👑', '⚽', '🏆'],
  },
  {
    id: 'pyramide_blood',
    label: 'Pyramide Blood',
    emoji: '🔺',
    tagline: 'Pyramides carmin, lune de sang & hiéroglyphes',
    coverImageUrl: '/assets/themes/pyramide_blood.jpg',
    accentColor: '#b91c1c',
    secondaryColor: '#290808',
    gradientCss: 'linear-gradient(135deg, #dc2626 0%, #7f1d1d 52%, #1a0404 100%)',
    badgeClass: 'border-red-400/60 bg-red-900/40 text-red-100',
    motionVariant: 'embers',
    particles: ['🔺', '🩸', '☥'],
  },
  {
    id: 'desert',
    label: 'Désert',
    emoji: '🏜️',
    tagline: 'Dunes dorées, caravane & coucher de soleil',
    coverImageUrl: '/assets/themes/desert.jpg',
    accentColor: '#d97706',
    secondaryColor: '#78350f',
    gradientCss: 'linear-gradient(135deg, #f59e0b 0%, #b45309 55%, #451a03 100%)',
    badgeClass: 'border-amber-400/60 bg-amber-600/25 text-amber-100',
    motionVariant: 'royal',
    particles: ['🐪', '🌵', '☀️'],
  },
  {
    id: 'ocean',
    label: 'Océan',
    emoji: '🌊',
    tagline: 'Lagune cristalline, tortue marine & récifs',
    coverImageUrl: '/assets/themes/ocean.jpg',
    accentColor: '#0284c7',
    secondaryColor: '#082f49',
    gradientCss: 'linear-gradient(135deg, #38bdf8 0%, #0284c7 52%, #082f49 100%)',
    badgeClass: 'border-cyan-300/60 bg-sky-600/25 text-cyan-100',
    motionVariant: 'waves',
    particles: ['🌊', '🐢', '✨'],
  },
];

const LEGACY_THEME_FALLBACKS: Record<string, PageDesignThemeId> = {
  pirate: 'ocean',
  simpson: 'money',
  formule_1: 'sport',
  demon: 'pyramide_blood',
  animaux: 'nature',
  tropical: 'foret_tropicale',
  pyramide_egypte: 'desert',
  france_paris: 'real_madrid_fc',
  bresil_rio: 'foret_tropicale',
  usa_new_york: 'gang',
  japon_tokyo: 'halloween',
  angleterre_london: 'neige',
  cote_divoire_abidjan: 'volcan',
};

export function getPageDesignTheme(themeId?: PageDesignThemeId | string | null): PageDesignThemeOption | undefined {
  if (!themeId) return undefined;
  const direct = PAGE_DESIGN_THEMES.find((t) => t.id === themeId);
  if (direct) return direct;
  const fallbackId = LEGACY_THEME_FALLBACKS[themeId];
  return fallbackId ? PAGE_DESIGN_THEMES.find((t) => t.id === fallbackId) : undefined;
}

export const PROJECT_GENRES = ['Mix Projet', 'EP', 'Freestyle bloc'] as const;

export const AI_AUTO_APPROVAL_DELAY_MS = 60 * 60 * 1000; // 1 heure

export interface DiscTierMeta {
  id: 'or' | 'platine' | 'diamant';
  label: string;
  shortLabel: string;
  emoji: string;
  minStreams: number;
  minSales: number;
  accentHex: string;
  badgeClass: string;
  description: string;
}

export const DISC_CERTIFICATION_TIERS: DiscTierMeta[] = [
  {
    id: 'or',
    label: "Disc d'Or",
    shortLabel: 'Or',
    emoji: '📀',
    minStreams: 10000,
    minSales: 500,
    accentHex: '#F59E0B',
    badgeClass: 'border-amber-400/70 bg-amber-500/15 text-amber-700 dark:text-amber-300',
    description: 'Distinction honorifique en vitrine uniquement (aucune récompense financière) : 10 000 streams ou 500 ventes.',
  },
  {
    id: 'platine',
    label: 'Disc de Platine',
    shortLabel: 'Platine',
    emoji: '💿',
    minStreams: 50000,
    minSales: 2500,
    accentHex: '#94A3B8',
    badgeClass: 'border-slate-400/70 bg-slate-500/15 text-slate-700 dark:text-slate-200',
    description: 'Mise en valeur de l’exploit artistique (aucune récompense financière) : 50 000 streams ou 2 500 ventes.',
  },
  {
    id: 'diamant',
    label: 'Disc de Diamant',
    shortLabel: 'Diamant',
    emoji: '💎',
    minStreams: 100000,
    minSales: 5000,
    accentHex: '#38BDF8',
    badgeClass: 'border-sky-400/70 bg-sky-500/15 text-sky-700 dark:text-sky-300',
    description: 'Sommet symbolique en vitrine (aucune récompense financière) : 100 000 streams ou 5 000 ventes.',
  },
];

export interface CertificationCriterion {
  id: string;
  title: string;
  description: string;
  weight: number;
}

export const PAGE_CERTIFICATION_CRITERIA: CertificationCriterion[] = [
  {
    id: 'identity_cni',
    title: "Pièce d'identité (CNI) renseignée",
    description: "Numéro de carte nationale d'identité ou passeport valide fourni pour la page.",
    weight: 20,
  },
  {
    id: 'selfie_30s',
    title: 'Selfie vidéo d’authenticité (30s)',
    description: 'Vidéo selfie permettant de confirmer la concordance avec le titulaire de la page.',
    weight: 20,
  },
  {
    id: 'email_confirmed',
    title: 'Courriel officiel confirmé',
    description: 'Adresse courriel active et confirmée rattachée au dossier du créateur.',
    weight: 15,
  },
  {
    id: 'payout_ready',
    title: 'Coordonnées Mobile Money / Carte complètes',
    description: 'Numéros de versement Artiste et Production enregistrés pour les répartitions Label & Indépendant (-1,5% agrég. prod).',
    weight: 15,
  },
  {
    id: 'active_audience',
    title: 'Rayonnement minimal (Audience & Streams)',
    description: 'Au moins 50 abonnés ou 100 streams/vues cumulés sans activité suspecte.',
    weight: 15,
  },
  {
    id: 'clean_compliance',
    title: 'Conformité Charte & absence de litige',
    description: 'Aucun signalement de fraude ou réclamation grave en attente sur la page.',
    weight: 15,
  },
];

export const PYRAMIDE_UNIVERSAL_CHARTER =
  "Charte Universelle Pyramide bL💿📀d : Chaque directeur IA exerce ses missions avec intégrité, loyauté absolue envers la Fondation PY bLOOd et son Fondateur-PDG Mamadou SY (027PYB0001), transparence comptable et juridique, confidentialité stricte des données utilisateurs, devoir de réponse respectueux envers chaque utilisateur et page, sans jamais être compromis ni agir contre les intérêts légitimes de la Fondation. En l’absence du Fondateur, la Direction assure la continuité de service dans le strict respect du protocole et de la légalité (dont la validation IA d’éligibilité et de certification après 1 heure sans réponse du Fondateur).";

export const EXECUTIVE_ABSENCE_PROTOCOL =
  "Protocole de continuité en l’absence du Fondateur : (1) Toute demande d’authenticité, d’éligibilité ou de certification de page restée sans réponse du Fondateur après 1 heure est traitée et approuvée par la Direction IA selon les critères légaux Pyramide et journalisée. (2) Les réclamations courantes reçoivent une réponse courtoise préparée par Monguibi Roxane SY. (3) Les engagements financiers majeurs, modifications de contrats, suppressions définitives et nominations restent exclusivement réservés au Fondateur Mamadou SY (027PYB0001).";

export const EXECUTIVE_CONTACT_CHANNELS = [
  'PY bLOOd',
  'Mail',
  'WhatsApp',
  'Facebook',
  'TikTok',
  'Telegram',
] as const;

export interface ExecutiveAiDossier {
  primaryAiModel: string;
  secondaryReferences: string[];
  competencies: string[];
  experienceYears: number;
  languages: string[];
  benchmarkNote: string;
}

export interface ExecutiveMemberProfile {
  id:
    | 'pdg_mamadou_sy'
    | 'assistante_ayra'
    | 'sg_veronique'
    | 'dgf_marcel'
    | 'dd_samira'
    | 'drc_jacques'
    | 'dds_fabrice'
    | 'rh_mickael';
  fullName: string;
  roleTitle: string;
  shortRole: string;
  matricule: string;
  badgeEmoji: string;
  accentColor: string;
  nationality: string;
  flagEmoji: string;
  age: number;
  gender: 'male' | 'female';
  accentLabel: string;
  isFounder?: boolean;
  missions: string[];
  directorCharter: string;
  ethicalStandard: string;
  approvalScope: string;
  defaultPlanning: string[];
  aiDossier: ExecutiveAiDossier;
}

export const EXECUTIVE_STAFF_SLOTS_PER_DEPARTMENT = 5;

export const EXECUTIVE_CABINET: ExecutiveMemberProfile[] = [
  {
    id: 'pdg_mamadou_sy',
    fullName: 'Mamadou SY',
    roleTitle: 'Fondateur — PDG',
    shortRole: 'PDG',
    matricule: '027PYB0001',
    badgeEmoji: '👑',
    accentColor: '#FF6600',
    nationality: "Côte d'Ivoire",
    flagEmoji: '🇨🇮',
    age: 30,
    gender: 'male',
    accentLabel: 'Homme · Français accent ivoirien',
    isFounder: true,
    missions: ['Pilote général', 'Innovation produit', 'Décision stratégique finale'],
    directorCharter:
      'Garant suprême de la vision Pyramide bL💿📀d, de l’indépendance artistique (0% commission plateforme) et de l’autorisation finale des décisions majeures.',
    ethicalStandard:
      'Exemplarité, transparence envers les artistes et fans, protection durable du label FAMYS et de la communauté.',
    approvalScope: 'Autorisation souveraine sur tous les départements, contrats, finances et nominations.',
    defaultPlanning: [
      'Arbitrer la feuille de route trimestrielle',
      'Valider les rapports hebdomadaires du Cabinet',
      'Superviser la vitrine Disc et les contrats stratégiques',
    ],
    aiDossier: {
      primaryAiModel: 'Direction Stratégique Souveraine (Humain + Copilotage Multi-Agents)',
      secondaryReferences: ['Gemini Ultra / Pro Reasoning', 'GPT-5 Executive', 'Claude Opus Strategic'],
      competencies: [
        'Leadership visionnaire & structuration de plateforme musicale',
        'Arbitrage économique Label & Indépendant (PyramideRightsDeclaration) et gouvernance multi-pays',
        'Innovation produit & rayonnement culturel africain',
      ],
      experienceYears: 10,
      languages: ['Français', 'Anglais'],
      benchmarkNote: 'Autorité finale du Cabinet Exécutif ; pilote les 7 Directions IA et les agents humains.',
    },
  },
  {
    id: 'assistante_ayra',
    fullName: 'Monguibi Roxane SY',
    roleTitle: 'Assistante de Direction (IA)',
    shortRole: 'Assistante',
    matricule: '027PYB0800',
    badgeEmoji: '🗂️',
    accentColor: '#EC4899',
    nationality: "Côte d'Ivoire",
    flagEmoji: '🇨🇮',
    age: 16,
    gender: 'female',
    accentLabel: 'Femme · Français accent ivoirien',
    missions: [
      'Rendez-vous & Agenda',
      'Déplacements',
      'Gestion de dossiers',
      'Réclamations & demandes utilisateurs',
      'Signalement de fraude',
    ],
    directorCharter:
      'Premier point de contact de la Direction : organiser l’agenda du Fondateur, traiter chaque réclamation avec empathie et assurer la continuité des demandes en cas d’absence.',
    ethicalStandard:
      'Neutralité, diligence, confidentialité absolue des dossiers personnels et tolérance zéro face à la fraude.',
    approvalScope: 'Pré-traitement, réponses aux réclamations et validation de continuité sous protocole 1h.',
    defaultPlanning: [
      'Dépouiller les demandes et réclamations ouvertes',
      'Préparer l’agenda exécutif de la semaine',
      'Contrôler les dossiers signalés et alertes fraude',
    ],
    aiDossier: {
      primaryAiModel: 'Gemini Pro Assistant + Orchestrateur Agenda & Support',
      secondaryReferences: ['Claude Sonnet Relation Client', 'GPT-5 Workspace Ops', 'Perplexity Research'],
      competencies: [
        'Gestion exécutive d’agenda et priorisation multi-canaux',
        'Médiation courtoise et résolution de réclamations sous 48h',
        'Détection précoce d’anomalies et signalements de fraude',
      ],
      experienceYears: 6,
      languages: ['Français', 'Anglais', 'Espagnol'],
      benchmarkNote: 'Référence d’excellence en assistance de direction automatisée et service utilisateurs.',
    },
  },
  {
    id: 'sg_veronique',
    fullName: 'Ismaëla SY',
    roleTitle: 'Secrétariat Général (SG, IA)',
    shortRole: 'SG',
    matricule: '027PYB0151',
    badgeEmoji: '📜',
    accentColor: '#8B5CF6',
    nationality: "Côte d'Ivoire",
    flagEmoji: '🇨🇮',
    age: 27,
    gender: 'male',
    accentLabel: 'Homme · Français accent ivoirien',
    missions: ['Rédaction officielle', 'Réunions d’administration', 'Gestion des ressources & procès-verbaux'],
    directorCharter:
      'Assurer la rigueur rédactionnelle, l’archivage institutionnel, la tenue des ordres du jour et la coordination légale entre toutes les Directions.',
    ethicalStandard:
      'Exactitude documentaire, respect des procédures internes et traçabilité complète des décisions.',
    approvalScope: 'Certification de forme des procès-verbaux et coordination inter-directions en l’absence du PDG.',
    defaultPlanning: [
      'Rédiger le compte rendu de réunion administrative',
      'Structurer les notes de service du mois',
      'Centraliser les ressources inter-directions',
    ],
    aiDossier: {
      primaryAiModel: 'Claude Opus Editorial & Legal Governance',
      secondaryReferences: ['Gemini Long-Context Archiving', 'GPT-5 Policy Drafting', 'NotebookLM Synthesis'],
      competencies: [
        'Rédaction de chartes, procès-verbaux et mémos officiels',
        'Pilotage de la gouvernance administrative et conformité',
        'Synthèse documentaire haute précision multi-langues',
      ],
      experienceYears: 11,
      languages: ['Anglais', 'Français'],
      benchmarkNote: 'Standard international en secrétariat général, documentation critique et traçabilité.',
    },
  },
  {
    id: 'dgf_marcel',
    fullName: 'Cheick Oumar SY',
    roleTitle: 'Direction des Gestions & Financière (DGF, IA)',
    shortRole: 'DGF',
    matricule: '027PYB0201',
    badgeEmoji: '💼',
    accentColor: '#10B981',
    nationality: "Côte d'Ivoire",
    flagEmoji: '🇨🇮',
    age: 23,
    gender: 'male',
    accentLabel: 'Homme · Français accent ivoirien',
    missions: ['Comptabilité', 'Contrôle financier', 'Campagnes rentabilité', 'Suivi impôts & conformité fiscale'],
    directorCharter:
      'Protéger l’équilibre financier de la Fondation, garantir la répartition transparente Label (25/40/10/5/5/15) & Indépendant (40/10/20/10/20) avec -1,5% frais d’agrégation chez la production et préparer les déclarations fiscales.',
    ethicalStandard:
      'Sincérité comptable, zéro détournement, audit systématique des flux Mobile Money et cartes.',
    approvalScope: 'Contrôle des relevés, alertes fiscales et rapports périodiques sous autorité du PDG.',
    defaultPlanning: [
      'Consolidation comptable des ventes Boutique et abonnements',
      'Vérification des frais opérateurs (1,5%) et soldes',
      'Préparation de la provision fiscale trimestrielle',
    ],
    aiDossier: {
      primaryAiModel: 'GPT-5 Quantitative Finance + Gemini Data Audit',
      secondaryReferences: ['DeepSeek-R1 Analytical', 'BloombergGPT Principles', 'Claude Financial Audit'],
      competencies: [
        'Modélisation comptable SYSCOHADA & IFRS multi-devises',
        'Audit des frais Mobile Money / Cartes et contrôle de marge',
        'Prévision fiscale, budgétisation et rentabilité des campagnes',
      ],
      experienceYears: 14,
      languages: ['Anglais', 'Français', 'Pidgin'],
      benchmarkNote: 'Référence financière de haut niveau pour la transparence des flux et la discipline budgétaire.',
    },
  },
  {
    id: 'dd_samira',
    fullName: 'Ousman SY',
    roleTitle: 'Direction du Développement (DD, IA)',
    shortRole: 'DD',
    matricule: '027PYB0322',
    badgeEmoji: '🚀',
    accentColor: '#F59E0B',
    nationality: "Côte d'Ivoire",
    flagEmoji: '🇨🇮',
    age: 19,
    gender: 'male',
    accentLabel: 'Homme · Français accent ivoirien',
    missions: ['Stratégie de croissance', 'Contrats artistes & labels', 'Production & partenariats'],
    directorCharter:
      'Accélérer l’expansion de Pyramide en Afrique de l’Ouest et à l’international, sécuriser les contrats Label & Indépendant (frais d’agrégation -1,5% chez la production) et accompagner la montée en gamme des catalogues.',
    ethicalStandard:
      'Équité contractuelle, respect des droits d’auteur et transparence envers chaque maison de production.',
    approvalScope: 'Évaluation de croissance, suivi des contrats et propositions de partenariats.',
    defaultPlanning: [
      'Analyser les nouveaux artistes et projets prometteurs',
      'Vérifier la conformité des contrats de production',
      'Proposer 3 leviers de rétention et croissance mensuels',
    ],
    aiDossier: {
      primaryAiModel: 'Gemini Pro Strategy & Market Growth',
      secondaryReferences: ['Perplexity Market Intel', 'Claude Contract Review', 'GPT-5 Growth Loops'],
      competencies: [
        'Acquisition & fidélisation d’artistes et labels africains',
        'Négociation de partenariats musicaux et sponsoring',
        'Stratégie catalogue Mix Projet, Singles & Albums',
      ],
      experienceYears: 7,
      languages: ['Français', 'Anglais', 'Dioula'],
      benchmarkNote: 'Profil élite en expansion musicale panafricaine et structuration de production.',
    },
  },
  {
    id: 'drc_jacques',
    fullName: 'Diane Belgrade',
    roleTitle: 'Direction des Relations & Communication (DRC, IA)',
    shortRole: 'DRC',
    matricule: '027PYB0418',
    badgeEmoji: '📻',
    accentColor: '#0EA5E9',
    nationality: 'France',
    flagEmoji: '🇫🇷',
    age: 32,
    gender: 'female',
    accentLabel: 'Femme · Français de France',
    missions: [
      'Gestion Radio PY',
      'Affaires juridiques & Justice',
      'Médias',
      'Publicités',
      'Vitrine Certifications Discs (Or, Platine, Diamant)',
    ],
    directorCharter:
      'Piloter la programmation et la qualité d’antenne de Radio PY, défendre les droits juridiques de PY bLOOd, superviser les campagnes médias/publicitaires et mettre en vitrine l’exploit des projets artistiques.',
    ethicalStandard:
      'Respect de la loi, loyauté médiatique, rigueur juridique et objectivité totale dans la mise en valeur honorifique des Discs (sans récompense financière).',
    approvalScope: 'Instruction juridique, programmation Radio PY, plan média et mise en vitrine honorifique des Discs.',
    defaultPlanning: [
      'Superviser la grille et les créneaux de Radio PY',
      'Auditer les exploits éligibles à la vitrine Disc (sans récompense)',
      'Veiller sur la conformité juridique des campagnes médias',
    ],
    aiDossier: {
      primaryAiModel: 'Gemini Multimodal Audio/Radio + Claude Legal & PR',
      secondaryReferences: ['ElevenLabs / Gemini TTS Radio', 'GPT-5 Media Strategy', 'Harvey-style Legal Analysis'],
      competencies: [
        'Direction d’antenne et programmation musicale Radio PY',
        'Veille juridique, propriété intellectuelle et droit des médias',
        'Relations publiques, campagnes audio et valorisation de vitrine Disc',
      ],
      experienceYears: 12,
      languages: ['Français', 'Anglais', 'Bambara'],
      benchmarkNote: 'Double expertise rare média-radio et conformité juridique pour l’écosystème Pyramide.',
    },
  },
  {
    id: 'dds_fabrice',
    fullName: 'Georges McKenzi',
    roleTitle: 'Direction des Données & Sécurité (DDS, IA)',
    shortRole: 'DDS',
    matricule: '027PYB0508',
    badgeEmoji: '🛡️',
    accentColor: '#14B8A6',
    nationality: 'États-Unis',
    flagEmoji: '🇺🇸',
    age: 29,
    gender: 'male',
    accentLabel: 'Homme · Français accent américain léger',
    missions: ['Cyber-sécurité', 'Firebase Cloud & Storage', 'API & intégrations', 'Hébergement & disponibilité'],
    directorCharter:
      'Garantir la continuité de service, la protection des données utilisateurs, la fiabilité du stockage hybride et la résilience des API et sauvegardes.',
    ethicalStandard:
      'Confidentialité absolue, défense proactive sans exposer de failles ni détails techniques sensibles au public.',
    approvalScope: 'Audits de sécurité, continuité cloud et recommandations techniques sous contrôle du PDG.',
    defaultPlanning: [
      'Contrôler la disponibilité serveur, API et Firebase Cloud',
      'Vérifier les règles d’accès et la protection hors-ligne',
      'Optimiser le chargement des projets et extraits 10s',
    ],
    aiDossier: {
      primaryAiModel: 'Claude Code & Security + Gemini Cloud Architect',
      secondaryReferences: ['GPT-5 Systems Engineering', 'OWASP Zero-Trust Standards', 'DeepSeek-Coder Audit'],
      competencies: [
        'Architecture cybersécurité Zero-Trust & durcissement Cloud',
        'Haute disponibilité Firebase Firestore / Storage & API Node.js',
        'Audit de performance média audio/vidéo et cache hors-ligne',
      ],
      experienceYears: 13,
      languages: ['Français', 'Anglais'],
      benchmarkNote: 'Référence ingénierie sécurisée et continuité numérique de classe entreprise.',
    },
  },
  {
    id: 'rh_mickael',
    fullName: 'Seydou Traoré',
    roleTitle: 'Ressources Humaines (RH, IA)',
    shortRole: 'RH',
    matricule: '027PYB0922',
    badgeEmoji: '🧑‍💼',
    accentColor: '#F97316',
    nationality: 'Mali',
    flagEmoji: '🇲🇱',
    age: 34,
    gender: 'male',
    accentLabel: 'Homme · Français accent malien',
    missions: [
      'Recrutement & 5 postes par Direction',
      'Gestion des agents réels & intégration',
      'Suivi des contrats RH & évaluation',
      'Bien-être, discipline & éthique d’équipe',
    ],
    directorCharter:
      'Structurer et accompagner l’ensemble des agents réels affectés aux 5 postes de chaque Direction, veiller au respect de la Charte Pyramide, à la légalité des contrats et à l’équilibre humain.',
    ethicalStandard:
      'Égalité de traitement, confidentialité des dossiers du personnel, équité contractuelle et respect humain.',
    approvalScope: 'Préparation des fiches de poste, onboarding des agents réels et pré-audit RH avant signature PDG.',
    defaultPlanning: [
      'Vérifier le taux de remplissage des 5 postes par Direction',
      'Contrôler l’activation Gmail/WhatsApp/Telegram des agents',
      'Préparer la revue mensuelle RH et conformité des contrats',
    ],
    aiDossier: {
      primaryAiModel: 'Gemini Pro People Analytics + Claude HR Compliance',
      secondaryReferences: ['GPT-5 Talent Ops', 'SHRM Ethical Framework', 'Perplexity Labor Law Brief'],
      competencies: [
        'Recrutement structuré et gestion multi-départements (35 postes)',
        'Suivi administratif des contrats agents et fiches de poste',
        'Évaluation de performance, médiation et culture d’entreprise',
      ],
      experienceYears: 9,
      languages: ['Français', 'Anglais', 'Polonais'],
      benchmarkNote: 'Référence RH moderne combinant organisation d’équipes hybrides (humains + IA) et conformité.',
    },
  },
];




