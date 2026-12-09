// Tovar rasmi: orqa fonni kesish (kassadagi bilan bir xil u2netp modeli), shtrix-kodni o'qish.
// Model kassa saytidan bir marta yuklab olinadi va xotirada saqlanadi (repo'da ikki marta saqlamaslik uchun).
import sharp from 'sharp';
import * as ort from 'onnxruntime-web';
import { readBarcodes, prepareZXingModule } from 'zxing-wasm/reader';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

// Shtrix-kod o'quvchi wasm'ni internetdan emas, o'zimizdagi node_modules'dan oladi.
try {
  const req = createRequire(import.meta.url);
  prepareZXingModule({ overrides: { wasmBinary: readFileSync(req.resolve('zxing-wasm/reader/zxing_reader.wasm')) } });
} catch (e) { console.error('zxing wasm', e.message); }

ort.env.wasm.numThreads = 1;

let segP = null;
export function segModel(baseUrl) {
  if (segP) return segP;
  segP = (async () => {
    const r = await fetch(new URL('ai/u2netp.onnx', baseUrl).href);
    if (!r.ok) throw new Error('model yuklanmadi: HTTP ' + r.status);
    const buf = new Uint8Array(await r.arrayBuffer());
    return ort.InferenceSession.create(buf, { executionProviders: ['wasm'] });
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
export async function cleanPhoto(input, { baseUrl, bg = '#ffffff', size = 640 } = {}) {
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
  return { jpg, cover };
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

export function eanCheck(d12) {
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1);
  return String((10 - (s % 10)) % 10);
}
export function eanValid(c) {
  c = String(c || '');
  if (/^\d{13}$/.test(c)) return eanCheck(c.slice(0, 12)) === c[12];
  if (/^\d{8}$/.test(c)) { let s = 0; for (let i = 0; i < 7; i++) s += Number(c[i]) * (i % 2 ? 1 : 3); return String((10 - (s % 10)) % 10) === c[7]; }
  return false;
}
