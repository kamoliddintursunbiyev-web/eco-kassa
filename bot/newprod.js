// «➕ Yangi tovar» — rahbar botga rasm tashlaydi, bot fonni kesadi, nomini AI bilan taklif qiladi,
// shtrix-kod, toifa, kelish/sotish narxi, soni va muddatni so'rab, tovarni kassaga to'liq kiritadi.
// Qoralama Firestore'da botDrafts/{tgId} da turadi — server qayta ishga tushsa ham yo'qolmaydi.
import { cleanPhoto, squareOriginal, toDataUrl, readCodes, eanCheck, eanValid } from './photo.js';
import { codesOf, codeOwner, nameTwin } from './dup.js';

let C; // index.js dan: db, tg, send, esc, money, LINE, adminKb, TOKEN, KASSA_URL
// Testlar uchun: ctx.readCodes / ctx.cleanPhoto / ctx.aiRead / ctx.download bilan almashtirsa bo'ladi.
export function initNewProd(ctx) { C = ctx; }
const RC = buf => (C.readCodes || readCodes)(buf);

export const NP_BTN = '➕ Yangi tovar';
const D = id => C.db.doc(`botDrafts/${id}`);
const aiJobs = new Map(); // tgId -> Promise (rasmdan nom o'qish)

// ---------- Telegram yordamchilari ----------
async function sendPhoto(chat, photo, caption, kb) {
  if (typeof photo === 'string') return C.tg('sendPhoto', { chat_id: chat, photo, caption, parse_mode: 'HTML', reply_markup: kb });
  const fd = new FormData();
  fd.append('chat_id', String(chat));
  fd.append('photo', new Blob([photo], { type: 'image/jpeg' }), 'tovar.jpg');
  if (caption) { fd.append('caption', caption); fd.append('parse_mode', 'HTML'); }
  if (kb) fd.append('reply_markup', JSON.stringify(kb));
  const r = await fetch(`https://api.telegram.org/bot${C.TOKEN}/sendPhoto`, { method: 'POST', body: fd });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) console.error('sendPhoto', j.description);
  return j;
}
const fileIdOf = j => (j && j.ok && j.result && j.result.photo && j.result.photo.slice(-1)[0].file_id) || '';
async function download(fileId) {
  if (C.download) return C.download(fileId);
  const f = await C.tg('getFile', { file_id: fileId });
  if (!f.ok) throw new Error('getFile');
  const r = await fetch(`https://api.telegram.org/file/bot${C.TOKEN}/${f.result.file_path}`);
  if (!r.ok) throw new Error('download ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}
function photoIdOf(m) {
  if (m.photo && m.photo.length) return m.photo[m.photo.length - 1].file_id;
  if (m.document && /^image\//.test(m.document.mime_type || '')) return m.document.file_id;
  return '';
}
const ik = rows => ({ inline_keyboard: rows });
const cancelRow = [{ text: '❌ Bekor qilish', callback_data: 'np:cancel' }];

// ---------- Ma'lumot ----------
async function productsLite() {
  const s = await C.db.collection('products').select('name', 'cat', 'barcode', 'barcodes', 'archived', 'qty', 'created').get();
  return s.docs.map(d => ({ id: d.id, ...d.data() })).filter(p => !p.archived);
}
async function findByCode(code) { const h = codeOwner(await productsLite(), [code]); return h ? h.product : null; }

// «Bu tovar bor» — rad javobi. Ikkinchi marta qo'shib bo'lmaydi, faqat kirim qilinadi.
function dupText(hit) {
  const p = hit.product;
  return `⛔ <b>Bu tovar kassada bor!</b>\n${C.LINE}\n📦 «<b>${C.esc(p.name || '—')}</b>»\n🔢 Shtrix-kod: <code>${C.esc(hit.code)}</code>` +
    (p.qty != null ? `\n📦 Hozirgi qoldiq: ${C.money(Number(p.qty) || 0)} dona` : '') +
    `\n\nBir tovar ikki marta qo'shilmaydi. Yangi kelgan sonini qo'shish uchun kassada <b>«Kirim»</b> qiling.`;
}
function twinText(p) {
  return `⚠️ <b>Shu nomli tovar kassada bor:</b>\n«<b>${C.esc(p.name)}</b>»` +
    (codesOf(p).length ? `\n🔢 Shtrix-kod: <code>${C.esc(codesOf(p)[0])}</code>` : '') +
    (p.qty != null ? ` · qoldiq ${C.money(Number(p.qty) || 0)} dona` : '') +
    `\n\nRasmdagi tovar shumi?`;
}
const twinKb = () => ik([[{ text: '✅ Ha, shu — qo\'shmayman', callback_data: 'np:twin_yes' }], [{ text: '➕ Yo\'q, bu boshqa tovar', callback_data: 'np:twin_no' }], cancelRow]);
async function topCats() {
  const n = new Map();
  for (const p of await productsLite()) if (p.cat) n.set(p.cat, (n.get(p.cat) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1]).map(x => x[0]);
}
async function newEan() {
  const used = new Set();
  (await productsLite()).forEach(p => codesOf(p).forEach(c => used.add(c)));
  (await C.db.collection('certs').select('code').get().catch(() => ({ docs: [] }))).docs.forEach(d => used.add(String(d.data().code || '')));
  for (let k = 0; k < 50; k++) {
    const b = '200' + String(Math.floor(Math.random() * 1e9)).padStart(9, '0'), c = b + eanCheck(b);
    if (!used.has(c)) return c;
  }
  return '';
}
async function staffName(id) {
  const d = await C.db.doc('meta/botAdmins').get();
  const x = d.exists ? ((d.data().info || {})[id] || {}) : {};
  if (x.staff || x.name) return x.staff || x.name;
  const st = await C.db.doc('meta/settings').get();
  const owner = ((st.exists && st.data().staff) || []).find(y => y.role === 'owner' && !y.off);
  return (owner && owner.name) || 'Rahbar';
}

// ---------- AI: rasmdan nom va toifani o'qish (kassadagi Gemini kaliti) ----------
let gemModel = null;
async function gemKey() {
  if (C.aiKey) return (await C.aiKey('photo')) || '';   // do'kon kaliti yoki platforma kaliti kunlik limit bilan
  let key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) { const d = await C.db.doc('private/ai').get(); key = d.exists ? String(d.data().aiKey || '').trim() : ''; }
  return key;
}
async function pickModel(key) {
  if (gemModel) return gemModel;
  try {
    const j = await (await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=' + encodeURIComponent(key))).json();
    const ms = (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => m.name.replace(/^models\//, '')).filter(n => /^gemini-[\d.]+-flash(-\d+)?$/.test(n));
    const sc = n => parseFloat((n.match(/gemini-([\d.]+)/) || [0, 0])[1]);
    ms.sort((a, b) => sc(b) - sc(a));
    if (ms.length) return (gemModel = ms[0]);
  } catch (e) { console.error('gemini models', e.message); }
  return (gemModel = 'gemini-2.5-flash');
}
async function aiRead(buf) {
  const key = await gemKey(); if (!key) return null;
  const prods = await productsLite();
  const cats = [...new Set(prods.map(p => p.cat).filter(Boolean))].slice(0, 40);
  const examples = prods.map(p => p.name).filter(Boolean).slice(-25);
  const prompt = `Bu O'zbekistondagi ${new URL(import.meta.url).search ? '' : 'kosmetika va parfyumeriya '}do'konidagi tovar rasmi.
Faqat JSON qaytar: {"name": "...", "cat": "...", "barcode": "..."}.
- name: qadoqda yozilgan nom, lotin harflarida, avval brend, keyin mahsulot turi o'zbekcha, oxirida hajmi/og'irligi (masalan: "SABER Keratin shampun 400 ml"). Qadoqda o'qilmasa — bo'sh qoldir.
- cat: shu toifalardan eng mosi: ${JSON.stringify(cats)}. Hech biri mos kelmasa — qisqa yangi toifa o'zbekcha.
- barcode: rasmda shtrix-kod raqamlari aniq ko'rinsa — faqat raqamlar, aks holda bo'sh.
Do'kondagi boshqa tovar nomlari (uslub uchun): ${JSON.stringify(examples)}`;
  const model = await pickModel(key);
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 25e3);
  try {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: buf.toString('base64') } }, { text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 } }),
    });
    const j = await r.json();
    const txt = (((j.candidates || [])[0] || {}).content || { parts: [] }).parts.map(p => p.text || '').join('');
    const o = JSON.parse(txt.replace(/^```json|```$/g, '').trim());
    const bc = String(o.barcode || '').replace(/\D/g, '');
    return { name: String(o.name || '').trim().slice(0, 120), cat: String(o.cat || '').trim().slice(0, 40), barcode: eanValid(bc) ? bc : '' };
  } catch (e) { console.error('ai read', e.message); return null; }
  finally { clearTimeout(t); }
}

// ---------- Matnni tushunish ----------
export function parseMoney(t) {
  let s = String(t || '').toLowerCase().replace(/so['ʻ’`]?m|sum|сум/g, '').trim();
  let mul = 1;
  if (/(mln|million|млн)\s*$/.test(s)) { mul = 1e6; s = s.replace(/(mln|million|млн)\s*$/, ''); }
  else if (/(k|ming|тыс|т)\s*$/.test(s)) { mul = 1e3; s = s.replace(/(k|ming|тыс|т)\s*$/, ''); }
  s = s.replace(/\s+/g, '');
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) s = s.replace(/[.,]/g, '');
  else s = s.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = Math.round(parseFloat(s) * mul);
  return Number.isFinite(v) && v >= 0 && v < 1e10 ? v : null;
}
export function parseQty(t) {
  const s = String(t || '').toLowerCase().replace(/dona|ta|шт/g, '').replace(',', '.').replace(/\s+/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = parseFloat(s); return v >= 0 && v < 1e6 ? Math.round(v * 1000) / 1000 : null;
}
export function parseExp(t) {
  const s = String(t || '').trim();
  let m = s.match(/^(\d{1,2})[.\/\-\s](\d{1,2})[.\/\-\s](\d{2}|\d{4})$/), y, mo, d;
  if (m) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  else if ((m = s.match(/^(\d{1,2})[.\/\-\s](\d{4}|\d{2})$/))) { mo = +m[1]; y = +m[2]; d = 0; }
  else return null;
  if (y < 100) y += 2000;
  if (mo < 1 || mo > 12 || y < 2020 || y > 2045) return null;
  if (!d) d = new Date(Date.UTC(y, mo, 0)).getUTCDate(); // faqat oy/yil — oyning oxirgi kuni
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
const dmy = d => String(d || '').split('-').reverse().join('.');
const okCode = c => /^[0-9A-Za-z\-.]{4,40}$/.test(c);

// ---------- Qadamlar ----------
async function save(id, patch) { await D(id).set({ ...patch, ts: Date.now() }, { merge: true }); }
async function draft(id) { const s = await D(id).get(); return s.exists ? s.data() : null; }

export async function npStart(chat, from) {
  await D(from.id).set({ step: 'photo', ts: Date.now() });
  return C.send(chat, `🆕 <b>Yangi tovar qo'shish</b>\n${C.LINE}\n📷 Tovarning <b>rasmini</b> yuboring.\n\n<i>Maslahat: tovarni oddiy, bir xil rangli joyga qo'yib, to'g'ridan suratga oling — fon tozaroq kesiladi.</i>\n\nIstalgan payt bekor qilish: /bekor`, ik([cancelRow]));
}

async function onPhoto(chat, from, fileId, noAi) {
  await C.tg('sendChatAction', { chat_id: chat, action: 'upload_photo' });
  const wait = await C.send(chat, '⏳ Rasm tayyorlanmoqda — fon kesilmoqda…');
  let buf;
  try { buf = await download(fileId); } catch (e) { return C.send(chat, '⚠️ Rasmni yuklab bo\'lmadi. Qayta yuboring.'); }
  // 1) Rasmda shtrix-kod ko'rinsa — darhol tekshiramiz: bor tovar bo'lsa, fon kesishga ham vaqt ketkazmaymiz.
  let photoCodes = [];
  try { photoCodes = await RC(buf); } catch (e) { console.error('photo codes', e.message); }
  const hit = codeOwner(await productsLite(), photoCodes);
  if (hit) {
    if (wait && wait.ok) C.tg('deleteMessage', { chat_id: chat, message_id: wait.result.message_id }).catch(() => {});
    aiJobs.delete(from.id);
    await save(from.id, { step: 'photo', dupHit: hit.code });
    return C.send(chat, dupText(hit) + '\n\n📷 Boshqa tovar qo\'shmoqchi bo\'lsangiz — uning rasmini yuboring.', ik([cancelRow]));
  }
  await save(from.id, { photoCode: photoCodes.length === 1 ? photoCodes[0] : '', dupHit: '' });
  if (!noAi) aiJobs.set(from.id, (C.aiRead || aiRead)(buf).catch(() => null));
  const st = await C.db.doc('meta/settings').get(); const bg = (st.exists && st.data().imgBg) || '#ffffff';
  const orig = await squareOriginal(buf, bg);
  let clean = null, cover = 0;
  try { ({ jpg: clean, cover } = await (C.cleanPhoto || cleanPhoto)(buf, { baseUrl: C.KASSA_URL, bg })); } catch (e) { console.error('clean', e.message); }
  if (wait && wait.ok) C.tg('deleteMessage', { chat_id: chat, message_id: wait.result.message_id }).catch(() => {});
  const imgOrig = await toDataUrl(orig);
  if (!clean) {
    const r = await sendPhoto(chat, orig, '⚠️ Fonni kesib bo\'lmadi — mahsulot aniq ko\'rinmadi.\nShu rasm bilan davom etamizmi yoki qayta suratga olasizmi?', ik([[{ text: '✅ Shu rasm bilan', callback_data: 'np:orig' }], [{ text: '📷 Qayta suratga olish', callback_data: 'np:retake' }], cancelRow]));
    return save(from.id, { step: 'photoOk', imgOrig, imgClean: null, pvOrig: fileIdOf(r), pvClean: '' });
  }
  const imgClean = await toDataUrl(clean);
  const warn = cover > 0.85 ? '\n\n⚠️ <i>Fon to\'liq kesilmagan bo\'lishi mumkin. Yoqmasa — «Asl rasm» yoki qayta suratga oling.</i>' : '';
  const r = await sendPhoto(chat, clean, `✂️ <b>Fon kesildi.</b> Rasm yaxshimi?${warn}`, ik([[{ text: '✅ Yaxshi', callback_data: 'np:ok' }, { text: '🖼 Asl rasm', callback_data: 'np:orig' }], [{ text: '📷 Qayta suratga olish', callback_data: 'np:retake' }], cancelRow]));
  await save(from.id, { step: 'photoOk', imgClean, imgOrig, pvClean: fileIdOf(r), pvOrig: '', origFile: fileId });
}

async function askName(chat, id) {
  let ai = null; const job = aiJobs.get(id);
  if (job) { await C.tg('sendChatAction', { chat_id: chat, action: 'typing' }); ai = await job; aiJobs.delete(id); if (ai) await save(id, { ai }); }
  else { const d = await draft(id); ai = d && d.ai; }
  const d0 = (await draft(id)) || {};
  if (ai && (ai.barcode || ai.name)) {
    const prods = await productsLite();
    const hit = ai.barcode && codeOwner(prods, [ai.barcode]);
    if (hit) {
      await save(id, { step: 'photo', dupHit: hit.code });
      return C.send(chat, dupText(hit) + '\n\n📷 Boshqa tovar qo\'shmoqchi bo\'lsangiz — uning rasmini yuboring.', ik([cancelRow]));
    }
    const twin = !d0.twinOk && ai.name && nameTwin(prods, ai.name);
    if (twin) { await save(id, { step: 'twin', twinOf: twin.id }); return C.send(chat, twinText(twin), twinKb()); }
  }
  await save(id, { step: 'name' });
  if (ai && ai.name) return C.send(chat, `📦 <b>Tovar nomi</b>\n\nRasmdan o'qidim:\n<b>${C.esc(ai.name)}</b>\n\nTo'g'ri bo'lsa ✅ ni bosing, bo'lmasa to'g'ri nomini yozing.`, ik([[{ text: '✅ To\'g\'ri', callback_data: 'np:name_ai' }], cancelRow]));
  return C.send(chat, '📦 <b>Tovar nomini</b> yozing.\n<i>Masalan: SABER Keratin shampun 400 ml</i>', ik([cancelRow]));
}

async function askCode(chat, id) {
  const d = await draft(id); const ai = d && d.ai;
  await save(id, { step: 'bc' });
  const rows = [];
  if (d && d.photoCode && !(await findByCode(d.photoCode))) rows.push([{ text: `✅ ${d.photoCode} (rasmdan)`, callback_data: 'np:bc_photo' }]);
  else if (ai && ai.barcode && !(await findByCode(ai.barcode))) rows.push([{ text: `✅ ${ai.barcode} (rasmdan)`, callback_data: 'np:bc_ai' }]);
  rows.push([{ text: '🏷 Kodi yo\'q — yangi kod berish', callback_data: 'np:bc_gen' }], cancelRow);
  return C.send(chat, '🔢 <b>Shtrix-kod</b>\n\nShtrix-kodning <b>rasmini</b> tashlang yoki <b>raqamlarini</b> yozing.\nKodi yo\'q tovarga bot o\'zi kod beradi — keyin kassada yorliq chiqarasiz.', ik(rows));
}

async function setCode(chat, id, code, gen) {
  const hit = codeOwner(await productsLite(), [code]);
  if (hit) {
    await save(id, { dupHit: code });
    return C.send(chat, dupText(hit) + '\n\nAdashib boshqa tovar kodini yuborgan bo\'lsangiz — to\'g\'ri kodni yuboring.', ik([cancelRow]));
  }
  await save(id, { barcode: code, codeGen: !!gen });
  return next(chat, id);
}

async function askCat(chat, id) {
  const d = await draft(id); const ai = d && d.ai;
  const cats = (await topCats()).slice(0, 12);
  if (ai && ai.cat && !cats.includes(ai.cat)) cats.unshift(ai.cat);
  await save(id, { step: 'cat', cats });
  const rows = [];
  for (let i = 0; i < cats.length; i += 2) rows.push(cats.slice(i, i + 2).map((c, j) => ({ text: (ai && ai.cat === c ? '⭐ ' : '') + c, callback_data: `np:cat:${i + j}` })));
  rows.push([{ text: 'Toifasiz', callback_data: 'np:cat_none' }], cancelRow);
  return C.send(chat, '🗂 <b>Toifani</b> tanlang yoki yangisini yozing:' + (ai && ai.cat ? '\n<i>⭐ — rasmga qarab taklif</i>' : ''), ik(rows));
}

const ASK = {
  cost: (chat) => C.send(chat, '💵 <b>Kelish narxi</b> (1 donasi, so\'mda)?\n<i>Masalan: 32000 yoki 32 ming</i>', ik([cancelRow])),
  price: (chat, d) => C.send(chat, `🏷 <b>Sotish narxi</b> (so'mda)?${d && d.cost ? `\n<i>Kelish narxi: ${C.money(d.cost)} so'm</i>` : ''}`, ik([cancelRow])),
  qty: (chat) => C.send(chat, '📦 <b>Nechta</b> keldi? (hozirgi qoldiq)\n<i>Hozircha yo\'q bo\'lsa — 0</i>', ik([cancelRow])),
  exp: (chat) => C.send(chat, '⏳ <b>Yaroqlilik muddati</b>?\n<i>Masalan: 12.2027 yoki 15.03.2028</i>', ik([[{ text: '⏭ Muddatsiz', callback_data: 'np:exp_skip' }], cancelRow])),
};
const ORDER = ['photo', 'name', 'bc', 'cat', 'cost', 'price', 'qty', 'exp', 'confirm'];

// Keyingi qadam: tahrirlash rejimida bo'lsa — tasdiq kartasiga qaytadi.
async function next(chat, id) {
  const d = await draft(id); if (!d) return;
  const nx = d.edit ? 'confirm' : ORDER[ORDER.indexOf(d.step) + 1] || 'confirm';
  return goto(chat, id, nx);
}
async function goto(chat, id, step) {
  if (step === 'name') return askName(chat, id);
  if (step === 'bc') return askCode(chat, id);
  if (step === 'cat') return askCat(chat, id);
  if (step === 'confirm') return showCard(chat, id);
  if (step === 'photo') { await save(id, { step: 'photo' }); return C.send(chat, '📷 Yangi rasmni yuboring.', ik([cancelRow])); }
  await save(id, { step });
  return ASK[step](chat, await draft(id));
}

function cardText(d) {
  const mk = d.cost > 0 ? Math.round((d.price - d.cost) / d.cost * 100) : null;
  return [`🆕 <b>Yangi tovar — tekshiring</b>`, C.LINE,
    `📦 <b>${C.esc(d.name)}</b>`,
    `🔢 Shtrix-kod: <code>${C.esc(d.barcode)}</code>${d.codeGen ? ' <i>(yangi berildi)</i>' : ''}`,
    `🗂 Toifa: ${d.cat ? C.esc(d.cat) : '—'}`,
    `💵 Kelish narxi: ${C.money(d.cost)} so'm`,
    `🏷 Sotish narxi: <b>${C.money(d.price)} so'm</b>${mk != null ? ` (${mk >= 0 ? '+' : ''}${mk}%)` : ''}`,
    ...(d.price < d.cost ? ['⚠️ <b>Sotish narxi kelish narxidan past!</b>'] : []),
    `📦 Soni: ${C.money(d.qty)} dona`,
    `⏳ Muddat: ${d.exp ? dmy(d.exp) : '—'}`,
    `🖼 Rasm: ${d.useOrig ? 'asl' : 'fonsiz'}`].join('\n');
}
async function showCard(chat, id) {
  await save(id, { step: 'confirm', edit: false });
  const d = await draft(id);
  const kb = ik([[{ text: '✅ Saqlash', callback_data: 'np:save' }],
    [{ text: '✏️ Nomi', callback_data: 'np:e:name' }, { text: '✏️ Kod', callback_data: 'np:e:bc' }, { text: '✏️ Toifa', callback_data: 'np:e:cat' }],
    [{ text: '✏️ Narxlar', callback_data: 'np:e:cost' }, { text: '✏️ Soni', callback_data: 'np:e:qty' }, { text: '✏️ Muddat', callback_data: 'np:e:exp' }],
    [{ text: '📷 Rasm', callback_data: 'np:e:photo' }, ...cancelRow]]);
  const pv = d.useOrig ? d.pvOrig : d.pvClean;
  if (pv) { const r = await sendPhoto(chat, pv, cardText(d), kb); if (r && r.ok) return r; }
  return C.send(chat, cardText(d), kb);
}

async function doSave(chat, from) {
  const id = from.id, d = await draft(id);
  if (!d || d.step !== 'confirm') return;
  if (!d.name || !d.barcode || d.price == null || d.cost == null || d.qty == null) return C.send(chat, '⚠️ Ma\'lumot to\'liq emas. Qaytadan /yangi');
  const twin = !d.twinOk && nameTwin(await productsLite(), d.name);
  if (twin) { await save(id, { step: 'twinName' }); return C.send(chat, twinText(twin), twinKb()); }
  const who = await staffName(id), now = Date.now();
  const img = d.useOrig || !d.imgClean ? d.imgOrig : d.imgClean;
  const ref = C.db.collection('products').doc();
  const p = { name: d.name, barcode: d.barcode, barcodes: [d.barcode], cat: d.cat || '', cost: d.cost, price: d.price, qty: d.qty, min: 3, created: now, addedBy: 'bot' };
  if (img) { p.img = img; if (!(d.useOrig || !d.imgClean)) p.imgClean = true; }
  if (d.exp) p.expiries = [{ d: d.exp, q: Math.max(1, d.qty || 1), ts: now }];
  // Tekshiruv va yozish bitta tranzaksiyada: ikki kishi bir vaqtda bir xil kodni qo'shsa ham faqat bittasi o'tadi.
  const log = C.db.collection('stockLog').doc();
  try {
    await C.db.runTransaction(async tx => {
      const col = C.db.collection('products');
      const a = await tx.get(col.where('barcode', '==', d.barcode));
      const b = await tx.get(col.where('barcodes', 'array-contains', d.barcode));
      const ex = [...a.docs, ...b.docs].map(s => ({ id: s.id, ...s.data() })).find(x => !x.archived);
      if (ex) throw Object.assign(new Error('dup'), { hit: { code: d.barcode, product: ex } });
      tx.set(ref, p);
      if (d.qty) tx.set(log, { pid: ref.id, name: d.name, from: 0, to: d.qty, delta: d.qty, why: 'Yangi tovar (Telegram bot)', who, ts: now });
      tx.delete(D(id));
    });
  } catch (e) {
    if (!e.hit) throw e;
    await save(id, { edit: true, step: 'bc', dupHit: d.barcode });
    return C.send(chat, dupText(e.hit), ik([cancelRow]));
  }
  aiJobs.delete(id);
  return C.send(chat, `✅ <b>Saqlandi!</b> Tovar kassada paydo bo'ldi.\n${C.LINE}\n📦 ${C.esc(d.name)}\n🏷 ${C.money(d.price)} so'm · ${C.money(d.qty)} dona${d.codeGen ? `\n\n🖨 Bu tovarga yangi kod berildi (<code>${d.barcode}</code>). Yorlig'ini kassada chiqaring: Tovarlar → «Yorliq».` : ''}`, ik([[{ text: '➕ Yana tovar qo\'shish', callback_data: 'np:again' }]]));
}

// ---------- Kirish nuqtalari ----------
// Xabarni shu oqim qabul qilsa — true. reserved: menyu tugmalari va buyruqlar (ular oqimni buzmasin).
export async function npMessage(m, reserved) {
  const chat = m.chat.id, from = m.from, text = (m.text || '').trim();
  if (text === '/bekor') { const d = await draft(from.id); if (!d) return false; await D(from.id).delete(); aiJobs.delete(from.id); await C.send(chat, '❌ Yangi tovar qo\'shish bekor qilindi.', C.adminKb); return true; }
  const fid = photoIdOf(m);
  let d = await draft(from.id);
  if (!d) {
    if (!fid) return false;
    await D(from.id).set({ step: 'photo', ts: Date.now() }); d = { step: 'photo' }; // rasm tashlansa — oqim o'zi boshlanadi
  }
  if (text && (reserved.has(text) || (text.startsWith('/') && text !== '/bekor'))) return false;
  const id = from.id, s = d.step;
  if (fid && (s === 'photo' || s === 'photoOk')) { await onPhoto(chat, from, fid, !!d.edit); return true; }
  if (s === 'photo') { await C.send(chat, '📷 Iltimos, tovarning <b>rasmini</b> yuboring.', ik([cancelRow])); return true; }
  if (s === 'photoOk') { await C.send(chat, 'Yuqoridagi tugmalardan birini bosing 👆 yoki yangi rasm yuboring.'); return true; }
  if (s === 'name') {
    if (!text || text.length > 120) { await C.send(chat, 'Tovar nomini yozing (120 belgidan oshmasin).'); return true; }
    const nm = text.replace(/\s+/g, ' ');
    await save(id, { name: nm });
    const twin = !d.twinOk && nameTwin(await productsLite(), nm);
    if (twin) { await save(id, { step: 'twinName' }); await C.send(chat, twinText(twin), twinKb()); return true; }
    await next(chat, id); return true;
  }
  if (s === 'twin' || s === 'twinName') { await C.send(chat, 'Yuqoridagi tugmalardan birini bosing 👆'); return true; }
  if (s === 'bc') {
    if (fid) {
      await C.tg('sendChatAction', { chat_id: chat, action: 'typing' });
      let codes = [];
      try { codes = await RC(await download(fid)); } catch (e) { console.error('bc read', e.message); }
      if (!codes.length) { await C.send(chat, '😕 Shtrix-kodni o\'qib bo\'lmadi.\nYaqinroqdan, yorug\'da, to\'g\'ri suratga oling yoki <b>raqamlarini yozing</b>.'); return true; }
      if (codes.length === 1) { await setCode(chat, id, codes[0]); return true; }
      await save(id, { codeOpts: codes });
      await C.send(chat, 'Bir nechta kod topildi — qaysi biri?', ik([...codes.map((c, i) => [{ text: c, callback_data: `np:bc_pick:${i}` }]), cancelRow]));
      return true;
    }
    const c = text.replace(/\s+/g, '');
    if (!okCode(c)) { await C.send(chat, 'Kodni tushunmadim. Faqat raqam (yoki harf) bo\'lsin, masalan: <code>4780012345677</code>'); return true; }
    if (/^\d{13}$/.test(c) && !eanValid(c)) { await C.send(chat, `⚠️ <code>${c}</code> — oxirgi raqami mos kelmayapti, xato yozilgan bo'lishi mumkin. Tekshirib, qayta yozing yoki rasmini tashlang.`, ik([[{ text: 'Baribir shu kod', callback_data: `np:bc_force:${c}` }], cancelRow])); return true; }
    await setCode(chat, id, c); return true;
  }
  if (s === 'cat') {
    if (!text || text.length > 40) { await C.send(chat, 'Toifa nomini qisqa yozing yoki tugmadan tanlang.'); return true; }
    await save(id, { cat: text }); await next(chat, id); return true;
  }
  if (s === 'cost' || s === 'price') {
    const v = parseMoney(text);
    if (v == null) { await C.send(chat, 'Summani raqamda yozing, masalan: <b>45000</b> yoki <b>45 ming</b>'); return true; }
    if (s === 'price' && v === 0) { await C.send(chat, 'Sotish narxi 0 bo\'lmasin.'); return true; }
    await save(id, { [s]: v });
    if (s === 'cost' && d.edit) { await goto(chat, id, 'price'); return true; } // narxlarni tahrirlash: ikkalasini so'raymiz
    await next(chat, id); return true;
  }
  if (s === 'qty') {
    const v = parseQty(text);
    if (v == null) { await C.send(chat, 'Sonini raqamda yozing, masalan: <b>12</b>'); return true; }
    await save(id, { qty: v }); await next(chat, id); return true;
  }
  if (s === 'exp') {
    const v = parseExp(text);
    if (!v) { await C.send(chat, 'Sanani tushunmadim. Masalan: <b>12.2027</b> yoki <b>15.03.2028</b>', ik([[{ text: '⏭ Muddatsiz', callback_data: 'np:exp_skip' }], cancelRow])); return true; }
    await save(id, { exp: v }); await next(chat, id); return true;
  }
  if (s === 'confirm') { await C.send(chat, 'Kartadagi tugmalardan birini bosing 👆'); return true; }
  return false;
}

export async function npCallback(q) {
  const data = q.data || '', from = q.from, chat = q.message && q.message.chat.id, id = from.id;
  C.tg('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  if (!chat) return;
  if (q.message) C.tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  if (data === 'np:again') return npStart(chat, from);
  const d = await draft(id);
  if (data === 'np:cancel') { if (d) await D(id).delete(); aiJobs.delete(id); return C.send(chat, '❌ Bekor qilindi.', C.adminKb); }
  if (!d) return C.send(chat, 'Bu qoralama endi yo\'q. Yangisini boshlash: /yangi');
  if (data === 'np:ok' && d.step === 'photoOk') { await save(id, { useOrig: false }); return d.edit ? showCard(chat, id) : askName(chat, id); }
  if (data === 'np:orig' && d.step === 'photoOk') {
    let pvOrig = d.pvOrig;
    if (!pvOrig && d.origFile) { try { const buf = await download(d.origFile); const st = await C.db.doc('meta/settings').get(); const r = await sendPhoto(chat, await squareOriginal(buf, (st.exists && st.data().imgBg) || '#ffffff'), '🖼 Asl rasm ishlatiladi.'); pvOrig = fileIdOf(r); } catch (e) { console.error(e.message); } }
    await save(id, { useOrig: true, pvOrig: pvOrig || '' });
    return d.edit ? showCard(chat, id) : askName(chat, id);
  }
  if (data === 'np:retake') { await save(id, { step: 'photo' }); return C.send(chat, '📷 Yangi rasmni yuboring.', ik([cancelRow])); }
  if (data === 'np:name_ai' && d.step === 'name' && d.ai && d.ai.name) { await save(id, { name: d.ai.name }); return next(chat, id); }
  if (data === 'np:twin_yes' && (d.step === 'twin' || d.step === 'twinName')) {
    await D(id).delete(); aiJobs.delete(id);
    return C.send(chat, '👌 Qo\'shilmadi — bu tovar kassada bor.\nYangi kelgan sonini kassada <b>«Kirim»</b> orqali qo\'shing.', C.adminKb);
  }
  if (data === 'np:twin_no' && d.step === 'twin') { await save(id, { twinOk: true }); return askName(chat, id); }
  if (data === 'np:twin_no' && d.step === 'twinName') {
    const full = d.barcode && d.cost != null && d.price != null && d.qty != null;
    await save(id, { twinOk: true, step: 'name' });
    return full ? showCard(chat, id) : next(chat, id);
  }
  if (data === 'np:bc_photo' && d.step === 'bc' && d.photoCode) return setCode(chat, id, d.photoCode);
  if (data === 'np:bc_ai' && d.step === 'bc' && d.ai && d.ai.barcode) return setCode(chat, id, d.ai.barcode);
  if (data === 'np:bc_gen' && d.step === 'bc' && d.dupHit) return C.send(chat, '⛔ Bu tovar kassada bor — unga yangi kod berilmaydi. Boshqa tovar bo\'lsa: /bekor va qaytadan boshlang.');
  if (data === 'np:bc_gen' && d.step === 'bc') { const c = await newEan(); if (!c) return C.send(chat, '⚠️ Kod yaratib bo\'lmadi, qayta urinib ko\'ring.'); return setCode(chat, id, c, true); }
  if (data.startsWith('np:bc_pick:') && d.step === 'bc') { const c = (d.codeOpts || [])[+data.split(':')[2]]; if (c) return setCode(chat, id, c); }
  if (data.startsWith('np:bc_force:') && d.step === 'bc') { const c = data.slice(12); if (okCode(c)) return setCode(chat, id, c); }
  if (data.startsWith('np:cat:') && d.step === 'cat') { const c = (d.cats || [])[+data.split(':')[2]]; if (c != null) { await save(id, { cat: c }); return next(chat, id); } }
  if (data === 'np:cat_none' && d.step === 'cat') { await save(id, { cat: '' }); return next(chat, id); }
  if (data === 'np:exp_skip' && d.step === 'exp') { await save(id, { exp: '' }); return next(chat, id); }
  if (data === 'np:save') return doSave(chat, from);
  if (data.startsWith('np:e:') && d.step === 'confirm') {
    const f = data.slice(5);
    await save(id, { edit: true });
    return goto(chat, id, f);
  }
}
