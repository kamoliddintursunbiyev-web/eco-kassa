import test from 'node:test';
import assert from 'node:assert/strict';
import { scoped, slug, validateSignup, extendUntil, daysLeft, platformCommand, DAY } from '../../bot/platform.js';

test('scoped db prefixes doc and collection paths', () => {
  const calls = [];
  const db = { doc: p => (calls.push(['doc', p]), p), collection: p => (calls.push(['col', p]), p), batch() { return this; } };
  const s = scoped(db, 'shops/abc/');
  assert.equal(s.doc('meta/settings'), 'shops/abc/meta/settings');
  assert.equal(s.collection('sessions'), 'shops/abc/sessions');
  assert.equal(s.batch(), db);
  assert.equal(scoped(db, ''), db);
});

test('slug and signup validation', () => {
  assert.equal(slug("Nodira's Atir Do'koni!"), 'nodiras-atir-dokoni');
  assert.equal(slug('Магазин'), 'dokon');
  assert.equal(validateSignup({ name: 'A', phone: '901234567' }), "Do'kon nomi 2–60 belgi bo'lsin.");
  assert.equal(validateSignup({ name: 'Atir', phone: '12' }), "Telefon raqamni to'liq yozing.");
  assert.equal(validateSignup({ name: 'Atir', phone: '+998 90 123 45 67' }), null);
});

test('extend subscription from end date or today', () => {
  const now = 1_000 * DAY;
  assert.equal(extendUntil(now + 5 * DAY, 1, now), now + 35 * DAY);   // hali tugamagan: davomiga
  assert.equal(extendUntil(now - 9 * DAY, 2, now), now + 60 * DAY);   // tugagan: bugundan
  assert.equal(daysLeft(now + 1.2 * DAY, now), 2);
  assert.equal(daysLeft(now - DAY, now), 0);
});

test('platform commands', async () => {
  const shops = { a: { name: 'Atir', activeUntil: Date.now() + 3 * DAY, plan: 'trial', phone: '+998' } };
  const root = {
    collection: () => ({ get: async () => ({ empty: false, docs: Object.entries(shops).map(([id, d]) => ({ id, data: () => d })) }) }),
    doc: p => { const id = p.split('/')[1]; return { get: async () => ({ exists: !!shops[id], data: () => shops[id] }), update: async x => Object.assign(shops[id], x) }; },
  };
  assert.match(await platformCommand(root, '/dokonlar'), /Atir.*\(a\).*3 kun/);
  assert.match(await platformCommand(root, '/uzaytir a 1'), /1 oyga uzaytirildi/);
  assert.equal(shops.a.plan, 'paid');
  assert.ok(daysLeft(shops.a.activeUntil) >= 32);
  assert.match(await platformCommand(root, '/bloklash a'), /bloklandi/);
  assert.equal(shops.a.blocked, true);
  assert.match(await platformCommand(root, '/uzaytir x 1'), /topilmadi/);
  assert.equal(await platformCommand(root, '/salom'), null);
});
