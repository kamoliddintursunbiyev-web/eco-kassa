// Mijozning ro'yxatdan o'tishi: bot/shop.js to'liq ishga tushadi, Firestore va Telegram soxta.
// Asosiy holat: Firestore'ning kunlik O'QISH limiti tugagan (8 RESOURCE_EXHAUSTED), yozish esa ishlaydi.
import assert from "node:assert/strict";
import test from "node:test";
import { registerHooks } from "node:module";
import { katalogHandler, publicItems } from "../../bot/katalog.js";
import { startHub } from "../../bot/hub.js";

registerHooks({
  resolve: (s, c, next) => (s === "@breezystack/lamejs" ? { url: "stub:lame", shortCircuit: true } : next(s, c)),
  load: (u, c, next) => (u === "stub:lame" ? { format: "module", source: "export class Mp3Encoder{}", shortCircuit: true } : next(u, c)),
});
const realFetch = globalThis.fetch, realInterval = globalThis.setInterval;
const minutely = [];
globalThis.setInterval = (fn, ms, ...a) => { minutely.push([fn, ms]); const t = realInterval(fn, ms, ...a); t.unref(); return t; };

const tick = () => new Promise((r) => setTimeout(r, 15));
const quotaError = () => Object.assign(new Error("8 RESOURCE_EXHAUSTED: Quota exceeded."), { code: 8 });

function fakeDb(seed, { quota = false } = {}) {
  const store = new Map(Object.entries(seed)), subs = [], db = { store, quota, reads: 0, n: 0 };
  const snap = (path) => ({ id: path.split("/").pop(), ref: ref(path), exists: store.has(path), data: () => structuredClone(store.get(path)) });
  const read = (k = 1) => { if (db.quota) throw quotaError(); db.reads += k; };
  const emit = () => { if (!db.quota) for (const s of subs) s(); };
  const apply = (path, v, o) => { store.set(path, o?.merge ? { ...(store.get(path) || {}), ...structuredClone(v) } : structuredClone(v)); setTimeout(emit, 1); };
  function ref(path) {
    return { id: path.split("/").pop(), path, get: async () => { read(); return snap(path); },
      set: async (v, o) => apply(path, v, o),
      update: async (v) => { if (!store.has(path)) throw new Error("NOT_FOUND"); apply(path, v, { merge: true }); },
      delete: async () => { store.delete(path); setTimeout(emit, 1); },
      onSnapshot: (cb) => { let last; const s = () => { const j = JSON.stringify(store.get(path) ?? null); if (j !== last) { last = j; db.reads++; cb(snap(path)); } }; subs.push(s); if (!db.quota) setTimeout(s, 1); } };
  }
  const query = (col, f = []) => {
    const docs = () => [...store.keys()].filter((k) => k.startsWith(col + "/") && k.split("/").length === 2)
      .filter((k) => f.every(([a, op, b]) => (op === "==" ? store.get(k)[a] === b : store.get(k)[a] >= b))).map(snap);
    return { where: (a, op, b) => query(col, [...f, [a, op, b]]), select: () => query(col, f),
      get: async () => { const d = docs(); read(Math.max(1, d.length)); return { docs: d }; },
      onSnapshot: (cb) => { const seen = new Map(); let first = true;
        const s = () => { const ch = [], now = docs();
          for (const d of now) { const j = JSON.stringify(d.data()); if (seen.get(d.id) !== j) { ch.push({ type: seen.has(d.id) ? "modified" : "added", doc: d }); seen.set(d.id, j); } }
          for (const id of [...seen.keys()]) if (!now.some((d) => d.id === id)) { seen.delete(id); ch.push({ type: "removed", doc: { id, data: () => ({}) } }); }
          if (ch.length || first) { first = false; db.reads += ch.length; cb({ docChanges: () => ch, docs: now }); } };
        subs.push(s); if (!db.quota) setTimeout(s, 1); } };
  };
  return Object.assign(db, { doc: ref, collection: (c) => ({ ...query(c), doc: (id) => ref(`${c}/${id || "yangi" + ++db.n}`) }), recover: () => { db.quota = false; emit(); } });
}

let seq = 0;
async function startBot(seed, opt) {
  const id = "sinov" + ++seq, db = fakeDb({ "meta/settings": { shopName: "Eco Aroma" }, "meta/botAdmins": { ids: [1], info: {} }, ...seed }, opt);
  const sent = [], queue = []; let wake, down = opt?.down || 0;
  const cfg = { id, token: "1234567:" + "A".repeat(35), db, shopUrl: "https://s/", kassaUrl: "https://k/", stopped: false, name: "", blocked: false, activeUntil: Date.now() + 1e9 };
  globalThis.__ECO = { admin: { firestore: { FieldValue: { delete: () => null } } }, shops: new Map([[id, cfg]]), platformAdmins: [] };
  globalThis.fetch = async (url, o) => {
    const m = String(url).split("/").pop(), b = JSON.parse(o.body), ok = (result) => ({ json: async () => ({ ok: true, result }) });
    if (m === "getMe") { if (down-- > 0) throw new Error("fetch failed"); return ok({ username: "x" }); }
    if (m === "getWebhookInfo") return ok({ url: "" });
    if (m === "getUpdates") { if (!queue.length) await new Promise((r) => { wake = r; }); return ok(queue.splice(0)); }
    if (m === "sendMessage") sent.push(b);
    return ok({ message_id: 1 });
  };
  await import(`../../bot/shop.js?id=${id}`);
  await tick(); await tick();
  const say = async (from, x) => { queue.push({ update_id: ++seq, message: { message_id: seq, chat: { id: from, type: "private" }, from: { id: from, username: "u" + from }, ...x } }); wake?.(); await tick(); await tick(); return sent.at(-1); };
  return { db, sent, say, cfg, contact: (from, phone, owner = from) => say(from, { contact: { user_id: owner, phone_number: phone } }), stop: () => { cfg.stopped = true; wake?.(); } };
}

async function register(h, id, phone) {
  assert.match((await h.say(id, { text: "/start" })).text, /ismingizni/);
  const ask = await h.say(id, { text: "Dilnoza" });
  assert.equal(ask.reply_markup.keyboard[0][0].request_contact, true);
  assert.match((await h.contact(id, phone)).text, /Tug'ilgan kuningizni/);
  assert.match((await h.say(id, { text: "salom" })).text, /tushunmadim/);
  const end = await h.say(id, { text: "15.03.1995" });
  assert.match(end.text, /Ro'yxatdan o'tdingiz/);
  assert.ok(end.reply_markup.keyboard[0][0].web_app, "do'kon tugmasi chiqadi");
}

test("oddiy kun: yangi mijoz oxirigacha ro'yxatdan o'tadi va mijozlar bazasiga tushadi", async () => {
  const h = await startBot({});
  await register(h, 50, "998901112233");
  const c = [...h.db.store].filter(([k]) => k.startsWith("clients/"));
  assert.equal(c.length, 1);
  assert.deepEqual({ ...c[0][1], created: 0 }, { name: "Dilnoza", phone: "+998901112233", discount: 0, note: "Telegram orqali", debt: 0, cashback: 0, created: 0, tgId: 50, tgUser: "u50", bday: "1995-03-15" });
  assert.equal(h.db.store.get("tgUsers/50").step, "done");
  assert.match((await h.say(50, { text: "💰 Keshbekim" })).text, /Keshbekingiz/);
  h.stop();
});

test("o'qish limiti tugagan: ro'yxatdan o'tish baribir oxirigacha ishlaydi", async () => {
  const h = await startBot({ "clients/eski": { name: "Eski", phone: "+998 90 555 66 77", debt: 12000, cashback: 500, bday: "1990-01-01" }, "tgUsers/70": { step: "done", clientId: "eski", name: "Eski", phone: "+998905556677" } });
  h.db.quota = true;
  await register(h, 51, "998901112244");
  assert.equal(h.db.store.get("tgUsers/51").step, "done");
  assert.match((await h.say(70, { text: "/start" })).text, /Xush kelibsiz, <b>Eski/, "eski mijoz tanildi");
  h.stop();
});

test("kassada bor mijoz: raqam bo'yicha bog'lanadi, qarzi va keshbeki o'zgarmaydi, ikkinchi karta ochilmaydi", async () => {
  const h = await startBot({ "clients/eski": { name: "Eski", phone: "90 555 66 77", debt: 12000, cashback: 500, bday: "1990-01-01" } });
  h.db.quota = true;
  await h.say(52, { text: "/start" }); await h.say(52, { text: "Vali" });
  assert.match((await h.contact(52, "998905556677", 999)).text, /o'zingizning/, "birovning raqami olinmaydi");
  assert.match((await h.contact(52, "998905556677")).text, /Ro'yxatdan o'tdingiz/);
  assert.deepEqual(h.db.store.get("clients/eski"), { name: "Eski", phone: "90 555 66 77", debt: 12000, cashback: 500, bday: "1990-01-01", tgId: 52, tgUser: "u52" });
  assert.equal([...h.db.store.keys()].filter((k) => k.startsWith("clients/")).length, 1);
  h.stop();
});

test("limit tugagan paytda qayta ishga tushsa: mijoz javobsiz qolmaydi, limit ochilgach o'zi tiklanadi", async () => {
  const h = await startBot({ "tgUsers/70": { step: "done", clientId: "eski", name: "Eski" }, "clients/eski": { name: "Eski", phone: "1", bday: "1990-01-01" } }, { quota: true });
  assert.match((await h.say(53, { text: "/start" })).text, /nosozlik/);
  const n = h.sent.length; await h.say(53, { text: "/start" });
  assert.equal(h.sent.length, n, "bir xil uzr qayta-qayta yuborilmaydi");
  assert.equal(h.db.store.get("tgUsers/53"), undefined, "eski mijoz yangidan so'ralmaydi");
  h.db.recover(); await tick();
  await register(h, 53, "998901112255");
  assert.match((await h.say(70, { text: "/start" })).text, /Xush kelibsiz/);
  h.stop();
});

test("har daqiqalik ishlar va hisobot o'qish sarflamaydi; katalog narx va holatni to'g'ri beradi", async () => {
  const t = new Date(Date.now() + 5 * 3600e3), key = t.toISOString().slice(0, 10), month = key.slice(0, 7), mrep = (() => { let y = t.getUTCFullYear(), m = t.getUTCMonth() - 1; if (m < 0) { m = 11; y--; } return `${y}-${m + 1}`; })();
  minutely.length = 0;
  const h = await startBot({ "meta/botState": { lastDaily: key, lastBday: key, lastBackup: key, lastInvRemind: month, lastAutoMsg: key, lastDebtRemind: key, lastMonthRep: mrep, ownerSig: "x" },
    "products/a": { name: "Krem", price: 5000, qty: 0, cost: 3000 }, "products/b": { name: "Eski", archived: true } });
  await tick(); h.db.reads = 0;
  for (const [fn, ms] of minutely) if (ms === 60e3) await fn();
  assert.equal(h.db.reads, 0);
  await h.say(1, { text: "📦 Ombor" });
  assert.ok(h.db.reads < 10, "tovarlar qayta o'qilmaydi");
  const L = h.cfg.live();
  assert.deepEqual(publicItems(L.products.values(), L.settings), [{ id: "a", name: "Krem", price: 5000, cat: "", img: "", inStock: true }]);
  h.stop();
});

test("katalog HTTP: tannarx va qoldiq chiqmaydi, base64 rasm alohida beriladi, kalitsiz boshqaruv yopiq", async () => {
  const png = "data:image/png;base64," + Buffer.from("rasm").toString("base64");
  const products = new Map([["a", { id: "a", name: "Krem", price: 5000, cost: 3000, qty: 2, img: png }], ["b", { id: "b", name: "Yashirin", noTg: true, img: png }], ["c", { id: "c", name: "Tugagan", qty: 0, img: "https://x/c.webp" }]]);
  const server = startHub(null, { port: 0, key: "", open: katalogHandler((id) => (id === "" ? { products, settings: { allowNegative: false } } : null)) });
  await new Promise((r) => server.once("listening", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const r = await realFetch(base + "/katalog/main.json"), j = await r.json();
    assert.equal(r.headers.get("access-control-allow-origin"), "*");
    assert.deepEqual(j.items.map((x) => [x.id, x.inStock]), [["a", true], ["c", false]]);
    assert.ok(!/cost|qty|3000/.test(JSON.stringify(j)));
    const im = await realFetch(j.items[0].img);
    assert.equal(im.headers.get("content-type"), "image/png"); assert.equal(await im.text(), "rasm");
    assert.equal((await realFetch(base + "/katalog/main/rasm/b")).status, 404);
    assert.equal((await realFetch(base + "/katalog/boshqa.json")).status, 503);
    assert.equal((await realFetch(base + "/hub/api/summary")).status, 401);
    assert.equal((await realFetch(base + "/hub/api/summary", { headers: { authorization: "Bearer " } })).status, 401);
  } finally { server.close(); }
});

test("Telegram ishga tushishda javob bermasa: bot o'chib qolmaydi, qayta ulanadi", async () => {
  process.env.RETRY_MS = "5";
  const h = await startBot({}, { down: 3 });
  await new Promise((r) => setTimeout(r, 60));
  assert.match((await h.say(60, { text: "/start" })).text, /ismingizni/);
  assert.ok(Date.now() - h.cfg.polledAt < 5000, "/health uchun belgi qo'yiladi");
  h.stop(); delete process.env.RETRY_MS;
});

test("bot javob bera olmasa: rahbarga soatiga bir marta xabar boradi", async () => {
  const h = await startBot({});
  h.db.quota = true;
  const before = h.sent.length;
  await h.say(1, { text: "/zaxira" }); await h.say(1, { text: "/zaxira" });
  const alerts = h.sent.slice(before).filter((m) => m.chat_id === 1 && /javob bera olmayapti/.test(m.text));
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].text, /13:00/);
  h.stop();
});

test("kechki zaxira yetib bormasa: «yuborildi» deb qolmaydi, keyin yana yuboriladi", async () => {
  const from = minutely.length, h = await startBot({ "products/a": { name: "A" } });
  const RealDate = Date, at = (iso) => { const t = RealDate.parse(iso); globalThis.Date = class extends RealDate { constructor(...a) { super(...(a.length ? a : [t])); } static now() { return t; } }; };
  const run = async () => { for (const [fn] of minutely.slice(from)) await fn(); await tick(); };
  let ok = false; const docs = [], base = globalThis.fetch;
  globalThis.fetch = async (url, o) => { if (!String(url).endsWith("sendDocument")) return base(url, o); docs.push(1); return { json: async () => ({ ok, description: "yo'q" }) }; };
  try {
    at("2026-12-29T17:05:00Z"); await run();
    assert.equal(docs.length, 1); assert.equal(h.db.store.get("meta/botState").lastBackup, "");
    await run(); assert.equal(docs.length, 1, "darhol qayta urinmaydi");
    ok = true; at("2026-12-29T17:30:00Z"); await run();
    assert.equal(docs.length, 2); assert.equal(h.db.store.get("meta/botState").lastBackup, "2026-12-29");
    await run(); assert.equal(docs.length, 2);
  } finally { globalThis.Date = RealDate; h.stop(); }
});
