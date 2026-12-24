/* ---------- Kirimlar tarixi (kim qabul qilgan) ---------- */
/* ===== Tuzatish (storno) va filtrlar: kirimlar, xarajatlar ===== */
// Asl yozuv o'chirilmaydi. Tuzatishda 2 ta yangi yozuv paydo bo'ladi:
//  1) "rev" — asl yozuvni teskari belgida qaytaradi (summalar avtomatik nolga tushadi),
//  2) "fix" — to'g'ri qiymatlar. O'chirishda faqat "rev" yoziladi (del:true).
// Ikkalasi ham asl yozuv sanasida turadi — hisobotlar to'g'ri kunga tushadi.
var xFixWin = 864e5;
function xUq(l) {
  let s = new Set();
  return l.filter((x) => !x || !x.id || (!s.has(x.id) && s.add(x.id)));
}
function xRevSet(l) {
  return new Set(l.filter((x) => x && x.rev).map((x) => x.rev));
}
function xLive(l) {
  let rv = xRevSet(l);
  return l.filter((x) => x && !x.rev && !x.void && !rv.has(x.id));
}
function xFixLeft(x) {
  return Math.max(0, num(x.ts) + xFixWin - Date.now());
}
function xFixCan(x, perm) {
  if (!x || x.rev || x.void) return !1;
  if (isOwner()) return !0;
  return xCan(perm) && xFixLeft(x) > 0 && (x.seller || "") === (state.seller || "");
}
function xFixLeftTxt(x) {
  if (isOwner()) return "";
  let m = Math.ceil(xFixLeft(x) / 6e4);
  return m > 60 ? `${Math.floor(m / 60)} soat ${m % 60} daqiqa` : `${m} daqiqa`;
}
async function xRevExists(col, id) {
  let loc = (state[col] || []).some((x) => x.rev === id);
  if (loc) return !0;
  try {
    let s = await fsGetDocs(fsQuery(fsCollection(fire.db, col), fsWhere("rev", "==", id)));
    return !s.empty;
  } catch (e) {
    console.error(e);
    return !1;
  }
}
function xFixWhy() {
  return ((qsel("#fxWhy") || {}).value || "").trim();
}

/* --- Davr (kun / oy / sana) filtri --- */
var xPers = [
  ["today", "Bugun"],
  ["yest", "Kecha"],
  ["week", "7 kun"],
  ["month", "Shu oy"],
  ["prevmonth", "O'tgan oy"],
  ["pickday", "Kun tanlash"],
  ["pickmonth", "Oy tanlash"],
  ["range", "Sana oralig'i"],
];
function xF(k, def) {
  state._F = state._F || {};
  return (state._F[k] =
    state._F[k] ||
    Object.assign(
      {
        per: "month",
        m: fmtDay(Date.now()).slice(0, 7),
        d: fmtDay(Date.now()),
        a: "",
        b: "",
        show: "",
      },
      def || {},
    ));
}
function xPerRange(F) {
  let t = new Date();
  t.setHours(0, 0, 0, 0);
  let T = t.getTime(),
    day = (s) => new Date(s + "T00:00:00").getTime(),
    add = (ms, n) => {
      let d = new Date(ms);
      d.setDate(d.getDate() + n);
      return d.getTime();
    };
  switch (F.per) {
    case "today":
      return [T, 1 / 0];
    case "yest":
      return [add(T, -1), T];
    case "week":
      return [add(T, -6), 1 / 0];
    case "prevmonth":
      return [
        new Date(t.getFullYear(), t.getMonth() - 1, 1).getTime(),
        new Date(t.getFullYear(), t.getMonth(), 1).getTime(),
      ];
    case "pickday": {
      let a = F.d ? day(F.d) : T;
      return [a, add(a, 1)];
    }
    case "pickmonth": {
      let [y, m] = (F.m || fmtDay(Date.now()).slice(0, 7)).split("-").map(Number);
      return [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime()];
    }
    case "range": {
      let a = F.a ? day(F.a) : 0,
        b = F.b ? add(day(F.b), 1) : 1 / 0;
      return [a, b];
    }
    default:
      return [new Date(t.getFullYear(), t.getMonth(), 1).getTime(), 1 / 0];
  }
}
function xPerLabel(F) {
  let p = xPers.find((x) => x[0] === F.per),
    dd = (s) => (s ? s.split("-").reverse().join(".") : "…");
  if (F.per === "pickday") return dd(F.d);
  if (F.per === "pickmonth") {
    let [y, m] = (F.m || "").split("-").map(Number);
    return y ? `${xMon[m - 1]} ${y}` : "Oy";
  }
  if (F.per === "range") return `${dd(F.a)} — ${dd(F.b)}`;
  return p ? p[1] : "";
}
function xPerUI(k, F) {
  return `<div class="chips" style="margin-bottom:8px">${xPers.map(([v, t]) => `<button data-fk="${k}" data-fper="${v}" aria-pressed="${F.per === v}">${t}</button>`).join("")}</div>
 ${F.per === "pickday" ? `<div class="toolbar"><label class="l" style="margin:0">Kun<input type="date" class="f" data-fk="${k}" data-ff="d" value="${esc(F.d || "")}"></label></div>` : ""}
 ${F.per === "pickmonth" ? `<div class="toolbar"><label class="l" style="margin:0">Oy<input type="month" class="f" data-fk="${k}" data-ff="m" value="${esc(F.m || "")}"></label></div>` : ""}
 ${F.per === "range" ? `<div class="toolbar" style="gap:8px"><label class="l" style="margin:0">Dan<input type="date" class="f" data-fk="${k}" data-ff="a" value="${esc(F.a || "")}"></label><label class="l" style="margin:0">Gacha<input type="date" class="f" data-fk="${k}" data-ff="b" value="${esc(F.b || "")}"></label></div>` : ""}`;
}
function xData(col, a, b) {
  let R = xRange(col, a, b),
    l = xUq((R.list || []).concat(state[col] || [])).filter((x) => num(x.ts) >= a && num(x.ts) < b);
  return {
    list: l,
    ready: R.ready,
  };
}
function xCsv(name, rows) {
  let t =
    "﻿" +
    rows.map((r) => r.map((c) => '"' + String(c ?? "").replace(/"/g, '""') + '"').join(";")).join("\r\n");
  downloadFile(name, t, "text/csv");
}
function xSel(k, f, val, opts, all) {
  return `<select class="f" style="width:100%" data-fk="${k}" data-ff="${f}"><option value="">${all}</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === val ? "selected" : ""}>${esc(t)}</option>`).join("")}</select>`;
}
function xFRefresh(k) {
  k === "il" ? xIntakeLog() : render();
}

/* ---------- Kirimlar tarixi (filtr bilan) ---------- */
function xIntakeLog() {
  let F = xF("il", {
      per: "month",
    }),
    [a, b] = xPerRange(F),
    D = xData("purchases", a, b),
    all = D.list,
    rv = xRevSet(all),
    sc = isOwner() || xCan("seeCost"),
    base = F.show ? all.filter((x) => !x.rev) : xLive(all),
    qq = (F.q || "").toLowerCase().trim(),
    l = base
      .filter(
        (x) =>
          (!F.sup || x.supplierId === F.sup) &&
          (!F.who || (x.seller || "—") === F.who) &&
          (!qq ||
            (x.items || []).some(
              (i) =>
                (i.name || "").toLowerCase().includes(qq) ||
                bcs(state.products[i.pid]).some((c) => c.includes(qq)),
            )),
      )
      .sort((x, y) => y.ts - x.ts),
    live = l.filter((x) => !x.void && !rv.has(x.id)),
    sups = [
      ...new Map(all.filter((x) => x.supplierId).map((x) => [x.supplierId, x.supplierName || ""])).entries(),
    ],
    ws = [...new Set(all.map((x) => x.seller || "—"))],
    tot = live.reduce((s, x) => s + num(x.total), 0),
    dn = live.reduce((s, x) => s + (x.items || []).reduce((t, i) => t + num(i.qty), 0), 0),
    debt = live.reduce((s, x) => s + num(x.debt), 0);
  state._ilRows = l;
  openModal(
    "Kirimlar tarixi",
    `<div id="ilBox">${xPerUI("il", F)}
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;align-items:center">
  ${xSel(
    "il",
    "sup",
    F.sup || "",
    sups.map(([id, n]) => [id, n || "—"]),
    "Hamma yetkazib beruvchilar",
  )}
  ${xSel(
    "il",
    "who",
    F.who || "",
    ws.map((w) => [w, w]),
    "Hamma qabul qiluvchilar",
  )}
  <input class="f" data-fk="il" data-ff="q" value="${esc(F.q || "")}" placeholder="Tovar nomi yoki shtrix-kod">
  <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-fk="il" data-ff="show" ${F.show ? "checked" : ""}> O'zgartirilganlarni ham ko'rsatish</label>
 </div>
 ${D.ready ? "" : '<div class="note">Eski kirimlar yuklanmoqda…</div>'}
 <div class="note" style="margin:8px 0;font-size:14px"><b>${esc(xPerLabel(F))}</b>: ${live.length} ta kirim \xB7 ${money(dn)} dona${sc ? ` \xB7 summa <b class="num">${money(tot)}</b> so'm \xB7 qarzga <b class="num">${money(debt)}</b> so'm` : ""}</div>
 <div class="tbl-wrap" style="max-height:50vh"><table class="t"><thead><tr><th>Sana</th><th>Kim qabul qildi</th><th>Yetkazib beruvchi</th><th class="r">Tovar</th><th class="r">Summa</th><th></th></tr></thead><tbody>
 ${
   l
     .slice(0, 400)
     .map((x) => {
       let gone = x.void || rv.has(x.id),
         st = gone
           ? '<span class="pill out">o\'zgartirilgan / bekor</span>'
           : x.fix
             ? '<span class="pill low">✏️ tuzatilgan</span>'
             : "";
       return `<tr class="click" data-ilshow="${esc(x.id)}" style="${gone ? "opacity:.55;text-decoration:line-through" : ""}"><td class="num">${fmtDateTime(x.ts)}</td><td><b>${esc(x.seller || "—")}</b></td><td>${esc(x.supplierName || "")}</td><td class="r num">${(x.items || []).length} xil \xB7 ${money((x.items || []).reduce((s, i) => s + num(i.qty), 0))} dona</td><td class="r num">${sc ? money(x.total) : "—"}</td><td>${st}${!gone && xFixCan(x, "intake") ? ' <span title="Tuzatsa bo\'ladi">✏️</span>' : ""}</td></tr>`;
     })
     .join("") || '<tr><td colspan="6" class="muted">Bu davrda kirim topilmadi</td></tr>'
 }
 </tbody></table></div></div>`,
    `<button class="btn" data-x="ilcsv">⬇ Excelga (CSV)</button><span class="spacer"></span><button class="btn" data-close="x">Yopish</button>`,
  );
  D.ready ||
    setTimeout(() => {
      qsel("#ilBox") && xRange("purchases", a, b).ready && xIntakeLog();
    }, 900);
}
function xIntakeCsv() {
  let F = xF("il"),
    sc = isOwner() || xCan("seeCost"),
    rows = [
      [
        "Sana",
        "Kim qabul qildi",
        "Yetkazib beruvchi",
        "Tovar",
        "Soni",
        ...(sc ? ["Kirim narxi", "Summa"] : []),
        "Muddati",
        "Holati",
      ],
    ],
    rv = xRevSet(state._ilRows || []);
  (state._ilRows || []).forEach((x) =>
    (x.items || []).forEach((i) =>
      rows.push([
        fmtDateTime(x.ts),
        x.seller || "",
        x.supplierName || "",
        i.name,
        num(i.qty),
        ...(sc ? [num(i.cost), num(i.qty) * num(i.cost)] : []),
        i.exp || "",
        x.void || rv.has(x.id) ? "o'zgartirilgan" : x.fix ? "tuzatilgan" : "",
      ]),
    ),
  );
  xCsv(`kirimlar-${fmtDay(Date.now())}.csv`, rows);
}
function xFindP(id) {
  return (
    (state._ilRows || []).find((x) => x.id === id) ||
    (state.purchases || []).find((x) => x.id === id) ||
    Object.values(state._xr || {})
      .flatMap((r) => r.list || [])
      .find((x) => x.id === id)
  );
}
function xIntakeShow(id) {
  let b = xFindP(id);
  if (!b) return;
  let sc = isOwner() || xCan("seeCost"),
    pool = xUq((state._ilRows || []).concat(state.purchases || [])),
    gone = b.void || xRevSet(pool).has(b.id),
    orig = b.fix && pool.find((x) => x.id === b.fix),
    can = !gone && xFixCan(b, "intake");
  openModal(
    "Kirim \xB7 " + fmtDateTime(b.ts),
    `<div class="note">Qabul qildi: <b>${esc(b.seller || "—")}</b> \xB7 yetkazib beruvchi: <b>${esc(b.supplierName || "")}</b>${sc ? ` \xB7 jami <b>${money(b.total)}</b> so'm, to'landi ${money(b.paid)}, qarzga ${money(b.debt)}` : ""}</div>
 ${b.fix ? `<div class="note" style="margin-top:6px">✏️ Tuzatilgan: <b>${esc(b.fixBy || "")}</b>, ${fmtDateTime(b.at || b.ts)}${b.why ? ` · sababi: ${esc(b.why)}` : ""}${orig && sc ? ` · avval: ${money(orig.total)} so'm` : ""}</div>` : ""}
 ${gone ? '<div class="note" style="margin-top:6px">Bu kirim tuzatilgan yoki bekor qilingan — hisobga olinmaydi.</div>' : ""}
 <div class="tbl-wrap" style="margin-top:8px"><table class="t"><thead><tr><th>Tovar</th><th class="r">Soni</th>${sc ? '<th class="r">Kirim narxi</th><th class="r">Summa</th>' : ""}<th>Muddati</th></tr></thead><tbody>
 ${(b.items || []).map((i) => `<tr><td>${esc(i.name)}</td><td class="r num">${money(i.qty)}</td>${sc ? `<td class="r num">${money(i.cost)}</td><td class="r num">${money(num(i.qty) * num(i.cost))}</td>` : ""}<td class="num">${i.exp ? i.exp.split("-").reverse().join(".") : ""}</td></tr>`).join("")}
 </tbody></table></div>
 ${can && !isOwner() ? `<div class="muted" style="font-size:13px;margin-top:8px">Tuzatish uchun qolgan vaqt: <b>${xFixLeftTxt(b)}</b></div>` : ""}
 ${!gone && !can && !isOwner() ? '<div class="muted" style="font-size:13px;margin-top:8px">Kirimni faqat 24 soat ichida, o\'zi kiritgan xodim tuzata oladi. Keyin — rahbar.</div>' : ""}`,
    `<button class="btn" data-x="intakelog">← Ortga</button><span class="spacer"></span>${can ? `<button class="btn danger" data-ildel="${esc(b.id)}">🗑 Bekor qilish</button><button class="btn primary" data-iledit="${esc(b.id)}">✏️ Tuzatish</button>` : ""}`,
  );
}
function xIntakeEdit(id) {
  let b = xFindP(id);
  if (!b || !xFixCan(b, "intake")) return;
  intake = {
    open: !0,
    fixOf: b.id,
    fixSrc: b,
    supplierId: b.supplierId || "",
    paid: String(num(b.paid)),
    lines: (b.items || []).map((i) => ({
      pid: i.pid,
      name: i.name,
      qty: num(i.qty),
      cost: num(i.cost),
      exp: i.exp || "",
    })),
  };
  renderIntakeModal();
}
function xIntakeDelAsk(id) {
  let b = xFindP(id);
  if (!b || !xFixCan(b, "intake")) return;
  openModal(
    "Kirimni bekor qilish",
    `<div class="note">${fmtDateTime(b.ts)} \xB7 ${esc(b.supplierName || "")} \xB7 ${(b.items || []).length} xil tovar${isOwner() || xCan("seeCost") ? ` \xB7 ${money(b.total)} so'm` : ""}</div>
 <p>Bekor qilinsa: tovarlar qoldig'idan ayriladi, yetkazib beruvchiga qarz ${money(b.debt)} so'm kamayadi. Asl yozuv tarixda qoladi.</p>
 <label class="l" for="fxWhy">Sababi (majburiy)<input id="fxWhy" class="f" placeholder="Masalan: xato kiritildi, ikki marta kiritilgan"></label>`,
    `<button class="btn" data-ilshow="${esc(b.id)}">← Ortga</button><span class="spacer"></span><button class="btn danger" data-ildeldo="${esc(b.id)}">🗑 Bekor qilish</button>`,
  );
}
// Kirim farqini qoldiq / tannarx / muddat / qarzga qo'llash
async function xIntakeApply(oldB, newB) {
  let oq = {},
    nq = {},
    nl = {};
  ((oldB && oldB.items) || []).forEach((i) => (oq[i.pid] = (oq[i.pid] || 0) + num(i.qty)));
  ((newB && newB.items) || []).forEach((i) => {
    nq[i.pid] = (nq[i.pid] || 0) + num(i.qty);
    nl[i.pid] = i;
  });
  for (let pid of new Set([...Object.keys(oq), ...Object.keys(nq)])) {
    let p = state.products[pid];
    if (!p) continue;
    let d = (nq[pid] || 0) - (oq[pid] || 0),
      o = {};
    d && (o.qty = incBy(d));
    nl[pid] && num(nl[pid].cost) !== num(p.cost) && (o.cost = num(nl[pid].cost));
    let ex = p.expiries || [],
      oi = (oldB.items || []).find((i) => i.pid === pid),
      nx = ex;
    if (oi && oi.exp) {
      let k = nx.findIndex(
        (e) => e.d === oi.exp && num(e.q) === num(oi.qty) && Math.abs(num(e.ts) - num(oldB.ts)) < 6e5,
      );
      k < 0 && (k = nx.findIndex((e) => e.d === oi.exp));
      k >= 0 && (nx = nx.filter((_, j) => j !== k));
    }
    nl[pid] &&
      nl[pid].exp &&
      (nx = [
        ...nx,
        {
          d: nl[pid].exp,
          q: num(nl[pid].qty),
          ts: num(oldB.ts),
        },
      ].slice(-20));
    nx !== ex && (o.expiries = nx);
    Object.keys(o).length && (await dbUpdate("products", pid, o));
  }
  let os = oldB.supplierId,
    ns = newB && newB.supplierId,
    od = num(oldB.debt),
    nd = newB ? num(newB.debt) : 0;
  if (os && os === ns) {
    nd - od &&
      state.suppliers[os] &&
      (await dbUpdate("suppliers", os, {
        debt: incBy(nd - od),
      }));
  } else {
    os &&
      od &&
      state.suppliers[os] &&
      (await dbUpdate("suppliers", os, {
        debt: incBy(-od),
      }));
    ns &&
      nd &&
      state.suppliers[ns] &&
      (await dbUpdate("suppliers", ns, {
        debt: incBy(nd),
      }));
  }
}
function xRevDoc(b, extra) {
  let r = {
    ...b,
  };
  delete r.id;
  delete r.notified;
  delete r.fix;
  delete r.fixBy;
  delete r.at;
  delete r.why;
  return {
    ...r,
    rev: b.id,
    total: -num(b.total),
    paid: -num(b.paid),
    debt: -num(b.debt),
    items: (b.items || []).map((i) => ({
      ...i,
      qty: -num(i.qty),
    })),
    fixBy: state.seller || "",
    at: Date.now(),
    ...extra,
  };
}
async function xIntakeDelDo(id, btn) {
  let b = xFindP(id);
  if (!b || !xFixCan(b, "intake")) return;
  let why = xFixWhy();
  if (!why) {
    toast("Sababini yozing");
    return;
  }
  btn && (btn.disabled = !0);
  if (await xRevExists("purchases", b.id)) {
    toast("Bu kirim allaqachon o'zgartirilgan");
    xIntakeLog();
    return;
  }
  await dbSet(
    "purchases",
    newId(),
    xRevDoc(b, {
      del: !0,
      why,
    }),
  );
  await xIntakeApply(b, null);
  toast("Kirim bekor qilindi");
  xIntakeLog();
}
async function xIntakeFixSave(btn) {
  let b = intake && intake.fixSrc;
  if (!b || !xFixCan(b, "intake")) {
    toast("Tuzatish vaqti o'tgan");
    return;
  }
  let tot = intake.lines.reduce((s, l) => s + num(l.qty) * num(l.cost), 0),
    paid = Math.min(tot, num(intake.paid)),
    c = state.suppliers[intake.supplierId],
    nb = {
      ts: num(b.ts),
      fix: b.id,
      supplierId: intake.supplierId,
      supplierName: c ? c.name : "",
      items: intake.lines.map((l) => ({
        pid: l.pid,
        name: l.name,
        qty: num(l.qty),
        cost: num(l.cost),
        exp: l.exp || "",
      })),
      total: tot,
      paid,
      debt: tot - paid,
      seller: b.seller || "",
      fixBy: state.seller || "",
      at: Date.now(),
      why: (intake.why || "").trim(),
    };
  if (!nb.why) {
    toast("Tuzatish sababini yozing");
    let w = qsel("#fxWhyIn");
    w && w.focus();
    btn && (btn.disabled = !1);
    return;
  }
  if (await xRevExists("purchases", b.id)) {
    toast("Bu kirim allaqachon o'zgartirilgan");
    intake = null;
    xIntakeLog();
    return;
  }
  await dbSet("purchases", newId(), xRevDoc(b, {}));
  await dbSet("purchases", newId(), nb);
  await xIntakeApply(b, nb);
  intake = null;
  toast("Kirim tuzatildi");
  xIntakeLog();
}

/* ---------- Xarajatlar: filtr, tuzatish ---------- */
function xExpSection() {
  let F = xF("ex", {
      per: "month",
    }),
    [a, b] = xPerRange(F),
    D = xData("expenses", a, b),
    all = D.list,
    rv = xRevSet(all),
    base = F.show ? all.filter((x) => !x.rev) : xLive(all),
    qq = (F.q || "").toLowerCase().trim(),
    l = base
      .filter(
        (x) =>
          (!F.cat || x.cat === F.cat) &&
          (!F.pay || x.pay === F.pay) &&
          (!F.who || (x.seller || "—") === F.who) &&
          (!qq || (x.note || "").toLowerCase().includes(qq) || (x.cat || "").toLowerCase().includes(qq)),
      )
      .sort((x, y) => y.ts - x.ts),
    live = l.filter((x) => !x.void && !rv.has(x.id)),
    sum = live.reduce((s, x) => s + num(x.amount), 0),
    byC = {};
  live.forEach((x) => (byC[x.cat || "Boshqa"] = (byC[x.cat || "Boshqa"] || 0) + num(x.amount)));
  let bc = Object.entries(byC).sort((x, y) => y[1] - x[1]),
    pays = {
      cash: "Kassadan naqd",
      card: "Karta / Click",
      other: "Boshqa joydan",
    },
    cats = [...new Set([...xExpCats, ...all.map((x) => x.cat).filter(Boolean)])],
    ws = [...new Set(all.map((x) => x.seller || "—"))],
    bp = {};
  live.forEach((x) => (bp[x.pay || "cash"] = (bp[x.pay || "cash"] || 0) + num(x.amount)));
  state._exRows = l;
  D.ready ||
    setTimeout(() => {
      state.tab === "kassa" && xRange("expenses", a, b).ready && render();
    }, 900);
  return `<h2 style="margin-top:18px">Xarajatlar \xB7 ${esc(xPerLabel(F))} \xB7 <span class="num">${money(sum)}</span> so'm</h2>
 <div class="panel"><div class="panel-b" style="display:grid;gap:8px">
 ${xPerUI("ex", F)}
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;align-items:center">
  ${xSel(
    "ex",
    "cat",
    F.cat || "",
    cats.map((c) => [c, c]),
    "Hamma turlar",
  )}
  ${xSel("ex", "pay", F.pay || "", Object.entries(pays), "Hamma to'lov usullari")}
  ${xSel(
    "ex",
    "who",
    F.who || "",
    ws.map((w) => [w, w]),
    "Hamma xodimlar",
  )}
  <input class="f" id="exQ" data-fk="ex" data-ff="q" value="${esc(F.q || "")}" placeholder="Izoh bo'yicha qidirish">
  <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-fk="ex" data-ff="show" ${F.show ? "checked" : ""}> O'zgartirilganlarni ham ko'rsatish</label>
  <button class="btn" data-x="excsv">⬇ Excelga (CSV)</button>
 </div>
 ${D.ready ? "" : '<div class="note">Eski xarajatlar yuklanmoqda…</div>'}
 ${
   bc.length
     ? `<div style="display:grid;gap:6px">${bc.map(([k, v]) => `<div><div style="display:flex;justify-content:space-between;font-size:13px"><span>${esc(k)}</span><b class="num">${money(v)}</b></div><div class="bar"><i style="width:${sum ? Math.round((v / sum) * 100) : 0}%"></i></div></div>`).join("")}</div>
 <div class="muted" style="font-size:13px">${Object.entries(bp)
   .map(([k, v]) => `${esc(pays[k] || k)}: <b class="num">${money(v)}</b>`)
   .join(" \xB7 ")} \xB7 ${live.length} ta yozuv</div>`
     : ""
 }
 </div></div>
 <div class="panel" style="margin-top:8px"><div class="tbl-wrap" style="max-height:45vh"><table class="t"><thead><tr><th>Sana</th><th>Turi</th><th>Izoh</th><th>Kim</th><th>To'lov</th><th class="r">Summa</th><th></th></tr></thead><tbody>
 ${
   l
     .map((x) => {
       let gone = x.void || rv.has(x.id),
         can = !gone && xFixCan(x, "exp");
       return `<tr style="${gone ? "opacity:.55;text-decoration:line-through" : ""}"><td class="num">${fmtDateTime(x.ts)}</td><td>${esc(x.cat)}</td><td>${esc(x.note || "")}${x.fix ? ` <span class="pill low" title="${esc((x.fixBy || "") + (x.why ? " · " + x.why : ""))}">✏️ tuzatilgan</span>` : ""}${gone ? ' <span class="pill out">o\'zgartirilgan</span>' : ""}</td><td>${esc(x.seller || "")}</td><td>${esc(pays[x.pay] || "")}</td><td class="r num">${money(x.amount)}</td><td class="r">${can ? `<button class="btn sm" data-exedit="${esc(x.id)}" title="${isOwner() ? "Tuzatish" : "Tuzatish · qoldi " + xFixLeftTxt(x)}">✏️ Tuzatish</button>` : ""}</td></tr>`;
     })
     .join("") || '<tr><td colspan="7" class="muted">Bu davrda xarajat yo\'q</td></tr>'
 }
 </tbody></table></div></div>
 ${isOwner() ? "" : '<div class="muted" style="font-size:12px;margin-top:6px">Xato kiritilgan xarajatni 24 soat ichida o\'zingiz tuzata yoki o\'chira olasiz. Keyin — faqat rahbar.</div>'}`;
}
function xExpCsv() {
  let pays = {
      cash: "Kassadan naqd",
      card: "Karta / Click",
      other: "Boshqa joydan",
    },
    rv = xRevSet(state._exRows || []),
    rows = [["Sana", "Turi", "Izoh", "Kim", "To'lov", "Summa", "Holati"]];
  (state._exRows || []).forEach((x) =>
    rows.push([
      fmtDateTime(x.ts),
      x.cat || "",
      x.note || "",
      x.seller || "",
      pays[x.pay] || "",
      num(x.amount),
      x.void || rv.has(x.id) ? "o'zgartirilgan" : x.fix ? "tuzatilgan" : "",
    ]),
  );
  xCsv(`xarajatlar-${fmtDay(Date.now())}.csv`, rows);
}
function xFindE(id) {
  return (state._exRows || []).find((x) => x.id === id) || (state.expenses || []).find((x) => x.id === id);
}
function xExpEdit(id) {
  let x = xFindE(id);
  if (!x || !xFixCan(x, "exp")) return;
  let cats = [...new Set([...xExpCats, x.cat].filter(Boolean))];
  openModal(
    "Xarajatni tuzatish",
    `<div class="note">${fmtDateTime(x.ts)} \xB7 kiritgan: <b>${esc(x.seller || "")}</b>${isOwner() ? "" : ` \xB7 tuzatish uchun qoldi: <b>${xFixLeftTxt(x)}</b>`}</div>
 <div class="fg" style="margin-top:8px">
  <label class="l" for="fxAmt">Summa<input id="fxAmt" class="f num" inputmode="numeric" value="${num(x.amount)}"></label>
  <label class="l" for="fxCat">Turi<select id="fxCat" class="f">${cats.map((c) => `<option ${c === x.cat ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
  <label class="l" for="fxPay">Qayerdan to'landi<select id="fxPay" class="f"><option value="cash" ${x.pay === "cash" ? "selected" : ""}>Kassadagi naqd puldan</option><option value="card" ${x.pay === "card" ? "selected" : ""}>Karta / Click</option><option value="other" ${x.pay === "other" ? "selected" : ""}>Boshqa joydan (cho'ntakdan)</option></select></label>
  <label class="l" for="fxNote">Izoh<input id="fxNote" class="f" value="${esc(x.note || "")}"></label>
  <label class="l" for="fxWhy" style="grid-column:1/-1">Tuzatish sababi (majburiy)<input id="fxWhy" class="f" placeholder="Masalan: summa xato yozilgan"></label>
 </div>
 <div class="muted" style="font-size:13px;margin-top:6px">Asl yozuv tarixda qoladi, hisobotlar va kassa avtomatik to'g'rilanadi.</div>`,
    `<button class="btn danger" data-exdel="${esc(x.id)}">🗑 O'chirish</button><span class="spacer"></span><button class="btn" data-close="x">Yopish</button><button class="btn primary" data-exfix="${esc(x.id)}">Saqlash</button>`,
  );
}
async function xExpFixDo(id, del, btn) {
  let x = xFindE(id);
  if (!x || !xFixCan(x, "exp")) {
    toast("Tuzatish vaqti o'tgan");
    return;
  }
  let why = xFixWhy();
  if (!why) {
    toast("Sababini yozing");
    let w = qsel("#fxWhy");
    w && w.focus();
    return;
  }
  let nw = null;
  if (!del) {
    let a = num((qsel("#fxAmt") || {}).value);
    if (a <= 0) {
      toast("Summani yozing");
      return;
    }
    nw = {
      ts: num(x.ts),
      fix: x.id,
      amount: a,
      cat: (qsel("#fxCat") || {}).value || x.cat || "Boshqa",
      pay: (qsel("#fxPay") || {}).value || x.pay || "cash",
      note: ((qsel("#fxNote") || {}).value || "").trim(),
      seller: x.seller || "",
      fixBy: state.seller || "",
      at: Date.now(),
      why,
    };
    if (nw.amount === num(x.amount) && nw.cat === x.cat && nw.pay === x.pay && nw.note === (x.note || "")) {
      toast("Hech narsa o'zgarmadi");
      return;
    }
  }
  btn && (btn.disabled = !0);
  if (await xRevExists("expenses", x.id)) {
    toast("Bu xarajat allaqachon o'zgartirilgan");
    closeModal();
    return;
  }
  let r = {
    ...x,
  };
  delete r.id;
  delete r.fix;
  delete r.fixBy;
  delete r.at;
  delete r.why;
  await dbSet("expenses", newId(), {
    ...r,
    rev: x.id,
    amount: -num(x.amount),
    fixBy: state.seller || "",
    at: Date.now(),
    why,
    ...(del
      ? {
          del: !0,
        }
      : {}),
  });
  nw && (await dbSet("expenses", newId(), nw));
  closeModal();
  toast(del ? "Xarajat o'chirildi" : "Xarajat tuzatildi");
  render();
}

/* --- Hodisalar --- */
document.addEventListener("click", async (n) => {
  let t = n.target.closest(
    "[data-fper],[data-iledit],[data-ildel],[data-ildeldo],[data-exedit],[data-exfix],[data-exdel],[data-x]",
  );
  if (!t) return;
  let d = t.dataset;
  if (d.fper) {
    let F = xF(d.fk);
    F.per = d.fper;
    xFRefresh(d.fk);
    return;
  }
  if (d.iledit) {
    xIntakeEdit(d.iledit);
    return;
  }
  if (d.ildel) {
    xIntakeDelAsk(d.ildel);
    return;
  }
  if (d.ildeldo) {
    await xIntakeDelDo(d.ildeldo, t);
    return;
  }
  if (d.exedit) {
    xExpEdit(d.exedit);
    return;
  }
  if (d.exfix) {
    await xExpFixDo(d.exfix, !1, t);
    return;
  }
  if (d.exdel) {
    await xExpFixDo(d.exdel, !0, t);
    return;
  }
  if (d.x === "ilcsv") {
    xIntakeCsv();
    return;
  }
  if (d.x === "excsv") {
    xExpCsv();
    return;
  }
});
document.addEventListener("change", (n) => {
  let t = n.target;
  if (!t || !t.dataset || !t.dataset.fk || !t.dataset.ff) return;
  let F = xF(t.dataset.fk);
  F[t.dataset.ff] = t.type === "checkbox" ? (t.checked ? "1" : "") : t.value;
  xFRefresh(t.dataset.fk);
});
document.addEventListener(
  "keydown",
  (n) => {
    let t = n.target;
    if (n.key !== "Enter" || !t || !t.dataset || !t.dataset.fk || t.dataset.ff !== "q") return;
    n.preventDefault();
    n.stopPropagation();
    let F = xF(t.dataset.fk);
    F.q = t.value;
    xFRefresh(t.dataset.fk);
  },
  !0,
);
document.addEventListener(
  "input",
  (n) => {
    let t = n.target;
    t && t.id === "fxWhyIn" && intake && (intake.why = t.value);
  },
  !0,
);
/* ===== /Tuzatish va filtrlar ===== */
