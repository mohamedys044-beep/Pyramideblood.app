/**
 * Pyramide — Firestore Security Rules Verification Matrix (Dirty Dozen)
 * Documents the 12 adversarial payloads and expected PERMISSION_DENIED assertions.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  actor: { uid: string; email: string; email_verified: boolean } | null;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'ALLOW' | 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Artist self-certification on create',
    actor: { uid: 'userA', email: 'artist@example.com', email_verified: true },
    operation: 'create',
    path: '/artistPages/art_1',
    payload: { ownerId: 'userA', isCertified: true, eligibilityStatus: 'approved' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-02',
    name: 'Unverified admin email spoofing on finance config',
    actor: { uid: 'spoof', email: 'mohamedys044@gmail.com', email_verified: false },
    operation: 'update',
    path: '/appConfig/finance',
    payload: { bankName: 'Attacker Bank' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-03',
    name: 'Cross-user PII birthDate read attempt',
    actor: { uid: 'userB', email: 'fan@example.com', email_verified: true },
    operation: 'get',
    path: '/users/userA/private/info',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-04',
    name: 'Non-owner reading private artist/production legal contract',
    actor: { uid: 'userB', email: 'fan@example.com', email_verified: true },
    operation: 'get',
    path: '/artistPages/art_1/legal/contract',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-05',
    name: 'Non-admin reading Pyramide receiving bank config',
    actor: { uid: 'userA', email: 'artist@example.com', email_verified: true },
    operation: 'get',
    path: '/appConfig/finance',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-06',
    name: 'Non-follower reading 24h artist story',
    actor: { uid: 'stranger', email: 'stranger@example.com', email_verified: true },
    operation: 'get',
    path: '/artistPages/art_1/stories/story_1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-07',
    name: 'Shadow field injection on user profile',
    actor: { uid: 'userA', email: 'userA@example.com', email_verified: true },
    operation: 'create',
    path: '/users/userA',
    payload: { uid: 'userA', role: 'superadmin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-08',
    name: 'Owner ID spoofing on work publication',
    actor: { uid: 'userA', email: 'userA@example.com', email_verified: true },
    operation: 'create',
    path: '/works/work_1',
    payload: { id: 'work_1', ownerId: 'userB', artistId: 'art_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-09',
    name: 'Tampering with completed transaction ledger',
    actor: { uid: 'userA', email: 'userA@example.com', email_verified: true },
    operation: 'update',
    path: '/transactions/tx_1',
    payload: { grossAmountFcfa: 0 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-10',
    name: 'Client-forged createdAt timestamp',
    actor: { uid: 'userA', email: 'userA@example.com', email_verified: true },
    operation: 'create',
    path: '/artistPages/art_1/posts/post_1',
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-11',
    name: 'Oversized ID poisoning (>128 chars)',
    actor: { uid: 'userA', email: 'userA@example.com', email_verified: true },
    operation: 'create',
    path: `/works/${'x'.repeat(200)}`,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 'DD-12',
    name: 'Unauthorized ad campaign creation',
    actor: { uid: 'userA', email: 'userA@example.com', email_verified: true },
    operation: 'create',
    path: '/ads/ad_1',
    payload: { sponsor: 'Orange', title: 'Fake Ad' },
    expected: 'PERMISSION_DENIED',
  },
];
