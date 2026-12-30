// Eco Kassa — bitta do'kon uchun Telegram bot va server (ko'p do'konli: har do'kon shu modulning alohida nusxasi).
// index.js uni `import('./shop.js?id=<do'kon>')` bilan yuklaydi; sozlamalar globalThis.__ECO.shops[<id>] da.
// Asosiy (eski) Eco Aroma do'koni: id = '' — ma'lumotlar Firestore ildizida; yangi do'konlar: shops/<id>/...
import { createHash, createHmac, pbkdf2Sync, timingSafeEqual } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { Mp3Encoder } from '@breezystack/lamejs';

const Q = new URL(import.meta.url).search;            // «?id=...» — ichki modullar ham shu do'konga alohida yuklanadi
const SHOP_ID = new URLSearchParams(Q).get('id') || '';
const CFG = globalThis.__ECO.shops.get(SHOP_ID);
const admin = globalThis.__ECO.admin;
const { initNewProd, npStart, npMessage, npCallback, NP_BTN, kdStart, kdMessage, kdCallback, kdCancel, KD_BTN, srStart, srMessage, srCallback, srCancel, SR_BTN } = await import('./newprod.js' + Q);
const { initExpense, exStart, exMessage, exCallback, exCancel, EX_BTN } = await import('./expense.js' + Q);
const { initOrders, ORD_BTN } = await import('./orders.js' + Q);
import { mirrorDoc, mirrorCol } from './mirror.js';
import { catalogSync } from './katalog.js';
import { codesOf, newcomerDup, dupGroups, dupReport, productsCsv } from './dup.js';

const TOKEN = ((CFG.token || '').match(/\d{6,}:[A-Za-z0-9_-]{30,}/) || [''])[0];
const SHOP_URL = CFG.shopUrl;
const KASSA_URL = CFG.kassaUrl;
// Telegram ichidagi kassa — faqat Sotuv bo'limi (kassa ?mode=sotuv ni ko'rib, qolgan bo'limlarni yashiradi).
const KASSA_SALE_URL = (() => { const u = new URL(KASSA_URL); u.searchParams.set('mode', 'sotuv'); return u.href; })();
const db = CFG.db;                                     // shu do'kon ichidagi yo'llar (shops/<id>/...)
const API = `https://api.telegram.org/bot${TOKEN}/`;
const LOG = SHOP_ID ? `[${SHOP_ID}] ` : '';

// Do'kon ishlayaptimi: asosiy do'kon doim; yangilari — bloklanmagan va obuna muddati tugamagan bo'lsa.
const active = () => !SHOP_ID || (!CFG.blocked && !(CFG.activeUntil && CFG.activeUntil < Date.now()));
const BRAND = () => CFG.name || 'Eco Aroma';
// Shu moduldagi barcha jadval ishlari (hisobot, zaxira, eslatma...) faqat do'kon faol bo'lsa ishlaydi.
const setInterval = (fn, ms) => globalThis.setInterval(() => { if (active()) return fn(); }, ms);

async function tg(method, body = {}) {
  if (!TOKEN) return { ok: false, description: 'bot ulanmagan' };   // do'kon o'z botini hali ulamagan
  let r;
  try {
    r = await fetch(API + method, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch (e) {   // tarmoq uzilishi serverni yiqitmasin
    if (method !== 'getUpdates') console.error(LOG + method, 'tarmoq:', e.message);
    return { ok: false, description: 'tarmoq: ' + e.message };
  }
  const j = await r.json().catch(() => ({}));
  if (!j.ok && method !== 'getUpdates') console.error(LOG + method, j.description);
  return j;
}

// ---------- Yordamchilar ----------
const money = n => Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const fmt = ts => new Date(ts).toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
const dmy = d => String(d || '').split('-').reverse().join('.');
const last9 = p => String(p || '').replace(/\D/g, '').slice(-9);
const esc = s => String(s ?? '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
const LINE = '┈┈┈┈┈┈┈┈┈┈┈┈┈┈';
const bar = (v, max, w = 10) => { const n = max > 0 ? Math.round(v / max * w) : 0; return '▰'.repeat(n) + '▱'.repeat(w - n); };
const WD = ['Yak', 'Dush', 'Sesh', 'Chor', 'Pay', 'Jum', 'Shan'];
const sleep = ms => new Promise(x => setTimeout(x, ms));

const B = {
  buys: '🧾 Xaridlarim', cb: '💰 Keshbekim', debt: '📒 Qarzim', contact: "☎️ Bog'lanish", promo: '🎁 Aksiyalar',
  newp: NP_BTN, code: KD_BTN, photo: SR_BTN, exp: EX_BTN, report: '📊 Bugun', week: '📅 Hafta', voice: '🔊 Ovozli hisobot', stock: '📦 Ombor', debtors: '👥 Qarzdorlar',
  kassa: '💳 Kassa', orders: ORD_BTN,
};
const OLD_REPORT = '📊 Bugungi hisobot';
const NP_RESERVED = new Set([...Object.values(B), OLD_REPORT, "🛍 Do'kon"]);
const mainKb = { keyboard: [[{ text: "🛍 Do'kon", web_app: { url: SHOP_URL } }], [{ text: B.orders }, { text: B.buys }], [{ text: B.cb }, { text: B.debt }], [{ text: B.promo }, { text: B.contact }]], resize_keyboard: true, is_persistent: true };
const adminKb = { keyboard: [[{ text: B.kassa }], [{ text: B.report }, { text: B.week }], [{ text: B.stock }, { text: B.debtors }], [{ text: B.newp }, { text: B.exp }], [{ text: B.photo }, { text: B.code }], [{ text: B.voice }], ...mainKb.keyboard], resize_keyboard: true, is_persistent: true };
const bdayKb = { remove_keyboard: true };
const phoneKb = { keyboard: [[{ text: '📱 Telefon raqamni yuborish', request_contact: true }]], resize_keyboard: true, one_time_keyboard: true };

const regDoneText = (phone) => `✅ <b>Ro'yxatdan o'tdingiz!</b>\n${LINE}\nEndi xaridlaringiz, keshbek va qarzingizni shu yerda ko'rasiz.\n\nDo'kondan xarid qilganda kassirga shu raqamni ayting:\n📱 <b>${esc(phone)}</b>`;
function askBday(chat) { return send(chat, "🎂 <b>Tug'ilgan kuningizni yozing</b>\n\nO'sha kuni sizni tabriklab, sovg'a tayyorlaymiz!\n<i>Ro'yxatdan o'tishni yakunlash uchun bu majburiy.</i>\n\nMasalan: <b>15.03.1995</b>", bdayKb); }
function parseBday(t) {
  const m = String(t || '').trim().match(/^(\d{1,2})[.\/\-\s](\d{1,2})[.\/\-\s](\d{2}|\d{4})$/);
  if (!m) return null;
  let d = +m[1], mo = +m[2], y = +m[3];
  if (y < 100) y += y > (new Date().getFullYear() % 100) ? 1900 : 2000;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  if (y < 1920 || y > new Date().getFullYear() - 3) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

// Jonli nusxalar (mirror.js): ro'yxatdan o'tish va har daqiqalik tekshiruvlar Firestore'dan o'qimaydi.
const M = { users: mirrorCol(db, 'tgUsers', { own: true }), clients: mirrorCol(db, 'clients'),
  settings: mirrorDoc(db, 'meta/settings'), admins: mirrorDoc(db, 'meta/botAdmins'), state: mirrorDoc(db, 'meta/botState') };
async function settings() { return (await M.settings.get()) || {}; }
async function userState(id) { return M.users.get(id); }
// Avval yoziladi, keyin nusxa yangilanadi. Eski holati noma'lum bo'lsa (o'qib bo'lmadi), chala nusxa saqlanmaydi.
async function setUser(id, v) { await db.doc(`tgUsers/${id}`).set(v, { merge: true }); await M.users.get(id).then(old => M.users.patch(id, v, old)).catch(() => {}); }
async function clientOf(u) { if (!u || !u.clientId) return null; const c = await M.clients.get(u.clientId); return c ? { id: u.clientId, ...c } : null; }
async function setAdmins(v) { await db.doc('meta/botAdmins').set(v); M.admins.replace(v); }
// Kunlik/oylik ish bugun bajarilgan bo'lsa — o'qimasdan bilamiz (bajarilmagan bo'lsa, odatdagidek qayta tekshiriladi).
const doneAlready = (k, key) => { const b = M.state.peek(); return !!b && b[k] === key; };
async function send(chat, text, kb) { return tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', reply_markup: kb, link_preview_options: { is_disabled: true } }); }
initNewProd({ db, tg, send, esc, money, LINE, adminKb, TOKEN, KASSA_URL, aiKey: kind => aiKey(kind) });
initExpense({ db, tg, send, esc, money, LINE, adminKb });

// ---------- Rahbar (do'kon egasi) ----------
const sha = t => createHash('sha256').update('eco-aroma:' + t).digest('hex');
const checkCred = (x, pw) => { if (!x) return false; if (x.hash && x.salt) return pbkdf2Sync(pw, Buffer.from(x.salt, 'hex'), x.iter || 100000, 32, 'sha256').toString('hex') === x.hash; if (x.pinHash) return sha(pw) === x.pinHash; return false; };
async function adminDoc() { return (await M.admins.get()) || {}; }
async function admins() { return (await adminDoc()).ids || []; }
async function isAdmin(id) { return (await admins()).includes(id); }
// Platforma egasi: PLATFORM_ADMINS; bo'sh bo'lsa — asosiy do'kon rahbarlari. Boshqa do'konlar botida hech kim.
async function isPlatformOwner(id) {
  const PA = globalThis.__ECO.platformAdmins;
  return !SHOP_ID && (PA.length ? PA.includes(id) : await isAdmin(id));
}
async function removeAdmin(id) {
  const d = await adminDoc(); const ids = (d.ids || []).filter(x => x !== id); const info = { ...(d.info || {}) }; delete info[id];
  await setAdmins({ ids, info });
}
const tries = new Map();
async function notifyAdmins(text) { for (const id of await admins()) { await send(id, text, adminKb); await sleep(40); } }
const dayStart = (off = 0) => { const now = new Date(Date.now() + 5 * 3600e3); now.setUTCHours(0, 0, 0, 0); return now.getTime() - 5 * 3600e3 - off * 864e5; };
const sum = (L, k) => L.reduce((x, s) => x + (Number(s[k]) || 0), 0);
const costOf = L => L.reduce((x, s) => x + (s.items || []).reduce((y, i) => y + (Number(i.cost) || 0) * (Number(i.qty) || 0), 0), 0);

function expiringList(prods, lim) {
  const today = dayStart(0); const out = [];
  prods.forEach(p => {
    let Q = Math.max(0, Number(p.qty) || 0);
    [...(p.expiries || [])].filter(x => x && x.d).sort((x, y) => x.d < y.d ? 1 : -1).forEach(x => {
      if (Q <= 0) return; const t = Math.min(Q, Number(x.q) || Q); Q -= t;
      const dl = Math.round((Date.parse(x.d + 'T00:00:00+05:00') - today) / 864e5);
      if (dl <= lim) out.push({ n: p.name, d: x.d, dl, q: t });
    });
  });
  return out.sort((x, y) => x.dl - y.dl);
}

async function dailyReport(title) {
  const a = dayStart(0), b = a + 864e5, ya = dayStart(1);
  const snap = await db.collection('sales').where('ts', '>=', ya).get();
  const all = snap.docs.map(d => d.data()); const T = all.filter(s => s.ts >= a && s.ts < b), Y = all.filter(s => s.ts >= ya && s.ts < a);
  const tot = sum(T, 'total'), ytot = sum(Y, 'total');
  const pct = ytot ? Math.round((tot - ytot) / ytot * 100) : null;
  const byP = {}; T.forEach(s => (s.items || []).forEach(i => { byP[i.name] = (byP[i.name] || 0) + (Number(i.qty) || 0); }));
  const top = Object.entries(byP).sort((x, y) => y[1] - x[1]).slice(0, 5);
  const byS = {}; T.forEach(s => { byS[s.seller || '—'] = (byS[s.seller || '—'] || 0) + (Number(s.total) || 0); });
  const prods = (await allProducts()).filter(p => !p.archived);
  const neg = prods.filter(p => Number(p.qty) < 0).length, low = prods.filter(p => Number(p.qty) >= 0 && Number(p.qty) <= (Number(p.min) || 3)).length;
  const cl = (await M.clients.entries()).map(x => x[1]); const cdebt = cl.reduce((x, c) => x + Math.max(0, Number(c.debt) || 0), 0);
  const ord = (await db.collection('orders').where('ts', '>=', a).get()).docs.map(d => d.data());
  const rets = (await db.collection('returns').where('ts', '>=', a).get()).docs.map(d => d.data()).filter(r => r.ts < b);
  const exAll = (await db.collection('expenses').where('ts', '>=', a).get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(x => x.ts < b && !x.void);
  const exRev = new Set(exAll.filter(x => x.rev).map(x => x.rev)), exps = exAll.filter(x => !x.rev && !exRev.has(x.id));
  const rSum = sum(rets, 'amount'), eSum = sum(exps, 'amount');
  const st = await settings(); const lim = st.expDays == null ? 60 : Number(st.expDays) || 60;
  const expSoon = expiringList(prods, lim);
  const maxS = Math.max(1, ...Object.values(byS));
  const parts = [
    `📊 <b>${title}</b>`, LINE,
    `💵 Savdo: <b>${money(tot)} so'm</b>${pct === null ? '' : `  ${pct >= 0 ? '🟢 ▲' : '🔴 ▼'}${Math.abs(pct)}% kechaga`}`,
    `🧾 Cheklar: <b>${T.length}</b> · o'rtacha ${money(T.length ? tot / T.length : 0)}`,
    `📈 Foyda (taxminiy): <b>${money(tot - costOf(T))}</b>`,
    `💳 Naqd ${money(sum(T, 'cash'))} · Karta ${money(sum(T, 'card'))}`,
    `📒 Qarzga: ${money(sum(T, 'debt'))} · 🏷 Chegirma: ${money(sum(T, 'discount'))}`,
    `📨 Telegram buyurtmalar: ${ord.length}`,
  ];
  if (rets.length) parts.push(`↩️ Qaytarish: ${rets.length} ta · ${money(rSum)} so'm`);
  if (exps.length) parts.push(`🧾 Xarajat: ${money(eSum)} so'm`);
  if (Object.keys(byS).length) parts.push('', '👤 <b>Sotuvchilar</b>', ...Object.entries(byS).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${bar(v, maxS, 8)} ${esc(k)} — ${money(v)}`));
  if (top.length) parts.push('', '🏆 <b>Ko\'p sotilgan</b>', ...top.map(([k, v], i) => `${i + 1}. ${esc(k)} × ${v}`));
  parts.push('', LINE, `📦 Ombor: ${neg ? `🔴 ${neg} ta minusda, ` : ''}${low} ta tugayapti`);
  if (expSoon.length) parts.push(`⏳ Muddati yaqin: ${expSoon.length} ta`, ...expSoon.slice(0, 5).map(x => `   • ${esc(x.n)} — ${dmy(x.d)} (${x.dl < 0 ? -x.dl + ' kun o\'tgan' : x.dl + ' kun qoldi'})`));
  parts.push(`👥 Mijozlar qarzi: <b>${money(cdebt)} so'm</b>`);
  return parts.join('\n');
}

async function weekReport() {
  const a = dayStart(6), pa = dayStart(13);
  const all = (await db.collection('sales').where('ts', '>=', pa).get()).docs.map(d => d.data());
  const cur = all.filter(s => s.ts >= a), prev = all.filter(s => s.ts < a);
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const s0 = dayStart(i), s1 = s0 + 864e5; const L = cur.filter(s => s.ts >= s0 && s.ts < s1);
    const d = new Date(s0 + 5 * 3600e3);
    days.push({ label: `${WD[d.getUTCDay()]} ${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}`, tot: sum(L, 'total'), n: L.length });
  }
  const tot = sum(cur, 'total'), ptot = sum(prev, 'total'), max = Math.max(1, ...days.map(d => d.tot));
  const best = days.reduce((x, d) => d.tot > x.tot ? d : x, days[0]);
  const pct = ptot ? Math.round((tot - ptot) / ptot * 100) : null;
  const byP = {}; cur.forEach(s => (s.items || []).forEach(i => { byP[i.name] = (byP[i.name] || 0) + (Number(i.qty) || 0); }));
  const top = Object.entries(byP).sort((x, y) => y[1] - x[1]).slice(0, 5);
  return [
    '📅 <b>Haftalik hisobot</b> (oxirgi 7 kun)', LINE,
    `💵 Savdo: <b>${money(tot)} so'm</b>${pct === null ? '' : `  ${pct >= 0 ? '🟢 ▲' : '🔴 ▼'}${Math.abs(pct)}% o'tgan haftaga`}`,
    `🧾 Cheklar: <b>${cur.length}</b> · kuniga o'rtacha ${money(tot / 7)}`,
    `📈 Foyda (taxminiy): <b>${money(tot - costOf(cur))}</b>`,
    '', ...days.map(d => `<code>${d.label.padEnd(9)}</code> ${bar(d.tot, max)} ${money(d.tot)}`),
    '', `⭐ Eng yaxshi kun: <b>${best.label}</b> — ${money(best.tot)}`,
    ...(top.length ? ['', '🏆 <b>Hafta yetakchilari</b>', ...top.map(([k, v], i) => `${i + 1}. ${esc(k)} × ${v}`)] : []),
  ].join('\n');
}

async function stockReport() {
  const prods = (await allProducts()).filter(p => !p.archived);
  const st = await settings(); const lim = st.expDays == null ? 60 : Number(st.expDays) || 60;
  const neg = prods.filter(p => Number(p.qty) < 0).sort((a, b) => a.qty - b.qty);
  const low = prods.filter(p => Number(p.qty) >= 0 && Number(p.qty) <= (Number(p.min) || 3)).sort((a, b) => a.qty - b.qty);
  const exp = expiringList(prods, lim);
  const worth = prods.reduce((x, p) => x + Math.max(0, Number(p.qty) || 0) * (Number(p.cost) || 0), 0);
  const units = prods.reduce((x, p) => x + Math.max(0, Number(p.qty) || 0), 0);
  const L = ['📦 <b>Ombor holati</b>', LINE, `Tovar turlari: <b>${prods.length}</b> · jami ${money(units)} dona`, `Ombor qiymati (tannarxda): <b>${money(worth)} so'm</b>`];
  if (neg.length) L.push('', `🔴 <b>Minusda (${neg.length})</b>`, ...neg.slice(0, 12).map(p => `   • ${esc(p.name)}: <b>${p.qty}</b>`));
  if (low.length) L.push('', `🟠 <b>Tugayapti (${low.length})</b>`, ...low.slice(0, 15).map(p => `   • ${esc(p.name)}: ${p.qty} ta qoldi`));
  if (exp.length) L.push('', `⏳ <b>Muddati yaqin (${exp.length})</b>`, ...exp.slice(0, 10).map(x => `   • ${esc(x.n)} — ${dmy(x.d)} · ${x.q} ta (${x.dl < 0 ? -x.dl + ' kun o\'tgan' : x.dl + ' kun qoldi'})`));
  if (!neg.length && !low.length && !exp.length) L.push('', '✅ Hammasi joyida — tugayotgan tovar yo\'q.');
  return L.join('\n');
}

async function debtorsReport() {
  const cl = (await db.collection('clients').get()).docs.map(d => d.data()).filter(c => Number(c.debt) > 0 && !c.archived).sort((a, b) => b.debt - a.debt);
  const sup = (await db.collection('suppliers').get()).docs.map(d => d.data()).filter(s => Number(s.debt) > 0).sort((a, b) => b.debt - a.debt);
  const ct = sum(cl, 'debt'), stt = sum(sup, 'debt');
  const L = ['👥 <b>Qarzlar</b>', LINE, `Mijozlar bizga qarz: <b>${money(ct)} so'm</b> (${cl.length} kishi)`, `Biz yetkazib beruvchilarga: <b>${money(stt)} so'm</b>`];
  if (cl.length) L.push('', '📒 <b>Eng katta qarzdorlar</b>', ...cl.slice(0, 15).map((c, i) => `${i + 1}. ${esc(c.name || '—')}${c.phone ? ` · ${esc(c.phone)}` : ''} — <b>${money(c.debt)}</b>`));
  if (sup.length) L.push('', '🚚 <b>Yetkazib beruvchilar</b>', ...sup.slice(0, 8).map(s => `• ${esc(s.name || '—')} — ${money(s.debt)}`));
  return L.join('\n');
}

function promoText(p) {
  const t = p.type === 'set' ? `to'plam narxi <b>${money(p.price)} so'm</b>` : Number(p.pct) ? `<b>${Number(p.pct)}% chegirma</b>` : Number(p.n) ? `<b>${p.n}+1</b> aksiya` : '';
  const d = (p.days && p.days.length && p.days.length < 7) ? ` · ${p.days.map(x => WD[x]).join(', ')} kunlari` : '';
  return `🎁 <b>${esc(p.name || 'Aksiya')}</b>${t ? ` — ${t}` : ''}${p.to ? `\n    ⏰ ${dmy(p.to)} gacha` : ''}${d}`;
}
function promoActive(p) {
  if (!p || !p.on) return false; const now = new Date(Date.now() + 5 * 3600e3); const d = now.toISOString().slice(0, 10);
  if (p.from && d < p.from) return false; if (p.to && d > p.to) return false;
  if (p.days && p.days.length && !p.days.includes(now.getUTCDay())) return false; return true;
}

async function askName(chat, from) {
  await setUser(from.id, { step: 'name', ts: Date.now() });
  await send(chat, `Assalomu alaykum! 🌿\n<b>${esc(BRAND())}</b> botiga xush kelibsiz.\n${LINE}\nBu yerda xaridlaringiz, keshbek va aksiyalarni ko'rasiz.\n\nRo'yxatdan o'tish uchun <b>ismingizni</b> yozing:`, { remove_keyboard: true });
}

async function onMessage(m) {
  const chat = m.chat.id, from = m.from; if (m.chat.type !== 'private') return;
  const text = (m.text || '').trim();
  // Platforma egasi (asosiy botda): do'konlar ro'yxati, obunani uzaytirish, bloklash
  if (!SHOP_ID && /^\/(dokonlar|uzaytir|bloklash|ochish)\b/.test(text) && await isPlatformOwner(from.id)) {
    const reply = await globalThis.__ECO.platformCommand(text).catch(e => 'Xato: ' + e.message);
    if (reply) return send(chat, reply, /^\/dokonlar\b/.test(text) ? await globalThis.__ECO.shopsKeyboard() : undefined);
  }
  let u = await userState(from.id);

  // ----- Rahbar bo'lib ulanish -----
  if (text === '/rahbar') {
    if (await isAdmin(from.id)) return send(chat, '✅ Siz allaqachon rahbar sifatida ulangansiz.\n\nBuyruqlar:\n💳 Kassa — savdo qilish (pastdagi tugma yoki menyu)\n/yangi — yangi tovar qo\'shish (yoki shunchaki tovar rasmini tashlang)\n/surat — bor tovarga rasm qo\'yish\n/kod — bor tovarga yana shtrix-kod qo\'shish\n/tovarlar — barcha tovarlar ro\'yxati (Excel fayl)\n/takror — bir xil shtrix-kodli tovarlar\n/rasxod — xarajat yozish\n/hisobot · /hafta · /ombor · /qarzdorlar\n/oylik — shu oy · /oylik_otgan — o\'tgan oy\n/rahbarlar — ulangan rahbarlar\n/zaxira — to\'liq zaxira fayli\n/chiqish — rahbar rejimidan chiqish', adminKb);
    await setUser(from.id, { adminStep: 'login' });
    return send(chat, "🔐 Kassadagi <b>rahbar loginini</b> yozing:");
  }
  if (u && u.adminStep === 'login' && text && !text.startsWith('/')) {
    await setUser(from.id, { adminStep: 'pw', adminLogin: text.trim().toLowerCase() });
    return send(chat, "Endi <b>parolni</b> yozing.\n<i>(Xabaringiz darhol o'chiriladi.)</i>");
  }
  if (u && u.adminStep === 'pw' && text) {
    tg('deleteMessage', { chat_id: chat, message_id: m.message_id });
    const t = tries.get(from.id) || { n: 0, ts: Date.now() }; if (Date.now() - t.ts > 3600e3) { t.n = 0; t.ts = Date.now(); }
    await setUser(from.id, { adminStep: null });
    if (t.n >= 5) return send(chat, "⛔ Juda ko'p urinish. 1 soatdan keyin qayta urinib ko'ring.");
    const st = await settings();
    const owner = (st.staff || []).find(x => x.role === 'owner' && !x.off && String(x.login || x.name || '').toLowerCase() === u.adminLogin);
    if (owner && checkCred(owner, text)) {
      const d = await adminDoc(); const ids = d.ids || []; if (!ids.includes(from.id)) ids.push(from.id);
      const info = { ...(d.info || {}), [from.id]: { name: [from.first_name, from.last_name].filter(Boolean).join(' '), user: from.username || '', staff: owner.name || '', ts: Date.now() } };
      await setAdmins({ ids, info });
      tries.delete(from.id);
      return send(chat, `✅ <b>Rahbar sifatida ulandingiz!</b>\n${LINE}\nSizga yuboriladi:\n• har bir yangi Telegram buyurtma\n• omborga kirim va inventarizatsiya\n• har kuni 21:30 da kunlik hisobot\n• har kecha zaxira fayli\n\nPastdagi tugmalar — sizning panelingiz 👇`, adminKb);
    }
    t.n++; tries.set(from.id, t);
    return send(chat, "❌ Login yoki parol noto'g'ri. Qayta urinish uchun /rahbar yuboring.");
  }

  // ----- Rahbar paneli -----
  const amAdmin = await isAdmin(from.id);
  if (amAdmin) {
    // Pastdagi klaviatura tugmasi Telegram imzosini bermaydi, shuning uchun kassa inline tugma bilan ochiladi.
    if (text === B.kassa || text === '/kassa') return send(chat, '💳 Kassani ochish uchun pastdagi tugmani bosing.\n<i>Yoki chapdagi «💳 Kassa» menyu tugmasi.</i>', { inline_keyboard: [[{ text: '💳 Kassani ochish', web_app: { url: KASSA_SALE_URL } }]] });
    if (text === '/yangi' || text === B.newp) { await exCancel(from.id); await kdCancel(from.id); await srCancel(from.id); return npStart(chat, from); }
    if (text === '/surat' || text === B.photo) { await exCancel(from.id); return srStart(chat, from); }
    if (text === '/kod' || text === B.code) { await exCancel(from.id); return kdStart(chat, from); }
    if (text === '/rasxod' || text === B.exp) { await db.doc(`botDrafts/${from.id}`).delete(); await kdCancel(from.id); await srCancel(from.id); return exStart(chat, from); }
    if (await exMessage(m, NP_RESERVED)) return;
    if (await kdMessage(m, NP_RESERVED)) return;
    if (await srMessage(m, NP_RESERVED)) return;
    if (await npMessage(m, NP_RESERVED)) return;
    if (text === B.report || text === OLD_REPORT || text === '/hisobot') return send(chat, await dailyReport('Bugungi hisobot (hozirgacha)'), adminKb);
    if (text === B.week || text === '/hafta') return send(chat, await weekReport(), adminKb);
    if (text === B.stock || text === '/ombor') return send(chat, await stockReport(), adminKb);
    if (text === B.debtors || text === '/qarzdorlar') return send(chat, await debtorsReport(), adminKb);
    if (text === '/takror') return send(chat, dupReport(dupGroups(await allProducts()), { esc, money, LINE }), adminKb);
    if (text === '/tovarlar') return sendProductList(chat);
    if (text === '/oylik') { const t = new Date(Date.now() + 5 * 3600e3); return send(chat, await monthlyReport(t.getUTCFullYear(), t.getUTCMonth()), adminKb); }
    if (text === '/oylik_otgan') { const t = new Date(Date.now() + 5 * 3600e3); let y = t.getUTCFullYear(), m = t.getUTCMonth() - 1; if (m < 0) { m = 11; y--; } return send(chat, await monthlyReport(y, m), adminKb); }
    if (text === '/ovoz' || text === B.voice) { await send(chat, '⏳ Ovozli hisobot tayyorlanmoqda…', adminKb); try { await sendVoiceReport([from.id]); } catch (e) { await send(chat, '⚠️ Ovoz tayyorlab bo\'lmadi: ' + esc(e.message), adminKb); } return; }
    if (text === '/zaxira') { await send(chat, '⏳ Zaxira tayyorlanmoqda…', adminKb); await sendBackup(new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10), true, [from.id]); return; }
    if (text === '/chiqish') { await removeAdmin(from.id); return send(chat, '👋 Rahbar rejimidan chiqdingiz. Hisobot va xabarlar endi kelmaydi.', mainKb); }
    if (text === '/rahbarlar') {
      const d = await adminDoc(); const ids = d.ids || [];
      return send(chat, `👑 <b>Ulangan rahbarlar (${ids.length})</b>\n${LINE}\n${ids.map(id => { const x = (d.info || {})[id] || {}; return `• ${esc(x.name || id)}${x.user ? ` @${esc(x.user)}` : ''}${id === from.id ? ' (siz)' : `\n   o'chirish: /ochir_${id}`}`; }).join('\n')}`, adminKb);
    }
    const mo = text.match(/^\/ochir_(\d+)$/);
    if (mo) { const id = Number(mo[1]); if (id === from.id) return send(chat, 'O\'zingizni o\'chirish uchun /chiqish yuboring.', adminKb); await removeAdmin(id); send(id, '🔒 Rahbar rejimingiz o\'chirildi.', mainKb).catch(() => {}); return send(chat, '✅ O\'chirildi.', adminKb); }
  }

  if (text === '/start' || !u) {
    const meCl = u && (u.step === 'done' || u.step === 'bday') ? await clientOf(u) : null;
    if (meCl && !meCl.bday && !amAdmin) { await setUser(from.id, { step: 'bday' }); return askBday(chat); }
    if (u && u.step === 'done' && meCl) return send(chat, `Xush kelibsiz, <b>${esc(u.name)}</b>! 🌿\nQuyidagi tugmalardan foydalaning 👇`, amAdmin ? adminKb : mainKb);
    if (amAdmin) return send(chat, '👑 Rahbar paneli tayyor. Pastdagi tugmalardan foydalaning 👇\n\n➕ Yangi tovar — tovar rasmini tashlang yoki /yangi', adminKb);
    return askName(chat, from);
  }
  // Rahbardan mijoz sifatida ro'yxatdan o'tish (ism, telefon, tug'ilgan kun) talab qilinmaydi.
  if (amAdmin && u.step !== 'done') return send(chat, 'Pastdagi tugmalardan foydalaning 👇', adminKb);

  if (u.step === 'name') {
    if (!text || text.startsWith('/') || text.length > 60) return send(chat, 'Iltimos, ismingizni yozing:');
    await setUser(from.id, { step: 'phone', name: text });
    return send(chat, `Rahmat, <b>${esc(text)}</b>! 😊\nEndi pastdagi tugma orqali <b>telefon raqamingizni</b> yuboring:`, phoneKb);
  }

  if (u.step === 'phone') {
    const c = m.contact;
    if (!c) return send(chat, 'Iltimos, pastdagi «📱 Telefon raqamni yuborish» tugmasini bosing.', phoneKb);
    if (c.user_id !== from.id) return send(chat, 'Iltimos, o\'zingizning raqamingizni yuboring.', phoneKb);
    const phone = '+' + String(c.phone_number).replace(/\D/g, '');
    // Kassadagi mijoz bilan telefon orqali bog'lash yoki yangisini yaratish
    const tgInfo = { tgId: from.id, tgUser: from.username || '' };
    const hit = (await M.clients.entries()).find(([, c]) => last9(c.phone) === last9(phone));
    let clientId, client;
    if (hit) {
      [clientId, client] = hit;
      await db.doc(`clients/${clientId}`).update(tgInfo); M.clients.patch(clientId, tgInfo, client);
    } else {
      const ref = db.collection('clients').doc(); clientId = ref.id;
      client = { name: u.name, phone, discount: 0, note: 'Telegram orqali', debt: 0, cashback: 0, created: Date.now(), ...tgInfo };
      await ref.set(client); M.clients.patch(clientId, client);
    }
    if (client.bday) {
      await setUser(from.id, { step: 'done', clientId, phone, regTs: Date.now() });
      return send(chat, regDoneText(phone), mainKb);
    }
    await setUser(from.id, { step: 'bday', clientId, phone, regTs: Date.now() });
    return askBday(chat);
  }

  if (u.step === 'bday') {
    const done = async (msg) => { await setUser(from.id, { step: 'done', bdayAsked: true }); return send(chat, msg, amAdmin ? adminKb : mainKb); };
    const bd = parseBday(text);
    if (!bd) return send(chat, "Sanani tushunmadim 🙏\nIltimos, shu ko'rinishda yozing: <b>15.03.1995</b> (kun.oy.yil)", bdayKb);
    if (u.clientId) { await db.doc(`clients/${u.clientId}`).update({ bday: bd }); await M.clients.get(u.clientId).then(c => M.clients.patch(u.clientId, { bday: bd }, c)).catch(() => {}); }
    return done(`🎂 Rahmat! Tug'ilgan kuningiz saqlandi: <b>${dmy(bd)}</b>\nO'sha kuni sizni albatta tabriklaymiz 🎁` + (u.phone && !u.bdayAsked ? `\n\n` + regDoneText(u.phone) : ''));
  }

  const kb = amAdmin ? adminKb : mainKb;
  if (text === B.promo || text === '/aksiya') {
    const st = await settings(); const act = (st.promos || []).filter(promoActive);
    const bd = Number(st.bdayPct) ? `\n\n🎂 Tug'ilgan kuningizda — <b>${Number(st.bdayPct)}% chegirma</b>!` : '';
    const cbp = Number(st.cashbackPct) ? `\n💰 Har xariddan <b>${Number(st.cashbackPct)}% keshbek</b>.` : '';
    return send(chat, act.length ? `🎁 <b>Hozirgi aksiyalar</b>\n${LINE}\n${act.map(promoText).join('\n\n')}${cbp}${bd}` : `Hozircha faol aksiya yo'q.${cbp}${bd}\n\nYangi aksiyalar haqida shu yerda xabar beramiz 🌿`, kb);
  }
  if (text === B.contact) {
    const st = await settings();
    return send(chat, `☎️ <b>${esc(st.shopName || BRAND())}</b>${st.phone ? `\n📱 ${esc(st.phone)}` : ''}\n\nBuyurtma berish uchun «🛍 Do'kon» tugmasini bosing.`, kb);
  }
  if (text === B.orders || text === '/buyurtmalar') return ORD.myOrders(chat, from.id, kb);

  const cl = await clientOf(u);
  if (!cl) {
    if (amAdmin) return send(chat, 'Pastdagi tugmalardan foydalaning 👇', adminKb);
    await setUser(from.id, { step: 'name' }); return askName(chat, from);
  }
  // Tug'ilgan kuni yo'q mijoz — majburiy: kiritmaguncha bot ishlamaydi
  if (!cl.bday && !amAdmin) {
    await setUser(from.id, { step: 'bday' });
    return askBday(chat);
  }

  if (text === B.buys) {
    const snap = await db.collection('sales').where('clientId', '==', cl.id).get();
    const sales = snap.docs.map(d => d.data()).sort((a, b) => b.ts - a.ts);
    if (!sales.length) return send(chat, '🧾 Hozircha xaridlaringiz yo\'q.\n\nBirinchi xaridingizni kutamiz 🌿', kb);
    const tot = sales.reduce((a, s) => a + (Number(s.total) || 0), 0);
    const lines = sales.slice(0, 8).map(s => `🧾 <b>${esc(s.no)}</b> · ${fmt(s.ts)}\n${(s.items || []).map(i => `   • ${esc(i.name)} × ${i.qty}`).join('\n')}\n   💵 <b>${money(s.total)} so'm</b>${Number(s.debt) ? ` (qarzga ${money(s.debt)})` : ''}${Number(s.cbEarned) ? ` · 💰 +${money(s.cbEarned)}` : ''}`);
    return send(chat, `🧾 <b>Xaridlaringiz</b>\n${LINE}\nJami: <b>${sales.length}</b> ta xarid · <b>${money(tot)} so'm</b>\n\n${lines.join('\n\n')}${sales.length > 8 ? '\n\n<i>…oxirgi 8 tasi ko\'rsatildi</i>' : ''}`, kb);
  }
  if (text === B.cb) {
    const st = await settings();
    const pct = Number(st.cashbackPct) || 0;
    return send(chat, `💰 <b>Keshbekingiz</b>\n${LINE}\n<b>${money(cl.cashback)} so'm</b>\n\n${pct ? `Har xariddan <b>${pct}%</b> keshbek yoziladi. ` : ''}Keshbekni do'konda keyingi xaridda to'lov sifatida ishlatishingiz mumkin.`, kb);
  }
  if (text === B.debt) {
    const d = Number(cl.debt) || 0;
    if (d <= 0) return send(chat, '📒 Sizda qarz yo\'q. Rahmat! 🌿', kb);
    const p = await db.collection('payments').where('refId', '==', cl.id).get();
    const pAll = p.docs.map(x => ({ id: x.id, ...x.data() })).filter(x => x.kind === 'client'), pRev = new Set(pAll.filter(x => x.rev).map(x => x.rev));
    const pays = pAll.filter(x => !x.rev && !pRev.has(x.id)).sort((a, b) => b.ts - a.ts).slice(0, 5);
    return send(chat, `📒 <b>Qarzingiz</b>\n${LINE}\n<b>${money(d)} so'm</b>${pays.length ? `\n\nOxirgi to'lovlaringiz:\n${pays.map(x => `✅ ${fmt(x.ts)} — ${money(x.amount)} so'm`).join('\n')}` : ''}`, kb);
  }
  return send(chat, 'Quyidagi tugmalardan birini tanlang 👇', kb);
}

// ---------- Telegram mini-ilova ma'lumotini tekshirish (soxta buyurtmalardan himoya) ----------
const WEBAPP_SECRET = createHmac('sha256', 'WebAppData').update(TOKEN).digest();
function verifyInitData(raw, tgId) {
  try {
    if (!raw) return false;
    const p = new URLSearchParams(raw); const hash = p.get('hash'); if (!hash) return false; p.delete('hash');
    const dcs = [...p.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).map(([k, v]) => `${k}=${v}`).join('\n');
    const calc = createHmac('sha256', WEBAPP_SECRET).update(dcs).digest();
    const got = Buffer.from(hash, 'hex'); if (got.length !== calc.length || !timingSafeEqual(got, calc)) return false;
    if (Date.now() / 1000 - Number(p.get('auth_date') || 0) > 86400) return false;
    const user = JSON.parse(p.get('user') || '{}'); return !tgId || Number(user.id) === Number(tgId);
  } catch { return false; }
}

// Bot to'xtab qolgan paytdagi voqealar ham o'tkazib yuborilmasin: oxirgi kunlarni ham ko'radi (har biri bir marta, belgi bilan).
const START = Date.now();
const SINCE_ORDERS = START - 3 * 864e5, SINCE_SALES = START - 2 * 3600e3, SINCE_EVENTS = START - 2 * 864e5;

// Kassada sotuv bo'lsa — Telegramdagi mijozga xabar
db.collection('sales').where('ts', '>=', SINCE_SALES).onSnapshot(async snap => {
  for (const ch of snap.docChanges()) {
    if (ch.type !== 'added') continue;
    const s = ch.doc.data(); if (!s.clientId || s.tgNotified) continue;
    const c = await db.doc(`clients/${s.clientId}`).get(); const cd = c.exists ? c.data() : null;
    if (!cd || !cd.tgId) continue;
    await ch.doc.ref.update({ tgNotified: true });
    await send(cd.tgId, `🛍 <b>Xaridingiz uchun rahmat!</b>\n${LINE}\n🧾 Chek ${esc(s.no)} · <b>${money(s.total)} so'm</b>${(s.items || []).length ? `\n${(s.items || []).slice(0, 10).map(i => `   • ${esc(i.name)} × ${i.qty}`).join('\n')}` : ''}${Number(s.cbEarned) ? `\n\n💰 Keshbek: <b>+${money(s.cbEarned)}</b> so'm (jami ${money(s.cbAfter)})` : ''}${Number(s.debt) ? `\n📒 Qarzga: ${money(s.debt)} so'm (jami qarz ${money(s.debtAfter)})` : ''}`, mainKb);
  }
}, e => console.error('sales listener', e.message));

// Telegram do'kon buyurtmalari (raqam, narx tekshiruvi, holat xabarlari, rahbar tugmalari) — orders.js
const ORD = initOrders({ db, admin, tg, send, esc, money, LINE, fmt, sleep, admins, isAdmin, settings, verifyInitData, SHOP_URL, live: () => CFG.live(), SINCE: SINCE_ORDERS });

setInterval(async () => {
  try {
    const t = new Date(Date.now() + 5 * 3600e3); if (t.getUTCHours() < 21 || (t.getUTCHours() === 21 && t.getUTCMinutes() < 30)) return;
    const key = t.toISOString().slice(0, 10); if (doneAlready('lastDaily', key)) return; const st = await db.doc('meta/botState').get();
    if (st.exists && st.data().lastDaily === key) return;
    await db.doc('meta/botState').set({ lastDaily: key }, { merge: true });
    await notifyAdmins(await dailyReport(`Kunlik hisobot · ${dmy(key)}`));
    if (alertCfg.voice !== false) await sendVoiceReport().catch(e => console.error('voice report', e.message));
  } catch (e) { console.error('daily', e.message); }
}, 60e3);

// ---------- Kassaga kirgan xodimni server tasdiqlaydi ----------
const PERM_DEF = { addProd: 0, editProd: 0, seeCost: 0, editStock: 0, labels: 1, intake: 0, inv: 1, suppliers: 0, price: -1, debt: 1, ret: 1, shift: 1, exp: 1, clients: 1, report: 1 };
function effPerms(staff, st) {
  const p = {}; for (const [k, d] of Object.entries(PERM_DEF)) p[k] = staff.role === 'owner' ? true : (staff.perms && k in staff.perms ? !!staff.perms[k] : d === -1 ? !!st.sellerPrice : !!d);
  return p;
}
function sessFor(staff, st) { return { staffId: staff.id, name: staff.name || '', role: staff.role === 'owner' ? 'owner' : 'seller', perms: effPerms(staff, st), ts: Date.now(), exp: Date.now() + 7 * 864e5 }; }
// Parolni taxmin qilishdan himoya: qurilma yoki profil bo'yicha 15 daqiqada 5 ta xato → 15 daqiqa blok.
const failsByDev = new Map(), failsByStaff = new Map(), LOCK_N = 5, LOCK_MS = 15 * 60e3;
function failHit(map, key) { const now = Date.now(); const L = (map.get(key) || []).filter(x => now - x < LOCK_MS); L.push(now); map.set(key, L); return L.length; }
function locked(map, key) { const now = Date.now(); const L = (map.get(key) || []).filter(x => now - x < LOCK_MS); map.set(key, L); return L.length >= LOCK_N; }
async function handleSessReq(doc) {
  const r = doc.data() || {}, uid = doc.id; const st = await settings();
  const staff = (st.staff || []).find(x => x.id === r.staffId);
  if (locked(failsByDev, uid) || (r.staffId && locked(failsByStaff, r.staffId))) {
    await db.doc(`sessions/${uid}`).set({ role: 'none', perms: {}, staffId: null, ts: Date.now(), err: 'locked' });
    await doc.ref.delete(); return;
  }
  const ok = !!(staff && !staff.off && r.pw && checkCred(staff, String(r.pw)));
  await db.doc(`sessions/${uid}`).set(ok ? sessFor(staff, st) : { role: 'none', perms: {}, staffId: null, ts: Date.now(), err: 'bad' });
  await doc.ref.delete();
  if (!ok) {
    const n1 = failHit(failsByDev, uid), n2 = r.staffId ? failHit(failsByStaff, r.staffId) : 0;
    if (n1 === LOCK_N || n2 === LOCK_N) await notifyAdmins(`⚠️ <b>Xavfsizlik</b>\n«${esc(staff ? staff.name : 'noma\'lum')}» profiliga ketma-ket ${LOCK_N} marta noto'g'ri parol kiritildi. Kirish 15 daqiqaga bloklandi.`);
  } else { failsByDev.delete(uid); if (r.staffId) failsByStaff.delete(r.staffId); }
}
// Telegram ichidagi kassa («💳 Kassa»): kassa sessions/{uid} ga Telegram imzosini (tgInit) yozadi.
// Imzo to'g'ri va foydalanuvchi bot rahbari bo'lsa — qurilma ulanadi va rahbar sessiyasi beriladi (login/parolsiz).
async function handleTgKassa(doc) {
  const r = doc.data() || {}, uid = doc.id;
  if (!r.tgInit) return;
  let tgId = 0;
  try { tgId = Number(JSON.parse(new URLSearchParams(r.tgInit).get('user') || '{}').id) || 0; } catch {}
  const deny = () => doc.ref.set({ role: 'none', perms: {}, staffId: null, ts: Date.now(), err: 'tg' });
  if (!tgId || !verifyInitData(r.tgInit, tgId) || !(await isAdmin(tgId))) return deny();
  const st = await settings(), d = await adminDoc(), want = ((d.info || {})[tgId] || {}).staff;
  const owners = (st.staff || []).filter(x => x.role === 'owner' && !x.off);
  const staff = owners.find(x => x.name === want) || owners[0];
  if (!staff) return deny();
  await db.doc(`devices/${uid}`).set({ tg: tgId, ts: Date.now(), ua: 'Telegram kassa' }, { merge: true });
  await doc.ref.set({ ...sessFor(staff, st), tg: tgId });
}
db.collection('sessions').onSnapshot(snap => { for (const ch of snap.docChanges()) if (ch.type !== 'removed' && ch.doc.data().tgInit) handleTgKassa(ch.doc).catch(e => console.error('tg kassa', e.message)); }, e => console.error('sessions listener', e.message));
db.collection('sessReq').onSnapshot(snap => { for (const ch of snap.docChanges()) if (ch.type !== 'removed') handleSessReq(ch.doc).catch(e => console.error('sess', e.message)); }, e => console.error('sessReq listener', e.message));

// Rahbar xodim ruxsatini o'zgartirsa yoki profilni yopsa, ochiq sessiyalar darhol yangilanadi.
// Rahbar paroli o'zgarsa — botdagi rahbarlar ro'yxati tozalanadi (qayta /rahbar bilan ulanadi).
const ownerSig = st => createHash('sha256').update(JSON.stringify((st.staff || []).filter(x => x.role === 'owner' && !x.off).map(x => [x.id, x.hash || x.pinHash || '']).sort())).digest('hex').slice(0, 24);
db.doc('meta/settings').onSnapshot(async d => {
  try {
    const st = d.exists ? d.data() : {}; const ss = await db.collection('sessions').get();
    for (const x of ss.docs) {
      const v = x.data(); if (!v.staffId) continue; const staff = (st.staff || []).find(y => y.id === v.staffId);
      if (!staff || staff.off) await x.ref.set({ role: 'none', perms: {}, staffId: null, ts: Date.now() });
      else { const n = { ...sessFor(staff, st), exp: v.exp, ts: v.ts }; if (JSON.stringify([n.role, n.perms]) !== JSON.stringify([v.role, v.perms])) await x.ref.set(n); }
    }
    const sig = ownerSig(st); const bs = await db.doc('meta/botState').get(); const old = bs.exists ? bs.data().ownerSig : null;
    if (old !== sig) {
      await db.doc('meta/botState').set({ ownerSig: sig }, { merge: true });
      if (old) {
        const ids = await admins();
        if (ids.length) {
          await setAdmins({ ids: [], info: {} });
          for (const id of ids) { await send(id, '🔒 Rahbar paroli o\'zgartirildi. Xavfsizlik uchun rahbar rejimi o\'chirildi.\nQayta ulanish uchun /rahbar yuboring.', mainKb); await sleep(40); }
        }
      }
    }
  } catch (e) { console.error('sess refresh', e.message); }
}, e => console.error('settings listener', e.message));

// Omborga kirim qilinganda rahbarga xabar: kim, kimdan, qancha.
db.collection('purchases').where('ts', '>=', SINCE_EVENTS).onSnapshot(async snap => {
  for (const ch of snap.docChanges()) {
    if (ch.type !== 'added') continue; const x = ch.doc.data(); if (x.notified) continue;
    await ch.doc.ref.update({ notified: true }).catch(() => {});
    const n = (x.items || []).reduce((s, i) => s + (Number(i.qty) || 0), 0);
    // Kassada tuzatish: "rev" — eski yozuvni bekor qiluvchi, "fix" — to'g'rilangan kirim.
    if (x.rev) {
      if (x.del) await notifyAdmins(`🗑 <b>Kirim bekor qilindi</b>\n${LINE}\n👤 ${esc(x.fixBy || '—')}\n🚚 ${esc(x.supplierName || '')}\n📦 ${(x.items || []).length} xil · ${Math.abs(n)} dona · <b>${money(Math.abs(Number(x.total) || 0))} so'm</b>${x.why ? `\n📝 Sababi: ${esc(x.why)}` : ''}`);
      continue;
    }
    if (x.fix) {
      await notifyAdmins(`✏️ <b>Kirim tuzatildi</b>\n${LINE}\n👤 Tuzatdi: <b>${esc(x.fixBy || '—')}</b> (qabul qilgan: ${esc(x.seller || '—')})\n🚚 ${esc(x.supplierName || '')}\n📦 ${(x.items || []).length} xil · ${n} dona · <b>${money(x.total)} so'm</b>${x.why ? `\n📝 Sababi: ${esc(x.why)}` : ''}\n${(x.items || []).slice(0, 8).map(i => `   • ${esc(i.name)} × ${i.qty}`).join('\n')}`);
      continue;
    }
    await notifyAdmins(`📥 <b>Omborga kirim</b>\n${LINE}\n👤 Qabul qildi: <b>${esc(x.seller || '—')}</b>\n🚚 ${esc(x.supplierName || '')}\n📦 ${(x.items || []).length} xil · ${n} dona · <b>${money(x.total)} so'm</b>${Number(x.debt) ? `\n📒 Qarzga: ${money(x.debt)} so'm` : ''}\n${(x.items || []).slice(0, 8).map(i => `   • ${esc(i.name)} × ${i.qty}`).join('\n')}`);
  }
}, e => console.error('purchases listener', e.message));

// Mijozlarga ommaviy xabar: kassadagi «Aksiya va mijozlar» bo'limidan navbatga qo'yiladi.
let bcBusy = false;
async function runBroadcasts() {
  if (bcBusy) return; bcBusy = true;
  try {
    const snap = await db.collection('broadcasts').where('status', '==', 'new').get();
    for (const doc of snap.docs) {
      const b = doc.data(); await doc.ref.update({ status: 'sending', started: Date.now() });
      let list = (await db.collection('clients').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.tgId && !c.archived);
      if (Array.isArray(b.ids)) { const set = new Set(b.ids); list = list.filter(c => set.has(c.id)); }
      let sent = 0, failed = 0;
      for (const c of list) {
        const r = await tg('sendMessage', { chat_id: c.tgId, text: String(b.text || ''), reply_markup: mainKb }).catch(() => ({ ok: false }));
        r && r.ok ? sent++ : failed++;
        await sleep(60);
      }
      await doc.ref.update({ status: 'done', sent, failed, finished: Date.now() });
      await notifyAdmins(`📣 Xabar yuborildi: <b>${sent}</b> ta mijozga${failed ? ` (${failed} ta yetmadi — botni bloklagan bo'lishi mumkin)` : ''}.`);
    }
  } catch (e) { console.error('broadcast', e.message); } finally { bcBusy = false; }
}
db.collection('broadcasts').where('status', '==', 'new').onSnapshot(() => runBroadcasts(), e => console.error('broadcast listener', e.message));

// Tug'ilgan kun: har kuni 10:00 da mijozga tabrik (kassadagi tug'ilgan kun chegirmasi yoqilgan bo'lsa, foizi bilan).
setInterval(async () => {
  try {
    const t = new Date(Date.now() + 5 * 3600e3); if (t.getUTCHours() < 10) return;
    const key = t.toISOString().slice(0, 10); if (doneAlready('lastBday', key)) return; const bs = await db.doc('meta/botState').get();
    if (bs.exists && bs.data().lastBday === key) return;
    await db.doc('meta/botState').set({ lastBday: key }, { merge: true });
    const st = await settings(); const pct = Number(st.bdayPct) || 0, rng = st.bdayRange == null ? 3 : Number(st.bdayRange) || 0;
    const md = key.slice(5); const shop = st.shopName || BRAND();
    const list = (await db.collection('clients').get()).docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.bday && String(c.bday).slice(5) === md && !c.archived);
    for (const c of list) if (c.tgId) { await tg('sendMessage', { chat_id: c.tgId, parse_mode: 'HTML', reply_markup: mainKb, text: `🎂 <b>${esc(c.name || '')}, tug'ilgan kuningiz bilan!</b>\n${LINE}\n${esc(shop)} jamoasi sizga sog'lik, baxt va go'zallik tilaydi 🌸${pct ? `\n\n🎁 Sizga sovg'a: <b>${pct}% chegirma</b>${rng ? ` (${rng} kun ichida)` : ''}.\nDo'konga kelganingizda kassada o'zi hisoblanadi.` : ''}` }); await sleep(60); }
    if (list.length) await notifyAdmins(`🎂 <b>Bugun tug'ilgan kun</b>\n${list.map(c => `• ${esc(c.name)}${c.phone ? ' · ' + esc(c.phone) : ''}`).join('\n')}`);
  } catch (e) { console.error('bday', e.message); }
}, 60e3);

// ---------- Zaxira ----------
// Har kecha 22:00 da: yakshanba kuni (yoki 7 kundan beri to'liq bo'lmasa) — to'liq zaxira,
// boshqa kunlari — yengil zaxira (tovarlar, mijozlar, sozlamalar to'liq + oxirgi 8 kunlik savdo va harakatlar).
// Bu Firebase bepul limitini (kuniga 50 000 o'qish) tejaydi. Ikkalasi ham «Zaxiradan tiklash» bilan tiklanadi.
const FULL_COLS = ['products', 'clients', 'suppliers', 'meta', 'inventory', 'certs', 'broadcasts', 'catalog', 'tgUsers'];
const TS_COLS = ['sales', 'payments', 'purchases', 'returns', 'expenses', 'shifts', 'stockLog', 'certUses', 'orders'];
async function sendBackup(key, full, to) {
  const docs = []; const since = Date.now() - 8 * 864e5; let sentTo = 0;
  // Tovarlar — xotiradagi jonli nusxadan; «catalog» faqat to'liq zaxirada (kassa uni tovarlardan o'zi qayta tuzadi).
  for (const { id, ...p } of await allProducts()) docs.push(['products/' + id, p]);
  for (const c of FULL_COLS.filter(c => c !== 'products' && (full || c !== 'catalog'))) (await db.collection(c).get()).docs.forEach(d => { if (!(c === 'meta' && (d.id === 'botState' || d.id === 'botAdmins'))) docs.push([c + '/' + d.id, d.data()]); });
  for (const c of TS_COLS) (await (full ? db.collection(c).get() : db.collection(c).where('ts', '>=', since).get())).docs.forEach(d => docs.push([c + '/' + d.id, d.data()]));
  let buf = Buffer.from(JSON.stringify({ app: 'eco-aroma-kassa', v: 2, ts: Date.now(), part: full ? 'full' : 'light', docs })), name = `eco-kassa-${full ? 'toliq' : 'yengil'}-zaxira-${key}.json`;
  if (buf.length > 45e6) { buf = gzipSync(buf); name += '.gz'; }
  const ids = to || await admins();
  for (const id of ids) {
    const fd = new FormData();
    fd.append('chat_id', String(id));
    fd.append('caption', `💾 ${full ? 'To\'liq' : 'Yengil (oxirgi 8 kun)'} zaxira · ${dmy(key)} · ${docs.length} ta yozuv\nKerak bo'lsa: Kassa → Sozlamalar → «Zaxiradan tiklash».${full ? '' : '\nTo\'liq zaxira — har yakshanba yoki /zaxira buyrug\'i bilan.'}`);
    fd.append('document', new Blob([buf]), name);
    const r = await fetch(API + 'sendDocument', { method: 'POST', body: fd }).then(x => x.json()).catch(e => ({ ok: false, description: e.message }));
    if (r.ok) sentTo++; else console.error('backup send', r.description);
  }
  if (TOKEN && ids.length && !sentTo) throw new Error('zaxira hech kimga yetib bormadi');
  if (full) await db.doc('meta/botState').set({ lastFullBackup: key }, { merge: true });
}
let backupRetryAt = 0;
setInterval(async () => {
  try {
    const t = new Date(Date.now() + 5 * 3600e3); if (t.getUTCHours() < 22) return;
    const key = t.toISOString().slice(0, 10); if (doneAlready('lastBackup', key)) return; const bs = await db.doc('meta/botState').get(); const b = bs.exists ? bs.data() : {};
    if (b.lastBackup === key) return;
    if (Date.now() < backupRetryAt) return;
    await db.doc('meta/botState').set({ lastBackup: key }, { merge: true });
    const full = t.getUTCDay() === 0 || !b.lastFullBackup || (Date.parse(key) - Date.parse(b.lastFullBackup)) >= 7 * 864e5;
    try { await sendBackup(key, full); }
    catch (e) {   // yuborilmagan zaxira «yuborildi» deb qolmasin: 20 daqiqadan keyin yana uriniladi
      backupRetryAt = Date.now() + 20 * 60e3;
      await db.doc('meta/botState').set({ lastBackup: '' }, { merge: true });
      throw e;
    }
  } catch (e) { console.error('backup', e.message); }
}, 60e3);

// Inventarizatsiya: har oyning belgilangan kunida (Sozlama: meta/settings.invDay, 0 = o'chiq) soat 10:00 da eslatma.
setInterval(async () => {
  try {
    const t = new Date(Date.now() + 5 * 3600e3); if (t.getUTCHours() < 10) return;
    const st = await settings(); const day = st.invDay == null ? 1 : Number(st.invDay) || 0; if (!day || t.getUTCDate() !== day) return;
    const key = t.toISOString().slice(0, 7); if (doneAlready('lastInvRemind', key)) return; const bs = await db.doc('meta/botState').get();
    if (bs.exists && bs.data().lastInvRemind === key) return;
    await db.doc('meta/botState').set({ lastInvRemind: key }, { merge: true });
    const m0 = Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - 5 * 3600e3;
    const inv = (await db.collection('inventory').get()).docs.map(d => d.data());
    if (inv.some(x => x.status === 'done' && Number(x.finished) >= m0)) return;
    const open = inv.some(x => x.status === 'open');
    await notifyAdmins(open
      ? "📋 <b>Inventarizatsiya boshlangan, lekin hali yakunlanmagan.</b>\nKassada «Inventarizatsiya» bo'limini ochib, sanashni tugating va «Yakunlash» bosing."
      : "📋 <b>Inventarizatsiya vaqti keldi!</b>\nBu oy tovarlar hali sanalmagan. Kassada «Inventarizatsiya» bo'limini oching va «Inventarizatsiyani boshlash» tugmasini bosing.");
  } catch (e) { console.error('inv remind', e.message); }
}, 60e3);

// Inventarizatsiya yakunlanganda rahbarga qisqa hisobot.
db.collection('inventory').where('status', '==', 'done').onSnapshot(async snap => {
  for (const ch of snap.docChanges()) {
    if (ch.type === 'removed') continue; const x = ch.doc.data(); if (x.notified || Number(x.finished) < SINCE_EVENTS) continue;
    await ch.doc.ref.update({ notified: true });
    const bad = (x.items || []).filter(i => i.diff).sort((a, b) => a.diff - b.diff).slice(0, 10);
    await notifyAdmins(`📋 <b>Inventarizatsiya yakunlandi</b> · ${fmt(x.finished)}\n${LINE}\n👤 ${esc(x.finishedBy || '')}\nSanaldi: <b>${x.nCount || 0}</b> ta tovar, farqi bor: <b>${x.nDiff || 0}</b> ta\n🔻 Kam chiqdi: <b>${money(x.short)} so'm</b>\n🔺 Ortiqcha: <b>${money(x.over)} so'm</b>${bad.length ? '\n\n' + bad.map(i => `• ${esc(i.name)}: ${i.sys} → ${i.real} (${i.diff > 0 ? '+' : ''}${i.diff})`).join('\n') : ''}`);
  }
}, e => console.error('inventory listener', e.message));

// Kassa yopilganda rahbarga qisqa hisobot; pul kam yoki ortiqcha chiqsa — alohida ogohlantirish.
db.collection('shifts').where('ts', '>=', SINCE_EVENTS).onSnapshot(async snap => {
  for (const ch of snap.docChanges()) {
    if (ch.type !== 'added') continue; const x = ch.doc.data(); if (x.notified) continue;
    await ch.doc.ref.update({ notified: true }).catch(() => {});
    const d = Number(x.diff) || 0;
    const head = d === 0 ? '✅ <b>Kassa yopildi — hammasi joyida</b>' : d < 0 ? `🔴 <b>Kassa yopildi — ${money(-d)} so'm KAM</b>` : `🟡 <b>Kassa yopildi — ${money(d)} so'm ortiqcha</b>`;
    await notifyAdmins(`${head}\n${LINE}\n👤 Yopdi: <b>${esc(x.seller || '—')}</b> · ${fmt(x.ts)}\n🧾 Cheklar: ${x.nSales || 0} · naqd savdo ${money(x.cashSales)} · karta ${money(x.cardSales)}\n💵 Bo'lishi kerak: <b>${money(x.expected)}</b> · sanaldi: <b>${money(x.counted)}</b>\n📤 Olib ketildi: ${money(x.taken)} · ertaga uchun qoldi: ${money(x.left)}${x.note ? `\n📝 ${esc(x.note)}` : ''}`);
  }
}, e => console.error('shifts listener', e.message));

// ---------- Shubhali harakatlar: rahbarga darhol xabar ----------
// Sozlama: meta/settings.alerts = { on, discPct, discSum }. Rahbarning o'z harakatlari uchun xabar yuborilmaydi.
// Har yozuv bir marta: belgi (alerted / notified) bilan, bot qayta ishga tushsa ham takrorlanmaydi.
let alertCfg = { on: true, discPct: 10, discSum: 50000 }, ownerNames = new Set();
db.doc('meta/settings').onSnapshot(d => {
  const st = d.exists ? d.data() : {};
  alertCfg = { on: true, discPct: 10, discSum: 50000, ...(st.alerts || {}) };
  ownerNames = new Set((st.staff || []).filter(x => x.role === 'owner').map(x => String(x.name || '').trim()));
}, e => console.error('alerts cfg', e.message));
const byOwner = name => ownerNames.has(String(name || '').trim());
const alertOn = () => alertCfg.on !== false;

db.collection('sales').where('ts', '>=', SINCE_EVENTS).onSnapshot(async snap => {
  for (const ch of snap.docChanges()) {
    if (ch.type !== 'added') continue; const s = ch.doc.data();
    if (s.alerted || !alertOn() || byOwner(s.seller)) continue;
    const sub = Number(s.sub) || 0, promo = (s.promos || []).reduce((x, p) => x + (Number(p.amt) || 0), 0);
    const manual = Math.max(0, (Number(s.discount) || 0) - promo), pct = sub ? Math.round(manual / sub * 100) : 0;
    const bigDisc = manual > 0 && (pct >= (Number(alertCfg.discPct) || 10) || manual >= (Number(alertCfg.discSum) || 50000));
    const cheap = (s.items || []).filter(i => Number(i.cost) > 0 && Number(i.price) < Number(i.cost));
    if (!bigDisc && !cheap.length) continue;
    await ch.doc.ref.update({ alerted: true }).catch(() => {});
    const L = [`⚠️ <b>Diqqat: ${bigDisc ? 'katta chegirma' : 'tannarxdan arzon sotuv'}</b>`, LINE,
      `👤 Sotuvchi: <b>${esc(s.seller || '—')}</b> · ${fmt(s.ts)}`, `🧾 Chek ${esc(s.no)} · <b>${money(s.total)} so'm</b>`];
    if (bigDisc) L.push(`🏷 Qo'lda chegirma: <b>${money(manual)} so'm (${pct}%)</b>${promo ? ` · aksiya ${money(promo)}` : ''}`);
    if (cheap.length) L.push(`📉 Tannarxdan past:`, ...cheap.slice(0, 6).map(i => `   • ${esc(i.name)}: ${money(i.price)} (tannarx ${money(i.cost)})`));
    if (s.clientName) L.push(`🙋 Mijoz: ${esc(s.clientName)}`);
    await notifyAdmins(L.join('\n'));
  }
}, e => console.error('sales alerts', e.message));

db.collection('returns').where('ts', '>=', SINCE_EVENTS).onSnapshot(async snap => {
  for (const ch of snap.docChanges()) {
    if (ch.type !== 'added') continue; const r = ch.doc.data();
    if (r.notified || !alertOn() || byOwner(r.seller)) continue;
    await ch.doc.ref.update({ notified: true }).catch(() => {});
    await notifyAdmins(`↩️ <b>Tovar qaytarildi</b>\n${LINE}\n👤 Qaytardi: <b>${esc(r.seller || '—')}</b> · ${fmt(r.ts)}\n🧾 Chek ${esc(r.saleNo || '')} · <b>${money(r.amount)} so'm</b>${Number(r.cash) ? `\n💵 Naqd qaytarildi: ${money(r.cash)}` : ''}${Number(r.debtOff) ? `\n📒 Qarzdan ayirildi: ${money(r.debtOff)}` : ''}${r.clientName ? `\n🙋 Mijoz: ${esc(r.clientName)}` : ''}\n${(r.items || []).slice(0, 8).map(i => `   • ${esc(i.name)} × ${i.qty}`).join('\n')}${r.why ? `\n📝 Sababi: ${esc(r.why)}` : ''}`);
  }
}, e => console.error('returns alerts', e.message));

// Xarajat va to'lov tuzatilsa yoki o'chirilsa (kirim tuzatishi yuqorida alohida).
for (const [col, label] of [['expenses', 'Xarajat'], ['payments', "To'lov"]]) {
  db.collection(col).where('ts', '>=', SINCE_EVENTS - 60 * 864e5).onSnapshot(async snap => {
    for (const ch of snap.docChanges()) {
      if (ch.type !== 'added') continue; const x = ch.doc.data();
      if (!x.rev || x.notified || !alertOn() || byOwner(x.fixBy) || Number(x.at) < SINCE_EVENTS) continue;
      await ch.doc.ref.update({ notified: true }).catch(() => {});
      let who = '';
      if (col === 'payments' && x.refId) { const r = await db.doc(`${x.kind === 'client' ? 'clients' : 'suppliers'}/${x.refId}`).get().catch(() => null); who = r && r.exists ? r.data().name || '' : ''; }
      const what = col === 'payments' ? `${x.kind === 'client' ? 'Mijozdan olingan' : 'Yetkazib beruvchiga berilgan'}: ${esc(who)}` : esc(x.cat || '');
      await notifyAdmins(`${x.del ? '🗑' : '✏️'} <b>${label} ${x.del ? "o'chirildi" : 'tuzatildi'}</b>\n${LINE}\n👤 ${esc(x.fixBy || '—')} · ${fmt(x.at)}\n${what ? `📌 ${what}\n` : ''}💵 Eski summa: <b>${money(Math.abs(Number(x.amount) || 0))} so'm</b> (${fmt(x.ts)})${x.why ? `\n📝 Sababi: ${esc(x.why)}` : ''}`);
    }
  }, e => console.error(col + ' alerts', e.message));
}

async function allProducts() { return stockReady ? [...prodMap.values()] : (await db.collection('products').get()).docs.map(d => ({ id: d.id, ...d.data() })); }
async function sendProductList(chat) {
  const prods = await allProducts(), act = prods.filter(p => !p.archived), dups = dupGroups(act).length;
  const fd = new FormData();
  fd.append('chat_id', String(chat));
  fd.append('caption', `📋 Kassadagi tovarlar: ${act.length} ta${dups ? `\n⚠️ Bir xil kodli: ${dups} ta — ro'yxatda «Takror kod: HA». Batafsil: /takror` : '\n✅ Takror kod yo\'q'}`);
  fd.append('document', new Blob([productsCsv(act)], { type: 'text/csv' }), `tovarlar-${new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10)}.csv`);
  const r = await fetch(API + 'sendDocument', { method: 'POST', body: fd }).then(x => x.json()).catch(e => ({ ok: false, description: e.message }));
  if (!r.ok) { console.error('products csv', r.description); return send(chat, '⚠️ Ro\'yxatni yuborib bo\'lmadi. Kassada: «Tovarlar» bo\'limi.', adminKb); }
}

// Takror qo'riqchisi (server): kassa yoki boshqa qurilma bor kod bilan YANGI tovar yaratsa (eski kesh, oflayn, bir vaqtda) —
// yangisi darhol arxivga olinadi (sotuvda ko'rinmaydi) va rahbarga xabar boradi. Eski tovarlarga tegmaydi.
const prodMap = new Map();
async function stopDup(id, p, hit) {
  try {
    await db.doc(`products/${id}`).update({ archived: true, dupOf: hit.product.id, dupCode: hit.code, dupAt: Date.now() });
    prodMap.set(id, { ...p, id, archived: true });
    const q = Number(p.qty) || 0;
    await notifyAdmins(`⛔ <b>Takror tovar to'xtatildi</b>\n${LINE}\nKassada «<b>${esc(p.name || '—')}</b>» qo'shildi, lekin <code>${esc(hit.code)}</code> kodi «<b>${esc(hit.product.name || '—')}</b>» tovarida bor.\nIkkinchisi arxivga olindi — sotuvda ikki marta chiqmaydi.` +
      (q ? `\n\n📦 Unga ${money(q)} dona yozilgan edi. Bu yangi kelgan tovar bo'lsa — kassada «${esc(hit.product.name || '')}» ga «Kirim» qiling.` : ''));
  } catch (e) { console.error('dup guard', e.message); }
}
// Tovar kam qolganda yoki tugaganda rahbarga xabar (bir necha tovar bo'lsa — bitta xabarda).
const stockSeen = new Map(); let stockReady = false; const stockQueue = new Map();
const syncCatalog = catalogSync((id, v) => db.doc(`catalog/${id}`).set(v).catch(e => console.error('catalog', e.message)));
db.collection('products').onSnapshot(snap => {
  syncCatalog(snap.docChanges(), stockReady, (M.settings.peek() || {}).allowNegative !== false);
  for (const ch of snap.docChanges()) if (ch.type !== 'removed') prodMap.set(ch.doc.id, { id: ch.doc.id, ...ch.doc.data() }); else prodMap.delete(ch.doc.id);
  for (const ch of snap.docChanges()) {
    if (!stockReady || ch.type !== 'added') continue;
    const np = prodMap.get(ch.doc.id), hit = np && codesOf(np).length ? newcomerDup([...prodMap.values()], np) : null;
    if (hit) stopDup(ch.doc.id, ch.doc.data(), hit);
  }
  for (const ch of snap.docChanges()) {
    const p = ch.doc.data(), id = ch.doc.id, q = Number(p.qty) || 0, min = p.min == null ? 3 : Number(p.min) || 0, prev = stockSeen.get(id);
    stockSeen.set(id, q);
    if (!stockReady || ch.type !== 'modified' || p.archived || prev == null || q >= prev) continue;
    if (prev > 0 && q <= 0) stockQueue.set(id, { name: p.name, q, min, out: true });
    else if (prev > min && q <= min) stockQueue.set(id, { name: p.name, q, min, out: false });
  }
  stockReady = true;
}, e => console.error('products listener', e.message));
setInterval(async () => {
  if (!stockQueue.size) return;
  const L = [...stockQueue.values()]; stockQueue.clear();
  const out = L.filter(x => x.out), low = L.filter(x => !x.out);
  try {
    await notifyAdmins(`📦 <b>Ombor ogohlantirishi</b>\n${LINE}${out.length ? `\n🔴 <b>Tugadi:</b>\n${out.map(x => `   • ${esc(x.name)}`).join('\n')}` : ''}${low.length ? `\n🟡 <b>Kam qoldi:</b>\n${low.map(x => `   • ${esc(x.name)} — ${x.q} dona (chegara ${x.min})`).join('\n')}` : ''}\n\nKassada «Buyurtma ro'yxati» tugmasi yetkazib beruvchiga yuborish uchun ro'yxat tuzib beradi.`);
  } catch (e) { console.error('stock notify', e.message); }
}, 180e3);
// Do'kon sahifasi (katalog.js) va marketpleys sinxroni uchun: xotiradagi tovarlar. Hali yuklanmagan bo'lsa — null.
CFG.live = () => (stockReady && M.settings.ready() ? { products: prodMap, settings: M.settings.peek() } : null);

// ---------- Avtomatik mijoz xabarlari (kassadagi «Aksiya va mijozlar» → «Avtomatik xabarlar») ----------
// Har kuni 11:00 dan keyin bir marta: «mahsulotingiz tugayapti» va «sizni sog'indik». Chegirma mijoz yozuviga
// offer sifatida yoziladi; kassa uni mijoz tanlanganda o'zi qo'llaydi va ishlatilgach o'chiradi.
setInterval(async () => {
  try {
    const t = new Date(Date.now() + 5 * 3600e3); if (t.getUTCHours() < 11) return;
    const st = await settings(); const rf = st.refill || {}, wb = st.winback || {};
    if (!rf.on && !wb.on) return;
    const key = t.toISOString().slice(0, 10); if (doneAlready('lastAutoMsg', key)) return; const bs = await db.doc('meta/botState').get();
    if (bs.exists && bs.data().lastAutoMsg === key) return;
    await db.doc('meta/botState').set({ lastAutoMsg: key }, { merge: true });
    const shop = st.shopName || BRAND(), now = Date.now(), D = 864e5;
    const cls = (await db.collection('clients').get()).docs.map(d => ({ id: d.id, ref: d.ref, ...d.data() })).filter(c => c.tgId && !c.archived);
    const byId = new Map(cls.map(c => [c.id, c])), done = new Set(); let nR = 0, nW = 0;
    const busy = c => done.has(c.id) || (c.offer && Number(c.offer.until) > now);
    const offerTxt = (pct, valid) => pct ? `\n\n🎁 Siz uchun <b>${pct}% chegirma</b> — ${valid} kun amal qiladi. Kassada o'zi hisoblanadi.` : '';
    const give = async (c, kind, pct, valid, text) => {
      const r = await send(c.tgId, text, mainKb).catch(e => ({ ok: false, description: e.message }));
      if (r && r.ok === false) { console.error('auto msg', c.id, r.description); return false; }
      if (pct) await c.ref.update({ offer: { pct, until: now + valid * D, kind, sent: now } });
      done.add(c.id); await sleep(60); return true;
    };
    if (rf.on) {
      const days = Math.max(7, Number(rf.days) || 30), pct = Math.min(50, Number(rf.pct) || 0), valid = Math.max(1, Number(rf.valid) || 7);
      const sales = (await db.collection('sales').where('ts', '>=', dayStart(days)).where('ts', '<', dayStart(days - 1)).get()).docs.map(d => d.data());
      for (const s of sales.sort((a, b) => b.ts - a.ts)) {
        const c = byId.get(s.clientId); if (!c || busy(c) || Number(c.lastTs) > Number(s.ts) + 3600e3) continue;
        const items = (s.items || []).map(i => i.name).filter(Boolean); if (!items.length) continue;
        const what = items.slice(0, 3).join(', ') + (items.length > 3 ? ' va boshqalar' : '');
        if (await give(c, 'refill', pct, valid, `🌿 <b>${esc(c.name || '')}, salom!</b>\n${days} kun oldin ${esc(shop)}dan <b>${esc(what)}</b> olgan edingiz. Tugab qolayotgan bo'lsa — vaqtida to'ldirib qo'ying 😊${offerTxt(pct, valid)}`)) nR++;
      }
    }
    if (wb.on) {
      const days = Math.max(7, Number(wb.days) || 45), pct = Math.min(50, Number(wb.pct) || 0), valid = Math.max(1, Number(wb.valid) || 7);
      const a = dayStart(days), b = dayStart(days - 1);
      for (const c of cls) {
        const l = Number(c.lastTs) || 0; if (l < a || l >= b || busy(c)) continue;
        if (await give(c, 'winback', pct, valid, `🌸 <b>${esc(c.name || '')}, sizni sog'indik!</b>\nAnchadan beri ${esc(shop)}ga kelmadingiz. Yangi mahsulotlar keldi 🌿${offerTxt(pct, valid)}`)) nW++;
      }
    }
    if (nR || nW) await notifyAdmins(`🤖 <b>Avtomatik xabarlar yuborildi</b>\n${LINE}${nR ? `\n🧴 «Mahsulotingiz tugayapti»: <b>${nR}</b> ta mijoz` : ''}${nW ? `\n🌸 «Sizni sog'indik»: <b>${nW}</b> ta mijoz` : ''}`);
  } catch (e) { console.error('auto msgs', e.message); }
}, 60e3);


// ---------- Qarz eslatmasi (kassadagi Sozlamalar → «Qarz eslatmasi») ----------
// Har kuni 12:00 dan keyin bir marta. Botda ro'yxatdan o'tgan qarzdor mijozga har N kunda bir marta
// muloyim eslatma yuboriladi. Oxirgi 3 kunda xarid qilganlarga yozilmaydi. Rahbarga qisqa natija keladi.
setInterval(async () => {
  try {
    const t = new Date(Date.now() + 5 * 3600e3); if (t.getUTCHours() < 12) return;
    const st = await settings(); const dr = st.debtRemind || {}; if (!dr.on) return;
    const key = t.toISOString().slice(0, 10); if (doneAlready('lastDebtRemind', key)) return; const bs = await db.doc('meta/botState').get();
    if (bs.exists && bs.data().lastDebtRemind === key) return;
    await db.doc('meta/botState').set({ lastDebtRemind: key }, { merge: true });
    const every = Math.max(3, Number(dr.days) || 7) * 864e5, min = Math.max(0, Number(dr.min) || 10000), now = Date.now();
    const shop = st.shopName || BRAND();
    const list = (await db.collection('clients').get()).docs.map(d => ({ ref: d.ref, id: d.id, ...d.data() }))
      .filter(c => c.tgId && !c.archived && Number(c.debt) >= min && now - (Number(c.debtRemTs) || 0) >= every && now - (Number(c.lastTs) || 0) >= 3 * 864e5);
    let n = 0, total = 0;
    for (const c of list) {
      const r = await send(c.tgId, `📒 <b>${esc(c.name || 'Hurmatli mijoz')}, assalomu alaykum!</b>\n${LINE}\n${esc(shop)} do'konida qarzingiz: <b>${money(c.debt)} so'm</b>.\nImkoningiz bo'lganda do'konga kelib to'lab qo'yishingizni so'raymiz. Rahmat! 🌿${st.phone ? `\n\n☎️ Savol bo'lsa: ${esc(st.phone)}` : ''}\n\n<i>Qarz tarixini «${B.debt}» tugmasida ko'rasiz.</i>`, mainKb).catch(e => ({ ok: false, description: e.message }));
      if (r && r.ok === false) { console.error('debt remind', c.id, r.description); continue; }
      await c.ref.update({ debtRemTs: now }).catch(() => {}); n++; total += Number(c.debt) || 0; await sleep(60);
    }
    if (n) await notifyAdmins(`📒 <b>Qarz eslatmasi yuborildi</b>\n${LINE}\n<b>${n}</b> ta mijozga · jami qarz <b>${money(total)} so'm</b>`);
  } catch (e) { console.error('debt remind', e.message); }
}, 60e3);

// ---------- Ovozli kunlik hisobot ----------
// Matnli hisobotdan keyin qisqa ovozli xabar. Ovoz: Azure (AZURE_SPEECH_KEY + AZURE_SPEECH_REGION, Madina ovozi)
// bo'lsa — o'sha, aks holda kassadagi AI kaliti (Google Gemini, «Tahlil» bo'limida kiritilgan) bilan Gemini TTS.
const UZ_ONES = ['', 'bir', 'ikki', 'uch', "to'rt", 'besh', 'olti', 'yetti', 'sakkiz', "to'qqiz"];
const UZ_TENS = ['', "o'n", 'yigirma', "o'ttiz", 'qirq', 'ellik', 'oltmish', 'yetmish', 'sakson', "to'qson"];
function uzNum(n) {
  n = Math.round(Math.abs(Number(n) || 0)); if (!n) return 'nol';
  const w = [];
  for (const [v, name] of [[1e9, 'milliard'], [1e6, 'million'], [1e3, 'ming']]) {
    if (n >= v) { const q = Math.floor(n / v); w.push(...(q === 1 && v === 1e3 ? [name] : [uzNum(q), name])); n %= v; }
  }
  if (n >= 100) { if (Math.floor(n / 100) > 1) w.push(UZ_ONES[Math.floor(n / 100)]); w.push('yuz'); n %= 100; }
  if (n >= 10) { w.push(UZ_TENS[Math.floor(n / 10)]); n %= 10; }
  if (n) w.push(UZ_ONES[n]);
  return w.join(' ');
}
// Summani quloqqa qulay qilib aytadi: 3 245 600 → "uch million ikki yuz qirq olti ming so'm".
const uzSum = v => { v = Number(v) || 0; const r = Math.abs(v) >= 1e4 ? Math.round(v / 1e3) * 1e3 : Math.round(v); return (v < 0 ? 'minus ' : '') + uzNum(r) + " so'm"; };

async function dailyVoiceText() {
  const a = dayStart(0), b = a + 864e5, ya = dayStart(1);
  const all = (await db.collection('sales').where('ts', '>=', ya).get()).docs.map(d => d.data());
  const T = all.filter(s => s.ts >= a && s.ts < b), Y = all.filter(s => s.ts >= ya && s.ts < a);
  const tot = sum(T, 'total'), ytot = sum(Y, 'total'), pct = ytot ? Math.round((tot - ytot) / ytot * 100) : null;
  const byP = {}; T.forEach(s => (s.items || []).forEach(i => { byP[i.name] = (byP[i.name] || 0) + (Number(i.qty) || 0); }));
  const top = Object.entries(byP).sort((x, y) => y[1] - x[1]).slice(0, 3).map(x => x[0]);
  const prods = (await allProducts()).filter(p => !p.archived);
  const low = prods.filter(p => Number(p.qty) <= (p.min == null ? 3 : Number(p.min) || 0)).length;
  const cdebt = (await M.clients.entries()).reduce((x, [, c]) => x + Math.max(0, Number(c.debt) || 0), 0);
  const rets = (await db.collection('returns').where('ts', '>=', a).get()).docs.map(d => d.data()).filter(r => r.ts < b);
  const st = await settings();
  const L = [`Assalomu alaykum. ${st.shopName || BRAND()} do'konining bugungi hisoboti.`];
  if (!T.length) L.push('Bugun savdo bo\'lmadi.');
  else {
    L.push(`Bugun ${uzNum(T.length)} ta chek bo'yicha ${uzSum(tot)} savdo bo'ldi.`);
    if (pct !== null && Math.abs(pct) >= 1) L.push(`Bu kechagidan ${uzNum(Math.abs(pct))} foiz ${pct >= 0 ? "ko'p" : 'kam'}.`);
    L.push(`Taxminiy foyda ${uzSum(tot - costOf(T))}.`);
    const card = sum(T, 'card'), debt = sum(T, 'debt'), disc = sum(T, 'discount');
    const cash = sum(T, 'cash'), pays = [cash ? `naqd ${uzSum(cash)}` : '', card ? `karta orqali ${uzSum(card)}` : ''].filter(Boolean);
    if (pays.length) L.push(`To'lovlar: ${pays.join(', ')}.`);
    if (debt) L.push(`Qarzga ${uzSum(debt)} berildi.`);
    if (disc) L.push(`Chegirmalar jami ${uzSum(disc)}.`);
    if (top.length) L.push(`Eng ko'p sotilgan: ${top.join(', ')}.`);
  }
  if (rets.length) L.push(`Qaytarishlar: ${uzNum(rets.length)} ta, ${uzSum(sum(rets, 'amount'))}.`);
  if (low) L.push(`Omborda ${uzNum(low)} xil tovar tugayapti yoki tugagan.`);
  if (cdebt) L.push(`Mijozlarning umumiy qarzi ${uzSum(cdebt)}.`);
  L.push('Batafsil raqamlar yuqoridagi xabarda.');
  return L.join(' ');
}

const pcmToMp3 = (pcm, rate) => {
  const enc = new Mp3Encoder(1, rate, 48), s = new Int16Array(pcm.buffer, pcm.byteOffset, Math.floor(pcm.length / 2)), out = [];
  for (let i = 0; i < s.length; i += 1152) { const b = enc.encodeBuffer(s.subarray(i, i + 1152)); if (b.length) out.push(Buffer.from(b)); }
  const f = enc.flush(); if (f.length) out.push(Buffer.from(f));
  return Buffer.concat(out);
};
// AI kaliti: asosiy do'kon — platforma kaliti (GEMINI_API_KEY) yoki kassadagi kalit.
// Yangi do'kon — avval o'z kaliti (kassa Sozlamalari → AI); bo'lmasa platforma kaliti KUNLIK LIMIT bilan
// (AI_FREE_PHOTO, AI_FREE_TTS), aks holda platforma egasining kaliti cheksiz sarflanib ketardi.
// photoBg — AI fon rasmi (pullik rasm modeli, ~$0.034–0.045 dona): o'z kaliti yo'q do'konlarga kuniga oz.
const AI_LIMITS = { photo: Number(process.env.AI_FREE_PHOTO || 20), photoBg: Number(process.env.AI_FREE_PHOTO_BG || 3), tts: Number(process.env.AI_FREE_TTS || 3) };
export const AI_LIMIT_MSG = "Bugungi bepul AI limiti tugadi. Cheksiz ishlatish uchun kassada Sozlamalar → AI bo'limiga o'z Gemini kalitingizni qo'ying.";
async function aiKey(kind) {
  const own = await db.doc('private/ai').get().then(d => (d.exists ? String(d.data().aiKey || '').trim() : '')).catch(() => '');
  const env = (process.env.GEMINI_API_KEY || '').trim();
  if (!SHOP_ID) return env || own;
  if (own) return own;
  if (!env) return '';
  const ref = db.doc('private/aiUsage'), day = new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
  const ok = await db.runTransaction(async t => {
    const d = (await t.get(ref)).data() || {}, used = d.day === day ? Number(d[kind]) || 0 : 0;
    if (used >= (AI_LIMITS[kind] ?? 0)) return false;
    t.set(ref, d.day === day ? { ...d, [kind]: used + 1 } : { day, [kind]: 1 });
    return true;
  }).catch(e => { console.error(LOG + 'aiUsage', e.message); return false; });
  return ok ? env : null;   // null — limit tugadi
}

async function tts(text) {
  const AK = (process.env.AZURE_SPEECH_KEY || '').trim(), AR = (process.env.AZURE_SPEECH_REGION || '').trim();
  if (AK && AR && !SHOP_ID) {
    const ssml = `<speak version="1.0" xml:lang="uz-UZ"><voice name="${process.env.AZURE_VOICE || 'uz-UZ-MadinaNeural'}">${esc(text)}</voice></speak>`;
    const r = await fetch(`https://${AR}.tts.speech.microsoft.com/cognitiveservices/v1`, { method: 'POST', body: ssml,
      headers: { 'Ocp-Apim-Subscription-Key': AK, 'Content-Type': 'application/ssml+xml', 'X-Microsoft-OutputFormat': 'ogg-24khz-16bit-mono-opus', 'User-Agent': 'eco-kassa-bot' } });
    if (!r.ok) throw new Error('azure ' + r.status);
    return { buf: Buffer.from(await r.arrayBuffer()), name: 'hisobot.ogg' };
  }
  const key = await aiKey('tts');
  if (key === null) throw new Error(AI_LIMIT_MSG);
  if (!key) throw new Error('ovoz uchun kalit yo\'q (kassada AI kaliti yoki AZURE_SPEECH_KEY kerak)');
  const models = [...new Set([(process.env.TTS_MODEL || '').trim(), 'gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'].filter(Boolean))];
  let last = '';
  for (const m of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ text: "O'zbek tilida, sof o'zbekcha talaffuz bilan, iliq va xotirjam ovozda, o'rtacha tezlikda o'qi:\n\n" + text }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: process.env.TTS_VOICE || 'Sulafat' } } } } }) });
    const j = await r.json().catch(() => ({}));
    const part = (((j.candidates || [])[0] || {}).content || {}).parts?.find(p => p.inlineData && p.inlineData.data);
    if (r.ok && part) {
      const rate = Number((String(part.inlineData.mimeType || '').match(/rate=(\d+)/) || [])[1]) || 24000;
      return { buf: pcmToMp3(Buffer.from(part.inlineData.data, 'base64'), rate), name: 'hisobot.mp3' };
    }
    last = `${m}: ${r.status} ${(j.error && j.error.message) || ''}`.slice(0, 200);
    if (r.status === 401 || r.status === 403) break;
  }
  throw new Error('gemini tts — ' + last);
}
async function sendVoiceReport(to) {
  const ids = to || await admins();
  if (!TOKEN || !ids.length) return;   // yuboradigan bot yoki oluvchi yo'q — AI va o'qishlarni behuda sarflamaymiz
  const { buf, name } = await tts(await dailyVoiceText());
  for (const id of ids) {
    const fd = new FormData(); fd.append('chat_id', String(id)); fd.append('caption', '🔊 Kunlik hisobot (ovozli)');
    fd.append('voice', new Blob([buf]), name);
    const r = await fetch(API + 'sendVoice', { method: 'POST', body: fd }).then(x => x.json()).catch(e => ({ ok: false, description: e.message }));
    if (!r.ok) console.error('sendVoice', r.description);
    await sleep(60);
  }
}

// ---------- Oylik foyda-zarar hisoboti: har oyning 1-sanasida 09:30 dan keyin, o'tgan oy uchun ----------
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
async function monthlyReport(y, m) {
  const a = Date.UTC(y, m, 1) - 5 * 3600e3, b = Date.UTC(y, m + 1, 1) - 5 * 3600e3;
  const q = async c => (await db.collection(c).where('ts', '>=', a).where('ts', '<', b).get()).docs.map(d => ({ id: d.id, ...d.data() }));
  const live = L => { const rv = new Set(L.filter(x => x.rev).map(x => x.rev)); return L.filter(x => !x.rev && !x.void && !rv.has(x.id)); };
  const sales = await q('sales'), rets = await q('returns'), exps = live(await q('expenses')), purch = live(await q('purchases'));
  const pa = Date.UTC(y, m - 1, 1) - 5 * 3600e3, prev = (await db.collection('sales').where('ts', '>=', pa).where('ts', '<', a).get()).docs.map(d => d.data());
  const tot = sum(sales, 'total'), cost = costOf(sales), rAmt = sum(rets, 'amount'), rCost = costOf(rets), eAmt = sum(exps, 'amount');
  const gross = tot - rAmt - (cost - rCost), net = gross - eAmt, ptot = sum(prev, 'total'), pct = ptot ? Math.round((tot - ptot) / ptot * 100) : null;
  const byP = {}; sales.forEach(s => (s.items || []).forEach(i => { const o = byP[i.name] = byP[i.name] || { q: 0, s: 0 }; o.q += Number(i.qty) || 0; o.s += (Number(i.qty) || 0) * (Number(i.price) || 0); }));
  const top = Object.entries(byP).sort((x, y) => y[1].s - x[1].s).slice(0, 5);
  const byC = {}; exps.forEach(x => { byC[x.cat || 'Boshqa'] = (byC[x.cat || 'Boshqa'] || 0) + (Number(x.amount) || 0); });
  const byS = {}; sales.forEach(s => { byS[s.seller || '—'] = (byS[s.seller || '—'] || 0) + (Number(s.total) || 0); });
  const days = new Set(sales.map(s => new Date(s.ts + 5 * 3600e3).toISOString().slice(0, 10))).size;
  return [`📅 <b>Oylik hisobot · ${MONTHS[m]} ${y}</b>`, LINE,
    `💵 Savdo: <b>${money(tot)} so'm</b>${pct === null ? '' : `  ${pct >= 0 ? '🟢 ▲' : '🔴 ▼'}${Math.abs(pct)}% o'tgan oyga`}`,
    `🧾 Cheklar: <b>${sales.length}</b> · o'rtacha chek ${money(sales.length ? tot / sales.length : 0)} · savdo kunlari ${days}`,
    rAmt ? `↩️ Qaytarildi: ${money(rAmt)} so'm` : '',
    `📦 Tovar tannarxi: ${money(cost - rCost)} so'm`,
    `📈 Yalpi foyda: <b>${money(gross)} so'm</b>`,
    `🧾 Xarajatlar: ${money(eAmt)} so'm${Object.keys(byC).length ? '\n' + Object.entries(byC).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([k, v]) => `   • ${esc(k)} — ${money(v)}`).join('\n') : ''}`,
    `${net >= 0 ? '✅' : '🔴'} <b>Sof foyda: ${net < 0 ? '−' : ''}${money(Math.abs(net))} so'm</b>`,
    `📥 Omborga kirim: ${purch.length} ta · ${money(sum(purch, 'total'))} so'm`,
    top.length ? `\n🏆 <b>Eng ko'p sotilgan</b>\n${top.map(([k, o], i) => `${i + 1}. ${esc(k)} — ${o.q} dona · ${money(o.s)}`).join('\n')}` : '',
    Object.keys(byS).length ? `\n👤 <b>Sotuvchilar</b>\n${Object.entries(byS).sort((x, y) => y[1] - x[1]).map(([k, v]) => `• ${esc(k)} — ${money(v)}`).join('\n')}` : '',
  ].filter(Boolean).join('\n');
}
setInterval(async () => {
  try {
    const t = new Date(Date.now() + 5 * 3600e3); if (t.getUTCDate() !== 1 || t.getUTCHours() * 60 + t.getUTCMinutes() < 570) return;
    let y = t.getUTCFullYear(), m = t.getUTCMonth() - 1; if (m < 0) { m = 11; y--; }
    const key = `${y}-${m + 1}`; if (doneAlready('lastMonthRep', key)) return; const bs = await db.doc('meta/botState').get();
    if (bs.exists && bs.data().lastMonthRep === key) return;
    await db.doc('meta/botState').set({ lastMonthRep: key }, { merge: true });
    await notifyAdmins(await monthlyReport(y, m));
  } catch (e) { console.error('month report', e.message); }
}, 60e3);

// Inline tugmalar: «Yangi tovar», «Rasxod» va buyurtmani qabul/bekor qilish. Faqat ulangan rahbarlar uchun.
async function onCallback(q) {
  const d = String(q.data || '');
  if (d.startsWith('ord:')) return ORD.onCallback(q);
  if (d.startsWith('pf:')) {
    if (!(await isPlatformOwner(q.from.id))) return tg('answerCallbackQuery', { callback_query_id: q.id, text: 'Bu faqat platforma egasi uchun', show_alert: true });
    const r = await globalThis.__ECO.platformCallback(d).catch(e => ({ text: 'Xato: ' + esc(e.message) }));
    await tg('answerCallbackQuery', { callback_query_id: q.id });
    if (r && q.message) await tg('editMessageText', { chat_id: q.message.chat.id, message_id: q.message.message_id, text: r.text,
      parse_mode: 'HTML', reply_markup: r.kb, link_preview_options: { is_disabled: true } });
    return;
  }
  if (!/^(np|ex|kd|sr):/.test(d)) return tg('answerCallbackQuery', { callback_query_id: q.id });
  if (!(await isAdmin(q.from.id))) return tg('answerCallbackQuery', { callback_query_id: q.id, text: "Bu faqat rahbar uchun", show_alert: true });
  return d.startsWith('ex:') ? exCallback(q) : d.startsWith('kd:') ? kdCallback(q) : d.startsWith('sr:') ? srCallback(q) : npCallback(q);
}

async function setPersonalMenu(id, label, url) {
  try {
    await tg('setChatMenuButton', {
      chat_id: id,
      menu_button: { type: 'web_app', text: label, web_app: { url } },
    });
  } catch (error) {
    console.error('setChatMenuButton', id, error.message);
  }
}

async function setAdminMenu(id) {
  await setPersonalMenu(id, B.kassa, KASSA_SALE_URL);
}

async function setupMenus() {
  await tg('setMyCommands', { commands: [{ command: 'start', description: 'Bosh menyu' }, { command: 'aksiya', description: 'Hozirgi aksiyalar' }] });
  await tg('setChatMenuButton', { menu_button: { type: 'web_app', text: "🛍 Do'kon", web_app: { url: SHOP_URL } } });
  const initialIds = await admins();
  let previousIds = new Set(initialIds);
  let menuUpdates = Promise.all(initialIds.map(setAdminMenu));

  db.doc('meta/botAdmins').onSnapshot(snapshot => {
    const currentIds = new Set(snapshot.data()?.ids || []);
    const addedIds = [...currentIds].filter(id => !previousIds.has(id));
    const removedIds = [...previousIds].filter(id => !currentIds.has(id));
    previousIds = currentIds;

    menuUpdates = menuUpdates.then(async () => {
      for (const id of addedIds) await setAdminMenu(id);
      for (const id of removedIds) await setPersonalMenu(id, "🛍 Do'kon", SHOP_URL);
    });
  }, error => console.error('botAdmins listener', error.message));

  for (const id of initialIds) {
    await tg('setMyCommands', { scope: { type: 'chat', chat_id: id }, commands: [
      { command: 'yangi', description: "Yangi tovar qo'shish" }, { command: 'surat', description: "Bor tovarga rasm qo'yish" }, { command: 'kod', description: "Bor tovarga yana shtrix-kod qo'shish" }, { command: 'rasxod', description: 'Rasxod (xarajat) yozish' }, { command: 'bekor', description: 'Boshlanganini bekor qilish' },
      { command: 'hisobot', description: 'Bugungi hisobot' }, { command: 'ovoz', description: 'Ovozli hisobot' }, { command: 'hafta', description: 'Haftalik hisobot' },
      { command: 'ombor', description: 'Ombor holati' }, { command: 'qarzdorlar', description: 'Qarzlar' },
      { command: 'zaxira', description: "To'liq zaxira fayli" }, { command: 'rahbarlar', description: 'Ulangan rahbarlar' },
      ...(await isPlatformOwner(id) ? [{ command: 'dokonlar', description: "Sotilgan do'konlar va obuna" }] : []),
      { command: 'chiqish', description: 'Rahbar rejimidan chiqish' }, { command: 'start', description: 'Bosh menyu' }] });
  }
}

// Xabarni qayta ishlab bo'lmasa, mijoz javobsiz qolmasin (har chatga 10 daqiqada ko'pi bilan bir marta).
const sorryAt = new Map();
async function sorry(m) {
  if (!m.chat || m.chat.type !== 'private' || Date.now() - (sorryAt.get(m.chat.id) || 0) < 600e3) return;
  sorryAt.set(m.chat.id, Date.now());
  await send(m.chat.id, "⚠️ Hozir botda texnik nosozlik bor. Iltimos, birozdan keyin shu xabarni qayta yuboring.");
}

// Rahbarga ogohlantirish: bot xabarlarga javob bera olmayapti (soatiga ko'pi bilan bir marta).
let alertedAt = 0;
async function alertAdmins(e) {
  if (Date.now() - alertedAt < 3600e3) return;
  alertedAt = Date.now();
  const ids = (M.admins.peek() || {}).ids || [];   // limit tugaganda o'qib bo'lmaydi — faqat xotiradagi nusxadan
  const quota = e && e.code === 8;
  for (const id of ids) await send(id, `🚨 <b>Bot mijozlarga javob bera olmayapti</b>\n${quota
    ? "Bazaning bepul kunlik limiti tugadi. U har kuni 13:00 da (yozda 12:00 da) yangilanadi."
    : 'Xato: ' + esc(String((e && e.message) || e).slice(0, 200))}`);
}

const RETRY_MS = Number(process.env.RETRY_MS) || 5000;
async function main() {
  if (!TOKEN) { console.log(LOG + "bot tokeni yo'q — faqat kassa serveri (kirish, sessiyalar) ishlaydi"); return; }
  // Telegram yoki tarmoq bir lahza javob bermasa ham bot butunlay o'chib qolmasin: ulanguncha qayta uriniladi.
  let me;
  while (!(me = await tg('getMe')).ok) {
    if (CFG.stopped) return;
    const bad = me.error_code === 401 || me.error_code === 404;
    if (bad) console.error(LOG + 'BOT_TOKEN noto\'g\'ri: Telegram uni qabul qilmadi.');
    await sleep(bad ? 300e3 : RETRY_MS);
  }
  console.log(LOG + 'Bot ishga tushdi: @' + me.result.username);
  if (SHOP_ID) await db.doc('meta/botInfo').set({ username: me.result.username, ts: Date.now() }, { merge: true }).catch(() => {});
  const wh = await tg('getWebhookInfo');
  if (wh.result && wh.result.url) { console.error(LOG + 'DIQQAT: botda webhook o\'rnatilgan (' + wh.result.url + '). Boshqa tizimni buzmaslik uchun bot ishga tushmadi.'); return; }
  setupMenus().catch(e => console.error('menus', e.message));
  let offset = 0;
  while (!CFG.stopped) {
    const r = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'callback_query'] }).catch(() => null);
    if (!r || !r.ok) { if (r && r.error_code === 409) console.error(LOG + '409: botni boshqa dastur ham o\'qiyapti'); await sleep(5000); continue; }
    CFG.polledAt = Date.now();
    if (!active()) { offset = r.result.length ? r.result[r.result.length - 1].update_id + 1 : offset; await sleep(60e3); continue; }
    for (const up of r.result) { offset = up.update_id + 1; if (up.message) onMessage(up.message).catch(e => { console.error('msg', e); alertAdmins(e).catch(() => {}); return sorry(up.message); }); else if (up.callback_query) onCallback(up.callback_query).catch(e => console.error('cb', e)); }
  }
}
main().catch(e => console.error(LOG + 'bot to\'xtadi:', e.message));
