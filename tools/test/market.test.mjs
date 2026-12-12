// Marketpleys integratsiyasi: hisob-kitob va so'rovlar shakli (haqiqiy API'ga ulanmaydi).
import test from 'node:test';
import assert from 'node:assert/strict';
import { stockByBarcode, sendable, marketPrice, uzumPlan, yandexPlan, syncUzum, syncYandex, UZUM_API, YM_API } from '../../bot/market.js';

const products = [
  { name: 'Shampun', barcode: '4780001', barcodes: ['111'], qty: 5, price: 46000 },
  { name: 'Krem', barcode: '4780002', qty: 1, price: 75500 },
  { name: 'Eski', barcode: '4780003', qty: 9, price: 1000, archived: true },
  { name: 'Minus', barcode: '4780004', qty: -2, price: 8000 },
  { name: 'Kodsiz', qty: 3, price: 5000 },
];

test("qoldiq: zaxira ayiriladi, manfiy bo'lmaydi", () => {
  assert.equal(sendable(5, 1), 4);
  assert.equal(sendable(1, 1), 0);
  assert.equal(sendable(-2, 0), 0);
  assert.equal(sendable(3.7, 0), 3);
});

test("narx: ustama foiz va 100 so'mga yaxlitlash", () => {
  assert.equal(marketPrice(46000, 0), 46000);
  assert.equal(marketPrice(46000, 15), 52900);
  assert.equal(marketPrice(75550, 0), 75600);
});

test("shtrix-kod bo'yicha xarita: arxivdagilar va kodsizlar kirmaydi, qo'shimcha kodlar ham", () => {
  const m = stockByBarcode(products);
  assert.equal(m.get('111').qty, 5);
  assert.ok(!m.has('4780003'));
  assert.equal(m.size, 4);
});

test("Uzum: faqat o'zgarganlari, boshqa maydonlar o'zgarishsiz qaytadi", () => {
  const rows = [
    { skuId: 10, barcode: '4780001', amount: 9, fbsLinked: true },
    { skuId: 11, barcode: '4780002', amount: 0 },        // 1 - zaxira 1 = 0: o'zgarmaydi
    { skuId: 12, barcode: '999', amount: 3 },            // kassada yo'q
  ];
  const { change, missing } = uzumPlan(rows, stockByBarcode(products), 1);
  assert.deepEqual(change, [{ skuId: 10, barcode: '4780001', amount: 4, fbsLinked: true }]);
  assert.deepEqual(missing, ['999']);
});

test("Uzum: o'qish kursor bilan, yozish POST /v2/fbs/sku/stocks, token Bearer'siz", async () => {
  const calls = [];
  const fetchFn = async (url, opt = {}) => {
    calls.push({ url, opt });
    const body = opt.method === 'POST' ? {} : { payload: [{ skuId: 10, barcode: '4780001', amount: 0 }] };
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
  const r = await syncUzum({ token: 'TOK', reserve: 0 }, products, { fetchFn });
  assert.equal(calls[0].url, `${UZUM_API}/v3/fbs/sku/stocks?size=100&skuIdFrom=0`);
  assert.equal(calls[0].opt.headers.Authorization, 'TOK');
  assert.equal(calls[1].url, `${UZUM_API}/v2/fbs/sku/stocks`);
  assert.deepEqual(JSON.parse(calls[1].opt.body), { skuAmountList: [{ skuId: 10, barcode: '4780001', amount: 5 }] });
  assert.deepEqual(r, { total: 1, sent: 1, notFound: 0, sample: [] });
});

test("Yandex: qoldiq va narx so'rovlari (UZS), xato bo'lsa aniq xabar", async () => {
  const { stocks, prices } = yandexPlan(products, { warehouseId: 77, reserve: 1, prices: true, markup: 10 });
  assert.equal(stocks.length, 3);
  assert.deepEqual(stocks.map(x => [x.sku, x.count, x.partnerWarehouseId]), [['4780001', 4, 77], ['4780002', 0, 77], ['4780004', 0, 77]]);
  assert.deepEqual(prices[0], { offerId: '4780001', price: { value: 50600, currencyId: 'UZS' } });

  const calls = [];
  const ok = async (url, opt) => { calls.push({ url, opt }); return { ok: true, status: 200, text: async () => '{"status":"OK"}' }; };
  await syncYandex({ token: 'K', businessId: 5, warehouseId: 77, prices: true }, products, { fetchFn: ok });
  assert.equal(calls[0].url, `${YM_API}/v3/businesses/5/offers/stocks/update`);
  assert.equal(calls[0].opt.headers['Api-Key'], 'K');
  assert.equal(calls[1].url, `${YM_API}/v2/businesses/5/offer-prices/updates`);

  const bad = async () => ({ ok: false, status: 403, text: async () => '{"errors":[{"code":"FORBIDDEN","message":"no access"}]}' });
  await assert.rejects(syncYandex({ token: 'K', businessId: 5, warehouseId: 77 }, products, { fetchFn: bad }), /403 no access/);
  await assert.rejects(syncYandex({ token: 'K' }, products, { fetchFn: ok }), /businessId/);
});
