// Bot buyurtma oqimi: sof funksiyalar va soxta Firestore bilan to'liq hayot sikli.
import assert from "node:assert/strict";
import test from "node:test";
import {
  adminKeyboard, adminText, customerText, initOrders, myOrdersText, recheck, reorderUrl, statusLine,
} from "../../bot/orders.js";

const h = { esc: (s) => String(s ?? "").replace(/[<>&]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;" })[c]), money: (n) => String(n), LINE: "--", fmt: () => "10.12.26", shop: "Eco" };

test("narx tekshiruvi: o'zgargan, yo'qolgan va sotuvda yo'q tovarlar", () => {
  const cat = { a: { name: "A", price: 120, inStock: true }, b: { name: "B", price: 50, inStock: false }, h: { name: "H", price: 1, hidden: true, inStock: true } };
  const r = recheck([{ pid: "a", name: "A", qty: 2, price: 100 }, { pid: "b", name: "B", qty: 1, price: 50 }, { pid: "x", name: "X", qty: 1, price: 9 }, { pid: "h", name: "H", qty: 1, price: 1 }], cat);
  assert.equal(r.total, 2 * 120 + 50);
  assert.deepEqual(r.changed, [{ name: "A", was: 100, now: 120 }]);
  assert.deepEqual(r.missing, ["B", "X", "H"]);
});

test("qayta buyurtma havolasi do'kon formatiga mos", () => {
  assert.equal(reorderUrl("https://s/shop.html", { items: [{ pid: "a1", qty: 2 }, { pid: "bad id", qty: 1 }, { pid: "b", qty: 150 }] }), "https://s/shop.html#re=a1:2,b:99");
  assert.equal(reorderUrl("https://s/shop.html", { items: [] }), null);
});

test("rahbar tugmalari holatga qarab", () => {
  assert.deepEqual(adminKeyboard("x", "new").inline_keyboard[0].map((b) => b.callback_data), ["ord:acc:x", "ord:can:x"]);
  assert.deepEqual(adminKeyboard("x", "accepted").inline_keyboard[0].map((b) => b.callback_data), ["ord:can:x"]);
  assert.deepEqual(adminKeyboard("x", "done").inline_keyboard, []);
  assert.deepEqual(adminKeyboard("x", "new", true).inline_keyboard[0].map((b) => b.callback_data), ["ord:can2:x", "ord:back:x"]);
});

test("matnlar: HTML qochiriladi, ogohlantirishlar ko'rinadi", () => {
  const o = { no: 7, name: "<Ali>", phone: "+998", items: [{ name: "A&B", qty: 1 }], total: 100, verified: false, delivery: "pickup", check: { total: 120, changed: [{ name: "A&B", was: 100, now: 120 }], missing: [] } };
  const t = adminText(o, h);
  assert.match(t, /#7/); assert.match(t, /&lt;Ali&gt;/); assert.match(t, /A&amp;B/); assert.match(t, /tasdiqlanmagan/); assert.match(t, /<s>100<\/s>/);
  assert.match(customerText(o, "accepted", h), /#7 qabul qilindi/);
  assert.equal(customerText(o, "weird", h), null);
  assert.match(myOrdersText([{ ...o, status: "done", ts: 1 }], h), /Topshirildi/);
  assert.match(myOrdersText([], h), /hozircha/i);
  assert.equal(statusLine("cancelled"), "❌ Bekor qilindi");
});

// ---------- Soxta Firestore ----------
function fakeDb(seed) {
  const docs = new Map(Object.entries(seed));
  let listener;
  const setPath = (obj, path, val) => { const ks = path.split("."); let o = obj; ks.slice(0, -1).forEach((k) => { o[k] = { ...(o[k] || {}) }; o = o[k]; }); o[ks.at(-1)] = val; };
  const ref = (path) => ({
    id: path.split("/").at(-1), path,
    async get() { return snapOf(path); },
    async update(patch) {
      const cur = structuredClone(docs.get(path));
      for (const [k, v] of Object.entries(patch)) { if (v === DEL) delete cur[k]; else setPath(cur, k, v); }
      docs.set(path, cur);
      if (path.startsWith("orders/")) queue.push(["modified", path]);
    },
    async set(v, opt) { docs.set(path, opt && opt.merge ? { ...(docs.get(path) || {}), ...v } : v); },
  });
  const snapOf = (path) => ({ id: path.split("/").at(-1), exists: docs.has(path), data: () => structuredClone(docs.get(path)), ref: ref(path) });
  const DEL = Symbol("del");
  const queue = [];
  const db = {
    docs, DEL,
    doc: ref,
    async getAll(...refs) { return refs.map((r) => snapOf(r.path)); },
    async runTransaction(fn) { return fn({ get: (r) => r.get(), set: (r, v, o) => r.set(v, o), update: (r, v) => r.update(v) }); },
    collection: (name) => ({
      where: (f, op, v) => ({
        onSnapshot(cb) { listener = cb; return () => {}; },
        async get() { return { docs: [...docs.keys()].filter((k) => k.startsWith(name + "/") && docs.get(k)[f] === v).map(snapOf) }; },
      }),
    }),
    async emit(type, path) {
      await listener({ docChanges: () => [{ type, doc: snapOf(path) }] });
      while (queue.length) { const [t, p] = queue.shift(); await listener({ docChanges: () => [{ type: t, doc: snapOf(p) }] }); }
    },
  };
  return db;
}

test("hayot sikli: yangi → rahbar qabul qiladi → kassa sotadi; mijoz va rahbarlar xabardor", async () => {
  const db = fakeDb({
    "catalog/a": { name: "Atir", price: 120, inStock: true },
    "orders/o1": { ts: 1, status: "new", name: "Ali", phone: "+998", items: [{ pid: "a", name: "Atir", qty: 2, price: 100 }], total: 200, tgId: 42, delivery: "pickup", initData: "sig" },
    "meta/botState": { orderSeq: 11 },
  });
  const sent = [], edits = [], answers = [];
  const tg = async (m, body) => { if (m === "editMessageText" || m === "editMessageReplyMarkup") edits.push(body); if (m === "answerCallbackQuery") answers.push(body); return { ok: true }; };
  const send = async (chat, text, kb) => { sent.push({ chat, text, kb }); return { ok: true, result: { message_id: sent.length } }; };
  const ORD = initOrders({
    db, admin: { firestore: { FieldValue: { delete: () => db.DEL } } }, tg, send, ...h, sleep: async () => {},
    admins: async () => [1, 2], isAdmin: async (id) => id === 1, settings: async () => ({ shopName: "Eco" }),
    verifyInitData: (raw, id) => raw === "sig" && id === 42, SHOP_URL: "https://s/shop.html", SINCE: 0,
  });

  await db.emit("added", "orders/o1");
  let o = db.docs.get("orders/o1");
  assert.equal(o.no, 12); assert.equal(o.verified, true); assert.equal(o.initData, undefined);
  assert.equal(o.check.total, 240); assert.equal(o.adminMsgs.length, 2);
  assert.deepEqual(sent.map((m) => m.chat), [1, 2, 42]);
  assert.match(sent[0].text, /#12/); assert.match(sent[2].text, /#12 yuborildi/);

  // Rahbar bo'lmagan odam tugmani bossa — rad
  await ORD.onCallback({ id: "q0", data: "ord:acc:o1", from: { id: 99 }, message: { chat: { id: 99 }, message_id: 1 } });
  assert.equal(db.docs.get("orders/o1").status, "new");

  sent.length = 0;
  await ORD.onCallback({ id: "q1", data: "ord:acc:o1", from: { id: 1, first_name: "Rahbar" }, message: { chat: { id: 1 }, message_id: 1 } });
  await db.emit("modified", "orders/o1");
  o = db.docs.get("orders/o1");
  assert.equal(o.status, "accepted"); assert.equal(o.by, "Telegram · Rahbar");
  assert.deepEqual(sent.map((m) => m.chat), [42]); assert.match(sent[0].text, /qabul qilindi/);
  assert.equal(edits.filter((e) => e.text).length, 2);                          // ikkala rahbardagi xabar yangilandi
  assert.deepEqual(edits.at(-1).reply_markup.inline_keyboard[0].map((b) => b.callback_data), ["ord:can:o1"]);

  // Takroriy hodisa ikkinchi xabar yubormaydi
  await db.emit("modified", "orders/o1");
  assert.equal(sent.length, 1);

  // Ikkinchi marta qabul qilish — "allaqachon"
  await ORD.onCallback({ id: "q2", data: "ord:acc:o1", from: { id: 1 }, message: { chat: { id: 1 }, message_id: 1 } });
  assert.match(answers.at(-1).text, /allaqachon/);

  // Kassa sotdi
  await db.docs.get("orders/o1") && db.doc("orders/o1").update({ status: "done", saleNo: "A-5" });
  await db.emit("modified", "orders/o1");
  assert.match(sent.at(-1).text, /topshirildi/);
  assert.equal(sent.at(-1).kb.inline_keyboard[0][0].web_app.url, "https://s/shop.html#re=a:2");

  sent.length = 0;
  await ORD.myOrders(42, 42, null);
  assert.match(sent[0].text, /#12/); assert.equal(sent[1].kb.inline_keyboard[0][0].text, "🔁 Qayta buyurtma");
});

test("tasdiqlanmagan buyurtma: mijozga xabar yo'q, rahbarga ogohlantirish bilan", async () => {
  const db = fakeDb({ "orders/o2": { ts: 1, status: "new", name: "X", phone: "1", items: [], total: 0, tgId: 5, initData: "fake" } });
  const sent = [];
  initOrders({
    db, admin: { firestore: { FieldValue: { delete: () => db.DEL } } }, tg: async () => ({ ok: true }),
    send: async (chat, text) => { sent.push({ chat, text }); return { ok: true, result: { message_id: 1 } }; }, ...h, sleep: async () => {},
    admins: async () => [1], isAdmin: async () => true, settings: async () => ({}), verifyInitData: () => false, SHOP_URL: "u", SINCE: 0,
  });
  await db.emit("added", "orders/o2");
  assert.deepEqual(sent.map((m) => m.chat), [1]);
  assert.match(sent[0].text, /tasdiqlanmagan/);
  await db.doc("orders/o2").update({ status: "accepted" });
  await db.emit("modified", "orders/o2");
  assert.equal(sent.filter((m) => m.chat === 5).length, 0);
});
