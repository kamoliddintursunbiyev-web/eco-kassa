// Ko'p do'konli platforma: umumiy yordamchilar (index.js va testlar uchun).
export const TRIAL_DAYS = 30;
export const DAY = 864e5;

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

/** Platforma egasi buyruqlari (asosiy botda): /dokonlar, /uzaytir <id> <oy>, /bloklash <id>, /ochish <id>. */
export async function platformCommand(root, text) {
  const [cmd, id, arg] = String(text || '').trim().split(/\s+/);
  if (cmd === '/dokonlar') {
    const snap = await root.collection('shops').get();
    if (snap.empty) return "Hali boshqa do'konlar yo'q.";
    const rows = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.activeUntil || 0) - (b.activeUntil || 0));
    return "🏪 <b>Do'konlar</b>\n" + rows.map(x => `• <b>${esc(x.name)}</b> (${x.id}) — ${x.blocked ? '⛔ bloklangan' : daysLeft(x.activeUntil) + ' kun'}` +
      ` · ${x.plan === 'paid' ? 'obuna' : 'sinov'} · ${esc(x.phone || '')}`).join('\n') +
      '\n\nUzaytirish: /uzaytir <id> <oy>\nBloklash: /bloklash <id> · Ochish: /ochish <id>';
  }
  if (!['/uzaytir', '/bloklash', '/ochish'].includes(cmd)) return null;
  if (!id) return 'Do\'kon id sini yozing. Ro\'yxat: /dokonlar';
  const ref = root.doc(`shops/${id}`), d = await ref.get();
  if (!d.exists) return `«${esc(id)}» topilmadi. Ro'yxat: /dokonlar`;
  if (cmd === '/bloklash') { await ref.update({ blocked: true }); return `⛔ ${esc(d.data().name)} bloklandi.`; }
  if (cmd === '/ochish') { await ref.update({ blocked: false }); return `✅ ${esc(d.data().name)} qayta ochildi.`; }
  const months = Number(String(arg || '1').replace(',', '.'));
  if (!(months > 0 && months <= 24)) return 'Oy sonini 1–24 oralig\'ida yozing: /uzaytir <id> 1';
  const until = extendUntil(d.data().activeUntil, months);
  await ref.update({ activeUntil: until, plan: 'paid', blocked: false, paidAt: Date.now() });
  return `✅ ${esc(d.data().name)}: obuna ${months} oyga uzaytirildi — ${new Date(until).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent' })} gacha.`;
}
const esc = s => String(s ?? '').replace(/[<>&]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
