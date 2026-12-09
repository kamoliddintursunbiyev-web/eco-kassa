// npm test — do'kon mantiqi va Firestore qoidasiga moslik.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import {
  MAX_QTY, buildOrder, categories, fold, lines, matches, parseReorder, setQty, total, validate, visible,
} from "../../src/shop/logic.js";

const catalog = {
  a: { id: "a", name: "Atir Rose", cat: "Atirlar", price: 120000, inStock: true },
  b: { id: "b", name: "Шампунь Ўсимлик", cat: "Soch", price: 45000, inStock: true },
  c: { id: "c", name: "Krem", cat: "Teri", price: 30000, inStock: false },
  d: { id: "d", name: "Yashirin", cat: "Teri", price: 1, inStock: true, hidden: true },
};

test("qidiruv kirill/lotin va apostrofni farqlamaydi", () => {
  assert.equal(fold("Ўғит  O‘G‘IT"), "ogit ogit");
  assert.ok(matches(catalog.b, "shampun"));
  assert.ok(matches(catalog.b, "ШАМП o‘simlik"));
  assert.ok(matches(catalog.a, "atirlar"));          // toifa bo'yicha ham
  assert.ok(!matches(catalog.a, "krem"));
});

test("katalog: yashirinlar chiqmaydi, mavjudlari oldinda", () => {
  assert.deepEqual(visible(catalog).map((p) => p.id), ["a", "b", "c"]);
  assert.deepEqual(categories(visible(catalog)), ["Atirlar", "Soch", "Teri"]);
});

test("savat: chegaralar, sotuvda yo'q tovar hisoblanmaydi", () => {
  let cart = setQty({}, "a", 2);
  cart = setQty(cart, "c", 1);
  cart = setQty(cart, "b", 500);
  assert.equal(cart.b, MAX_QTY);
  assert.deepEqual(setQty(cart, "a", 0).a, undefined);
  const ls = lines(cart, catalog);
  assert.deepEqual(ls.map((l) => l.p.id), ["a", "b"]);
  assert.equal(total(ls), 2 * 120000 + MAX_QTY * 45000);
});

test("qayta buyurtma havolasi", () => {
  assert.deepEqual(parseReorder("#re=a:2,b:1,a:1"), { a: 3, b: 1 });
  assert.equal(parseReorder("#x=1"), null);
  assert.deepEqual(parseReorder("#re=bad id:1,ok:0,ok2:4"), { ok2: 4 });
});

test("buyurtma hujjati firestore.rules dagi kalitlarga mos", () => {
  const rules = fs.readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");
  const allowed = JSON.parse(rules.match(/match \/orders\/\{id\}[\s\S]*?hasOnly\((\[[^\]]*\])/)[1].replace(/'/g, '"'));
  const ls = lines({ a: 1, b: 2 }, catalog);
  const form = { name: " Ali ", phone: "+998 90 123 45 67", delivery: "pickup", address: "x", comment: "tez", when: "Ertaga" };
  const order = buildOrder(form, ls, { id: 7, username: "ali" }, "init", 1000);
  assert.deepEqual(Object.keys(order).sort(), [...allowed].sort());
  assert.equal(order.address, "");                    // olib ketishda manzil saqlanmaydi
  assert.equal(order.comment, "[Ertaga] tez");
  assert.equal(order.total, 120000 + 2 * 45000);
  assert.equal(order.name, "Ali");
  assert.equal(validate(form, ls), "");
  assert.equal(validate({ ...form, phone: "123" }, ls), "Telefon raqamini to'liq yozing");
  assert.equal(validate({ ...form, delivery: "delivery", address: " " }, ls), "Manzilni yozing");
  assert.equal(validate(form, []), "Savat bo'sh");
});
