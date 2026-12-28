// Tovar rasmi uchun Gemini yordamchilari:
//   1) objectMask — rasmda faqat tovarning o'zini ajratadi (qo'l, barmoq, odam, fon kirmaydi). Tovar piksellari
//      o'zgarmaydi: Gemini faqat «qaysi joy tovar» degan niqob beradi, rasm esa asl suratdan kesiladi.
//   2) background — tovarga mos, bo'sh (tovarsiz, yozuvsiz) bezakli fon rasmi. Tovar bu fonga keyin qo'yiladi,
//      shuning uchun qadoq, yozuv va rang AI tomonidan qayta chizilmaydi.
// Narx (Gemini API, 2026-12): niqob — matn modeli, bir rasmga taxminan $0.001; fon — rasm modeli, bir rasmga ~$0.034–0.045
// (rasm modellarining bepul limiti yo'q). Fon yaratilmasa (kalit bepul, model yo'q, xato) — oddiy chiroyli gradient fon.
// sharp faqat niqob yasalganda (rasm jarayonida) yuklanadi — server xotirasini band qilmasin.

const API = 'https://generativelanguage.googleapis.com/v1beta';

// ---------- Model tanlash ----------
let listP = null;
async function modelNames(key) {
  if (listP) return listP;
  listP = (async () => {
    const j = await (await fetch(`${API}/models?pageSize=300&key=${encodeURIComponent(key)}`)).json();
    return (j.models || []).filter(m => (m.supportedGenerationMethods || []).includes('generateContent')).map(m => m.name.replace(/^models\//, ''));
  })();
  listP.catch(() => { listP = null; });
  return listP;
}
const ver = n => parseFloat((String(n).match(/gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1]) || 0;

/** Niqob uchun: eng yangi oddiy «gemini-X-flash» (lite emas — chegarani aniqroq topadi). */
export function pickMaskModel(names) {
  const ok = (names || []).filter(n => /^gemini-[\d.]+-flash(-\d+)?$/.test(n)).sort((a, b) => ver(b) - ver(a));
  return ok[0] || 'gemini-2.5-flash';
}
/** Fon uchun: rasm chiqaradigan eng arzon «flash … image» modeli (pro emas). Yo'q bo'lsa — ''. */
export function pickImageModel(names) {
  const img = (names || []).filter(n => /^gemini-.*flash.*image/.test(n) && !/pro|edit|tts/.test(n));
  const rank = n => (/lite/.test(n) ? 100 : 0) + ver(n) - (/preview/.test(n) ? 0.05 : 0);
  return img.sort((a, b) => rank(b) - rank(a))[0] || '';
}
const thinkingOff = m => (/^gemini-2\./.test(m) ? { thinkingConfig: { thinkingBudget: 0 } } : { thinkingConfig: { thinkingLevel: 'minimal' } });

async function generate(key, model, body, ms = 40e3) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(`${API}/models/${model}:generateContent`, {
      method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`${model} ${r.status} ${(j.error && j.error.message) || ''}`.trim());
    return j;
  } finally { clearTimeout(t); }
}
const partsOf = j => ((((j && j.candidates) || [])[0] || {}).content || { parts: [] }).parts || [];

// ---------- 1) Niqob: faqat tovar ----------
export const MASK_PROMPT = `Give the segmentation mask for the single retail product in this photo (the bottle, jar, tube, box or package itself, including its cap and label).
Do NOT include hands, fingers, arms, people, the table, shelves, other objects or the background — exclude any hand that holds the product.
Output a JSON list with exactly one entry with the keys "box_2d", "mask" and "label".`;

/** Gemini javobidagi JSON ro'yxatni ajratadi (```json …``` ichida bo'lsa ham). */
export function parseSeg(text) {
  let s = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  const a = s.indexOf('['), b = s.lastIndexOf(']');
  if (a >= 0 && b > a) s = s.slice(a, b + 1);
  try { const v = JSON.parse(s); return (Array.isArray(v) ? v : [v]).filter(x => x && Array.isArray(x.box_2d) && x.box_2d.length === 4); }
  catch { return []; }
}
// «hand cream», «hand soap» — tovar, qo'l emas.
const isHand = l => /\b(hands?|fingers?|arms?|palms?|person|people|qo'l|barmoq)\b/i.test(l) && !/\b(cream|lotion|soap|wash|gel|sanitizer|balm|serum|mask|krem|sovun|loson)\b/i.test(l);
/** Eng katta, qo'l bo'lmagan bo'lak. */
export function pickItem(items) {
  const area = x => Math.max(0, x.box_2d[2] - x.box_2d[0]) * Math.max(0, x.box_2d[3] - x.box_2d[1]);
  return (items || []).filter(x => !isHand(String(x.label || '')) && area(x) > 0).sort((a, b) => area(b) - area(a))[0] || null;
}
/** box_2d [y0,x0,y1,x1] (0..1000) → piksel. */
export function boxPx(box, W, H) {
  const [y0, x0, y1, x1] = box.map(Number);
  const L = Math.max(0, Math.floor(x0 / 1000 * W)), T = Math.max(0, Math.floor(y0 / 1000 * H));
  const R = Math.min(W, Math.ceil(x1 / 1000 * W)), B = Math.min(H, Math.ceil(y1 / 1000 * H));
  return { left: L, top: T, width: Math.max(1, R - L), height: Math.max(1, B - T) };
}
/**
 * Ko'pburchak niqob nuqtalari ([x,y], 0..1000) → piksel. Hujjatda «bounding box ichida» deyilgan, lekin qaysi
 * o'lchamga nisbatan ekani aniq emas: nuqtalar butun rasmga nisbatan olinganda hammasi box ichiga tushsa — shunday,
 * aks holda box'ga nisbatan deb olinadi.
 */
export function polyPx(poly, box, W, H) {
  const pts = (poly || []).filter(p => Array.isArray(p) && p.length >= 2).map(p => [Number(p[0]), Number(p[1])]);
  const bx = boxPx(box, W, H), tol = 0.02 * Math.max(W, H);
  const asImage = pts.map(([x, y]) => [x / 1000 * W, y / 1000 * H]);
  const inside = asImage.every(([x, y]) => x >= bx.left - tol && x <= bx.left + bx.width + tol && y >= bx.top - tol && y <= bx.top + bx.height + tol);
  return inside ? asImage : pts.map(([x, y]) => [bx.left + x / 1000 * bx.width, bx.top + y / 1000 * bx.height]);
}

/** Bitta bo'lakdan W×H bir kanalli niqob (0/255), biroz kengaytirilgan (u2net chetlari qirqilmasin). */
export async function itemMask(item, W, H) {
  const { default: sharp } = await import('sharp');
  const bx = boxPx(item.box_2d, W, H);
  let layer;
  if (typeof item.mask === 'string' && /^data:image\/png;base64,/.test(item.mask)) {
    const png = Buffer.from(item.mask.split(',')[1], 'base64');
    const inBox = await sharp(png).resize(bx.width, bx.height, { fit: 'fill' }).extractChannel(0).threshold(127).toColourspace('b-w').png().toBuffer();
    layer = { input: inBox, left: bx.left, top: bx.top };
  } else if (Array.isArray(item.mask) && item.mask.length >= 3) {
    const pts = polyPx(item.mask, item.box_2d, W, H).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    layer = { input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><polygon points="${pts}" fill="#fff"/></svg>`), left: 0, top: 0 };
  } else {
    // Niqob yo'q — faqat quti: qutidan tashqaridagi qo'l baribir kesiladi.
    layer = { input: await sharp({ create: { width: bx.width, height: bx.height, channels: 3, background: '#fff' } }).png().toBuffer(), left: bx.left, top: bx.top };
  }
  const grow = Math.max(2, Math.round(Math.max(W, H) * 0.012));
  const flat = await sharp({ create: { width: W, height: H, channels: 3, background: '#000' } }).composite([layer]).extractChannel(0).raw().toBuffer();
  // Biroz kengaytirish: xiralashtirib, past chegara bilan qayta oq-qora (alohida bosqich — sharp'da blur/threshold tartibi qat'iy).
  const soft = await sharp(flat, { raw: { width: W, height: H, channels: 1 } }).blur(grow).extractChannel(0).raw().toBuffer();
  for (let i = 0; i < soft.length; i++) soft[i] = soft[i] > 24 ? 255 : 0;
  return soft;
}

/** Rasmdagi tovar niqobi (W×H, 0/255) yoki null. jpg — cleanPhoto bilan bir xil yo'naltirilgan, W×H o'lchamdagi rasm. */
export async function objectMask(jpg, W, H, key) {
  if (!key) return null;
  const model = pickMaskModel(await modelNames(key).catch(() => []));
  const body = cfg => ({ contents: [{ parts: [{ inline_data: { mime_type: 'image/jpeg', data: jpg.toString('base64') } }, { text: MASK_PROMPT }] }],
    generationConfig: { temperature: 0.1, responseMimeType: 'application/json', ...cfg } });
  let j;
  try { j = await generate(key, model, body(thinkingOff(model))); }
  catch (e) { j = await generate(key, model, body({})); }      // thinking sozlamasini qabul qilmasa — sozlamasiz
  const item = pickItem(parseSeg(partsOf(j).map(p => p.text || '').join('')));
  return item ? itemMask(item, W, H) : null;
}

// ---------- 2) Bezakli fon ----------
export function bgPrompt(name, cat) {
  return `Create a square, high-quality studio product-photography BACKGROUND for an online shop listing of this product: "${String(name || '').slice(0, 100)}"${cat ? ` (category: ${String(cat).slice(0, 40)})` : ''}.
The background must be EMPTY: no product, no bottle, no package, no hands, no people, no text, no letters, no logos, no watermark.
Style: soft, clean and premium; gentle light; a few tasteful props or natural elements that suit the product (for example ingredients, petals, leaves, water drops, silk, stones), placed only near the edges and corners.
Keep the centre and the lower middle area plain and uncluttered with a soft surface, because the real product photo will be placed there. Leave the bottom fifth calm and evenly lit for a caption.`;
}
/** Tovarga mos fon (Buffer) yoki null. */
export async function background(key, { name, cat } = {}) {
  if (!key) return null;
  const model = pickImageModel(await modelNames(key).catch(() => []));
  if (!model) return null;
  const j = await generate(key, model, {
    contents: [{ parts: [{ text: bgPrompt(name, cat) }] }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: '1:1' } },
  }, 60e3);
  const img = partsOf(j).find(p => (p.inlineData || p.inline_data) && /^image\//.test((p.inlineData || p.inline_data).mimeType || (p.inlineData || p.inline_data).mime_type || ''));
  return img ? Buffer.from((img.inlineData || img.inline_data).data, 'base64') : null;
}

// ---------- Yozuv ----------
/** AI yoki rahbar bergan qisqa afzalliklar: 3 qatorgacha, har biri 38 belgigacha, ortiqcha belgilarsiz. */
export function cleanLines(v) {
  const a = Array.isArray(v) ? v : String(v || '').split(/\n|•|;/);
  return a.map(s => String(s || '').replace(/[<>&"\\]/g, '').replace(/\s+/g, ' ').replace(/^[-–•*\s]+/, '').trim())
    .filter(s => s && s !== '-').map(s => (s.length > 38 ? s.slice(0, 37).replace(/\s+\S*$/, '') + '…' : s)).slice(0, 3);
}
