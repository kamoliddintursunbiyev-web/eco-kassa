// Ko'p do'konli platforma: umumiy yordamchilar (index.js va testlar uchun).
export const TRIAL_DAYS = 30;
export const DAY = 864e5;
export const PRICE_USD = 10;   // oylik obuna; src/app.js da ham shu son

/** Firestore'ning shu do'kon ichidagi ko'rinishi: doc('meta/settings') → shops/<id>/meta/settings. */
export function scoped(db, prefix) {
  if (!prefix) return db;
  return new Proxy(db, {
    get(target, key) {
      if (key === 'doc') return p => target.doc(prefix + p);
      if (key === 'collection') return p => target.collection(prefix + p);
      const v = target[key];
      return typeof v === 'function' ? v.bind(target) : v;
    },
  });
}

export const slug = s => String(s || '').toLowerCase().normalize('NFKD').replace(/[ʻʼ'`‘’]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'dokon';

export function validateSignup(r) {
  const name = String(r.name || '').trim(), phone = String(r.phone || '').replace(/[^\d+]/g, '');
  if (name.length < 2 || name.length > 60) return "Do'kon nomi 2–60 belgi bo'lsin.";
  if (phone.replace(/\D/g, '').length < 9) return "Telefon raqamni to'liq yozing.";
  return null;
}

/** Obunani uzaytirish: muddati o'tgan bo'lsa bugundan, aks holda tugash sanasidan boshlab. */
export function extendUntil(activeUntil, months, now = Date.now()) {
  return Math.max(Number(activeUntil) || 0, now) + Math.round(months * 30) * DAY;
}

export const daysLeft = (activeUntil, now = Date.now()) => Math.max(0, Math.ceil(((Number(activeUntil) || 0) - now) / DAY));

const dateUz = ts => new Date(ts).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' });
export const SITE_URL = 'https://kamoliddintursunbiyev-web.github.io/eco-kassa/sayt/';
const phoneOf = async (root, id, card) => card.phone
  || ((await root.doc(`shops/${id}/private/owner`).get()).data() || {}).phone || '';
const stateOf = x => (x.pending ? '🕓 tasdiq kutmoqda' : x.blocked ? '⛔ to\'xtatilgan' : daysLeft(x.activeUntil) ? `${daysLeft(x.activeUntil)} kun qoldi` : '🔴 muddati tugagan');

/** Eslatma bosqichi: 'soon' — 3 kun va undan kam qoldi, 'over' — tugadi, '' — hali erta yoki to'xtatilgan. */
export function remindStage(card, now = Date.now()) {
  if (!card || card.blocked || !card.activeUntil) return '';
  const left = daysLeft(card.activeUntil, now);
  return left <= 0 ? 'over' : left <= 3 ? 'soon' : '';
}

/** Do'konlar ro'yxati tugmalari: har biri do'kon kartasini ochadi. */
export async function shopsKeyboard(root) {
  const snap = await root.collection('shops').get();
  if (snap.empty) return undefined;
  return { inline_keyboard: snap.docs.map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.activeUntil || 0) - (b.activeUntil || 0)).slice(0, 90)
    .map(x => [{ text: `${x.plan === 'paid' ? '💳' : '🆓'} ${x.name} · ${stateOf(x)}`, callback_data: `pf:card:${x.id}` }]) };
}

/** Bitta do'kon kartasi: holati va uzaytirish/to'xtatish tugmalari. */
export async function shopCard(root, id, note = '') {
  const d = await root.doc(`shops/${id}`).get();
  if (!d.exists) return { text: "Do'kon topilmadi." };
  const x = d.data();
  return {
    text: `${note ? note + '\n\n' : ''}🏪 <b>${esc(x.name)}</b>\nTelefon: ${esc(await phoneOf(root, id, x)) || '—'}\n` +
      `Holati: ${x.plan === 'paid' ? 'pullik obuna' : 'bepul sinov'}, ${stateOf(x)}` +
      `${x.activeUntil ? ` (${dateUz(x.activeUntil)} gacha)` : ''}\nKassa manzili: ?d=${id}\n\n` +
      "To'lovni olgach, necha oyga uzaytirishni tanlang:",
    kb: { inline_keyboard: [
      [1, 3, 6, 12].map(m => ({ text: `${m} oy`, callback_data: `pf:ask:${id}:${m}` })),
      [x.blocked ? { text: '✅ Qayta ochish', callback_data: `pf:on:${id}` } : { text: "⛔ To'xtatish", callback_data: `pf:off:${id}` },
        { text: "⬅️ Ro'yxat", callback_data: 'pf:list' }],
    ] },
  };
}

/** Tugmalar: pf:list | pf:card:<id> | pf:ask:<id>:<oy> | pf:go:<id>:<oy>:<eski muddat> | pf:off|on:<id>.
    Qaytaradi: { text, kb, extended?: {id, name, until} }. Ikki marta bosilsa ham bir marta uzaytiriladi. */
export async function platformCallback(root, data) {
  const [, act, id, arg, was] = String(data || '').split(':');
  if (act === 'list') return { text: await platformCommand(root, '/dokonlar'), kb: await shopsKeyboard(root) };
  if (!/^[a-z0-9-]{1,40}$/.test(id || '')) return null;
  if (act === 'card') return shopCard(root, id);
  const ref = root.doc(`shops/${id}`);
  if (act === 'off' || act === 'on') {
    const d = await ref.get();
    if (!d.exists) return { text: "Do'kon topilmadi." };
    const pending = act === 'on' && d.data().pending;
    // Tasdiq kutgan do'kon: sinov muddati tasdiqlangan kundan boshlanadi.
    await ref.update(pending ? { blocked: false, pending: false, activeUntil: Date.now() + TRIAL_DAYS * DAY } : { blocked: act === 'off' });
    return shopCard(root, id, act === 'off' ? "⛔ To'xtatildi. Ma'lumotlari saqlanib turadi." : pending ? `✅ Tasdiqlandi: ${TRIAL_DAYS} kun bepul.` : '✅ Qayta ochildi.');
  }
  const months = Number(arg);
  if (![1, 3, 6, 12].includes(months)) return null;
  if (act === 'ask') {
    const d = await ref.get(); if (!d.exists) return { text: "Do'kon topilmadi." };
    const x = d.data(), from = Number(x.activeUntil) || 0;
    return { text: `<b>${esc(x.name)}</b>\n${months} oyga uzaytiriladi: ${dateUz(extendUntil(from, months))} gacha.\n\nTo'lov: <b>${months * PRICE_USD} $</b> (${months} × ${PRICE_USD} $). Oldingizmi?`,
      kb: { inline_keyboard: [[{ text: `✅ Ha, ${months} oyga uzaytirish`, callback_data: `pf:go:${id}:${months}:${from.toString(36)}` }],
        [{ text: "Yo'q, orqaga", callback_data: `pf:card:${id}` }]] } };
  }
  if (act !== 'go') return null;
  const done = await root.runTransaction(async t => {
    const d = await t.get(ref); if (!d.exists) return null;
    const x = d.data(); if ((Number(x.activeUntil) || 0).toString(36) !== was) return null;
    const until = extendUntil(x.activeUntil, months);
    t.update(ref, { activeUntil: until, plan: 'paid', blocked: false, paidAt: Date.now() });
    return { id, name: x.name, until };
  });
  if (!done) return shopCard(root, id, 'ℹ️ Bu tugma allaqachon ishlatilgan. Hozirgi holat:');
  return { ...(await shopCard(root, id, `✅ ${months} oyga uzaytirildi.`)), extended: done };
}

/** Platforma egasi buyruqlari (asosiy botda): /dokonlar, /uzaytir <id> <oy>, /bloklash <id>, /ochish <id>. */
export async function platformCommand(root, text) {
  const [cmd, id, arg] = String(text || '').trim().split(/\s+/);
  if (cmd === '/dokonlar') {
    const snap = await root.collection('shops').get();
    const invite = `\n\n➕ Yangi odamga shu havolani yuboring, do'konini o'zi ochadi:\n${SITE_URL}`;
    if (snap.empty) return "Hali boshqa do'konlar yo'q." + invite;
    const rows = (await Promise.all(snap.docs.map(async d => ({ id: d.id, ...d.data(), phone: await phoneOf(root, d.id, d.data()) }))))
      .sort((a, b) => (a.activeUntil || 0) - (b.activeUntil || 0));
    return "🏪 <b>Do'konlar</b>\n" + rows.map(x => `• <b>${esc(x.name)}</b> (${x.id}) — ${x.blocked ? '⛔ bloklangan' : daysLeft(x.activeUntil) + ' kun'}` +
      ` · ${x.plan === 'paid' ? 'obuna' : 'sinov'} · ${esc(x.phone || '')}`).join('\n') +
      '\n\nUzaytirish yoki to\'xtatish uchun do\'konni tanlang 👇' + invite;
  }
  if (!['/uzaytir', '/bloklash', '/ochish'].includes(cmd)) return null;
  if (!id) return 'Do\'kon id sini yozing. Ro\'yxat: /dokonlar';
  const ref = root.doc(`shops/${id}`), d = await ref.get();
  if (!d.exists) return `«${esc(id)}» topilmadi. Ro'yxat: /dokonlar`;
  if (cmd === '/bloklash') { await ref.update({ blocked: true }); return `⛔ ${esc(d.data().name)} bloklandi.`; }
  if (cmd === '/ochish') {
    const pending = d.data().pending;
    await ref.update(pending ? { blocked: false, pending: false, activeUntil: Date.now() + TRIAL_DAYS * DAY } : { blocked: false });
    return `✅ ${esc(d.data().name)} ${pending ? 'tasdiqlandi' : 'qayta ochildi'}.`;
  }
  const months = Number(String(arg || '1').replace(',', '.'));
  if (!(months > 0 && months <= 24)) return 'Oy sonini 1–24 oralig\'ida yozing: /uzaytir <id> 1';
  const until = extendUntil(d.data().activeUntil, months);
  await ref.update({ activeUntil: until, plan: 'paid', blocked: false, paidAt: Date.now() });
  return `✅ ${esc(d.data().name)}: obuna ${months} oyga uzaytirildi — ${new Date(until).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' })} gacha.`;
}
const esc = s => String(s ?? '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
