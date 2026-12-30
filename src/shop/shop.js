// Eco Aroma — Telegram do'kon (Mini App). Yig'ish: npm run build → shop.html
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInAnonymously } from "firebase/auth";
import { collection, doc, initializeFirestore, onSnapshot, setDoc } from "firebase/firestore";
import {
  MAX_QTY, WHEN, buildOrder, categories, count, lines, matches, money, parseReorder, setQty, total, validate, visible,
} from "./logic.js";

const tg = window.Telegram && window.Telegram.WebApp;
const at = (v) => !!(tg && tg.isVersionAtLeast && tg.isVersionAtLeast(v));
const call = (fn) => { try { fn(); } catch { /* eski Telegram versiyasi */ } };
call(() => { tg.ready(); tg.expand(); });

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const store = {
  get(key, fallback) { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v); } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* xotira yopiq */ } },
};
const haptic = {
  tap: () => call(() => tg.HapticFeedback.selectionChanged()),
  ok: () => call(() => tg.HapticFeedback.notificationOccurred("success")),
  err: () => call(() => tg.HapticFeedback.notificationOccurred("error")),
};

const user = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || null;
// Oddiy brauzerda ham Telegram skripti `Telegram.WebApp` ni yaratadi — haqiqiy Telegram belgisi: initData.
const inTg = !!(tg && tg.initData);
// Ko'p do'konli: ?d=<do'kon> — shu do'konning katalogi va buyurtmalari (shops/<do'kon>/...).
const SHOP = (new URLSearchParams(location.search).get("d") || "").toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
const MAIN = !SHOP || SHOP === "main";
const scope = (...p) => (MAIN ? p : ["shops", SHOP, ...p]);
const CART_KEY = "shop.cart." + (MAIN ? "main" : SHOP), PENDING_KEY = "shop.pending." + (MAIN ? "main" : SHOP);
const S = {
  catalog: {}, loaded: false, failed: false, shop: MAIN ? "ok" : "loading",
  cart: store.get(CART_KEY, MAIN ? store.get("shop.cart", {}) : {}), q: "", c: "", view: "list", sending: false, sheet: null, error: "",
  pending: store.get(PENDING_KEY, null), lastNo: "",
  form: store.get("shop.form", null) || {
    name: user ? [user.first_name, user.last_name].filter(Boolean).join(" ") : "",
    phone: "", delivery: "pickup", address: "", comment: "", when: WHEN[0],
  },
};
const useMain = at("6.1") && !!tg.MainButton;

function saveCart(next) { S.cart = next; store.set(CART_KEY, next); }
function toast(text) {
  const el = $("#toast");
  el.textContent = text; el.classList.add("on");
  clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove("on"), 2200);
}

// ---------- Ko'rinishlar ----------
function pic(p, cls = "pic") {
  return p.img
    ? `<img class="${cls}" src="${esc(p.img)}" alt="" loading="lazy">`
    : `<span class="${cls} none">${esc(String(p.name || "?").trim().slice(0, 1).toUpperCase())}</span>`;
}
function stepper(id, qty, big = false) {
  return `<div class="qty${big ? " big" : ""}"><button data-dec="${esc(id)}" aria-label="Kamaytirish">−</button><b>${qty}</b><button data-inc="${esc(id)}" aria-label="Qo'shish" ${qty >= MAX_QTY ? "disabled" : ""}>+</button></div>`;
}
function cartBar() {
  const ls = lines(S.cart, S.catalog);
  if (useMain || !ls.length) return "";
  return `<div class="bar"><button class="go" data-view="cart">Savat · ${count(ls)} ta · ${money(total(ls))} so'm</button></div>`;
}

function listBody() {
  const all = visible(S.catalog);
  const shown = all.filter((p) => (!S.c || p.cat === S.c) && matches(p, S.q));
  if (!S.loaded) return `<div class="list cat">${'<div class="item sk"><i></i><i></i><i></i></div>'.repeat(6)}</div>`;
  if (!shown.length) return `<div class="empty">${all.length ? "Hech narsa topilmadi. Boshqacha yozib ko'ring." : "Hozircha tovarlar qo'shilmagan"}</div>`;
  return `<div class="list cat">${shown.map((p) => {
    const q = S.cart[p.id] || 0;
    return `<div class="item ${p.inStock ? "" : "off"}"><button class="open" data-open="${esc(p.id)}" aria-label="${esc(p.name)}">${pic(p)}<span class="nm">${esc(p.name)}<small>${p.inStock ? money(p.price) + " so'm" : "Hozircha yo'q"}</small></span></button>
      ${p.inStock ? (q ? stepper(p.id, q) : `<button class="add" data-inc="${esc(p.id)}">Savatga</button>`) : ""}</div>`;
  }).join("")}</div>`;
}

function brand() {
  if (S.brand) return S.brand;
  return MAIN ? { name: "Eco Aroma", tagline: "Tabiiy kosmetika va atirlar. Buyurtma bering — tayyorlab qo'yamiz", logo: "logo.png" }
    : { name: "", tagline: "", logo: "" };
}

function listView() {
  if (S.shop === "missing") return `<div class="empty">Bunday do'kon topilmadi. Havolani tekshiring.</div>`;
  if (S.shop === "closed") return `<div class="empty"><b>${esc(brand().name)}</b><br>Do'kon vaqtincha buyurtma qabul qilmayapti.</div>`;
  const cats = categories(visible(S.catalog));
  const B = brand();
  return `<header class="hero">${B.logo ? `<img src="${esc(B.logo)}" alt="${esc(B.name)}">` : ""}<div><h1>${esc(B.name) || "&nbsp;"}</h1><p>${esc(B.tagline)}</p></div>${modeButton()}</header>
    <div class="sticky"><input class="search" id="q" type="search" placeholder="${MAIN ? "Qidirish: atir, krem, шампунь…" : "Tovar qidirish…"}" value="${esc(S.q)}" autocomplete="off" enterkeyhint="search">
    ${cats.length > 1 ? `<div class="chips"><button data-c="" class="${S.c ? "" : "on"}">Hammasi</button>${cats.map((c) => `<button data-c="${esc(c)}" class="${S.c === c ? "on" : ""}">${esc(c)}</button>`).join("")}</div>` : ""}</div>
    <div id="lst">${listBody()}</div>${cartBar()}`;
}

function cartView() {
  const ls = lines(S.cart, S.catalog);
  const f = S.form;
  const contact = at("6.9") && tg.requestContact;
  const gone = S.loaded ? Object.keys(S.cart).length - ls.length : 0;
  if (gone > 0) {   // sotuvdan chiqqan tovarlarni savatdan haqiqatan olib tashlaymiz (bir marta xabar beriladi)
    const keep = {}; for (const l of ls) keep[l.p.id] = l.qty;
    store.set(CART_KEY, keep); S.cart = keep;
  }
  return `<header class="top">${useMain ? "" : '<button class="back" data-view="list">← Orqaga</button>'}<h1>Savat</h1>${ls.length ? '<button class="link" data-clear>Tozalash</button>' : ""}</header>
    ${gone > 0 ? `<p class="note">${gone} ta tovar hozir sotuvda yo'q — savatdan chiqarildi.</p>` : ""}
    <div class="list">${ls.map((l) => `<div class="item row">${pic(l.p, "pic sm")}<div class="nm">${esc(l.p.name)}<small>${money(l.p.price * l.qty)} so'm</small>${l.qty > 1 ? `<em>${l.qty} × ${money(l.p.price)}</em>` : ""}</div>${stepper(l.p.id, l.qty)}</div>`).join("") || '<div class="empty">Savat bo\'sh. Katalogdan tovar tanlang.</div>'}</div>
    ${ls.length ? `<div class="sum"><span>Jami · ${count(ls)} ta</span><b>${money(total(ls))} so'm</b></div>
    <form id="f" class="form" novalidate>
      <label>Ismingiz<input name="name" required maxlength="80" autocomplete="name" value="${esc(f.name)}"></label>
      <label>Telefon<span class="phone"><input name="phone" required maxlength="30" inputmode="tel" autocomplete="tel" placeholder="+998 __ ___ __ __" value="${esc(f.phone)}">${contact ? '<button type="button" class="chip" data-contact>📱 Raqamim</button>' : ""}</span></label>
      <div class="seg" role="radiogroup" aria-label="Olib ketish usuli"><label><input type="radio" name="delivery" value="pickup" ${f.delivery !== "delivery" ? "checked" : ""}> Do'kondan olaman</label><label><input type="radio" name="delivery" value="delivery" ${f.delivery === "delivery" ? "checked" : ""}> Yetkazib bering</label></div>
      <label id="addrL" ${f.delivery === "delivery" ? "" : "hidden"}>Manzil<input name="address" maxlength="200" autocomplete="street-address" placeholder="Ko'cha, uy, mo'ljal" value="${esc(f.address)}"></label>
      <label>Qachon kerak?<select name="when">${WHEN.map((w) => `<option ${f.when === w ? "selected" : ""}>${w}</option>`).join("")}</select></label>
      <label>Izoh (ixtiyoriy)<input name="comment" maxlength="240" value="${esc(f.comment)}"></label>
      <div id="err" class="err" role="alert">${esc(S.error)}</div>
      ${useMain ? "" : `<button class="go" type="submit" ${S.sending ? "disabled" : ""}>${S.sending ? "Yuborilmoqda…" : `Buyurtma berish · ${money(total(ls))} so'm`}</button>`}
    </form>` : `<button class="go ghost" data-view="list">Katalogga qaytish</button>`}`;
}

function doneView() {
  const note = inTg
    ? "Tez orada siz bilan bog'lanamiz. Qabul qilinganda botga xabar keladi — holatini «📦 Buyurtmalarim» tugmasida ko'rasiz."
    : "Tez orada ko'rsatgan telefon raqamingizga qo'ng'iroq qilib, buyurtmani tasdiqlaymiz.";
  return `<div class="done"><div class="ok">✓</div><h1>Buyurtma qabul qilindi</h1>
    ${S.lastNo ? `<p class="muted">Buyurtma kodi: <b>${esc(S.lastNo)}</b></p>` : ""}<p>${note}</p>
    ${inTg ? '<button class="go" data-close>Yopish</button>' : ""}<button class="go ${inTg ? "ghost" : ""}" data-view="list">Yana xarid qilish</button></div>`;
}

function sheetView(p) {
  const q = S.cart[p.id] || 0;
  return `<div class="sheet-bg" data-shut></div><div class="sheet-card" role="dialog" aria-modal="true" aria-label="${esc(p.name)}">
    <button class="x" data-shut aria-label="Yopish">×</button>${pic(p, "pic hero-pic")}
    <h2>${esc(p.name)}</h2>${p.cat ? `<p class="muted">${esc(p.cat)}</p>` : ""}
    <p class="price">${p.inStock ? money(p.price) + " so'm" : "Hozircha yo'q"}</p>
    ${p.inStock ? (q ? stepper(p.id, q, true) : `<button class="go" data-inc="${esc(p.id)}">Savatga qo'shish</button>`) : ""}</div>`;
}

// ---------- Yorug' / tungi rejim ----------
const isDark = () => (document.documentElement.dataset.scheme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";
function modeButton() {
  return `<button class="mode" data-mode aria-label="${isDark() ? "Yorug' rejimga o'tish" : "Tungi rejimga o'tish"}">${isDark() ? "☀️" : "🌙"}</button>`;
}
function toggleMode() {
  const next = isDark() ? "light" : "dark";
  document.documentElement.dataset.scheme = next;
  try { localStorage.setItem("eco.mode", next); } catch { /* xotira yopiq */ }
  const bg = next === "dark" ? "#0b1222" : "#f3f6fd";
  call(() => { tg.setHeaderColor(bg); tg.setBackgroundColor(bg); });
  haptic.tap(); render();
}

// ---------- Telegram tugmalari ----------
function syncTelegram() {
  if (!tg) return;
  if (S.view === "cart" || S.sheet) call(() => tg.BackButton.show()); else call(() => tg.BackButton.hide());
  if (at("7.7")) call(() => (S.view === "cart" ? tg.disableVerticalSwipes() : tg.enableVerticalSwipes()));
  if (!useMain) return;
  const ls = lines(S.cart, S.catalog);
  const mb = tg.MainButton;
  if (S.view === "list" && ls.length && !S.sheet) mb.setParams({ text: `Savat · ${count(ls)} ta · ${money(total(ls))} so'm`, is_visible: true, is_active: true });
  else if (S.view === "cart" && ls.length) {
    mb.setParams({ text: S.sending ? "Yuborilmoqda…" : `Buyurtma berish · ${money(total(ls))} so'm`, is_visible: true, is_active: !S.sending });
    call(() => (S.sending ? mb.showProgress(false) : mb.hideProgress()));
  } else mb.hide();
}

function render() {
  const focus = document.activeElement && document.activeElement.id;
  const caret = focus === "q" ? $("#q").selectionStart : null;
  $("#app").innerHTML = S.view === "cart" ? cartView() : S.view === "done" ? doneView() : listView();
  const sheet = $("#sheet");
  const p = S.sheet && S.catalog[S.sheet];
  sheet.hidden = !p;
  sheet.innerHTML = p ? sheetView(p) : "";
  document.body.classList.toggle("locked", !!p);
  if (focus === "q") { const q = $("#q"); q.focus(); q.setSelectionRange(caret, caret); }
  syncTelegram();
}

// Brauzerda telefonning «Orqaga» tugmasi do'kondan chiqib ketmasin: savat va tovar oynasi tarixga yoziladi.
const webHistory = !inTg && !!(window.history && history.pushState);
function go(view) {
  $("#toast").classList.remove("on");
  if (webHistory && view !== "list" && S.view === "list") call(() => history.pushState({ v: view }, ""));
  S.view = view; S.sheet = null; S.error = ""; render(); window.scrollTo(0, 0);
}
function back() { if (S.sheet) { S.sheet = null; render(); } else if (S.view !== "list") { S.view = "list"; S.error = ""; render(); window.scrollTo(0, 0); } }
if (webHistory) window.addEventListener("popstate", () => back());
function openSheet(id) { if (webHistory && !S.sheet) call(() => history.pushState({ s: id }, "")); S.sheet = id; haptic.tap(); render(); }
function shut() { if (webHistory && S.sheet) history.back(); else { S.sheet = null; render(); } }

function readForm() {
  const form = $("#f");
  if (!form) return S.form;
  S.form = { ...S.form, ...Object.fromEntries(new FormData(form).entries()) };
  store.set("shop.form", S.form);
  return S.form;
}

// ---------- Buyurtma ----------
async function submit() {
  if (S.sending) return;
  const form = readForm();
  const ls = lines(S.cart, S.catalog);
  const problem = validate(form, ls);
  if (problem) { S.error = problem; haptic.err(); render(); return; }
  S.sending = true; S.error = ""; render();
  // Avvalgi urinish internet tufayli tugamagan bo'lsa — XUDDI SHU id bilan qayta yuboramiz: ikki buyurtma bo'lmaydi.
  const retry = !!S.pending;
  const id = S.pending || Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const order = buildOrder(form, ls, user, tg && tg.initData);
  const done = () => {
    S.pending = null; store.set(PENDING_KEY, null); S.lastNo = id.slice(-6).toUpperCase();
    saveCart({}); S.form = { ...S.form, comment: "" }; store.set("shop.form", S.form);
    S.sending = false; haptic.ok(); go("done");
  };
  const write = setDoc(doc(db, ...scope("orders", id)), order);
  let waited = false;
  try {
    await Promise.race([write, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), 15000))]);
    done();
  } catch (e) {
    if (retry && e && e.code === "permission-denied") { done(); return; }   // avvalgi urinish yetib borgan (qayta yozish taqiqlangan)
    S.pending = id; store.set(PENDING_KEY, id);
    if (e && e.message === "timeout") {
      // Yozuv SDK navbatida qoladi va internet tiklanishi bilan o'zi yuboriladi — kutib turamiz.
      waited = true;
      S.error = "Internet sekin. Buyurtma saqlandi va ulanish tiklanishi bilan yuboriladi — qayta bosmang.";
      render();
      write.then(done, () => { S.sending = false; S.error = "Yuborib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring."; haptic.err(); render(); });
      return;
    }
    S.sending = false; S.error = "Yuborib bo'lmadi. Internetni tekshirib, qayta urinib ko'ring."; haptic.err(); render();
  }
  void waited;
}

function askContact() {
  tg.requestContact((shared, res) => {
    const phone = shared && res && res.responseUnsafe && res.responseUnsafe.contact && res.responseUnsafe.contact.phone_number;
    if (!phone) return;
    readForm();
    S.form.phone = "+" + String(phone).replace(/\D/g, "");
    store.set("shop.form", S.form); render(); haptic.ok();
  });
}

// ---------- Hodisalar ----------
document.addEventListener("click", (e) => {
  const t = e.target.closest("button,[data-shut]");
  if (!t) return;
  const d = t.dataset;
  if (d.shut !== undefined) { shut(); return; }
  if (d.open) { openSheet(d.open); return; }
  if (d.inc) {
    const before = S.cart[d.inc] || 0;
    saveCart(setQty(S.cart, d.inc, before + 1)); haptic.tap();
    if (!before && S.view === "list" && !S.sheet) toast("Savatga qo'shildi");
    readForm(); render(); return;
  }
  if (d.dec) { saveCart(setQty(S.cart, d.dec, (S.cart[d.dec] || 0) - 1)); haptic.tap(); readForm(); render(); return; }
  if (d.c !== undefined) { S.c = d.c; haptic.tap(); render(); return; }
  if (d.view) {
    if (S.view === "cart") readForm();
    if (d.view === "list" && webHistory && S.view !== "list") { history.back(); return; }   // popstate → back()
    go(d.view); return;
  }
  if (d.clear !== undefined) { if (window.confirm("Savat tozalansinmi?")) { saveCart({}); render(); } return; }
  if (d.contact !== undefined) { askContact(); return; }
  if (d.mode !== undefined) { toggleMode(); return; }
  if (d.retry !== undefined) { location.reload(); return; }
  if (d.close !== undefined) { if (inTg) tg.close(); else go("list"); }
});
// Qidiruv: faqat ro'yxat qismi yangilanadi (butun sahifa va rasmlar qayta chizilmaydi), yozish bilan birga emas — 120 ms dan keyin.
document.addEventListener("input", (e) => {
  if (e.target.id !== "q") return;
  S.q = e.target.value;
  clearTimeout(S.qt);
  S.qt = setTimeout(() => { const el = $("#lst"); if (el) el.innerHTML = listBody(); else render(); }, 120);
});
document.addEventListener("change", (e) => {
  if (e.target.name === "delivery") { $("#addrL").hidden = e.target.value !== "delivery"; readForm(); }
});
document.addEventListener("submit", (e) => { e.preventDefault(); submit(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") back(); });
if (tg) {
  call(() => tg.BackButton.onClick(back));
  if (useMain) call(() => tg.MainButton.onClick(() => (S.view === "cart" ? submit() : go("cart"))));
}

// ---------- Ma'lumot ----------
const app = initializeApp(window.ECO_FIREBASE_CONFIG);
const db = initializeFirestore(app, {});
const auth = getAuth(app);
const offline = (text) => { S.loaded = true; $("#app").innerHTML = `<div class="empty">${text}<br><br><button class="go" data-retry>Qayta urinish</button></div>`; };
let reorder = parseReorder(location.hash);

function applyReorder() {
  if (!reorder) return;
  let next = { ...S.cart }, added = 0;
  for (const [id, qty] of Object.entries(reorder)) {
    const p = S.catalog[id];
    if (p && p.inStock && !p.hidden) { next = setQty(next, id, qty); added++; }
  }
  const missing = Object.keys(reorder).length - added;
  reorder = null;
  call(() => history.replaceState(null, "", location.pathname + location.search));
  if (!added) { toast("Avvalgi tovarlar hozir sotuvda yo'q"); return; }
  saveCart(next);
  S.view = "cart";
  toast(missing ? `${added} ta tovar savatga qo'shildi, ${missing} tasi hozir yo'q` : "Avvalgi buyurtma savatga qo'shildi");
}

// Tovarlar ro'yxati: avval server xotirasidan (bot/katalog.js) — bitta ham Firestore o'qishi ketmaydi.
// Server javob bermasa, avvalgidek Firestore'dan (har ochilishda butun katalog o'qiladi, kunlik bepul limit bor).
const KATALOG = `https://eco-kassa-production.up.railway.app/katalog/${MAIN ? "main" : SHOP}.json`;
let katalogText = "", katalogStarted = false;
function setCatalog(next) { S.catalog = next; S.loaded = true; applyReorder(); render(); }
async function loadKatalog() {
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
  try {
    const r = await fetch(KATALOG, { signal: stop.signal }), text = r.ok ? await r.text() : "";
    if (text && text === katalogText) return true;
    const { items } = JSON.parse(text);
    if (!items.length) return false;
    katalogText = text;
    setCatalog(Object.fromEntries(items.map((p) => [p.id, p])));
    return true;
  } catch { return false; } finally { clearTimeout(timer); }
}
async function startCatalog() {
  if (katalogStarted) return;
  katalogStarted = true;
  if (await loadKatalog()) {
    setInterval(() => { if (!document.hidden && S.view === "list" && !S.sheet) loadKatalog(); }, 180e3);
    return;
  }
  onSnapshot(collection(db, ...scope("catalog")), (snap) => {
    const next = {};
    snap.forEach((d) => { next[d.id] = { id: d.id, ...d.data() }; });
    setCatalog(next);
  }, () => offline("Katalog yuklanmadi. Internetni tekshiring."));
}

render();
onAuthStateChanged(auth, (u) => {
  if (!u) {
    signInAnonymously(auth).catch(() => offline("Internetga ulanib bo'lmadi."));
    return;
  }
  if (!MAIN) onSnapshot(doc(db, "shops", SHOP), (d) => {
    const x = d.exists() ? d.data() : null;
    S.brand = { name: (x && x.name) || "Do'kon", tagline: "Buyurtma bering — tayyorlab qo'yamiz", logo: "" };
    S.shop = !x ? "missing" : (x.blocked || (x.activeUntil && x.activeUntil < Date.now())) ? "closed" : "ok";
    document.title = S.brand.name;
    render();
  }, () => { S.shop = "missing"; render(); });
  startCatalog();
});
