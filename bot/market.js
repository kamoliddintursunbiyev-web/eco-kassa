// Marketpleys integratsiyasi: Uzum Market va Yandex Market (har do'kon o'z kalitlari bilan).
// Kassadagi qoldiq (va xohlasa narx) marketpleysga yuboriladi. Tovarlar shtrix-kod bo'yicha bog'lanadi.
//
// Kalitlar: <do'kon>/private/market (kassa o'qiy olmaydi, faqat server). Holat: <do'kon>/meta/market (kassa ko'radi).
//   private/market = {
//     uzum:   { on, token, reserve },                                  // Seller OpenAPI tokeni (SKU_UPDATE ruxsati)
//     yandex: { on, token, businessId, warehouseId, prices, markup, reserve },  // Partner API Api-Key
//   }
// Hech narsa o'chirilmaydi va marketpleysdagi kartochka yaratilmaydi: faqat bor SKU'larning qoldig'i/narxi yangilanadi.
//
// Rasmiy manbalar:
//   Uzum:   https://api-seller.uzum.uz/api/seller-openapi  — GET /v3/fbs/sku/stocks, POST /v2/fbs/sku/stocks
//   Yandex: https://api.partner.market.yandex.ru — POST /v3/businesses/{id}/offers/stocks/update,
//           POST /v2/businesses/{id}/offer-prices/updates (UZS)

export const UZUM_API = 'https://api-seller.uzum.uz/api/seller-openapi';
export const YM_API = 'https://api.partner.market.yandex.ru';

const clean = s => String(s ?? '').trim();
const int = n => Math.max(0, Math.floor(Number(n) || 0));

/** Kassadagi tovarlardan: shtrix-kod -> { qty, price, name }. Bir tovarning bir nechta kodi bo'lishi mumkin. */
export function stockByBarcode(products) {
  const m = new Map();
  for (const p of products || []) {
    if (!p || p.archived) continue;
    for (const code of [p.barcode, ...(p.barcodes || [])].map(clean).filter(Boolean))
      if (!m.has(code)) m.set(code, { qty: Number(p.qty) || 0, price: Number(p.price) || 0, name: p.name || '' });
  }
  return m;
}

/** Marketpleysga beriladigan son: kassadagi qoldiq minus zaxira, manfiy bo'lmaydi.
    Zaxira — oxirgi donani bir vaqtda do'konda ham, marketpleysda ham sotib qo'ymaslik uchun. */
export const sendable = (qty, reserve) => int((Number(qty) || 0) - int(reserve));

/** Narx: kassadagi narx + ustama foiz, so'mga yaxlitlab (100 so'mgacha). */
export const marketPrice = (price, markup) => Math.round(((Number(price) || 0) * (1 + (Number(markup) || 0) / 100)) / 100) * 100;

// ---------- Uzum ----------
// Uzum qoldiqni o'z SKU ro'yxati bilan qaytaradi; biz o'sha yozuvlarni shtrix-kod bo'yicha topib, faqat sonini
// o'zgartirib qaytarib yuboramiz. Shunda Uzum kutgan boshqa maydonlar (skuId, fbsLinked...) o'zgarmaydi.
const UZ_COUNT_KEYS = ['amount', 'quantity', 'count', 'stock'];
const firstArray = o => {
  if (Array.isArray(o)) return o;
  if (!o || typeof o !== 'object') return null;
  for (const k of ['payload', 'skuAmountList', 'skuStocks', 'items', 'list', 'content', 'data'])
    if (o[k] !== undefined) { const a = firstArray(o[k]); if (a) return a; }
  for (const v of Object.values(o)) if (Array.isArray(v)) return v;
  return null;
};
const uzCountKey = row => UZ_COUNT_KEYS.find(k => typeof row[k] === 'number') || 'amount';
const uzBarcode = row => clean(row.barcode ?? row.skuBarcode ?? row.barCode ?? '');

/** Uzum yozuvlari va kassa qoldig'idan yangilanadigan yozuvlar ro'yxatini tuzadi (sof funksiya, test qilinadi). */
export function uzumPlan(rows, stock, reserve = 0) {
  const change = [], missing = [];
  for (const row of rows || []) {
    const code = uzBarcode(row), have = stock.get(code);
    if (!code || !have) { missing.push(code || String(row.skuId || '?')); continue; }
    const key = uzCountKey(row), want = sendable(have.qty, reserve);
    if (Number(row[key]) !== want) change.push({ ...row, [key]: want });
  }
  return { change, missing };
}

async function call(fetchFn, url, opt) {
  const r = await fetchFn(url, opt);
  const text = await r.text();
  let body = null; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  if (!r.ok) {
    const msg = (body && (body.message || (body.errors && body.errors[0] && (body.errors[0].message || body.errors[0].code)))) || String(text).slice(0, 160);
    const e = new Error(`${r.status} ${msg}`); e.status = r.status; throw e;
  }
  return body;
}

export async function syncUzum(cfg, products, { fetchFn = fetch, dry = false } = {}) {
  const token = clean(cfg.token);
  if (!token) throw new Error("Uzum tokeni kiritilmagan");
  const H = { Authorization: token, 'Content-Type': 'application/json', Accept: 'application/json' };
  const rows = [];
  for (let from = 0, guard = 0; guard < 200; guard++) {          // kursor: skuIdFrom, 100 tadan
    const body = await call(fetchFn, `${UZUM_API}/v3/fbs/sku/stocks?size=100&skuIdFrom=${from}`, { headers: H });
    const page = firstArray(body) || [];
    rows.push(...page);
    if (page.length < 100) break;
    const last = Math.max(...page.map(x => Number(x.skuId) || 0));
    if (!(last >= from)) break;
    from = last + 1;
  }
  const { change, missing } = uzumPlan(rows, stockByBarcode(products), cfg.reserve);
  if (!dry) for (let i = 0; i < change.length; i += 100)
    await call(fetchFn, `${UZUM_API}/v2/fbs/sku/stocks`, { method: 'POST', headers: H, body: JSON.stringify({ skuAmountList: change.slice(i, i + 100) }) });
  return { total: rows.length, sent: change.length, notFound: missing.length, sample: missing.slice(0, 5) };
}

// ---------- Yandex Market ----------
/** Yandex'ga yuboriladigan qoldiq va narxlar (offerId = kassadagi asosiy shtrix-kod). */
export function yandexPlan(products, cfg = {}) {
  const now = new Date().toISOString(), stocks = [], prices = [];
  const wh = Number(cfg.warehouseId) || 0;
  const seen = new Set();
  for (const p of products || []) {
    if (!p || p.archived) continue;
    const offerId = clean(p.ymSku || p.barcode);
    if (!offerId || seen.has(offerId)) continue;
    seen.add(offerId);
    stocks.push({ sku: offerId, partnerWarehouseId: wh, count: sendable(p.qty, cfg.reserve), updatedAt: now });
    const price = marketPrice(p.price, cfg.markup);
    if (cfg.prices && price > 0) prices.push({ offerId, price: { value: price, currencyId: 'UZS' } });
  }
  return { stocks, prices };
}

export async function syncYandex(cfg, products, { fetchFn = fetch, dry = false } = {}) {
  const token = clean(cfg.token), biz = Number(cfg.businessId), wh = Number(cfg.warehouseId);
  if (!token) throw new Error("Yandex Api-Key kiritilmagan");
  if (!(biz > 0) || !(wh > 0)) throw new Error("Yandex businessId va ombor raqami (warehouseId) kerak");
  const H = { 'Api-Key': token, 'Content-Type': 'application/json', Accept: 'application/json' };
  const { stocks, prices } = yandexPlan(products, cfg);
  if (!dry) {
    for (let i = 0; i < stocks.length; i += 2000)
      await call(fetchFn, `${YM_API}/v3/businesses/${biz}/offers/stocks/update`, { method: 'POST', headers: H, body: JSON.stringify({ skuItems: stocks.slice(i, i + 2000) }) });
    for (let i = 0; i < prices.length; i += 500)
      await call(fetchFn, `${YM_API}/v2/businesses/${biz}/offer-prices/updates`, { method: 'POST', headers: H, body: JSON.stringify({ offers: prices.slice(i, i + 500) }) });
  }
  return { sent: stocks.length, prices: prices.length };
}

/** Bitta do'kon uchun bir marta sinxron. db — shu do'kon ichidagi Firestore (scoped). Natija meta/market ga yoziladi.
    Yandex bilinmagan SKU'larni rad etsa, xato xabari holatda ko'rinadi (kartochka Yandex'da bo'lishi shart). */
export async function syncShop(db, { fetchFn = fetch, log = console, live = () => null } = {}) {
  const keyDoc = await db.doc('private/market').get();
  const cfg = keyDoc.exists ? keyDoc.data() : {};
  const on = { uzum: !!(cfg.uzum && cfg.uzum.on), yandex: !!(cfg.yandex && cfg.yandex.on) };
  if (!on.uzum && !on.yandex) return null;
  const L = live();
  const products = L ? [...L.products.values()] : (await db.collection('products').get()).docs.map(d => d.data());
  const status = { ts: Date.now() };
  for (const [name, fn] of [['uzum', syncUzum], ['yandex', syncYandex]]) {
    if (!on[name]) continue;
    try { status[name] = { ok: true, ...(await fn(cfg[name], products, { fetchFn })) }; }
    catch (e) { status[name] = { ok: false, error: String(e.message || e).slice(0, 200) }; log.error(`market ${name}:`, e.message); }
  }
  await db.doc('meta/market').set(status, { merge: false });
  return status;
}
