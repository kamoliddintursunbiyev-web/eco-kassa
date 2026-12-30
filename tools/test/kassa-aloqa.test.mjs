// Kassaning baza bilan aloqasi: yangi mijoz darhol ko'rinadi, baza limitda bo'lsa kassa qotib qolmaydi va ogohlantiradi.
// src/app.js va yig'ilgan index.html dagi bir xil kod alohida tekshiriladi.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { catalogDoc, catalogSync } from "../../bot/katalog.js";

const read = (f) => fs.readFileSync(new URL("../../" + f, import.meta.url), "utf8");
function cut(s, name) {   // top-level funksiya matni
  const i = s.search(new RegExp(`function ${name}\\(`)); assert.ok(i >= 0, name);
  let d = 0, q = "";
  for (let k = s.indexOf("{", i); k < s.length; k++) {
    const c = s[k];
    if (q) { if (c === "\\") k++; else if (c === q) q = ""; else if (q === "`" && c === "$" && s[k + 1] === "{") { let e = 1; k += 2; for (; e; k++) { if (s[k] === "{") e++; if (s[k] === "}") e--; } k--; } continue; }
    if (c === '"' || c === "'" || c === "`") { q = c; continue; }
    if (c === "/" && s[k + 1] === "/") { k = s.indexOf("\n", k); continue; }
    if (c === "{") d++; if (c === "}" && !--d) return s.slice(i, k + 1);
  }
}
function kassa(file) {
  const s = read(file), subs = [], timers = [], conn = { className: "", textContent: "" }, log = [];
  const fire = { db: {}, unsubs: [], pending: 0 }, state = { settings: {}, orders: [], clients: {} };
  const env = {
    fire, state, LIVE_DAYS: 45, navigator: { onLine: true }, console: { error() {} }, toast: (t) => log.push(t), qsel: (q) => (q === "#conn" ? conn : null),
    fsCollection: (_, c) => c, fsDoc: (_, a, b) => a + "/" + b, fsQuery: (c) => c, fsWhere: () => 0, num: Number, money: String, xLive: (x) => x, ET() {}, renderOrderBadges() {},
    render() {}, renderHeader() {}, applyTheme() {}, restoreSession() {}, showLogin() {}, store: { set() {} }, authUi: {}, themeDraft: null,
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; }, clearTimeout: (n) => { if (timers[n - 1]) timers[n - 1].fn = null; },
    fsOnSnapshot: (path, ...a) => { const meta = typeof a[0] === "object" ? a.shift() : null; const x = { path, meta, next: a[0], error: a[1], on: true }; subs.push(x); return () => { x.on = false; }; },
  };
  const names = ["setStale", "retrySubscribe", "subscribeAll", "renderConn"];
  const api = new Function(...Object.keys(env), names.map((n) => cut(s, n)).join("\n") + `\nreturn {${names}}`)(...Object.values(env));
  api.subscribeAll();
  const live = (p) => subs.filter((x) => x.on && x.path === p);
  const run = (ms) => { const t = timers.filter((x) => x.fn && x.ms === ms); t.forEach((x) => { const f = x.fn; x.fn = null; f(); }); return t.length; };
  return { ...api, subs, live, run, conn, state, fire, log };
}
const col = (o) => ({ forEach: (f) => Object.entries(o).forEach(([id, v]) => f({ id, data: () => v })) });

for (const file of ["src/app.js", "index.html"]) {
  test(`${file}: butun katalog o'qilmaydi, yangi mijoz kelishi bilan ko'rinadi`, () => {
    const k = kassa(file);
    assert.equal(k.live("catalog").length, 0);
    for (const c of ["products", "clients", "suppliers", "inventory", "certs", "broadcasts", "orders", "sales", "payments", "purchases", "returns", "expenses", "shifts"]) assert.equal(k.live(c).length, 1, c);
    k.live("clients")[0].next(col({ a: { name: "Eski" } }));
    k.live("clients")[0].next(col({ a: { name: "Eski" }, b: { name: "Yangi", tgId: 5 } }));
    assert.deepEqual(k.state.clients.b, { id: "b", name: "Yangi", tgId: 5 });
  });
  test(`${file}: baza jim qolsa ogohlantiradi, tiklansa o'zi yo'qoladi`, () => {
    const k = kassa(file), meta = k.live("meta/settings").find((x) => x.meta);
    assert.equal(meta.meta.includeMetadataChanges, true);
    meta.next({ metadata: { fromCache: true } }); k.renderConn();
    assert.match(k.conn.textContent, /saqlangan/, "qisqa uzilishda bezovta qilmaydi");
    k.run(2e4); assert.match(k.conn.textContent, /Baza javob bermayapti/); assert.equal(k.conn.className, "conn off");
    meta.next({ metadata: { fromCache: false } }); assert.match(k.conn.textContent, /saqlangan/);
    meta.next({ metadata: { fromCache: true } }); meta.next({ metadata: { fromCache: false } });
    assert.equal(k.run(2e4), 0);
  });
  test(`${file}: kuzatuv xato bilan uzilsa qayta ulanadi, qotib qolmaydi`, () => {
    const k = kassa(file), e = { code: "resource-exhausted" };
    k.live("clients")[0].error(e); k.live("products")[0].error(e);
    assert.equal(k.run(3e4), 1, "bir nechta xatoga bitta qayta ulanish");
    assert.equal(k.live("clients").length, 1);
    k.live("clients")[0].error(e); assert.equal(k.run(6e4), 1);
    k.live("clients")[0].next(col({ c: { name: "Limit ochildi" } })); assert.equal(k.state.clients.c.name, "Limit ochildi");
    k.live("sales")[0].error({ code: "permission-denied" }); assert.equal(k.run(12e4), 0); assert.match(k.log.at(-1), /Ruxsat/);
  });
}

test("catalog nusxasini server yozadi: birinchi ro'yxatda hech narsa, keyin faqat o'zgargan tovar", () => {
  const out = [], sync = catalogSync((id, v) => out.push([id, v])), ch = (id, p, type = "modified") => ({ type, doc: { id, data: () => p } });
  sync([ch("a", { name: "A", price: 5, qty: 1 }, "added"), ch("b", { name: "B", qty: 0 }, "added")], false, true);
  assert.equal(out.length, 0);
  sync([ch("a", { name: "A", price: 5, qty: 0, cost: 3 })], true, true); assert.equal(out.length, 0, "qoldiq o'zgarishi mijozga ko'rinmasa yozilmaydi");
  sync([ch("a", { name: "A", price: 7, qty: 0 })], true, true);
  sync([ch("n", { name: "N", price: 1 }, "added")], true, false);
  assert.deepEqual(out, [["a", { name: "A", price: 7, cat: "", img: "", inStock: true, hidden: false }], ["n", { name: "N", price: 1, cat: "", img: "", inStock: false, hidden: false }]]);
  assert.equal(catalogDoc({ name: "X", archived: true }).hidden, true);
});
