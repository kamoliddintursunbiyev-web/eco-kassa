// Rasmiy sayt: uchala til bir xil tuzilishda, havolalar va fayllar joyida.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { BASE, LANGS, PHONE } from "../../src/sayt/text.mjs";

const root = new URL("../../", import.meta.url);
const shape = (v) => (Array.isArray(v) ? v.map(shape) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v);

test("uchala tilda matnlar to'liq", () => {
  for (const k of ["ru", "en"]) assert.deepEqual(shape(LANGS[k]), shape(LANGS.uz), k);
});

test("aloqa raqami sayt va kassada bir xil", () => {
  assert.match(PHONE.replace(/ /g, ""), /^\+998\d{9}$/);
  assert.ok(fs.readFileSync(new URL("src/app.js", root), "utf8").includes(`var SALES_PHONE = "${PHONE}"`));
});

test("narxlar hamma tilda bir xil", () => {
  const p = (k) => LANGS[k].demo.goods.map((g) => g[1]);
  assert.deepEqual(p("ru"), p("uz"));
  assert.deepEqual(p("en"), p("uz"));
});

for (const [k, t] of Object.entries(LANGS))
  test(`${k}: sahifa yig'ilgan, ichki havolalar ishlaydi`, () => {
    const at = new URL(`${t.path}index.html`, root), html = fs.readFileSync(at, "utf8");
    assert.ok(html.includes(`<html lang="${k}">`) && html.includes(t.h1), "eskirgan: npm run build");
    assert.ok(!html.includes("undefined") && !html.includes("@UP@"));
    const links = [...html.matchAll(/(?:href|src|srcset)="([^"]+)"|url\(([^)]+)\)/g)].map((m) => m[1] || m[2]);
    for (const l of links) {
      if (l.startsWith("#")) { assert.ok(html.includes(`id="${l.slice(1)}"`), l); continue; }
      if (l.startsWith("tel:")) { assert.equal(l, "tel:" + PHONE.replace(/ /g, "")); continue; }
      if (l.startsWith("http") && !l.startsWith(BASE)) assert.fail(`begona havola: ${l}`);
      let u = new URL(l.startsWith(BASE) ? l.slice(BASE.length) : l, l.startsWith(BASE) ? root : at);
      u.search = "";
      if (u.pathname.endsWith("/")) u = new URL("index.html", u);
      assert.ok(fs.existsSync(u), l);
    }
    assert.ok(fs.existsSync(new URL(`sayt/img/og-${k}.png`, root)));
  });
