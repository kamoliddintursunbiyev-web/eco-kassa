/* ---------- Mijozlar: xabar, tug'ilgan kun, uzoq kelmaganlar ---------- */
function xClientStats() {
  let a = Date.now() - 365 * 864e5,
    R = xRange("sales", a, 1 / 0),
    st = {};
  (R.list || []).forEach((s) => {
    if (!s.clientId) return;
    let o = (st[s.clientId] = st[s.clientId] || {
      last: 0,
      sum: 0,
      n: 0,
    });
    o.last = Math.max(o.last, s.ts);
    o.sum += num(s.total);
    o.n++;
  });
  (state.sales || []).forEach((s) => {
    if (!s.clientId) return;
    let o = (st[s.clientId] = st[s.clientId] || {
      last: 0,
      sum: 0,
      n: 0,
    });
    o.last = Math.max(o.last, s.ts);
  });
  Object.values(state.clients || {}).forEach((c) => {
    if (c.lastTs) {
      let o = (st[c.id] = st[c.id] || {
        last: 0,
        sum: 0,
        n: 0,
      });
      o.last = Math.max(o.last, num(c.lastTs));
    }
  });
  return {
    st,
    ready: R.ready,
  };
}
function xLost(days) {
  let { st, ready } = xClientStats(),
    lim = Date.now() - days * 864e5;
  return {
    ready,
    list: Object.values(state.clients || {})
      .filter((c) => !c.archived && st[c.id] && st[c.id].last < lim)
      .map((c) => ({
        c,
        s: st[c.id],
      }))
      .sort((x, y) => y.s.sum - x.s.sum),
  };
}
function xBdays(n) {
  let t = new Date();
  t.setHours(0, 0, 0, 0);
  return Object.values(state.clients || {})
    .filter((c) => c.bday)
    .map((c) => {
      let [, m, d] = c.bday.split("-").map(Number),
        b = new Date(t.getFullYear(), m - 1, d);
      b < t && b.setFullYear(t.getFullYear() + 1);
      return {
        c,
        dl: Math.round((b - t) / 864e5),
      };
    })
    .filter((x) => x.dl <= n)
    .sort((x, y) => x.dl - y.dl);
}
function xMarketPage() {
  if (!isOwner()) return "<div class=\"note\">Bu bo'lim faqat do'kon egasi uchun.</div>";
  let st = state.settings || {},
    ps = xPromos(),
    certs = Object.values(state.certs || {}).sort((a, b) => b.ts - a.ts),
    live = certs.filter((c) => num(c.balance) > 0),
    days = state._lostD || 60,
    L = xLost(days),
    bd = xBdays(7),
    tgN = Object.values(state.clients || {}).filter((c) => c.tgId).length,
    bc = Object.values(state.broadcasts || {})
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 10);
  return `<h1 class="page">Aksiya va mijozlar</h1>${xImgSettings()}<div style="height:14px"></div>${xAutoPanel()}
 <div class="panel"><div class="panel-h"><h2>\u{1F381} Aksiyalar</h2><span class="spacer"></span><button class="btn sm primary" data-x="pnew">+ Yangi aksiya</button></div>
 <div class="tbl-wrap"><table class="t"><thead><tr><th>Nomi</th><th>Shartlari</th><th>Holati</th><th></th></tr></thead><tbody>
 ${ps.map((p, i) => `<tr><td><b>${esc(p.name)}</b></td><td style="font-size:13px">${esc(xPromoDesc(p))}</td><td>${xPromoActive(p) ? '<span class="pill ok">Hozir ishlayapti</span>' : p.on ? '<span class="pill">Kutilmoqda</span>' : '<span class="pill out">O\'chiq</span>'}</td><td class="r" style="white-space:nowrap"><button class="btn sm" data-ptog="${i}">${p.on ? "O'chirish" : "Yoqish"}</button> <button class="btn sm" data-pedit="${i}">Tahrirlash</button></td></tr>`).join("") || '<tr><td colspan="4" class="muted">Hali aksiya yo\'q. Masalan: \xAB2 ta shampun olsa, 3-si sovg\'a\xBB yoki \xABJuma kuni hamma kremlarga 10%\xBB.</td></tr>'}
 </tbody></table></div>
 <div class="panel-b" style="display:flex;gap:12px;flex-wrap:wrap;align-items:end;border-top:1px solid var(--line)">
  <label class="l" for="bdPct" style="max-width:260px">\u{1F382} Tug'ilgan kun chegirmasi (%), 0 = o'chiq<input id="bdPct" class="f num" value="${num(st.bdayPct) || ""}" placeholder="0" inputmode="decimal"></label>
  <label class="l" for="bdRange" style="max-width:220px">Necha kun oldin/keyin amal qiladi<input id="bdRange" class="f num" value="${num(st.bdayRange ?? 3)}" inputmode="numeric"></label>
  <div class="muted" style="font-size:13px;flex:1;min-width:200px">Mijoz kartasida tug'ilgan kuni yozilgan bo'lsa, kassada chegirma o'zi qo'shiladi. Botdagi mijozlarga tug'ilgan kuni ertalab tabrik xabari boradi.</div>
 </div></div>
 <div class="two" style="margin-top:14px">
  <div class="panel"><div class="panel-h"><h2>\u{1F4E3} Mijozlarga xabar (Telegram bot)</h2></div><div class="panel-b" style="display:grid;gap:8px">
   <div class="muted" style="font-size:13px">Botda ro'yxatdan o'tgan mijozlar: <b>${tgN}</b> ta</div>
   <label class="l" for="bcTo">Kimga<select id="bcTo" class="f"><option value="all">Botdagi hamma mijozlar</option><option value="lost" ${state._bcTo === "lost" ? "selected" : ""}>Uzoq kelmaganlar (${L.list.filter((x) => x.c.tgId).length} ta)</option><option value="bday">Tug'ilgan kuni shu hafta (${bd.filter((x) => x.c.tgId).length} ta)</option><option value="debt">Qarzi borlar (${Object.values(state.clients || {}).filter((c) => c.tgId && num(c.debt) > 0).length} ta)</option></select></label>
   <label class="l" for="bcText">Xabar matni<textarea id="bcText" class="f" style="min-height:110px" placeholder="Masalan: Assalomu alaykum! Do'konimizga yangi tovarlar keldi. Juma kuni hamma tovarlarga 10% chegirma \u{1F33F}">${esc(state._bcText || "")}</textarea></label>
   <div><button class="btn primary" data-x="bcsend">\u{1F4E4} Yuborish</button></div>
   ${bc.length ? `<div class="tbl-wrap"><table class="t"><tbody>${bc.map((b) => `<tr><td class="num">${fmtDateTime(b.ts)}</td><td style="font-size:13px">${esc(String(b.text || "").slice(0, 60))}…</td><td class="r">${b.status === "done" ? `<span class="pill ok">${num(b.sent)} ta yetdi</span>` : b.status === "sending" ? '<span class="pill low">yuborilmoqda</span>' : '<span class="pill">navbatda</span>'}</td></tr>`).join("")}</tbody></table></div>` : ""}
  </div></div>
  <div class="panel"><div class="panel-h"><h2>\u{1F39F} Sovg'a sertifikatlari</h2><span class="spacer"></span><button class="btn sm primary" data-x="cesell">+ Sotish</button></div>
   <div class="panel-b muted" style="font-size:13px">Amaldagi: <b>${live.length}</b> ta \xB7 ishlatilmagan qoldiq: <b>${money(live.reduce((s, c) => s + num(c.balance), 0))}</b> so'm. Kassada sertifikat shtrix-kodini skanerlasangiz, to'lovga o'zi qo'shiladi.</div>
   <div class="tbl-wrap" style="max-height:40vh"><table class="t"><thead><tr><th>Kod</th><th>Kimga</th><th class="r">Summa</th><th class="r">Qoldiq</th><th></th></tr></thead><tbody>
   ${
     certs
       .slice(0, 40)
       .map(
         (c) =>
           `<tr><td class="num">${esc(c.code)}<div class="muted" style="font-size:12px">${fmtDateTime(c.ts)}</div></td><td>${esc(c.who || "")}</td><td class="r num">${money(c.amount)}</td><td class="r num">${num(c.balance) > 0 ? money(c.balance) : '<span class="pill">ishlatildi</span>'}</td><td class="r"><button class="btn sm" data-ceprint="${esc(c.id)}">\u{1F5A8}</button></td></tr>`,
       )
       .join("") || '<tr><td colspan="5" class="muted">Hali sotilmagan</td></tr>'
   }
   </tbody></table></div></div>
 </div>
 <div class="two" style="margin-top:14px">
  <div class="panel"><div class="panel-h"><h2>\u{1F614} Uzoq kelmagan mijozlar</h2><span class="spacer"></span><span class="seg">${[30, 60, 90].map((d) => `<button data-lostd="${d}" aria-pressed="${days === d}">${d} kun</button>`).join("")}</span></div>
   ${L.ready ? "" : '<div class="panel-b muted">Yuklanmoqda…</div>'}
   <div class="tbl-wrap" style="max-height:45vh"><table class="t"><thead><tr><th>Mijoz</th><th>Oxirgi xarid</th><th class="r">Yil davomida</th></tr></thead><tbody>
   ${
     L.list
       .slice(0, 100)
       .map(
         (x) =>
           `<tr><td><b>${esc(x.c.name)}</b> ${x.c.tgId ? '<span class="pill ok">bot</span>' : ""}<div class="muted num" style="font-size:12px">${esc(x.c.phone || "")}</div></td><td class="num">${fmtDateTime(x.s.last).slice(0, 8)}<div class="muted" style="font-size:12px">${Math.floor((Date.now() - x.s.last) / 864e5)} kun oldin</div></td><td class="r num">${money(x.s.sum)}</td></tr>`,
       )
       .join("") || '<tr><td colspan="3" class="muted">Bunday mijoz yo\'q ✓</td></tr>'
   }
   </tbody></table></div>
   ${L.list.some((x) => x.c.tgId) ? '<div class="panel-b"><button class="btn" data-x="lostmsg">\u{1F4E3} Ularga eslatma yozish</button></div>' : ""}</div>
  <div class="panel"><div class="panel-h"><h2>\u{1F382} Yaqin tug'ilgan kunlar (7 kun)</h2></div>
   <div class="tbl-wrap"><table class="t"><tbody>${bd.map((x) => `<tr><td><b>${esc(x.c.name)}</b> ${x.c.tgId ? '<span class="pill ok">bot</span>' : ""}<div class="muted num" style="font-size:12px">${esc(x.c.phone || "")}</div></td><td class="r">${x.dl === 0 ? '<span class="pill ok">Bugun!</span>' : `${x.dl} kundan keyin`}</td></tr>`).join("") || "<tr><td class=\"muted\">Yaqin kunlarda yo'q. Tug'ilgan kun mijoz kartasida kiritiladi.</td></tr>"}</tbody></table></div></div>
 </div>`;
}
async function xBcSend(btn) {
  let txt = ((qsel("#bcText") || {}).value || "").trim(),
    to = (qsel("#bcTo") || {}).value || "all";
  if (txt.length < 5) {
    toast("Xabar matnini yozing");
    return;
  }
  let ids = null;
  if (to === "lost")
    ids = xLost(state._lostD || 60)
      .list.filter((x) => x.c.tgId)
      .map((x) => x.c.id);
  else if (to === "bday")
    ids = xBdays(7)
      .filter((x) => x.c.tgId)
      .map((x) => x.c.id);
  else if (to === "debt")
    ids = Object.values(state.clients || {})
      .filter((c) => c.tgId && num(c.debt) > 0)
      .map((c) => c.id);
  let n = ids ? ids.length : Object.values(state.clients || {}).filter((c) => c.tgId).length;
  if (!n) {
    toast("Bu guruhda botdagi mijoz yo'q");
    return;
  }
  if (!state._bcOk) {
    state._bcOk = !0;
    openModal(
      "Xabarni yuborish",
      `<div class="note"><b>${n}</b> ta mijozga Telegram orqali yuboriladi:<br><br>${esc(txt).replace(/\n/g, "<br>")}</div>`,
      '<button class="btn" data-close="x">Ortga</button><button class="btn primary" data-x="bcsend">Ha, yuborish</button>',
    );
    state._bcPend = {
      txt,
      to,
      ids,
    };
    return;
  }
  let p = state._bcPend || {
    txt,
    to,
    ids,
  };
  state._bcOk = !1;
  state._bcPend = null;
  btn && (btn.disabled = !0);
  await dbSet("broadcasts", newId(), {
    ts: Date.now(),
    text: p.txt,
    target: p.to,
    ids: p.ids,
    status: "new",
    seller: state.seller || "",
  });
  state._bcText = "";
  closeModal();
  toast("Xabar navbatga qo'yildi — bot yuboradi");
  render();
}

/* ---------- Tahlil ---------- */
function xRates(days) {
  days = days || 30;
  let a = Date.now() - days * 864e5,
    r = {};
  (state.sales || [])
    .filter((s) => s.ts >= a)
    .forEach((s) =>
      (s.items || []).forEach((i) => {
        r[i.pid] = (r[i.pid] || 0) + num(i.qty);
      }),
    );
  (state.returns || [])
    .filter((s) => s.ts >= a)
    .forEach((s) =>
      (s.items || []).forEach((i) => {
        r[i.pid] = (r[i.pid] || 0) - num(i.qty);
      }),
    );
  Object.keys(r).forEach((k) => (r[k] = Math.max(0, r[k]) / days));
  return r;
}
function xAnalysisPage() {
  if (!isOwner()) return "<div class=\"note\">Bu bo'lim faqat do'kon egasi uchun.</div>";
  let dd = state._deadD || 60,
    S = xRange("sales", Date.now() - 180 * 864e5, 1 / 0),
    P = xRange("purchases", 0, 1 / 0),
    ready = S.ready && P.ready,
    lastSale = {};
  (S.list || []).concat(state.sales || []).forEach((s) =>
    (s.items || []).forEach((i) => {
      lastSale[i.pid] = Math.max(lastSale[i.pid] || 0, s.ts);
    }),
  );
  let lim = Date.now() - dd * 864e5,
    dead = activeProducts()
      .filter((p) => num(p.qty) > 0 && (lastSale[p.id] || 0) < lim && num(p.created || 0) < lim)
      .map((p) => ({
        p,
        last: lastSale[p.id] || 0,
        val: num(p.qty) * num(p.cost),
      }))
      .sort((a, b) => b.val - a.val),
    deadVal = dead.reduce((s, x) => s + x.val, 0),
    rt = xRates(30),
    fc = activeProducts()
      .filter((p) => rt[p.id] > 0)
      .map((p) => ({
        p,
        r: rt[p.id],
        dl: Math.max(0, num(p.qty)) / rt[p.id],
      }))
      .filter((x) => x.dl <= 21)
      .sort((a, b) => a.dl - b.dl),
    hist = {};
  xLive(xUq((P.list || []).concat(state.purchases || []))).forEach((b) =>
    (b.items || []).forEach((i) => {
      let h = (hist[i.pid] = hist[i.pid] || {});
      h[b.ts + "|" + (b.supplierId || "")] = {
        ts: b.ts,
        cost: num(i.cost),
        sup: b.supplierName || "",
      };
    }),
  );
  let mm = num((state.settings || {}).minMargin ?? 20),
    rise = [],
    lowM = [];
  Object.entries(hist).forEach(([pid, h]) => {
    let p = state.products[pid];
    if (!p || p.archived) return;
    let l = Object.values(h).sort((a, b) => a.ts - b.ts),
      last = l[l.length - 1],
      prev = [...l].reverse().find((x) => x.cost !== last.cost && x.ts < last.ts);
    prev &&
      last.cost > prev.cost &&
      last.ts > Date.now() - 120 * 864e5 &&
      rise.push({
        p,
        prev,
        last,
        pct: Math.round(((last.cost - prev.cost) / prev.cost) * 100),
      });
  });
  activeProducts().forEach((p) => {
    let c = num(p.cost),
      pr = num(p.price);
    if (c > 0 && pr > 0) {
      let m = Math.round(((pr - c) / pr) * 100);
      m < mm &&
        lowM.push({
          p,
          m,
          sug: Math.ceil(c / (1 - mm / 100) / 1000) * 1000,
        });
    }
  });
  rise.sort((a, b) => b.pct - a.pct);
  lowM.sort((a, b) => a.m - b.m);
  return `<h1 class="page">Tahlil</h1>${xAiChat()}${ready ? "" : '<div class="note" style="margin-bottom:12px">Eski savdo va kirimlar yuklanmoqda…</div>'}
 <div class="kpis"><div class="kpi warn"><div class="k">Sotilmay turgan tovarlar</div><div class="v num">${dead.length} ta</div></div><div class="kpi warn"><div class="k">Ularga qotgan pul</div><div class="v num">${money(deadVal)}</div></div><div class="kpi"><div class="k">3 haftada tugaydi</div><div class="v num">${fc.length} ta</div></div><div class="kpi ${lowM.length ? "warn" : ""}"><div class="k">Foydasi past</div><div class="v num">${lowM.length} ta</div></div></div>
 <div class="panel" style="margin-top:14px"><div class="panel-h"><h2>\u{1F4A4} Sotilmay turgan ("o'lik") tovarlar</h2><span class="spacer"></span><span class="seg">${[30, 60, 90].map((d) => `<button data-deadd="${d}" aria-pressed="${dd === d}">${d} kun</button>`).join("")}</span></div>
 <div class="tbl-wrap" style="max-height:45vh"><table class="t"><thead><tr><th>Tovar</th><th class="r">Qoldiq</th><th>Oxirgi sotuv</th><th class="r">Qotgan pul</th></tr></thead><tbody>
 ${
   dead
     .slice(0, 150)
     .map(
       (x) =>
         `<tr><td>${esc(x.p.name)}</td><td class="r num">${money(x.p.qty)}</td><td class="num">${x.last ? fmtDateTime(x.last).slice(0, 8) : '<span class="muted">180 kunda sotilmagan</span>'}</td><td class="r num">${money(x.val)}</td></tr>`,
     )
     .join("") || '<tr><td colspan="4" class="muted">Bunday tovar yo\'q ✓</td></tr>'
 }
 </tbody></table></div>${dead.length ? '<div class="panel-b"><button class="btn primary" data-x="deadpromo">\u{1F381} Ularga chegirma aksiyasi qilish</button></div>' : ""}</div>
 <div class="panel" style="margin-top:14px"><div class="panel-h"><h2>⏱ Qachon tugaydi (oxirgi 30 kun sotuviga qarab)</h2><span class="spacer"></span><button class="btn sm" data-x="order">\u{1F6D2} Buyurtma ro'yxati</button></div>
 <div class="tbl-wrap" style="max-height:45vh"><table class="t"><thead><tr><th>Tovar</th><th class="r">Kuniga sotiladi</th><th class="r">Qoldiq</th><th class="r">Tugaydi</th><th class="r">Oyga kerak</th></tr></thead><tbody>
 ${fc.map((x) => `<tr><td>${esc(x.p.name)}</td><td class="r num">${x.r.toFixed(1)}</td><td class="r num">${money(x.p.qty)}</td><td class="r">${x.dl < 1 ? '<span class="pill out">tugadi / bugun</span>' : x.dl <= 7 ? `<span class="pill out">${Math.round(x.dl)} kunda</span>` : `<span class="pill low">${Math.round(x.dl)} kunda</span>`}</td><td class="r num">${Math.max(0, Math.ceil(x.r * 30 - Math.max(0, num(x.p.qty))))}</td></tr>`).join("") || '<tr><td colspan="5" class="muted">Yaqin 3 haftada tugaydigan tovar yo\'q</td></tr>'}
 </tbody></table></div></div>
 <div class="two" style="margin-top:14px">
  <div class="panel"><div class="panel-h"><h2>\u{1F4C8} Tannarxi oshgan tovarlar</h2></div><div class="tbl-wrap" style="max-height:45vh"><table class="t"><thead><tr><th>Tovar</th><th class="r">Avval → Hozir</th><th class="r">Sotuv narxi</th></tr></thead><tbody>
  ${rise.map((x) => `<tr class="click" data-phist="${esc(x.p.id)}"><td>${esc(x.p.name)}<div class="muted" style="font-size:12px">${esc(x.last.sup)} \xB7 ${fmtDateTime(x.last.ts).slice(0, 8)}</div></td><td class="r num">${money(x.prev.cost)} → <b>${money(x.last.cost)}</b> <span class="pill out">+${x.pct}%</span></td><td class="r num">${money(x.p.price)}</td></tr>`).join("") || '<tr><td colspan="3" class="muted">Oxirgi 4 oyda tannarx oshmagan</td></tr>'}
  </tbody></table></div></div>
  <div class="panel"><div class="panel-h"><h2>⚠️ Foydasi past tovarlar</h2></div>
  <div class="panel-b"><label class="l" for="minMargin" style="max-width:260px">Kamida qancha foyda bo'lsin (% sotuv narxidan)<input id="minMargin" class="f num" value="${mm}" inputmode="numeric"></label></div>
  <div class="tbl-wrap" style="max-height:40vh"><table class="t"><thead><tr><th>Tovar</th><th class="r">Tannarx / Narx</th><th class="r">Foyda</th><th class="r">Tavsiya narx</th></tr></thead><tbody>
  ${
    lowM
      .slice(0, 100)
      .map(
        (x) =>
          `<tr><td>${esc(x.p.name)}</td><td class="r num">${money(x.p.cost)} / ${money(x.p.price)}</td><td class="r"><span class="pill ${x.m < 0 ? "out" : "low"}">${x.m}%</span></td><td class="r"><button class="btn sm" data-setprice="${esc(x.p.id)}|${x.sug}">${money(x.sug)} qilish</button></td></tr>`,
      )
      .join("") || '<tr><td colspan="4" class="muted">Hamma tovarning foydasi yetarli ✓</td></tr>'
  }
  </tbody></table></div></div>
 </div>`;
}
function xPriceHist(pid) {
  let p = state.products[pid],
    P = xRange("purchases", 0, 1 / 0),
    l = xLive(xUq((P.list || []).concat(state.purchases || [])))
      .filter((b) => (b.items || []).some((i) => i.pid === pid))
      .sort((a, b) => b.ts - a.ts);
  openModal(
    "Kirim narxlari \xB7 " + (p ? p.name : ""),
    `<div class="tbl-wrap"><table class="t"><thead><tr><th>Sana</th><th>Yetkazib beruvchi</th><th class="r">Soni</th><th class="r">Kirim narxi</th></tr></thead><tbody>${
      l
        .map((b) => {
          let i = b.items.find((x) => x.pid === pid);
          return `<tr><td class="num">${fmtDateTime(b.ts)}</td><td>${esc(b.supplierName || "")}</td><td class="r num">${money(i.qty)}</td><td class="r num">${money(i.cost)}</td></tr>`;
        })
        .join("") || '<tr><td colspan="4" class="muted">Kirim topilmadi</td></tr>'
    }</tbody></table></div>`,
  );
}
function xCostWarn(l) {
  let p = state.products[l.pid];
  if (!p) return;
  let o = num(p.cost),
    n = num(l.cost);
  if (o > 0 && n > o) {
    state._cw = state._cw || [];
    state._cw.push({
      p,
      o,
      n,
    });
    clearTimeout(state._cwT);
    state._cwT = setTimeout(() => {
      let L = state._cw || [];
      state._cw = [];
      if (!L.length || !isOwner()) return;
      let mm = num((state.settings || {}).minMargin ?? 20);
      openModal(
        "Tannarx oshdi",
        `<div class="note">Quyidagi tovarlarning kirim narxi oshdi. Sotuv narxini tekshiring.</div><div class="tbl-wrap" style="margin-top:8px"><table class="t"><thead><tr><th>Tovar</th><th class="r">Kirim narxi</th><th class="r">Sotuv narxi</th><th class="r">Tavsiya</th></tr></thead><tbody>${L.map(
          (x) => {
            let s = Math.max(num(x.p.price), Math.ceil(x.n / (1 - mm / 100) / 1000) * 1000),
              m = num(x.p.price) ? Math.round(((num(x.p.price) - x.n) / num(x.p.price)) * 100) : 0;
            return `<tr><td>${esc(x.p.name)}</td><td class="r num">${money(x.o)} → <b>${money(x.n)}</b></td><td class="r num">${money(x.p.price)} <span class="pill ${m < mm ? "low" : ""}">${m}%</span></td><td class="r">${s > num(x.p.price) ? `<button class="btn sm primary" data-setprice="${esc(x.p.id)}|${s}">${money(s)} qilish</button>` : '<span class="pill ok">yetarli</span>'}</td></tr>`;
          },
        ).join("")}</tbody></table></div>`,
      );
    }, 900);
  }
}

/* ---------- AI yordamchi (Tahlil bo'limi) ---------- */
var xAicQuick = [
  ["\u{1F4CA} Hafta qanday o'tdi?", "Bu hafta savdo qanday o'tdi? O'tgan hafta bilan solishtirib ayt."],
  [
    "\u{1F6D2} Nima buyurtma qilay?",
    "Hozir nimalarni buyurtma qilishim kerak? Har biridan nechta olishni ayt.",
  ],
  [
    "\u{1F4A4} Qotib qolgan tovarlar",
    "Qaysi tovarlar sotilmay pulni qotirib turibdi? Ular bilan nima qilay?",
  ],
  [
    "\u{1F4B0} Foyda",
    "Qaysi tovarlar eng ko'p foyda keltiryapti, qaysilari kam? Narxni qayerda o'zgartirish kerak?",
  ],
  [
    "\u{1F381} Aksiya g'oyasi",
    "Shu hafta uchun bitta aniq aksiya g'oyasini ber: qaysi tovarlarga, qancha chegirma.",
  ],
];
function xAicFmt(t) {
  return esc(t)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/^\s*[-*•]\s+/gm, "• ")
    .replace(/^#+\s*/gm, "")
    .replace(/\n/g, "<br>");
}
function xAiChat() {
  let c =
      state._aic ||
      (state._aic = {
        log: [],
        q: "",
      }),
    key = xAiKey();
  if (!key)
    return `<div class="panel" style="margin-bottom:14px"><div class="panel-h"><h2>\u{1F916} AI yordamchi</h2></div><div class="panel-b"><div class="note">AI yordamchi uchun Google Gemini kaliti kerak. Uni <b>Aksiya va mijozlar → Rasm sozlamalari</b> bo'limida kiritasiz (AI rasm uchun ishlatiladigan kalitning o'zi).</div></div></div>`;
  let mic = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
  return `<div class="panel" style="margin-bottom:14px"><div class="panel-h"><h2>\u{1F916} AI yordamchi</h2><span class="spacer"></span>${c.log.length ? '<button class="btn sm" data-x="aicclr">Tozalash</button>' : ""}</div>
 <div class="panel-b" style="display:grid;gap:10px">
 <div class="chips" style="margin:0">${xAicQuick.map((x, i) => `<button type="button" data-x="aicq" data-i="${i}" ${c.busy ? "disabled" : ""}>${x[0]}</button>`).join("")}</div>
 <div style="display:flex;gap:8px"><input id="aicQ" class="f" style="flex:1;min-width:0" placeholder="Savolingizni yozing yoki \u{1F3A4} bosib gapiring" value="${esc(c.q || "")}" ${c.busy ? "disabled" : ""}>
 ${mic ? `<button type="button" class="btn" data-x="aicmic" title="Ovoz bilan so'rash" ${c.busy ? "disabled" : ""}>${c.rec ? "⏺ Tinglayapman…" : "\u{1F3A4}"}</button>` : ""}
 <button type="button" class="btn primary" data-x="aicask" ${c.busy ? "disabled" : ""}>So'rash</button></div>
 ${c.busy ? "<div class=\"muted\">⏳ AI savdo va ombor ma'lumotlarini ko'rib chiqyapti…</div>" : ""}
 ${c.log
   .slice()
   .reverse()
   .map((m, ri) => {
     let i = c.log.length - 1 - ri;
     return `<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px">
  <div class="muted" style="font-size:13px;margin-bottom:6px">❓ ${esc(m.q)}</div>
  ${
    m.err
      ? `<div class="note">❌ ${esc(m.err)}</div>`
      : `<div style="line-height:1.55">${xAicFmt(m.a || "")}</div>
  <div style="margin-top:8px"><button type="button" class="btn sm" data-x="aicsay" data-i="${i}">${c.say === i ? "⏹ To'xtatish" : "\u{1F50A} Eshitish"}</button></div>`
  }
 </div>`;
   })
   .join("")}
 <div class="muted" style="font-size:12px">AI faqat do'kon raqamlarini ko'radi (mijozlarning ism va telefonlari yuborilmaydi). 1 savol ≈ 20–50 so'm (Google hisobidan). Javobni tekshirib, keyin qaror qiling.</div>
 </div></div>`;
}
function xAiData() {
  let now = Date.now(),
    D = 864e5,
    uq = (l) => l.filter((x, i, a) => !x.id || a.findIndex((y) => y.id === x.id) === i),
    S = xRange("sales", now - 60 * D, 1 / 0),
    R = xRange("returns", now - 60 * D, 1 / 0),
    X = xRange("expenses", now - 60 * D, 1 / 0),
    sales = uq((S.list || []).concat(state.sales || [])).filter((s) => s.ts >= now - 60 * D),
    rets = uq((R.list || []).concat(state.returns || [])).filter((s) => s.ts >= now - 60 * D),
    exps = uq((X.list || []).concat(state.expenses || [])).filter((s) => s.ts >= now - 30 * D && !s.void),
    tz = (t) => new Date(t + 5 * 3600e3),
    day = (t) => tz(t).toISOString().slice(0, 10),
    cost = (s) => (s.items || []).reduce((y, i) => y + num(i.cost) * num(i.qty), 0),
    per = (a, b) => {
      let L = sales.filter((s) => s.ts >= now - a * D && s.ts < now - b * D),
        t = L.reduce((x, s) => x + num(s.total), 0),
        p = t - L.reduce((x, s) => x + cost(s), 0);
      return `savdo ${money(t)}, foyda ${money(p)}, cheklar ${L.length}, o'rtacha chek ${money(L.length ? t / L.length : 0)}`;
    },
    out = [];
  out.push(
    `Do'kon: ${(state.settings || {}).shopName || DEF_SHOP}${SHOP ? "" : " (kosmetika)"}. Bugun: ${day(now)}, ${["yakshanba", "dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba"][tz(now).getUTCDay()]}. Pul: so'm.`,
  );
  out.push(
    `\nDAVRLAR:\nOxirgi 7 kun: ${per(7, 0)}\nUndan oldingi 7 kun: ${per(14, 7)}\nOxirgi 30 kun: ${per(30, 0)}\nUndan oldingi 30 kun: ${per(60, 30)}`,
  );
  let byDay = {};
  sales
    .filter((s) => s.ts >= now - 14 * D)
    .forEach((s) => {
      let k = day(s.ts);
      byDay[k] = byDay[k] || [0, 0];
      byDay[k][0] += num(s.total);
      byDay[k][1]++;
    });
  out.push(
    `\nKUNLIK SAVDO (14 kun, sana: summa / cheklar):\n${
      Object.keys(byDay)
        .sort()
        .map((k) => `${k}: ${money(byDay[k][0])} / ${byDay[k][1]}`)
        .join("\n") || "yo'q"
    }`,
  );
  let wd = [0, 0, 0, 0, 0, 0, 0],
    hr = {},
    s30 = sales.filter((s) => s.ts >= now - 30 * D);
  s30.forEach((s) => {
    let d = tz(s.ts);
    wd[d.getUTCDay()] += num(s.total);
    let h = d.getUTCHours();
    hr[h] = (hr[h] || 0) + num(s.total);
  });
  out.push(
    `\nHAFTA KUNLARI (30 kun): ${["Ya", "Du", "Se", "Ch", "Pa", "Ju", "Sh"].map((n, i) => n + " " + money(wd[i])).join(", ")}\nSOATLAR (30 kun): ${Object.keys(
      hr,
    )
      .sort((a, b) => a - b)
      .map((h) => h + ":00 " + money(hr[h]))
      .join(", ")}`,
  );
  let st = {},
    cat = {},
    sel = {};
  s30.forEach((s) => {
    sel[s.seller || "—"] = (sel[s.seller || "—"] || 0) + num(s.total);
    (s.items || []).forEach((i) => {
      let x = (st[i.pid] = st[i.pid] || {
        q: 0,
        v: 0,
        c: 0,
        n: i.name,
      });
      x.q += num(i.qty);
      x.v += num(i.qty) * num(i.price);
      x.c += num(i.qty) * num(i.cost);
      let p = state.products[i.pid],
        k = (p && p.cat) || "Boshqa";
      cat[k] = (cat[k] || 0) + num(i.qty) * num(i.price);
    });
  });
  rets
    .filter((r) => r.ts >= now - 30 * D)
    .forEach((r) =>
      (r.items || []).forEach((i) => {
        let x = st[i.pid];
        x && (x.q -= num(i.qty));
      }),
    );
  let rt = xRates(30),
    prods = activeProducts(),
    top = Object.entries(st)
      .sort((a, b) => b[1].v - a[1].v)
      .slice(0, 40);
  out.push(
    `\nKATEGORIYALAR (30 kun savdo): ${
      Object.entries(cat)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => k + " " + money(v))
        .join(", ") || "yo'q"
    }`,
  );
  out.push(
    `SOTUVCHILAR (30 kun): ${
      Object.entries(sel)
        .map(([k, v]) => k + " " + money(v))
        .join(", ") || "yo'q"
    }`,
  );
  out.push(
    `\nENG KO'P SOTILGAN 40 TA TOVAR (30 kun) — nom | sotildi dona | tushum | foyda | qoldiq | narx | tannarx | necha kunga yetadi:\n${
      top
        .map(([pid, x]) => {
          let p = state.products[pid] || {},
            r = rt[pid] || 0;
          return `${x.n} | ${money(x.q)} | ${money(x.v)} | ${money(x.v - x.c)} | ${p.qty == null ? "?" : money(p.qty)} | ${money(p.price)} | ${money(p.cost)} | ${r > 0 ? Math.round(Math.max(0, num(p.qty)) / r) + " kun" : "—"}`;
        })
        .join("\n") || "savdo yo'q"
    }`,
  );
  let fc = prods
    .filter((p) => rt[p.id] > 0)
    .map((p) => ({
      p,
      r: rt[p.id],
      dl: Math.max(0, num(p.qty)) / rt[p.id],
    }))
    .filter((x) => x.dl <= 21)
    .sort((a, b) => a.dl - b.dl)
    .slice(0, 40);
  out.push(
    `\nTEZ ORADA TUGAYDIGANLAR (oxirgi 30 kun sotuviga qarab) — nom | kuniga sotiladi | qoldiq | necha kunda tugaydi | 30 kunga yetishi uchun olish kerak | yetkazib beruvchi:\n${fc.map((x) => `${x.p.name} | ${x.r.toFixed(1)} | ${money(x.p.qty)} | ${Math.round(x.dl)} | ${Math.max(0, Math.ceil(x.r * 30 - Math.max(0, num(x.p.qty))))} | ${x.p.sup || "—"}`).join("\n") || "yo'q"}`,
  );
  let last = {};
  sales.forEach((s) =>
    (s.items || []).forEach((i) => {
      last[i.pid] = Math.max(last[i.pid] || 0, s.ts);
    }),
  );
  let dead = prods
    .filter((p) => num(p.qty) > 0 && !last[p.id] && num(p.created || 0) < now - 60 * D)
    .map((p) => ({
      p,
      v: num(p.qty) * num(p.cost),
    }))
    .sort((a, b) => b.v - a.v);
  out.push(
    `\n60 KUNDA BIRORTA HAM SOTILMAGAN TOVARLAR: jami ${dead.length} ta, qotgan pul ${money(dead.reduce((s, x) => s + x.v, 0))} (tannarxda). Eng qimmatlari — nom | qoldiq | tannarx | narx:\n${
      dead
        .slice(0, 25)
        .map((x) => `${x.p.name} | ${money(x.p.qty)} | ${money(x.p.cost)} | ${money(x.p.price)}`)
        .join("\n") || "yo'q"
    }`,
  );
  let mm = num((state.settings || {}).minMargin ?? 20),
    low = prods
      .filter((p) => num(p.cost) > 0 && num(p.price) > 0)
      .map((p) => ({
        p,
        m: Math.round(((num(p.price) - num(p.cost)) / num(p.price)) * 100),
      }))
      .filter((x) => x.m < mm)
      .sort((a, b) => a.m - b.m)
      .slice(0, 25);
  out.push(
    `\nFOYDASI ${mm}% DAN PAST TOVARLAR — nom | tannarx | narx | foyda %:\n${low.map((x) => `${x.p.name} | ${money(x.p.cost)} | ${money(x.p.price)} | ${x.m}%`).join("\n") || "yo'q"}`,
  );
  let neg = prods.filter((p) => num(p.qty) < 0).length,
    zero = prods.filter((p) => num(p.qty) === 0).length,
    sv = prods.reduce((s, p) => s + Math.max(0, num(p.qty)) * num(p.cost), 0);
  out.push(
    `\nOMBOR: ${prods.length} xil tovar, ombordagi tovar tannarxda ${money(sv)}, qoldig'i 0: ${zero} ta, minusda: ${neg} ta.`,
  );
  let ec = {};
  exps.forEach((x) => {
    ec[x.cat || "Boshqa"] = (ec[x.cat || "Boshqa"] || 0) + num(x.amount);
  });
  out.push(
    `XARAJATLAR (30 kun): ${
      Object.entries(ec)
        .map(([k, v]) => k + " " + money(v))
        .join(", ") || "yo'q"
    }; qaytarishlar (30 kun): ${rets.filter((r) => r.ts >= now - 30 * D).length} ta.`,
  );
  return {
    text: out.join("\n"),
    ready: S.ready && R.ready && X.ready,
  };
}
async function xGemTextModel(key) {
  if (state._gemTxt) return state._gemTxt;
  try {
    let r = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=" + encodeURIComponent(key),
      ),
      j = await r.json().catch(() => ({}));
    let ms = (j.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => m.name.replace(/^models\//, ""))
        .filter((n) => /^gemini-[\d.]+-flash(-lite)?(-\d+)?$/.test(n)),
      sc = (n) => parseFloat((n.match(/gemini-([\d.]+)/) || [0, 0])[1]) * 10 + (/lite/.test(n) ? -3 : 0);
    ms.sort((a, b) => sc(b) - sc(a));
    if (ms.length) return (state._gemTxt = ms[0]);
  } catch (e) {
    console.error(e);
  }
  return (state._gemTxt = "gemini-2.5-flash");
}
async function xAicAsk(qs) {
  let c =
    state._aic ||
    (state._aic = {
      log: [],
      q: "",
    });
  qs = String(qs || "").trim();
  if (!qs || c.busy) return;
  let key = xAiKey();
  if (!key) {
    toast("Gemini kaliti kiritilmagan");
    return;
  }
  c.busy = !0;
  c.q = "";
  render();
  let m = {
    q: qs,
    ts: Date.now(),
  };
  try {
    let d = xAiData();
    if (!d.ready) {
      await new Promise((r) => setTimeout(r, 2500));
      d = xAiData();
    }
    let model = await xGemTextModel(key),
      hist = [];
    c.log
      .slice(-3)
      .filter((x) => x.a)
      .forEach((x) => {
        hist.push(
          {
            role: "user",
            parts: [
              {
                text: x.q,
              },
            ],
          },
          {
            role: "model",
            parts: [
              {
                text: x.a,
              },
            ],
          },
        );
      });
    let sys = `Sen "${(state.settings || {}).shopName || DEF_SHOP}" ${SHOP_KIND}do'konining tajribali savdo tahlilchisisan. Do'kon egasiga yordam berasan.
QOIDALAR:
- Faqat o'zbek tilida (lotin yozuvida), oddiy va tushunarli so'zlar bilan yoz. Egasi ko'p o'qishni yoqtirmaydi: javob QISQA bo'lsin — 3–8 qator.
- Eng muhim xulosani birinchi qatorda ayt. Keyin aniq tavsiya: nima qilish, qaysi tovar, nechta, qancha so'm.
- Faqat quyidagi ma'lumotga tayan. Ma'lumot yetmasa, buni ochiq ayt; raqam to'qima.
- Summalarni "1 250 000 so'm" ko'rinishida yoz. Jadval ishlatma. Faqat **qalin** va "- " ro'yxatdan foydalan.
- Umumiy maslahat emas, aynan shu do'kon raqamlariga asoslangan maslahat ber.

DO'KON MA'LUMOTLARI:
${d.text}`;
    let r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: sys,
                },
              ],
            },
            contents: hist.concat([
              {
                role: "user",
                parts: [
                  {
                    text: qs,
                  },
                ],
              },
            ]),
            generationConfig: {
              temperature: 0.4,
              maxOutputTokens: 2048,
            },
          }),
        },
      ),
      j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error((j.error && j.error.message) || "HTTP " + r.status);
    let a = ((((j.candidates || [])[0] || {}).content || {}).parts || [])
      .map((x) => x.text || "")
      .join("")
      .trim();
    if (!a) throw new Error("AI javob qaytarmadi. Savolni boshqacha yozib ko'ring.");
    m.a = a;
  } catch (e) {
    console.error(e);
    m.err = /quota|exhausted|429/i.test(e.message)
      ? "Google kalitining limiti tugagan. Birozdan keyin urinib ko'ring."
      : /API key|invalid|403|401/i.test(e.message)
        ? "Gemini kaliti ishlamadi. Kalitni tekshiring."
        : /fetch|network/i.test(e.message)
          ? "Internet yo'q yoki Google javob bermadi."
          : e.message;
  }
  c.log.push(m);
  c.log = c.log.slice(-10);
  c.busy = !1;
  render();
}
function xAicMic() {
  let c =
      state._aic ||
      (state._aic = {
        log: [],
        q: "",
      }),
    SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return;
  if (c.rec) {
    try {
      c.rec.stop();
    } catch (e) {}
    return;
  }
  let r = new SR();
  r.lang = "uz-UZ";
  r.interimResults = !1;
  r.maxAlternatives = 1;
  c.rec = r;
  render();
  r.onresult = (e) => {
    let t = ((e.results[0] || [])[0] || {}).transcript || "";
    c.rec = null;
    if (t.trim()) xAicAsk(t);
    else render();
  };
  r.onerror = (e) => {
    c.rec = null;
    render();
    toast(e.error === "not-allowed" ? "Mikrofonga ruxsat bering" : "Ovoz tushunilmadi, qayta urinib ko'ring");
  };
  r.onend = () => {
    if (c.rec === r) {
      c.rec = null;
      render();
    }
  };
  try {
    r.start();
  } catch (e) {
    c.rec = null;
    render();
  }
}
function xAicStop() {
  let c = state._aic || {};
  c.audio && (c.audio.pause(), (c.audio = null));
  window.speechSynthesis && speechSynthesis.cancel();
  c.say = null;
}
async function xAicSay(i) {
  let c = state._aic || {},
    m = c.log && c.log[i];
  if (!m || !m.a) return;
  if (c.say === i) {
    xAicStop();
    render();
    return;
  }
  xAicStop();
  c.say = i;
  render();
  let txt = m.a
      .replace(/\*\*/g, "")
      .replace(/^\s*[-*•#]+\s*/gm, "")
      .replace(/\n+/g, ". ")
      .replace(/\s+/g, " ")
      .slice(0, 1500),
    key = xAiKey();
  try {
    if (!m.wav) {
      let r = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${encodeURIComponent(key)}`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: "Quyidagi o'zbekcha matnni tinch, aniq ovozda o'qib ber: " + txt,
                    },
                  ],
                },
              ],
              generationConfig: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: {
                      voiceName: "Kore",
                    },
                  },
                },
              },
            }),
          },
        ),
        j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error((j.error && j.error.message) || "HTTP " + r.status);
      let p = ((((j.candidates || [])[0] || {}).content || {}).parts || []).find(
        (x) => x.inlineData || x.inline_data,
      );
      if (!p) throw new Error("ovoz yo'q");
      let d = p.inlineData || p.inline_data,
        rate = +(String(d.mimeType || d.mime_type).match(/rate=(\d+)/) || [0, 24000])[1],
        pcm = Uint8Array.from(atob(d.data), (ch) => ch.charCodeAt(0)),
        h = new DataView(new ArrayBuffer(44)),
        w = (o, s) => [...s].forEach((ch, k) => h.setUint8(o + k, ch.charCodeAt(0)));
      w(0, "RIFF");
      h.setUint32(4, 36 + pcm.length, !0);
      w(8, "WAVE");
      w(12, "fmt ");
      h.setUint32(16, 16, !0);
      h.setUint16(20, 1, !0);
      h.setUint16(22, 1, !0);
      h.setUint32(24, rate, !0);
      h.setUint32(28, rate * 2, !0);
      h.setUint16(32, 2, !0);
      h.setUint16(34, 16, !0);
      w(36, "data");
      h.setUint32(40, pcm.length, !0);
      m.wav = URL.createObjectURL(
        new Blob([h.buffer, pcm], {
          type: "audio/wav",
        }),
      );
    }
    if (c.say !== i) return;
    let au = new Audio(m.wav);
    c.audio = au;
    au.onended = () => {
      if (c.audio === au) {
        c.audio = null;
        c.say = null;
        render();
      }
    };
    await au.play();
  } catch (e) {
    console.error(e);
    if (c.say !== i) return;
    if (window.speechSynthesis) {
      let u = new SpeechSynthesisUtterance(txt),
        v =
          speechSynthesis.getVoices().find((x) => /^uz/i.test(x.lang)) ||
          speechSynthesis.getVoices().find((x) => /^tr/i.test(x.lang));
      v && ((u.voice = v), (u.lang = v.lang));
      u.onend = () => {
        if (c.say === i) {
          c.say = null;
          render();
        }
      };
      speechSynthesis.speak(u);
    } else {
      c.say = null;
      render();
      toast("Ovozli o'qib bo'lmadi");
    }
  }
}
document.addEventListener("input", (n) => {
  n.target && n.target.id === "aicQ" && state._aic && (state._aic.q = n.target.value);
});
document.addEventListener("keydown", (n) => {
  n.target &&
    n.target.id === "aicQ" &&
    n.key === "Enter" &&
    (n.preventDefault(), n.stopPropagation(), xAicAsk(n.target.value));
});

/* ---------- Hodisalar ---------- */
document.addEventListener(
  "click",
  async (n) => {
    let t = n.target.closest(
      "[data-x],[data-ptog],[data-pedit],[data-peday],[data-pepid],[data-ceamt],[data-ceprint],[data-lostd],[data-deadd],[data-phist],[data-setprice]",
    );
    if (!t) return;
    let d = t.dataset;
    if (d.ptog != null) {
      let l = xPromos().slice();
      l[+d.ptog] = Object.assign({}, l[+d.ptog], {
        on: !l[+d.ptog].on,
      });
      state.settings.promos = l;
      dbUpdate("meta", "settings", {
        promos: l,
      });
      render();
      return;
    }
    if (d.pedit != null) {
      state._peQ = "";
      xPromoEdit(+d.pedit);
      return;
    }
    if (d.peday != null) {
      xPeRead();
      let p = state._pe.p,
        k = +d.peday;
      p.days = (p.days || []).includes(k) ? p.days.filter((x) => x !== k) : [...(p.days || []), k];
      xPromoDraw();
      return;
    }
    if (d.pepid) {
      n.stopPropagation();
      xPeRead();
      let p = state._pe.p;
      p.pids = (p.pids || []).includes(d.pepid)
        ? p.pids.filter((x) => x !== d.pepid)
        : [...(p.pids || []), d.pepid];
      state._peFocus = !1;
      xPromoDraw();
      return;
    }
    if (d.ceamt) {
      let el = qsel("#ceAmt");
      el && (el.value = d.ceamt);
      return;
    }
    if (d.ceprint) {
      xCertPrint(d.ceprint);
      return;
    }
    if (d.lostd) {
      state._lostD = +d.lostd;
      render();
      return;
    }
    if (d.deadd) {
      state._deadD = +d.deadd;
      render();
      return;
    }
    if (d.phist) {
      xPriceHist(d.phist);
      return;
    }
    if (d.setprice) {
      if (!isOwner()) return;
      let [id, v] = d.setprice.split("|");
      dbUpdate("products", id, {
        price: num(v),
      });
      state.products[id] && (state.products[id].price = num(v));
      t.outerHTML = '<span class="pill ok">✓ ' + money(v) + "</span>";
      toast("Narx yangilandi");
      return;
    }
    let a = d.x;
    if (a === "pnew") {
      state._peQ = "";
      xPromoEdit(-1);
    } else if (a === "pesave") xPromoSave();
    else if (a === "pedel") {
      let l = xPromos().slice();
      l.splice(state._pe.i, 1);
      state.settings.promos = l;
      await dbUpdate("meta", "settings", {
        promos: l,
      });
      closeModal();
      render();
    } else if (a === "certpay") {
      openModal(
        "Sovg'a sertifikati",
        `<label class="l" for="certCode">Sertifikat kodi<input id="certCode" class="f num" placeholder="Skanerlang yoki yozing" autocomplete="off"></label>`,
        '<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-x="certok">Qo\'shish</button>',
      );
    } else if (a === "certok") xCertApply((qsel("#certCode") || {}).value);
    else if (a === "certoff") {
      state.pay = Object.assign({}, state.pay, {
        cert: null,
      });
      render();
    } else if (a === "cesell") xCertSell();
    else if (a === "cedo") xCertDo(t);
    else if (a === "labels") {
      state._lbQ = "";
      xLabelModal();
    } else if (a === "lbprint") xLabelPrint();
    else if (a === "lbclear") {
      state._lb.items = {};
      xLabelModal();
    } else if (a === "lball") {
      activeProducts().forEach((p) => {
        num(p.qty) > 0 && (state._lb.items[p.id] = Math.ceil(num(p.qty)));
      });
      xLabelModal();
    } else if (a === "lbgen") xLabelGen();
    else if (a === "bcsend") xBcSend(t);
    else if (a === "lostmsg") {
      state._bcTo = "lost";
      state._bcText =
        `Assalomu alaykum! Sizni ${state.settings.shopName || DEF_SHOP}'da sog'indik \u{1F33F} Yangi tovarlar keldi — kirib keting, sizni kutib qolamiz!`;
      render();
      setTimeout(() => {
        let e = qsel("#bcText");
        e &&
          e.scrollIntoView({
            behavior: "smooth",
            block: "center",
          });
      }, 50);
    } else if (a === "deadpromo") {
      let dd = state._deadD || 60,
        lim = Date.now() - dd * 864e5,
        S = xRange("sales", Date.now() - 180 * 864e5, 1 / 0),
        ls = {};
      (S.list || []).concat(state.sales || []).forEach((s) =>
        (s.items || []).forEach((i) => {
          ls[i.pid] = Math.max(ls[i.pid] || 0, s.ts);
        }),
      );
      let ids = activeProducts()
        .filter((p) => num(p.qty) > 0 && (ls[p.id] || 0) < lim && num(p.created || 0) < lim)
        .map((p) => p.id);
      state._peQ = "";
      xPromoEdit(-1, {
        name: "Chegirma — sotilmay turgan tovarlar",
        type: "pct",
        pct: 20,
        scope: "pids",
        pids: ids,
        from: fmtDay(Date.now()),
        to: fmtDay(Date.now() + 14 * 864e5),
      });
    }
  },
  !0,
);
document.addEventListener(
  "input",
  (n) => {
    let t = n.target;
    if (!t) return;
    if (t.id === "peQ") {
      xPeRead();
      state._peQ = t.value;
      state._peFocus = !0;
      clearTimeout(state._peT);
      state._peT = setTimeout(xPromoDraw, 250);
      return;
    }
    if (t.id === "lbQ") {
      state._lbQ = t.value;
      state._lbFocus = !0;
      clearTimeout(state._lbT);
      state._lbT = setTimeout(xLabelModal, 250);
      return;
    }
    if (t.dataset && t.dataset.lbn) {
      state._lb.items[t.dataset.lbn] = num(t.value);
      return;
    }
    if (t.id === "bcText") {
      state._bcText = t.value;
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
    if (t.id === "peType" || t.id === "peScope") {
      xPeRead();
      xPromoDraw();
      return;
    }
    if (t.id === "lbSize") {
      state._lb.size = t.value;
      isOwner() &&
        dbUpdate("meta", "settings", {
          lblSize: t.value,
        });
      return;
    }
    if (t.id === "lbName") {
      state._lb.name = t.checked;
      return;
    }
    if (t.id === "lbPrice") {
      state._lb.price = t.checked;
      return;
    }
    if (t.id === "bdPct" && isOwner()) {
      dbUpdate("meta", "settings", {
        bdayPct: Math.max(0, Math.min(100, num(t.value))),
      });
      toast("Saqlandi");
      return;
    }
    if (t.id === "bdRange" && isOwner()) {
      dbUpdate("meta", "settings", {
        bdayRange: Math.max(0, Math.min(15, num(t.value))),
      });
      toast("Saqlandi");
      return;
    }
    if (t.id === "minMargin" && isOwner()) {
      dbUpdate("meta", "settings", {
        minMargin: Math.max(0, Math.min(90, num(t.value))),
      });
      state.settings.minMargin = num(t.value);
      render();
      return;
    }
    if (t.id === "bcTo") {
      state._bcTo = t.value;
      return;
    }
  },
  !0,
);
document.addEventListener(
  "keydown",
  (n) => {
    if (n.key !== "Enter" || !n.target) return;
    let id = n.target.id;
    if (id === "certCode") {
      n.preventDefault();
      n.stopPropagation();
      xCertApply(n.target.value);
      return;
    }
    if (id === "peQ") {
      n.preventDefault();
      n.stopPropagation();
      let v = n.target.value.trim(),
        p = activeProducts().find((x) => hasBc(x, v));
      if (p) {
        xPeRead();
        let e = state._pe.p;
        (e.pids || []).includes(p.id) || (e.pids = [...(e.pids || []), p.id]);
        state._peQ = "";
        state._peFocus = !0;
        xPromoDraw();
      }
      return;
    }
    if (id === "lbQ") {
      n.preventDefault();
      n.stopPropagation();
      let v = n.target.value.trim(),
        p = activeProducts().find((x) => hasBc(x, v));
      if (p) {
        state._lb.items[p.id] = (state._lb.items[p.id] || 0) + 1;
        state._lbQ = "";
        state._lbFocus = !0;
        xLabelModal();
        toast(p.name + ": " + state._lb.items[p.id] + " ta");
      }
      return;
    }
  },
  !0,
);

/* ===== /Marketing va tahlil ===== */
