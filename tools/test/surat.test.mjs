// «🖼 Rasm qo'yish» (/surat): bor tovarga faqat rasm qo'yiladi — nomi, narxi, soni va kodlari o'zgarmaydi.
// Rasm kutubxonalari (sharp, onnx) kerak emas: ular soxta funksiyalar bilan almashtirilgan.
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import { initNewProd, kdMessage, kdStart, npCallback, npMessage, npStart, srCallback, srMessage, srStart } from "../../bot/newprod.js";

const P = [
  { id: "a", name: "SABER Keratin shampun 400 ml", barcode: "4780012345677", barcodes: ["2222"], cat: "Shampun", qty: 5, price: 45000, cost: 30000, created: 1 },
  { id: "b", name: "Atir Rose", barcode: "1111", barcodes: [], qty: 0, price: 10000, created: 2, img: "data:image/webp;base64,ESKI" },
  { id: "c", name: "Atir Oud", barcode: "3333", qty: 1, price: 12000, created: 3 },
  { id: "z", name: "Eski krem", barcode: "9999", archived: true, created: 0 },
];

function fakeDb(seed) {
  const store = new Map(Object.entries(seed)), writes = [];
  const snap = (path) => ({ id: path.split("/").pop(), exists: store.has(path), data: () => structuredClone(store.get(path)) });
  const ref = (path) => ({
    id: path.split("/").pop(), path, get: async () => snap(path),
    set: async (v, o) => { store.set(path, o?.merge ? { ...(store.get(path) || {}), ...structuredClone(v) } : structuredClone(v)); },
    update: async (v) => { if (!store.has(path)) throw new Error("NOT_FOUND " + path); writes.push([path, Object.keys(v).sort()]); store.set(path, { ...store.get(path), ...v }); },
    delete: async () => { store.delete(path); },
  });
  const query = (col) => ({ select: () => query(col), where: () => query(col), get: async () => ({ docs: [...store.keys()].filter((k) => k.startsWith(col + "/")).map(snap) }) });
  return {
    store, writes, doc: ref, collection: (col) => ({ ...query(col), doc: (id) => ref(`${col}/${id || "yangi"}`) }),
    runTransaction: async (fn) => {
      const ops = [];
      const out = await fn({ get: (q) => { assert.equal(ops.length, 0, "tranzaksiyada o'qish yozishdan oldin"); return q.get(); }, set: (r, v) => ops.push(() => r.set(v)), update: (r, v) => ops.push(() => r.update(v)), delete: (r) => ops.push(() => r.delete()) });
      for (const op of ops) await op();
      return out;
    },
  };
}

function harness({ products = P, ctx = {} } = {}) {
  const seed = { "meta/settings": { imgBg: "#ffffff" } };
  for (const { id, ...d } of products) { seed[`products/${id}`] = d; if (id !== "c") seed[`catalog/${id}`] = { name: d.name, price: d.price ?? 0, img: d.img || "" }; }
  const db = fakeDb(seed), sent = [], h = { db, sent, codes: [], sizes: [], cleanOpts: [] };
  globalThis.fetch = async (url, o) => {
    if (o?.body instanceof FormData) sent.push({ text: o.body.get("caption"), kb: JSON.parse(o.body.get("reply_markup") || "null"), pic: true });
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 2, photo: [{ file_id: "pv" }] } }) };
  };
  initNewProd({
    db, LINE: "--", TOKEN: "t", KASSA_URL: "https://k/", adminKb: { admin: 1 }, esc: (s) => String(s ?? ""), money: String,
    send: async (chat, text, kb) => { sent.push({ text, kb }); return { ok: true, result: { message_id: 1 } }; },
    tg: async (m, b) => { if (m === "sendPhoto") sent.push({ text: b.caption, kb: b.reply_markup, pic: true }); return { ok: true, result: { message_id: 3, photo: [{ file_id: "pv" }] } }; },
    download: async () => Buffer.from("xom"), readCodes: async () => h.codes,
    cleanPhoto: async (buf, o) => { h.cleanOpts.push(o); return { jpg: Buffer.from("toza"), cover: 0.4 }; },
    squareOriginal: async () => Buffer.from("asl"),
    toDataUrl: async (b, max) => { h.sizes.push(max); return `data:image/webp;base64,${Buffer.from(b).toString("base64")}`; },
    ...ctx,
  });
  const from = { id: 7 }, R = new Set(["📊 Bugun"]), m = (x) => ({ chat: { id: 7 }, from, ...x }), q = (data) => ({ id: "q", data, from, message: { chat: { id: 7 }, message_id: 9 } });
  return Object.assign(h, {
    last: () => sent.at(-1), kb: () => (sent.at(-1).kb?.inline_keyboard || []).flat().map((b) => b.callback_data),
    start: () => srStart(7, from), msg: (x) => srMessage(m(x), R), cb: (d) => srCallback(q(d)),
    np: (x) => npMessage(m(x), R), npStart: () => npStart(7, from), npcb: (d) => npCallback(q(d)), kd: (x) => kdMessage(m(x), R), kdStart: () => kdStart(7, from),
    draft: () => db.store.get("botDrafts/surat_7"), prod: (id) => db.store.get(`products/${id}`), cat: (id) => db.store.get(`catalog/${id}`),
  });
}
const photo = { photo: [{ file_id: "f" }] };
const url = (s) => `data:image/webp;base64,${Buffer.from(s).toString("base64")}`;

test("raqam → surat → qo'yish: faqat img yoziladi, do'kondagi nusxa ham yangilanadi", async () => {
  const h = harness(), was = structuredClone(h.prod("a"));
  await h.start();
  assert.equal(await h.msg({ text: "4780012345677" }), true);
  assert.match(h.last().text, /SABER Keratin[\s\S]*rasmi yo'q[\s\S]*suratini/);
  await h.msg(photo);
  assert.equal(h.last().pic, true);
  assert.deepEqual(h.kb(), ["sr:ok", "sr:orig", "sr:retake", "sr:cancel"]);
  assert.equal(h.prod("a").img, undefined, "tasdiqlanmaguncha yozilmaydi");
  await h.cb("sr:ok");
  assert.deepEqual(h.prod("a"), { ...was, img: url("toza"), imgClean: true });
  assert.equal(h.cat("a").img, url("toza"));
  assert.deepEqual(h.db.writes, [["products/a", ["img", "imgClean"]], ["catalog/a", ["img"]]]);
  assert.ok(h.sizes.every((s) => s <= 300), "rasm kichik saqlanadi");
  assert.equal(h.cleanOpts[0].maskKey, undefined, "pullik/AI so'rov ketmaydi");
  assert.equal(h.draft().step, "find");                       // keyingi tovarga tayyor
  await h.cb("sr:done");
  assert.equal(h.draft(), undefined);
});

test("shtrix-kod rasmi bilan topish, rasmi borini almashtirish, asl rasm", async () => {
  const h = harness();
  await h.start(); h.codes = ["1111"];
  await h.msg(photo);
  assert.match(h.last().text, /Atir Rose[\s\S]*Rasmi bor/);
  h.codes = [];
  await h.msg(photo); await h.cb("sr:orig");
  assert.equal(h.prod("b").img, url("asl")); assert.equal(h.prod("b").imgClean, false); assert.equal(h.prod("b").price, 10000);
});

test("nom bilan: bir nechta chiqsa tanlanadi; katalogda nusxasi yo'q tovar ham ishlaydi; arxivdagi topilmaydi", async () => {
  const h = harness();
  await h.start(); await h.msg({ text: "atir" });
  assert.deepEqual(h.kb(), ["sr:p:0", "sr:p:1", "sr:cancel"]);
  await h.cb("sr:p:0");
  assert.equal(h.draft().pid, "c");
  await h.msg(photo); await h.cb("sr:ok");
  assert.equal(h.prod("c").img, url("toza")); assert.equal(h.cat("c"), undefined);
  await h.msg({ text: "Eski krem" });
  assert.match(h.last().text, /topilmadi/);
});

test("surat bosqichida boshqa kod yozilsa — o'sha tovarga o'tadi; suratdagi kod boshqa tovarniki bo'lsa ogohlantiradi", async () => {
  const h = harness();
  await h.start(); await h.msg({ text: "1111" }); await h.msg({ text: "2222" });
  assert.equal(h.draft().pid, "a");
  h.codes = ["3333"]; await h.msg(photo);
  assert.match(h.last().text, /Diqqat[\s\S]*Atir Oud/);
  await h.cb("sr:retake");
  assert.equal(h.draft().step, "photo"); assert.equal(h.draft().imgClean, undefined);
});

test("fon kesilmasa asl rasm taklif qilinadi; bekor qilish hech narsa yozmaydi; tovar arxivga ketsa yozilmaydi", async () => {
  const h = harness({ ctx: { cleanPhoto: async () => { throw new Error("x"); } } });
  await h.start(); await h.msg({ text: "1111" }); await h.msg(photo);
  assert.deepEqual(h.kb(), ["sr:orig", "sr:retake", "sr:cancel"]);
  h.prod("b"); h.db.store.set("products/b", { ...h.prod("b"), archived: true });
  await h.cb("sr:orig");
  assert.match(h.last().text, /kassada yo'q/); assert.equal(h.db.writes.length, 0);
  await h.start(); await h.msg({ text: "2222" }); await h.msg(photo); assert.equal(await h.msg({ text: "/bekor" }), true);
  assert.equal(h.draft(), undefined); assert.equal(h.db.writes.length, 0);
  assert.equal(await h.msg(photo), false, "oqim yo'q bo'lsa rasm «Yangi tovar»ga o'tadi");
});

test("unutib qoldirilgan oqim 2 soatdan keyin o'zi yopiladi", async () => {
  const h = harness();
  await h.start(); h.db.store.set("botDrafts/surat_7", { step: "find", ts: Date.now() - 3 * 3600e3 });
  assert.equal(await h.msg(photo), false); assert.equal(h.draft(), undefined);
});

test("menyu tugmasi oqimni egallamaydi; /kod boshlansa rasm oqimi to'xtaydi va /kod avvalgidek ishlaydi", async () => {
  const h = harness();
  await h.start();
  assert.equal(await h.msg({ text: "📊 Bugun" }), false); assert.equal(await h.msg({ text: "/hisobot" }), false);
  await h.kdStart();
  assert.equal(h.draft(), undefined);
  await h.kd({ text: "atir" });
  assert.deepEqual(h.kb(), ["kd:p:0", "kd:p:1", "kd:cancel"]);
});

test("«Yangi tovar»da bor tovar chiqsa — rasm qo'yish tugmasi shu tovarning suratini so'raydi", async () => {
  const h = harness();
  h.codes = ["4780012345677"];
  await h.npStart(); await h.np(photo);
  assert.match(h.last().text, /Bu tovar kassada bor/);
  assert.deepEqual(h.kb(), ["sr:to:a", "np:cancel"]);
  await h.cb("sr:to:a");
  assert.equal(h.db.store.get("botDrafts/7"), undefined); assert.equal(h.draft().pid, "a"); assert.equal(h.draft().step, "photo");
});

test("bir xil nomli tovar chiqsa — tayyorlangan rasm qayta suratga olmasdan qo'yiladi", async () => {
  const h = harness({ ctx: { aiRead: async () => ({ name: "Atir Rose", cat: "", barcode: "" }), background: async () => null, designPhoto: async () => null } });
  await h.npStart(); await h.np(photo); await h.npcb("np:ok");
  assert.match(h.last().text, /Shu nomli tovar/);
  assert.ok(h.kb().includes("sr:tw:b"));
  await h.cb("sr:tw:b"); assert.deepEqual(h.kb(), ["sr:ok", "sr:retake", "sr:cancel"]);
  await h.cb("sr:ok");
  assert.equal(h.prod("b").img, url("toza")); assert.equal(h.db.store.get("botDrafts/7"), undefined);
});

test("bot/shop.js: tugma, buyruq va faqat rahbar tekshiruvi ulangan", () => {
  const s = fs.readFileSync(new URL("../../bot/shop.js", import.meta.url), "utf8");
  assert.match(s, /photo: SR_BTN/); assert.match(s, /\{ text: B\.photo \}/); assert.match(s, /command: 'surat'/);
  assert.ok(s.indexOf("await srMessage(") > s.indexOf("if (amAdmin) {") && s.indexOf("await srMessage(") < s.indexOf("await npMessage("));
  const cb = s.slice(s.indexOf("async function onCallback")); assert.ok(cb.indexOf("isAdmin(q.from.id)") < cb.indexOf("srCallback(q)"));
});
