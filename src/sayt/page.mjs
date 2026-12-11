// Rasmiy sayt sahifasini yasaydi: build.mjs har til uchun bir marta chaqiradi.
import { BASE, LANGS, PHONE } from "./text.mjs";

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const money = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
const SIZE = { sotuv: [1920, 1200], ombor: [1920, 1200], telefon: [585, 1266] };

export function page(lang, css, js) {
  const t = LANGS[lang];
  const up = "../".repeat(t.path.split("/").length - 1); // sayt/ -> ../ , sayt/ru/ -> ../../
  const img = `${up}sayt/img/`, open = `${up}royxat.html`, enter = `${up}kirish.html`, url = BASE + t.path;
  const tel = `<a class="tel" href="tel:${PHONE.replace(/ /g, "")}">${PHONE.replace(/ /g, "\u00a0")}</a>`;
  const langs = Object.entries(LANGS)
    .map(([k, x]) => `<a href="${up}${x.path}" hreflang="${k}" lang="${k}" title="${x.name}"${k === lang ? ' aria-current="page"' : ""}>${x.short}</a>`)
    .join("");
  const block = (b) => {
    const [w, h] = SIZE[b.img];
    return `<section class="block${b.img === "telefon" ? " phone" : ""}"><div><h2>${esc(b.h)}</h2><p>${esc(b.p)}</p><ul>${b.li.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>
<figure><picture>${b.img === "telefon" ? "" : `<source media="(max-width:600px)" srcset="${img}${b.img}-tel.webp" width="585" height="890">`}<img src="${img}${b.img}.webp" alt="${esc(b.alt)}" width="${w}" height="${h}" loading="lazy"></picture></figure></section>`;
  };
  return `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(t.title)}</title>
<meta name="description" content="${esc(t.desc)}">
<link rel="canonical" href="${url}">
${Object.entries(LANGS).map(([k, x]) => `<link rel="alternate" hreflang="${k}" href="${BASE + x.path}">`).join("\n")}
<link rel="alternate" hreflang="x-default" href="${BASE + LANGS.uz.path}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Eco Kassa"><meta property="og:url" content="${url}">
<meta property="og:title" content="${esc(t.title)}"><meta property="og:description" content="${esc(t.desc)}"><meta property="og:image" content="${BASE}sayt/img/og-${lang}.png">
<meta name="twitter:card" content="summary_large_image"><meta name="theme-color" content="#f6f4ee" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#121815" media="(prefers-color-scheme: dark)">
<script>try{var m=localStorage.getItem("eco.mode");(m==="dark"||m==="light")&&(document.documentElement.dataset.scheme=m)}catch(e){}</script>
<link rel="icon" href="${up}icon-192.png"><link rel="apple-touch-icon" href="${up}apple-touch-icon.png">
<link rel="preload" href="${up}fonts/golos-text-${lang === "ru" ? "cyrillic" : "latin"}-wght-normal.woff2" as="font" type="font/woff2" crossorigin>
<style>${css.replaceAll("@UP@", up)}</style></head><body>
<a class="skip" href="#main">${esc(t.skip)}</a>
<div class="hero">
<header class="in top">
<a class="logo" href="./"><img src="${up}icon-192.png" alt="" width="36" height="36">Eco Kassa</a>
<nav><a href="#can">${esc(t.nav.can)}</a><a href="#start">${esc(t.nav.start)}</a><a href="#price">${esc(t.nav.price)}</a><a href="#faq">${esc(t.nav.faq)}</a></nav>
<a class="enter" href="${enter}">${esc(t.enter)}</a>
<button class="mode" type="button" aria-label="${esc(t.mode)}" title="${esc(t.mode)}">◐</button>
<div class="langs" role="group" aria-label="${esc(t.langLabel)}">${langs}</div>
</header>
<div class="in open">
<div><h1>${esc(t.h1)}</h1><p class="lead">${esc(t.lead)}</p><a class="btn" href="${open}">${esc(t.cta)}</a><p class="note">${esc(t.ctaNote)}</p></div>
<section class="slip"><h2>${esc(t.demo.shop)}</h2><ul class="rows"></ul>
<div class="sum"><span>${esc(t.demo.total)}</span><output></output></div><button class="sell" type="button">${esc(t.demo.sell)}</button><p class="state" role="status"></p></section>
</div>
<div class="shelf"><div class="in"><p>${esc(t.demo.label)}</p><ul class="tags">${t.demo.goods.map(([n, p]) => `<li><button class="tag" type="button"><span>${esc(n)}</span><b>${money(p)}</b></button></li>`).join("")}</ul></div></div>
</div>
<main id="main">
<div class="in" id="can">${t.blocks.map(block).join("\n")}</div>
<section class="start" id="start"><div class="in"><h2>${esc(t.start.h)}</h2><ol class="steps">${t.start.steps.map(([h, p]) => `<li><h3>${esc(h)}</h3><p>${esc(p)}</p></li>`).join("")}</ol></div></section>
<section class="in price" id="price"><h2>${esc(t.price.h)}</h2><div><p>${esc(t.price.p)}</p><p class="ask">${esc(t.call)}: ${tel}</p><a class="btn" href="${open}">${esc(t.cta)}</a></div></section>
<section class="in faq" id="faq"><h2>${esc(t.faq.h)}</h2><div>${t.faq.q.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div></section>
</main>
<div class="end"><div class="in"><h2>${esc(t.end)}</h2><a class="btn" href="${open}">${esc(t.cta)}</a></div></div>
<footer><div class="in"><p>Eco Kassa. ${esc(t.foot)}</p>${tel}<a href="${enter}">${esc(t.enter)}</a><div class="langs" role="group" aria-label="${esc(t.langLabel)}">${langs}</div></div></footer>
<script type="application/json" id="demo">${JSON.stringify(t.demo).replace(/</g, "\\u003c")}</script>
<script>${js}</script>
</body></html>
`;
}
