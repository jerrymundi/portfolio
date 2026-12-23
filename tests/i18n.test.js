import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CONFIG } from '../js/config.js';
import { STRINGS, translate } from '../js/i18n.js';

const slots = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();

test('every string exists in both languages with the same placeholders', () => {
  assert.deepEqual(Object.keys(STRINGS.hi).sort(), Object.keys(STRINGS.en).sort());
  for (const key in STRINGS.en) assert.equal(slots(STRINGS.hi[key]), slots(STRINGS.en[key]), key);
});

test('fixed keys used by the code exist', () => {
  const read = (f) => readFileSync(new URL(`../js/${f}`, import.meta.url), 'utf8');
  const used = [
    ...read('app.js').matchAll(/(?:\bt\(|fail\(|key: )'(\w+)'/g),
    ...read('engine/portfolio.js').matchAll(/(?:reject\(|code: )'(\w+)'/g),
    ...read('storage/local.js').matchAll(/new Error\('(\w+)'\)/g),
    ...read('storage/supabase.js').matchAll(/(?:new Error\(|return )'(err\w+|nameTaken)'/g),
  ].map((m) => m[1]);
  assert.ok(used.length > 15);
  assert.deepEqual(used.filter((k) => !STRINGS.en[k]), []);
});

test('the database holiday list matches the app', () => {
  const sql = readFileSync(new URL('../docs/supabase-holidays.sql', import.meta.url), 'utf8');
  assert.deepEqual(sql.match(/\d{4}-\d\d-\d\d/g), CONFIG.holidays);
});

test('fills placeholders', () => {
  assert.equal(translate('en', 'imported', { name: 'A' }), 'Imported A');
});
