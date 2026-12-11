import test from 'node:test';
import assert from 'node:assert/strict';
import { scoped, slug, validateSignup, extendUntil, daysLeft, platformCommand, platformCallback, shopsKeyboard, remindStage, DAY } from '../../bot/platform.js';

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
    doc: p => { const id = p.split('/')[1]; if (p.includes('/private/')) return { get: async () => ({ data: () => ({ phone: '+99890' }) }) }; return { get: async () => ({ exists: !!shops[id], data: () => shops[id] }), update: async x => Object.assign(shops[id], x) }; },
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

const fakeRoot = (shops) => {
  const ref = p => {
    const [, id, sub] = p.split('/');
    if (sub) return { get: async () => ({ exists: true, data: () => ({ phone: '+998901112233' }) }) };
    return { id, get: async () => ({ exists: !!shops[id], data: () => ({ ...shops[id] }) }), update: async x => Object.assign(shops[id], x) };
  };
  return {
    collection: () => ({ get: async () => ({ empty: !Object.keys(shops).length, docs: Object.entries(shops).map(([id, d]) => ({ id, data: () => d })) }) }),
    doc: ref,
    runTransaction: f => f({ get: r => r.get(), update: (r, x) => r.update(x) }),
  };
};
const buttons = r => r.kb.inline_keyboard.flat().map(b => b.callback_data);

test('sinovdan obunaga: karta → oy → tasdiq, ikki marta bosilsa bir marta uzayadi', async () => {
  const end = Date.now() + 3 * DAY, shops = { 'atir-1a2b': { name: 'Atir <b>', activeUntil: end, plan: 'trial' } }, root = fakeRoot(shops);
  assert.equal((await shopsKeyboard(root)).inline_keyboard[0][0].callback_data, 'pf:card:atir-1a2b');
  const card = await platformCallback(root, 'pf:card:atir-1a2b');
  assert.match(card.text, /Atir &lt;b&gt;[^]*\+998901112233[^]*bepul sinov/);
  const ask = await platformCallback(root, 'pf:ask:atir-1a2b:3');
  assert.equal(shops['atir-1a2b'].plan, 'trial');              // tasdiqsiz o'zgarmaydi
  assert.match(ask.text, /30 \$/);                            // 3 oy × 10 $
  const go = buttons(ask)[0];
  assert.ok(go.startsWith('pf:go:atir-1a2b:3:') && go.length <= 64);
  const done = await platformCallback(root, go);
  assert.equal(done.extended.until, end + 90 * DAY);
  assert.equal(shops['atir-1a2b'].plan, 'paid');
  const again = await platformCallback(root, go);
  assert.equal(again.extended, undefined);
  assert.equal(shops['atir-1a2b'].activeUntil, end + 90 * DAY);
});

test("to'xtatish, ochish va noto'g'ri tugmalar", async () => {
  const shops = { a: { name: 'A', activeUntil: Date.now() + DAY, plan: 'paid' } }, root = fakeRoot(shops);
  assert.ok(buttons(await platformCallback(root, 'pf:off:a')).includes('pf:on:a'));
  assert.equal(shops.a.blocked, true);
  await platformCallback(root, 'pf:on:a');
  assert.equal(shops.a.blocked, false);
  assert.equal(await platformCallback(root, 'pf:ask:a:99'), null);
  assert.equal(await platformCallback(root, 'pf:off:../x'), null);
  assert.match((await platformCallback(root, 'pf:card:yoq')).text, /topilmadi/);
});

test('eslatma bosqichlari', () => {
  const now = 1000 * DAY;
  assert.equal(remindStage({ activeUntil: now + 10 * DAY }, now), '');
  assert.equal(remindStage({ activeUntil: now + 2.5 * DAY }, now), 'soon');
  assert.equal(remindStage({ activeUntil: now - 1 }, now), 'over');
  assert.equal(remindStage({ activeUntil: now - 1, blocked: true }, now), '');
});

test("qoidalar: do'konlar ro'yxati va telefon faqat platforma egasiga, har do'kon faqat o'z qurilmalariga ochiq", async () => {
  const { readFileSync } = await import('node:fs');
  const r = readFileSync(new URL('../../bot/firestore.rules', import.meta.url), 'utf8');
  assert.equal(r, readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'));
  const shop = r.slice(r.indexOf('match /shops/{shop}'));
  // Ro'yxat va o'zgartirish: faqat asosiy do'kon rahbari (ildiz isOwner), faqat muddat/blok maydonlari
  assert.match(shop, /allow get: if true;\s+allow list: if isOwner\(\);\s+allow create, delete: if false;\s+allow update: if isOwner\(\)/);
  assert.match(shop, /affectedKeys\(\)\.hasOnly\(\['blocked', 'activeUntil', 'plan', 'paidAt', 'paidBy'\]\)/);
  assert.match(shop, /match \/private\/owner \{\s+allow get: if isOwner\(\);/);
  // To'lov faqat tizimga kirgan xodimdan (ildizda ham, har do'konda ham)
  assert.match(r, /match \/payments\/\{id\} \{[^}]*allow create: if isDevice\(\) && liveSess\(\)/);
  assert.match(shop, /match \/payments\/\{id\} \{[^}]*allow create: if isDeviceS\(\) && liveSessS\(\)/);
  // Bot tokeni va marketpleys kalitlarini kassa o'qiy olmaydi
  assert.equal((r.match(/allow read: if !\(d in \['bot', 'market'\]\)/g) || []).length, 2);
  // Do'kon bloki ichidagi har bir yo'l shu do'konga qaraydi
  for (const m of shop.matchAll(/\/databases\/\$\(db\)\/documents\/(\S+)/g)) assert.ok(m[1].startsWith('shops/$(shop)'), m[0]);
  assert.match(r, /'imgBackup','shops','signupReq','payReq'\]/);
});

test('narx hamma joyda bir xil', async () => {
  const { readFileSync } = await import('node:fs');
  const { PRICE_USD } = await import('../../bot/platform.js');
  const { LANGS } = await import('../../src/sayt/text.mjs');
  assert.ok(readFileSync(new URL('../../src/app.js', import.meta.url), 'utf8').includes(`var PRICE_USD = ${PRICE_USD};`));
  for (const t of Object.values(LANGS)) assert.ok(t.price.h.includes(` ${PRICE_USD} `) && t.ctaNote.includes(`$${PRICE_USD}`), t.name);
});
