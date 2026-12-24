// Eco Kassa yig'uvchisi: src/ dagi o'qiladigan fayllardan index.html ni yasaydi.
// Ishlatish:  npm install   (bir marta)
//             npm run build (har o'zgarishdan keyin)  ->  index.html yangilanadi
// GitHub Pages index.html ni o'zi tarqatadi, shuning uchun build natijasi ham repoga commit qilinadi.
import fs from "fs";
import { build, transform } from "esbuild";
import { fileURLToPath } from "url";
import { page } from "./src/sayt/page.mjs";
import { LANGS, PHONE } from "./src/sayt/text.mjs";
import { PAGES } from "./src/auth/pages.mjs";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");

const shell = read("./src/shell.html");
const styles = read("./src/styles.css");
const head = read("./src/vendor/firebase-head.js"); // Firebase SDK (siqilgan, tegilmaydi)
const tail = read("./src/vendor/firebase-tail.js");
// ilovaning o'zi: src/app/ dagi bo'limlar fayl nomi tartibida bitta matnga ulanadi
const app = fs.readdirSync(new URL("./src/app/", import.meta.url)).filter((f) => f.endsWith(".js")).sort()
  .map((f) => read("./src/app/" + f)).join("");

// Faqat ichki (lokal) nomlar qisqartiriladi; yuqori darajadagi nomlar o'zgarmaydi,
// chunki ilova Firebase bilan bitta umumiy blok ichida ishlaydi.
const { code } = await transform(app, {
  loader: "js",
  minify: true,
  target: "es2020",
  charset: "utf8",
  legalComments: "none",
});

if (/<\/script/i.test(code)) throw new Error("app.js ichida '</script' matni bor — HTML buziladi");
if (!shell.includes("/*@STYLES*/") || !shell.includes("/*@BUNDLE*/")) throw new Error("shell.html belgilari yo'q");

const html = shell
  .replace("/*@STYLES*/", () => styles)
  .replace("/*@BUNDLE*/", () => head + code.trimEnd() + tail);

fs.writeFileSync(new URL("./index.html", import.meta.url), html);
console.log(`index.html tayyor: ${(html.length / 1024).toFixed(0)} KB`);

// Telegram do'kon (Mini App): src/shop/ -> shop.html. Firebase npm paketidan faqat kerakli qismlar olinadi.
const shopShell = read("./src/shop/shell.html");
const shopCss = read("./src/shop/shop.css");
const shopJs = await build({
  entryPoints: [fileURLToPath(new URL("./src/shop/shop.js", import.meta.url))],
  bundle: true,
  write: false,
  minify: true,
  format: "iife",
  target: "es2020",
  charset: "utf8",
  legalComments: "none",
});
const shopCode = shopJs.outputFiles[0].text.trimEnd();
if (/<\/script/i.test(shopCode)) throw new Error("shop.js ichida '</script' matni bor — HTML buziladi");
if (!shopShell.includes("/*@STYLES*/") || !shopShell.includes("/*@BUNDLE*/")) throw new Error("shop shell.html belgilari yo'q");
const shopHtml = shopShell.replace("/*@STYLES*/", () => shopCss).replace("/*@BUNDLE*/", () => shopCode);
fs.writeFileSync(new URL("./shop.html", import.meta.url), shopHtml);
console.log(`shop.html tayyor: ${(shopHtml.length / 1024).toFixed(0)} KB`);

// Rasmiy sayt (uz/ru/en): src/sayt/ -> sayt/. Matnlar src/sayt/text.mjs da.
const siteCss = (await transform(read("./src/sayt/site.css"), { loader: "css", minify: true, charset: "utf8" })).code.trim();
const siteJs = (await transform(read("./src/sayt/site.js"), { loader: "js", minify: true, target: "es2020", charset: "utf8" })).code.trim();
for (const [lang, t] of Object.entries(LANGS)) {
  const dir = new URL(`./${t.path}`, import.meta.url);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(new URL("index.html", dir), page(lang, siteCss, siteJs));
}
console.log("sayt/ tayyor: " + Object.keys(LANGS).join(", "));

// Ro'yxatdan o'tish va kirish sahifalari: src/auth/ -> royxat.html, kirish.html
const authShell = read("./src/auth/shell.html");
const authCss = (await transform(read("./src/auth/auth.css"), { loader: "css", minify: true, charset: "utf8" })).code.trim();
const fbCfg = (shell.match(/window\.ECO_FIREBASE_CONFIG=(\{[^<]*?\});/) || [])[1];
if (!fbCfg) throw new Error("shell.html: ECO_FIREBASE_CONFIG topilmadi");
for (const pg of PAGES) {
  const js = await build({
    entryPoints: [fileURLToPath(new URL(`./src/auth/${pg.entry}`, import.meta.url))],
    bundle: true, write: false, minify: true, format: "iife", target: "es2020", charset: "utf8", legalComments: "none",
  });
  const code = js.outputFiles[0].text.trimEnd();
  if (/<\/script/i.test(code)) throw new Error(`${pg.entry} ichida '</script' bor`);
  const html = authShell
    .replace("@TITLE@", () => pg.title).replace("@DESC@", () => pg.desc).replace("@ROBOTS@", () => pg.robots)
    .replace("@TEL@", () => PHONE.replace(/ /g, "")).replace("@PHONE@", () => PHONE.replace(/ /g, "\u00a0"))
    .replace("@CONFIG@", () => fbCfg).replace("@BODY@", () => pg.body)
    .replace("/*@STYLES*/", () => authCss).replace("/*@BUNDLE*/", () => code);
  fs.writeFileSync(new URL(`./${pg.file}`, import.meta.url), html);
  console.log(`${pg.file} tayyor: ${(html.length / 1024).toFixed(0)} KB`);
}
