import type {
  DisplayCurrencyCode,
  MusicalGenre,
  PaymentOperator,
  PayoutChannelId,
  SubscriptionPlanId,
} from '../shared/pyramideLogic';

export type AccountType = 'fan' | 'artist' | 'organizer';
export type EligibilityStatus = 'pending' | 'approved' | 'suspended';
export type CertificationStatus = 'none' | 'pending' | 'approved' | 'rejected';

export type PlatformThemeStyle = 'classic' | 'pyblood' | 'cyber_pro' | 'obsidian_gold' | 'emerald_vault';

export interface PlatformConfig {
  appName: string;
  slogan: string;
  legalStatus: string;
  officialUrl: string;
  rccm: string;
  cepici: string;
  phone: string;
  gmail: string;
  facebook: string;
  whatsapp: string;
  instagram: string;
  tiktok: string;
  fax: string;
  primaryColor: string;
  secondaryColor: string;
  backgroundColor?: string;
  surfaceColor?: string;
  logoUrl?: string;
  themeStyle?: PlatformThemeStyle;
  themeAnimationUrl?: string;
  themeAnimationName?: string;
  themeAnimationType?: 'video' | 'image' | 'none';
  heroBannerTitle: string;
  heroBannerSubtitle: string;
  footerText?: string;
  termsText?: string;
  conditionsHash?: string;
  cyberShieldEnabled?: boolean;
  antiPiracyStrictMode?: boolean;
  watermarkDrmEnabled?: boolean;
  preLaunchMode?: boolean;
  hiddenPromoIds?: string[];
  updatedAt?: string;
}

export interface PlatformFinanceConfig {
  bankName: string;
  accountHolder: string;
  ibanOrAccountNumber: string;
  swiftBic: string;
  mobileMoneySettlementNumber: string;
  apiCleAccountLabel?: string;
  apiCleAccountNumber?: string;
  cinetpayAccountLabel?: string;
  cinetpayAccountNumber?: string;
  flutterwaveAccountLabel?: string;
  flutterwaveAccountNumber?: string;
  gatewayFeeTransparencyNote?: string;
  updatedAt?: string;
}

export interface UserPublicProfile {
  uid: string;
  displayName: string;
  firstName: string;
  lastName: string;
  accountType: AccountType;
  country: string;
  photoUrl?: string;
  adFreeUntil?: string | null;
  storageLimitBytes: number;
  storageUsedBytes: number;
  notificationsEnabled?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  addressId: string;
  birthDate: string;
  acceptedTerms: boolean;
  acceptedTermsAt?: string;
  conditionsHash?: string;
  updatedAt?: unknown;
}

export type PageDesignThemeId =
  | 'pyramide_classique'
  | 'halloween'
  | 'zombie'
  | 'volcan'
  | 'neige'
  | 'foret_tropicale'
  | 'nature'
  | 'gang'
  | 'money'
  | 'sport'
  | 'barcelone_fc'
  | 'real_madrid_fc'
  | 'pyramide_blood'
  | 'desert'
  | 'ocean'
  | 'pirate'
  | 'simpson'
  | 'formule_1'
  | 'demon'
  | 'animaux'
  | 'tropical'
  | 'pyramide_egypte'
  | 'france_paris'
  | 'bresil_rio'
  | 'usa_new_york'
  | 'japon_tokyo'
  | 'angleterre_london'
  | 'cote_divoire_abidjan';

export type ArtistPayoutMode = 'direct' | 'scheduled';

export interface ArtistPage {
  id: string;
  ownerId: string;
  stageName: string;
  genre: MusicalGenre | string;
  country: string;
  bio?: string;
  photoUrl?: string;
  bannerUrl?: string;
  accentColor?: string;
  secondaryColor?: string;
  designThemeId?: PageDesignThemeId | '';
  designThemeMode?: 'day' | 'night';
  designYear?: number;
  productionName: string;
  artistTransactionNumber: string;
  productionTransactionNumber: string;
  artistPayoutChannel?: PayoutChannelId;
  productionPayoutChannel?: PayoutChannelId;
  payoutMode?: ArtistPayoutMode;
  scheduledPayoutAmountFcfa?: number;
  artistSharePercent: number;
  productionSharePercent: number;
  artistRegime?: ArtistDistributionRegime;
  hasManager?: boolean;
  hasPublisher?: boolean;
  hasFeaturing?: boolean;
  splitBreakdown?: ArtistSplitBreakdown;
  isCertified: boolean;
  certificationStatus: CertificationStatus;
  eligibilityStatus: EligibilityStatus;
  subscriptionPlan: SubscriptionPlanId | 'none';
  subscriptionExpiresAt?: string | null;
  streamsCount: number;
  salesCount: number;
  viewsCount: number;
  likesCount: number;
  followersCount: number;
  cniNumber?: string;
  selfieVideoUrl?: string;
  authenticityEmail?: string;
  emailConfirmed?: boolean;
  authenticityStatus?: 'none' | 'pending' | 'verified' | 'rejected';
  authenticitySubmittedAt?: string;
  autoApprovedByAi?: boolean;
  autoApprovedAt?: string;
  awardedDiscsCount?: number;
  // Formalité obligatoire d'éligibilité : Contrat professionnel de déclaration de droits (JSON)
  rightsDeclarationCompleted?: boolean;
  rightsDeclarationRef?: string;
  copyrightContractAccepted?: boolean;
  copyrightContractAcceptedAt?: string;
  copyrightContractSignature?: string;
  copyrightIdType?: 'CNI' | 'PASSPORT' | 'RCCM' | 'OTHER';
  copyrightIdNumber?: string;
  // Contrat facultatif de partenariat avec la structure Pyramide (10% frais)
  pyramidePartnerActive?: boolean;
  pyramideFeePercent?: number;
  pyramidePartnerAcceptedAt?: string;
  pyramidePartnerSignature?: string;
  pyramideBoostEnabled?: boolean;
  pyramideFreeSubscription?: boolean;
  pyramideSubscribersAdFree?: boolean;
  subscriptionIsFreePartner?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ArtistLegalContract {
  artistId: string;
  ownerId: string;
  artistLastName: string;
  artistFirstName: string;
  artistStageName: string;
  artistBirthDate: string;
  artistGenre: string;
  artistPhone: string;
  artistEmail: string;
  artistTransactionNumber: string;
  artistSharePercent: number;
  prodLastName: string;
  prodFirstName: string;
  prodCompanyName: string;
  prodBirthDate: string;
  prodPhone: string;
  prodEmail: string;
  prodTransactionNumber: string;
  artistPayoutChannel?: PayoutChannelId;
  prodPayoutChannel?: PayoutChannelId;
  payoutMode?: ArtistPayoutMode;
  scheduledPayoutAmountFcfa?: number;
  prodSharePercent: number;
  artistRegime?: ArtistDistributionRegime;
  hasManager?: boolean;
  hasPublisher?: boolean;
  hasFeaturing?: boolean;
  splitBreakdown?: ArtistSplitBreakdown;
  copyrightContractAccepted?: boolean;
  copyrightContractAcceptedAt?: string;
  copyrightContractSignature?: string;
  copyrightIdType?: 'CNI' | 'PASSPORT' | 'RCCM' | 'OTHER';
  copyrightIdNumber?: string;
  copyrightGuaranteesAccepted?: boolean;
  pyramidePartnerActive?: boolean;
  pyramideFeePercent?: number;
  pyramidePartnerAcceptedAt?: string;
  pyramidePartnerSignature?: string;
  updatedAt?: unknown;
}

export type ArtistDistributionRegime = 'label' | 'independent';

export interface ArtistSplitBreakdown {
  regime: ArtistDistributionRegime;
  artistPct: number;
  productionPct: number;
  beatmakerPct: number;
  managerPct: number;
  publisherPct: number;
  featuredPct: number;
  aggregationFeePct: number;
  productionNetPct: number;
  hasManager: boolean;
  hasPublisher: boolean;
  hasFeaturing: boolean;
  totalPct: number;
}

export type RightsDeclarationStatus =
  | 'pending_review'
  | 'approved'
  | 'suspended_dispute'
  | 'rejected';

export type RightsBeneficiaryRole =
  | 'artist'
  | 'producer_label'
  | 'beatmaker_composer'
  | 'manager'
  | 'lyricist'
  | 'featured'
  | 'publisher';

export interface RightsDeclarationBeneficiary {
  role: RightsBeneficiaryRole;
  legal_name: string;
  payout_identifier: string;
  share_pct: number;
  written_consent: boolean;
  optional_role?: boolean;
  fee_bearer?: boolean;
}

export type MandatoryGuaranteeKey =
  | 'master_rights_verified'
  | 'composition_rights_verified'
  | 'no_unauthorized_samples'
  | 'no_conflicting_exclusivity'
  | 'visuals_and_likeness_cleared'
  | 'no_illegal_content';

export interface RightsProofFile {
  name: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
}

export interface PyramideRightsDeclaration {
  dossier_ref: string;
  submitted_at: string;
  status: RightsDeclarationStatus;
  artist_regime: ArtistDistributionRegime;
  declarant: {
    legal_name: string;
    stage_or_company_name?: string;
    role: 'independent_artist' | 'producer_label' | 'publisher' | 'manager_proxy';
    proxy_mandate_attached: boolean;
    id_type: 'CNI' | 'PASSPORT' | 'RCCM' | 'OTHER';
    id_number: string;
    address: {
      street_or_commune: string;
      city: string;
      country: string;
    };
    phone: string;
    email?: string;
    payout_account: {
      method: 'orange_money' | 'mtn_momo' | 'wave' | 'bank_transfer' | 'aggregator';
      identifier: string;
    };
  };
  work: {
    title: string;
    format: 'single' | 'ep' | 'mixtape' | 'album' | 'video_clip';
    track_count: number;
    main_artists: string[];
    featured_artists: string[];
    release_date?: string;
    isrc?: string;
    iswc?: string;
    cmo_registration: {
      declared: boolean;
      organization?: string;
      reference_number?: string;
    };
  };
  rights_guarantees: {
    master_rights_verified: boolean;
    composition_rights_verified: boolean;
    no_unauthorized_samples: boolean;
    sample_licenses_attached: boolean;
    no_conflicting_exclusivity: boolean;
    visuals_and_likeness_cleared: boolean;
    no_illegal_content: boolean;
    /** 1 fichier obligatoire (PDF ou image) pour chacune des 6 garanties obligatoires. */
    guarantee_proof_files?: Partial<Record<MandatoryGuaranteeKey, RightsProofFile>>;
    /** Ancien champ global conservé pour compatibilité ascendante. */
    guarantees_proof_file?: RightsProofFile;
  };
  splits: {
    artist_regime: ArtistDistributionRegime;
    has_manager: boolean;
    has_publisher: boolean;
    has_featuring: boolean;
    unit_price_xof: number;
    payment_fees_deducted_first: boolean;
    aggregation_fee_pct: number;
    aggregation_fee_bearer: 'production';
    platform_commission_pct: number;
    payout_cycle_days: number;
    freeze_on_internal_dispute: boolean;
    beneficiaries: RightsDeclarationBeneficiary[];
  };
  distribution_license: {
    exclusive: boolean;
    modes: Array<'unit_sale' | 'subscription_streaming' | 'encrypted_offline_galerie_py'>;
    territories: string[];
    term_months: number;
    auto_renew: boolean;
    notice_days: number;
    anti_fraud_accepted: boolean;
  };
  dispute_protocol: {
    active_claim: boolean;
    funds_frozen: boolean;
    claim_notes?: string;
    takedown_response_business_days: number;
    amicable_resolution_days: number;
    governing_law: string;
    jurisdiction: string;
  };
  attachments_checklist: {
    id_or_rccm: boolean;
    proxy_mandate: boolean;
    master_proof: boolean;
    cmo_certificate: boolean;
    feat_and_coauthor_clearances: boolean;
    audio_artwork_credits: boolean;
  };
  signatures: {
    declarant_certified: boolean;
    declarant_signed_at: string;
    reviewer_name?: string;
    reviewer_role?: string;
    reviewer_approved_at?: string;
  };
}

export interface RightsDeclarationRecord extends PyramideRightsDeclaration {
  id: string;
  artistId: string;
  ownerId: string;
  artistName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProductionChangeDeclaration {
  id?: string;
  artistId: string;
  ownerId: string;
  previousProductionName: string;
  newProdLastName: string;
  newProdFirstName: string;
  newProdCompanyName: string;
  newProdBirthDate: string;
  newProdPhone: string;
  newProdEmail: string;
  newProdTransactionNumber: string;
  newArtistSharePercent: number;
  newProdSharePercent: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: unknown;
}

export type SocialMediaType = 'text' | 'image' | 'video';

export interface ArtistPost {
  id: string;
  artistId: string;
  ownerId: string;
  artistName: string;
  mediaType: SocialMediaType;
  title: string;
  content: string;
  mediaUrl?: string;
  durationSeconds?: number;
  likesCount: number;
  viewsCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PostComment {
  id: string;
  postId: string;
  artistId: string;
  authorUid: string;
  authorName: string;
  content: string;
  artistReply?: string;
  repliedAt?: string;
  editedAt?: unknown;
  createdAt?: unknown;
}

export interface ArtistStory {
  id: string;
  artistId: string;
  ownerId: string;
  artistName: string;
  mediaType: SocialMediaType;
  title: string;
  caption: string;
  mediaUrl?: string;
  durationSeconds?: number;
  trimStartSec?: number;
  trimEndSec?: number;
  likesCount?: number;
  accentColor: string;
  createdAt?: unknown;
  expiresAt?: unknown;
}

export interface StoryLikeRecord {
  uid: string;
  storyId: string;
  artistId: string;
  displayName: string;
  photoUrl?: string;
  createdAt?: unknown;
}

export type OrganizerCategory = 'event_organizer' | 'company_enterprise';
export type AnnouncementType = 'event' | 'company_promo';

export interface OrganizerPage {
  id: string;
  ownerId: string;
  organizationName: string;
  pageCategory?: OrganizerCategory;
  country: string;
  description?: string;
  photoUrl?: string;
  bannerUrl?: string;
  accentColor?: string;
  secondaryColor?: string;
  designThemeId?: PageDesignThemeId | '';
  designThemeMode?: 'day' | 'night';
  designYear?: number;
  isCertified?: boolean;
  certificationStatus?: CertificationStatus;
  eligibilityStatus: EligibilityStatus;
  autoApprovedByAi?: boolean;
  autoApprovedAt?: string;
  subscriptionPlan: SubscriptionPlanId | 'none';
  subscriptionExpiresAt?: string | null;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EventAnnouncement {
  id: string;
  organizerId: string;
  ownerId: string;
  organizationName: string;
  announcementType?: AnnouncementType;
  mediaType: SocialMediaType;
  title: string;
  description: string;
  mediaUrl?: string;
  durationSeconds?: number;
  eventDate: string;
  location: string;
  country: string;
  ticketPricingSummary: string;
  viewsCount?: number;
  likesCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
  expiresAt?: unknown;
}

export interface AnnouncementComment {
  id: string;
  announcementId: string;
  organizerId: string;
  authorUid: string;
  authorName: string;
  content: string;
  editedAt?: unknown;
  createdAt?: unknown;
}

export type WorkType = 'single' | 'mixtape' | 'album' | 'clip';
export type ProjectGenre = 'Mix Projet' | 'Mixtape' | 'EP' | 'Freestyle bloc';

export interface WorkTrackItem {
  trackNumber: number;
  title: string;
  audioUrl: string;
  backupAudioUrl?: string;
  coverUrl: string;
  sizeBytes: number;
  lyrics?: string;
}

export interface MusicalWork {
  id: string;
  artistId: string;
  ownerId: string;
  artistName: string;
  productionName: string;
  title: string;
  projectName?: string;
  projectGenre?: ProjectGenre | string;
  workType: WorkType;
  linkedSingleId?: string;
  genre: string;
  country: string;
  releaseDate: string;
  priceFcfa: number;
  transactionNumber: string;
  lyrics?: string;
  coverUrl: string;
  mediaSourceUrl: string;
  backupMediaSourceUrl?: string;
  tracks?: WorkTrackItem[];
  sizeBytes: number;
  streamsCount: number;
  salesCount: number;
  viewsCount: number;
  likesCount: number;
  ratingSum?: number;
  ratingCount?: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GalerieItem {
  id: string;
  uid: string;
  workId: string;
  artistId: string;
  title: string;
  projectName?: string;
  projectGenre?: ProjectGenre | string;
  artistName: string;
  productionName: string;
  workType: WorkType;
  linkedSingleId?: string;
  transactionNumber: string;
  pricePaidFcfa: number;
  archived: boolean;
  isFavorite: boolean;
  sizeBytes: number;
  lyrics?: string;
  coverUrl?: string;
  mediaSourceUrl?: string;
  backupMediaSourceUrl?: string;
  tracks?: WorkTrackItem[];
  tracksCount?: number;
  drmToken: string;
  purchasedAt?: unknown;
  updatedAt?: unknown;
}

export interface TransactionRecord {
  id: string;
  buyerUid: string;
  txType: 'work_purchase' | 'artist_subscription' | 'organizer_subscription' | 'ad_free_pass' | 'storage_extension';
  operator: PaymentOperator;
  grossAmountFcfa: number;
  discountFcfa?: number;
  superfanDiscountFcfa?: number;
  operatorFeeFcfa: number;
  operatorFeePercent: number;
  groupedDiscountApplied: boolean;
  artistId?: string;
  artistOwnerId?: string;
  artistTransactionNumber?: string;
  artistShareFcfa?: number;
  artistSharePercent?: number;
  productionName?: string;
  productionTransactionNumber?: string;
  productionShareFcfa?: number;
  productionSharePercent?: number;
  pyramideFeeFcfa?: number;
  pyramideFeePercent?: number;
  appRevenueFcfa: number;
  referenceCode: string;
  itemsCount: number;
  integritySeal?: string;
  displayCurrency?: DisplayCurrencyCode;
  gatewayProvider?: string;
  status: 'completed';
  createdAt?: unknown;
}

export interface AdCampaign {
  id: string;
  partnerName: string;
  partnerLogoUrl: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  title: string;
  body?: string;
  ctaLabel?: string;
  active: boolean;
  impressions: number;
  expiresAt?: unknown;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserNotification {
  id: string;
  uid: string;
  title: string;
  body: string;
  category: 'artist_post' | 'comment_reply' | 'promo' | 'system';
  read: boolean;
  createdAt?: unknown;
}

export interface FollowRelation {
  uid: string;
  pageId: string;
  pageType: 'artist' | 'organizer';
  pageName: string;
  createdAt?: unknown;
}

export interface PageFanRecord {
  artistId: string;
  fanUid: string;
  fanName: string;
  country: string;
  purchasesCount?: number;
  likesCount?: number;
  streamsCount?: number;
  commentsCount?: number;
  sharesCount?: number;
  superfanCertified?: boolean;
  superfanCertifiedAt?: string;
  superfanExpiresAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SuperfanBadge {
  artistId: string;
  artistOwnerId: string;
  artistName: string;
  fanUid: string;
  certifiedAt: string;
  expiresAt: string;
  discountPercent: number;
}

export type SupportRequestCategory =
  | 'reclamation'
  | 'demande'
  | 'paiement'
  | 'certification'
  | 'technique'
  | 'retour_test';

export type SupportRequestStatus = 'open' | 'in_review' | 'resolved' | 'closed';

export interface SupportRequest {
  id: string;
  ownerId: string;
  pageId: string;
  pageType: 'artist' | 'organizer' | 'user';
  pageName: string;
  category: SupportRequestCategory;
  subject: string;
  message: string;
  status: SupportRequestStatus;
  adminReply?: string;
  respondedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AiAssistantMode = 'user' | 'page';

export interface AiAssistantMessage {
  role: 'user' | 'model';
  text: string;
  timestamp: string;
}

export type RadioPyMaleVoiceId = 'gabriel_cosmo' | 'lemoronaba';
export type RadioPyFemaleVoiceId = 'la_djadja' | 'sali_skinny';
export type RadioPyVoiceId = RadioPyMaleVoiceId | RadioPyFemaleVoiceId;

export interface RadioPyAdSpot {
  slotNumber: number;
  title: string;
  audioUrl: string;
}

export interface RadioPyProgramTrack {
  slotNumber: number;
  title: string;
  artistName: string;
  audioUrl: string;
}

export interface RadioPyConfig {
  enabledCoteDIvoireOnly: boolean;
  radioPhoneNumber: string;
  callCostFcfa: number;
  dailyCoverUrl?: string;
  dailyCoverTitle?: string;
  scriptPrompt: string;
  animationScript: string;
  programAudioTracks?: RadioPyProgramTrack[];
  adSpots: RadioPyAdSpot[];
  adAudioUrl?: string;
  adAudioTitle?: string;
  adCount: number;
  maleVoiceId: RadioPyMaleVoiceId;
  femaleVoiceId: RadioPyFemaleVoiceId;
  updatedAt?: string;
}

export interface RadioVoiceCallRecord {
  id: string;
  callerUid: string;
  callerName: string;
  hostDuo: string;
  costFcfa: number;
  durationSeconds: number;
  country: string;
  referenceCode: string;
  transcriptSummary?: string;
  status: 'ringing' | 'live' | 'completed';
  createdAt?: unknown;
}

export type DiscTier = 'or' | 'platine' | 'diamant';

export interface DiscCertificationRecord {
  id: string;
  artistId: string;
  artistOwnerId: string;
  artistName: string;
  workId?: string;
  projectTitle: string;
  tier: DiscTier;
  streamsAtAward: number;
  salesAtAward: number;
  awardedBy: string;
  note?: string;
  awardedAt?: unknown;
  updatedAt?: unknown;
}

export type ExecutiveMemberId =
  | 'pdg_mamadou_sy'
  | 'assistante_ayra'
  | 'sg_veronique'
  | 'dgf_marcel'
  | 'dd_samira'
  | 'drc_jacques'
  | 'dds_fabrice'
  | 'rh_mickael';

export type ExecutiveReportPeriod = 'hebdomadaire' | 'mensuel' | 'trimestriel' | 'semestriel' | 'annuel';

export interface ExecutiveMessage {
  id: string;
  memberId: ExecutiveMemberId;
  role: 'founder' | 'ai';
  text: string;
  channel?: 'PY bLOOd' | 'Mail' | 'WhatsApp' | 'Facebook' | 'TikTok' | 'Telegram';
  editedAt?: string;
  createdAt?: unknown;
}

export interface ExecutivePlanItem {
  id: string;
  memberId: ExecutiveMemberId;
  title: string;
  dueDate: string;
  priority: 'normale' | 'haute' | 'urgente';
  done: boolean;
  createdAt?: unknown;
}

export interface ExecutiveNote {
  id: string;
  memberId: ExecutiveMemberId;
  content: string;
  author: string;
  createdAt?: unknown;
}

export interface ExecutiveStatement {
  id: string;
  memberId: ExecutiveMemberId;
  period: ExecutiveReportPeriod;
  title: string;
  body: string;
  createdAt?: unknown;
}

export interface StaffAgentRecord {
  id: string;
  departmentId: Exclude<ExecutiveMemberId, 'pdg_mamadou_sy'>;
  departmentName: string;
  slotNumber: number;
  positionTitle: string;
  fullName: string;
  matricule: string;
  protocolNote?: string;
  active: boolean;
  gmail?: string;
  whatsapp?: string;
  telegram?: string;
  phone?: string;
  connectedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ExecutiveContractCategory = 'direction_ia' | 'professionnel' | 'agent_personnel';
export type ExecutiveContractStatus = 'actif' | 'en_revision' | 'archive';

export interface ExecutiveContractRecord {
  id: string;
  category: ExecutiveContractCategory;
  title: string;
  counterpartyName: string;
  departmentId: ExecutiveMemberId;
  startDate: string;
  endDate: string;
  status: ExecutiveContractStatus;
  clausesSummary: string;
  documentUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExecutiveProfileOverride {
  memberId: ExecutiveMemberId;
  photoUrl?: string;
  updatedAt?: unknown;
}

export type ExecutiveMeetingStatus = 'planifiee' | 'en_cours' | 'terminee';
export type ExecutiveMeetingRequester = 'pdg' | 'assistante' | 'sg';

export interface ExecutiveMeetingRecord {
  id: string;
  title: string;
  agenda: string;
  scheduledAt: string;
  requestedBy: ExecutiveMeetingRequester;
  participantIds: ExecutiveMemberId[];
  status: ExecutiveMeetingStatus;
  minutesSummary?: string;
  minutesGeneratedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExecutiveMeetingMessage {
  id: string;
  meetingId: string;
  senderRole: 'founder' | 'director' | 'system';
  senderMemberId?: ExecutiveMemberId;
  senderName: string;
  text: string;
  createdAt?: unknown;
}

