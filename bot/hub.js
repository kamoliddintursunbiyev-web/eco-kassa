// Loyihalar markazi uchun Eco Kassa: Eco botdagi yagona panel do'konlarni shu orqali ko'radi va boshqaradi.
//   GET  /hub/api/summary — do'konlar soni va ro'yxati
//   POST /hub/api/action  — {action: block|unblock|extend|create, id?, months?, name?, phone?}
// Kirish faqat «Authorization: Bearer <HUB_KEY>» bilan (Eco va Dugona xizmatlarida ham xuddi shu kalit). Kalit bo'lmasa server ochilmaydi.
import { createServer } from 'node:http';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { DAY, TRIAL_DAYS, daysLeft, extendUntil, slug, validateSignup } from './platform.js';

export const CLAIM_DAYS = 7;
export const hubKey = () => { const k = String(process.env.HUB_KEY || '').trim(); return k.length >= 24 ? k : ''; };
const digest = code => createHash('sha256').update(code).digest('hex');

export function authorized(header, key = hubKey()) {
  if (!key) return false;
  const a = Buffer.from(String(header || '')), b = Buffer.from(`Bearer ${key}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Do'kon holati: pending (tasdiq kutmoqda) | blocked | expired | paid | trial. */
export function shopState(x, now = Date.now()) {
  if (x.pending) return 'pending';
  if (x.blocked) return 'blocked';
  if (!(Number(x.activeUntil) > now)) return 'expired';
  return x.plan === 'paid' ? 'paid' : 'trial';
}

export async function hubSummary(root, now = Date.now()) {
  const snap = await root.collection('shops').get();
  const shops = await Promise.all(snap.docs.map(async d => {
    const x = d.data() || {};
    const owner = (await root.doc(`shops/${d.id}/private/owner`).get()).data() || {};
    return { id: d.id, name: String(x.name || ''), plan: x.plan || 'trial', blocked: !!x.blocked, pending: !!x.pending,
      activeUntil: Number(x.activeUntil) || 0, daysLeft: daysLeft(x.activeUntil, now), created: Number(x.created) || 0,
      phone: String(owner.phone || x.phone || ''), claim: !x.ownerDevice, state: shopState(x, now) };
  }));
  shops.sort((a, b) => (b.pending - a.pending) || (a.activeUntil - b.activeUntil));
  const count = s => shops.filter(x => x.state === s).length;
  return { kind: 'kassa', name: 'Eco Kassa', totals: { shops: shops.length, active: count('trial') + count('paid'), trial: count('trial'),
    paid: count('paid'), blocked: count('blocked'), expired: count('expired'), pending: count('pending'), requests: count('pending') }, shops };
}

/** Egasi panelidan ochiladigan do'kon: egasi havola orqali o'z qurilmasida qabul qiladi (royxat.html?claim=<id>.<kod>). */
export async function createClaimShop(root, { name, phone }, siteUrl, now = Date.now()) {
  const error = validateSignup({ name, phone });
  if (error) return { error };
  let id = slug(name);
  while ((await root.doc(`shops/${id}`).get()).exists) id = `${slug(name)}-${randomBytes(2).toString('hex')}`;
  const code = randomBytes(18).toString('base64url');
  const batch = root.batch();
  batch.set(root.doc(`shops/${id}`), { name: String(name).trim(), created: now, activeUntil: now + TRIAL_DAYS * DAY, plan: 'trial', ownerDevice: null, byOwner: true });
  batch.set(root.doc(`shops/${id}/private/owner`), { phone: String(phone).trim(), ts: now });
  batch.set(root.doc(`shops/${id}/private/claim`), { digest: digest(code), expires: now + CLAIM_DAYS * DAY });
  await batch.commit();
  const link = new URL('royxat.html', siteUrl);
  link.searchParams.set('claim', `${id}.${code}`);
  return { ok: true, id, link: link.href, note: `Havola ${CLAIM_DAYS} kun amal qiladi va bir marta ishlaydi. Sinov muddati ${TRIAL_DAYS} kun.` };
}

/** signupReq dagi claim: to'g'ri bo'lsa qurilmani do'kon egasi qiladi. Qaytaradi: {ok, shop} yoki {ok:false, error}. */
export async function redeemClaim(root, uid, claim, now = Date.now()) {
  const m = /^([a-z0-9-]{1,40})\.([A-Za-z0-9_-]{24})$/.exec(String(claim || ''));
  const bad = { ok: false, error: "Havola noto'g'ri yoki eskirgan. Do'kon egasidan yangisini so'rang." };
  if (!m) return bad;
  const [, id, code] = m;
  const shopRef = root.doc(`shops/${id}`), claimRef = root.doc(`shops/${id}/private/claim`);
  return root.runTransaction(async t => {
    const [shop, c] = [await t.get(shopRef), await t.get(claimRef)];
    const x = shop.exists ? shop.data() : null, cd = c.exists ? c.data() : null;
    if (!x || !cd || x.ownerDevice || cd.digest !== digest(code) || !(cd.expires > now)) return bad;
    t.update(shopRef, { ownerDevice: uid, claimedAt: now });
    t.delete(claimRef);
    return { ok: true, shop: id };
  });
}

export async function hubAction(root, body, { siteUrl, now = Date.now() } = {}) {
  const action = body && body.action;
  if (action === 'create') return createClaimShop(root, { name: body.name, phone: body.phone }, siteUrl, now);
  const id = String((body && body.id) || '');
  if (!/^[a-z0-9-]{1,40}$/.test(id)) return { error: "Do'kon kodi noto'g'ri." };
  const ref = root.doc(`shops/${id}`), d = await ref.get();
  if (!d.exists) return { error: "Do'kon topilmadi." };
  const x = d.data() || {};
  if (action === 'block') { await ref.update({ blocked: true }); return { ok: true, note: `⛔ ${x.name} to'xtatildi. Ma'lumotlari saqlanadi.` }; }
  if (action === 'unblock') {
    // Tasdiq kutgan do'kon: sinov muddati tasdiqlangan kundan boshlanadi.
    const patch = x.pending ? { blocked: false, pending: false, activeUntil: now + TRIAL_DAYS * DAY } : { blocked: false };
    await ref.update(patch);
    return { ok: true, note: x.pending ? `✅ ${x.name} tasdiqlandi: ${TRIAL_DAYS} kun bepul.` : `✅ ${x.name} qayta ochildi.` };
  }
  if (action === 'extend') {
    const months = Number(body.months);
    if (![1, 3, 6, 12].includes(months)) return { error: 'Oy soni 1, 3, 6 yoki 12 bo\'lsin.' };
    const until = extendUntil(x.activeUntil, months, now);
    await ref.update({ activeUntil: until, plan: 'paid', blocked: false, pending: false, paidAt: now, paidBy: 'panel' });
    return { ok: true, note: `✅ ${x.name}: ${months} oyga uzaytirildi.` };
  }
  return { error: "Noma'lum amal." };
}

/** HTTP server (HUB_KEY bo'lsa yoki kalitsiz ochiq qism — open(req, res) berilsa). Railway PORT beradi; xizmatga ochiq domen ulanadi. */
export function startHub(root, { port = Number(process.env.PORT) || 8080, siteUrl, key = hubKey(), open = null, alive = null } = {}) {
  if (!key && !open) return null;
  const send = (res, status, obj) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    res.end(JSON.stringify(obj));
  };
  const server = createServer(async (req, res) => {
    try {
      const path = new URL(req.url, 'http://x').pathname;
      if (path === '/health') { const ok = !alive || alive(); return send(res, ok ? 200 : 503, { ok }); }
      if (open && open(req, res)) return;
      if (!path.startsWith('/hub/api/')) return send(res, 404, { error: 'Topilmadi' });
      if (!authorized(req.headers.authorization, key)) return send(res, 401, { error: "Kalit noto'g'ri." });
      if (req.method === 'GET' && path === '/hub/api/summary') return send(res, 200, await hubSummary(root));
      if (req.method === 'POST' && path === '/hub/api/action') {
        let raw = '';
        for await (const chunk of req) { raw += chunk; if (raw.length > 8192) return send(res, 413, { error: 'Juda katta' }); }
        let body; try { body = JSON.parse(raw); } catch { body = null; }
        if (!body || typeof body !== 'object') return send(res, 400, { error: "So'rov noto'g'ri." });
        const out = await hubAction(root, body, { siteUrl });
        return send(res, out.error ? 400 : 200, out);
      }
      return send(res, 404, { error: 'Topilmadi' });
    } catch (e) {
      console.error('hub', e.message);
      return send(res, 500, { error: 'Server xatosi' });
    }
  });
  server.listen(port, () => console.log(`Loyihalar markazi API: ${port}-port`));
  return server;
}
