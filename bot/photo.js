// Tovar rasmi: orqa fonni kesish (kassadagi bilan bir xil u2netp modeli), shtrix-kodni o'qish.
// Model kassa saytidan bir marta yuklab olinadi va vaqtinchalik papkada saqlanadi (repo'da ikki marta saqlamaslik uchun).
// Diqqat: bu fayl faqat rasm jarayonida (photoworker.js) yuklanadi; server photoproc.js orqali chaqiradi.
import sharp from 'sharp';
import * as ort from 'onnxruntime-web';
import { readBarcodes, prepareZXingModule } from 'zxing-wasm/reader';
import { readFileSync } from 'node:fs';
import { readFile, writeFile, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

// Shtrix-kod o'quvchi wasm'ni internetdan emas, o'zimizdagi node_modules'dan oladi.
try {
  const req = createRequire(import.meta.url);
  prepareZXingModule({ overrides: { wasmBinary: readFileSync(req.resolve('zxing-wasm/reader/zxing_reader.wasm')) } });
} catch (e) { console.error('zxing wasm', e.message); }

ort.env.wasm.numThreads = 1;

// Rasm jarayoni har ochilganda modelni internetdan qayta yuklamasin: birinchi yuklangani vaqtinchalik papkada turadi.
const SEG_FILE = join(tmpdir(), 'eco-kassa-u2netp.onnx');
const segSession = buf => ort.InferenceSession.create(new Uint8Array(buf), { executionProviders: ['wasm'] });
let segP = null;
export function segModel(baseUrl) {
  if (segP) return segP;
  segP = (async () => {
    const saved = await readFile(SEG_FILE).catch(() => null);
    if (saved) try { return await segSession(saved); } catch (e) { console.error('model fayli buzuq, qayta yuklanadi', e.message); await rm(SEG_FILE, { force: true }).catch(() => {}); }
    const r = await fetch(new URL('ai/u2netp.onnx', baseUrl).href);
    if (!r.ok) throw new Error('model yuklanmadi: HTTP ' + r.status);
    const buf = Buffer.from(await r.arrayBuffer()), s = await segSession(buf);
    const part = `${SEG_FILE}.${process.pid}`;
    await writeFile(part, buf).then(() => rename(part, SEG_FILE)).catch(e => console.error('model saqlanmadi', e.message));
    return s;
  })();
  segP.catch(() => { segP = null; });
  return segP;
}

// Kassadagi shrinkImage bilan bir xil: kvadrat ichida max 400px, webp, data URL 60 000 belgidan oshmasin.
export async function toDataUrl(input, max = 400) {
  const base = sharp(input).resize(max, max, { fit: 'inside', withoutEnlargement: true });
  for (let q = 80; q >= 35; q -= 10) {
    const b = await base.clone().webp({ quality: q }).toBuffer();
    const url = 'data:image/webp;base64,' + b.toString('base64');
    if (url.length <= 6e4 || q <= 35) return url;
  }
}

// Asl rasm, fonsiz emas: oq kvadratga joylanadi (fon kesish yoqmasa).
export async function squareOriginal(input, bg = '#ffffff', Z = 640) {
  const img = await sharp(input).rotate().resize(Z, Z, { fit: 'contain', background: bg }).flatten({ background: bg }).jpeg({ quality: 90 }).toBuffer();
  return img;
}

// Orqa fonni kesib, mahsulotni oq (yoki bg) fonda markazga qo'yadi, yengil soya bilan. JPEG Buffer qaytaradi.
// objMask (ixtiyoriy): async (jpg, W, H) => W×H niqob (0/255) yoki null — faqat tovar turgan joy (Gemini).
// U2net mahsulotni ushlab turgan qo'lni ham «mahsulot» deb oladi; ikkala niqobning kesishmasi qo'lni olib tashlaydi.
// Natija: { jpg, cover, cut (tovarning shaffof PNG'i, fon uchun), handOff (qo'l/ortiqcha qism olib tashlandimi) }.
export async function cleanPhoto(input, { baseUrl, bg = '#ffffff', size = 640, objMask } = {}) {
  const src = sharp(input).rotate();
  const meta = await src.clone().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).toBuffer({ resolveWithObject: true });
  const W = meta.info.width, H = meta.info.height;
  const baseRgba = await sharp(meta.data).ensureAlpha().raw().toBuffer();

  const S = 320, N = S * S;
  const px = await sharp(meta.data).removeAlpha().resize(S, S, { fit: 'fill' }).raw().toBuffer();
  let mx = 1;
  for (let i = 0; i < N * 3; i++) if (px[i] > mx) mx = px[i];
  const f = new Float32Array(3 * N), mean = [0.485, 0.456, 0.406], sd = [0.229, 0.224, 0.225];
  for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) f[c * N + i] = (px[i * 3 + c] / mx - mean[c]) / sd[c];

  const s = await segModel(baseUrl);
  const r = await s.run({ [s.inputNames[0]]: new ort.Tensor('float32', f, [1, 3, S, S]) });
  const out = r[s.outputNames[0]].data;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < N; i++) { if (out[i] < lo) lo = out[i]; if (out[i] > hi) hi = out[i]; }
  const m = Buffer.alloc(N);
  for (let i = 0; i < N; i++) {
    let a = (out[i] - lo) / (hi - lo || 1);
    a = Math.min(1, Math.max(0, (a - 0.06) / 0.88));
    m[i] = Math.round(a * 255);
  }
  const mask = await sharp(m, { raw: { width: S, height: S, channels: 1 } }).resize(W, H, { fit: 'fill' }).extractChannel(0).raw().toBuffer();
  let handOff = false;
  if (objMask) {
    let om = null;
    try { om = await objMask(await sharp(meta.data).jpeg({ quality: 88 }).toBuffer(), W, H); } catch (e) { console.error('obj mask', e.message); }
    if (om && om.length === W * H) {
      let before = 0, after = 0;
      for (let i = 0; i < W * H; i++) { if (mask[i] > 40) before++; if (om[i] < 128) mask[i] = 0; if (mask[i] > 40) after++; }
      // Gemini niqobi u2net'ning deyarli hammasini kesib tashlasa — ishonmaymiz (noto'g'ri narsani tanlagan).
      if (after < before * 0.25) { console.error('obj mask: juda kichik, e\'tiborsiz'); return cleanPhoto(input, { baseUrl, bg, size }); }
      handOff = after < before * 0.97;
    }
  }

  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = mask[y * W + x];
    baseRgba[(y * W + x) * 4 + 3] = a;
    if (a > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) throw new Error('empty');
  const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
  // Kesilgan narsa deyarli butun kadr bo'lsa — model mahsulotni ajrata olmagan.
  const cover = (bw * bh) / (W * H);

  const pad = Math.round(size * 0.08), sc = Math.min((size - 2 * pad) / bw, (size - 2 * pad) / bh);
  const dw = Math.max(1, Math.round(bw * sc)), dh = Math.max(1, Math.round(bh * sc));
  const cut = await sharp(baseRgba, { raw: { width: W, height: H, channels: 4 } })
    .extract({ left: x0, top: y0, width: bw, height: bh })
    .resize(dw, dh, { fit: 'fill' })
    .modulate({ brightness: 1.04, saturation: 1.06 })
    .linear([1.05, 1.05, 1.05, 1], [-6.4, -6.4, -6.4, 0])
    .sharpen({ sigma: 0.8, m1: 0.6, m2: 1.2 })   // ozgina tiniqlik: yozuvlar aniqroq o'qilsin
    .png().toBuffer();
  // Soya: mahsulot shaklining xira, pastga surilgan qora nusxasi (16%).
  const alpha = await sharp(cut).extractChannel(3).raw().toBuffer();
  const shadow = await sharp({ create: { width: dw, height: dh, channels: 3, background: '#000' } })
    .joinChannel(await sharp(alpha, { raw: { width: dw, height: dh, channels: 1 } }).linear(0.16, 0).extractChannel(0).raw().toBuffer(), { raw: { width: dw, height: dh, channels: 1 } })
    .png().toBuffer();
  const blur = Math.max(0.3, size * 0.03 / 2);
  const shadowPad = Math.ceil(blur * 3);
  const shadowBlur = await sharp(shadow).extend({ top: shadowPad, bottom: shadowPad, left: shadowPad, right: shadowPad, background: { r: 0, g: 0, b: 0, alpha: 0 } }).blur(blur).png().toBuffer();
  const left = Math.round((size - dw) / 2), top = Math.round((size - dh) / 2);
  const jpg = await sharp({ create: { width: size, height: size, channels: 3, background: bg } })
    .composite([
      { input: shadowBlur, left: left - shadowPad, top: top - shadowPad + Math.round(size * 0.012) },
      { input: cut, left, top },
    ])
    .jpeg({ quality: 90 }).toBuffer();
  return { jpg, cover, cut, handOff };
}

// ---------- Bezakli rasm: fon + tovar + qisqa yozuv ----------
const FONT = new URL('./assets/GolosText.ttf', import.meta.url).pathname;
const hex = c => '#' + [c.r, c.g, c.b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const mix = (c, t, k) => ({ r: c.r + (t.r - c.r) * k, g: c.g + (t.g - c.g) * k, b: c.b + (t.b - c.b) * k });
const W8 = { r: 255, g: 255, b: 255 };

/** Tovarning yorqin (urg'u) rangi: eng to'yingan piksellar o'rtachasi; tovar oq/kulrang bo'lsa — yumshoq yashil. */
export async function accentColor(cut) {
  const SAGE = { r: 143, g: 178, b: 160 };
  try {
    const { data } = await sharp(cut).resize(48, 48, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const px = [];
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const sat = mx ? (mx - mn) / mx : 0;
      px.push({ r, g, b, sat, score: sat * (0.4 + mx / 255) });
    }
    if (!px.length) return SAGE;
    px.sort((a, b) => b.score - a.score);
    const top = px.slice(0, Math.max(1, Math.round(px.length * 0.15)));
    const avg = k => top.reduce((s, p) => s + p[k], 0) / top.length;
    return avg('sat') < 0.18 ? SAGE : { r: avg('r'), g: avg('g'), b: avg('b') };
  } catch (e) { return SAGE; }
}

/** AI fon bo'lmasa: tovarning urg'u rangidan yumshoq, och gradient va bir-ikki xira doira. */
export async function gradientBg(cut, size = 640) {
  const acc = await accentColor(cut);
  const a = hex(mix(acc, W8, 0.9)), b = hex(mix(acc, W8, 0.74)), c = hex(mix(acc, W8, 0.5));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>
<radialGradient id="l" cx="0.5" cy="0.42" r="0.55"><stop offset="0" stop-color="#ffffff" stop-opacity="0.75"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></radialGradient></defs>
<rect width="100%" height="100%" fill="url(#g)"/>
<circle cx="${size * 0.88}" cy="${size * 0.12}" r="${size * 0.22}" fill="${c}" fill-opacity="0.22"/>
<circle cx="${size * 0.08}" cy="${size * 0.78}" r="${size * 0.16}" fill="${c}" fill-opacity="0.18"/>
<rect width="100%" height="100%" fill="url(#l)"/></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Tovarni fonga qo'yadi va pastiga qisqa yozuv (1–3 qator) chiqaradi. Tovar piksellari o'zgarmaydi.
 * cut — cleanPhoto().cut; bg — fon rasmi (Buffer) yoki null (gradient); lines — ['Qo\'lni yumshatadi', …].
 */
export async function designPhoto(cut, { bg = null, lines = [], size = 640 } = {}) {
  const back = await sharp(bg || await gradientBg(cut, size)).rotate().resize(size, size, { fit: 'cover' })
    .modulate({ saturation: 1.04 }).sharpen({ sigma: 0.6 }).removeAlpha().png().toBuffer();
  const fs = Math.round(size * 0.038), lh = Math.round(fs * 1.35);
  const panelW = Math.round(size * 0.88), panelH = Math.round(lh * lines.length + fs * 1.1), gap = Math.round(size * 0.035);
  const capH = lines.length ? panelH + gap * 2 : 0;
  const box = { w: Math.round(size * 0.8), h: size - capH - Math.round(size * 0.08) };
  const m = await sharp(cut).metadata();
  const sc = Math.min(box.w / m.width, box.h / m.height);
  const dw = Math.max(1, Math.round(m.width * sc)), dh = Math.max(1, Math.round(m.height * sc));
  const prod = await sharp(cut).resize(dw, dh, { fit: 'fill' }).png().toBuffer();
  const alpha = await sharp(prod).extractChannel(3).raw().toBuffer();
  const shadow = await sharp({ create: { width: dw, height: dh, channels: 3, background: '#000' } })
    .joinChannel(await sharp(alpha, { raw: { width: dw, height: dh, channels: 1 } }).linear(0.22, 0).extractChannel(0).raw().toBuffer(), { raw: { width: dw, height: dh, channels: 1 } })
    .png().toBuffer();
  const blur = size * 0.018, pad = Math.ceil(blur * 3);
  const shadowBlur = await sharp(shadow).extend({ top: pad, bottom: pad, left: pad, right: pad, background: { r: 0, g: 0, b: 0, alpha: 0 } }).blur(blur).png().toBuffer();
  const top = Math.round(size * 0.04 + (box.h - dh) / 2), left = Math.round((size - dw) / 2);
  const layers = [
    { input: shadowBlur, left: left - pad + Math.round(size * 0.012), top: top - pad + Math.round(size * 0.018) },
    { input: prod, left, top },
  ];
  if (lines.length) {
    const panel = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${panelW}" height="${panelH}"><rect width="100%" height="100%" rx="${Math.round(fs * 0.9)}" fill="#ffffff" fill-opacity="0.86"/></svg>`);
    const px = Math.round((size - panelW) / 2), py = size - panelH - gap;
    layers.push({ input: panel, left: px, top: py });
    const esc = t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const markup = lines.map(t => `<span foreground="#2b3a2f">• ${esc(t)}</span>`).join('\n');
    const txt = await sharp({ text: { text: markup, font: `Golos Text Medium ${Math.round(fs * 0.75)}`, fontfile: FONT, rgba: true, width: panelW - fs * 2, align: 'centre', spacing: Math.round(lh - fs), dpi: 96 } }).png().toBuffer();
    const tm = await sharp(txt).metadata();
    layers.push({ input: txt, left: px + Math.max(0, Math.round((panelW - tm.width) / 2)), top: py + Math.max(0, Math.round((panelH - tm.height) / 2)) });
  }
  return sharp(back).composite(layers).jpeg({ quality: 90 }).toBuffer();
}

// Rasmdagi shtrix-kod(lar)ni o'qiydi. Topilmasa — bo'sh massiv.
export async function readCodes(input) {
  const tries = [];
  const base = sharp(input).rotate();
  tries.push(await base.clone().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).png().toBuffer());
  tries.push(await base.clone().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).grayscale().normalize().png().toBuffer());
  for (const b of tries) {
    const res = await readBarcodes(new Blob([b], { type: 'image/png' }), { tryHarder: true, maxNumberOfSymbols: 3, formats: ['EAN-13', 'EAN-8', 'UPC-A', 'UPC-E', 'Code128', 'Code39', 'ITF', 'QRCode', 'DataMatrix'] }).catch(() => []);
    const codes = [...new Set(res.filter(x => x.isValid && x.text).map(x => x.text.trim()))].filter(c => /^[0-9A-Za-z\-.]{4,40}$/.test(c));
    if (codes.length) return codes;
  }
  return [];
}

export { eanCheck, eanValid } from './ean.js';
