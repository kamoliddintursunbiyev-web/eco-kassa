/* ===== Bosh sahifa tepasi («Oltin» dizayn): uchta asosiy karta, haftalik savdo ustunlari, oylik maqsad halqasi ===== */
var KICO = {
  sum: '<path d="M12 2v20M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/>',
  up: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  rc: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
};
var kIco = (k) => `<svg viewBox="0 0 24 24" aria-hidden="true">${KICO[k]}</svg>`;
function xWeekBars() {
  let d0 = _T(0)[0] + 864e5,
    w = 7 * 864e5,
    n = Math.max(1, Math.min(6, Math.floor(LIVE_DAYS / 7))),
    rows = [];
  for (let i = n - 1; i >= 0; i--) {
    let b = d0 - i * w,
      a = b - w;
    rows.push({ v: salesSummary(a, b).total, lbl: i === 0 ? "Shu hafta" : i + " hafta oldin", a });
  }
  let mx = Math.max(1, ...rows.map((x) => x.v)),
    top = rows.reduce((m, x, i) => (x.v > rows[m].v ? i : m), 0);
  return `<div class="wbars" role="img" aria-label="Oxirgi ${n} hafta savdosi">${rows
    .map(
      (x, i) =>
        `<div class="${i === top && x.v ? "top" : ""}" title="${esc(x.lbl)}: ${money(x.v)} so'm"><em>${x.v ? shortMoney(x.v) : ""}</em><i style="height:${Math.max(2, Math.round((x.v / mx) * 100))}%"></i><span>${i === n - 1 ? "Shu" : "H" + (i + 1)}</span></div>`,
    )
    .join("")}</div>`;
}
function xMonthGoal() {
  let now = new Date(),
    a = new Date(now.getFullYear(), now.getMonth(), 1).getTime(),
    pa = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime(),
    cur = salesSummary(a, Date.now() + 864e5).total,
    set = num((state.settings || {}).monthGoal),
    prev = salesSummary(pa, a).total,
    goal = set || prev,
    pct = goal ? Math.round((cur / goal) * 100) : 0,
    R = 52,
    C = 2 * Math.PI * R,
    off = C * (1 - Math.min(1, pct / 100));
  return `<button class="ring" type="button" ${isOwner() ? 'onclick="xGoalEdit()"' : "disabled"} aria-label="Oylik maqsad: ${pct}%">
   <span class="rw"><svg viewBox="0 0 128 128" aria-hidden="true"><defs><linearGradient id="ringG" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffe58f"/><stop offset="1" stop-color="#f6a400"/></linearGradient></defs>
   <circle class="tr" cx="64" cy="64" r="${R}" stroke-width="12"/><circle class="pg" cx="64" cy="64" r="${R}" stroke-width="12" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/></svg>
   <span class="lbl"><b>${goal ? pct + "%" : "\u2014"}</b><small>${goal ? shortMoney(cur) + " / " + shortMoney(goal) : "maqsad qo'yilmagan"}</small></span></span>
   <small class="muted" style="margin-top:8px">${set ? "O'zingiz qo'ygan maqsad" : goal ? "Maqsad: o'tgan oy savdosi" : isOwner() ? "Bosib, maqsad qo'ying" : ""}</small></button>`;
}
window.xGoalEdit = () => {
  if (!isOwner()) return;
  openModal(
    "Oylik savdo maqsadi",
    `<label class="l" for="goalV">Shu oy uchun maqsad (so'm). 0 — o'tgan oy savdosi maqsad bo'ladi.<input id="goalV" class="f num" inputmode="numeric" value="${num((state.settings || {}).monthGoal) || ""}"></label>`,
    `<button class="btn primary" type="button" onclick="xGoalSave()">Saqlash</button><button class="btn" data-close="x">Bekor</button>`,
  );
};
window.xGoalSave = async () => {
  let v = Math.max(0, Math.round(num(qsel("#goalV").value)));
  try {
    await dbUpdate("meta", "settings", { monthGoal: v });
    state.settings.monthGoal = v;
    closeModal();
    render();
  } catch {
    toast("Saqlab bo'lmadi");
  }
};
function xHomeTop(t, r, n) {
  let k = (ico, cls, label, val, unit, tr) =>
    `<div class="kpi"><div class="kh"><span class="ki ${cls}">${kIco(ico)}</span>${label}</div><div class="kv"><b>${val}</b>${unit ? `<small>${unit}</small>` : ""}${tr}</div></div>`;
  return `<div class="kbig">
   ${k("sum", "g", "Savdo", money(t.total), "so'm", trendBadge(t.total, r.total, ""))}
   ${k("up", "v", "Foyda", money(t.profit), "so'm", trendBadge(t.profit, r.profit, ""))}
   ${k("rc", "o", "Cheklar", t.cnt, "ta", trendBadge(t.cnt, r.cnt, ""))}
  </div>
  <div class="dgrid">
   <div class="panel"><div class="panel-h"><h2 style="margin:0">Haftalik savdo</h2><span class="spacer"></span><span class="tagok">so'nggi ${Math.max(1, Math.min(6, Math.floor(LIVE_DAYS / 7)))} hafta</span></div><div class="panel-b">${xWeekBars()}</div></div>
   <div class="panel"><div class="panel-h"><h2 style="margin:0">Oylik maqsad</h2></div><div class="panel-b">${xMonthGoal()}</div></div>
  </div>`;
}
/* Yon menyuni belgilarga yig'ish */
window.xSideMini = () => {
  let on = !document.documentElement.classList.contains("side-mini");
  document.documentElement.classList.toggle("side-mini", on);
  try {
    localStorage.setItem("eco.sideMini", on ? "1" : "");
  } catch {}
};
try {
  localStorage.getItem("eco.sideMini") && document.documentElement.classList.add("side-mini");
} catch {}

/* ===== Telefon pastki menyusi uslubi (har qurilmada o'zi tanlaydi; kassa, telefon ilovasi va Telegram ichida bir xil) ===== */
var NAV_STYLES = [
  ["oddiy", "Oddiy", "Eng yengil, arzon telefonlar uchun"],
  ["suyuq", "Suyuq panel", "Oltin suyuqlik faol bandga oqadi"],
  ["magnit", "Magnit dok", "Faol belgi tepaga tortiladi"],
  ["kapsula", "Shisha kapsula", "Shaffof kapsula, oltin doira"],
  ["segment", "Segmentli", "Siljiydigan segment"],
  ["orbita", "Orbita", "Faol belgi atrofida halqa aylanadi"],
  ["tomchi", "Tomchi", "Shaklini o'zgartiruvchi rangli tomchi"],
  ["tolqin", "To'lqin", "Qorong'i panel, yorug' to'lqin"],
  ["neon", "Kiber neon", "Neon chiziqli qora dok"],
  ["qatlam", "Qatlamli kartalar", "Ortida kartalar, faol band ko'tariladi"],
  ["hashamat", "Minimal hashamat", "Ingichka panel, oltin nuqta"],
];
function xNavStyle() {
  try {
    let v = localStorage.getItem("eco.nav") || "oddiy";
    return NAV_STYLES.some((x) => x[0] === v) ? v : "oddiy";
  } catch {
    return "oddiy";
  }
}
function xNavApply(v) {
  v = v || xNavStyle();
  let h = document.documentElement;
  NAV_STYLES.forEach((x) => h.classList.remove("nav-" + x[0]));
  h.classList.add("nav-" + v);
  let nav = qsel("#bnav");
  if (!nav) return;
  // Bezakli uslublarda chiziqli belgilar (emoji o'rniga)
  nav.querySelectorAll("i[data-ico]").forEach((r) => {
    v !== "oddiy" ? (r.innerHTML = svgIcon(r.dataset.ico)) : document.documentElement.classList.contains("icons-line") || (r.innerHTML = r.dataset.emo);
  });
  nav.querySelector(".nv-ind") || nav.insertAdjacentHTML("afterbegin", '<span class="nv-ind" aria-hidden="true"></span>');
  xNavInd();
}
function xNavInd() {
  let nav = qsel("#bnav"),
    ind = nav && nav.querySelector(".nv-ind"),
    b = nav && nav.querySelector('button[aria-selected="true"]:not([hidden])');
  if (!ind || !b) return;
  nav.style.setProperty("--x", b.offsetLeft + "px");
  nav.style.setProperty("--w", b.offsetWidth + "px");
}
window.xNavSheet = () => openModal("Pastki menyu ko'rinishi", xNavPanel().replace('style="max-width:640px;margin-top:14px"', ""));
window.xNavSet = (v) => {
  try {
    localStorage.setItem("eco.nav", v);
  } catch {}
  xNavApply(v);
  document.querySelectorAll(".navpick button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.nav === v)));
  toast("Pastki menyu: " + (NAV_STYLES.find((x) => x[0] === v) || [, ""])[1]);
};
function xNavPanel() {
  let cur = xNavStyle();
  return `<div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-h"><h2>Telefondagi pastki menyu</h2></div><div class="panel-b" style="display:grid;gap:10px">
   <div class="muted">Telefonda pastdagi menyu ko'rinishini tanlang. Tanlov shu qurilmada saqlanadi, har bir xodim o'zi uchun tanlaydi.</div>
   <div class="navpick">${NAV_STYLES.map(([k, t, d]) => `<button type="button" data-nav="${k}" aria-pressed="${k === cur}" onclick="xNavSet('${k}')">${t}<small>${d}</small></button>`).join("")}</div></div></div>`;
}
(() => {
  xNavApply();
  let nav = qsel("#bnav");
  nav && new MutationObserver(xNavInd).observe(nav, { subtree: !0, attributes: !0, attributeFilter: ["aria-selected", "hidden"] });
  window.addEventListener("resize", xNavInd);
})();
function pageHome() {
  let n = periodRange(state.bp || "1"),
    e = 864e5,
    t = salesSummary(n.a, n.b),
    i = n.prevA ?? n.a - n.n * e,
    r = salesSummary(i, i + (n.b - n.a)),
    s = state.payments
      .filter((L) => L.ts >= n.a && L.ts < n.b && L.kind === "client")
      .reduce((L, K) => L + num(K.amount), 0),
    o,
    c;
  if (n.n === 1) {
    let L = {};
    t.L.forEach((ve) => {
      let Ge = new Date(ve.ts).getHours();
      ((L[Ge] = L[Ge] || {
        v: 0,
        c: 0,
      }),
        (L[Ge].v += num(ve.total)),
        L[Ge].c++);
    });
    let K = new Date().getHours(),
      nt = Math.min(8, ...Object.keys(L).map(Number)),
      Ne = Math.max(21, K);
    o = [];
    for (let ve = nt; ve <= Ne; ve++) {
      let Ge = L[ve] || {
        v: 0,
        c: 0,
      };
      o.push({
        lbl: String(ve).padStart(2, "0"),
        v: Ge.v,
        hl: ve === K,
        tip: `<b>${String(ve).padStart(2, "0")}:00\u2013${String(ve + 1).padStart(2, "0")}:00</b><br>${money(Ge.v)} so'm \xB7 ${Ge.c} chek`,
      });
    }
    c = "Soatlar bo'yicha savdo";
  } else {
    o = [];
    for (let L = 0; L < n.n; L++) {
      let K = n.a + L * e,
        nt = salesSummary(K, K + e),
        Ne = new Date(K);
      o.push({
        lbl: `${Ne.getDate()}-${MONTHS[Ne.getMonth()]}`,
        v: nt.total,
        tip: `<b>${Ne.getDate()}-${MONTHS[Ne.getMonth()]}</b><br>Savdo: ${money(nt.total)}<br>Foyda: ${money(nt.profit)} \xB7 ${nt.cnt} chek`,
      });
    }
    c = "Kunlik savdo";
  }
  let l = "";
  if (n.n > 1 && t.L.length) {
    let L = {};
    t.L.forEach((Me) => {
      let kn = new Date(Me.ts).getHours();
      L[kn] = (L[kn] || 0) + num(Me.total);
    });
    let K = Object.keys(L).map(Number),
      nt = Math.min(...K),
      Ne = Math.max(...K),
      ve = K.reduce((Me, kn) => (L[kn] > L[Me] ? kn : Me), K[0]),
      Ge = [];
    for (let Me = nt; Me <= Ne; Me++)
      Ge.push({
        lbl: String(Me).padStart(2, "0"),
        v: L[Me] || 0,
        hl: Me === ve,
        tip: `<b>${String(Me).padStart(2, "0")}:00</b><br>${money(L[Me] || 0)} so'm`,
      });
    l = `<div class="panel"><div class="panel-h"><h2 style="margin:0">Qaysi soatda ko'p sotiladi</h2><span class="spacer"></span><span class="muted">eng faol: ${String(ve).padStart(2, "0")}:00</span></div><div class="panel-b">${barChart("hp", Ge, 140)}</div></div>`;
  }
  let h = [
      ["Naqd", t.cash, "--s1"],
      ["Karta / Click", t.card, "--s2"],
      ["Keshbekdan", t.cb, "--s3"],
      ["Qarzga", t.debt, "--s4"],
    ],
    f = h.reduce((L, K) => L + K[1], 0),
    p = f
      ? `<div class="mix" role="img" aria-label="To'lov turlari">${h
          .filter((L) => L[1] > 0)
          .map(
            (L) =>
              `<i style="width:${((L[1] / f) * 100).toFixed(2)}%;background:var(${L[2]})" title="${L[0]}: ${money(L[1])}"></i>`,
          )
          .join("")}</div>
     <div class="legend">${h.map((L) => `<div><s style="background:var(${L[2]})"></s><span>${L[0]}</span><b class="num">${money(L[1])}</b><span class="muted num" style="flex:none;width:42px;text-align:right">${Math.round((L[1] / f) * 100)}%</span></div>`).join("")}</div>`
      : `<div class="muted">Bu davrda to'lov yo'q</div>`,
    y = {},
    S = {};
  t.L.forEach((L) =>
    (L.items || []).forEach((K) => {
      let nt = num(K.qty) * num(K.price);
      ((y[K.name] = y[K.name] || {
        v: 0,
        q: 0,
      }),
        (y[K.name].v += nt),
        (y[K.name].q += num(K.qty)));
      let Ne = state.products[K.pid],
        ve = (Ne && Ne.cat) || "Boshqa";
      S[ve] = (S[ve] || 0) + nt;
    }),
  );
  let x = Object.entries(y)
      .sort((L, K) => K[1].v - L[1].v)
      .slice(0, 7)
      .map(([L, K]) => [L, K.v, "\xD7 " + money(K.q)]),
    N = Object.entries(S).sort((L, K) => K[1] - L[1]),
    P = N.slice(0, 6);
  N.length > 6 && P.push(["Boshqalar", N.slice(6).reduce((L, K) => L + K[1], 0)]);
  let F = {};
  t.L.forEach((L) => {
    let K = L.seller || "\u2014";
    ((F[K] = F[K] || {
      v: 0,
      c: 0,
    }),
      (F[K].v += num(L.total)),
      F[K].c++);
  });
  let z = Object.entries(F)
      .sort((L, K) => K[1].v - L[1].v)
      .map(([L, K]) => [L, K.v, K.c + " chek"]),
    $ = activeProducts(),
    Y = $.filter((L) => num(L.qty) < 0),
    ne = $.filter((L) => num(L.qty) >= 0 && num(L.qty) <= num(L.min || 3)),
    Z = $.reduce((L, K) => L + Math.max(0, num(K.qty)) * num(K.cost), 0),
    w = $.reduce((L, K) => L + Math.max(0, num(K.qty)) * num(K.price), 0),
    v = Object.values(state.clients).reduce((L, K) => L + Math.max(0, num(K.debt)), 0),
    b = Object.values(state.suppliers).reduce((L, K) => L + Math.max(0, num(K.debt)), 0),
    I = Object.values(state.clients).reduce((L, K) => L + Math.max(0, num(K.cashback)), 0),
    T = (state.orders || []).filter((L) => L.status === "new"),
    k = t.total ? Math.round((t.profit / t.total) * 100) : 0,
    _ = [
      ["1", "Bugun"],
      ["7", "7 kun"],
      ["30", "30 kun"],
      ["m", "Shu oy"],
    ];
  let today = ((L) => L.getDate() + "-" + ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"][L.getMonth()])(new Date());
  return `<div class="dash">
  <div class="dhead"><div><h1>${esc(state.settings.shopName || DEF_SHOP)}</h1><div class="sub">${n.title} \xB7 ${today}</div></div><span class="spacer"></span>
   <span class="dchip">${svgIcon("chart").replace("<svg", '<svg style="width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2"')}${n.title}</span>
   <button class="btn primary" data-gotab="sotuv">+ Yangi sotuv</button></div>
  ${xHomeTop(t, r, n)}
  <div class="chips">${_.map(([L, K]) => `<button data-bp="${L}" aria-pressed="${(state.bp || "1") === L}">${K}</button>`).join("")}</div>
  ${T.length ? `<button class="btn warn" style="width:100%;margin-bottom:12px;padding:12px" data-gotab="buyurtma">\u{1F4E8} ${T.length} ta yangi Telegram buyurtma \u2014 ko'rish</button>` : ""}
  <div class="kpis">
   <div class="kpi"><div class="k">Foyda marjasi</div><div class="v num">${k}%</div></div>
   <div class="kpi"><div class="k">O'rtacha chek</div><div class="v num">${money(t.cnt ? t.total / t.cnt : 0)}</div>${trendBadge(t.cnt ? t.total / t.cnt : 0, r.cnt ? r.total / r.cnt : 0, n.lbl)}</div>
   <div class="kpi warn"><div class="k">Qarzga berildi</div><div class="v num">${money(t.debt)}</div></div>
   <div class="kpi"><div class="k">Qarzdan qaytdi</div><div class="v num">${money(s)}</div></div>
  </div>
  <div class="panel"><div class="panel-h"><h2 style="margin:0">${c}</h2><span class="spacer"></span><span class="muted num">${money(t.total)} so'm</span></div><div class="panel-b">${n.n === 1 ? barChart("ts", o, 160) : lineChart("ts", o, 180)}</div></div>
  <div class="grid2" style="margin-top:14px">
   <div class="panel"><div class="panel-h"><h2 style="margin:0">To'lov turlari</h2></div><div class="panel-b">${p}</div></div>
   ${l || `<div class="panel"><div class="panel-h"><h2 style="margin:0">Sotuvchilar</h2></div><div class="panel-b">${z.length ? hbarChart(z) : `<div class="muted">Bu davrda savdo yo'q</div>`}</div></div>`}
  </div>
  <div class="grid2" style="margin-top:14px">
   <div class="panel"><div class="panel-h"><h2 style="margin:0">Eng ko'p sotilgan tovarlar</h2></div><div class="panel-b">${x.length ? hbarChart(x) : `<div class="muted">Bu davrda savdo yo'q</div>`}</div></div>
   <div class="panel"><div class="panel-h"><h2 style="margin:0">Toifalar bo'yicha</h2></div><div class="panel-b">${P.length ? hbarChart(P.map(([L, K]) => [L, K, t.total ? Math.round((K / t.total) * 100) + "%" : ""])) : `<div class="muted">Bu davrda savdo yo'q</div>`}</div></div>
   ${l ? `<div class="panel"><div class="panel-h"><h2 style="margin:0">Sotuvchilar</h2></div><div class="panel-b">${z.length ? hbarChart(z) : `<div class="muted">Bu davrda savdo yo'q</div>`}</div></div>` : ""}
  </div>
  <h2>Pul, qarz va ombor</h2>
  <div class="kpis">
   <div class="kpi warn"><div class="k">Mijozlar qarzi</div><div class="v num">${money(v)}</div></div>
   <div class="kpi warn"><div class="k">Mening qarzim</div><div class="v num">${money(b)}</div></div>
   <div class="kpi"><div class="k">Ombor (kirim narxida)</div><div class="v num">${money(Z)}</div></div>
   <div class="kpi"><div class="k">Ombor (sotuv narxida)</div><div class="v num">${money(w)}</div></div>
   <div class="kpi"><div class="k">Mijozlar keshbegi</div><div class="v num">${money(I)}</div></div>
   <div class="kpi"><div class="k">Berilgan chegirma</div><div class="v num">${money(t.disc)}</div></div>
  </div>
  ${
    Y.length || ne.length
      ? `<h2>Ombor ogohlantirishlari</h2><div class="panel feed">${[...Y, ...ne]
          .slice(0, 8)
          .map((L) => `<div><b style="flex:1">${esc(L.name)}</b>${stockPill(L)}</div>`)
          .join(
            "",
          )}${Y.length + ne.length > 8 ? `<div><button class="btn sm" data-gotab="tovarlar">Hammasi (${Y.length + ne.length})</button></div>` : ""}</div>`
      : ""
  }
  <h2>Oxirgi cheklar</h2>
  <div class="panel feed">${
    state.sales
      .slice(0, 10)
      .map(
        (L) =>
          `<div data-receipt="${esc(L.id)}" style="cursor:pointer"><span class="muted num" style="width:72px">${fmtDateTime(L.ts).slice(9)}<br>${fmtDateTime(L.ts).slice(0, 8)}</span><span style="flex:1">${esc(L.clientName || "Mijozsiz")}<br><span class="muted" style="font-size:12px">${esc(L.seller || "")} \xB7 ${esc(L.no || "")}</span></span><b class="num">${money(L.total)}</b></div>`,
      )
      .join("") || `<div class="muted">Hali chek yo'q</div>`
  }</div>
  <h2>Tezkor amallar</h2>
  ${xHomeWarn()}<div class="quick"><button class="btn" data-act="intake">\u{1F4E5} Kirim</button><button class="btn" data-act="newprod">\u2795 Yangi tovar</button><button class="btn" data-gotab="mijozlar">\u{1F465} Qarzdorlar</button><button class="btn" data-gotab="hisobot">\u{1F4CA} Hisobot</button></div>
  </div>`;
}
state.catalog = {};
state.orders = [];
function ET() {
  try {
    let n = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25].forEach((e) => {
      let t = n.createOscillator(),
        i = n.createGain();
      ((t.frequency.value = 880),
        t.connect(i),
        i.connect(n.destination),
        i.gain.setValueAtTime(0.25, n.currentTime + e),
        t.start(n.currentTime + e),
        t.stop(n.currentTime + e + 0.18));
    });
  } catch {}
}
var By = null;
function TT() {
  (clearTimeout(By), (By = setTimeout(AT, 1500)));
}
function AT() {
  if (
    !fire.db ||
    state.gate === void 0 ||
    (!Object.keys(state.products).length && !Object.keys(state.catalog).length)
  )
    return;
  let n = state.settings.allowNegative !== !1;
  Object.values(state.products).forEach((e) => {
    let t = {
        name: e.name || "",
        price: num(e.price),
        cat: e.cat || "",
        img: e.img || "",
        inStock: !e.archived && (num(e.qty) > 0 || n),
        hidden: !!e.archived || !!e.noTg,
      },
      i = state.catalog[e.id];
    (!i ||
      i.name !== t.name ||
      i.price !== t.price ||
      i.cat !== t.cat ||
      i.inStock !== t.inStock ||
      i.hidden !== t.hidden ||
      (i.img || "") !== t.img) &&
      ((state.catalog[e.id] = {
        id: e.id,
        ...t,
      }),
      trackWrite(fsSetDoc(fsDoc(fire.db, "catalog", e.id), t)));
  });
}
function pageOrders() {
  let n = state.of || "open",
    e = state.orders;
  n === "open" && (e = e.filter((i) => i.status === "new" || i.status === "accepted"));
  let t = {
    new: ["Yangi", "debt"],
    accepted: ["Qabul qilindi", "low"],
    done: ["Sotildi", "ok"],
    cancelled: ["Bekor qilindi", ""],
  };
  return `<h1 class="page">Telegram buyurtmalar</h1>
  <div class="toolbar"><span class="seg"><button data-of="open" aria-pressed="${n === "open"}">Ochiq</button><button data-of="all" aria-pressed="${n === "all"}">Hammasi (30 kun)</button></span></div>
  <div class="panel">${
    e
      .map(
        (i) => `<div class="ord ${i.status === "new" ? "new" : ""}">
     <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${i.no ? `<b class="num">#${esc(i.no)}</b>` : ""}<b>${esc(i.name || "")}</b><a class="num" href="tel:${esc(i.phone || "")}">${esc(i.phone || "")}</a>${i.tgUser ? `<a href="https://t.me/${esc(i.tgUser)}" target="_blank" rel="noopener">@${esc(i.tgUser)}</a>` : ""}
       <span class="spacer"></span><span class="muted num">${fmtDateTime(i.ts)}</span><span class="pill ${(t[i.status] || ["", ""])[1]}">${(t[i.status] || [i.status])[0]}</span>${i.verified === !1 ? '<span class="pill out" title="Telegram imzosi tekshirilmadi — soxta bo\'lishi mumkin">⚠️ Tasdiqlanmagan</span>' : i.verified ? '<span class="pill ok" title="Telegram orqali tasdiqlangan">✓ Telegram</span>' : ""}</div>
     <div>${(i.items || []).map((r) => `${esc(r.name)} <span class="muted num">\xD7 ${money(r.qty)}</span>`).join(" \xB7 ")}</div>
     ${i.check && ((i.check.changed || []).length || (i.check.missing || []).length) ? `<div class="pill out" style="white-space:normal">⚠️ ${(i.check.changed || []).length ? `Narx o'zgargan: ${i.check.changed.map((c) => `${esc(c.name)} ${money(c.was)} → ${money(c.now)}`).join("; ")}. ` : ""}${(i.check.missing || []).length ? `Sotuvda yo'q: ${i.check.missing.map(esc).join(", ")}` : ""}</div>` : ""}
     <div class="muted">${i.delivery === "delivery" ? `Yetkazib berish: ${esc(i.address || "")}` : "Do'kondan olib ketadi"}${i.comment ? ` \xB7 \xAB${esc(i.comment)}\xBB` : ""}</div>
     <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b class="num">${money(i.total)} so'm</b><span class="spacer"></span>
       ${i.status === "new" ? `<button class="btn sm" data-ordacc="${esc(i.id)}">Qabul qildim</button>` : ""}
       ${i.status === "new" || i.status === "accepted" ? `<button class="btn sm danger" data-ordcan="${esc(i.id)}">Bekor qilish</button><button class="btn sm primary" data-ordsell="${esc(i.id)}">Savatga olish va sotish</button>` : ""}
       ${i.saleNo ? `<span class="muted">Chek ${esc(i.saleNo)}</span>` : ""}</div></div>`,
      )
      .join("") || `<div class="empty">Buyurtma yo'q</div>`
  }</div>
  <div class="note" style="margin-top:12px">Mijozlar Telegram botdagi \xABDo'kon\xBB tugmasi orqali buyurtma beradi. Yangi buyurtma kelganda shu yerda ovozli signal chiqadi. Narx va qoldiq botda avtomatik yangilanadi.</div>`;
}
function kT(n) {
  state.cart = [];
  let e = 0;
  (n.items || []).forEach((r) => {
    let s = state.products[r.pid];
    s
      ? state.cart.push({
          pid: s.id,
          name: s.name,
          price: num(s.price),
          cost: num(s.cost),
          qty: num(r.qty),
        })
      : e++;
  });
  let t = String(n.phone || "")
      .replace(/\D/g, "")
      .slice(-9),
    i = Object.values(state.clients).find(
      (r) =>
        t &&
        String(r.phone || "")
          .replace(/\D/g, "")
          .slice(-9) === t,
    );
  if (!i && n.name) {
    let r = newId();
    ((i = {
      id: r,
      name: n.name,
      phone: n.phone || "",
      discount: 0,
      note: n.tgUser ? "Telegram: @" + n.tgUser : "Telegram mijoz",
      debt: 0,
      created: Date.now(),
    }),
      dbSet("clients", r, {
        ...i,
      }),
      (state.clients[r] = i));
  }
  ((state.cartClient = i ? i.id : null),
    (state.discount = {
      type: "pct",
      val: i && num(i.discount) ? num(i.discount) : 0,
    }),
    (state.pay = {
      cash: "",
      card: "",
      cb: "",
    }),
    (state.pendingOrder = n.id),
    switchTab("sotuv"),
    e && toast(`${e} ta tovar topilmadi`));
}
function renderOrderBadges() {
  let n = (state.orders || []).filter((r) => r.status === "new").length;
  ["#ordBadge", "#ordBadge2"].forEach((r) => {
    let s = qsel(r);
    s && ((s.textContent = n), (s.hidden = !n));
  });
  let e = qsel("#mConn");
  e && (e.className = "mdot" + (navigator.onLine && !fire.pending ? "" : " off"));
  let [t] = reportRange("today"),
    i = state.sales.filter((r) => r.ts >= t);
  ((qsel("#todaySum").textContent = money(i.reduce((r, s) => r + num(s.total), 0))),
    (qsel("#todayCnt").textContent = i.length + " ta chek"));
}
function cv() {
  let n = new Date();
  qsel("#clock").textContent = pad2(n.getHours()) + ":" + pad2(n.getMinutes());
}
function switchTab(n) {
  xSaleOnly && (n = "sotuv");
  (themeDraft && n !== "sozlama" && ((themeDraft = null), applyTheme(state.settings.theme)),
    (state.tab = n),
    document
      .querySelectorAll("#tabs button, #bnav button")
      .forEach((e) =>
        e.setAttribute(
          "aria-selected",
          String(
            e.dataset.tab === n ||
              (e.dataset.more !== void 0 &&
                [
                  "mijozlar",
                  "taminot",
                  "hisobot",
                  "sozlama",
                  "inventar",
                  "kassa",
                  "marketing",
                  "tahlil",
                ].includes(n)),
          ),
        ),
      ),
    store.set("eco.tab", n),
    render(!0));
}
qsel("#tabs").addEventListener("click", (n) => {
  let e = n.target.closest("button[data-tab]");
  e && switchTab(e.dataset.tab);
});
var activeProducts = () =>
    Object.values(state.products)
      .filter((n) => !n.archived)
      .sort((n, e) => (n.name || "").localeCompare(e.name || "")),
  stockPill = (n) => {
    let e = num(n.qty),
      t = num(n.min || 3);
    return e < 0
      ? `<span class="pill out num">minus ${money(-e)}</span>`
      : e === 0
        ? '<span class="pill out num">0 dona</span>'
        : e <= t
          ? `<span class="pill low num">${money(e)} dona</span>`
          : `<span class="pill num">${money(e)} dona</span>`;
  };
function cartTotals() {
  let n = state.cart.reduce((x, N) => x + N.qty * N.price, 0),
    e =
      state.discount.type === "pct"
        ? Math.round((n * Math.min(100, num(state.discount.val))) / 100)
        : Math.min(n, num(state.discount.val)),
    t = isOwner() ? n : Math.round((n * xMaxDisc()) / 100),
    i = e > t;
  i && (e = t);
  let xpd = xPromo(state.cart);
  e = Math.min(n, e + xpd.amt);
  let r = Math.max(0, n - e),
    s = state.cartClient ? state.clients[state.cartClient] : null,
    o = s ? Math.max(0, num(s.cashback)) : 0,
    c = Math.min(Math.max(0, num(state.pay.cb)), o, r),
    xc = Math.min(xCertAmt(), Math.max(0, r - c)),
    l = num(state.pay.cash),
    h = num(state.pay.card),
    f = Math.min(r, l + h + c + xc),
    p = Math.max(0, r - c - xc - l - h),
    y = Math.max(0, l + h + c + xc - r),
    S = s ? Math.round((Math.max(0, Math.min(r - c, l + h)) * xCbPct(s)) / 100) : 0;
  return {
    promo: xpd,
    cert: xc,
    cb: c,
    cbAvail: o,
    cbEarn: S,
    capped: i,
    sub: n,
    disc: e,
    total: r,
    cash: l,
    card: h,
    paid: f,
    debt: p,
    change: y,
    cost: state.cart.reduce((x, N) => x + N.qty * num(N.cost), 0),
    count: state.cart.reduce((x, N) => x + N.qty, 0),
  };
}
function addToCart(n, e = 1) {
  if (!n) return;
  xTgPost("web_app_trigger_haptic_feedback", { type: "selection_change" });
  let t = state.cart.find((r) => r.pid === n.id),
    i = (t ? t.qty : 0) + e;
  if (num(n.qty) - i < 0) {
    if (state.settings.allowNegative === !1) {
      toast(`"${n.name}" omborda yetarli emas (${money(n.qty)} dona). Minusga sotish o'chirilgan.`);
      return;
    }
    toast(`"${n.name}" omborda yo'q \u2014 minusga sotilmoqda`);
  }
  (t
    ? (t.qty += e)
    : state.cart.push({
        pid: n.id,
        name: n.name,
        price: num(n.price),
        cost: num(n.cost),
        qty: e,
      }),
    render());
}
var lastTab = null;
// Telefonda jadval qatorlari kartochka bo'lib ko'rinadi: har katakka ustun nomi yoziladi (CSS: table.t.cardy).
// Jadval sahifada ham, oynalarda ham paydo bo'lishi mumkin — shuning uchun DOM kuzatiladi.
function xLabelTables(root) {
  (root || document).querySelectorAll("table.t").forEach((tb) => {
    let heads = [...tb.querySelectorAll("thead th")].map((th) => th.textContent.trim());
    if (!heads.length) return;
    tb.classList.add("cardy");
    tb.querySelectorAll("tbody tr").forEach((tr) => {
      let k = 0;
      [...tr.children].forEach((td) => {
        td.hasAttribute("data-label") || td.setAttribute("data-label", td.colSpan > 1 ? "" : heads[k] || "");
        k += td.colSpan || 1;
      });
    });
  });
}
if (typeof MutationObserver == "function") {
  let xLT = 0;
  new MutationObserver(() => {
    xLT ||
      (xLT = requestAnimationFrame(() => {
        ((xLT = 0), xLabelTables());
      }));
  }).observe(document.documentElement, { childList: !0, subtree: !0 });
}
function render(n) {
  if (state.gate) return;
  let e = qsel("#main"),
    t = document.activeElement && document.activeElement.id,
    i = document.activeElement && document.activeElement.selectionStart;
  if (
    (!xTabOk(state.tab)
      ? (e.innerHTML = xNoPerm())
      : state.tab === "bosh"
        ? (e.innerHTML = pageHome())
        : state.tab === "sotuv"
          ? (e.innerHTML = pageSale())
          : state.tab === "tovarlar"
            ? (e.innerHTML = pageProducts())
            : state.tab === "mijozlar"
              ? (e.innerHTML = pageClients())
              : state.tab === "taminot"
                ? (e.innerHTML = pageSuppliers())
                : state.tab === "hisobot"
                  ? (e.innerHTML = pageReport())
                  : state.tab === "inventar"
                    ? (e.innerHTML = invPage())
                    : state.tab === "kassa"
                      ? (e.innerHTML = xKassaPage())
                      : state.tab === "marketing"
                        ? (e.innerHTML = xMarketPage())
                        : state.tab === "tahlil"
                          ? (e.innerHTML = xAnalysisPage())
                          : state.tab === "buyurtma"
                            ? (e.innerHTML = pageOrders())
                            : state.tab === "platforma"
                              ? (e.innerHTML = xPlatformPage())
                              : (e.innerHTML = pageSettings()),
    t && !n)
  ) {
    let r = document.getElementById(t);
    if (r) {
      r.focus();
      try {
        i != null && r.setSelectionRange(i, i);
      } catch {}
    }
  } else if (state.tab === "sotuv" && (n || lastTab !== "sotuv")) {
    // Kompyuterda skaner uchun qidiruvga qaytadi; telefonda klaviatura faqat qidiruv bosilganda chiqadi.
    let r = qsel("#scan");
    r && !xTouch() && r.focus();
  }
  (state.tab === "inventar" &&
    lastTab !== "inventar" &&
    setTimeout(() => {
      let r = qsel("#invScan");
      r && !isMobile() && r.focus();
    }, 0),
    (lastTab = state.tab),
    renderOrderBadges());
}
