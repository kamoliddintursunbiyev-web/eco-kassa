/* ===== Qo'shimcha bo'limlar: qaytarish, muddat, kassa, xarajat, buyurtma, hisobot ===== */
var xCut = () => Date.now() - LIVE_DAYS * 864e5;
var xDay0 = () => {
  let d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
function xRange(col, a, b) {
  a = a > 0 ? Math.floor(a / 36e5) * 36e5 : a;
  b = b !== 1 / 0 && b > 0 ? Math.ceil(b / 36e5) * 36e5 : b;
  if (a >= xCut())
    return {
      list: (state[col] || []).filter((r) => r.ts >= a && r.ts < b),
      ready: !0,
    };
  state._xr = state._xr || {};
  let k = col + "|" + a + "|" + b;
  if (state._xr[k]) return state._xr[k];
  state._xr[k] = {
    list: [],
    ready: !1,
  };
  fsGetDocs(
    fsQuery(fsCollection(fire.db, col), fsWhere("ts", ">=", a), fsWhere("ts", "<", b === 1 / 0 ? 9e15 : b)),
  )
    .then((s) => {
      state._xr[k] = {
        list: s.docs.map((d) => ({
          id: d.id,
          ...d.data(),
        })),
        ready: !0,
      };
      render();
    })
    .catch((e) => {
      console.error(e);
      delete state._xr[k];
    });
  return state._xr[k];
}
var xMon = [
  "yanvar",
  "fevral",
  "mart",
  "aprel",
  "may",
  "iyun",
  "iyul",
  "avgust",
  "sentabr",
  "oktabr",
  "noyabr",
  "dekabr",
];
var xNeg = (v) => money(v).replace("-", "−");

/* ---------- 1. Qaytarish (vozvrat) ---------- */
function xRetBtn(n) {
  if (!n || !n.id || n.retFull) return "";
  return `<button class="btn warn" data-retsale="${esc(n.id)}">↩ Qaytarish</button>`;
}
function xRetFind() {
  let list = (state.sales || []).slice(0, 40);
  openModal(
    "Tovar qaytarish — chekni tanlang",
    `<label class="l" for="retNo">Chek raqami (masalan A-1005)<input id="retNo" class="f num" autocomplete="off" placeholder="Raqamni yozib Enter bosing"></label>
 <div class="tbl-wrap" style="max-height:50vh;margin-top:10px"><table class="t"><thead><tr><th>Chek</th><th>Sana</th><th>Mijoz</th><th class="r">Summa</th></tr></thead><tbody>
 ${list.map((s) => `<tr class="click" data-retsale="${esc(s.id)}"><td class="num"><b>${esc(s.no)}</b>${num(s.retSum) ? ' <span class="pill low">qaytgan</span>' : ""}</td><td class="num">${fmtDateTime(s.ts)}</td><td>${esc(s.clientName || "")}</td><td class="r num">${money(s.total)}</td></tr>`).join("") || '<tr><td colspan="4" class="muted">Cheklar yo\'q</td></tr>'}
 </tbody></table></div>`,
  );
}
async function xRetByNo(no) {
  no = String(no || "")
    .trim()
    .toUpperCase();
  if (!no) return;
  let s = (state.sales || []).find((x) => String(x.no).toUpperCase() === no);
  if (!s) {
    try {
      let r = await fsGetDocs(fsQuery(fsCollection(fire.db, "sales"), fsWhere("no", "==", no)));
      r.docs[0] &&
        (s = {
          id: r.docs[0].id,
          ...r.docs[0].data(),
        });
    } catch (e) {
      console.error(e);
    }
  }
  s ? xRetOpen(s) : toast("Bunday chek topilmadi: " + no);
}
function xRetOpen(s) {
  if (typeof s === "string")
    s =
      (state.sales || []).find((x) => x.id === s) ||
      (state._retSale && state._retSale.id === s ? state._retSale : null);
  if (!s) {
    toast("Chek topilmadi");
    return;
  }
  state._retSale = s;
  let cl = s.clientId ? state.clients[s.clientId] : null,
    ret = s.ret || {},
    rows = (s.items || [])
      .map((it, i) => {
        let left = num(it.qty) - num(ret[i]);
        return `<tr><td>${esc(it.name)}<div class="muted num" style="font-size:12px">${money(it.price)} so'm \xD7 ${money(it.qty)}${num(ret[i]) ? ` \xB7 avval qaytgan: ${money(ret[i])}` : ""}</div></td><td class="r">${left > 0 ? `<input class="f num" style="width:70px;text-align:right" data-retq="${i}" data-max="${left}" value="0" inputmode="decimal">` : '<span class="pill">qaytgan</span>'}</td></tr>`;
      })
      .join("");
  openModal(
    `Qaytarish \xB7 chek №${s.no}`,
    `<div class="note">${fmtDateTime(s.ts)} \xB7 ${esc(s.seller || "")}${s.clientName ? ` \xB7 mijoz: <b>${esc(s.clientName)}</b>` : ""} \xB7 summa <b>${money(s.total)}</b>${num(s.discount) ? ` (chegirma ${money(s.discount)})` : ""}</div>
 <div class="tbl-wrap" style="margin-top:10px"><table class="t"><thead><tr><th>Tovar</th><th class="r">Qaytadi (dona)</th></tr></thead><tbody>${rows}</tbody></table></div>
 <div class="fg" style="margin-top:10px">
  <label class="l" for="retHow">Pul qanday qaytariladi<select id="retHow" class="f"><option value="cash">Naqd (kassadan)</option><option value="card">Karta / Click</option>${cl && num(cl.debt) > 0 ? `<option value="debt">Mijoz qarzidan ayirish (qarzi ${money(cl.debt)})</option>` : ""}</select></label>
  <label class="l" for="retWhy">Sababi<input id="retWhy" class="f" placeholder="Yoqmadi, nuqsonli, muddati o'tgan…"></label>
 </div>
 <div class="note" style="margin-top:10px">Qaytariladigan summa: <b class="num" id="retSum">0</b> so'm. Tovar qoldig'i o'zi ko'payadi.</div>`,
    '<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-x="retdo">Qaytarishni saqlash</button>',
  );
}
function xRetCalc() {
  let s = state._retSale;
  if (!s)
    return {
      lines: [],
      gross: 0,
      amount: 0,
    };
  let f = num(s.sub) ? num(s.total) / num(s.sub) : 1,
    lines = [];
  document.querySelectorAll("#modalRoot [data-retq]").forEach((el) => {
    let i = +el.dataset.retq,
      qn = Math.min(num(el.value), num(el.dataset.max));
    qn > 0 &&
      lines.push({
        i,
        qty: qn,
        it: s.items[i],
      });
  });
  let gross = lines.reduce((a, l) => a + l.qty * num(l.it.price), 0);
  return {
    lines,
    gross,
    amount: Math.round(gross * f),
  };
}
async function xRetDo(btn) {
  let s = state._retSale,
    c = xRetCalc();
  if (!s || !c.lines.length) {
    toast("Qaytadigan tovar sonini yozing");
    return;
  }
  btn && (btn.disabled = !0);
  let how = (qsel("#retHow") || {}).value || "cash",
    why = ((qsel("#retWhy") || {}).value || "").trim(),
    cl = s.clientId ? state.clients[s.clientId] : null,
    debtOff = how === "debt" && cl ? Math.min(c.amount, Math.max(0, num(cl.debt))) : 0,
    card = how === "card" ? c.amount : 0,
    cash = c.amount - debtOff - card,
    cbBack = num(s.cbEarned) && num(s.total) ? Math.round((num(s.cbEarned) * c.amount) / num(s.total)) : 0,
    now = Date.now(),
    id = newId();
  await dbSet("returns", id, {
    ts: now,
    saleId: s.id,
    saleNo: s.no,
    items: c.lines.map((l) => ({
      pid: l.it.pid,
      name: l.it.name,
      qty: l.qty,
      price: num(l.it.price),
      cost: num(l.it.cost),
    })),
    amount: c.amount,
    cash,
    card,
    debtOff,
    cbBack,
    clientId: s.clientId || null,
    clientName: s.clientName || "",
    seller: state.seller || "",
    why,
  });
  let up = {
    retSum: incBy(c.amount),
  };
  c.lines.forEach((l) => {
    up["ret." + l.i] = incBy(l.qty);
  });
  let full = (s.items || []).every(
    (it, i) =>
      num(it.qty) -
        num((s.ret || {})[i]) -
        (
          c.lines.find((l) => l.i === i) || {
            qty: 0,
          }
        ).qty <=
      0,
  );
  full && (up.retFull = !0);
  await dbUpdate("sales", s.id, up);
  for (let l of c.lines) {
    let p = state.products[l.it.pid];
    if (!p) continue;
    await dbUpdate("products", p.id, {
      qty: incBy(l.qty),
    });
    await dbSet("stockLog", newId(), {
      pid: p.id,
      name: p.name,
      from: num(p.qty),
      to: num(p.qty) + l.qty,
      delta: l.qty,
      why: `Qaytarish (chek №${s.no})` + (why ? ": " + why : ""),
      who: state.seller,
      ts: now,
    });
  }
  cl &&
    (debtOff || cbBack) &&
    (await dbUpdate("clients", cl.id, {
      lastRefCol: "returns",
      lastRefId: id,
      lastRefTs: now,
      ...(debtOff
        ? {
            debt: incBy(-debtOff),
          }
        : {}),
      ...(cbBack
        ? {
            cashback: incBy(-Math.min(cbBack, Math.max(0, num(cl.cashback)))),
          }
        : {}),
    }));
  state._retSale = null;
  openModal(
    "Qaytarish saqlandi",
    `<div class="note" style="font-size:16px">Mijozga qaytariladi: <b class="num">${money(c.amount)}</b> so'm<br>${cash ? `\u{1F4B5} Naqd: <b>${money(cash)}</b><br>` : ""}${card ? `\u{1F4B3} Karta: <b>${money(card)}</b><br>` : ""}${debtOff ? `\u{1F4D2} Qarzidan ayirildi: <b>${money(debtOff)}</b><br>` : ""}${cbBack ? `Keshbek qaytarib olindi: ${money(cbBack)}` : ""}</div>`,
    '<button class="btn primary" data-close="x">Yopish</button>',
  );
}

/* ---------- 2. Yaroqlilik muddati ---------- */
function xExpRem(p) {
  let Q = Math.max(0, num(p.qty)),
    out = [];
  if (!Q) return out;
  let b = (p.expiries || [])
    .filter((x) => x && x.d)
    .slice()
    .sort((a, c) => (a.d < c.d ? 1 : -1));
  for (let x of b) {
    if (Q <= 0) break;
    let t = Math.min(Q, num(x.q) || Q);
    out.push({
      d: x.d,
      q: t,
    });
    Q -= t;
  }
  return out;
}
function xExpNear(p) {
  let r = xExpRem(p);
  return r.length ? r.reduce((a, x) => (x.d < a ? x.d : a), r[0].d) : "";
}
function xExpDays(d) {
  return Math.round((new Date(d + "T00:00:00").getTime() - xDay0()) / 864e5);
}
function xExpLim() {
  let v = (state.settings || {}).expDays;
  return v == null ? 60 : num(v);
}
function xExpList(all) {
  let lim = xExpLim(),
    out = [];
  activeProducts().forEach((p) =>
    xExpRem(p).forEach((b) => {
      let dl = xExpDays(b.d);
      (all || dl <= lim) &&
        out.push({
          p,
          d: b.d,
          q: b.q,
          dl,
        });
    }),
  );
  return out.sort((a, b) => a.dl - b.dl);
}
function xExpPill(dl) {
  return dl < 0
    ? `<span class="pill out">${-dl} kun o'tgan</span>`
    : dl === 0
      ? '<span class="pill out">bugun tugaydi</span>'
      : dl <= 30
        ? `<span class="pill low">${dl} kun qoldi</span>`
        : `<span class="pill">${dl} kun qoldi</span>`;
}
function xExpModal() {
  let l = xExpList(state._expAll),
    lim = xExpLim();
  openModal(
    "Yaroqlilik muddati",
    `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><span class="seg"><button data-x="expnear" aria-pressed="${!state._expAll}">Muddati yaqin</button><button data-x="expall" aria-pressed="${!!state._expAll}">Hammasi</button></span>
 ${isOwner() ? `<label class="l" for="expDays" style="margin:0">Necha kun qolganda ogohlantirsin<select id="expDays" class="f">${[15, 30, 45, 60, 90, 120, 180].map((d) => `<option value="${d}" ${d === lim ? "selected" : ""}>${d} kun</option>`).join("")}</select></label>` : ""}</div>
 <div class="tbl-wrap" style="max-height:55vh"><table class="t"><thead><tr><th>Tovar</th><th>Muddati</th><th class="r">Shu partiyadan</th><th></th></tr></thead><tbody>
 ${l.map((x) => `<tr><td><b>${esc(x.p.name)}</b></td><td class="num">${x.d.split("-").reverse().join(".")}</td><td class="r num">${money(x.q)} dona</td><td class="r">${xExpPill(x.dl)}</td></tr>`).join("") || `<tr><td colspan="4" class="muted">${state._expAll ? "Muddati kiritilgan tovar yo'q" : "Muddati yaqin tovar yo'q ✓"}</td></tr>`}
 </tbody></table></div>
 <div class="note" style="margin-top:10px">Muddat kirimda (har bir tovar qatorida) yoki tovarni tahrirlash oynasida kiritiladi. Dastur avval eski partiya sotiladi deb hisoblaydi. Muddati yaqin tovarni chegirma bilan tezroq soting.</div>`,
  );
}
function xExpField(n) {
  let v = n && n.id ? xExpNear(n) : "";
  return `<label class="l" for="mpExp">Yaroqlilik muddati (hozirgi qoldiq uchun)<input type="date" id="mpExp" class="f" value="${esc(v)}"></label>`;
}
function xExpPatch(pid) {
  let el = qsel("#mpExp");
  if (!el) return {};
  let v = el.value,
    p = pid ? state.products[pid] : null,
    cur = p ? xExpNear(p) : "";
  if (v === cur) return {};
  if (!v)
    return {
      expiries: [],
    };
  let qn = Math.max(1, num((qsel("#mpQty") || {}).value)),
    keep = p ? (p.expiries || []).filter((x) => x.d !== cur) : [];
  return {
    expiries: [
      ...keep,
      {
        d: v,
        q: qn,
        ts: Date.now(),
      },
    ].slice(-20),
  };
}
function xIntakeProd(l) {
  xCostWarn(l);
  let p = state.products[l.pid],
    o = {};
  intake && intake.supplierId && (o.sup = intake.supplierId);
  l.exp &&
    (o.expiries = [
      ...((p && p.expiries) || []),
      {
        d: l.exp,
        q: num(l.qty),
        ts: Date.now(),
      },
    ].slice(-20));
  return o;
}

/* ---------- 3. Kassa yopish (smena) ---------- */
function xShiftLast() {
  return (state.shifts || []).slice().sort((a, b) => num(b.ts) - num(a.ts))[0] || null;
}
function xShiftCalc() {
  let last = xShiftLast(),
    from = last ? num(last.ts) : xDay0(),
    open = last ? num(last.left) : 0,
    sales = (state.sales || []).filter((s) => s.ts >= from),
    cashSales = sales.reduce((a, s) => a + num(s.cash), 0),
    cardSales = sales.reduce((a, s) => a + num(s.card), 0),
    pays = (state.payments || []).filter((p) => p.ts >= from && /naqd/i.test(p.method || "")),
    inPay = pays.filter((p) => p.kind === "client").reduce((a, p) => a + num(p.amount), 0),
    outPay = pays.filter((p) => p.kind !== "client").reduce((a, p) => a + num(p.amount), 0),
    rets = (state.returns || []).filter((r) => r.ts >= from).reduce((a, r) => a + num(r.cash), 0),
    exps = (state.expenses || [])
      .filter((x) => x.ts >= from && !x.void && x.pay === "cash")
      .reduce((a, x) => a + num(x.amount), 0),
    crt = Object.values(state.certs || {})
      .filter((x) => x.ts >= from && x.pay === "cash")
      .reduce((a, x) => a + num(x.amount), 0);
  return {
    from,
    open,
    cashSales,
    cardSales,
    n: sales.length,
    inPay,
    outPay,
    rets,
    exps,
    crt,
    expected: open + cashSales + inPay + crt - outPay - rets - exps,
  };
}
function xShiftUpd() {
  let c = xShiftCalc(),
    cnt = qsel("#shCount"),
    el = qsel("#shDiff");
  if (!cnt || !el) return;
  if (cnt.value.trim() === "") {
    el.innerHTML = "";
    return;
  }
  let d = num(cnt.value) - c.expected;
  el.innerHTML =
    d === 0
      ? '<span class="pill ok">Hammasi joyida ✓</span>'
      : d < 0
        ? `<span class="pill out">${money(-d)} so'm kam</span>`
        : `<span class="pill low">${money(d)} so'm ortiqcha</span>`;
}
async function xShiftClose(btn) {
  let cnt = qsel("#shCount");
  if (!cnt || cnt.value.trim() === "") {
    toast("Kassadagi naqd pulni sanab yozing");
    return;
  }
  let c = xShiftCalc(),
    counted = num(cnt.value),
    left = Math.min(counted, num((qsel("#shLeft") || {}).value)),
    id = newId();
  btn && (btn.disabled = !0);
  await dbSet("shifts", id, {
    ts: Date.now(),
    from: c.from,
    seller: state.seller || "",
    open: c.open,
    cashSales: c.cashSales,
    cardSales: c.cardSales,
    nSales: c.n,
    inPay: c.inPay,
    outPay: c.outPay,
    rets: c.rets,
    exps: c.exps,
    expected: c.expected,
    counted,
    diff: counted - c.expected,
    left,
    taken: counted - left,
    note: ((qsel("#shNote") || {}).value || "").trim(),
  });
  toast("Kassa yopildi");
  render();
}

/* ---------- 4. Xarajatlar ---------- */
var xExpCats = [
  "Ijara",
  "Kommunal (svet, gaz, suv)",
  "Oylik maosh",
  "Transport, yetkazish",
  "Reklama",
  "Soliq",
  "Internet, aloqa",
  "Xo'jalik mollari",
  "Boshqa",
];
async function xExpenseAdd(btn) {
  let a = num((qsel("#exAmt") || {}).value);
  if (a <= 0) {
    toast("Summani yozing");
    return;
  }
  btn && (btn.disabled = !0);
  await dbSet("expenses", newId(), {
    ts: Date.now(),
    amount: a,
    cat: (qsel("#exCat") || {}).value || "Boshqa",
    note: ((qsel("#exNote") || {}).value || "").trim(),
    pay: (qsel("#exPay") || {}).value || "cash",
    seller: state.seller || "",
  });
  toast("Xarajat saqlandi");
  render();
}

/* ---------- Kassa sahifasi ---------- */
function xKassaPage() {
  let own = isOwner(),
    c = xShiftCalc(),
    m0 = new Date(new Date().getFullYear(), new Date().getMonth(), 1).getTime(),
    ex = (state.expenses || []).filter((x) => x.ts >= m0 && !x.void).sort((a, b) => b.ts - a.ts),
    exSum = ex.reduce((a, x) => a + num(x.amount), 0),
    sh = (state.shifts || [])
      .slice()
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 30),
    rt = (state.returns || [])
      .slice()
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 15),
    row = (t, v, sg) =>
      `<div style="display:flex;justify-content:space-between;gap:8px;padding:4px 0"><span>${t}</span><b class="num">${sg || ""}${money(v)}</b></div>`;
  return `<h1 class="page">Kassa va xarajatlar</h1>
 <div class="two">
  <div class="panel"><div class="panel-h"><h2>\u{1F4B5} Kassani yopish</h2></div><div class="panel-b" style="display:grid;gap:8px">
   <div class="muted" style="font-size:13px">${fmtDateTime(c.from)} dan beri (${c.n} ta chek)</div>
   ${row("Kassada bor edi (boshida)", c.open)}${row("Naqd savdo", c.cashSales, "+")}${c.inPay ? row("Mijozlar qarzini naqd to'ladi", c.inPay, "+") : ""}${c.outPay ? row("Yetkazib beruvchiga naqd to'landi", c.outPay, "−") : ""}${c.rets ? row("Qaytarish (naqd)", c.rets, "−") : ""}${c.exps ? row("Xarajat (kassadan)", c.exps, "−") : ""}${c.crt ? row("Sovg'a sertifikati sotildi (naqd)", c.crt, "+") : ""}
   <div style="display:flex;justify-content:space-between;border-top:1px solid var(--line);padding-top:8px;font-size:17px"><span>Kassada bo'lishi kerak</span><b class="num">${money(c.expected)}</b></div>
   <div class="muted" style="font-size:13px">Karta / Click bilan: ${money(c.cardSales)} so'm (kassaga kirmaydi)</div>
   <label class="l" for="shCount">Sanab chiqilgan naqd pul<input id="shCount" class="f num" inputmode="numeric" placeholder="0" autocomplete="off"></label>
   <div id="shDiff"></div>
   <label class="l" for="shLeft">Ertaga uchun kassada qoldiriladigan maydalik<input id="shLeft" class="f num" inputmode="numeric" placeholder="0"></label>
   <label class="l" for="shNote">Izoh (ixtiyoriy)<input id="shNote" class="f"></label>
   <button class="btn primary" data-x="shclose" style="padding:12px">Kassani yopish</button>
  </div></div>
  <div style="display:grid;gap:14px;align-content:start">
   <div class="panel"><div class="panel-h"><h2>↩ Tovar qaytarish</h2></div><div class="panel-b" style="display:grid;gap:8px">
    <div class="muted">Mijoz tovarni qaytarsa: chekni toping, qaytgan tovar sonini yozing. Pul, qoldiq va mijoz qarzi o'zi to'g'rilanadi.</div>
    <div><button class="btn primary" data-x="retfind">↩ Qaytarish</button></div>
    ${rt.length ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Sana</th><th>Chek</th><th class="r">Summa</th></tr></thead><tbody>${rt.map((r) => `<tr title="${esc((r.items || []).map((i) => i.name + " \xD7 " + i.qty).join(", "))}"><td class="num">${fmtDateTime(r.ts)}</td><td class="num">${esc(r.saleNo)}</td><td class="r num">${money(r.amount)}</td></tr>`).join("")}</tbody></table></div>` : ""}
   </div></div>
   <div class="panel"><div class="panel-h"><h2>\u{1F9FE} Xarajat qo'shish</h2></div><div class="panel-b" style="display:grid;gap:8px">
    <div class="fg">
     <label class="l" for="exAmt">Summa<input id="exAmt" class="f num" inputmode="numeric" placeholder="0"></label>
     <label class="l" for="exCat">Turi<select id="exCat" class="f">${xExpCats.map((x) => `<option>${esc(x)}</option>`).join("")}</select></label>
     <label class="l" for="exPay">Qayerdan to'landi<select id="exPay" class="f"><option value="cash">Kassadagi naqd puldan</option><option value="card">Karta / Click</option><option value="other">Boshqa joydan (cho'ntakdan)</option></select></label>
     <label class="l" for="exNote">Izoh<input id="exNote" class="f" placeholder="Masalan: oktabr ijarasi"></label>
    </div>
    <div><button class="btn primary" data-x="exadd">Saqlash</button></div>
   </div></div>
  </div>
 </div>
 ${xExpSection()}${xPaySection()}
 <h2 style="margin-top:18px">Kassa yopilishlari</h2>
 <div class="panel"><div class="tbl-wrap" style="max-height:45vh"><table class="t"><thead><tr><th>Sana</th><th>Kim</th><th class="r">Bo'lishi kerak</th><th class="r">Sanaldi</th><th class="r">Farq</th><th class="r">Olib ketildi</th></tr></thead><tbody>
 ${sh.map((x) => `<tr><td class="num">${fmtDateTime(x.ts)}</td><td>${esc(x.seller || "")}${x.note ? `<div class="muted" style="font-size:12px">${esc(x.note)}</div>` : ""}</td><td class="r num">${money(x.expected)}</td><td class="r num">${money(x.counted)}</td><td class="r">${num(x.diff) === 0 ? '<span class="pill ok">✓</span>' : num(x.diff) < 0 ? `<span class="pill out num">${xNeg(x.diff)}</span>` : `<span class="pill low num">+${money(x.diff)}</span>`}</td><td class="r num">${money(x.taken)}</td></tr>`).join("") || '<tr><td colspan="6" class="muted">Hali kassa yopilmagan</td></tr>'}
 </tbody></table></div></div>`;
}

/* ---------- 5. Buyurtma ro'yxati ---------- */
function xOrdSup(p) {
  if (p.sup && state.suppliers[p.sup]) return p.sup;
  let b = xLive(state.purchases || []).find((x) => (x.items || []).some((i) => i.pid === p.id));
  return (b && b.supplierId) || "";
}
function xOrdNeed(p) {
  let mn = num(p.min || 3),
    qn = num(p.qty),
    r = (state._rt || {})[p.id] || 0;
  return Math.max(1, Math.ceil(Math.max(mn * 2 - qn, r * 30 - qn)));
}
function xOrdGroups() {
  state._ol = state._ol || {};
  let rt = state._rt || {},
    low = activeProducts().filter(
      (p) => num(p.qty) <= num(p.min || 3) || (rt[p.id] > 0 && num(p.qty) / rt[p.id] <= 7),
    ),
    gr = {};
  low.forEach((p) => {
    let s = xOrdSup(p);
    (gr[s] = gr[s] || []).push(p);
  });
  return Object.entries(gr)
    .map(([sid, ps]) => ({
      sid,
      name: sid && state.suppliers[sid] ? state.suppliers[sid].name : "Yetkazib beruvchi noma'lum",
      ps: ps.sort((a, b) => (a.name || "").localeCompare(b.name || "")),
    }))
    .sort((a, b) => !a.sid - !b.sid || a.name.localeCompare(b.name));
}
function xOrdText(gp) {
  let shop = (state.settings || {}).shopName || DEF_SHOP,
    l = gp.ps.map((p) => [p, num(state._ol[p.id] ?? xOrdNeed(p))]).filter((x) => x[1] > 0);
  return `Assalomu alaykum! ${shop} do'koni uchun buyurtma:\n\n${l.map(([p, n], i) => `${i + 1}. ${p.name} — ${n} dona`).join("\n")}\n\nJami: ${l.length} xil tovar. Rahmat!`;
}
function xOrdModal() {
  state._rt = xRates(30);
  let gs = xOrdGroups();
  state._olg = gs;
  openModal(
    "Buyurtma ro'yxati",
    gs.length
      ? `<div class="note">Kam qolgan tovarlar yetkazib beruvchilar bo'yicha ajratildi. Sonini o'zgartirib, ro'yxatni Telegramda yuboring yoki nusxa oling.</div>
 ${gs
   .map(
     (
       gp,
       k,
     ) => `<div class="panel" style="margin-top:12px"><div class="panel-h"><h2>${esc(gp.name)}</h2><span class="spacer"></span>${xSupTg(gp.sid) ? `<button class="btn sm" data-olchat="${k}" title="Yetkazib beruvchining Telegram chatini ochadi, ro'yxat nusxalanadi">\u{1F4AC} Chatini ochish</button>` : ""}<button class="btn sm" data-olcopy="${k}">\u{1F4CB} Nusxa</button><button class="btn sm primary" data-olsend="${k}">\u{1F4E4} Telegram</button></div>
 <div class="tbl-wrap"><table class="t"><thead><tr><th>Tovar</th><th class="r">Qoldiq</th><th class="r">Buyurtma</th></tr></thead><tbody>
 ${gp.ps.map((p) => `<tr><td>${esc(p.name)}</td><td class="r num">${money(p.qty)}</td><td class="r"><input class="f num" style="width:70px;text-align:right" data-olq="${esc(p.id)}" value="${state._ol[p.id] ?? xOrdNeed(p)}" inputmode="numeric"></td></tr>`).join("")}
 </tbody></table></div></div>`,
   )
   .join("")}`
      : '<div class="note">Hamma tovar yetarli — buyurtma kerak emas ✓</div>',
  );
}

/* ---------- 6–7. Hisobot qo'shimchasi ---------- */
function xRepExtra(a, b) {
  let own = isOwner(),
    S = rangeData(a, b),
    R = xRange("returns", a, b),
    X = xRange("expenses", a, b),
    sales = S.sales || [],
    rets = R.list,
    exps = X.list.filter((x) => !x.void),
    tot = sales.reduce((s, x) => s + num(x.total), 0),
    cost = sales.reduce((s, x) => s + (x.items || []).reduce((t, i) => t + num(i.cost) * num(i.qty), 0), 0),
    rAmt = rets.reduce((s, x) => s + num(x.amount), 0),
    rCost = rets.reduce((s, x) => s + (x.items || []).reduce((t, i) => t + num(i.cost) * num(i.qty), 0), 0),
    eAmt = exps.reduce((s, x) => s + num(x.amount), 0),
    net = tot - cost - (rAmt - rCost) - eAmt,
    ready = S.ready && R.ready && X.ready;
  let h = `${ready ? "" : '<div class="note" style="margin-bottom:12px">Qaytarish va xarajatlar yuklanmoqda…</div>'}<div class="kpis">
  <div class="kpi warn"><div class="k">Qaytarildi</div><div class="v num">${money(rAmt)}</div></div>
  <div class="kpi good"><div class="k">Sof savdo (qaytarishsiz)</div><div class="v num">${money(tot - rAmt)}</div></div>
  ${
    own
      ? `<div class="kpi warn"><div class="k">Xarajatlar</div><div class="v num">${money(eAmt)}</div></div>
  <div class="kpi ${net >= 0 ? "good" : "warn"}"><div class="k">Sof foyda</div><div class="v num">${xNeg(net)}</div></div>`
      : ""
  }
 </div>`;
  if (!own) return h;
  // xarajat turlari
  let bc = {};
  exps.forEach((x) => {
    bc[x.cat || "Boshqa"] = (bc[x.cat || "Boshqa"] || 0) + num(x.amount);
  });
  let bcE = Object.entries(bc).sort((x, y) => y[1] - x[1]);
  // sotuvchilar
  let pct = num((state.settings || {}).sellerPct),
    sl = {};
  sales.forEach((x) => {
    let k = x.seller || "—",
      o = (sl[k] = sl[k] || {
        n: 0,
        s: 0,
        r: 0,
      });
    o.n++;
    o.s += num(x.total);
  });
  rets.forEach((x) => {
    let s = sales.find((y) => y.id === x.saleId),
      k = (s && s.seller) || x.seller || "—",
      o = (sl[k] = sl[k] || {
        n: 0,
        s: 0,
        r: 0,
      });
    o.r += num(x.amount);
  });
  h += `<div style="margin-bottom:14px">
 <div class="panel"><div class="panel-h"><h2>Xarajatlar turi bo'yicha</h2></div><div class="panel-b" style="display:grid;gap:10px">
 ${bcE.map(([k, v]) => `<div><div style="display:flex;justify-content:space-between"><span>${esc(k)}</span><b class="num">${money(v)}</b></div><div class="bar"><i style="width:${eAmt ? Math.round((v / eAmt) * 100) : 0}%"></i></div></div>`).join("") || "<div class=\"muted\">Bu davrda xarajat yo'q. Xarajatlar \xABKassa va xarajatlar\xBB bo'limida kiritiladi.</div>"}
 </div></div></div>`;
  // oyma-oy
  let span = (b === 1 / 0 ? Date.now() : b) - a;
  if (span > 40 * 864e5 && sales.length) {
    let mm = {},
      key = (t) => {
        let d = new Date(t);
        return d.getFullYear() * 100 + d.getMonth();
      },
      M = (k) =>
        (mm[k] = mm[k] || {
          s: 0,
          c: 0,
          r: 0,
          rc: 0,
          e: 0,
          n: 0,
        });
    sales.forEach((x) => {
      let o = M(key(x.ts));
      o.s += num(x.total);
      o.n++;
      o.c += (x.items || []).reduce((t, i) => t + num(i.cost) * num(i.qty), 0);
    });
    rets.forEach((x) => {
      let o = M(key(x.ts));
      o.r += num(x.amount);
      o.rc += (x.items || []).reduce((t, i) => t + num(i.cost) * num(i.qty), 0);
    });
    exps.forEach((x) => {
      M(key(x.ts)).e += num(x.amount);
    });
    let ks = Object.keys(mm)
      .map(Number)
      .sort((x, y) => y - x);
    h += `<div class="panel" style="margin-bottom:14px"><div class="panel-h"><h2>Oyma-oy</h2></div><div class="tbl-wrap"><table class="t"><thead><tr><th>Oy</th><th class="r">Cheklar</th><th class="r">Savdo</th><th class="r">Qaytarish</th><th class="r">Yalpi foyda</th><th class="r">Xarajat</th><th class="r">Sof foyda</th></tr></thead><tbody>
  ${ks
    .map((k) => {
      let o = mm[k],
        gp = o.s - o.c - (o.r - o.rc),
        nt = gp - o.e,
        pv = mm[k % 100 === 0 ? k - 89 : k - 1],
        ch = pv && pv.s ? Math.round(((o.s - pv.s) / pv.s) * 100) : null;
      return `<tr><td>${xMon[k % 100]} ${Math.floor(k / 100)}</td><td class="r num">${o.n}</td><td class="r num">${money(o.s)}${ch == null ? "" : ` <span class="muted" style="font-size:12px">${ch >= 0 ? "▲" : "▼"}${Math.abs(ch)}%</span>`}</td><td class="r num">${money(o.r)}</td><td class="r num">${xNeg(gp)}</td><td class="r num">${money(o.e)}</td><td class="r num"><b>${xNeg(nt)}</b></td></tr>`;
    })
    .join("")}
  </tbody></table></div></div>`;
  }
  return h;
}

/* ---------- Bosh sahifa ogohlantirishi ---------- */
function xHomeWarn() {
  let ex = xExpList(!1),
    low = activeProducts().filter((p) => num(p.qty) <= num(p.min || 3)).length,
    sh = xShiftLast(),
    h = "";
  ex.length &&
    (h += `<button class="btn warn" style="width:100%;margin-bottom:12px;padding:12px" data-x="exp">⏳ ${ex.length} ta tovarning muddati yaqin yoki o'tgan — ko'rish</button>`);
  return (
    h +
    `<div class="quick" style="margin-bottom:12px"><button class="btn" data-x="order">\u{1F6D2} Buyurtma ro'yxati${low ? ` (${low})` : ""}</button><button class="btn" data-gotab="kassa">\u{1F4B5} Kassani yopish</button><button class="btn" data-x="retfind">↩ Qaytarish</button></div>`
  );
}

/* ---------- Hodisalar ---------- */
document.addEventListener(
  "click",
  async (n) => {
    let t = n.target.closest("[data-x],[data-retsale],[data-exvoid],[data-olsend],[data-olcopy]");
    if (!t) return;
    let d = t.dataset;
    if (d.retsale) {
      n.stopPropagation();
      xRetOpen(d.retsale);
      return;
    }
    if (d.exvoid) {
      if (!isOwner()) return;
      dbUpdate("expenses", d.exvoid, {
        void: !0,
        voidBy: state.seller || "",
      });
      toast("Xarajat bekor qilindi");
      return;
    }
    if (d.olsend != null || d.olcopy != null) {
      let gp = (state._olg || [])[+(d.olsend ?? d.olcopy)];
      if (!gp) return;
      let txt = xOrdText(gp);
      if (d.olsend != null) {
        window.open(
          "https://t.me/share/url?url=" + encodeURIComponent(" ") + "&text=" + encodeURIComponent(txt),
          "_blank",
        );
        return;
      }
      try {
        await navigator.clipboard.writeText(txt);
        toast("Nusxa olindi");
      } catch {
        openModal(
          "Buyurtma matni",
          `<textarea class="f" style="width:100%;min-height:220px">${esc(txt)}</textarea>`,
        );
      }
      return;
    }
    let a = d.x;
    if (a === "retfind") xRetFind();
    else if (a === "retdo") xRetDo(t);
    else if (a === "exp") xExpModal();
    else if (a === "expall") {
      state._expAll = !0;
      xExpModal();
    } else if (a === "expnear") {
      state._expAll = !1;
      xExpModal();
    } else if (a === "shclose") xShiftClose(t);
    else if (a === "exadd") xExpenseAdd(t);
    else if (a === "order") {
      state._ol = {};
      xOrdModal();
    }
  },
  !0,
);
document.addEventListener(
  "input",
  (n) => {
    let t = n.target;
    if (!t) return;
    if (t.dataset && t.dataset.retq != null) {
      let el = qsel("#retSum");
      el && (el.textContent = money(xRetCalc().amount));
      return;
    }
    if (t.id === "shCount") {
      xShiftUpd();
      return;
    }
    if (t.dataset && t.dataset.olq) {
      state._ol = state._ol || {};
      state._ol[t.dataset.olq] = t.value;
      return;
    }
  },
  !0,
);
document.addEventListener(
  "change",
  (n) => {
    let t = n.target;
    if (!t) return;
    if (t.dataset && t.dataset.iexp != null && intake && intake.lines[+t.dataset.iexp]) {
      intake.lines[+t.dataset.iexp].exp = t.value;
      return;
    }
    if (["drOn", "drDays", "drMin"].includes(t.id) && isOwner()) {
      debtRemindSave();
      return;
    }
    if (["alOn", "alPct", "alSum", "alVoice"].includes(t.id) && isOwner()) {
      alertsSave();
      return;
    }
    if (t.id === "expDays" && isOwner()) {
      dbUpdate("meta", "settings", {
        expDays: num(t.value),
      });
      state.settings.expDays = num(t.value);
      xExpModal();
      return;
    }
    if (t.id === "selPct" && isOwner()) {
      dbUpdate("meta", "settings", {
        sellerPct: Math.max(0, Math.min(100, num(t.value))),
      });
      toast("Saqlandi");
      return;
    }
  },
  !0,
);
document.addEventListener(
  "keydown",
  (n) => {
    if (n.key !== "Enter" || !n.target) return;
    if (n.target.id === "retNo") {
      n.preventDefault();
      n.stopPropagation();
      xRetByNo(n.target.value);
    }
  },
  !0,
);
/* ===== /Qo'shimcha bo'limlar ===== */

