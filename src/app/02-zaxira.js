/* ===== Zaxiradan tiklash =====
   Faqat bazada YO'Q yozuvlar qaytariladi (yo'qolgan ma'lumotni tiklash).
   Mavjud yozuvlarga tegilmaydi: Firestore qoidalari ko'p to'plamlarda o'zgartirishni taqiqlaydi
   (chek, smena, qaytarish...) va eski usulda bitta taqiqlangan yozuv butun 400 talik paketni
   buzib yuborardi. Har yozuv alohida yoziladi, natija hisoboti ko'rsatiladi. .gz fayl ham o'qiladi. */
var RESTORE_SKIP = ["secret", "devices", "sessions", "sessReq", "tgUsers", "private", "imgBackup"];
async function readBackupFile(file) {
  if (/\.gz$/i.test(file.name)) {
    if (!window.DecompressionStream) throw new Error("gz");
    return JSON.parse(await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).text());
  }
  return JSON.parse(await file.text());
}
async function sT(n) {
  let e = await readBackupFile(n);
  if (e.app !== "eco-aroma-kassa" || !Array.isArray(e.docs)) throw new Error("bad");
  let byCol = {};
  for (let [path, data] of e.docs) {
    let o = path.indexOf("/"),
      col = path.slice(0, o),
      id = path.slice(o + 1);
    if (!col || !id || id.includes("/") || RESTORE_SKIP.includes(col)) continue;
    if (col === "meta" && (id === "botState" || id === "botAdmins")) continue;
    (byCol[col] = byCol[col] || []).push([id, data]);
  }
  let added = 0,
    had = 0,
    failed = 0,
    failCols = new Set(),
    total = Object.values(byCol).reduce((a, l) => a + l.length, 0);
  toast(`Tiklanmoqda… ${total} ta yozuv tekshirilmoqda`);
  for (let [col, list] of Object.entries(byCol)) {
    let have = new Set();
    try {
      (await fsGetDocs(fsCollection(fire.db, col))).docs.forEach((d) => have.add(d.id));
    } catch {
      (failed += list.length, failCols.add(col));
      continue;
    }
    let todo = list.filter(([id]) => (have.has(id) ? (had++, !1) : !0));
    for (let k = 0; k < todo.length; k += 50) {
      let res = await Promise.allSettled(
        todo.slice(k, k + 50).map(([id, data]) => fsSetDoc(fsDoc(fire.db, col, id), data)),
      );
      res.forEach((r) => (r.status === "fulfilled" ? added++ : (failed++, failCols.add(col))));
    }
  }
  closeModal();
  openModal(
    "Tiklash natijasi",
    `<div class="note">✅ Qaytarildi: <b>${added}</b> ta yozuv<br>
     ↔️ Bazada bor edi (tegilmadi): <b>${had}</b> ta<br>
     ${failed ? `⚠️ Yozilmadi: <b>${failed}</b> ta (${esc([...failCols].join(", "))}) — ruxsat yo'q yoki internet uzildi. Rahbar profilida qayta urinib ko'ring.` : "Xato yo'q."}</div>`,
    '<button class="btn primary" data-close="x">Yopish</button>',
  );
}
function oT(n) {
  let e = [
    ["Chek", "Sana", "Sotuvchi", "Mijoz", "Jami", "Chegirma", "Summa", "Naqd", "Karta", "Qarzga", "Tovarlar"],
  ];
  n.forEach((i) =>
    e.push([
      i.no,
      fmtDateTime(i.ts),
      i.seller || "",
      i.clientName || "",
      i.sub,
      i.discount,
      i.total,
      i.cash,
      i.card,
      i.debt,
      (i.items || []).map((r) => `${r.name} x${r.qty}`).join(", "),
    ]),
  );
  let t =
    "\uFEFF" +
    e.map((i) => i.map((r) => '"' + String(r ?? "").replace(/"/g, '""') + '"').join(";")).join(`\r
`);
  downloadFile(`savdo-${state.report}-${fmtDay(Date.now())}.csv`, t, "text/csv");
}
var LIVE_DAYS = 45;
function subscribeAll() {
  (fire.unsubs.forEach((r) => r()), (fire.unsubs = []));
  let n = (r) => {
      (console.error(r),
        r.code === "permission-denied" && toast("Ruxsat yo'q \u2014 Firestore qoidalarini tekshiring"));
    },
    e = (r) =>
      fire.unsubs.push(
        fsOnSnapshot(
          fsCollection(fire.db, r),
          (s) => {
            let o = {};
            (s.forEach((c) => {
              o[c.id] = {
                id: c.id,
                ...c.data(),
              };
            }),
              (state[r] = o),
              (state.loaded = !0),
              (r === "products" || r === "catalog") && TT(),
              render());
          },
          n,
        ),
      );
  (e("products"),
    e("clients"),
    e("suppliers"),
    e("catalog"),
    e("inventory"),
    e("certs"),
    e("broadcasts"),
    fire.unsubs.push(
      fsOnSnapshot(
        fsQuery(fsCollection(fire.db, "orders"), fsWhere("ts", ">=", Date.now() - 30 * 864e5)),
        (r) => {
          let s = state.orders || [];
          state.orders = r.docs
            .map((c) => ({
              id: c.id,
              ...c.data(),
            }))
            .sort((c, l) => l.ts - c.ts);
          let o = state.orders.filter((c) => c.status === "new" && !s.some((l) => l.id === c.id));
          (state.ordersLoaded &&
            o.length &&
            (ET(), toast(`Telegramdan yangi buyurtma: ${o[0].name || ""} \xB7 ${money(o[0].total)} so'm`)),
            (state.ordersLoaded = !0),
            renderOrderBadges(),
            render());
        },
        n,
      ),
    ));
  let t = Date.now() - LIVE_DAYS * 864e5,
    i = (r) =>
      fire.unsubs.push(
        fsOnSnapshot(
          fsQuery(fsCollection(fire.db, r), fsWhere("ts", ">=", t)),
          (s) => {
            ((state[r] = s.docs
              .map((o) => ({
                id: o.id,
                ...o.data(),
              }))
              .sort((o, c) => num(c.ts) - num(o.ts))),
              r === "payments" && ((state._payRaw = state[r]), (state[r] = xLive(state[r]))),
              render());
          },
          n,
        ),
      );
  (i("sales"),
    i("payments"),
    i("purchases"),
    i("returns"),
    i("expenses"),
    i("shifts"),
    fire.unsubs.push(
      fsOnSnapshot(
        fsDoc(fire.db, "meta", "settings"),
        (r) => {
          if (
            (r.exists() &&
              (state.settings = {
                ...state.settings,
                ...r.data(),
              }),
            themeDraft || applyTheme(state.settings.theme),
            state.gate && authUi.mode === "login" && !qsel("#cfgText"))
          )
            restoreSession();
          else if (!state.gate) {
            let s = (state.settings.staff || []).find((o) => o.id === state.meId);
            if (state.meId && (!s || s.off)) {
              (store.set("eco.sess", null),
                (state.meId = null),
                (state.role = null),
                (authUi.mode = "login"),
                showLogin(),
                toast("Profilingiz yopildi"));
              return;
            }
            (renderHeader(), render());
          }
        },
        n,
      ),
    ));
}
function nextReceiptNo() {
  let n = (state.settings.staff || []).map((o) => o.name),
    e = Math.max(0, n.indexOf(state.seller)),
    t = String.fromCharCode(65 + Math.min(e, 25)),
    i = state.sales
      .filter((o) => String(o.no).startsWith(t + "-"))
      .reduce((o, c) => Math.max(o, parseInt(String(c.no).slice(2)) || 0), 0),
    r = "eco.no." + t,
    s = Math.max(i, store.get(r, 1e3)) + 1;
  return (store.set(r, s), t + "-" + s);
}
var ICONS = {
    inv: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.5h6V4"/><path d="M8.5 12l2.5 2.5 4.5-4.5"/>',
    home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
    cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h12L22 7H6"/>',
    box: '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>',
    inbox: '<path d="M3 13l3-8h12l3 8v6H3z"/><path d="M3 13h5l1 3h6l1-3h5"/>',
    menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
    users:
      '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.5 3.4-5.5 6.5-5.5s5.7 2 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 010 7M18 14.8c2 .8 3.2 2.6 3.6 5.2"/>',
    truck:
      '<path d="M2 6h12v10H2zM14 10h4l3 3v3h-7"/><circle cx="6" cy="18" r="1.8"/><circle cx="17" cy="18" r="1.8"/>',
    cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/>',
    gift: '<rect x="3" y="8" width="18" height="13" rx="1"/><path d="M3 12h18M12 8v13"/><path d="M12 8c-2-4-6-4-6-1.5S10 8 12 8zm0 0c2-4 6-4 6-1.5S14 8 12 8z"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
    chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
  },
  svgIcon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ""}</svg>`,
  ACCENTS = [
    ["#3d7a5c", "Evkalipt"],
    ["#085d30", "Eco Aroma"],
    ["#2f6b3f", "Yashil"],
    ["#0f766e", "Firuza"],
    ["#2a5bd7", "Ko'k"],
    ["#6d3fc0", "Binafsha"],
    ["#b4235a", "Malina"],
    ["#b8691c", "Qahrabo"],
    ["#9a7b2f", "Oltin"],
    ["#262626", "Qora"],
  ],
  SIDE_COLORS = [
    ["#22392f", "Mox"],
    ["#06331c", "Eco Aroma"],
    ["#16211a", "To'q yashil"],
    ["#111418", "Qora"],
    ["#14213d", "To'q ko'k"],
    ["#2a1630", "Olxo'ri"],
    ["#3a2a1a", "Kofe"],
  ],
  BG_PRESETS = {
    sage: ["Shalfey", "#eef2ec", "#111814"],
    mint: ["Yalpiz", "#f5f6f2", "#141812"],
    plain: ["Oq", "#f7f7f7", "#151515"],
    warm: ["Iliq", "#f8f3ec", "#18140f"],
    cool: ["Salqin", "#f1f4f8", "#11151b"],
    rose: ["Pushti", "#fbf2f4", "#1a1215"],
  },
  THEME_DEFAULT = {
    mode: "auto",
    accent: "#3d7a5c",
    side: "#22392f",
    bg: "sage",
    icons: "emoji",
    logo: "logo.png",
    v: 2,
  };
function hexRgb(n) {
  let e = /^#?([0-9a-f]{6})$/i.exec(n || "");
  if (!e) return [47, 107, 63];
  let t = parseInt(e[1], 16);
  return [(t >> 16) & 255, (t >> 8) & 255, t & 255];
}
function luminance(n) {
  return hexRgb(n)
    .map((e) => ((e /= 255), e <= 0.03928 ? e / 12.92 : Math.pow((e + 0.055) / 1.055, 2.4)))
    .reduce((e, t, i) => e + t * [0.2126, 0.7152, 0.0722][i], 0);
}
function mixColor(n, e, t) {
  let i = hexRgb(n),
    r = hexRgb(e);
  return (
    "#" +
    i
      .map((s, o) =>
        Math.round(s + (r[o] - s) * t)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")
  );
}
function themeCss(n) {
  n = {
    ...THEME_DEFAULT,
    ...(n || {}),
  };
  let e = BG_PRESETS[n.bg] || BG_PRESETS.mint,
    t = n.accent,
    i = luminance(t) > 0.35 ? "#111" : "#fff",
    r = luminance(t) < 0.18 ? mixColor(t, "#ffffff", 0.45) : t,
    s = luminance(r) > 0.35 ? "#0f1a10" : "#fff",
    o = `--accent:${t};--accent-fg:${i};--accent-soft:${mixColor(t, "#ffffff", 0.86)};--ok:${t};--side-act:${t};--side-bg:${n.side};--bg:${e[1]};`,
    c = `--accent:${r};--accent-fg:${s};--accent-soft:${mixColor(r, "#000000", 0.72)};--ok:${r};--side-act:${mixColor(t, "#000000", 0.15)};--side-bg:${n.side};--bg:${e[2]};`;
  return `:root{${o}}@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){${c}}}:root[data-theme="dark"]{${c}}`;
}
function applyTheme(n) {
  let raw = n || {};
  n = {
    ...THEME_DEFAULT,
    ...raw,
  };
  raw.v !== 2 &&
    ((n.accent = THEME_DEFAULT.accent), (n.side = THEME_DEFAULT.side), (n.bg = THEME_DEFAULT.bg), (n.custom = !1));
  // custom: rahbar rang/fon/panelni o'zi tanlagan — standart (binafsha) dizayn o'rniga shu ranglar ishlatiladi.
  document.documentElement.classList.toggle("theme-custom", !!n.custom);
  let e = themeCss(n);
  ((qsel("#themeVars").textContent = e),
    xDevMode()
      ? document.documentElement.setAttribute("data-theme", xDevMode())
      : n.mode === "auto"
        ? document.documentElement.dataset.tgScheme
          ? document.documentElement.setAttribute("data-theme", document.documentElement.dataset.tgScheme)
          : document.documentElement.removeAttribute("data-theme")
        : document.documentElement.setAttribute("data-theme", n.mode),
    xModeIcons(),
    document.documentElement.classList.toggle("icons-line", n.icons === "line"),
    document.querySelectorAll("#bnav i[data-ico]").forEach((r) => {
      r.innerHTML = n.icons === "line" || (typeof xNavStyle == "function" && xNavStyle() !== "oddiy") ? svgIcon(r.dataset.ico) : r.dataset.emo;
    }),
    document.querySelectorAll("#tabs .ti").forEach((r) => {
      r.innerHTML || (r.innerHTML = svgIcon(r.dataset.ico));
    }),
    document.querySelectorAll(".brandmark").forEach((r) => {
      r.outerHTML = n.logo
        ? `<img class="brandlogo brandmark" src="${n.logo}" alt="">`
        : '<span class="drop brandmark" aria-hidden="true"></span>';
    }));
  let t = document.querySelector("link[rel=icon]");
  t && n.logo && (t.href = n.logo);
  let i = document.querySelector("meta[name=theme-color]");
  i && (i.content = n.side);
  try {
    localStorage.setItem(
      "eco.theme",
      JSON.stringify({
        css: e,
        mode: n.mode,
        line: n.icons === "line",
        logo: n.logo,
        custom: !!n.custom,
      }),
    );
  } catch {}
}
// Qurilmadagi ☀️/🌙 tanlovi (eco.mode, do'kon bilan umumiy) — rahbar sozlamasidan ustun.
function xDevMode() {
  try {
    let v = localStorage.getItem("eco.mode");
    return v === "dark" || v === "light" ? v : null;
  } catch (e) {
    return null;
  }
}
function xIsDark() {
  let a = document.documentElement.getAttribute("data-theme");
  return a ? a === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
}
function xModeIcons() {
  let d = xIsDark();
  document.querySelectorAll(".modebtn").forEach((b) => {
    b.textContent = b.closest(".mtop") ? (d ? "\u2600\uFE0F" : "\u{1F319}") : d ? "\u2600\uFE0F Yorug' rejim" : "\u{1F319} Tungi rejim";
    b.setAttribute("aria-label", d ? "Yorug' rejimga o'tish" : "Tungi rejimga o'tish");
  });
}
var themeDraft = null;
function themeSettingsHtml() {
  let raw = themeDraft || state.settings.theme || {},
    n = {
      ...THEME_DEFAULT,
      ...raw,
    };
  raw.v !== 2 &&
    ((n.accent = THEME_DEFAULT.accent), (n.side = THEME_DEFAULT.side), (n.bg = THEME_DEFAULT.bg), (n.custom = !1));
  let pick = (k, v) => !!n.custom && n[k] === v;
  return `<div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-h"><h2>Ko'rinish (dizayn)</h2></div><div class="panel-b" style="display:grid;gap:16px">
   <div><div class="l" style="margin-bottom:6px">Logotip (kassada, ilovada va kirish oynasida chiqadi)</div>
     <div style="display:flex;gap:12px;align-items:center">${n.logo ? `<img src="${n.logo}" alt="" style="width:64px;height:64px;border-radius:14px;object-fit:cover;background:#fff;border:1px solid var(--line)">` : `<span class="muted">Logotip yo'q</span>`}
     <label class="btn" for="thLogo" style="display:inline-block">Logotip yuklash<input type="file" id="thLogo" accept="image/*" hidden></label>${n.logo ? '<button class="btn sm" data-th="logo:">Olib tashlash</button>' : '<button class="btn sm" data-th="logo:logo.png">Eco Aroma logosi</button>'}</div></div>
   <div><div class="l" style="margin-bottom:6px">Rejim</div><span class="seg">${[
     ["auto", "Avto"],
     ["light", "Yorug'"],
     ["dark", "Qorong'i"],
   ]
     .map(([e, t]) => `<button data-th="mode:${e}" aria-pressed="${n.mode === e}">${t}</button>`)
     .join("")}</span></div>
   <div class="note">${n.custom ? "Siz tanlagan ranglar ishlatilmoqda. \xABStandartga qaytarish\xBB \u2014 standart dizaynga qaytaradi." : "Hozir standart dizayn (binafsha urg'u, oq yon panel). Quyidan rang, panel yoki fon tanlasangiz \u2014 o'shalar ishlatiladi."}</div>
   <div><div class="l" style="margin-bottom:6px">Asosiy rang (tugmalar, grafiklar)</div><div class="swatches">${ACCENTS.map(([e, t]) => `<button data-th="accent:${e}" aria-pressed="${pick("accent", e)}" style="background:${e}" aria-label="${t}" title="${t}"></button>`).join("")}<input type="color" id="thAccent" value="${n.accent}" aria-label="Boshqa rang"></div></div>
   <div><div class="l" style="margin-bottom:6px">Yon panel va tepa paneli rangi</div><div class="swatches">${SIDE_COLORS.map(([e, t]) => `<button data-th="side:${e}" aria-pressed="${pick("side", e)}" style="background:${e}" aria-label="${t}" title="${t}"></button>`).join("")}<input type="color" id="thSide" value="${n.side}" aria-label="Boshqa rang"></div></div>
   <div><div class="l" style="margin-bottom:6px">Orqa fon</div><div class="bgopt">${Object.entries(BG_PRESETS)
     .map(
       ([e, [t, i]]) =>
         `<button data-th="bg:${e}" aria-pressed="${pick("bg", e)}" style="background:${i}">${t}</button>`,
     )
     .join("")}</div></div>
   <div><div class="l" style="margin-bottom:6px">Ikonkalar</div><span class="seg"><button data-th="icons:emoji" aria-pressed="${n.icons === "emoji"}">\u{1F3E0} Rangli</button><button data-th="icons:line" aria-pressed="${n.icons === "line"}">Chiziqli</button></span></div>
   <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="savetheme">Dizaynni saqlash</button><button class="btn" data-act="resettheme">Standartga qaytarish</button></div>
   <div class="note">O'zgarishlar darhol ko'rinadi. \xABSaqlash\xBB bosilgach, barcha kompyuter va telefonlarda shu dizayn bo'ladi.</div>
  </div></div>`;
}
function setThemeDraft(n, e) {
  ((themeDraft = {
    ...THEME_DEFAULT,
    ...(themeDraft || state.settings.theme || {}),
    [n]: e,
    ...(n === "accent" || n === "side" || n === "bg" ? { custom: !0 } : {}),
  }),
    applyTheme(themeDraft),
    render());
}
document.addEventListener("click", (n) => {
  let e = n.target.closest("[data-th]");
  if (!e || !isOwner()) return;
  let t = e.dataset.th.indexOf(":");
  setThemeDraft(e.dataset.th.slice(0, t), e.dataset.th.slice(t + 1));
});
document.addEventListener("input", (n) => {
  isOwner() &&
    (n.target.id === "thAccent" &&
      ((themeDraft = {
        ...THEME_DEFAULT,
        ...(themeDraft || state.settings.theme || {}),
        accent: n.target.value,
        custom: !0,
      }),
      applyTheme(themeDraft)),
    n.target.id === "thSide" &&
      ((themeDraft = {
        ...THEME_DEFAULT,
        ...(themeDraft || state.settings.theme || {}),
        side: n.target.value,
        custom: !0,
      }),
      applyTheme(themeDraft)));
});
document.addEventListener(
  "change",
  async (n) => {
    if (n.target.id === "thLogo" && n.target.files[0] && isOwner()) {
      try {
        let e = await shrinkImage(n.target.files[0], 256);
        setThemeDraft("logo", e);
      } catch {
        toast("Rasmni o'qib bo'lmadi");
      }
      n.target.value = "";
    }
  },
  !0,
);
function renderHeader() {
  ((qsel("#shopName").textContent = state.settings.shopName || DEF_SHOP),
    (qsel("#whoName").textContent = state.seller || "\u2014"),
    (qsel("#whoRole").textContent = isOwner() ? "Rahbar" : "Sotuvchi"),
    document.querySelectorAll("#tabs [data-owner]").forEach((n) => {
      n.hidden = !isOwner();
    }),
    document.querySelectorAll("#bnav [data-owner]").forEach((n) => {
      n.hidden = !isOwner();
    }),
    qsel("#mShop") &&
      ((qsel("#mShop").textContent = state.settings.shopName || DEF_SHOP),
      (qsel("#mWho").textContent = state.seller || "")),
    xPermUI(),
    xSubBanner());
}
function shrinkImage(n, e = 320) {
  return new Promise((t, i) => {
    let r = URL.createObjectURL(n),
      s = new Image();
    ((s.onload = () => {
      let o = Math.min(1, e / Math.max(s.width, s.height)),
        c = document.createElement("canvas");
      ((c.width = Math.round(s.width * o)),
        (c.height = Math.round(s.height * o)),
        c.getContext("2d").drawImage(s, 0, 0, c.width, c.height),
        URL.revokeObjectURL(r));
      let l = 0.8,
        h = c.toDataURL("image/webp", l);
      h.startsWith("data:image/webp") || (h = c.toDataURL("image/jpeg", l));
      let f = h.slice(5, h.indexOf(";"));
      for (; h.length > 6e4 && l > 0.35;) ((l -= 0.1), (h = c.toDataURL(f, l)));
      t(h);
    }),
      (s.onerror = () => {
        (URL.revokeObjectURL(r), i(new Error("img")));
      }),
      (s.src = r));
  });
}
var initials = (n) =>
    esc(
      String(n || "?")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((e) => e[0] || "")
        .join("")
        .toUpperCase(),
    ),
  hasCamScanner = () =>
    "BarcodeDetector" in window && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia),
  camStream = null;
async function camScan(n) {
  if (!hasCamScanner()) {
    toast("Bu qurilmada kamera skaneri ishlamaydi (Android Chrome kerak)");
    return;
  }
  let e = qsel("#camRoot");
  e.innerHTML = `<div class="cam"><video playsinline muted></video><div class="frame"></div><div class="bar"><span id="camMsg">Shtrix-kodni ramkaga to'g'rilang\u2026</span><button class="btn" data-camclose>Yopish</button></div></div>`;
  let t;
  try {
    t = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: "environment",
      },
    });
  } catch {
    ((e.innerHTML = ""), toast("Kameraga ruxsat berilmadi"));
    return;
  }
  let i = e.querySelector("video");
  ((i.srcObject = t), await i.play().catch(() => {}));
  let r;
  try {
    r = new BarcodeDetector({
      formats: ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "itf", "qr_code"],
    });
  } catch {
    r = new BarcodeDetector();
  }
  let s = !0;
  camStream = () => {
    ((s = !1), t.getTracks().forEach((c) => c.stop()), (e.innerHTML = ""), (camStream = null));
  };
  let o = async () => {
    if (s) {
      try {
        let c = await r.detect(i);
        if (c && c[0] && c[0].rawValue) {
          let l = c[0].rawValue;
          try {
            navigator.vibrate && navigator.vibrate(60);
          } catch {}
          (camStream(), n(l));
          return;
        }
      } catch {}
      setTimeout(o, 250);
    }
  };
  o();
}
document.addEventListener("click", (n) => {
  n.target.closest("[data-camclose]") && camStream && camStream();
});
function onBarcode(n) {
  if (xCertScan(n)) return !0;
  let e = activeProducts().find((i) => hasBc(i, n));
  if (e) return (addToCart(e), (state.q = ""), render(!0), !0);
  let t = activeProducts().filter((i) => (i.name || "").toLowerCase().includes(n.toLowerCase()));
  return t.length === 1
    ? (addToCart(t[0]), (state.q = ""), render(!0), !0)
    : (t.length || toast(`"${n}" topilmadi`), !1);
}
function pT(n) {
  return '"' + String(n ?? "").replace(/"/g, '""') + '"';
}
function mT() {
  let n = [["Nomi", "Shtrix-kod", "Toifa", "Kirim narxi", "Sotuv narxi", "Qoldiq", "Kam qoldi chegarasi"]];
  (activeProducts().forEach((e) =>
    n.push([e.name, bcs(e).join(", "), e.cat || "", num(e.cost), num(e.price), num(e.qty), num(e.min || 3)]),
  ),
    downloadFile(
      `tovarlar-${fmtDay(Date.now())}.csv`,
      "\uFEFF" +
        n.map((e) => e.map(pT).join(";")).join(`\r
`),
      "text/csv",
    ));
}
function gT(n) {
  n = n.replace(/^﻿/, "");
  let e = n.split(/\r?\n/)[0] || "",
    t = e.split(";").length >= e.split(",").length ? ";" : e.includes("	") ? "	" : ",",
    i = [],
    r = [],
    s = "",
    o = !1;
  for (let c = 0; c < n.length; c++) {
    let l = n[c];
    o
      ? l === '"'
        ? n[c + 1] === '"'
          ? ((s += '"'), c++)
          : (o = !1)
        : (s += l)
      : l === '"'
        ? (o = !0)
        : l === t
          ? (r.push(s), (s = ""))
          : l ===
              `
`
            ? (r.push(s.replace(/\r$/, "")), i.push(r), (r = []), (s = ""))
            : (s += l);
  }
  return (
    (s || r.length) && (r.push(s.replace(/\r$/, "")), i.push(r)),
    i.filter((c) => c.some((l) => String(l).trim()))
  );
}
async function yT(n) {
  let e = gT(await n.text());
  if (e.length < 2) {
    toast("Faylda tovar topilmadi");
    return;
  }
  let t = e[0].map((p) => String(p).trim().toLowerCase()),
    i = new Set(),
    r = (...p) => {
      for (let y of p) {
        let S = t.findIndex((x, N) => !i.has(N) && x.includes(y));
        if (S >= 0) return (i.add(S), S);
      }
      return -1;
    },
    s = {};
  if (
    ((s.bar = r("shtrix", "barcode", "\u0448\u0442\u0440\u0438\u0445", "kod")),
    (s.cost = r("kirim", "cost", "\u0441\u0435\u0431\u0435\u0441\u0442", "\u0437\u0430\u043A\u0443\u043F")),
    (s.price = r("sotuv", "price", "\u0446\u0435\u043D\u0430", "narx")),
    (s.min = r("kam", "min")),
    (s.name = r("nom", "name", "\u043D\u0430\u0438\u043C\u0435\u043D", "\u0442\u043E\u0432\u0430\u0440")),
    (s.cat = r("toifa", "kateg", "cat", "\u043A\u0430\u0442\u0435\u0433")),
    (s.qty = r("qoldiq", "qty", "soni", "\u043E\u0441\u0442\u0430\u0442", "\u043A\u043E\u043B")),
    s.name < 0)
  ) {
    toast('"Nomi" ustuni topilmadi');
    return;
  }
  let o = e
      .slice(1)
      .map((p) => ({
        name: String(p[s.name] || "").trim(),
        ...bcSplit(s.bar >= 0 ? p[s.bar] : ""),
        cat: s.cat >= 0 ? String(p[s.cat] || "").trim() : "",
        cost: s.cost >= 0 ? num(p[s.cost]) : null,
        price: s.price >= 0 ? num(p[s.price]) : null,
        qty: s.qty >= 0 && String(p[s.qty]).trim() !== "" ? num(p[s.qty]) : null,
        min: s.min >= 0 ? num(p[s.min]) : null,
      }))
      .filter((p) => p.name),
    c = Object.values(state.products).filter((p) => !p.archived),
    l = (p) =>
      bcs(p)
        .map((b) => c.find((y) => hasBc(y, b)))
        .find(Boolean) || c.find((y) => (y.name || "").trim().toLowerCase() === p.name.toLowerCase()),
    // Fayl ichida bir tovar ikki qatorda bo'lsa — ikkinchisi yangi tovar emas, birinchisini yangilaydi.
    upd = o.map((p) => {
      let m = l(p);
      m || c.push({ id: "", name: p.name, barcode: p.barcode, barcodes: p.barcodes || [] });
      return !!m;
    }),
    h = o.filter((p, i) => upd[i]),
    f = o.filter((p, i) => !upd[i]);
  ((state._imp2 = {
    items: o,
    add: f.length,
    upd: h.length,
  }),
    openModal(
      "Exceldan yuklash",
      `<div class="note">Faylda <b>${o.length}</b> ta tovar: <b>${f.length}</b> ta yangi qo'shiladi, <b>${h.length}</b> ta mavjud tovar yangilanadi (narx, toifa${s.qty >= 0 ? ", qoldiq" : ""}).</div>
   ${s.qty >= 0 ? `<div class="note">Qoldiq o'zgarishlari \xABQoldiq tarixi\xBBga \xABExcel import\xBB deb yoziladi.</div>` : ""}
   <div class="tbl-wrap" style="max-height:40vh"><table class="t"><thead><tr><th>Nomi</th><th>Shtrix-kod</th><th class="r">Narx</th><th class="r">Qoldiq</th><th></th></tr></thead><tbody>${o
     .slice(0, 50)
     .map(
       (p) =>
         `<tr><td>${esc(p.name)}</td><td class="num">${esc(p.barcode)}</td><td class="r num">${p.price == null ? "\u2014" : money(p.price)}</td><td class="r num">${p.qty == null ? "\u2014" : money(p.qty)}</td><td>${upd[o.indexOf(p)] ? '<span class="pill">yangilanadi</span>' : '<span class="pill ok">yangi</span>'}</td></tr>`,
     )
     .join("")}</tbody></table></div>`,
      '<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-act="doimport2">Yuklash</button>',
    ));
}
async function vT() {
  let n = state._imp2;
  if (!n || !isOwner()) return;
  let e = Object.values(state.products).filter((r) => !r.archived),
    t = 0,
    i = (r) =>
      bcs(r)
        .map((b) => e.find((s) => hasBc(s, b)))
        .find(Boolean) || e.find((s) => (s.name || "").trim().toLowerCase() === r.name.toLowerCase());
  for (let r of n.items) {
    let s = i(r);
    if (s) {
      let o = {};
      (bcMerge(s, r, o),
        r.cat && (o.cat = r.cat),
        r.cost != null && (o.cost = r.cost),
        r.price != null && (o.price = r.price),
        r.min && (o.min = r.min),
        r.qty != null &&
          r.qty !== num(s.qty) &&
          ((o.qty = incBy(r.qty - num(s.qty))),
          await dbSet("stockLog", newId(), {
            pid: s.id,
            name: s.name,
            from: num(s.qty),
            to: r.qty,
            delta: r.qty - num(s.qty),
            why: "Excel import",
            who: state.seller,
            ts: Date.now(),
          })),
        Object.keys(o).length && (await dbUpdate("products", s.id, o)));
    } else {
      let o = newId();
      e.push({ id: o, name: r.name, barcode: r.barcode, barcodes: r.barcodes || [], qty: r.qty || 0 });
      (await dbSet("products", o, {
        name: r.name,
        barcode: r.barcode,
        barcodes: r.barcodes || [],
        cat: r.cat,
        cost: r.cost || 0,
        price: r.price || 0,
        qty: r.qty || 0,
        min: r.min || 3,
        created: Date.now(),
      }),
        r.qty &&
          (await dbSet("stockLog", newId(), {
            pid: o,
            name: r.name,
            from: 0,
            to: r.qty,
            delta: r.qty,
            why: "Excel import",
            who: state.seller,
            ts: Date.now(),
          })));
    }
    t++;
  }
  ((state._imp2 = null), closeModal(), toast(`${t} ta tovar yuklandi`));
}
var isMobile = () => window.matchMedia("(max-width:760px)").matches;
var xTouch = () => window.matchMedia("(pointer:coarse)").matches;
// Telegram ichidagi kassa telefonda 3 qadam: 1 Tovarlar -> 2 Mijoz -> 3 To'lov.
var xSteps = () => xSaleOnly && window.matchMedia("(max-width:900px)").matches;
document.addEventListener("click", (n) => {
  let e = n.target.closest("#bnav button");
  if (e) {
    if (e.dataset.more !== void 0) {
      let t = [
        ["mijozlar", "\u{1F465} Mijozlar"],
        ["hisobot", "\u{1F4CA} Hisobot"],
        ["inventar", "\u{1F4CB} Inventarizatsiya"],
        ["kassa", "\u{1F4B5} Kassa va xarajatlar"],
        ...(isOwner()
          ? [
              ["taminot", "\u{1F69A} Yetkazib beruvchilar"],
              ["marketing", "\u{1F381} Aksiya va mijozlar"],
              ["tahlil", "\u{1F4C8} Tahlil"],
              ["sozlama", "\u2699\uFE0F Sozlamalar va zaxira"],
            ]
          : []),
      ].filter((x) => xTabOk(x[0]));
      openModal(
        "Bo'limlar",
        `<div class="sheet">${t.map(([i, r]) => `<button data-gotab="${i}">${r}</button>`).join("")}<button type="button" onclick="xNavSheet()">\u{1F3A8} Pastki menyu ko'rinishi</button>${xTgKassa && isOwner() ? '<button type="button" onclick="xTgSaleToggle()">\u{1F6D2} Telegram\'da faqat Sotuv oynasi</button>' : ""}</div>`,
      );
      return;
    }
    (switchTab(e.dataset.tab), window.scrollTo(0, 0));
  }
});
document.addEventListener("click", (n) => {
  let e = n.target.closest("[data-gotab]");
  e && (closeModal(), switchTab(e.dataset.gotab), window.scrollTo(0, 0));
});
function _T(n) {
  let e = new Date();
  (e.setHours(0, 0, 0, 0), e.setDate(e.getDate() - n));
  let t = new Date(e);
  return (t.setDate(t.getDate() + 1), [e.getTime(), t.getTime()]);
}
function salesSummary(n, e) {
  let t = state.sales.filter((s) => s.ts >= n && s.ts < e),
    i = t.reduce((s, o) => s + num(o.total), 0),
    r = t.reduce((s, o) => s + (o.items || []).reduce((c, l) => c + num(l.cost) * num(l.qty), 0), 0);
  return {
    L: t,
    total: i,
    cnt: t.length,
    profit: i - r,
    cash: t.reduce((s, o) => s + num(o.cash), 0),
    card: t.reduce((s, o) => s + num(o.card), 0),
    debt: t.reduce((s, o) => s + num(o.debt), 0),
    cb: t.reduce((s, o) => s + num(o.cbUsed), 0),
    disc: t.reduce((s, o) => s + num(o.discount), 0),
  };
}
function trendBadge(n, e, t) {
  if (!e) return n ? '<span class="trend up">yangi</span>' : "";
  let i = Math.round(((n - e) / e) * 100);
  return `<span class="trend ${i >= 0 ? "up" : "down"}">${i >= 0 ? "\u25B2" : "\u25BC"} ${Math.abs(i)}% ${t}</span>`;
}
var shortMoney = (n) =>
    n >= 1e6
      ? Math.round(n / 1e5) / 10 + " mln"
      : n >= 1e3
        ? Math.round(n / 1e3) + " ming"
        : String(Math.round(n)),
  MONTHS = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];
function periodRange(n) {
  let e = _T(0)[0],
    t = 864e5;
  if (n === "7")
    return {
      a: e - 6 * t,
      b: e + t,
      n: 7,
      lbl: "o'tgan haftaga",
      title: "Oxirgi 7 kun",
    };
  if (n === "30")
    return {
      a: e - 29 * t,
      b: e + t,
      n: 30,
      lbl: "o'tgan 30 kunga",
      title: "Oxirgi 30 kun",
    };
  if (n === "m") {
    let i = new Date(),
      r = new Date(i.getFullYear(), i.getMonth(), 1).getTime(),
      s = Math.round((e + t - r) / t);
    return {
      a: r,
      b: e + t,
      n: s,
      lbl: "o'tgan oyga",
      title: "Shu oy",
      prevA: new Date(i.getFullYear(), i.getMonth() - 1, 1).getTime(),
    };
  }
  return {
    a: e,
    b: e + t,
    n: 1,
    lbl: "kechaga",
    title: "Bugun",
  };
}
var chartData = [];
function lineChart(n, e, t = 170) {
  chartData[n] = e;
  let i = isMobile() ? 360 : 640,
    r = t,
    s = 44,
    o = 10,
    c = 12,
    l = 24,
    h = Math.max(1, ...e.map(($) => $.v)),
    f = Math.pow(10, Math.floor(Math.log10(h))),
    p = Math.ceil(h / f) * f,
    y = ($) => s + (e.length < 2 ? 0 : ($ * (i - s - o)) / (e.length - 1)),
    S = ($) => c + (r - c - l) * (1 - $ / p),
    x = e.map(($, Y) => `${y(Y).toFixed(1)},${S($.v).toFixed(1)}`),
    N = [0, 0.5, 1]
      .map(
        ($) =>
          `<line class="gl" x1="${s}" x2="${i - o}" y1="${S(p * $)}" y2="${S(p * $)}"/><text x="${s - 6}" y="${S(p * $) + 4}" text-anchor="end">${shortMoney(p * $)}</text>`,
      )
      .join(""),
    P = Math.ceil(e.length / (isMobile() ? 4 : 7)),
    F = e
      .map(($, Y) =>
        Y % P === 0 || Y === e.length - 1
          ? `<text x="${y(Y)}" y="${r - 6}" text-anchor="middle">${esc($.lbl)}</text>`
          : "",
      )
      .join(""),
    z = `M${y(0)},${S(0)} L${x.join(" L")} L${y(e.length - 1)},${S(0)} Z`;
  return `<div class="vz" data-vz="${n}" data-w="${i}" data-l="${s}" data-r="${o}"><svg viewBox="0 0 ${i} ${r}" role="img" aria-label="Savdo grafigi">${N}<path class="ar" d="${z}"/><polyline class="ln" points="${x.join(" ")}"/>${e.length <= 31 ? e.map(($, Y) => `<circle class="dot" cx="${y(Y)}" cy="${S($.v)}" r="${Y === e.length - 1 ? 4 : 0}"/>`).join("") : ""}${F}<line class="cross" x1="0" x2="0" y1="${c}" y2="${r - l}" visibility="hidden"/><circle class="dot hov" r="5" cx="0" cy="0" visibility="hidden"/><rect class="hit" x="${s}" y="0" width="${i - s - o}" height="${r}"/></svg><div class="tip" hidden></div></div>`;
}
function barChart(n, e, t = 150) {
  chartData[n] = e;
  let i = isMobile() ? 360 : 640,
    r = t,
    s = 44,
    o = 12,
    c = 24,
    l = Math.max(1, ...e.map((N) => N.v)),
    h = Math.pow(10, Math.floor(Math.log10(l))),
    f = Math.ceil(l / h) * h,
    p = (i - s - 6) / e.length,
    y = (N) => o + (r - o - c) * (1 - N / f),
    S = [0, 0.5, 1]
      .map(
        (N) =>
          `<line class="gl" x1="${s}" x2="${i}" y1="${y(f * N)}" y2="${y(f * N)}"/><text x="${s - 6}" y="${y(f * N) + 4}" text-anchor="end">${shortMoney(f * N)}</text>`,
      )
      .join(""),
    x = e
      .map((N, P) => {
        let F = s + P * p + 1,
          z = Math.max(2, p - 2),
          $ = y(N.v),
          Y = Math.max(0, y(0) - $),
          ne = Math.min(4, z / 2, Y),
          Z =
            Y > 0
              ? `M${F},${y(0)} V${$ + ne} Q${F},${$} ${F + ne},${$} H${F + z - ne} Q${F + z},${$} ${F + z},${$ + ne} V${y(0)} Z`
              : "";
        return `${Z ? `<path class="bar${N.hl ? " hl" : ""}" d="${Z}"/>` : ""}<rect class="hit" data-i="${P}" x="${s + P * p}" y="${o}" width="${p}" height="${r - o - c}"/>${e.length <= (isMobile() ? 8 : 14) || P % Math.ceil(e.length / (isMobile() ? 7 : 12)) === 0 ? `<text x="${F + z / 2}" y="${r - 6}" text-anchor="middle">${esc(N.lbl)}</text>` : ""}`;
      })
      .join("");
  return `<div class="vz" data-vzb="${n}"><svg viewBox="0 0 ${i} ${r}" role="img" aria-label="Ustunli grafik">${S}${x}</svg><div class="tip" hidden></div></div>`;
}
function hbarChart(n, e) {
  let t = Math.max(1, ...n.map((i) => i[1]));
  return `<div class="hbar">${n.map(([i, r, s]) => `<div><span>${esc(i)}${s ? ` <span class="muted num">${s}</span>` : ""}</span><b class="num">${e ? e(r) : money(r)}</b><em><i style="width:${Math.max(2, Math.round((r / t) * 100))}%"></i></em></div>`).join("")}</div>`;
}
function showTip(n, e, t, i) {
  let r = n.querySelector(".tip");
  ((r.innerHTML = e),
    (r.hidden = !1),
    (r.style.left = Math.max(70, Math.min(n.clientWidth - 70, t)) + "px"),
    (r.style.top = i + "px"));
}
document.addEventListener("pointermove", (n) => {
  let e = n.target.closest(".vz[data-vz]");
  if (
    (document.querySelectorAll(".vz[data-vz]").forEach((i) => {
      if (i !== e) {
        let r = i.querySelector(".tip");
        (r && (r.hidden = !0),
          i.querySelectorAll(".cross,.hov").forEach((s) => s.setAttribute("visibility", "hidden")));
      }
    }),
    e)
  ) {
    let i = chartData[e.dataset.vz];
    if (!i) return;
    let r = e.querySelector("svg"),
      s = r.getBoundingClientRect(),
      o = +e.dataset.w,
      c = +e.dataset.l,
      l = +e.dataset.r,
      h = s.width / o,
      f = (n.clientX - s.left) / h,
      p = Math.max(
        0,
        Math.min(i.length - 1, Math.round((f - c) / ((o - c - l) / Math.max(1, i.length - 1)))),
      ),
      y = r.querySelector("polyline").getAttribute("points").split(" ")[p].split(",").map(Number),
      S = r.querySelector(".cross"),
      x = r.querySelector(".hov");
    (S.setAttribute("x1", y[0]),
      S.setAttribute("x2", y[0]),
      S.setAttribute("visibility", "visible"),
      x.setAttribute("cx", y[0]),
      x.setAttribute("cy", y[1]),
      x.setAttribute("visibility", "visible"),
      showTip(e, i[p].tip, y[0] * h, y[1] * h));
  }
  let t = n.target.closest(".vz[data-vzb] .hit");
  if (
    (document.querySelectorAll(".vz[data-vzb]").forEach((i) => {
      if (!t || !i.contains(t)) {
        let r = i.querySelector(".tip");
        r && (r.hidden = !0);
      }
    }),
    t)
  ) {
    let i = t.closest(".vz"),
      r = chartData[i.dataset.vzb][+t.dataset.i],
      s = t.getBoundingClientRect(),
      o = i.getBoundingClientRect();
    showTip(i, r.tip, s.left - o.left + s.width / 2, Math.max(20, s.top - o.top + s.height * 0.3));
  }
});
document.addEventListener(
  "pointerleave",
  (n) => {
    document.querySelectorAll(".vz .tip").forEach((e) => (e.hidden = !0));
  },
  !0,
);

