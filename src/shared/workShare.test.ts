import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildWhatsAppShareUrl,
  buildWorkShareMessage,
  buildWorkShareUrl,
  extractWorkIdFromHash,
  isBoutiqueHash,
} from './workShare';

test('buildWorkShareUrl constructs clean direct link with work query param', () => {
  assert.equal(
    buildWorkShareUrl('https://pyramideblood.com/', 'work_123'),
    'https://pyramideblood.com/#discotheque?work=work_123'
  );
  assert.equal(
    buildWorkShareUrl('https://pyramideblood.com', ''),
    'https://pyramideblood.com/#discotheque'
  );
});

test('extractWorkIdFromHash validates boutique work hash strictly', () => {
  assert.equal(extractWorkIdFromHash('#discotheque?work=abc_123-XYZ'), 'abc_123-XYZ');
  assert.equal(extractWorkIdFromHash('discotheque?work=single-1'), 'single-1');
  assert.equal(extractWorkIdFromHash('#accueil?work=abc_123'), null);
  assert.equal(extractWorkIdFromHash('#discotheque?work='), null);
  assert.equal(extractWorkIdFromHash('#discotheque?work=../evil'), null);
  assert.equal(extractWorkIdFromHash('#discotheque'), null);
});

test('isBoutiqueHash detects base and deep-linked boutique hashes', () => {
  assert.equal(isBoutiqueHash('#discotheque'), true);
  assert.equal(isBoutiqueHash('#discotheque?work=track_99'), true);
  assert.equal(isBoutiqueHash('#accueil'), false);
  assert.equal(isBoutiqueHash('#discotheque_other'), false);
});

test('buildWorkShareMessage and buildWhatsAppShareUrl encode French share copy', () => {
  const url = buildWorkShareUrl('https://pyramideblood.com', 'w_42');
  const msg = buildWorkShareMessage(
    {
      id: 'w_42',
      title: 'Abidjan la nuit',
      artistName: 'Koffi Test',
      workType: 'single',
      priceFcfa: 500,
    },
    '500 FCFA',
    url,
    'Pyramide'
  );
  assert.match(msg, /Abidjan la nuit/);
  assert.match(msg, /Koffi Test/);
  assert.match(msg, /500 FCFA/);
  assert.match(msg, /#discotheque\?work=w_42/);

  const waUrl = buildWhatsAppShareUrl(msg);
  assert.ok(waUrl.startsWith('https://wa.me/?text='));
  assert.equal(decodeURIComponent(waUrl.replace('https://wa.me/?text=', '')), msg);
});
