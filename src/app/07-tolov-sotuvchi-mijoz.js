/* ===== To'lovlarni tuzatish ===== */
// Baza to'lov summasini faqat musbat qabul qiladi. Shuning uchun "rev" yozuvi asl summa bilan
// yoziladi va asl to'lovni "bekor qilingan" deb belgilaydi. Kassa ro'yxatlari xLive orqali ikkalasini ham chiqarib tashlaydi.
var xPayM = ["Naqd", "Karta / Click", "Bank o'tkazma"];
function xPayWho(p) {
  let o = p.kind === "client" ? (state.clients || {})[p.refId] : (state.suppliers || {})[p.refId];
  return o ? o.name || "" : "—";
}
function xPayCan(p) {
  if (!p || p.rev) return !1;
  if (isOwner()) return !0;
  return (
    num(p.ts) + xFixWin > Date.now() &&
    (p.seller || "") === (state.seller || "") &&
    (p.kind === "client" || xCan("suppliers") || xCan("intake"))
  );
}
function xPayRaw() {
  return state._payRaw || state.payments || [];
}
function xFindPay(id) {
  return xPayRaw().find((x) => x.id === id) || (state._pyRows || []).find((x) => x.id === id);
}
function xPayBtn(p) {
  let f = p.fix
    ? ` <span class="pill low" title="${esc((p.fixBy || "") + (p.why ? " \xB7 " + p.why : ""))}">✏️ tuzatilgan</span>`
    : "";
  return f + (xPayCan(p) ? ` <button class="btn sm" data-pyedit="${esc(p.id)}">✏️ Tuzatish</button>` : "");
}
function xPaySection() {
  let F = xF("py", {
      per: "today",
    }),
    [a, b] = xPerRange(F),
    R =
      a >= xCut()
        ? {
            list: [],
            ready: !0,
          }
        : xRange("payments", a, b),
    all = xUq((R.list || []).concat(xPayRaw())).filter((x) => num(x.ts) >= a && num(x.ts) < b),
    rv = xRevSet(all),
    base = F.show ? all.filter((x) => !x.rev) : xLive(all),
    l = base
      .filter((x) => (!F.kind || x.kind === F.kind) && (!F.mt || (x.method || "") === F.mt))
      .sort((x, y) => y.ts - x.ts),
    live = l.filter((x) => !rv.has(x.id)),
    inS = live.filter((x) => x.kind === "client").reduce((s, x) => s + num(x.amount), 0),
    outS = live.filter((x) => x.kind !== "client").reduce((s, x) => s + num(x.amount), 0);
  state._pyRows = l;
  R.ready ||
    setTimeout(() => {
      state.tab === "kassa" && xRange("payments", a, b).ready && render();
    }, 900);
  return `<h2 style="margin-top:18px">To'lovlar \xB7 ${esc(xPerLabel(F))}</h2>
 <div class="panel"><div class="panel-b" style="display:grid;gap:8px">
 ${xPerUI("py", F)}
 <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px;align-items:center">
  ${xSel(
    "py",
    "kind",
    F.kind || "",
    [
      ["supplier", "Yetkazib beruvchiga to'lagan"],
      ["client", "Mijozdan olingan"],
    ],
    "Hamma to'lovlar",
  )}
  ${xSel(
    "py",
    "mt",
    F.mt || "",
    xPayM.map((m) => [m, m]),
    "Hamma usullar",
  )}
  <label style="display:flex;gap:6px;align-items:center;font-size:13px"><input type="checkbox" data-fk="py" data-ff="show" ${F.show ? "checked" : ""}> O'zgartirilganlarni ham ko'rsatish</label>
 </div>
 <div class="muted" style="font-size:13px">Mijozlardan olindi: <b class="num">${money(inS)}</b> \xB7 Yetkazib beruvchilarga to'landi: <b class="num">${money(outS)}</b> \xB7 ${live.length} ta to'lov</div>
 </div></div>
 <div class="panel" style="margin-top:8px"><div class="tbl-wrap" style="max-height:40vh"><table class="t"><thead><tr><th>Sana</th><th>Kimga / kimdan</th><th>Turi</th><th>Izoh</th><th>Kim kiritdi</th><th class="r">Summa</th><th></th></tr></thead><tbody>
 ${
   l
     .map((x) => {
       let gone = rv.has(x.id);
       return `<tr style="${gone ? "opacity:.55;text-decoration:line-through" : ""}"><td class="num">${fmtDateTime(x.ts)}</td><td>${x.kind === "client" ? "👤 " : "🚚 "}${esc(xPayWho(x))}</td><td>${esc(x.method || "")}</td><td>${esc(x.note || "")}${gone ? ' <span class="pill out">o\'zgartirilgan</span>' : ""}</td><td>${esc(x.seller || "")}</td><td class="r num">${x.kind === "client" ? "+" : "−"}${money(x.amount)}</td><td class="r">${gone ? "" : xPayBtn(x)}</td></tr>`;
     })
     .join("") || '<tr><td colspan="7" class="muted">Bu davrda to\'lov yo\'q</td></tr>'
 }
 </tbody></table></div></div>`;
}
function xPayEdit(id) {
  let p = xFindPay(id);
  if (!p || !xPayCan(p)) return;
  let ms = [...new Set([...xPayM, p.method].filter(Boolean))];
  openModal(
    p.kind === "client" ? "Mijoz to'lovini tuzatish" : "Yetkazib beruvchiga to'lovni tuzatish",
    `<div class="note">${p.kind === "client" ? "👤" : "🚚"} <b>${esc(xPayWho(p))}</b> \xB7 ${fmtDateTime(p.ts)} \xB7 kiritgan: <b>${esc(p.seller || "")}</b>${isOwner() ? "" : ` \xB7 tuzatish uchun qoldi: <b>${xFixLeftTxt(p)}</b>`}</div>
 <div class="fg" style="margin-top:8px">
  <label class="l" for="fxAmt">To'g'ri summa<input id="fxAmt" class="f num" inputmode="numeric" value="${num(p.amount)}"></label>
  <label class="l" for="fxPay">Turi<select id="fxPay" class="f">${ms.map((m) => `<option ${m === p.method ? "selected" : ""}>${esc(m)}</option>`).join("")}</select></label>
  <label class="l" for="fxNote" style="grid-column:1/-1">Izoh<input id="fxNote" class="f" value="${esc(p.note || "")}"></label>
  <label class="l" for="fxWhy" style="grid-column:1/-1">Tuzatish sababi (majburiy)<input id="fxWhy" class="f" placeholder="Masalan: 1 000 000 o'rniga 100 000 yozilgan"></label>
 </div>
 <div class="muted" style="font-size:13px;margin-top:6px">${p.kind === "client" ? "Mijoz" : "Yetkazib beruvchi"} qarzi va kassa farq bo'yicha o'zi to'g'rilanadi. Asl yozuv tarixda qoladi.</div>`,
    `<button class="btn danger" data-pydel="${esc(p.id)}">🗑 O'chirish</button><span class="spacer"></span><button class="btn" data-close="x">Yopish</button><button class="btn primary" data-pyfix="${esc(p.id)}">Saqlash</button>`,
  );
}
async function xPayFixDo(id, del, btn) {
  let p = xFindPay(id);
  if (!p || !xPayCan(p)) {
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
  let nw = null,
    old = num(p.amount);
  if (!del) {
    let a = num((qsel("#fxAmt") || {}).value);
    if (a <= 0) {
      toast("Summani yozing");
      return;
    }
    nw = {
      kind: p.kind,
      refId: p.refId,
      amount: a,
      method: (qsel("#fxPay") || {}).value || p.method || "Naqd",
      note: ((qsel("#fxNote") || {}).value || "").trim(),
      ts: num(p.ts),
      seller: p.seller || "",
      fix: p.id,
      fixBy: state.seller || "",
      at: Date.now(),
      why,
    };
    if (a === old && nw.method === (p.method || "") && nw.note === (p.note || "")) {
      toast("Hech narsa o'zgarmadi");
      return;
    }
  }
  btn && (btn.disabled = !0);
  if (xPayRaw().some((x) => x.rev === p.id) || (await xRevExists("payments", p.id))) {
    toast("Bu to'lov allaqachon o'zgartirilgan");
    closeModal();
    return;
  }
  let r = {
    ...p,
  };
  delete r.id;
  delete r.fix;
  delete r.fixBy;
  delete r.at;
  delete r.why;
  await dbSet("payments", newId(), {
    ...r,
    rev: p.id,
    amount: old,
    fixBy: state.seller || "",
    at: Date.now(),
    why,
    ...(del
      ? {
          del: !0,
        }
      : {}),
  });
  let nid = null;
  if (nw) {
    nid = newId();
    await dbSet("payments", nid, nw);
  }
  let col = p.kind === "client" ? "clients" : "suppliers",
    d = old - (nw ? nw.amount : 0);
  if (d && state[col] && state[col][p.refId])
    await dbUpdate(col, p.refId, {
      debt: incBy(d),
      ...(col === "clients" && d < 0
        ? {
            lastRefCol: "payments",
            lastRefId: nid,
            lastRefTs: Date.now(),
          }
        : {}),
    });
  closeModal();
  toast(del ? "To'lov o'chirildi" : "To'lov tuzatildi");
  render();
}
document.addEventListener(
  "click",
  async (n) => {
    let t = n.target.closest("[data-pyedit],[data-pyfix],[data-pydel]");
    if (!t) return;
    let d = t.dataset;
    n.stopPropagation();
    if (d.pyedit) {
      xPayEdit(d.pyedit);
      return;
    }
    if (d.pyfix) {
      await xPayFixDo(d.pyfix, !1, t);
      return;
    }
    if (d.pydel) {
      await xPayFixDo(d.pydel, !0, t);
      return;
    }
  },
  !0,
);
/* ===== /To'lovlarni tuzatish ===== */
/* ===== Sotuvchilar hisoboti va bonus ===== */
function xSellerPanel(sales, a, b) {
  let own = isOwner(),
    R = xRange("returns", a, b),
    Sh = xRange("shifts", a, b),
    bp = num((state.settings || {}).sellerPct),
    bySale = {};
  sales.forEach((s) => (bySale[s.id] = s.seller || "—"));
  let M = {},
    row = (k) =>
      (M[k] = M[k] || {
        n: 0,
        sum: 0,
        disc: 0,
        cost: 0,
        ret: 0,
        rn: 0,
        diff: 0,
        sh: 0,
        items: 0,
      });
  sales.forEach((s) => {
    let r = row(s.seller || "—");
    r.n++;
    r.sum += num(s.total);
    r.disc += num(s.discount);
    r.items += (s.items || []).reduce((t, i) => t + num(i.qty), 0);
    r.cost += (s.items || []).reduce((t, i) => t + num(i.cost) * num(i.qty), 0);
  });
  (R.list || []).forEach((x) => {
    let r = row(bySale[x.saleId] || x.seller || "—");
    r.ret += num(x.amount);
    r.rn++;
  });
  xUq((Sh.list || []).concat(state.shifts || []))
    .filter((x) => num(x.ts) >= a && num(x.ts) < b)
    .forEach((x) => {
      let r = row(x.seller || "—");
      r.diff += num(x.diff);
      r.sh++;
    });
  let L = Object.entries(M).sort((x, y) => y[1].sum - y[1].ret - (x[1].sum - x[1].ret));
  if (!L.length) return "";
  return `<div class="panel" style="margin:14px 0"><div class="panel-h"><h2>👤 Sotuvchilar natijasi</h2>${own ? `<span class="spacer"></span><label style="display:flex;gap:6px;align-items:center;font-size:13px">Ish haqi / bonus (sof savdodan, %)<input id="selPct" class="f num" style="width:70px" inputmode="decimal" value="${bp || ""}" placeholder="0"></label>` : ""}</div>
 <div class="tbl-wrap"><table class="t"><thead><tr><th>Sotuvchi</th><th class="r">Cheklar</th><th class="r">Savdo</th><th class="r">O'rtacha chek</th><th class="r">Dona</th><th class="r">Chegirma</th><th class="r">Qaytarildi</th><th class="r">Sof savdo</th>${own ? '<th class="r">Foyda</th>' : ""}<th class="r" title="Kassa yopilganda sanalgan pul va kutilgan pul farqi">Kassa farqi</th>${bp ? `<th class="r">Ish haqi ${bp}%</th>` : ""}</tr></thead><tbody>
 ${L.map(([k, r]) => {
   let net = r.sum - r.ret;
   return `<tr><td><b>${esc(k)}</b></td><td class="r num">${r.n}</td><td class="r num">${money(r.sum)}</td><td class="r num">${r.n ? money(r.sum / r.n) : "—"}</td><td class="r num">${money(r.items)}</td><td class="r num">${money(r.disc)}</td><td class="r num">${r.ret ? `${money(r.ret)} <span class="muted">(${r.rn})</span>` : "—"}</td><td class="r num"><b>${money(net)}</b></td>${own ? `<td class="r num">${money(r.sum - r.cost)}</td>` : ""}<td class="r num">${r.sh ? `<span class="pill ${r.diff < 0 ? "out" : r.diff > 0 ? "low" : "ok"}">${r.diff > 0 ? "+" : ""}${xNeg(r.diff)}</span>` : "—"}</td>${bp ? `<td class="r num"><b>${money((net * bp) / 100)}</b></td>` : ""}</tr>`;
 }).join("")}
 </tbody></table></div>
 ${R.ready && Sh.ready ? "" : '<div class="muted" style="font-size:12px;padding:6px 12px">Qaytarish va kassa yopilishlari yuklanmoqda…</div>'}
 <div class="muted" style="font-size:12px;padding:6px 12px">Sof savdo = savdo − qaytarilgan. Kassa farqi: minus — kassada pul kam chiqqan, plus — ortiqcha.${own ? " Ish haqi foizini yozsangiz, har sotuvchiga tegishli summa hisoblanadi." : ""}</div></div>`;
}

/* ===== Zaxira faylini tekshirish (tiklamasdan) ===== */
async function xBackupCheck(file) {
  try {
    let txt;
    if (/\.gz$/i.test(file.name)) {
      if (!window.DecompressionStream) {
        toast("Bu brauzer .gz faylni ocholmaydi");
        return;
      }
      txt = await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).text();
    } else txt = await file.text();
    let d = JSON.parse(txt);
    if (d.app !== "eco-aroma-kassa" || !Array.isArray(d.docs))
      throw new Error("Bu Eco Kassa zaxira fayli emas");
    let C = {},
      last = {};
    d.docs.forEach(([p, v]) => {
      let c = String(p).split("/")[0];
      C[c] = (C[c] || 0) + 1;
      v && num(v.ts) > (last[c] || 0) && (last[c] = num(v.ts));
    });
    let nm = {
        products: "Tovarlar",
        clients: "Mijozlar",
        suppliers: "Yetkazib beruvchilar",
        sales: "Cheklar",
        payments: "To'lovlar",
        purchases: "Kirimlar",
        returns: "Qaytarishlar",
        expenses: "Xarajatlar",
        shifts: "Kassa yopilishlari",
        inventory: "Inventarizatsiya",
        stockLog: "Qoldiq tarixi",
        certs: "Sertifikatlar",
        certUses: "Sertifikat ishlatilishi",
        meta: "Sozlamalar",
        broadcasts: "Xabarlar",
        catalog: "Katalog",
      },
      cur = {
        products: Object.keys(state.products || {}).length,
        clients: Object.keys(state.clients || {}).length,
        suppliers: Object.keys(state.suppliers || {}).length,
      },
      age = Date.now() - num(d.ts),
      ok = C.products > 0 && C.meta > 0;
    openModal(
      "Zaxira fayli tekshiruvi",
      `<div class="note">${ok ? "✅ Fayl butun va o'qiladi." : "⚠️ Faylda tovarlar yoki sozlamalar yo'q — bu to'liq zaxira emas."}<br>Fayl: <b>${esc(file.name)}</b> \xB7 olingan: <b>${d.ts ? fmtDateTime(d.ts) : "noma'lum"}</b>${d.part === "light" ? " \xB7 <b>yengil</b> (oxirgi 8 kun)" : d.part === "full" ? " \xB7 <b>to'liq</b>" : ""} \xB7 jami <b>${d.docs.length}</b> ta yozuv${age > 8 * 864e5 ? '<br><b style="color:var(--danger,#b00)">Diqqat: zaxira 8 kundan eski.</b>' : ""}</div>
  <div class="tbl-wrap" style="margin-top:8px"><table class="t"><thead><tr><th>Bo'lim</th><th class="r">Faylda</th><th class="r">Hozir kassada</th><th>Eng oxirgi yozuv</th></tr></thead><tbody>
  ${Object.entries(C)
    .sort((x, y) => y[1] - x[1])
    .map(
      ([c, n]) =>
        `<tr><td>${esc(nm[c] || c)}</td><td class="r num">${n}</td><td class="r num">${c in cur ? cur[c] : ""}</td><td class="num">${last[c] ? fmtDateTime(last[c]) : ""}</td></tr>`,
    )
    .join("")}
  </tbody></table></div><div class="muted" style="font-size:13px;margin-top:6px">Bu faqat tekshiruv — kassadagi ma'lumot o'zgarmadi.</div>`,
    );
  } catch (e) {
    console.error(e);
    toast("Faylni o'qib bo'lmadi: " + (e.message || e));
  }
}
document.addEventListener("change", (n) => {
  let t = n.target;
  if (t && t.id === "chkFile" && t.files && t.files[0]) {
    xBackupCheck(t.files[0]);
    t.value = "";
  }
});
/* ===== /Sotuvchilar va zaxira ===== */
/* ===== Mijoz darajalari, shaxsiy takliflar, avtomatik xabarlar ===== */
var xOfferTag = "\u{1F381} Shaxsiy taklif";
function xTiers() {
  return ((state.settings || {}).tiers || [])
    .filter((t) => t && t.name && num(t.min) > 0)
    .sort((a, b) => num(a.min) - num(b.min));
}
function xTier(cl) {
  let T = xTiers(),
    s = num(cl && cl.spent),
    r = null;
  T.forEach((t) => {
    s >= num(t.min) && (r = t);
  });
  return r;
}
function xTierNext(cl) {
  let s = num(cl && cl.spent);
  return xTiers().find((t) => num(t.min) > s) || null;
}
function xCbPct(cl) {
  let b = num((state.settings || {}).cashbackPct),
    t = xTier(cl);
  return t ? Math.max(b, num(t.cb)) : b;
}
function xOffer(cl) {
  let o = cl && cl.offer;
  return o && num(o.until) > Date.now() && num(o.pct) > 0 ? o : null;
}
function xClientPills(cl) {
  if (!cl) return "";
  let t = xTier(cl),
    o = xOffer(cl);
  return `${t ? `<span class="pill ok" title="Keshbek ${num(xCbPct(cl))}%">\u{1F3C5} ${esc(t.name)}</span>` : ""}${o ? `<span class="pill low" title="${fmtDateTime(num(o.until))} gacha">\u{1F381} ${num(o.pct)}% taklif</span>` : ""}`;
}
async function xSpentBackfill(btn) {
  if (!isOwner()) return;
  let a = Date.now() - 365 * 864e5,
    R = xRange("sales", a, 1 / 0);
  if (!R.ready) {
    toast("Savdolar yuklanmoqda, bir necha soniyadan keyin qayta bosing");
    return;
  }
  btn && (btn.disabled = !0);
  let st = {};
  xUq((R.list || []).concat(state.sales || [])).forEach((s) => {
    s.clientId && (st[s.clientId] = (st[s.clientId] || 0) + num(s.total));
  });
  let n = 0;
  for (let c of Object.values(state.clients || {})) {
    let v = Math.round(st[c.id] || 0);
    if (v !== num(c.spent)) {
      await dbUpdate("clients", c.id, {
        spent: v,
      });
      c.spent = v;
      n++;
    }
  }
  toast(`${n} ta mijozning xarid summasi yangilandi`);
  render();
}
function xAutoPanel() {
  let st = state.settings || {},
    rf = Object.assign(
      {
        on: !1,
        days: 30,
        pct: 5,
        valid: 7,
      },
      st.refill || {},
    ),
    wb = Object.assign(
      {
        on: !1,
        days: 45,
        pct: 10,
        valid: 7,
      },
      st.winback || {},
    ),
    T = (
      st.tiers && st.tiers.length
        ? st.tiers
        : [
            {
              name: "Kumush",
              min: 1000000,
              cb: 3,
            },
            {
              name: "Oltin",
              min: 3000000,
              cb: 5,
            },
            {
              name: "Platina",
              min: 7000000,
              cb: 7,
            },
          ]
    ).slice(0, 4),
    cl = Object.values(state.clients || {}),
    cnt = (t) =>
      cl.filter((c) => {
        let x = xTier(c);
        return x && x.name === t.name;
      }).length,
    offers = cl.filter((c) => xOffer(c)).length,
    shop = st.shopName || DEF_SHOP,
    blk = (
      k,
      o,
      title,
      desc,
      prev,
    ) => `<div style="display:grid;gap:8px;padding:10px 0;border-top:1px solid var(--line)">
   <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" data-au="${k}.on" ${o.on ? "checked" : ""}> ${title}</label>
   <div class="muted" style="font-size:13px">${desc}</div>
   <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px">
    <label class="l">Necha kundan keyin<input class="f num" data-au="${k}.days" value="${num(o.days)}" inputmode="numeric"></label>
    <label class="l">Chegirma (%), 0 = yo'q<input class="f num" data-au="${k}.pct" value="${num(o.pct)}" inputmode="decimal"></label>
    <label class="l">Chegirma necha kun amal qiladi<input class="f num" data-au="${k}.valid" value="${num(o.valid)}" inputmode="numeric"></label>
   </div>
   <div class="note" style="font-size:13px;white-space:pre-line"><b>Xabar namunasi:</b>\n${prev}</div></div>`;
  return `<div class="two" style="margin-bottom:14px">
 <div class="panel"><div class="panel-h"><h2>\u{1F916} Avtomatik xabarlar (Telegram bot)</h2></div><div class="panel-b" style="display:grid;gap:4px">
  <div class="muted" style="font-size:13px">Bot har kuni soat 11:00 da tekshiradi va mos mijozlarga o'zi yozadi. Chegirma kassada mijoz tanlanganda o'zi qo'shiladi va bir marta ishlatiladi. Hozir amaldagi shaxsiy takliflar: <b>${offers}</b> ta.</div>
  ${blk("refill", rf, "\u{1F9F4} «Mahsulotingiz tugayapti» eslatmasi", "Xarid qilganiga shuncha kun bo'lgan va o'shandan beri kelmagan mijozga yuboriladi.", `\u{1F33F} Malika, salom!\n${num(rf.days)} kun oldin ${shop}dan Yashil choy olgan edingiz. Tugab qolayotgan bo'lsa — vaqtida to'ldirib qo'ying \u{1F60A}${num(rf.pct) ? `\n\u{1F381} Siz uchun ${num(rf.pct)}% chegirma — ${num(rf.valid)} kun amal qiladi.` : ""}`)}
  ${blk("winback", wb, "\u{1F338} «Sizni sog'indik» xabari", "Shuncha kundan beri kelmagan mijozga bir marta yuboriladi.", `\u{1F338} Malika, sizni sog'indik!\nAnchadan beri ${shop}ga kelmadingiz. Yangi mahsulotlar keldi \u{1F33F}${num(wb.pct) ? `\n\u{1F381} Siz uchun ${num(wb.pct)}% chegirma — ${num(wb.valid)} kun amal qiladi.` : ""}`)}
 </div></div>
 <div class="panel"><div class="panel-h"><h2>\u{1F3C5} Mijoz darajalari</h2></div><div class="panel-b" style="display:grid;gap:8px">
  <div class="muted" style="font-size:13px">Mijozning jami xaridi shu summaga yetsa, darajasi oshadi va keshbek foizi ko'payadi (umumiy keshbek: <b>${num(st.cashbackPct)}%</b>). Daraja kassada mijoz yonida ko'rinadi. Nomini bo'sh qoldirsangiz, o'sha daraja o'chadi.</div>
  <div class="tbl-wrap"><table class="t"><thead><tr><th>Daraja nomi</th><th class="r">Jami xarid (so'm)</th><th class="r">Keshbek %</th><th class="r">Mijozlar</th></tr></thead><tbody>
  ${[0, 1, 2, 3]
    .map((i) => {
      let t = T[i] || {
        name: "",
        min: "",
        cb: "",
      };
      return `<tr><td><input class="f" data-tier="${i}.name" value="${esc(t.name || "")}" placeholder="—"></td><td class="r"><input class="f num" style="text-align:right" data-tier="${i}.min" value="${t.min || ""}" inputmode="numeric"></td><td class="r"><input class="f num" style="width:70px;text-align:right" data-tier="${i}.cb" value="${t.cb || ""}" inputmode="decimal"></td><td class="r num">${st.tiers && t.name ? cnt(t) : "—"}</td></tr>`;
    })
    .join("")}
  </tbody></table></div>
  <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-x="tiersave">Darajalarni saqlash</button><button class="btn" data-x="spentcalc">\u{1F504} Mijozlar xaridini qayta hisoblash</button></div>
  <div class="muted" style="font-size:12px">Birinchi marta saqlagandan keyin «qayta hisoblash»ni bir marta bosing — oxirgi bir yillik xaridlar hisoblanadi. Keyin har xariddan o'zi qo'shilib boradi.</div>
 </div></div></div>`;
}
document.addEventListener("change", (n) => {
  let t = n.target;
  if (!t || !t.dataset || !t.dataset.au || !isOwner()) return;
  let [k, f] = t.dataset.au.split("."),
    st = state.settings || {},
    cur = Object.assign(
      k === "refill"
        ? {
            on: !1,
            days: 30,
            pct: 5,
            valid: 7,
          }
        : {
            on: !1,
            days: 45,
            pct: 10,
            valid: 7,
          },
      st[k] || {},
    );
  cur[f] = f === "on" ? t.checked : Math.max(0, Math.min(f === "pct" ? 50 : 365, num(t.value)));
  if (f === "days" && cur.days < 7) cur.days = 7;
  if (f === "valid" && cur.valid < 1) cur.valid = 1;
  dbUpdate("meta", "settings", {
    [k]: cur,
  });
  state.settings[k] = cur;
  toast(f === "on" ? (cur.on ? "Yoqildi — bot ertadan boshlab yuboradi" : "O'chirildi") : "Saqlandi");
  render();
});
document.addEventListener("click", async (n) => {
  let t = n.target.closest && n.target.closest('[data-x="tiersave"],[data-x="spentcalc"]');
  if (!t || !isOwner()) return;
  if (t.dataset.x === "spentcalc") {
    await xSpentBackfill(t);
    return;
  }
  let T = [0, 1, 2, 3]
    .map((i) => ({
      name: ((qsel(`[data-tier="${i}.name"]`) || {}).value || "").trim(),
      min: num((qsel(`[data-tier="${i}.min"]`) || {}).value),
      cb: Math.min(50, num((qsel(`[data-tier="${i}.cb"]`) || {}).value)),
    }))
    .filter((x) => x.name && x.min > 0);
  await dbUpdate("meta", "settings", {
    tiers: T,
  });
  state.settings.tiers = T;
  toast(T.length ? `${T.length} ta daraja saqlandi` : "Darajalar o'chirildi");
  render();
});
// Buyurtma: yetkazib beruvchining Telegram chatini to'g'ridan-to'g'ri ochish (matn nusxalanadi)
function xSupTg(sid) {
  let s = (state.suppliers || {})[sid],
    p = String((s && s.phone) || "").replace(/[^\d+]/g, "");
  if (!p) return "";
  p.startsWith("+") || (p = (p.length === 9 ? "+998" : "+") + p);
  return "https://t.me/" + p;
}
document.addEventListener(
  "click",
  async (n) => {
    let t = n.target.closest && n.target.closest("[data-olchat]");
    if (!t) return;
    n.stopPropagation();
    let gp = (state._olg || [])[+t.dataset.olchat];
    if (!gp) return;
    let url = xSupTg(gp.sid);
    try {
      await navigator.clipboard.writeText(xOrdText(gp));
      toast("Ro'yxat nusxalandi — chatga joylang (Ctrl+V)");
    } catch {}
    url && window.open(url, "_blank");
  },
  !0,
);
/* ===== /Mijoz darajalari va takliflar ===== */
document.addEventListener(
  "click",
  (n) => {
    let t = n.target.closest("[data-x],[data-ilwho],[data-ilshow]");
    if (!t) return;
    let d = t.dataset;
    if (d.ilwho != null) {
      state._ilWho = d.ilwho;
      xIntakeLog();
      return;
    }
    if (d.ilshow) {
      xIntakeShow(d.ilshow);
      return;
    }
    if (d.x === "intakelog") xIntakeLog();
    if (d.x === "retfind" || d.x === "retdo") xCan("ret") || (n.stopImmediatePropagation(), xDeny("ret"));
    if (d.x === "shclose") xCan("shift") || (n.stopImmediatePropagation(), xDeny("shift"));
    if (d.x === "exadd") xCan("exp") || (n.stopImmediatePropagation(), xDeny("exp"));
    if (d.x === "labels" || d.x === "lbprint")
      xCan("labels") || (n.stopImmediatePropagation(), xDeny("labels"));
  },
  !0,
);

/* ===== /Ruxsatlar ===== */
