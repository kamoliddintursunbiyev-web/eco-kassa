// Eco Kassa serveri — ko'p do'konli.
//   • Asosiy do'kon (Eco Aroma): Firestore ildizidagi ma'lumotlar, BOT_TOKEN boti.
//   • Yangi do'konlar: shops/<id>/... — har biri o'z ma'lumoti, o'z xodimlari va (ulansa) o'z Telegram boti.
//   • Do'kon ochish: kassa signupReq/<qurilma> yozadi → server tekshiradi va do'kon yaratadi (30 kun bepul).
// Muhit: BOT_TOKEN, FIREBASE_SA, SHOP_URL, KASSA_URL (ixtiyoriy), PLATFORM_ADMINS (to'lovni uzaytiruvchi Telegram ID'lar),
//   SIGNUP_MODE (approve — yangi do'kon egasi tasdiqlagach ochiladi, standart; open — darhol 30 kun bepul),
//   HUB_KEY (yagona boshqaruv paneli uchun maxfiy kalit, Eco botdagi bilan bir xil) va PORT (Railway beradi).
import admin from 'firebase-admin';
import { randomBytes } from 'node:crypto';
import { syncShop } from './market.js';
import { startHub, redeemClaim } from './hub.js';
import { katalogHandler } from './katalog.js';
import { scoped, slug, validateSignup, platformCommand, platformCallback, shopsKeyboard, shopCard, remindStage, daysLeft } from './platform.js';

const SA = (process.env.FIREBASE_SA || '').trim();
const MAIN_TOKEN = ((process.env.BOT_TOKEN || '').match(/\d{6,}:[A-Za-z0-9_-]{30,}/) || [''])[0];
if (!MAIN_TOKEN || !SA) { console.error('BOT_TOKEN va FIREBASE_SA o\'rnatilmagan'); process.exit(1); }
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(SA)) });
const root = admin.firestore();

const SHOP_URL = process.env.SHOP_URL || 'https://kamoliddintursunbiyev-web.github.io/eco-kassa/shop.html';
const KASSA_URL = process.env.KASSA_URL || 'https://kamoliddintursunbiyev-web.github.io/eco-kassa/';
import { TRIAL_DAYS, DAY } from './platform.js';
const withShop = (url, id) => { const u = new URL(url); if (id) u.searchParams.set('d', id); return u.href; };
globalThis.__ECO = { admin, root, shops: new Map(), platformCommand: text => platformCommand(root, text),
  shopsKeyboard: () => shopsKeyboard(root), platformCallback: async data => {
    // Egasiga xabarni do'konlar kuzatuvchisi yuboradi (muddat o'zgarishini o'zi ko'radi) — ikki marta bormasin.
    return platformCallback(root, data);
  },
  platformAdmins: String(process.env.PLATFORM_ADMINS || '').split(/[,\s]+/).filter(Boolean).map(Number) };

// Do'kon kartasi (nomi, blok, obuna muddati) — ishlab turgan nusxaga ham darhol yetadi.
const cards = new Map();
function applyCard(id, d) {
  const cfg = globalThis.__ECO.shops.get(id); if (!cfg) return;
  cfg.name = String(d.name || ''); cfg.blocked = !!d.blocked; cfg.activeUntil = Number(d.activeUntil) || 0;
}

async function startShop(id, token) {
  // Bitta botni ikki joy o'qisa (409) yangilanishlar bo'linib ketadi va hisobotlar ikki marta keladi.
  if (id && token && (token === MAIN_TOKEN || [...globalThis.__ECO.shops.values()].some(s => s.id !== id && s.token === token))) {
    console.error(`[${id}] bu bot tokeni boshqa do'konda ishlatilmoqda — bot ulanmadi`);
    token = '';
  }
  const running = globalThis.__ECO.shops.get(id);
  if (running) {
    if (running.token === token) return;
    // Token almashdi: eski nusxani to'xtatib, toza qayta ishga tushirish eng ishonchli yo'l.
    console.log(`[${id}] bot tokeni o'zgardi — server qayta ishga tushadi`);
    setTimeout(() => process.exit(1), 1500);
    return;
  }
  globalThis.__ECO.shops.set(id, {
    id, token, db: scoped(root, id ? `shops/${id}/` : ''),
    shopUrl: withShop(SHOP_URL, id), kassaUrl: withShop(KASSA_URL, id), stopped: false,
    name: '', blocked: false, activeUntil: 0,
  });
  if (cards.has(id)) applyCard(id, cards.get(id));
  await import('./shop.js' + (id ? `?id=${encodeURIComponent(id)}` : ''));
  marketWatch(id);
}

// ---------- Marketpleyslar (Uzum, Yandex Market): qoldiq va narxni yuborish ----------
// Kalitlar o'zgarganda (5 soniyadan keyin) va har 15 daqiqada. Bloklangan yoki muddati o'tgan do'konda ishlamaydi.
const marketTimers = new Map();
const shopActive = id => { const c = globalThis.__ECO.shops.get(id); return !!c && (!id || (!c.blocked && c.activeUntil > Date.now())); };
function marketSoon(id, ms = 5000) {
  clearTimeout(marketTimers.get(id));
  marketTimers.set(id, setTimeout(() => {
    const cfg = globalThis.__ECO.shops.get(id);
    if (cfg && shopActive(id)) syncShop(cfg.db, { live: () => (cfg.live ? cfg.live() : null) }).catch(e => console.error(`[${id}] market`, e.message));
  }, ms));
}
function marketWatch(id) {
  const cfg = globalThis.__ECO.shops.get(id); if (!cfg || cfg.marketWatched) return;
  cfg.marketWatched = true;
  cfg.db.doc('private/market').onSnapshot(d => { if (d.exists) marketSoon(id); }, e => console.error(`[${id}] market listener`, e.message));
}
setInterval(() => { for (const id of globalThis.__ECO.shops.keys()) marketSoon(id, 1000 + Math.random() * 60e3); }, 15 * 60e3);

// ---------- Do'kon ochish (ro'yxatdan o'tish) ----------
const signupTimes = new Map();
// Do'kon kartasini server yaratadi; rahbar login-parolini esa egasi kassada o'zi qo'yadi (kassaning «birinchi
// sozlash» oynasi) — buni faqat do'konni ochgan qurilma qila oladi (Firestore qoidasi: ownerDevice).
async function handleSignup(doc) {
  const r = doc.data() || {}, uid = doc.id;
  if (r.result) return;
  if (r.claim) {   // egasi paneldan ochib yuborgan do'konni qabul qilish
    const result = await redeemClaim(root, uid, r.claim);
    await doc.ref.set({ result }, { merge: true });
    if (result.ok) notifyPlatform(`🤝 Do'kon egasi havolani ochdi va qabul qildi: <b>${result.shop}</b>`);
    return;
  }
  const now = Date.now(), recent = (signupTimes.get(uid) || []).filter(t => now - t < 3600e3);
  if (recent.length >= 3) return doc.ref.set({ result: { ok: false, error: "Bir soatda ko'pi bilan 3 ta do'kon ochiladi." } }, { merge: true });
  const error = validateSignup(r);
  if (error) return doc.ref.set({ result: { ok: false, error } }, { merge: true });
  let id = slug(r.name);
  while ((await root.doc(`shops/${id}`).get()).exists) id = `${slug(r.name)}-${randomBytes(2).toString('hex')}`;
  const approve = String(process.env.SIGNUP_MODE || 'approve').toLowerCase() !== 'open';
  const batch = root.batch();
  batch.set(root.doc(`shops/${id}`), {
    name: String(r.name).trim(), created: now,
    activeUntil: now + TRIAL_DAYS * DAY, plan: 'trial', ownerDevice: uid,
    ...(approve ? { pending: true, blocked: true } : {}),
  });
  // Telefon kartada emas: kartani do'kon manzilini bilgan har kim o'qiy oladi.
  batch.set(root.doc(`shops/${id}/private/owner`), { phone: String(r.phone).trim(), ts: now });
  batch.set(doc.ref, { result: { ok: true, shop: id, ...(approve ? { pending: true } : {}) } }, { merge: true });
  await batch.commit();
  recent.push(now); signupTimes.set(uid, recent);
  console.log(`Yangi do'kon ochildi: ${id} (${r.name})`);
  notifyPlatform(`🆕 Yangi do'kon${approve ? ' — tasdiqingizni kutmoqda' : ''}: <b>${String(r.name).replace(/[<>&]/g, '')}</b> (${id})\nTelefon: ${String(r.phone).replace(/[<>&]/g, '')}\nBepul muddat: ${TRIAL_DAYS} kun${approve ? ' (tasdiqlangan kundan)' : ''}`,
    { inline_keyboard: [approve ? [{ text: '✅ Tasdiqlash', callback_data: `pf:on:${id}` }, { text: "🏪 Kartasi", callback_data: `pf:card:${id}` }]
      : [{ text: "🏪 Do'konni ochish", callback_data: `pf:card:${id}` }]] });
}

// Platforma egasiga xabar (asosiy bot orqali)
const SALES_PHONE = '+998 93 270 47 17';   // src/app.js SALES_PHONE bilan bir xil
const day = ts => new Date(ts).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' });
async function tgSend(token, chat_id, text, reply_markup) {
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id, text, parse_mode: 'HTML', reply_markup }) }).catch(() => {});
}
// Do'kon rahbarlariga o'z boti orqali (bot ulangan bo'lsa)
async function notifyShop(id, text) {
  const cfg = globalThis.__ECO.shops.get(id); if (!cfg || !cfg.token) return;
  const ids = ((await root.doc(`shops/${id}/meta/botAdmins`).get()).data() || {}).ids || [];
  for (const chat of ids) await tgSend(cfg.token, chat, text);
}

// ---------- Obuna: uzaytirish so'rovi va eslatmalar ----------
const platformNote = id => root.doc(`shops/${id}/private/platform`);
async function handlePayReq(doc) {
  const id = doc.id, ts = Number((doc.data() || {}).ts) || 0, now = Date.now();
  const note = (await platformNote(id).get()).data() || {};
  if (ts === note.payTs || now - (note.payAt || 0) < 3 * 3600e3) return;   // qayta ishga tushish yoki ketma-ket bosish
  await platformNote(id).set({ payTs: ts, payAt: now }, { merge: true });
  const c = await shopCard(root, id, "💰 <b>Obunani uzaytirish so'rovi</b>\nEgasi bilan bog'lanib, to'lovni oling.");
  await notifyPlatform(c.text, c.kb);
}
async function remindSubscriptions() {
  const hour = new Date(Date.now() + 5 * 3600e3).getUTCHours(); if (hour < 9 || hour > 20) return;
  for (const [id, card] of cards) {
    const stage = remindStage(card); if (!stage) continue;
    const key = `${card.activeUntil}:${stage}`, ref = platformNote(id);
    if (((await ref.get()).data() || {}).reminded === key) continue;
    await ref.set({ reminded: key }, { merge: true });
    const c = await shopCard(root, id, stage === 'over' ? '🔴 <b>Muddat tugadi</b>' : '⏳ <b>Muddat tugayapti</b>');
    await notifyPlatform(c.text, c.kb);
    await notifyShop(id, stage === 'over'
      ? "🔴 Eco Kassa muddati tugadi. Ma'lumotlaringiz saqlanib turibdi. Davom etish uchun kassani ochib, «Obunani uzaytirish»ni bosing."
      : `⏳ Eco Kassa muddati ${daysLeft(card.activeUntil)} kundan keyin tugaydi (${day(card.activeUntil)}). Uzaytirish: kassa → Sozlamalar → «Obunani uzaytirish».`);
  }
}
// Eski kartalardagi telefonni yopiq joyga ko'chirish (bir marta)
async function hidePhone(id, card) {
  if (!card || card.phone === undefined) return;
  const batch = root.batch();
  batch.set(root.doc(`shops/${id}/private/owner`), { phone: String(card.phone || ''), ts: Date.now() }, { merge: true });
  batch.update(root.doc(`shops/${id}`), { phone: admin.firestore.FieldValue.delete() });
  await batch.commit();
  console.log(`[${id}] telefon yopiq joyga ko'chirildi`);
}

async function notifyPlatform(text, kb) {
  let ids = globalThis.__ECO.platformAdmins;
  if (!ids.length) ids = ((await root.doc('meta/botAdmins').get().catch(() => null))?.data() || {}).ids || [];
  for (const id of ids) await tgSend(MAIN_TOKEN, id, text, kb);
}

// ---------- Firestore qoidalari: server o'zi e'lon qiladi (bot/firestore.rules — tools/rules.mjs natijasi) ----------
async function publishRules() {
  if (String(process.env.RULES_AUTO_DEPLOY || 'on').toLowerCase() === 'off') return;
  try {
    const { readFileSync } = await import('node:fs');
    const source = readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
    const rules = admin.securityRules();
    const current = await rules.getFirestoreRuleset().catch(() => null);
    const same = current && current.source && current.source.some(f => f.content === source);
    if (same) return console.log('Firestore qoidalari dolzarb');
    await rules.releaseFirestoreRulesetFromSource(source);
    console.log("Firestore qoidalari yangilandi (ko'p do'konli)");
  } catch (e) {
    console.error("Firestore qoidalarini e'lon qilib bo'lmadi:", e.message);
    try {  // aniq xato joyini ko'rsatish (Rules API test)
      const { readFileSync } = await import('node:fs');
      const content = readFileSync(new URL('./firestore.rules', import.meta.url), 'utf8');
      const tok = (await admin.app().options.credential.getAccessToken()).access_token;
      const pid = JSON.parse(SA).project_id;
      const r = await fetch(`https://firebaserules.googleapis.com/v1/projects/${pid}:test`, { method: 'POST',
        headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
        body: JSON.stringify({ source: { files: [{ name: 'firestore.rules', content }] } }) });
      const j = await r.json();
      for (const i of (j.issues || []).slice(0, 10)) console.error('RULES', i.severity, `${i.sourcePosition?.line}:${i.sourcePosition?.column}`, i.description);
    } catch (x) { console.error('rules test', x.message); }
  }
}

// Bitta do'kondagi kutilmagan xato (masalan, Telegram'ga ulanish uzilishi) butun serverni yiqitmasin.
process.on('unhandledRejection', e => console.error('unhandledRejection:', (e && e.message) || e));

// ---------- Ishga tushirish ----------
await publishRules();
await startShop('', MAIN_TOKEN);
root.collection('signupReq').onSnapshot(snap => {
  for (const ch of snap.docChanges()) if (ch.type !== 'removed') handleSignup(ch.doc).catch(e => console.error('signup', e.message));
}, e => console.error('signupReq listener', e.message));
root.collection('payReq').onSnapshot(snap => {
  for (const ch of snap.docChanges()) if (ch.type !== 'removed') handlePayReq(ch.doc).catch(e => console.error('payReq', e.message));
}, e => console.error('payReq listener', e.message));
setInterval(() => remindSubscriptions().catch(e => console.error('obuna eslatmasi', e.message)), 30 * 60e3);
// Har bir do'kon: kassa serveri doim, bot — egasi token kiritgan bo'lsa (shops/<id>/private/bot).
const tokenOf = d => ((d.exists ? String(d.data().token || '') : '').match(/\d{6,}:[A-Za-z0-9_-]{30,}/) || [''])[0];
const watched = new Set();
root.collection('shops').onSnapshot(snap => {
  for (const ch of snap.docChanges()) {
    const id = ch.doc.id;
    if (ch.type !== 'removed') {
      const prev = cards.get(id), next = ch.doc.data() || {};
      // Muddat uzaytirilsa (botdagi tugma yoki kassadagi Platforma bo'limi) — do'kon egasiga xabar.
      if (prev && Number(next.activeUntil) > (Number(prev.activeUntil) || 0) && next.paidAt && next.paidAt !== prev.paidAt)
        notifyShop(id, `✅ Obunangiz uzaytirildi: ${day(next.activeUntil)} gacha. Rahmat!`).catch(e => console.error('obuna xabari', e.message));
      if (prev && prev.pending && !next.pending)
        notifyShop(id, `✅ Do'koningiz tasdiqlandi. ${TRIAL_DAYS} kun bepul ishlating!`).catch(e => console.error('tasdiq xabari', e.message));
      else if (prev && prev.blocked !== next.blocked)
        notifyShop(id, next.blocked ? "⛔ Eco Kassa vaqtincha to'xtatildi. Ma'lumotlaringiz saqlanib turibdi. Savollar bo'yicha: " + SALES_PHONE
          : '✅ Eco Kassa qayta ochildi. Ishni davom ettirishingiz mumkin.').catch(e => console.error('blok xabari', e.message));
      cards.set(id, next); applyCard(id, next);
      hidePhone(id, ch.doc.data()).catch(e => console.error(`[${id}] telefon`, e.message));
    } else cards.delete(id);
    if (ch.type === 'removed' || watched.has(id)) continue;
    watched.add(id);
    let first = true;
    root.doc(`shops/${id}/private/bot`).onSnapshot(d => {
      const token = tokenOf(d);
      if (first) { first = false; startShop(id, token).catch(e => console.error(`[${id}] start`, e.message)); return; }
      const cur = globalThis.__ECO.shops.get(id);
      if (cur && cur.token !== token) startShop(id, token).catch(e => console.error(`[${id}] bot`, e.message));
    }, e => console.error(`[${id}] bot listener`, e.message));
  }
}, e => console.error('shops listener', e.message));
// Ochiq HTTP: do'kon sahifasining tovarlar ro'yxati (katalog.js). Yagona boshqaruv paneli API'si — faqat HUB_KEY qo'yilgan bo'lsa.
// /health: asosiy bot 5 daqiqadan beri Telegramdan yangilik ololmasa 503 qaytadi — tashqi kuzatuvchi shundan biladi.
const startedAt = Date.now();
const alive = () => Date.now() - (globalThis.__ECO.shops.get('')?.polledAt || startedAt) < 5 * 60e3;
startHub(root, { siteUrl: KASSA_URL, alive, open: katalogHandler(id => { const c = globalThis.__ECO.shops.get(id); return c && c.live && shopActive(id) ? c.live() : null; }) });
