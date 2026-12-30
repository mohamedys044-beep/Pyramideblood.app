import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MANDATORY_GUARANTEE_KEYS,
  MANDATORY_GUARANTEE_LABELS,
  buildDefaultRightsDeclaration,
  validateRightsDeclaration,
} from './rightsDeclarationSchema';
import type { ArtistPage, MandatoryGuaranteeKey, RightsProofFile } from '../types/pyramide';

const SAMPLE_ARTIST = {
  id: 'artist_test_1',
  ownerId: 'uid_test_1',
  stageName: 'Test Star',
  genre: 'Rap Ivoire',
  country: "Côte d'Ivoire",
  bio: '',
  productionName: 'Test Prod',
  artistTransactionNumber: '+2250700000000',
  productionTransactionNumber: '+2250700000001',
  cniNumber: 'CI123456',
  artistSharePercent: 25,
  productionSharePercent: 75,
  artistRegime: 'label',
  hasManager: true,
  hasPublisher: false,
  hasFeaturing: false,
  isCertified: false,
  certificationStatus: 'none',
  eligibilityStatus: 'pending',
  subscriptionPlan: 'none',
  streamsCount: 0,
  salesCount: 0,
  viewsCount: 0,
  likesCount: 0,
  followersCount: 0,
} as unknown as ArtistPage;

function makeProof(name: string, mimeType = 'application/pdf'): RightsProofFile {
  return {
    name,
    url: `https://pyramideblood.com/uploads/${name}`,
    mimeType,
    sizeBytes: 120000,
  };
}

function makeAllSixProofs(): Record<MandatoryGuaranteeKey, RightsProofFile> {
  return {
    master_rights_verified: makeProof('master.pdf'),
    composition_rights_verified: makeProof('composition.pdf'),
    no_unauthorized_samples: makeProof('samples.png', 'image/png'),
    no_conflicting_exclusivity: makeProof('exclusivity.pdf'),
    visuals_and_likeness_cleared: makeProof('visuels.jpg', 'image/jpeg'),
    no_illegal_content: makeProof('conformite.webp', 'image/webp'),
  };
}

function makeCompleteDeclaration() {
  const d = buildDefaultRightsDeclaration(SAMPLE_ARTIST, 'label');
  for (const key of MANDATORY_GUARANTEE_KEYS) {
    d.rights_guarantees[key] = true;
  }
  d.distribution_license.anti_fraud_accepted = true;
  return d;
}

test('validateRightsDeclaration refuse quand aucun des 6 fichiers obligatoires n’est joint', () => {
  const d = makeCompleteDeclaration();
  const errs = validateRightsDeclaration(d);
  assert.ok(errs.some((e) => e.includes('6 manquant(s)')));
});

test('validateRightsDeclaration refuse quand il manque 1 fichier sur les 6', () => {
  const d = makeCompleteDeclaration();
  const proofs = makeAllSixProofs();
  delete (proofs as Partial<Record<MandatoryGuaranteeKey, RightsProofFile>>).no_illegal_content;
  d.rights_guarantees.guarantee_proof_files = proofs;
  const errs = validateRightsDeclaration(d);
  assert.ok(errs.some((e) => e.includes('1 manquant(s)') && e.includes(MANDATORY_GUARANTEE_LABELS.no_illegal_content)));
});

test('validateRightsDeclaration accepte quand les 6 garanties ont chacune un PDF ou une image valide', () => {
  const d = makeCompleteDeclaration();
  d.rights_guarantees.guarantee_proof_files = makeAllSixProofs();
  const errs = validateRightsDeclaration(d);
  assert.equal(errs.length, 0);
});

test('validateRightsDeclaration refuse un fichier non PDF/image sur une garantie', () => {
  const d = makeCompleteDeclaration();
  const proofs = makeAllSixProofs();
  proofs.master_rights_verified = {
    name: 'virus.exe',
    url: 'https://pyramideblood.com/uploads/virus.exe',
    mimeType: 'application/octet-stream',
    sizeBytes: 5000,
  };
  d.rights_guarantees.guarantee_proof_files = proofs;
  const errs = validateRightsDeclaration(d);
  assert.ok(errs.some((e) => e.includes('Format invalide') && e.includes(MANDATORY_GUARANTEE_LABELS.master_rights_verified)));
});
