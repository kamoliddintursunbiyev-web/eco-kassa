// Exceldan «Rasm» ustuni: src/app.js va yig'ilgan index.html bir xil ishlashi (soxta baza bilan).
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import vm from "node:vm";

const read = (f) => fs.readFileSync(new URL("../../" + f, import.meta.url), "utf8");
function fn(src, name) {   // e'lon boshidan yopuvchi qavsgacha: qavslar sonidan keyin tahlil bilan tekshiriladi
  const m = new RegExp(`(?:async )?function ${name}\\(`).exec(src);
  assert.ok(m, name + " topilmadi");
  for (let j = src.indexOf("}", m.index); j > 0; j = src.indexOf("}", j + 1)) {
    const t = src.slice(m.index, j + 1);
    try { new vm.Script(t); return t; } catch { /* hali tugamagan */ }
  }
  throw new Error(name);
}
const NAMES = ["gT", "yT", "vT", "bcs", "hasBc", "bcSplit", "bcMerge", "xRasmUrl", "xRasmPatch"];
const products = () => ({
  a: { id: "a", name: "Krem", barcode: "111", barcodes: [], price: 5, cat: "X", qty: 2 },
  b: { id: "b", name: "Gel", barcode: "222", barcodes: ["333"], price: 7, img: "data:image/webp;base64,AA", qty: 1 },
  c: { id: "c", name: "Gel", barcode: "444", barcodes: [], price: 9, img: "https://x.uz/rasm/444.webp", imgClean: true, qty: 1 },
});
async function run(file, csv) {
  const src = read(file), log = { upd: {}, set: {}, modal: "" };
  const ctx = {
    state: { products: products(), seller: "t" }, console,
    num: (v) => Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")) || 0, esc: String, money: String,
    toast: (t) => { log.toast = t; }, openModal: (t, h) => { log.modal = h; }, closeModal() {}, isOwner: () => true, incBy: (n) => ({ inc: n }),
    newId: () => "new" + Object.keys(log.set).length,
    dbUpdate: async (c, id, o) => { log.upd[id] = JSON.parse(JSON.stringify(o)); }, dbSet: async (c, id, o) => { log.set[id] = JSON.parse(JSON.stringify(o)); },
  };
  vm.createContext(ctx);
  vm.runInContext(NAMES.map((n) => fn(src, n)).join(";\n"), ctx);
  await vm.runInContext("yT", ctx)({ text: async () => csv });
  await vm.runInContext("vT", ctx)();
  return log;
}
for (const file of ["src/app.js", "index.html"]) {
  test(file + ": faqat rasm fayli — rasmsizga qo'yadi, boriga tegmaydi, yangi tovar ochmaydi", async () => {
    const r = await run(file, "Nomi;Shtrix-kod;Rasm\nBoshqa nom;111;https://x.uz/rasm/111.webp\nGel;333;https://x.uz/rasm/333.webp\nKrem;999;https://x.uz/rasm/999.webp\nGel;444;javascript:alert(1)\n");
    assert.deepEqual(r.upd, { a: { img: "https://x.uz/rasm/111.webp", imgClean: true } });
    assert.deepEqual(r.set, {});
    assert.match(r.modal, /faqat rasm/); assert.match(r.modal, /topilmadi/);
  });
  test(file + ": «-» faqat shu yo'l bilan qo'yilgan rasmni olib tashlaydi", async () => {
    const r = await run(file, "Nomi;Shtrix-kod;Rasm\nA;111;-\nB;222;-\nC;444;-\n");
    assert.deepEqual(r.upd, { c: { img: "", imgClean: false } });
  });
  test(file + ": oddiy import avvalgidek", async () => {
    const r = await run(file, "Nomi;Shtrix-kod;Sotuv narxi;Toifa\nKrem;111;6;Y\nYangi;555;8;Z\n");
    assert.deepEqual(r.upd, { a: { cat: "Y", price: 6 } });
    const n = Object.values(r.set); assert.equal(n.length, 1);
    delete n[0].created; assert.deepEqual(n[0], { name: "Yangi", barcode: "555", barcodes: [], cat: "Z", cost: 0, price: 8, qty: 0, min: 3 });
  });
}
