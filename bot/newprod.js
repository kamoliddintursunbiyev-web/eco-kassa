// «➕ Yangi tovar» — rahbar botga rasm tashlaydi, bot fonni kesadi, nomini AI bilan taklif qiladi,
// shtrix-kod, toifa, kelish/sotish narxi, soni va muddatni so'rab, tovarni kassaga to'liq kiritadi.
// Qoralama Firestore'da botDrafts/{tgId} da turadi — server qayta ishga tushsa ham yo'qolmaydi.
import { cleanPhoto, squareOriginal, toDataUrl, readCodes, designPhoto } from './photoproc.js';
import { eanCheck, eanValid } from './ean.js';
import { background, cleanLines } from './photoai.js';
import { codesOf, codeOwner, nameTwin, nameKey } from './dup.js';

let C; // index.js dan: db, tg, send, esc, money, LINE, adminKb, TOKEN, KASSA_URL
// Testlar uchun: ctx.readCodes / ctx.cleanPhoto / ctx.squareOriginal / ctx.toDataUrl / ctx.aiRead / ctx.download bilan almashtirsa bo'ladi.
export function initNewProd(ctx) { C = ctx; }
const RC = buf => (C.readCodes || readCodes)(buf);
const square = (buf, bg) => (C.squareOriginal || squareOriginal)(buf, bg);
const dataUrl = (jpg, max) => (C.toDataUrl || toDataUrl)(jpg, max);

export const NP_BTN = '➕ Yangi tovar';
export const KD_BTN = '🔢 Kod qo\'shish';
export const SR_BTN = '🖼 Rasm qo\'yish';
// Bitta tovarning bir nechta shtrix-/QR kodi bo'lishi mumkin (boshqa partiya, boshqa zavod). Kassa har biri bilan topadi.
// Saqlanishi kassadagi bilan bir xil: barcode — asosiy kod, barcodes — qo'shimcha kodlar.
export const MAX_CODES = 5;
const D = id => C.db.doc(`botDrafts/${id}`);
const aiJobs = new Map(); // tgId -> Promise (rasmdan nom o'qish)
// Bezakli rasm uchun xotirada: kesilgan tovar (shaffof PNG) va tanlangan fon. Server qayta ishga tushsa — asl rasmdan qayta kesiladi.
const cuts = new Map(), bgs = new Map();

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
const srRow = pid => [{ text: '🖼 Shu tovarga rasm qo\'yish', callback_data: `sr:to:${pid}` }];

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
// Qoralamadagi kod(lar): bor tovarga ulash uchun (egizak topilganda «Ha, shu — kodini unga qo'shish»).
const draftCodes = d => (d && d.barcode ? [d.barcode, ...(d.extra || [])] : [d && d.photoCode, d && d.ai && d.ai.barcode]).filter(Boolean).slice(0, 1 + MAX_CODES);
const twinKb = (link, pid) => ik([
  ...(link ? [[{ text: '🔗 Ha, shu — yangi kodini unga qo\'shish', callback_data: 'np:twin_link' }]] : []),
  [{ text: link ? '✅ Ha, shu — kod qo\'shmayman' : '✅ Ha, shu — qo\'shmayman', callback_data: 'np:twin_yes' }],
  ...(pid ? [[{ text: '🖼 Ha, shu — shu rasmni unga qo\'yish', callback_data: `sr:tw:${pid}` }]] : []),
  [{ text: '➕ Yo\'q, bu boshqa tovar', callback_data: 'np:twin_no' }], cancelRow]);
// Egizak tovarda yo'q kodlar bormi (bo'lsa — ularni unga qo'shishni taklif qilamiz).
const twinLink = (d, twin) => draftCodes(d).some(c => !codesOf(twin).includes(c));
async function showTwin(chat, id, twin, step) {
  await save(id, { step, twinOf: twin.id });
  const d = await draft(id), link = twinLink(d, twin);
  const extra = link ? `

🔢 Rasmdagi/yozilgan kod: <code>${C.esc(draftCodes(d).filter(c => !codesOf(twin).includes(c)).join(', '))}</code> — bu tovarda hali yo'q.
Shu tovar boshqa partiyada boshqa kod bilan kelgan bo'lsa — kodini unga qo'shib qo'ying, kassa ikkalasi bilan ham topadi.` : '';
  return C.send(chat, twinText(twin) + extra, twinKb(link, twin.id));
}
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
async function bgKey() {
  if (C.aiKey) return (await C.aiKey('photoBg')) || '';  // AI fon pullik: boshqa do'konlarga platforma kaliti bilan kuniga oz
  return gemKey();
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
async function aiRead(buf, key0) {
  const key = key0 || await gemKey(); if (!key) return null;
  const prods = await productsLite();
  const cats = [...new Set(prods.map(p => p.cat).filter(Boolean))].slice(0, 40);
  const examples = prods.map(p => p.name).filter(Boolean).slice(-25);
  const prompt = `Bu O'zbekistondagi ${new URL(import.meta.url).search ? '' : 'kosmetika va parfyumeriya '}do'konidagi tovar rasmi.
Faqat JSON qaytar: {"name": "...", "cat": "...", "barcode": "...", "benefits": ["...", "..."]}.
- name: qadoqda yozilgan nom, lotin harflarida, avval brend, keyin mahsulot turi o'zbekcha, oxirida hajmi/og'irligi (masalan: "SABER Keratin shampun 400 ml"). Qadoqda o'qilmasa — bo'sh qoldir.
- cat: shu toifalardan eng mosi: ${JSON.stringify(cats)}. Hech biri mos kelmasa — qisqa yangi toifa o'zbekcha.
- barcode: rasmda shtrix-kod raqamlari aniq ko'rinsa — faqat raqamlar, aks holda bo'sh.
- benefits: xaridorga qisqa foydali ma'lumot, 2-3 ta, o'zbekcha lotin, har biri 35 belgigacha (masalan: "Qo'l terisini yumshatadi", "Quruqlikdan saqlaydi", "Hajmi 75 ml"). FAQAT qadoqda yozilgan yoki shu turdagi tovar uchun aniq ma'lum xususiyatlar; davolaydi degan tibbiy va'dalar, raqamli foizlar, o'ylab topilgan da'volar yo'q. Ishonchsiz bo'lsa — bo'sh ro'yxat.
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
    return { name: String(o.name || '').trim().slice(0, 120), cat: String(o.cat || '').trim().slice(0, 40), barcode: eanValid(bc) ? bc : '', benefits: cleanLines(o.benefits) };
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
    return C.send(chat, dupText(hit) + '\n\n📷 Boshqa tovar qo\'shmoqchi bo\'lsangiz — uning rasmini yuboring.', ik([srRow(hit.product.id), cancelRow]));
  }
  await save(from.id, { photoCode: photoCodes.length === 1 ? photoCodes[0] : '', dupHit: '', useDesign: false, imgDesign: null, pvDesign: '', dzLines: null });
  const key = C.aiRead ? '' : await gemKey().catch(() => '');
  if (!noAi) aiJobs.set(from.id, (C.aiRead || aiRead)(buf, key).catch(() => null));
  const st = await C.db.doc('meta/settings').get(); const bg = (st.exists && st.data().imgBg) || '#ffffff';
  const orig = await square(buf, bg);
  let clean = null, cover = 0, cut = null, handOff = false;
  cuts.delete(from.id); bgs.delete(from.id);
  try {
    ({ jpg: clean, cover, cut, handOff } = await (C.cleanPhoto || cleanPhoto)(buf, { baseUrl: C.KASSA_URL, bg, maskKey: key, objMask: C.objectMask ? (jpg, W, H) => C.objectMask(jpg, W, H, key) : null }));
  } catch (e) { console.error('clean', e.message); }
  if (cut) cuts.set(from.id, cut);
  if (wait && wait.ok) C.tg('deleteMessage', { chat_id: chat, message_id: wait.result.message_id }).catch(() => {});
  const imgOrig = await dataUrl(orig);
  if (!clean) {
    const r = await sendPhoto(chat, orig, '⚠️ Fonni kesib bo\'lmadi — mahsulot aniq ko\'rinmadi.\nShu rasm bilan davom etamizmi yoki qayta suratga olasizmi?', ik([[{ text: '✅ Shu rasm bilan', callback_data: 'np:orig' }], [{ text: '📷 Qayta suratga olish', callback_data: 'np:retake' }], cancelRow]));
    return save(from.id, { step: 'photoOk', imgOrig, imgClean: null, pvOrig: fileIdOf(r), pvClean: '' });
  }
  const imgClean = await dataUrl(clean);
  const warn = cover > 0.85 ? '\n\n⚠️ <i>Fon to\'liq kesilmagan bo\'lishi mumkin. Yoqmasa — «Asl rasm» yoki qayta suratga oling.</i>' : '';
  const hand = handOff ? '\n✋ <i>Ushlab turgan qo\'l olib tashlandi.</i>' : '';
  const r = await sendPhoto(chat, clean, `✂️ <b>Fon kesildi.</b>${hand} Rasm yaxshimi?${warn}`, ik([[{ text: '✅ Yaxshi', callback_data: 'np:ok' }, { text: '🖼 Asl rasm', callback_data: 'np:orig' }], [{ text: '📷 Qayta suratga olish', callback_data: 'np:retake' }], cancelRow]));
  await save(from.id, { step: 'photoOk', imgClean, imgOrig, pvClean: fileIdOf(r), pvOrig: '', origFile: fileId });
}

// Bezakli rasm: tovarga mos fon (Gemini rasm modeli, bo'lmasa — gradient) + qisqa yozuv. Tovar o'zi o'zgarmaydi.
async function makeDesign(chat, id, { newBg = false } = {}) {
  const d = await draft(id);
  const skip = () => (d.edit ? showCard(chat, id) : askName(chat, id));
  let cut = cuts.get(id);
  if (!cut && d.origFile) {
    try { const st = await C.db.doc('meta/settings').get(); ({ cut } = await (C.cleanPhoto || cleanPhoto)(await download(d.origFile), { baseUrl: C.KASSA_URL, bg: (st.exists && st.data().imgBg) || '#ffffff' })); if (cut) cuts.set(id, cut); }
    catch (e) { console.error('recut', e.message); }
  }
  if (!cut) return skip();
  await C.tg('sendChatAction', { chat_id: chat, action: 'upload_photo' });
  const wait = await C.send(chat, '🎨 Tovarga mos chiroyli fon va yozuv tayyorlanmoqda…');
  let ai = d.ai; const job = aiJobs.get(id);
  if (job) { ai = await job; aiJobs.delete(id); if (ai) await save(id, { ai }); }
  const lines = Array.isArray(d.dzLines) ? d.dzLines : cleanLines(ai && ai.benefits);
  let bg = newBg ? undefined : bgs.get(id);
  if (bg === undefined) {
    bg = null;
    try { bg = await (C.background || background)(await bgKey(), { name: (ai && ai.name) || d.name, cat: (ai && ai.cat) || d.cat }); }
    catch (e) { console.error('ai bg', e.message); }
    bgs.set(id, bg);
  }
  let jpg = null;
  try { jpg = await (C.designPhoto || designPhoto)(cut, { bg, lines }); } catch (e) { console.error('design', e.message); }
  if (wait && wait.ok) C.tg('deleteMessage', { chat_id: chat, message_id: wait.result.message_id }).catch(() => {});
  let imgDesign = null;
  if (jpg) try { imgDesign = await dataUrl(jpg); } catch (e) { console.error('design url', e.message); }
  if (!imgDesign) return skip();
  const cap = [`🎨 <b>Bezakli rasm</b> — kassa va Telegram do'konida shunday ko'rinadi.`,
    lines.length ? `📝 Yozuv:\n${lines.map(t => '• ' + C.esc(t)).join('\n')}\n<i>Yozuv qadoqdagi ma'lumotdan olindi — to'g'riligini tekshiring.</i>` : '📝 Yozuvsiz.',
    ...(bg ? [] : ['<i>AI fon chiqmadi (kalit yoki limit) — oddiy chiroyli fon qo\'yildi.</i>'])].join('\n\n');
  const r = await sendPhoto(chat, jpg, cap, ik([[{ text: '✅ Shu rasm', callback_data: 'np:dz_ok' }, { text: '🔄 Boshqa fon', callback_data: 'np:dz_re' }],
    [{ text: '✏️ Yozuvni o\'zgartirish', callback_data: 'np:dz_txt' }, { text: '⬜ Oddiy oq fon', callback_data: 'np:dz_white' }], cancelRow]));
  await save(id, { step: 'design', imgDesign, pvDesign: fileIdOf(r), dzLines: lines, dzAi: !!bg });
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
      return C.send(chat, dupText(hit) + '\n\n📷 Boshqa tovar qo\'shmoqchi bo\'lsangiz — uning rasmini yuboring.', ik([srRow(hit.product.id), cancelRow]));
    }
    const twin = !d0.twinOk && ai.name && nameTwin(prods, ai.name);
    if (twin) return showTwin(chat, id, twin, 'twin');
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
  return C.send(chat, '🔢 <b>Shtrix-kod</b>\n\nShtrix-kodning <b>rasmini</b> tashlang yoki <b>raqamlarini</b> yozing.\nTovarning 2-3 xil kodi bo\'lsa — avval bittasini yuboring, keyingisini bot o\'zi so\'raydi.\nKodi yo\'q tovarga bot o\'zi kod beradi — keyin kassada yorliq chiqarasiz.', ik(rows));
}

// Kod kiritish (rasm yoki yozilgan raqam). Tushunarsiz bo'lsa — javob yozib, null qaytaradi.
// digit: yozilgan matnda kamida bitta raqam bo'lsin (keyingi kod so'ralganda toifa nomi kod bo'lib ketmasin).
async function readInput(chat, fid, text, forceCb, cancel, digit) {
  if (fid) {
    await C.tg('sendChatAction', { chat_id: chat, action: 'typing' });
    let codes = [];
    try { codes = await RC(await download(fid)); } catch (e) { console.error('bc read', e.message); }
    if (!codes.length) { await C.send(chat, '😕 Shtrix-kodni o\'qib bo\'lmadi.\nYaqinroqdan, yorug\'da, to\'g\'ri suratga oling yoki <b>raqamlarini yozing</b>.'); return null; }
    return codes;
  }
  const c = String(text || '').replace(/\s+/g, '');
  if (!okCode(c) || (digit && !/\d/.test(c))) { await C.send(chat, 'Kodni tushunmadim. Faqat raqam (yoki harf) bo\'lsin, masalan: <code>4780012345677</code>'); return null; }
  if (/^\d{13}$/.test(c) && !eanValid(c)) { await C.send(chat, `⚠️ <code>${c}</code> — oxirgi raqami mos kelmayapti, xato yozilgan bo'lishi mumkin. Tekshirib, qayta yozing yoki rasmini tashlang.`, ik([[{ text: 'Baribir shu kod', callback_data: forceCb + c }], cancel])); return null; }
  return [c];
}
const codeList = codes => codes.map((c, i) => `${i + 1}) <code>${C.esc(c)}</code>`).join('\n');

// «Yana kodi bormi?» — tovarga 2-3 kod qo'shish qadami.
async function askMore(chat, id, note) {
  const d = await draft(id);
  await save(id, { step: 'bcMore' });
  const all = [d.barcode, ...(d.extra || [])];
  const rows = [[{ text: '➡️ Davom etish', callback_data: 'np:bc_done' }]];
  if ((d.extra || []).length) rows.push([{ text: '↩️ Oxirgi kodni olib tashlash', callback_data: 'np:bc_undo' }]);
  rows.push(cancelRow);
  const tail = all.length >= MAX_CODES
    ? `Bitta tovarga ko'pi bilan ${MAX_CODES} ta kod qo'shiladi. «➡️ Davom etish»ni bosing.`
    : 'Bu tovarning <b>yana boshqa shtrix-kodi yoki QR kodi</b> bormi (boshqa partiya, boshqa zavod)?\nBo\'lsa — rasmini tashlang yoki raqamini yozing.\nBo\'lmasa — «➡️ Davom etish».';
  return C.send(chat, `${note || '✅ Kod qabul qilindi.'}\n🔢 Shu tovarning kodlari:\n${codeList(all)}\n\n${tail}`, ik(rows));
}
async function addMore(chat, id, codes) {
  const d = await draft(id), mine = [d.barcode, ...(d.extra || [])];
  const fresh = [...new Set(codes)].filter(c => !mine.includes(c));
  if (!fresh.length) return askMore(chat, id, 'ℹ️ Bu kod shu tovarga allaqachon qo\'shilgan.');
  const hit = codeOwner(await productsLite(), fresh);
  if (hit) return C.send(chat, `⛔ <code>${C.esc(hit.code)}</code> kodi boshqa tovarda bor: «<b>${C.esc(hit.product.name || '—')}</b>».\nBitta kod faqat bitta tovarda bo'ladi. Boshqa kodni yuboring yoki «➡️ Davom etish»ni bosing.`, ik([[{ text: '➡️ Davom etish', callback_data: 'np:bc_done' }], cancelRow]));
  const room = MAX_CODES - mine.length;
  if (room <= 0) return askMore(chat, id, `ℹ️ Ko'pi bilan ${MAX_CODES} ta kod.`);
  const add = fresh.slice(0, room);
  await save(id, { extra: [...(d.extra || []), ...add] });
  return askMore(chat, id, add.length > 1 ? `✅ ${add.length} ta kod qo'shildi.` : '✅ Kod qo\'shildi.');
}

// Asosiy kod (va bitta rasmdagi qolgan kodlar — more). Keyin «yana kod bormi?» so'raladi; bot bergan kodda so'ralmaydi.
async function setCode(chat, id, code, gen, more = []) {
  const all = [...new Set([code, ...more])];
  const hit = codeOwner(await productsLite(), all);
  if (hit) {
    await save(id, { dupHit: hit.code });
    return C.send(chat, dupText(hit) + '\n\nAdashib boshqa tovar kodini yuborgan bo\'lsangiz — to\'g\'ri kodni yuboring.', ik([srRow(hit.product.id), cancelRow]));
  }
  await save(id, { barcode: code, extra: all.slice(1, MAX_CODES), codeGen: !!gen, dupHit: '' });
  if (gen) { const d = await draft(id); return goto(chat, id, d.edit ? 'confirm' : 'cat'); }
  return askMore(chat, id);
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
const ORDER = ['photo', 'name', 'bc', 'bcMore', 'cat', 'cost', 'price', 'qty', 'exp', 'confirm'];

// Keyingi qadam: tahrirlash rejimida bo'lsa — tasdiq kartasiga qaytadi.
async function next(chat, id) {
  const d = await draft(id); if (!d) return;
  const nx = d.edit ? 'confirm' : ORDER[ORDER.indexOf(d.step) + 1] || 'confirm';
  return goto(chat, id, nx);
}
async function goto(chat, id, step) {
  if (step === 'name') return askName(chat, id);
  if (step === 'bc') return askCode(chat, id);
  if (step === 'bcMore') return askMore(chat, id);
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
    ...((d.extra || []).length ? [`🔢 Qo'shimcha kodlar: ${d.extra.map(c => `<code>${C.esc(c)}</code>`).join(', ')}`] : []),
    `🗂 Toifa: ${d.cat ? C.esc(d.cat) : '—'}`,
    `💵 Kelish narxi: ${C.money(d.cost)} so'm`,
    `🏷 Sotish narxi: <b>${C.money(d.price)} so'm</b>${mk != null ? ` (${mk >= 0 ? '+' : ''}${mk}%)` : ''}`,
    ...(d.price < d.cost ? ['⚠️ <b>Sotish narxi kelish narxidan past!</b>'] : []),
    `📦 Soni: ${C.money(d.qty)} dona`,
    `⏳ Muddat: ${d.exp ? dmy(d.exp) : '—'}`,
    `🖼 Rasm: ${d.useDesign && d.imgDesign ? 'bezakli (fon + yozuv)' : d.useOrig ? 'asl' : 'fonsiz'}`].join('\n');
}
async function showCard(chat, id) {
  await save(id, { step: 'confirm', edit: false });
  const d = await draft(id);
  const kb = ik([[{ text: '✅ Saqlash', callback_data: 'np:save' }],
    [{ text: '✏️ Nomi', callback_data: 'np:e:name' }, { text: '✏️ Kodlar', callback_data: 'np:e:bc' }, { text: '✏️ Toifa', callback_data: 'np:e:cat' }],
    [{ text: '✏️ Narxlar', callback_data: 'np:e:cost' }, { text: '✏️ Soni', callback_data: 'np:e:qty' }, { text: '✏️ Muddat', callback_data: 'np:e:exp' }],
    [{ text: '📷 Rasm', callback_data: 'np:e:photo' }, ...cancelRow]]);
  const pv = d.useDesign && d.pvDesign ? d.pvDesign : d.useOrig ? d.pvOrig : d.pvClean;
  if (pv) { const r = await sendPhoto(chat, pv, cardText(d), kb); if (r && r.ok) return r; }
  return C.send(chat, cardText(d), kb);
}

async function doSave(chat, from) {
  const id = from.id, d = await draft(id);
  if (!d || d.step !== 'confirm') return;
  if (!d.name || !d.barcode || d.price == null || d.cost == null || d.qty == null) return C.send(chat, '⚠️ Ma\'lumot to\'liq emas. Qaytadan /yangi');
  const twin = !d.twinOk && nameTwin(await productsLite(), d.name);
  if (twin) return showTwin(chat, id, twin, 'twinName');
  const codes = [...new Set([d.barcode, ...(d.extra || [])])];
  const who = await staffName(id), now = Date.now();
  const design = !!(d.useDesign && d.imgDesign);
  const img = design ? d.imgDesign : d.useOrig || !d.imgClean ? d.imgOrig : d.imgClean;
  const ref = C.db.collection('products').doc();
  const p = { name: d.name, barcode: d.barcode, barcodes: codes.slice(1), cat: d.cat || '', cost: d.cost, price: d.price, qty: d.qty, min: 3, created: now, addedBy: 'bot' };
  if (img) { p.img = img; if (design || !(d.useOrig || !d.imgClean)) p.imgClean = true; }
  if (d.exp) p.expiries = [{ d: d.exp, q: Math.max(1, d.qty || 1), ts: now }];
  // Tekshiruv va yozish bitta tranzaksiyada: ikki kishi bir vaqtda bir xil kodni qo'shsa ham faqat bittasi o'tadi.
  const log = C.db.collection('stockLog').doc();
  try {
    await C.db.runTransaction(async tx => {
      const hit = await txOwner(tx, codes);
      if (hit) throw Object.assign(new Error('dup'), { hit });
      tx.set(ref, p);
      if (d.qty) tx.set(log, { pid: ref.id, name: d.name, from: 0, to: d.qty, delta: d.qty, why: 'Yangi tovar (Telegram bot)', who, ts: now });
      tx.delete(D(id));
    });
  } catch (e) {
    if (!e.hit) throw e;
    await save(id, { edit: true, step: 'bc', dupHit: e.hit.code });
    return C.send(chat, dupText(e.hit), ik([cancelRow]));
  }
  aiJobs.delete(id); cuts.delete(id); bgs.delete(id);
  return C.send(chat, `✅ <b>Saqlandi!</b> Tovar kassada paydo bo'ldi.\n${C.LINE}\n📦 ${C.esc(d.name)}\n🏷 ${C.money(d.price)} so'm · ${C.money(d.qty)} dona${codes.length > 1 ? `\n🔢 ${codes.length} ta kod — kassa har biri bilan topadi` : ''}${d.codeGen ? `\n\n🖨 Bu tovarga yangi kod berildi (<code>${d.barcode}</code>). Yorlig'ini kassada chiqaring: Tovarlar → «Yorliq».` : ''}`, ik([[{ text: '➕ Yana tovar qo\'shish', callback_data: 'np:again' }]]));
}

// Tranzaksiya ichida: shu kodlardan biri arxivda bo'lmagan boshqa tovarda bormi? (exceptId — o'zi hisobga olinmaydi)
async function txOwner(tx, codes, exceptId) {
  const col = C.db.collection('products');
  for (const c of codes) {
    const a = await tx.get(col.where('barcode', '==', c));
    const b = await tx.get(col.where('barcodes', 'array-contains', c));
    const ex = [...a.docs, ...b.docs].map(s => ({ id: s.id, ...s.data() })).find(x => !x.archived && x.id !== exceptId);
    if (ex) return { code: c, product: ex };
  }
  return null;
}

// Bor tovarga yangi kod(lar) qo'shish — bitta tranzaksiyada tekshirib yoziladi.
// Natija: { product, added } yoki xato: e.hit (kod boshqa tovarda), e.gone (tovar yo'q/arxivda), e.full (kod ko'p).
export async function attachCodes(pid, codes) {
  const ref = C.db.doc(`products/${pid}`);
  return C.db.runTransaction(async tx => {
    const s = await tx.get(ref);
    if (!s.exists || s.data().archived) throw Object.assign(new Error('gone'), { gone: true });
    const p = { id: pid, ...s.data() }, have = codesOf(p);
    const want = [...new Set((codes || []).map(c => String(c || '').trim()).filter(Boolean))].filter(c => !have.includes(c));
    if (!want.length) return { product: p, added: [] };
    if (have.length + want.length > MAX_CODES) throw Object.assign(new Error('full'), { full: true, product: p });
    const hit = await txOwner(tx, want, pid);
    if (hit) throw Object.assign(new Error('dup'), { hit });
    let barcode = String(p.barcode || '').trim();
    const extra = [...(p.barcodes || [])];
    for (const c of want) { if (!barcode) barcode = c; else extra.push(c); }
    tx.update(ref, { barcode, barcodes: extra });
    return { product: { ...p, barcode, barcodes: extra }, added: want };
  });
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
  if (fid && (s === 'photo' || s === 'photoOk' || s === 'design')) { await onPhoto(chat, from, fid, !!d.edit); return true; }
  if (s === 'design') { await C.send(chat, 'Rasm ostidagi tugmalardan birini bosing 👆'); return true; }
  if (s === 'dzText') {
    if (!text) { await C.send(chat, 'Yozuvni matn bilan yuboring yoki <b>-</b>.'); return true; }
    await save(id, { dzLines: text === '-' ? [] : cleanLines(text) });
    await makeDesign(chat, id); return true;
  }
  if (s === 'photo') { await C.send(chat, '📷 Iltimos, tovarning <b>rasmini</b> yuboring.', ik([cancelRow])); return true; }
  if (s === 'photoOk') { await C.send(chat, 'Yuqoridagi tugmalardan birini bosing 👆 yoki yangi rasm yuboring.'); return true; }
  if (s === 'name') {
    if (!text || text.length > 120) { await C.send(chat, 'Tovar nomini yozing (120 belgidan oshmasin).'); return true; }
    const nm = text.replace(/\s+/g, ' ');
    await save(id, { name: nm });
    const twin = !d.twinOk && nameTwin(await productsLite(), nm);
    if (twin) { await showTwin(chat, id, twin, 'twinName'); return true; }
    await next(chat, id); return true;
  }
  if (s === 'twin' || s === 'twinName') { await C.send(chat, 'Yuqoridagi tugmalardan birini bosing 👆'); return true; }
  if (s === 'bc' || s === 'bcMore') {
    const more = s === 'bcMore';
    if (more && text && !/\d/.test(text) && !fid) { await C.send(chat, 'Bu kodga o\'xshamaydi. Yana kod bo\'lsa — rasmini tashlang yoki raqamini yozing.\nBo\'lmasa «➡️ Davom etish»ni bosing.', ik([[{ text: '➡️ Davom etish', callback_data: 'np:bc_done' }], cancelRow])); return true; }
    const codes = await readInput(chat, fid, text, more ? 'np:bcm_force:' : 'np:bc_force:', cancelRow, more);
    if (!codes) return true;
    if (more) { await addMore(chat, id, codes); return true; }
    if (codes.length === 1) { await setCode(chat, id, codes[0]); return true; }
    await save(id, { codeOpts: codes });
    await C.send(chat, `Rasmda ${codes.length} ta kod topildi. Hammasi shu tovarnikimi yoki bittasini tanlaysizmi?`, ik([[{ text: `✅ Hammasi shu tovarniki (${codes.length} ta)`, callback_data: 'np:bc_all' }], ...codes.map((c, i) => [{ text: c, callback_data: `np:bc_pick:${i}` }]), cancelRow]));
    return true;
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
  if (data === 'np:ok' && d.step === 'photoOk') { await save(id, { useOrig: false }); return makeDesign(chat, id); }
  if (data === 'np:dz_ok' && d.step === 'design') { await save(id, { useDesign: true }); return d.edit ? showCard(chat, id) : askName(chat, id); }
  if (data === 'np:dz_white' && d.step === 'design') { await save(id, { useDesign: false }); return d.edit ? showCard(chat, id) : askName(chat, id); }
  if (data === 'np:dz_re' && d.step === 'design') return makeDesign(chat, id, { newBg: true });
  if (data === 'np:dz_txt' && d.step === 'design') {
    await save(id, { step: 'dzText' });
    return C.send(chat, '✏️ Rasm ostidagi <b>yozuvni</b> yuboring — har bir afzallik alohida qatorda, 3 qatorgacha.\n<i>Masalan:\nQo\'l terisini yumshatadi\nQuruqlikdan saqlaydi</i>\n\nYozuvsiz kerak bo\'lsa — <b>-</b> yuboring.', ik([cancelRow]));
  }
  if (data === 'np:orig' && d.step === 'photoOk') {
    let pvOrig = d.pvOrig;
    if (!pvOrig && d.origFile) { try { const buf = await download(d.origFile); const st = await C.db.doc('meta/settings').get(); const r = await sendPhoto(chat, await square(buf, (st.exists && st.data().imgBg) || '#ffffff'), '🖼 Asl rasm ishlatiladi.'); pvOrig = fileIdOf(r); } catch (e) { console.error(e.message); } }
    await save(id, { useOrig: true, pvOrig: pvOrig || '' });
    return d.edit ? showCard(chat, id) : askName(chat, id);
  }
  if (data === 'np:retake') { await save(id, { step: 'photo' }); return C.send(chat, '📷 Yangi rasmni yuboring.', ik([cancelRow])); }
  if (data === 'np:name_ai' && d.step === 'name' && d.ai && d.ai.name) { await save(id, { name: d.ai.name }); return next(chat, id); }
  if (data === 'np:twin_yes' && (d.step === 'twin' || d.step === 'twinName')) {
    await D(id).delete(); aiJobs.delete(id);
    return C.send(chat, '👌 Qo\'shilmadi — bu tovar kassada bor.\nYangi kelgan sonini kassada <b>«Kirim»</b> orqali qo\'shing.', C.adminKb);
  }
  if (data === 'np:twin_link' && (d.step === 'twin' || d.step === 'twinName') && d.twinOf) {
    let r;
    try { r = await attachCodes(d.twinOf, draftCodes(d)); }
    catch (e) {
      if (e.hit) return C.send(chat, `⛔ <code>${C.esc(e.hit.code)}</code> kodi boshqa tovarda bor: «<b>${C.esc(e.hit.product.name || '—')}</b>». Qo'shilmadi.`, twinKb(false));
      if (e.full) return C.send(chat, `⛔ Bu tovarda kod ko'p (ko'pi bilan ${MAX_CODES} ta). Kassada ortiqchasini o'chirib, qayta urinib ko'ring.`, twinKb(false));
      if (e.gone) return C.send(chat, '⚠️ Bu tovar endi kassada yo\'q (arxivga olingan bo\'lishi mumkin).', twinKb(false));
      throw e;
    }
    await D(id).delete(); aiJobs.delete(id);
    return C.send(chat, `✅ <b>Kod qo'shildi!</b>\n${C.LINE}\n📦 «<b>${C.esc(r.product.name || '—')}</b>»\n🔢 Kodlari:\n${codeList(codesOf(r.product))}\n\nEndi kassa bu tovarni har qaysi kodi bilan topadi. Yangi kelgan sonini kassada <b>«Kirim»</b> qiling.`, C.adminKb);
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
  if (data === 'np:bc_all' && d.step === 'bc' && (d.codeOpts || []).length) return setCode(chat, id, d.codeOpts[0], false, d.codeOpts.slice(1));
  if (data.startsWith('np:bcm_force:') && d.step === 'bcMore') { const c = data.slice(13); if (okCode(c)) return addMore(chat, id, [c]); }
  if (data === 'np:bc_done' && d.step === 'bcMore') return next(chat, id);
  if (data === 'np:bc_undo' && d.step === 'bcMore') { await save(id, { extra: (d.extra || []).slice(0, -1) }); return askMore(chat, id, '↩️ Oxirgi kod olib tashlandi.'); }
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

// ---------- «🔢 Kod qo'shish» (/kod): bor tovarga yana shtrix-/QR kod qo'shish ----------
// Qoralama alohida: botDrafts/kod_{tgId} («Yangi tovar» qoralamasiga tegmaydi).
const K = id => C.db.doc(`botDrafts/kod_${id}`);
const kdCancelRow = [{ text: '❌ Bekor qilish', callback_data: 'kd:cancel' }];
export async function kdCancel(id) { await K(id).delete(); }

export async function kdStart(chat, from) {
  await D(from.id).delete(); aiJobs.delete(from.id);   // chala «Yangi tovar» bo'lsa — to'xtatiladi
  await srCancel(from.id);
  await K(from.id).set({ step: 'find', ts: Date.now() });
  return C.send(chat, `🔢 <b>Bor tovarga yangi kod qo'shish</b>\n${C.LINE}\nQaysi tovarga? Tovarning <b>hozirgi shtrix-kodini</b> yuboring (rasm yoki raqam) yoki <b>nomini</b> yozing.\n\n<i>Bitta tovar boshqa partiyada yoki boshqa zavoddan boshqa kod bilan kelishi mumkin — kodlarini qo'shsangiz, kassa har biri bilan topadi.</i>`, ik([kdCancelRow]));
}

async function kdPick(chat, id, p) {
  await K(id).set({ step: 'add', pid: p.id, ts: Date.now() });
  const have = codesOf(p);
  return C.send(chat, `📦 «<b>${C.esc(p.name || '—')}</b>»\n🔢 Hozirgi kodlari:\n${have.length ? codeList(have) : '—'}\n\nEndi <b>yangi kodni</b> yuboring — rasmini tashlang yoki raqamini yozing.`, ik([kdCancelRow]));
}

// Tovarni kodi (rasm yoki raqam) yoki nomi bilan topish — /kod va /surat uchun bitta. f: { ref, px, row, pick }.
const KD = { ref: K, px: 'kd', row: kdCancelRow, pick: kdPick };
async function findProduct(chat, id, fid, text, f) {
  const prods = await productsLite();
  let codes = [];
  if (fid) {
    codes = await readInput(chat, fid, '', `${f.px}:x:`, f.row);
    if (!codes) return;
  } else {
    const c = text.replace(/\s+/g, '');
    if (/\d/.test(c) && okCode(c)) codes = [c];
  }
  const hit = codes.length && codeOwner(prods, codes);
  if (hit) return f.pick(chat, id, hit.product);
  if (fid) return C.send(chat, `😕 <code>${C.esc(codes.join(', '))}</code> kodli tovar kassada topilmadi.\nTovar <b>nomini</b> yozing.`, ik([f.row]));
  const k = nameKey(text), words = k.split(' ').filter(Boolean);
  const found = k.length < 2 ? [] : prods.filter(p => { const n = nameKey(p.name); return words.every(w => n.includes(w)); })
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
  if (found.length === 1) return f.pick(chat, id, found[0]);
  if (!found.length) return C.send(chat, `😕 «${C.esc(text)}» topilmadi.\nNomini boshqacha yozing yoki tovarning hozirgi shtrix-kodini yuboring.`, ik([f.row]));
  const opts = found.slice(0, 8);
  await f.ref(id).set({ step: 'find', opts: opts.map(p => p.id), ts: Date.now() });
  return C.send(chat, `🔎 ${found.length} ta tovar topildi${found.length > 8 ? ' (birinchi 8 tasi)' : ''}. Qaysi biri?`,
    ik([...opts.map((p, i) => [{ text: `${p.name || '—'}${codesOf(p)[0] ? ' · ' + codesOf(p)[0] : ''}`.slice(0, 60), callback_data: `${f.px}:p:${i}` }]), f.row]));
}

async function kdAdd(chat, id, pid, codes) {
  let r;
  try { r = await attachCodes(pid, codes); }
  catch (e) {
    if (e.hit) return C.send(chat, `⛔ <code>${C.esc(e.hit.code)}</code> kodi boshqa tovarda bor: «<b>${C.esc(e.hit.product.name || '—')}</b>».\nBitta kod faqat bitta tovarda bo'ladi. Boshqa kodni yuboring.`, ik([kdCancelRow]));
    if (e.full) return C.send(chat, `⛔ Bitta tovarga ko'pi bilan ${MAX_CODES} ta kod. «${C.esc(e.product.name || '')}» da ${codesOf(e.product).length} ta bor.`, ik([[{ text: '✅ Tayyor', callback_data: 'kd:done' }]]));
    if (e.gone) { await K(id).delete(); return C.send(chat, '⚠️ Bu tovar endi kassada yo\'q (arxivga olingan bo\'lishi mumkin). Qaytadan: /kod', C.adminKb); }
    throw e;
  }
  const all = codesOf(r.product);
  if (!r.added.length) return C.send(chat, `ℹ️ Bu kod shu tovarda allaqachon bor.\n🔢 Kodlari:\n${codeList(all)}\n\nBoshqa kod bo'lsa — yuboring.`, ik([[{ text: '✅ Tayyor', callback_data: 'kd:done' }]]));
  return C.send(chat, `✅ <b>Qo'shildi!</b>\n${C.LINE}\n📦 «<b>${C.esc(r.product.name || '—')}</b>»\n🔢 Kodlari:\n${codeList(all)}\n\nEndi kassa bu tovarni har qaysi kodi bilan topadi.` +
    (all.length < MAX_CODES ? '\nYana kodi bo\'lsa — shu yerga yuboravering.' : ''), ik([[{ text: '✅ Tayyor', callback_data: 'kd:done' }]]));
}

// Xabarni shu oqim qabul qilsa — true.
export async function kdMessage(m, reserved) {
  const chat = m.chat.id, from = m.from, text = (m.text || '').trim(), id = from.id;
  const s = await K(id).get();
  if (!s.exists) return false;
  if (text === '/bekor') { await K(id).delete(); await C.send(chat, '❌ Kod qo\'shish bekor qilindi.', C.adminKb); return true; }
  if (text && (reserved.has(text) || text.startsWith('/'))) return false;
  const d = s.data(), fid = photoIdOf(m);
  if (!fid && !text) { await C.send(chat, 'Rasm yoki matn yuboring.', ik([kdCancelRow])); return true; }
  if (d.step === 'find') { await findProduct(chat, id, fid, text, KD); return true; }
  if (d.step === 'add') {
    const codes = await readInput(chat, fid, text, 'kd:force:', kdCancelRow, true);
    if (codes) await kdAdd(chat, id, d.pid, codes);
    return true;
  }
  return false;
}

export async function kdCallback(q) {
  const data = q.data || '', from = q.from, chat = q.message && q.message.chat.id, id = from.id;
  C.tg('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  if (!chat) return;
  if (q.message) C.tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  const s = await K(id).get(), d = s.exists ? s.data() : null;
  if (data === 'kd:cancel') { if (d) await K(id).delete(); return C.send(chat, '❌ Bekor qilindi.', C.adminKb); }
  if (data === 'kd:done') { if (d) await K(id).delete(); return C.send(chat, '👌 Tayyor.', C.adminKb); }
  if (!d) return C.send(chat, 'Bu oyna eskirgan. Qaytadan: /kod');
  if (data.startsWith('kd:p:') && d.step === 'find') {
    const pid = (d.opts || [])[+data.split(':')[2]];
    const p = pid && (await productsLite()).find(x => x.id === pid);
    return p ? kdPick(chat, id, p) : C.send(chat, '⚠️ Tovar topilmadi. Nomini qayta yozing.', ik([kdCancelRow]));
  }
  if (data.startsWith('kd:force:') && d.step === 'add') { const c = data.slice(9); if (okCode(c)) return kdAdd(chat, id, d.pid, [c]); }
}

// ---------- «🖼 Rasm qo'yish» (/surat): bor tovarga rasm qo'yish yoki almashtirish ----------
// Faqat rasm yoziladi: nomi, narxi, soni va kodlari o'zgarmaydi. Qoralama alohida: botDrafts/surat_{tgId}.
// Rasm kichik (SR_PX): do'kon sahifasi hamma tovarni birga yuklaydi, og'ir rasmlar uni sekinlashtiradi.
const SR_PX = 300, SR_MS = 2 * 3600e3;
const S = id => C.db.doc(`botDrafts/surat_${id}`);
const srCancelRow = [{ text: '❌ Bekor qilish', callback_data: 'sr:cancel' }];
const srDoneRow = [{ text: '✅ Tayyor', callback_data: 'sr:done' }];
const SR = { ref: S, px: 'sr', row: srCancelRow, pick: srPick };
const srSmall = jpg => dataUrl(jpg, SR_PX);
export async function srCancel(id) { await S(id).delete(); }

export async function srStart(chat, from) {
  await D(from.id).delete(); aiJobs.delete(from.id); await K(from.id).delete();   // chala qolgan boshqa oqimlar to'xtatiladi
  await S(from.id).set({ step: 'find', ts: Date.now() });
  return C.send(chat, `🖼 <b>Bor tovarga rasm qo'yish</b>\n${C.LINE}\n1️⃣ Tovarning <b>shtrix-kodini</b> yuboring (rasm yoki raqam) yoki <b>nomini</b> yozing.\n2️⃣ Keyin tovarning <b>suratini</b> yuborasiz.\n\n<i>Faqat rasm o'zgaradi: narxi, soni va kodi o'z holida qoladi.</i>`, ik([srCancelRow]));
}

async function srPick(chat, id, p) {
  await S(id).set({ step: 'photo', pid: p.id, name: p.name || '', ts: Date.now() });
  const s = await C.db.doc(`products/${p.id}`).get(), has = s.exists && !!s.data().img;
  return C.send(chat, `📦 «<b>${C.esc(p.name || '—')}</b>»\n${has ? '🖼 Rasmi bor — yangisi uning o\'rniga qo\'yiladi.' : '🖼 Hozircha rasmi yo\'q.'}\n\n📷 Endi tovarning <b>suratini</b> yuboring.\n<i>Boshqa tovar bo'lsa — uning kodini yoki nomini yozing.</i>`, ik([srCancelRow]));
}

const srOkKb = clean => ik([[{ text: '✅ Shu rasmni qo\'yish', callback_data: clean ? 'sr:ok' : 'sr:orig' }], ...(clean ? [[{ text: '🖼 Asl rasmni qo\'yish', callback_data: 'sr:orig' }]] : []), [{ text: '📷 Qayta suratga olish', callback_data: 'sr:retake' }], srCancelRow]);

async function srPhoto(chat, id, d, fid) {
  await C.tg('sendChatAction', { chat_id: chat, action: 'upload_photo' });
  const wait = await C.send(chat, '⏳ Rasm tayyorlanmoqda — fon kesilmoqda…');
  const unwait = () => { if (wait && wait.ok) C.tg('deleteMessage', { chat_id: chat, message_id: wait.result.message_id }).catch(() => {}); };
  let buf;
  try { buf = await download(fid); } catch (e) { unwait(); return C.send(chat, '⚠️ Rasmni yuklab bo\'lmadi. Qayta yuboring.', ik([srCancelRow])); }
  // Suratda boshqa tovarning shtrix-kodi ko'rinsa — rasm adashib boshqa tovarga tushmasin.
  let codes = [];
  try { codes = await RC(buf); } catch (e) { console.error('photo codes', e.message); }
  const own = codeOwner(await productsLite(), codes);
  const other = own && own.product.id !== d.pid ? own.product : null;
  const st = await C.db.doc('meta/settings').get(), bg = (st.exists && st.data().imgBg) || '#ffffff';
  let clean = null, cover = 0;
  try { ({ jpg: clean, cover } = await (C.cleanPhoto || cleanPhoto)(buf, { baseUrl: C.KASSA_URL, bg })); } catch (e) { console.error('clean', e.message); }
  let orig, imgOrig, imgClean = null;
  try { orig = await square(buf, bg); imgOrig = await srSmall(orig); if (clean) imgClean = await srSmall(clean); }
  catch (e) { console.error('surat', e.message); unwait(); return C.send(chat, '⚠️ Rasmni tayyorlab bo\'lmadi. Boshqa surat yuboring.', ik([srCancelRow])); }
  unwait();
  await S(id).set({ ...d, step: 'ok', imgOrig, imgClean, ts: Date.now() });
  const cap = `📦 «<b>${C.esc(d.name || '—')}</b>»\n` + (clean ? '✂️ Fon kesildi. Shu rasm qo\'yilsinmi?' : '⚠️ Fonni kesib bo\'lmadi. Shu rasm qo\'yilsinmi?') +
    (cover > 0.85 ? '\n⚠️ <i>Fon to\'liq kesilmagan bo\'lishi mumkin.</i>' : '') +
    (other ? `\n\n⚠️ <b>Diqqat:</b> suratdagi shtrix-kod boshqa tovarniki: «<b>${C.esc(other.name || '—')}</b>».` : '');
  return sendPhoto(chat, clean || orig, cap, srOkKb(!!clean));
}

// Faqat img / imgClean yoziladi. Telegram do'konidagi nusxasi (catalog) bo'lsa, u ham shu zahoti yangilanadi.
export async function setPhoto(pid, img, clean) {
  const ref = C.db.doc(`products/${pid}`), cat = C.db.doc(`catalog/${pid}`);
  return C.db.runTransaction(async tx => {
    const s = await tx.get(ref), c = await tx.get(cat);
    if (!s.exists || s.data().archived) throw Object.assign(new Error('gone'), { gone: true });
    tx.update(ref, { img, imgClean: !!clean });
    if (c.exists) tx.update(cat, { img });
    return { id: pid, ...s.data() };
  });
}

async function srSave(chat, id, d, orig) {
  const img = orig ? d.imgOrig : d.imgClean;
  if (!img) return C.send(chat, '📷 Tovarning suratini yuboring.', ik([srCancelRow]));
  let p;
  try { p = await setPhoto(d.pid, img, !orig); }
  catch (e) {
    if (!e.gone) throw e;
    await S(id).delete(); return C.send(chat, '⚠️ Bu tovar endi kassada yo\'q (arxivga olingan bo\'lishi mumkin). Qaytadan: /surat', C.adminKb);
  }
  await S(id).set({ step: 'find', ts: Date.now() });
  return C.send(chat, `✅ <b>Rasm qo'yildi!</b>\n📦 «<b>${C.esc(p.name || '—')}</b>»\n\nKeyingi tovarning <b>shtrix-kodini</b> yoki <b>nomini</b> yuboring. Tugatgan bo'lsangiz — «✅ Tayyor».`, ik([srDoneRow]));
}

// Xabarni shu oqim qabul qilsa — true.
export async function srMessage(m, reserved) {
  const chat = m.chat.id, text = (m.text || '').trim(), id = m.from.id;
  const s = await S(id).get();
  if (!s.exists) return false;
  if (Date.now() - (s.data().ts || 0) > SR_MS) { await S(id).delete(); return false; }   // unutib qoldirilgan oqim keyingi rasmlarni egallamasin
  if (text === '/bekor') { await S(id).delete(); await C.send(chat, '❌ Rasm qo\'yish bekor qilindi.', C.adminKb); return true; }
  if (text && (reserved.has(text) || text.startsWith('/'))) return false;
  const d = s.data(), fid = photoIdOf(m);
  if (!fid && !text) { await C.send(chat, 'Rasm yoki matn yuboring.', ik([srCancelRow])); return true; }
  if (fid && d.step !== 'find') { await srPhoto(chat, id, d, fid); return true; }
  await findProduct(chat, id, fid, text, SR); return true;
}

export async function srCallback(q) {
  const data = q.data || '', from = q.from, chat = q.message && q.message.chat.id, id = from.id;
  C.tg('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  if (!chat) return;
  if (q.message) C.tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
  if (data === 'sr:cancel') { await S(id).delete(); return C.send(chat, '❌ Bekor qilindi.', C.adminKb); }
  if (data === 'sr:done') { await S(id).delete(); return C.send(chat, '👌 Tayyor.', C.adminKb); }
  // «Yangi tovar» oqimida bor tovar chiqqanda: sr:to — suratini so'raydi, sr:tw — tayyorlangan rasmni shu tovarga taklif qiladi.
  if (data.startsWith('sr:to:') || data.startsWith('sr:tw:')) {
    const pid = data.slice(6), p = (await productsLite()).find(x => x.id === pid), nd = await draft(id);
    await D(id).delete(); aiJobs.delete(id); await K(id).delete();
    if (!p) return C.send(chat, '⚠️ Bu tovar endi kassada yo\'q (arxivga olingan bo\'lishi mumkin).', C.adminKb);
    const useOrig = nd && (nd.useOrig || !nd.imgClean), url = data.startsWith('sr:tw:') && nd && (useOrig ? nd.imgOrig : nd.imgClean);
    if (!url) return srPick(chat, id, p);
    const jpg = Buffer.from(url.split(',')[1] || '', 'base64'), small = await srSmall(jpg);
    await S(id).set({ step: 'ok', pid, name: p.name || '', imgOrig: useOrig ? small : null, imgClean: useOrig ? null : small, ts: Date.now() });
    const cap = `📦 «<b>${C.esc(p.name || '—')}</b>»\nShu rasm qo'yilsinmi?`;
    const kb = ik([[{ text: '✅ Shu rasmni qo\'yish', callback_data: useOrig ? 'sr:orig' : 'sr:ok' }], [{ text: '📷 Qayta suratga olish', callback_data: 'sr:retake' }], srCancelRow]);
    const pv = useOrig ? nd.pvOrig : nd.pvClean;
    return pv ? sendPhoto(chat, pv, cap, kb) : C.send(chat, cap, kb);
  }
  const s = await S(id).get(), d = s.exists ? s.data() : null;
  if (!d) return C.send(chat, 'Bu oyna eskirgan. Qaytadan: /surat');
  if (data.startsWith('sr:p:') && d.step === 'find') {
    const pid = (d.opts || [])[+data.split(':')[2]];
    const p = pid && (await productsLite()).find(x => x.id === pid);
    return p ? srPick(chat, id, p) : C.send(chat, '⚠️ Tovar topilmadi. Nomini qayta yozing.', ik([srCancelRow]));
  }
  if (data === 'sr:retake' && d.pid) { await S(id).set({ step: 'photo', pid: d.pid, name: d.name || '', ts: Date.now() }); return C.send(chat, '📷 Yangi suratni yuboring.', ik([srCancelRow])); }
  if ((data === 'sr:ok' || data === 'sr:orig') && d.step === 'ok') return srSave(chat, id, d, data === 'sr:orig');
}
