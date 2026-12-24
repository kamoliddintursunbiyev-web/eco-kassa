/* ---------- Server tasdiqlagan sessiya (Firebase qoidalari uchun) ---------- */
var xSessUnsub = null;
function xSessWatch() {
  if (xSessUnsub || !fire.db || !fire.user) return;
  try {
    xSessUnsub = fsOnSnapshot(
      fsDoc(fire.db, "sessions", fire.user.uid),
      (d) => {
        state._srv = d.exists() ? d.data() : null;
        xSessBadge();
        xAiLoad();
      },
      (e) => {
        console.error(e);
        state._srv = null;
        xSessBadge();
      },
    );
  } catch (e) {
    console.error(e);
  }
}
function xSessOk() {
  let s = state._srv;
  return !!(s && s.staffId && s.staffId === state.meId && num(s.exp) > Date.now());
}
function xSessBadge() {
  let b = qsel("#srvBadge");
  if (!b) return;
  b.textContent = !state.meId
    ? ""
    : xSessOk()
      ? "\u{1F510} Server tasdiqladi"
      : state._srv && state._srv.err === "locked"
        ? "⛔ Ko'p xato parol — 15 daqiqa kuting"
        : state._srv && state._srv.err === "bad"
          ? "⚠️ Server tasdiqlamadi — qayta kiring"
          : "⏳ Server tasdig'i kutilmoqda";
  b.title =
    "Narx, qoldiq va sozlamalarni o'zgartirish uchun server kirganingizni tasdiqlashi kerak (Telegram bot ishlab turishi kerak).";
}
function xSessLogin(staff, pw) {
  if (!fire.db || !fire.user) return;
  xSessWatch();
  let u = fire.user.uid;
  fsSetDoc(fsDoc(fire.db, "sessions", u), {
    role: "none",
    perms: {},
    staffId: null,
    ts: Date.now(),
  }).catch((e) => console.error(e));
  fsSetDoc(fsDoc(fire.db, "sessReq", u), {
    staffId: staff.id,
    pw: String(pw || ""),
    ts: Date.now(),
  }).catch((e) => console.error(e));
  setTimeout(xSessBadge, 50);
}
function xSessLogout() {
  if (!fire.db || !fire.user) return;
  fsSetDoc(fsDoc(fire.db, "sessions", fire.user.uid), {
    role: "none",
    perms: {},
    staffId: null,
    ts: Date.now(),
  }).catch(() => {});
}

/* ---------- Kuchli parol va maxfiy AI kaliti ---------- */
function xStrong(p) {
  p = String(p || "");
  return p.length >= 8 && /[a-zA-Z\u0400-\u04FF]/.test(p) && /\d/.test(p);
}
function xAiKey() {
  return state._aiKey || (state.settings && state.settings.aiKey) || "";
}
function xAiSave(key, extra) {
  state._aiKey = key;
  fsSetDoc(fsDoc(fire.db, "private", "ai"), {
    aiKey: key,
    ts: Date.now(),
  }).catch((e) => console.error(e));
  return dbUpdate("meta", "settings", {
    ...(extra || {}),
    aiKey: "",
  });
}
function xAiLoad() {
  let s = state._srv;
  if (!s || !s.staffId || !fire.db) return;
  let tag = s.staffId + "|" + s.role;
  if (state._aiTag === tag) return;
  state._aiTag = tag;
  let ok = s.role === "owner" || (s.perms && (s.perms.addProd || s.perms.editProd));
  if (!ok) return;
  fsGetDoc(fsDoc(fire.db, "private", "ai"))
    .then((d) => {
      let k = d.exists() && d.data().aiKey;
      if (k) state._aiKey = k;
      else if (s.role === "owner" && state.settings && state.settings.aiKey)
        xAiSave(state.settings.aiKey, {});
    })
    .catch((e) => console.error(e));
}
/* ===== /Sessiya ===== */
/* ===== Ruxsatlar ===== */
/* ---------- Xodim ruxsatlari ---------- */
var xPermList = [
  [
    "Tovarlar",
    [
      ["addProd", "Yangi tovar qo'shish", 0],
      ["editProd", "Tovarni tahrirlash (nomi, narxi, rasmi)", 0],
      ["seeCost", "Kirim narxi va foydani ko'rish", 0],
      ["editStock", "Qoldiqni qo'lda o'zgartirish", 0],
      ["labels", "Yorliq chop etish", 1],
    ],
  ],
  [
    "Ombor",
    [
      ["intake", "Omborga kirim qilish (tovar qabul qilish)", 0],
      ["inv", "Inventarizatsiyada sanash", 1],
      ["suppliers", "Yetkazib beruvchilar bo'limi", 0],
    ],
  ],
  [
    "Sotuv",
    [
      ["price", "Sotuvda narxni o'zgartirish", -1],
      ["debt", "Qarzga sotish", 1],
      ["ret", "Tovar qaytarish (vozvrat)", 1],
    ],
  ],
  [
    "Kassa va boshqa",
    [
      ["shift", "Kassani yopish", 1],
      ["exp", "Xarajat kiritish", 1],
      ["clients", "Mijozlar bo'limi", 1],
      ["report", "Hisobotni ko'rish", 1],
    ],
  ],
];
function xMe() {
  return ((state.settings && state.settings.staff) || []).find((x) => x.id === state.meId) || null;
}
function xPermDef(k, d) {
  return d === -1 ? !!(state.settings || {}).sellerPrice : !!d;
}
function xCan(k) {
  if (isOwner()) return !0;
  let me = xMe(),
    p = me && me.perms;
  if (p && k in p) return !!p[k];
  for (let [, l] of xPermList) for (let [kk, , d] of l) if (kk === k) return xPermDef(k, d);
  return !1;
}
function xMaxDisc() {
  let me = xMe(),
    p = me && me.perms;
  return p && p.maxDisc != null ? num(p.maxDisc) : num((state.settings || {}).maxDisc ?? 10);
}
// Telegram ichidagi «💳 Kassa» (bot ?mode=sotuv bilan ochadi): faqat Sotuv bo'limi ko'rinadi.
var xSaleOnly = (() => {
  try {
    return /[?&]mode=sotuv\b/.test(location.search) || /tgWebApp/.test(location.hash);
  } catch (e) {
    return !1;
  }
})();
xSaleOnly && document.documentElement.classList.add("sale-only");
/* Telegram ichida rahbar (egasi) kirsa — to'liq kassa va tanlagan pastki menyusi; sotuvchilarda faqat Sotuv qoladi.
   Rahbar xohlasa «Ko'proq» → «Faqat Sotuv oynasi» bilan tez sotish oynasiga qaytadi (shu qurilmada eslab qolinadi). */
var xTgKassa = xSaleOnly;
function xTgMode() {
  if (!xTgKassa) return;
  let saleOnly = !isOwner() || store.get("eco.tgSaleOnly", !1);
  if (saleOnly === xSaleOnly) return;
  xSaleOnly = saleOnly;
  document.documentElement.classList.toggle("sale-only", saleOnly);
  document.documentElement.classList.toggle("tg-full", !saleOnly);
  saleOnly && (state.tab = "sotuv");
  typeof xNavApply == "function" && setTimeout(xNavApply, 0);
}
window.xTgSaleToggle = () => {
  store.set("eco.tgSaleOnly", !store.get("eco.tgSaleOnly", !1));
  location.reload();
};
// Telegram ilovasiga hodisa yuborish (SDK siz): tebranish, to'liq ekran, pastga surib yopilmaslik.
function xTgPost(type, data) {
  if (!/tgWebAppData=/.test(location.hash) && !xTgPost.on) return;
  xTgPost.on = !0;
  try {
    let d = JSON.stringify(data || {});
    if (window.TelegramWebviewProxy && window.TelegramWebviewProxy.postEvent) window.TelegramWebviewProxy.postEvent(type, d);
    else if (window.external && "notify" in window.external) window.external.notify(JSON.stringify({ eventType: type, eventData: data || {} }));
    else if (window.parent !== window) window.parent.postMessage(JSON.stringify({ eventType: type, eventData: data || {} }), "https://web.telegram.org");
  } catch (e) {}
}
xTgPost("web_app_ready");
xTgPost("web_app_expand");
xTgPost("web_app_setup_swipe_behavior", { allow_vertical_swipe: !1 });
function xTabOk(t) {
  if (xSaleOnly) return t === "sotuv";
  if (t === "platforma") return xPlatformOk();
  if (isOwner()) return !0;
  return t === "bosh" || t === "sozlama" || t === "marketing" || t === "tahlil"
    ? !1
    : t === "taminot"
      ? xCan("suppliers")
      : t === "hisobot"
        ? xCan("report")
        : t === "mijozlar"
          ? xCan("clients")
          : t === "inventar"
            ? xCan("inv")
            : t === "kassa"
              ? xCan("shift") || xCan("exp") || xCan("ret")
              : !0;
}
function xPermUI() {
  xTgMode();
  xSessBadge();
  document.querySelectorAll("#tabs button[data-tab],#bnav button[data-tab]").forEach((b) => {
    b.hidden = !xTabOk(b.dataset.tab);
  });
  xTabOk(state.tab) || (state.tab = "sotuv");
}
function xNoPerm() {
  return '<h1 class="page">Ruxsat yo\'q</h1><div class="note">Bu bo\'limga kirish uchun do\'kon egasi sizga ruxsat berishi kerak.</div>';
}
function xDeny(k) {
  return xCan(k) ? !1 : (toast("Sizda bu ishga ruxsat yo'q — do'kon egasiga murojaat qiling"), !0);
}
function xPermForm(e) {
  let p = (e && e.perms) || {},
    v = (k, d) => (k in p ? !!p[k] : xPermDef(k, d)),
    md = e && e.perms && e.perms.maxDisc != null ? e.perms.maxDisc : "";
  return `<div class="panel" style="margin-top:10px" id="stPermBox"><div class="panel-h"><h2>Sotuvchi nimalarni qila oladi</h2></div><div class="panel-b" style="display:grid;gap:10px">
 <div class="muted" style="font-size:13px">Rahbar profiliga hamma narsa ochiq. Bu belgilar faqat <b>sotuvchi</b> profiliga ta'sir qiladi. Sotish hamma uchun ochiq.</div>
 ${xPermList.map(([t, l]) => `<div><div class="l" style="margin-bottom:4px">${t}</div>${l.map(([k, nm, d]) => `<label style="display:flex;gap:8px;align-items:center;padding:3px 0"><input type="checkbox" data-perm-k="${k}" ${v(k, d) ? "checked" : ""}> ${nm}</label>`).join("")}</div>`).join("")}
 <label class="l" for="stMaxDisc" style="max-width:300px">Eng ko'p bera oladigan chegirma (%) — bo'sh qolsa, umumiy sozlama (${num((state.settings || {}).maxDisc ?? 10)}%)<input id="stMaxDisc" class="f num" value="${md}" inputmode="numeric" placeholder="${num((state.settings || {}).maxDisc ?? 10)}"></label>
 </div></div>`;
}
function xPermRead() {
  let p = {};
  document.querySelectorAll("#modalRoot [data-perm-k]").forEach((c) => {
    p[c.dataset.permK] = c.checked;
  });
  let m = ((qsel("#stMaxDisc") || {}).value || "").trim();
  m !== "" && (p.maxDisc = Math.max(0, Math.min(100, num(m))));
  return p;
}
function xProdHead() {
  let o = isOwner(),
    b = [],
    main = [];
  o &&
    b.push(
      '<button class="btn" data-act="expprod">⬇ Excelga</button><label class="btn" for="impProd" style="display:inline-block">⬆ Exceldan<input type="file" id="impProd" accept=".csv,text/csv" hidden></label><button class="btn" data-act="stocklog">Qoldiq tarixi</button>',
    );
  (o || xCan("intake")) &&
    b.push('<button class="btn" data-x="intakelog">\u{1F4E5} Kirimlar tarixi</button>');
  xCan("inv") && b.push('<button class="btn" data-gotab="inventar">\u{1F4CB} Inventarizatsiya</button>');
  (o || xCan("intake")) && b.push('<button class="btn" data-x="order">\u{1F6D2} Buyurtma ro\'yxati</button>');
  b.push('<button class="btn" data-x="exp">⏳ Muddati</button>');
  xCan("labels") && b.push('<button class="btn" data-x="labels">\u{1F3F7} Yorliq chop etish</button>');
  xCan("intake") && main.push('<button class="btn" data-act="intake">+ Kirim (yetkazib beruvchidan)</button>');
  xCan("addProd") && main.push('<button class="btn primary" data-act="newprod">+ Yangi tovar</button>');
  o ||
    xCan("editStock") ||
    b.push(`<span class="muted" style="font-size:13px">Qoldiqni faqat ruxsati bor xodim o'zgartiradi</span>`);
  // Telefonda: asosiy tugmalar (Yangi tovar, Kirim) yuqorida, qolganlari bitta suriladigan qatorda.
  return `<span class="acts-main">${main.join("")}</span><span class="acts">${b.join("")}</span>`;
}

