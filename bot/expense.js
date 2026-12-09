// «💸 Rasxod» — rahbar botdan xarajat yozadi. Yozuv kassadagi «Kassa → Xarajat» bilan bir xil:
// expenses/{id}: { ts, amount, cat, note, pay: 'cash'|'card'|'other', seller }.
// pay='cash' bo'lsa kassadagi smena naqdidan ayiriladi (kassa o'zi hisoblaydi).
let C;
export function initExpense(ctx) { C = ctx; }

export const EX_BTN = '💸 Rasxod';
const D = id => C.db.doc(`botExp/${id}`);
const CATS = ['Ijara', 'Kommunal (svet, gaz, suv)', 'Oylik maosh', 'Transport, yetkazish', 'Reklama', 'Soliq', "Internet, aloqa", "Xo'jalik mollari", 'Boshqa'];
const PAYS = { cash: '💵 Kassadagi naqd puldan', card: '💳 Karta / Click', other: "👛 Boshqa joydan (cho'ntakdan)" };
const ik = rows => ({ inline_keyboard: rows });
const cancelRow = [{ text: '❌ Bekor qilish', callback_data: 'ex:cancel' }];

function parseMoney(t) {
  let s = String(t || '').toLowerCase().replace(/so['ʻ’`]?m|sum|сум/g, '').trim(), mul = 1;
  if (/(mln|million|млн)\s*$/.test(s)) { mul = 1e6; s = s.replace(/(mln|million|млн)\s*$/, ''); }
  else if (/(k|ming|тыс)\s*$/.test(s)) { mul = 1e3; s = s.replace(/(k|ming|тыс)\s*$/, ''); }
  s = s.replace(/\s+/g, '');
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, ''); else s = s.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = Math.round(parseFloat(s) * mul);
  return v > 0 && v < 1e10 ? v : null;
}
async function save(id, p) { await D(id).set({ ...p, ts: Date.now() }, { merge: true }); }
async function draft(id) { const s = await D(id).get(); return s.exists ? s.data() : null; }
async function staffName(id) {
  const d = await C.db.doc('meta/botAdmins').get();
  const x = d.exists ? ((d.data().info || {})[id] || {}) : {};
  if (x.staff || x.name) return x.staff || x.name;
  const st = await C.db.doc('meta/settings').get();
  const o = ((st.exists && st.data().staff) || []).find(y => y.role === 'owner' && !y.off);
  return (o && o.name) || 'Rahbar';
}

export async function exHasDraft(id) { return !!(await draft(id)); }
export async function exCancel(id) { await D(id).delete(); }

export async function exStart(chat, from) {
  await D(from.id).set({ step: 'amount', ts: Date.now() });
  return C.send(chat, `💸 <b>Rasxod (xarajat) yozish</b>\n${C.LINE}\nQancha pul ketdi? Summani yozing.\n<i>Masalan: 50000 yoki 50 ming</i>`, ik([cancelRow]));
}
function askCat(chat) {
  const rows = []; for (let i = 0; i < CATS.length; i += 2) rows.push(CATS.slice(i, i + 2).map((c, j) => ({ text: c, callback_data: `ex:cat:${i + j}` })));
  rows.push(cancelRow);
  return C.send(chat, "🗂 <b>Nimaga</b> ketdi? Tanlang yoki o'zingiz yozing:", ik(rows));
}
function askPay(chat) {
  return C.send(chat, "💰 <b>Qayerdan</b> to'landi?", ik([...Object.entries(PAYS).map(([k, v]) => [{ text: v, callback_data: `ex:pay:${k}` }]), cancelRow]));
}
function askNote(chat) {
  return C.send(chat, '📝 <b>Izoh</b> yozing (masalan: "dekabr oyi svet").\nKerak bo\'lmasa — o\'tkazib yuboring.', ik([[{ text: "⏭ Izohsiz", callback_data: 'ex:note_skip' }], cancelRow]));
}
async function showCard(chat, id) {
  const d = await draft(id); await save(id, { step: 'confirm' });
  return C.send(chat, [`💸 <b>Rasxod — tekshiring</b>`, C.LINE, `💵 Summa: <b>${C.money(d.amount)} so'm</b>`, `🗂 ${C.esc(d.cat)}`, `💰 ${PAYS[d.pay]}`, ...(d.note ? [`📝 ${C.esc(d.note)}`] : []),
    ...(d.pay === 'cash' ? ['\n<i>Kassadagi naqd puldan ayiriladi.</i>'] : [])].join('\n'),
    ik([[{ text: '✅ Saqlash', callback_data: 'ex:save' }], [{ text: '✏️ Summa', callback_data: 'ex:e:amount' }, { text: '✏️ Turi', callback_data: 'ex:e:cat' }, { text: "✏️ To'lov", callback_data: 'ex:e:pay' }], [{ text: '✏️ Izoh', callback_data: 'ex:e:note' }, ...cancelRow]]));
}
async function next(chat, id, d) {
  if (d.edit || d.step === 'note') return showCard(chat, id);
  if (d.step === 'amount') { await save(id, { step: 'cat' }); return askCat(chat); }
  if (d.step === 'cat') { await save(id, { step: 'pay' }); return askPay(chat); }
  if (d.step === 'pay') { await save(id, { step: 'note' }); return askNote(chat); }
}

// Matnli xabar — shu oqimda bo'lsa true.
export async function exMessage(m, reserved) {
  const chat = m.chat.id, id = m.from.id, text = (m.text || '').trim();
  const d = await draft(id); if (!d) return false;
  if (text === '/bekor') { await D(id).delete(); await C.send(chat, '❌ Rasxod bekor qilindi.', C.adminKb); return true; }
  if (!text || reserved.has(text) || text.startsWith('/')) return false;
  if (d.step === 'amount') {
    const v = parseMoney(text);
    if (v == null) { await C.send(chat, 'Summani raqamda yozing, masalan: <b>50000</b> yoki <b>50 ming</b>'); return true; }
    await save(id, { amount: v }); await next(chat, id, { ...d, amount: v }); return true;
  }
  if (d.step === 'cat') { if (text.length > 40) { await C.send(chat, 'Qisqaroq yozing yoki tugmadan tanlang.'); return true; } await save(id, { cat: text }); await next(chat, id, d); return true; }
  if (d.step === 'note') { await save(id, { note: text.slice(0, 200) }); await next(chat, id, d); return true; }
  await C.send(chat, 'Yuqoridagi tugmalardan birini bosing 👆'); return true;
}

export async function exCallback(q) {
  const data = q.data || '', chat = q.message && q.message.chat.id, id = q.from.id;
  C.tg('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  if (!chat) return;
  if (q.message) C.tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  if (data === 'ex:again') return exStart(chat, q.from);
  const d = await draft(id);
  if (data === 'ex:cancel') { if (d) await D(id).delete(); return C.send(chat, '❌ Bekor qilindi.', C.adminKb); }
  if (!d) return C.send(chat, "Bu qoralama endi yo'q. Yangi rasxod: " + EX_BTN);
  if (data.startsWith('ex:cat:') && d.step === 'cat') { const c = CATS[+data.split(':')[2]]; if (c) { await save(id, { cat: c }); return next(chat, id, d); } }
  if (data.startsWith('ex:pay:') && d.step === 'pay') { const p = data.split(':')[2]; if (PAYS[p]) { await save(id, { pay: p }); return next(chat, id, d); } }
  if (data === 'ex:note_skip' && d.step === 'note') { await save(id, { note: '' }); return showCard(chat, id); }
  if (data.startsWith('ex:e:') && d.step === 'confirm') {
    const f = data.slice(5); await save(id, { step: f, edit: true });
    if (f === 'amount') return C.send(chat, 'Yangi summani yozing:', ik([cancelRow]));
    if (f === 'cat') return askCat(chat);
    if (f === 'pay') return askPay(chat);
    if (f === 'note') return askNote(chat);
  }
  if (data === 'ex:save' && d.step === 'confirm') {
    if (!(d.amount > 0) || !d.cat || !PAYS[d.pay]) return C.send(chat, "⚠️ Ma'lumot to'liq emas. Qaytadan: " + EX_BTN);
    const now = Date.now();
    const batch = C.db.batch();
    batch.set(C.db.collection('expenses').doc(), { ts: now, amount: d.amount, cat: d.cat, note: d.note || '', pay: d.pay, seller: await staffName(id), via: 'bot' });
    batch.delete(D(id));
    await batch.commit();
    return C.send(chat, `✅ <b>Rasxod saqlandi</b> — kassada «Kassa → Xarajatlar»da ko'rinadi.\n${C.LINE}\n💵 ${C.money(d.amount)} so'm · ${C.esc(d.cat)}${d.note ? `\n📝 ${C.esc(d.note)}` : ''}`, ik([[{ text: '➕ Yana rasxod', callback_data: 'ex:again' }]]));
  }
}
