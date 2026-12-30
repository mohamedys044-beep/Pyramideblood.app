import type {
  ArtistDistributionRegime,
  ArtistPage,
  MandatoryGuaranteeKey,
  PyramideRightsDeclaration,
  RightsDeclarationBeneficiary,
  RightsProofFile,
} from '../types/pyramide';
import {
  INDEPENDENT_SPLIT_RULES,
  LABEL_SPLIT_RULES,
  computeArtistRegimeSplits,
} from './pyramideLogic';

export const MANDATORY_GUARANTEE_KEYS: readonly MandatoryGuaranteeKey[] = [
  'master_rights_verified',
  'composition_rights_verified',
  'no_unauthorized_samples',
  'no_conflicting_exclusivity',
  'visuals_and_likeness_cleared',
  'no_illegal_content',
] as const;

export const MANDATORY_GUARANTEE_LABELS: Record<MandatoryGuaranteeKey, string> = {
  master_rights_verified: 'Droits master',
  composition_rights_verified: 'Droits de composition',
  no_unauthorized_samples: 'Absence de samples non autorisés',
  no_conflicting_exclusivity: 'Absence d’exclusivité contradictoire',
  visuals_and_likeness_cleared: 'Visuels et droits à l’image',
  no_illegal_content: 'Conformité du contenu',
};

export function isAllowedProofFile(proof: RightsProofFile | undefined): boolean {
  if (!proof || !proof.url || !proof.name) return false;
  const mime = String(proof.mimeType || '').toLowerCase();
  return (
    mime === 'application/pdf' ||
    mime.startsWith('image/') ||
    /\.(pdf|png|jpe?g|webp|gif)$/i.test(proof.name)
  );
}

/**
 * Schéma JSON officiel PyramideRightsDeclaration (Draft 2020-12)
 * intégrant les nouvelles procédures de répartition Label & Indépendant
 * et les frais d'agrégation (-1,5%) chez la production.
 */
export const PYRAMIDE_RIGHTS_DECLARATION_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'PyramideRightsDeclaration',
  type: 'object',
  required: [
    'dossier_ref',
    'submitted_at',
    'status',
    'artist_regime',
    'declarant',
    'work',
    'rights_guarantees',
    'splits',
    'distribution_license',
    'dispute_protocol',
    'attachments_checklist',
    'signatures',
  ],
  properties: {
    dossier_ref: {
      type: 'string',
      pattern: '^PY-\\d{4}-[A-Z0-9-]+$',
      example: 'PY-2026-001',
    },
    submitted_at: {
      type: 'string',
      format: 'date-time',
    },
    status: {
      type: 'string',
      enum: ['pending_review', 'approved', 'suspended_dispute', 'rejected'],
    },
    artist_regime: {
      type: 'string',
      enum: ['label', 'independent'],
      description:
        "Régime de répartition applicable : 'label' (Artiste de Label) ou 'independent' (Artiste Indépendant).",
    },
    declarant: {
      type: 'object',
      required: [
        'legal_name',
        'role',
        'id_type',
        'id_number',
        'address',
        'phone',
        'payout_account',
      ],
      properties: {
        legal_name: { type: 'string' },
        stage_or_company_name: { type: 'string' },
        role: {
          type: 'string',
          enum: ['independent_artist', 'producer_label', 'publisher', 'manager_proxy'],
        },
        proxy_mandate_attached: { type: 'boolean', default: false },
        id_type: { type: 'string', enum: ['CNI', 'PASSPORT', 'RCCM', 'OTHER'] },
        id_number: { type: 'string' },
        address: {
          type: 'object',
          properties: {
            street_or_commune: { type: 'string' },
            city: { type: 'string' },
            country: { type: 'string' },
          },
        },
        phone: { type: 'string' },
        email: { type: 'string', format: 'email' },
        payout_account: {
          type: 'object',
          required: ['method', 'identifier'],
          properties: {
            method: {
              type: 'string',
              enum: ['orange_money', 'mtn_momo', 'wave', 'bank_transfer', 'aggregator'],
            },
            identifier: { type: 'string' },
          },
        },
      },
    },
    work: {
      type: 'object',
      required: ['title', 'format', 'main_artists'],
      properties: {
        title: { type: 'string' },
        format: {
          type: 'string',
          enum: ['single', 'ep', 'mixtape', 'album', 'video_clip'],
        },
        track_count: { type: 'integer', minimum: 1, default: 1 },
        main_artists: { type: 'array', items: { type: 'string' }, minItems: 1 },
        featured_artists: { type: 'array', items: { type: 'string' } },
        release_date: { type: 'string', format: 'date' },
        isrc: { type: 'string' },
        iswc: { type: 'string' },
        cmo_registration: {
          type: 'object',
          properties: {
            declared: { type: 'boolean' },
            organization: { type: 'string', example: 'BURIDA' },
            reference_number: { type: 'string' },
          },
        },
      },
    },
    rights_guarantees: {
      type: 'object',
      required: [
        'master_rights_verified',
        'composition_rights_verified',
        'no_unauthorized_samples',
        'no_conflicting_exclusivity',
        'visuals_and_likeness_cleared',
        'no_illegal_content',
      ],
      properties: {
        master_rights_verified: { type: 'boolean' },
        composition_rights_verified: { type: 'boolean' },
        no_unauthorized_samples: { type: 'boolean' },
        sample_licenses_attached: { type: 'boolean', default: false },
        no_conflicting_exclusivity: { type: 'boolean' },
        visuals_and_likeness_cleared: { type: 'boolean' },
        no_illegal_content: { type: 'boolean' },
        guarantee_proof_files: {
          type: 'object',
          description:
            '1 fichier obligatoire (PDF ou image) pour chacune des 6 garanties obligatoires.',
          required: [
            'master_rights_verified',
            'composition_rights_verified',
            'no_unauthorized_samples',
            'no_conflicting_exclusivity',
            'visuals_and_likeness_cleared',
            'no_illegal_content',
          ],
          properties: {
            master_rights_verified: {
              type: 'object',
              required: ['name', 'url', 'mimeType', 'sizeBytes'],
              properties: {
                name: { type: 'string' },
                url: { type: 'string' },
                mimeType: { type: 'string' },
                sizeBytes: { type: 'number' },
              },
            },
            composition_rights_verified: {
              type: 'object',
              required: ['name', 'url', 'mimeType', 'sizeBytes'],
              properties: {
                name: { type: 'string' },
                url: { type: 'string' },
                mimeType: { type: 'string' },
                sizeBytes: { type: 'number' },
              },
            },
            no_unauthorized_samples: {
              type: 'object',
              required: ['name', 'url', 'mimeType', 'sizeBytes'],
              properties: {
                name: { type: 'string' },
                url: { type: 'string' },
                mimeType: { type: 'string' },
                sizeBytes: { type: 'number' },
              },
            },
            no_conflicting_exclusivity: {
              type: 'object',
              required: ['name', 'url', 'mimeType', 'sizeBytes'],
              properties: {
                name: { type: 'string' },
                url: { type: 'string' },
                mimeType: { type: 'string' },
                sizeBytes: { type: 'number' },
              },
            },
            visuals_and_likeness_cleared: {
              type: 'object',
              required: ['name', 'url', 'mimeType', 'sizeBytes'],
              properties: {
                name: { type: 'string' },
                url: { type: 'string' },
                mimeType: { type: 'string' },
                sizeBytes: { type: 'number' },
              },
            },
            no_illegal_content: {
              type: 'object',
              required: ['name', 'url', 'mimeType', 'sizeBytes'],
              properties: {
                name: { type: 'string' },
                url: { type: 'string' },
                mimeType: { type: 'string' },
                sizeBytes: { type: 'number' },
              },
            },
          },
        },
        guarantees_proof_file: {
          type: 'object',
          description: 'Ancien champ global conservé pour compatibilité ascendante.',
          required: ['name', 'url', 'mimeType', 'sizeBytes'],
          properties: {
            name: { type: 'string' },
            url: { type: 'string' },
            mimeType: { type: 'string' },
            sizeBytes: { type: 'number' },
          },
        },
      },
    },
    splits: {
      type: 'object',
      required: [
        'artist_regime',
        'unit_price_xof',
        'aggregation_fee_pct',
        'aggregation_fee_bearer',
        'platform_commission_pct',
        'beneficiaries',
      ],
      description:
        "Procédures officielles Pyramide — Artiste de Label : Artiste 25%, Production 40% (-1,5% frais d'agrégation), Beatmaker 10%, Manager 5%, Éditeur/compositeur (si oui) 5%, Featuring (si oui) 15%. Artiste Indépendant : Artiste 40%, Manager (si oui) 10%, Beatmaker 20%, Éditeur/compositeur (si oui) 10%, Featuring (si oui) 20%. Frais d'agrégation -1,5% chez la production.",
      'x-pyramide-split-procedures': {
        label: {
          description: 'Artiste de Label (total = 100%, frais -1,5% déduits chez la production)',
          artist_pct: LABEL_SPLIT_RULES.artistPct,
          production_pct: LABEL_SPLIT_RULES.productionPct,
          beatmaker_pct: LABEL_SPLIT_RULES.beatmakerPct,
          manager_pct: LABEL_SPLIT_RULES.managerPct,
          publisher_if_yes_pct: LABEL_SPLIT_RULES.publisherPct,
          featuring_if_yes_pct: LABEL_SPLIT_RULES.featuredPct,
          aggregation_fee_pct: LABEL_SPLIT_RULES.aggregationFeePct,
          aggregation_fee_bearer: 'production',
          reallocation_if_optional_absent: 'production',
        },
        independent: {
          description: 'Artiste Indépendant (total = 100%, frais -1,5% déduits chez la production)',
          artist_pct: INDEPENDENT_SPLIT_RULES.artistPct,
          manager_if_yes_pct: INDEPENDENT_SPLIT_RULES.managerPct,
          beatmaker_pct: INDEPENDENT_SPLIT_RULES.beatmakerPct,
          publisher_if_yes_pct: INDEPENDENT_SPLIT_RULES.publisherPct,
          featuring_if_yes_pct: INDEPENDENT_SPLIT_RULES.featuredPct,
          aggregation_fee_pct: INDEPENDENT_SPLIT_RULES.aggregationFeePct,
          aggregation_fee_bearer: 'production',
          reallocation_if_optional_absent: 'artist',
        },
      },
      properties: {
        artist_regime: { type: 'string', enum: ['label', 'independent'] },
        has_manager: { type: 'boolean', default: true },
        has_publisher: { type: 'boolean', default: false },
        has_featuring: { type: 'boolean', default: false },
        unit_price_xof: { type: 'number', minimum: 0 },
        payment_fees_deducted_first: { type: 'boolean', default: true },
        aggregation_fee_pct: { type: 'number', const: 1.5, default: 1.5 },
        aggregation_fee_bearer: { type: 'string', const: 'production', default: 'production' },
        platform_commission_pct: { type: 'number', minimum: 0, maximum: 100, default: 0 },
        payout_cycle_days: { type: 'integer', minimum: 1, default: 30 },
        freeze_on_internal_dispute: { type: 'boolean', default: true },
        beneficiaries: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            required: ['role', 'legal_name', 'payout_identifier', 'share_pct', 'written_consent'],
            properties: {
              role: {
                type: 'string',
                enum: [
                  'artist',
                  'producer_label',
                  'beatmaker_composer',
                  'manager',
                  'lyricist',
                  'featured',
                  'publisher',
                ],
              },
              legal_name: { type: 'string' },
              payout_identifier: { type: 'string' },
              share_pct: { type: 'number', minimum: 0, maximum: 100 },
              written_consent: { type: 'boolean' },
              optional_role: { type: 'boolean' },
              fee_bearer: { type: 'boolean' },
            },
          },
        },
      },
    },
    distribution_license: {
      type: 'object',
      required: [
        'exclusive',
        'modes',
        'territories',
        'term_months',
        'notice_days',
        'anti_fraud_accepted',
      ],
      properties: {
        exclusive: { type: 'boolean', default: false },
        modes: {
          type: 'array',
          items: {
            type: 'string',
            enum: ['unit_sale', 'subscription_streaming', 'encrypted_offline_galerie_py'],
          },
          minItems: 1,
        },
        territories: {
          type: 'array',
          items: { type: 'string' },
          example: ['CI', 'ECOWAS'],
        },
        term_months: { type: 'integer', default: 12 },
        auto_renew: { type: 'boolean', default: true },
        notice_days: { type: 'integer', default: 30 },
        anti_fraud_accepted: { type: 'boolean' },
      },
    },
    dispute_protocol: {
      type: 'object',
      required: [
        'takedown_response_business_days',
        'amicable_resolution_days',
        'governing_law',
        'jurisdiction',
      ],
      properties: {
        active_claim: { type: 'boolean', default: false },
        funds_frozen: { type: 'boolean', default: false },
        claim_notes: { type: 'string' },
        takedown_response_business_days: { type: 'integer', default: 7 },
        amicable_resolution_days: { type: 'integer', default: 30 },
        governing_law: { type: 'string', default: "Republique de Cote d'Ivoire" },
        jurisdiction: { type: 'string', default: 'Abidjan' },
      },
    },
    attachments_checklist: {
      type: 'object',
      properties: {
        id_or_rccm: { type: 'boolean' },
        proxy_mandate: { type: 'boolean' },
        master_proof: { type: 'boolean' },
        cmo_certificate: { type: 'boolean' },
        feat_and_coauthor_clearances: { type: 'boolean' },
        audio_artwork_credits: { type: 'boolean' },
      },
    },
    signatures: {
      type: 'object',
      required: ['declarant_certified', 'declarant_signed_at'],
      properties: {
        declarant_certified: { type: 'boolean' },
        declarant_signed_at: { type: 'string', format: 'date-time' },
        reviewer_name: { type: 'string' },
        reviewer_role: { type: 'string' },
        reviewer_approved_at: { type: 'string', format: 'date-time' },
      },
    },
  },
} as const;

export function generateBeneficiariesForRegime(params: {
  regime: ArtistDistributionRegime;
  hasManager: boolean;
  hasPublisher: boolean;
  hasFeaturing: boolean;
  artistName?: string;
  artistPayout?: string;
  productionName?: string;
  productionPayout?: string;
  existing?: RightsDeclarationBeneficiary[];
}): RightsDeclarationBeneficiary[] {
  const {
    regime,
    hasManager,
    hasPublisher,
    hasFeaturing,
    artistName = '',
    artistPayout = '',
    productionName = '',
    productionPayout = '',
    existing = [],
  } = params;
  const split = computeArtistRegimeSplits({ regime, hasManager, hasPublisher, hasFeaturing });

  const findPrev = (role: RightsDeclarationBeneficiary['role']) =>
    existing.find((b) => b.role === role);

  const list: RightsDeclarationBeneficiary[] = [
    {
      role: 'artist',
      legal_name: findPrev('artist')?.legal_name || artistName || 'Artiste principal',
      payout_identifier: findPrev('artist')?.payout_identifier || artistPayout,
      share_pct: split.artistPct,
      written_consent: findPrev('artist')?.written_consent ?? true,
      fee_bearer: regime === 'independent',
    },
  ];

  if (regime === 'label') {
    list.push({
      role: 'producer_label',
      legal_name: findPrev('producer_label')?.legal_name || productionName || 'Production / Label',
      payout_identifier: findPrev('producer_label')?.payout_identifier || productionPayout,
      share_pct: split.productionPct,
      written_consent: findPrev('producer_label')?.written_consent ?? true,
      fee_bearer: true,
    });
  }

  list.push({
    role: 'beatmaker_composer',
    legal_name: findPrev('beatmaker_composer')?.legal_name || '',
    payout_identifier: findPrev('beatmaker_composer')?.payout_identifier || '',
    share_pct: split.beatmakerPct,
    written_consent: findPrev('beatmaker_composer')?.written_consent ?? false,
  });

  if (hasManager) {
    list.push({
      role: 'manager',
      legal_name: findPrev('manager')?.legal_name || '',
      payout_identifier: findPrev('manager')?.payout_identifier || '',
      share_pct: split.managerPct,
      written_consent: findPrev('manager')?.written_consent ?? false,
      optional_role: true,
    });
  }

  if (hasPublisher) {
    list.push({
      role: 'publisher',
      legal_name: findPrev('publisher')?.legal_name || '',
      payout_identifier: findPrev('publisher')?.payout_identifier || '',
      share_pct: split.publisherPct,
      written_consent: findPrev('publisher')?.written_consent ?? false,
      optional_role: true,
    });
  }

  if (hasFeaturing) {
    list.push({
      role: 'featured',
      legal_name: findPrev('featured')?.legal_name || '',
      payout_identifier: findPrev('featured')?.payout_identifier || '',
      share_pct: split.featuredPct,
      written_consent: findPrev('featured')?.written_consent ?? false,
      optional_role: true,
    });
  }

  return list;
}

export function buildDefaultRightsDeclaration(
  artist: ArtistPage,
  regime: ArtistDistributionRegime = artist.artistRegime || 'label'
): PyramideRightsDeclaration {
  const year = new Date().getFullYear();
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  const hasManager = artist.hasManager ?? true;
  const hasPublisher = artist.hasPublisher ?? false;
  const hasFeaturing = artist.hasFeaturing ?? false;
  const nowIso = new Date().toISOString();

  return {
    dossier_ref: `PY-${year}-${suffix}`,
    submitted_at: nowIso,
    status: 'pending_review',
    artist_regime: regime,
    declarant: {
      legal_name: artist.stageName || '',
      stage_or_company_name: artist.productionName || artist.stageName || '',
      role: regime === 'label' ? 'producer_label' : 'independent_artist',
      proxy_mandate_attached: false,
      id_type: 'CNI',
      id_number: artist.cniNumber || '',
      address: {
        street_or_commune: '',
        city: 'Abidjan',
        country: artist.country || "Côte d'Ivoire",
      },
      phone: artist.artistTransactionNumber || '',
      email: artist.authenticityEmail || '',
      payout_account: {
        method: 'orange_money',
        identifier:
          regime === 'label'
            ? artist.productionTransactionNumber || artist.artistTransactionNumber || ''
            : artist.artistTransactionNumber || '',
      },
    },
    work: {
      title: '',
      format: 'single',
      track_count: 1,
      main_artists: [artist.stageName || ''],
      featured_artists: [],
      release_date: new Date().toISOString().slice(0, 10),
      isrc: '',
      iswc: '',
      cmo_registration: {
        declared: false,
        organization: 'BURIDA',
        reference_number: '',
      },
    },
    rights_guarantees: {
      master_rights_verified: false,
      composition_rights_verified: false,
      no_unauthorized_samples: false,
      sample_licenses_attached: false,
      no_conflicting_exclusivity: false,
      visuals_and_likeness_cleared: false,
      no_illegal_content: false,
      guarantee_proof_files: {},
    },
    splits: {
      artist_regime: regime,
      has_manager: hasManager,
      has_publisher: hasPublisher,
      has_featuring: hasFeaturing,
      unit_price_xof: 50,
      payment_fees_deducted_first: true,
      aggregation_fee_pct: 1.5,
      aggregation_fee_bearer: 'production',
      platform_commission_pct: 0,
      payout_cycle_days: 30,
      freeze_on_internal_dispute: true,
      beneficiaries: generateBeneficiariesForRegime({
        regime,
        hasManager,
        hasPublisher,
        hasFeaturing,
        artistName: artist.stageName,
        artistPayout: artist.artistTransactionNumber,
        productionName: artist.productionName,
        productionPayout: artist.productionTransactionNumber,
      }),
    },
    distribution_license: {
      exclusive: false,
      modes: ['unit_sale', 'subscription_streaming', 'encrypted_offline_galerie_py'],
      territories: ['CI', 'ECOWAS'],
      term_months: 12,
      auto_renew: true,
      notice_days: 30,
      anti_fraud_accepted: false,
    },
    dispute_protocol: {
      active_claim: false,
      funds_frozen: false,
      claim_notes: '',
      takedown_response_business_days: 7,
      amicable_resolution_days: 30,
      governing_law: "Republique de Cote d'Ivoire",
      jurisdiction: 'Abidjan',
    },
    attachments_checklist: {
      id_or_rccm: Boolean(artist.cniNumber),
      proxy_mandate: false,
      master_proof: false,
      cmo_certificate: false,
      feat_and_coauthor_clearances: false,
      audio_artwork_credits: false,
    },
    signatures: {
      declarant_certified: false,
      declarant_signed_at: nowIso,
    },
  };
}

export function validateRightsDeclaration(decl: PyramideRightsDeclaration): string[] {
  const errors: string[] = [];
  if (!/^PY-\d{4}-[A-Z0-9-]+$/.test(decl.dossier_ref || '')) {
    errors.push('Référence dossier invalide (format attendu : PY-AAAA-XXXX).');
  }
  if (!decl.declarant.legal_name.trim()) errors.push('Nom légal du déclarant requis.');
  if (!decl.declarant.id_number.trim()) errors.push("Numéro de pièce d'identité (CNI/Passeport/RCCM) requis.");
  if (!decl.declarant.phone.trim()) errors.push('Numéro de téléphone du déclarant requis.');
  if (!decl.declarant.payout_account.identifier.trim()) errors.push('Identifiant de paiement requis.');
  const totalPct = decl.splits.beneficiaries.reduce((s, b) => s + (Number(b.share_pct) || 0), 0);
  if (Math.abs(totalPct - 100) > 0.01) {
    errors.push(`La somme des parts doit être exactement égale à 100% (actuellement ${totalPct.toFixed(1)}%).`);
  }
  if (
    !decl.rights_guarantees.master_rights_verified ||
    !decl.rights_guarantees.composition_rights_verified ||
    !decl.rights_guarantees.no_unauthorized_samples ||
    !decl.rights_guarantees.no_conflicting_exclusivity ||
    !decl.rights_guarantees.visuals_and_likeness_cleared ||
    !decl.rights_guarantees.no_illegal_content
  ) {
    errors.push('Toutes les 6 garanties de droits obligatoires doivent être confirmées.');
  }
  const filesMap = decl.rights_guarantees.guarantee_proof_files || {};
  const missingProofLabels: string[] = [];
  const invalidProofLabels: string[] = [];
  for (const key of MANDATORY_GUARANTEE_KEYS) {
    const file = filesMap[key];
    if (!file || !file.url || !file.name) {
      missingProofLabels.push(MANDATORY_GUARANTEE_LABELS[key]);
    } else if (!isAllowedProofFile(file)) {
      invalidProofLabels.push(MANDATORY_GUARANTEE_LABELS[key]);
    }
  }
  if (missingProofLabels.length > 0) {
    errors.push(
      `1 fichier justificatif (PDF ou image) est obligatoire pour chacune des 6 garanties (${missingProofLabels.length} manquant(s) : ${missingProofLabels.join(', ')}).`
    );
  }
  if (invalidProofLabels.length > 0) {
    errors.push(
      `Format invalide — uniquement PDF ou image autorisé pour : ${invalidProofLabels.join(', ')}.`
    );
  }
  if (!decl.distribution_license.anti_fraud_accepted) {
    errors.push('La clause anti-fraude de la licence de distribution doit être acceptée.');
  }
  return errors;
}

export const BENEFICIARY_ROLE_LABELS: Record<RightsDeclarationBeneficiary['role'], string> = {
  artist: 'Artiste principal',
  producer_label: 'Production / Label',
  beatmaker_composer: 'Beatmaker',
  manager: 'Manager',
  publisher: 'Éditeur (compositeur)',
  featured: 'Featuring (artiste)',
  lyricist: 'Auteur / Parolier',
};
