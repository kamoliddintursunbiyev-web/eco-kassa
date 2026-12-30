// Takror tovar: bitta shtrix-kod — bitta tovar. Uch yo'l tekshiriladi:
//   1) Telegram chat (shunchaki rasm tashlash) va 2) «➕ Yangi tovar» tugmasi — bot/newprod.js, soxta Firestore bilan;
//   3) kassa / mini app — src/app.js dagi prodDupOf bot/dup.js bilan bir xil natija berishi;
//   + server qo'riqchisi (newcomerDup) va /takror, /tovarlar matnlari.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import sharp from "../../bot/node_modules/sharp/lib/index.js";
import { codeOwner, codesOf, dupGroups, dupReport, nameKey, nameTwin, newcomerDup, productsCsv } from "../../bot/dup.js";
import { initNewProd, npCallback, npMessage, npStart, kdStart, kdMessage, kdCallback, MAX_CODES } from "../../bot/newprod.js";
import { eanCheck } from "../../bot/ean.js";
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
      const tx = { get: (q) => q.get(), set: (r, v) => ops.push(() => r.set(v)), update: (r, v) => ops.push(() => r.update(v)), delete: (r) => ops.push(() => r.delete()) };
      const out = await fn(tx);
      for (const op of ops) await op();
      return out;
    },
  };
}

async function harness(products, { codes = [], ai = null, ctx = {} } = {}) {
  const seed = { "meta/settings": { imgBg: "#ffffff" }, "meta/botAdmins": { ids: [7], info: { 7: { staff: "Kamol" } } } };
  for (const p of products) { const { id, ...d } = p; seed[`products/${id}`] = d; }
  const db = fakeDb(seed), sent = [];
  const jpg = await sharp({ create: { width: 40, height: 40, channels: 3, background: "#ccc" } }).jpeg().toBuffer();
  // Rasm (Buffer) Telegram'ga fetch bilan ketadi — uning izohi va tugmalari ham «sent» ga yoziladi.
  globalThis.fetch = async (url, o) => {
    if (o && o.body instanceof FormData) sent.push({ chat: o.body.get("chat_id"), text: o.body.get("caption"), kb: JSON.parse(o.body.get("reply_markup") || "null") });
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 2, photo: [{ file_id: "pv" }] } }) };
  };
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
    ...ctx,
  });
  const from = { id: 7 }, chat = 7;
  h.msg = (m) => npMessage({ chat: { id: chat }, from, ...m }, new Set(["📊 Bugun"]));
  h.cb = (data) => npCallback({ id: "q", data, from, message: { chat: { id: chat }, message_id: 9 } });
  h.start = () => npStart(chat, from);
  h.draft = () => db.store.get("botDrafts/7");
  h.kstart = () => kdStart(chat, from);
  h.kmsg = (m) => kdMessage({ chat: { id: chat }, from, ...m }, new Set(["📊 Bugun"]));
  h.kcb = (data) => kdCallback({ id: "q", data, from, message: { chat: { id: chat }, message_id: 9 } });
  h.kdraft = () => db.store.get("botDrafts/kod_7");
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
  assert.deepEqual(kbData(h.last()).slice(0, 3), ["np:twin_yes", "sr:tw:b", "np:twin_no"]);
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
  assert.match(h.last().text, /yana boshqa shtrix-kodi yoki QR kodi/);   // 2-3 kod: keyingisi so'raladi
  await h.cb("np:bc_done");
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
  await h.cb("np:bc_done");
  await h.msg({ text: "Krem" }); await h.msg({ text: "1000" }); await h.msg({ text: "2000" }); await h.msg({ text: "1" }); await h.cb("np:exp_skip");
  h.db.store.set("products/other", { name: "Kassada shu payt qo'shilgan", barcode: code, barcodes: [code], created: 5 });
  await h.cb("np:save");
  assert.match(h.last().text, /Bu tovar kassada bor![\s\S]*Kassada shu payt qo'shilgan/);
  assert.equal(h.products().filter((p) => p.barcode === code).length, 1);
});

// ---------------- Bitta tovarga bir nechta (2-3) shtrix-/QR kod ----------------
const prod = (h, name) => h.products().find((x) => x.name === name);
async function toCode(h, name) {
  await h.start(); await h.msg(photo); await h.cb("np:ok"); await h.msg({ text: name });
}
async function finish(h) {
  await h.msg({ text: "Gel" }); await h.msg({ text: "20000" }); await h.msg({ text: "35000" }); await h.msg({ text: "3" }); await h.cb("np:exp_skip");
}

test("«➕ Yangi tovar»: 3 xil kod (yozib, rasm bilan) — hammasi saqlanadi, kassa har biri bilan topadi", async () => {
  const h = await harness(P);
  const [c1, c2, c3] = [ean("478111111111"), ean("478222222222"), ean("460333333333")];
  await toCode(h, "Kokos sovun 90 g");
  await h.msg({ text: c1 });
  assert.match(h.last().text, /1\) <code>4781/);
  assert.ok(kbData(h.last()).includes("np:bc_done"));
  await h.msg({ text: c2 });
  assert.match(h.last().text, /Kod qo'shildi[\s\S]*2\) <code>4782/);
  h.codes = [c3];
  await h.msg({ photo: [{ file_id: "bc3" }] });                 // uchinchisi — rasm bilan
  assert.match(h.last().text, /3\) <code>4603/);
  await h.cb("np:bc_done");
  assert.match(h.last().text, /Toifani/);
  await finish(h);
  assert.match(h.last().text, new RegExp(`Qo'shimcha kodlar: <code>${c2}</code>, <code>${c3}</code>`));
  await h.cb("np:save");
  assert.match(h.last().text, /Saqlandi[\s\S]*3 ta kod/);
  const p = prod(h, "Kokos sovun 90 g");
  assert.equal(p.barcode, c1);
  assert.deepEqual(p.barcodes, [c2, c3]);                     // kassadagi kabi: asosiy + qo'shimchalar
  const all = h.products();
  for (const c of [c1, c2, c3]) assert.equal(codeOwner(all, [c]).product.name, "Kokos sovun 90 g", c);
  // Kassa (src/app.js) ham shu tovarni har qaysi kod bilan topadi: bcs/hasBc bilan tekshiramiz.
  const src = fs.readFileSync(new URL("../../src/app.js", import.meta.url), "utf8");
  const k = new Function(src.slice(src.indexOf("function bcs(p)"), src.indexOf("function bcSplit(")) + "\nreturn { bcs, hasBc };")();
  assert.deepEqual(k.bcs(p), [c1, c2, c3]);
  for (const c of [c1, c2, c3]) assert.ok(k.hasBc(p, c));
});

test("keyingi kod: boshqa tovarniki rad etiladi, o'ziniki takrorlanmaydi, oxirgisini olib tashlash, toifa nomi kod bo'lib ketmaydi", async () => {
  const h = await harness(P);
  const c1 = ean("478444444444"), c2 = ean("478555555555");
  await toCode(h, "Limon gel");
  await h.msg({ text: c1 });
  await h.msg({ text: "2222" });                               // «Atir Rose» ning qo'shimcha kodi
  assert.match(h.last().text, /boshqa tovarda bor: «<b>Atir Rose/);
  await h.msg({ text: c1 });
  assert.match(h.last().text, /allaqachon qo'shilgan/);
  await h.msg({ text: "Shampunlar" });                         // raqamsiz matn — kod emas
  assert.match(h.last().text, /kodga o'xshamaydi/);
  await h.msg({ text: c2 });
  assert.deepEqual(h.draft().extra, [c2]);
  await h.cb("np:bc_undo");
  assert.deepEqual(h.draft().extra, []);
  assert.match(h.last().text, /olib tashlandi/);
});

test("rasmda 2 ta kod: «Hammasi shu tovarniki» — ikkalasi ham yoziladi", async () => {
  const h = await harness(P);
  const [a, b] = [ean("478666666666"), ean("478777777777")];
  await toCode(h, "Yalpiz pasta");
  h.codes = [a, b];
  await h.msg({ photo: [{ file_id: "two" }] });
  assert.ok(kbData(h.last()).includes("np:bc_all"));
  await h.cb("np:bc_all");
  assert.equal(h.draft().barcode, a);
  assert.deepEqual(h.draft().extra, [b]);
  assert.equal(h.draft().step, "bcMore");
});

test("kodlar soni chegarasi: bitta tovarga ko'pi bilan MAX_CODES ta", async () => {
  const h = await harness(P);
  await toCode(h, "Chegarali tovar");
  for (let i = 0; i < MAX_CODES + 2; i++) await h.msg({ text: "77" + String(i).padStart(4, "0") });
  assert.equal(1 + h.draft().extra.length, MAX_CODES);
  assert.match(h.last().text, /ko'pi bilan/);
});

test("saqlash paytida qo'shimcha kod boshqa qurilmada band bo'lib qolsa — yozilmaydi", async () => {
  const h = await harness(P);
  const [c1, c2] = [ean("478888888888"), ean("478999999999")];
  await toCode(h, "Bodom moyi");
  await h.msg({ text: c1 }); await h.msg({ text: c2 }); await h.cb("np:bc_done");
  await finish(h);
  h.db.store.set("products/other", { name: "Kassadan shu payt", barcode: "x1", barcodes: [c2], created: 5 });
  await h.cb("np:save");
  assert.match(h.last().text, /Bu tovar kassada bor![\s\S]*Kassadan shu payt/);
  assert.equal(prod(h, "Bodom moyi"), undefined);
});

test("shu nomli tovar bor, lekin rasmdagi kod boshqa — «kodini unga qo'shish» bor tovarga ulaydi, yangi tovar ochilmaydi", async () => {
  const fresh = ean("478123123123");
  const h = await harness(P, { codes: [fresh], ai: { name: "Atir rose", cat: "", barcode: "" } });
  await h.msg(photo);
  await h.cb("np:ok");
  assert.match(h.last().text, /Shu nomli tovar kassada bor[\s\S]*hali yo'q/);
  assert.equal(kbData(h.last())[0], "np:twin_link");
  await h.cb("np:twin_link");
  assert.match(h.last().text, /Kod qo'shildi[\s\S]*Atir Rose[\s\S]*3\) <code>4781/);
  const b = h.products().find((x) => x.id === "b");
  assert.equal(b.barcode, "111");
  assert.deepEqual(b.barcodes, ["2222", fresh]);
  assert.equal(h.products().length, 3);
  assert.equal(h.draft(), undefined);
});

test("/kod: bor tovarni kodi yoki nomi bilan topib, yangi kod qo'shadi; boshqa tovarning kodi rad etiladi", async () => {
  const h = await harness([...P, { id: "c", name: "Atir Oud", barcode: "333", created: 3 }]);
  await h.kstart();
  assert.match(h.last().text, /hozirgi shtrix-kodini/);
  await h.kmsg({ text: "atir" });                               // ikki tovar: tanlash tugmalari
  assert.deepEqual(kbData(h.last()).slice(0, 2), ["kd:p:0", "kd:p:1"]);
  await h.kcb("kd:p:1");
  assert.match(h.last().text, /Atir Rose[\s\S]*Hozirgi kodlari/);
  const nc = ean("478321321321");
  await h.kmsg({ text: nc });
  assert.match(h.last().text, /Qo'shildi![\s\S]*Atir Rose/);
  assert.deepEqual(h.products().find((x) => x.id === "b").barcodes, ["2222", nc]);
  await h.kmsg({ text: "4780012345677" });                     // SABER shampunniki
  assert.match(h.last().text, /boshqa tovarda bor: «<b>SABER/);
  await h.kmsg({ text: nc });
  assert.match(h.last().text, /allaqachon bor/);
  await h.kcb("kd:done");
  assert.equal(h.kdraft(), undefined);
  // Kod bilan qidirish va rasm bilan qidirish
  await h.kstart();
  h.codes = [nc];
  await h.kmsg({ photo: [{ file_id: "x" }] });                 // yangi kod bilan ham topiladi
  assert.match(h.last().text, /Atir Rose/);
  assert.equal(h.kdraft().pid, "b");
});

test("/kod: kodi yo'q tovarga birinchi kod asosiy bo'ladi; noma'lum nom — topilmadi", async () => {
  const h = await harness([...P, { id: "d", name: "Qo'lda qilingan sovun", created: 4 }]);
  await h.kstart();
  await h.kmsg({ text: "Mutlaqo boshqa narsa" });
  assert.match(h.last().text, /topilmadi/);
  await h.kmsg({ text: "qolda qilingan" });                     // apostrofsiz ham topadi
  assert.equal(h.kdraft().pid, "d");
  await h.kmsg({ text: "Sovun" });                              // kod bosqichida raqamsiz matn — kod emas
  assert.match(h.last().text, /tushunmadim/);
  await h.kmsg({ text: "1234567" });
  const d = h.products().find((x) => x.id === "d");
  assert.equal(d.barcode, "1234567");
  assert.deepEqual(d.barcodes, []);
});

// ---------------- Bezakli rasm: fon + yozuv (tovar o'zgarmaydi) ----------------
function designCtx(over = {}) {
  const calls = { bg: 0, design: [], mask: 0 };
  const ctx = {
    cleanPhoto: async (buf, o) => { if (o.objMask) { await o.objMask(Buffer.from("j"), 10, 10); } return { jpg: buf, cover: 0.4, cut: Buffer.from("cut"), handOff: !!o.objMask }; },
    objectMask: async () => { calls.mask++; return Buffer.alloc(100, 255); },
    background: async () => { calls.bg++; return Buffer.from("bg" + calls.bg); },
    designPhoto: async (cut, o) => { calls.design.push({ cut: String(cut), bg: o.bg && String(o.bg), lines: o.lines }); return sharp({ create: { width: 64, height: 64, channels: 3, background: "#cde" } }).jpeg().toBuffer(); },
    ...over,
  };
  return { ctx, calls };
}
const benefitsAi = { name: "Nivea qo'l kremi 75 ml", cat: "Krem", barcode: "", benefits: ["Qo'l terisini yumshatadi", "Quruqlikdan saqlaydi"] };

test("rasm: qo'l olib tashlanadi, keyin tovarga mos fon va qadoqdagi afzalliklar yozuvi taklif qilinadi", async () => {
  const { ctx, calls } = designCtx();
  const h = await harness(P, { ai: benefitsAi, ctx });
  await h.start();
  await h.msg(photo);
  assert.equal(calls.mask, 1);
  assert.match(h.last().text, /Ushlab turgan qo'l olib tashlandi/);
  await h.cb("np:ok");
  assert.match(h.last().text, /Bezakli rasm[\s\S]*Qo'l terisini yumshatadi[\s\S]*Quruqlikdan saqlaydi[\s\S]*to'g'riligini tekshiring/);
  assert.deepEqual(kbData(h.last()).slice(0, 4), ["np:dz_ok", "np:dz_re", "np:dz_txt", "np:dz_white"]);
  assert.deepEqual(calls.design[0], { cut: "cut", bg: "bg1", lines: ["Qo'l terisini yumshatadi", "Quruqlikdan saqlaydi"] });
  // Yozuvni o'zgartirish: fon qayta yaratilmaydi (pul ketmaydi)
  await h.cb("np:dz_txt");
  await h.msg({ text: "Yumshatadi\nTez singadi" });
  assert.equal(calls.bg, 1);
  assert.deepEqual(calls.design[1].lines, ["Yumshatadi", "Tez singadi"]);
  // Boshqa fon — yangi fon
  await h.cb("np:dz_re");
  assert.equal(calls.bg, 2);
  assert.equal(calls.design[2].bg, "bg2");
  await h.cb("np:dz_ok");
  assert.match(h.last().text, /Tovar nomi/);
  assert.equal(h.draft().useDesign, true);
  await h.cb("np:name_ai");
  await h.msg({ text: ean("478010101010") }); await h.cb("np:bc_done");
  await h.msg({ text: "Krem" }); await h.msg({ text: "20000" }); await h.msg({ text: "30000" }); await h.msg({ text: "2" }); await h.cb("np:exp_skip");
  assert.match(h.last().text, /Rasm: bezakli/);
  const designUrl = h.draft().imgDesign;
  await h.cb("np:save");
  const p = prod(h, "Nivea qo'l kremi 75 ml");
  assert.equal(p.img, designUrl);
  assert.equal(p.imgClean, true);
});

test("rasm: AI fon chiqmasa — oddiy chiroyli fon bilan baribir bezakli rasm; «Oddiy oq fon» eski fonsiz rasmni qoldiradi", async () => {
  const { ctx, calls } = designCtx({ background: async () => null });
  const h = await harness(P, { ai: benefitsAi, ctx });
  await h.start(); await h.msg(photo); await h.cb("np:ok");
  assert.match(h.last().text, /AI fon chiqmadi/);
  assert.equal(calls.design[0].bg, null);
  await h.cb("np:dz_white");
  assert.equal(h.draft().useDesign, false);
  assert.match(h.last().text, /Tovar nomi/);
});

test("rasm: «Yozuvsiz» (-) — yozuvsiz bezakli rasm; dizayn xato bersa — oddiy oqimga o'tadi", async () => {
  const { ctx, calls } = designCtx();
  const h = await harness(P, { ai: benefitsAi, ctx });
  await h.start(); await h.msg(photo); await h.cb("np:ok");
  await h.cb("np:dz_txt"); await h.msg({ text: "-" });
  assert.deepEqual(calls.design[1].lines, []);
  assert.match(h.last().text, /Yozuvsiz/);
  const bad = designCtx({ designPhoto: async () => { throw new Error("sharp"); } });
  const h2 = await harness(P, { ai: benefitsAi, ctx: bad.ctx });
  await h2.start(); await h2.msg(photo); await h2.cb("np:ok");
  assert.match(h2.last().text, /Tovar nomi/);
  assert.ok(!h2.draft().useDesign);
});
