// Takror tovar: bitta shtrix-kod — bitta tovar. Uch yo'l tekshiriladi:
//   1) Telegram chat (shunchaki rasm tashlash) va 2) «➕ Yangi tovar» tugmasi — bot/newprod.js, soxta Firestore bilan;
//   3) kassa / mini app — src/app.js dagi prodDupOf bot/dup.js bilan bir xil natija berishi;
//   + server qo'riqchisi (newcomerDup) va /takror, /tovarlar matnlari.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import sharp from "../../bot/node_modules/sharp/lib/index.js";
import { codeOwner, codesOf, dupGroups, dupReport, nameKey, nameTwin, newcomerDup, productsCsv } from "../../bot/dup.js";
import { initNewProd, npCallback, npMessage, npStart } from "../../bot/newprod.js";
import { eanCheck } from "../../bot/photo.js";
const ean = (d12) => d12 + eanCheck(d12);

const P = [
  { id: "a", name: "SABER Keratin shampun 400 ml", barcode: "4780012345677", barcodes: ["4780012345677"], qty: 5, created: 1 },
  { id: "b", name: "Atir Rose", barcode: "111", barcodes: ["2222"], qty: 0, created: 2 },
  { id: "z", name: "Eski krem", barcode: "999", archived: true, created: 0 },
];

test("kod egasi: asosiy va qo'shimcha kodlar, arxiv va o'zi hisobga olinmaydi", () => {
  assert.deepEqual(codesOf(P[1]), ["111", "2222"]);
  assert.equal(codeOwner(P, [" 4780012345677 "]).product.id, "a");
  assert.equal(codeOwner(P, ["2222"]).product.id, "b");
  assert.equal(codeOwner(P, ["999"]), null);              // arxivdagi tovar to'smaydi
  assert.equal(codeOwner(P, ["111"], "b"), null);          // tahrirlanayotgan tovarning o'z kodi
  assert.equal(codeOwner(P, ["", null, "5"]), null);
});

test("nom egizagi: katta-kichik harf, apostrof va bo'shliqlar farq qilmaydi", () => {
  assert.equal(nameKey("  O‘g‘it  «Super» "), nameKey("o'g'it super"));
  assert.equal(nameTwin(P, "saber  keratin SHAMPUN 400ml".replace("400ml", "400 ml")).id, "a");
  assert.equal(nameTwin(P, "Atir Rose", "b"), null);
  assert.equal(nameTwin(P, "ab"), null);
});

test("server qo'riqchisi: faqat keyin qo'shilgan takror to'xtatiladi", () => {
  const all = [...P, { id: "n", name: "Shampun nusxa", barcode: "4780012345677", created: 9 }];
  assert.deepEqual(newcomerDup(all, all[3]), { code: "4780012345677", product: P[0] });
  assert.equal(newcomerDup(all, P[0]), null);              // birinchisi tegilmaydi
  assert.equal(newcomerDup(all, { id: "m", name: "Yangi", barcode: "555", created: 9 }), null);
  assert.equal(newcomerDup(all, { id: "q", name: "X", barcode: "999", created: 9 }), null); // arxivdagi bilan to'qnashuv emas
});

test("/takror va /tovarlar: takror kodlar ko'rinadi", () => {
  const all = [...P, { id: "n", name: "Shampun nusxa", barcode: "4780012345677", qty: 2, created: 9 }];
  const g = dupGroups(all);
  assert.equal(g.length, 1);
  assert.deepEqual(g[0].items.map((p) => p.id), ["a", "n"]);
  const h = { esc: (s) => String(s).replace(/</g, "&lt;"), money: String, LINE: "--" };
  assert.match(dupReport(g, h), /Bir xil shtrix-kodli tovarlar: 1/);
  assert.match(dupReport([], h), /Takror tovar yo'q/);
  const csv = productsCsv(all);
  assert.ok(csv.startsWith("﻿Nomi;Shtrix-kod"));
  assert.equal(csv.trim().split("\r\n").length, 1 + 3);   // arxivdagisi chiqmaydi
  assert.match(csv, /Shampun nusxa;4780012345677;;0;2;[\d.]+;HA/);
  assert.match(csv, /Atir Rose;"111, 2222";;0;0;[\d.]+;\r\n/);
});

test("kassa / mini app: prodDupOf bot qoidasi bilan bir xil", () => {
  const src = fs.readFileSync(new URL("../../src/app.js", import.meta.url), "utf8");
  const part = src.slice(src.indexOf("/* @dup-start"), src.indexOf("/* @dup-end */"));
  assert.ok(part.includes("function prodDupOf") && part.includes("function prodNameTwin"));
  const make = new Function("activeProducts", "hasBc", part + "\nreturn { prodDupOf, prodNameTwin, prodNameKey };");
  const k = make(() => P.filter((p) => !p.archived), (p, c) => !!c && codesOf(p).includes(String(c).trim()));
  for (const [codes, ex] of [[["4780012345677"], ""], [["2222"], ""], [["111"], "b"], [["999"], ""], [["x", "2222"], "a"]]) {
    const a = k.prodDupOf(codes, ex), b = codeOwner(P, codes, ex);
    assert.deepEqual(a && [a.code, a.product.id], b && [b.code, b.product.id], codes.join());
  }
  for (const n of ["atir rose", "Atir  Rose!", "Saber keratin shampun 400 ml", "Boshqa"]) assert.equal(k.prodNameTwin(n, "")?.id, nameTwin(P, n)?.id, n);
  // Saqlash tugmasi takror kod bilan yozmaydi va nom egizagida ikkinchi bosishni so'raydi.
  const save = src.slice(src.indexOf("if (t.savep != null) {"), src.indexOf('await dbSet("products", c,'));
  assert.ok(save.indexOf("prodDupOf(") > 0 && save.indexOf("prodDupOf(") < save.indexOf("dbUpdate("), "tekshiruv yozishdan oldin");
  assert.match(save, /if \(dupHit\) \{[\s\S]*?return;/);
  assert.match(save, /prodNameTwin\(r/);
});

// ---------------- Bot: soxta Firestore va Telegram ----------------
function fakeDb(seed) {
  const store = new Map(Object.entries(seed));
  let auto = 0;
  const snap = (path) => ({ id: path.split("/").pop(), exists: store.has(path), data: () => structuredClone(store.get(path)) });
  const ref = (path) => ({
    id: path.split("/").pop(), path,
    get: async () => snap(path),
    set: async (v, o) => { store.set(path, o && o.merge ? { ...(store.get(path) || {}), ...structuredClone(v) } : structuredClone(v)); },
    update: async (v) => { store.set(path, { ...store.get(path), ...v }); },
    delete: async () => { store.delete(path); },
  });
  const docsOf = (col) => [...store.keys()].filter((k) => k.startsWith(col + "/") && k.split("/").length === 2).map(snap);
  const query = (col, filt = []) => ({
    where: (f, op, v) => query(col, [...filt, [f, op, v]]),
    select: () => query(col, filt),
    get: async () => ({ docs: docsOf(col).filter((d) => filt.every(([f, op, v]) => {
      const x = d.data()[f];
      return op === "==" ? x === v : op === "array-contains" ? Array.isArray(x) && x.includes(v) : false;
    })) }),
  });
  return {
    store,
    doc: (p) => ref(p),
    collection: (col) => ({ ...query(col), doc: (id) => ref(`${col}/${id || "auto" + ++auto}`) }),
    runTransaction: async (fn) => {
      const ops = [];
      const tx = { get: (q) => q.get(), set: (r, v) => ops.push(() => r.set(v)), delete: (r) => ops.push(() => r.delete()) };
      const out = await fn(tx);
      for (const op of ops) await op();
      return out;
    },
  };
}

async function harness(products, { codes = [], ai = null } = {}) {
  const seed = { "meta/settings": { imgBg: "#ffffff" }, "meta/botAdmins": { ids: [7], info: { 7: { staff: "Kamol" } } } };
  for (const p of products) { const { id, ...d } = p; seed[`products/${id}`] = d; }
  const db = fakeDb(seed), sent = [];
  const jpg = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#ccc" } }).jpeg().toBuffer();
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true, result: { message_id: 2, photo: [{ file_id: "pv" }] } }) });
  const h = {
    db, sent, codes,
    text: () => sent.map((s) => s.text).join("\n---\n"),
    last: () => sent[sent.length - 1],
    products: () => [...db.store.entries()].filter(([k]) => k.startsWith("products/")).map(([k, v]) => ({ id: k.slice(9), ...v })),
  };
  initNewProd({
    db, LINE: "--", TOKEN: "t", KASSA_URL: "https://k/", adminKb: {},
    esc: (s) => String(s ?? ""), money: (n) => String(n),
    send: async (chat, text, kb) => { sent.push({ chat, text, kb }); return { ok: true, result: { message_id: 1 } }; },
    tg: async (m, b) => { if (m === "sendPhoto") sent.push({ chat: b.chat_id, text: b.caption, kb: b.reply_markup }); return { ok: true, result: { message_id: 3, photo: [{ file_id: "pv" }] } }; },
    download: async () => jpg,
    readCodes: async () => h.codes,
    cleanPhoto: async (buf) => ({ jpg: buf, cover: 0.4 }),
    aiRead: async () => ai,
  });
  const from = { id: 7 }, chat = 7;
  h.msg = (m) => npMessage({ chat: { id: chat }, from, ...m }, new Set(["📊 Bugun"]));
  h.cb = (data) => npCallback({ id: "q", data, from, message: { chat: { id: chat }, message_id: 9 } });
  h.start = () => npStart(chat, from);
  h.draft = () => db.store.get("botDrafts/7");
  return h;
}
const kbData = (m) => (m.kb && m.kb.inline_keyboard ? m.kb.inline_keyboard.flat().map((b) => b.callback_data) : []);
const photo = { photo: [{ file_id: "f1" }] };

test("chat: bor tovar rasmi tashlansa — darhol «Bu tovar bor», tovar qo'shilmaydi", async () => {
  const h = await harness(P, { codes: ["4780012345677"] });
  assert.equal(await h.msg(photo), true);                  // qoralamasiz rasm ham oqimni boshlaydi
  assert.match(h.last().text, /Bu tovar kassada bor!/);
  assert.match(h.last().text, /SABER Keratin shampun 400 ml/);
  assert.match(h.last().text, /Kirim/);
  assert.equal(h.draft().step, "photo");
  assert.equal(h.products().length, 3);
});

test("chat: AI rasmdan o'qigan kod bor tovarniki bo'lsa — rad etadi", async () => {
  const h = await harness(P, { ai: { name: "Yangi nom", cat: "", barcode: "4780012345677" } });
  await h.msg(photo);
  await h.cb("np:ok");
  assert.match(h.last().text, /Bu tovar kassada bor!/);
  assert.equal(h.draft().step, "photo");
});

test("chat: AI o'qigan nom bor tovarniki bo'lsa — so'raydi, «Ha, shu» qo'shmaydi", async () => {
  const h = await harness(P, { ai: { name: "Atir rose", cat: "", barcode: "" } });
  await h.msg(photo);
  await h.cb("np:ok");
  assert.match(h.last().text, /Shu nomli tovar kassada bor/);
  assert.deepEqual(kbData(h.last()).slice(0, 2), ["np:twin_yes", "np:twin_no"]);
  await h.cb("np:twin_yes");
  assert.equal(h.draft(), undefined);
  assert.match(h.last().text, /Qo'shilmadi/);
});

test("«➕ Yangi tovar»: shtrix-kod so'raladi, bor kod rad etiladi, yangi kod bilan saqlanadi", async () => {
  const h = await harness(P);
  await h.start();
  await h.msg(photo);
  await h.cb("np:ok");
  assert.match(h.last().text, /Tovar nomini/);
  await h.msg({ text: "Lavanda gel 250 ml" });
  assert.match(h.last().text, /Shtrix-kod/);               // kod so'raladi
  await h.msg({ text: "2222" });                             // boshqa tovarning qo'shimcha kodi
  assert.match(h.last().text, /Bu tovar kassada bor![\s\S]*Atir Rose/);
  assert.ok(!kbData(h.last()).includes("np:bc_gen"));       // «yangi kod berish» bilan aylanib o'tib bo'lmaydi
  await h.cb("np:bc_gen");
  assert.match(h.last().text, /yangi kod berilmaydi/);
  await h.msg({ text: ean("478000000000") });
  await h.msg({ text: "Gel" });
  await h.msg({ text: "20 ming" });
  await h.msg({ text: "35000" });
  await h.msg({ text: "4" });
  await h.cb("np:exp_skip");
  assert.match(h.last().text, /tekshiring/);
  await h.cb("np:save");
  assert.match(h.last().text, /Saqlandi/);
  const p = h.products().find((x) => x.name === "Lavanda gel 250 ml");
  assert.ok(p && p.barcode && p.qty === 4 && p.price === 35000);
});

test("«➕ Yangi tovar»: qo'lda yozilgan nom bor tovarniki — «boshqa tovar» desa davom etadi", async () => {
  const h = await harness(P);
  await h.start();
  await h.msg(photo);
  await h.cb("np:ok");
  await h.msg({ text: "atir  ROSE" });
  assert.match(h.last().text, /Shu nomli tovar kassada bor/);
  await h.cb("np:twin_no");
  assert.match(h.last().text, /Shtrix-kod/);
});

test("bir vaqtda ikki qurilma: saqlash paytida kod band bo'lib qolsa — yozilmaydi", async () => {
  const h = await harness(P);
  await h.start();
  await h.msg(photo);
  await h.cb("np:ok");
  await h.msg({ text: "Yangi krem" });
  await h.msg({ text: ean("555000111222") });
  const code = h.draft().barcode;
  await h.msg({ text: "Krem" }); await h.msg({ text: "1000" }); await h.msg({ text: "2000" }); await h.msg({ text: "1" }); await h.cb("np:exp_skip");
  h.db.store.set("products/other", { name: "Kassada shu payt qo'shilgan", barcode: code, barcodes: [code], created: 5 });
  await h.cb("np:save");
  assert.match(h.last().text, /Bu tovar kassada bor![\s\S]*Kassada shu payt qo'shilgan/);
  assert.equal(h.products().filter((p) => p.barcode === code).length, 1);
});
