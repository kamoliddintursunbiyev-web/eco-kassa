import test from 'node:test';
import assert from 'node:assert/strict';
import { authorized, hubSummary, hubAction, redeemClaim, shopState, startHub } from '../../bot/hub.js';
import { DAY, TRIAL_DAYS } from '../../bot/platform.js';

// Kichik xotiradagi Firestore: doc/collection/batch/runTransaction
function memRoot(seed = {}) {
  const docs = new Map(Object.entries(seed));
  const snap = p => ({ exists: docs.has(p), id: p.split('/').pop(), data: () => (docs.has(p) ? { ...docs.get(p) } : undefined) });
  const ref = p => ({ path: p, get: async () => snap(p), set: async x => docs.set(p, { ...x }), update: async x => docs.set(p, { ...docs.get(p), ...x }),
    delete: async () => docs.delete(p) });
  return {
    docs,
    doc: ref,
    collection: c => ({ get: async () => { const list = [...docs.keys()].filter(k => k.startsWith(c + '/') && k.split('/').length === 2).map(snap);
      return { empty: !list.length, docs: list }; } }),
    batch() { const ops = []; return { set: (r, x) => ops.push(() => r.set(x)), update: (r, x) => ops.push(() => r.update(x)), commit: async () => { for (const o of ops) await o(); } }; },
    runTransaction: async f => f({ get: r => r.get(), update: (r, x) => r.update(x), delete: r => r.delete() }),
  };
}
const KEY = 'k'.repeat(32), NOW = 1_000 * DAY;

test('key check is exact and needs a long key', () => {
  assert.equal(authorized('Bearer ' + KEY, KEY), true);
  assert.equal(authorized('Bearer ' + 'x'.repeat(32), KEY), false);
  assert.equal(authorized('', KEY), false);
  assert.equal(authorized('Bearer ', ''), false);
});

test('summary counts shops by state and hides nothing private but phone', async () => {
  const root = memRoot({
    'shops/a': { name: 'Atir', plan: 'trial', activeUntil: NOW + 5 * DAY, ownerDevice: 'u1' },
    'shops/a/private/owner': { phone: '+99890' },
    'shops/b': { name: 'Bozor', plan: 'paid', activeUntil: NOW + 40 * DAY, ownerDevice: 'u2' },
    'shops/c': { name: 'Chiroq', blocked: true, pending: true, activeUntil: NOW + 30 * DAY, ownerDevice: 'u3' },
    'shops/d': { name: 'Dori', activeUntil: NOW - DAY, ownerDevice: null },
  });
  const s = await hubSummary(root, NOW);
  assert.equal(s.kind, 'kassa');
  assert.deepEqual(s.totals, { shops: 4, active: 2, trial: 1, paid: 1, blocked: 0, expired: 1, pending: 1, requests: 1 });
  assert.equal(s.shops[0].id, 'c');                       // tasdiq kutayotgani birinchi
  assert.equal(s.shops.find(x => x.id === 'a').phone, '+99890');
  assert.equal(s.shops.find(x => x.id === 'd').claim, true);
  assert.equal(shopState({ blocked: true }, NOW), 'blocked');
});

test('owner creates a shop profile and the link is claimed once', async () => {
  const root = memRoot();
  assert.match((await hubAction(root, { action: 'create', name: 'A', phone: '1' }, { siteUrl: 'https://s.example/k/', now: NOW })).error, /2–60/);
  const r = await hubAction(root, { action: 'create', name: "Gul do'koni", phone: '+998 90 111 22 33' }, { siteUrl: 'https://s.example/k/', now: NOW });
  assert.equal(r.ok, true);
  const url = new URL(r.link);
  assert.equal(url.origin + url.pathname, 'https://s.example/k/royxat.html');
  const claim = url.searchParams.get('claim');
  assert.match(claim, /^gul-dokoni\.[A-Za-z0-9_-]{24}$/);
  assert.equal(root.docs.get('shops/gul-dokoni').ownerDevice, null);
  assert.equal(root.docs.get('shops/gul-dokoni/private/owner').phone, '+998 90 111 22 33');
  assert.equal((await redeemClaim(root, 'dev1', claim.slice(0, -1) + 'A', NOW)).ok, false);   // noto'g'ri kod
  assert.equal((await redeemClaim(root, 'dev1', claim, NOW + 8 * DAY)).ok, false);           // eskirgan
  assert.deepEqual(await redeemClaim(root, 'dev1', claim, NOW + DAY), { ok: true, shop: 'gul-dokoni' });
  assert.equal(root.docs.get('shops/gul-dokoni').ownerDevice, 'dev1');
  assert.equal((await redeemClaim(root, 'dev2', claim, NOW + DAY)).ok, false);               // ikkinchi marta yo'q
  assert.equal((await redeemClaim(root, 'dev2', '../x', NOW)).ok, false);
});

test('block, approve pending, extend', async () => {
  const root = memRoot({ 'shops/a': { name: 'Atir', activeUntil: NOW + 2 * DAY, plan: 'trial' },
    'shops/p': { name: 'Yangi', pending: true, blocked: true, activeUntil: NOW - 9 * DAY } });
  assert.equal((await hubAction(root, { action: 'block', id: 'a' }, { now: NOW })).ok, true);
  assert.equal(root.docs.get('shops/a').blocked, true);
  assert.match((await hubAction(root, { action: 'unblock', id: 'a' }, { now: NOW })).note, /qayta ochildi/);
  assert.match((await hubAction(root, { action: 'unblock', id: 'p' }, { now: NOW })).note, /tasdiqlandi/);
  assert.deepEqual([root.docs.get('shops/p').pending, root.docs.get('shops/p').activeUntil], [false, NOW + TRIAL_DAYS * DAY]);
  assert.ok((await hubAction(root, { action: 'extend', id: 'a', months: 2 }, { now: NOW })).error);
  await hubAction(root, { action: 'extend', id: 'a', months: 3 }, { now: NOW });
  assert.equal(root.docs.get('shops/a').plan, 'paid');
  assert.equal(root.docs.get('shops/a').activeUntil, NOW + 92 * DAY);
  assert.ok((await hubAction(root, { action: 'block', id: 'Yo/q' })).error);
  assert.ok((await hubAction(root, { action: 'block', id: 'zz' })).error);
  assert.ok((await hubAction(root, { action: 'nima', id: 'a' })).error);
});

test('http server needs the key', async () => {
  const root = memRoot({ 'shops/a': { name: 'Atir', activeUntil: Date.now() + DAY } });
  assert.equal(startHub(root, { key: '' }), null);
  const server = startHub(root, { port: 0, key: KEY, siteUrl: 'https://s.example/' });
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    assert.equal((await fetch(base + '/hub/api/summary')).status, 401);
    const ok = await fetch(base + '/hub/api/summary', { headers: { Authorization: 'Bearer ' + KEY } });
    assert.equal((await ok.json()).totals.shops, 1);
    const bad = await fetch(base + '/hub/api/action', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY }, body: 'x' });
    assert.equal(bad.status, 400);
    const done = await fetch(base + '/hub/api/action', { method: 'POST', headers: { Authorization: 'Bearer ' + KEY }, body: JSON.stringify({ action: 'block', id: 'a' }) });
    assert.equal(done.status, 200);
    assert.equal(root.docs.get('shops/a').blocked, true);
    assert.equal((await fetch(base + '/health')).status, 200);
  } finally { server.close(); }
});
