/* ===== Chekni kechiktirish =====
   Mijoz tanlab turganda savat kutishga qo'yiladi, sotuvchi keyingi mijozga sotaveradi.
   Kechiktirilgan savatlar shu qurilmada saqlanadi (sahifa yangilansa ham yo'qolmaydi). */
var HELD_MAX = 10;
function heldList() {
  let l = store.get("eco.held", []);
  return Array.isArray(l) ? l : [];
}
function heldBarHtml() {
  let l = heldList();
  if (!l.length) return "";
  return `<div class="held" style="display:flex;gap:6px;flex-wrap:wrap;padding:8px 12px;border-bottom:1px solid var(--line,#e5e5e5)">${l
    .map((h) => {
      let c = h.cartClient && state.clients[h.cartClient],
        tot = (h.cart || []).reduce((x, it) => x + num(it.qty) * num(it.price), 0);
      return `<span style="display:inline-flex;align-items:center;gap:2px"><button class="btn sm" data-act="unhold" data-hid="${esc(h.id)}" title="Savatni qaytarish">▶ ${money(tot)}${c ? " · " + esc(c.name) : ""} · ${fmtDateTime(h.ts).slice(-5)}</button><button class="btn sm" data-act="delhold" data-hid="${esc(h.id)}" aria-label="Kechiktirilgan savatni o'chirish" title="O'chirish">×</button></span>`;
    })
    .join("")}</div>`;
}
function cartReset() {
  state.pendingOrder = null;
  state.cart = [];
  state.cartClient = null;
  state.pay = { cash: "", card: "", cb: "" };
  state.discount = { type: "pct", val: 0 };
}
function holdCart(quiet) {
  if (!state.cart.length) return;
  let l = heldList();
  if (l.length >= HELD_MAX) {
    toast(`Ko'pi bilan ${HELD_MAX} ta savat kechiktiriladi — avval birini yakunlang`);
    return !1;
  }
  l.push({
    id: newId(),
    ts: Date.now(),
    seller: state.seller || "",
    cart: JSON.parse(JSON.stringify(state.cart)),
    cartClient: state.cartClient || null,
    discount: { ...state.discount },
    pendingOrder: state.pendingOrder || null,
  });
  store.set("eco.held", l);
  cartReset();
  quiet || toast("Savat kechiktirildi — keyingi mijozga sotishingiz mumkin");
  render(!0);
  return !0;
}
function unholdCart(id) {
  let l = heldList(),
    h = l.find((x) => x.id === id);
  if (!h) return;
  if (state.cart.length && !holdCart(!0)) return;
  l = heldList().filter((x) => x.id !== id);
  store.set("eco.held", l);
  cartReset();
  state.cart = h.cart || [];
  state.cartClient = h.cartClient && state.clients[h.cartClient] ? h.cartClient : null;
  state.discount = h.discount || { type: "pct", val: 0 };
  state.pendingOrder = h.pendingOrder || null;
  toast("Savat qaytarildi");
  render(!0);
}
function dropHeld(id) {
  store.set(
    "eco.held",
    heldList().filter((x) => x.id !== id),
  );
  render();
}
function pageSale() {
  let n = state.q.trim().toLowerCase(),
    e = activeProducts();
  n &&
    (e = e.filter(
      (o) =>
        (o.name || "").toLowerCase().includes(n) ||
        bcs(o).some((b) => b.includes(n)) ||
        (o.cat || "").toLowerCase().includes(n),
    ));
  let t = cartTotals(),
    i = state.cartClient ? state.clients[state.cartClient] : null,
    r = e
      .slice(0, 120)
      .map(
        (
          o,
        ) => `<button class="card" data-add="${esc(o.id)}">${o.img ? `<img class="ph" src="${o.img}" alt="" loading="lazy">` : `<span class="ph none" aria-hidden="true">${initials(o.name)}</span>`}<span class="nm">${esc(o.name)}</span>
     <span class="muted" style="font-size:12px">${esc(o.cat || "")}${o.barcode ? " \xB7 " + esc(o.barcode) : ""}</span>
     <span class="row"><span class="pr num">${money(o.price)}</span>${stockPill(o)}</span></button>`,
      )
      .join(""),
    s = state.cart
      .map(
        (o, c) => `<div class="ci">
      <div class="nm">${esc(o.name)}</div>
      <button class="btn sm danger" data-rm="${c}" aria-label="O'chirish">\xD7</button>
      <div class="qty"><button data-dec="${c}" aria-label="Kamaytirish">\u2212</button><input id="q${c}" class="num" data-qty="${c}" value="${o.qty}" inputmode="decimal" aria-label="Soni"><button data-inc="${c}" aria-label="Ko'paytirish">+</button></div>
      <div class="price num" style="text-align:right"><input id="p${c}" class="num" data-price="${c}" value="${o.price}" inputmode="numeric" aria-label="Narxi" ${!xCan("price") ? 'readonly tabindex="-1" style="border-color:transparent;background:transparent"' : ""}><div class="muted" style="font-size:12px">= ${money(o.qty * o.price)}</div></div>
    </div>`,
      )
      .join("");
  let st = xSteps();
  st && !state.cart.length && (state.sstep = 1);
  st && !state.sstep && (state.sstep = 1);
  return `<div class="pos${st ? ` step step-${state.sstep}` : ""}">${st ? xStepNav() : ""}
   <section>
     <div class="scan"><input id="scan" class="f" placeholder="Tovar nomi yoki shtrix-kod" value="${esc(state.q)}" autocomplete="off" aria-label="Qidirish yoki shtrix-kod">${hasCamScanner() ? '<button class="btn" data-act="camscan" aria-label="Kamera bilan skanerlash" title="Kamera bilan skanerlash">\u{1F4F7}</button>' : ""}</div>
     ${state.loaded ? (e.length ? `<div class="grid">${r}</div>` : `<div class="empty">${n ? "Hech narsa topilmadi." : "Hali tovar yo'q. \xABTovarlar va qoldiq\xBB bo'limida qo'shing."}</div>`) : '<div class="empty">Tovarlar yuklanmoqda\u2026</div>'}
   </section>
   <aside class="panel cart" aria-label="Savat">
     <div class="panel-h"><h2>Savat</h2><span class="pill num">${money(t.count)} dona</span><span class="spacer"></span><button class="btn sm" data-x="retfind">\u21A9 Qaytarish</button>${state.cart.length ? '<button class="btn sm" data-act="hold" title="Savatni kutishga qo\'yib, keyingi mijozga sotish">⏸ Kechiktirish</button><button class="btn sm" data-act="clear">Tozalash</button>' : ""}</div>
     ${heldBarHtml()}
     <div class="client-box">
       ${
         i
           ? `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b>${esc(i.name)}</b><span class="muted num">${esc(i.phone || "")}</span>
          ${num(i.debt) > 0 ? `<span class="pill debt num">qarzi ${money(i.debt)}</span>` : ""}${num(i.discount) > 0 ? `<span class="pill ok">${num(i.discount)}% chegirma</span>` : ""}${xClientPills(i)}
          <span class="spacer"></span><button class="btn sm" data-act="unclient">Olib tashlash</button></div>`
           : '<input id="clientQ" class="f" placeholder="Mijoz: ism yoki telefon (ixtiyoriy)" autocomplete="off" aria-label="Mijoz qidirish"><div id="clientSug"></div>'
       }
     </div>
     <div class="cart-items">${s || '<div class="empty">Tovarni bosing yoki skanerlang</div>'}</div>
     <div class="tot">
       <div class="r"><span class="muted">Jami</span><span class="num">${money(t.sub)}</span></div>
       <div class="r" style="align-items:center"><span class="muted">Chegirma</span>
         <span style="display:flex;gap:6px;align-items:center"><span class="seg"><button data-dt="pct" aria-pressed="${state.discount.type === "pct"}">%</button><button data-dt="sum" aria-pressed="${state.discount.type === "sum"}">so'm</button></span>
         <input id="discVal" class="f num" style="width:90px;text-align:right" value="${state.discount.val || ""}" placeholder="0" inputmode="decimal" aria-label="Chegirma"></span></div>
       ${xPromoCartHtml(t)}${t.disc ? `<div class="r"><span class="muted">Chegirma summasi</span><span class="num">\u2212${money(t.disc)}</span></div>` : ""}
       ${t.capped ? `<div class="note">Sotuvchi ko'pi bilan ${num(state.settings.maxDisc ?? 10)}% chegirma bera oladi.</div>` : ""}
       <div class="r" style="align-items:baseline"><span style="font-weight:700">To'lanadi</span><span class="big num">${money(t.total)}</span></div>
     </div>
     <div class="pay">
       <label class="l" for="payCash">Naqd<input id="payCash" class="f num" value="${esc(state.pay.cash)}" inputmode="numeric" placeholder="0"></label>
       <label class="l" for="payCard">Karta / Click<input id="payCard" class="f num" value="${esc(state.pay.card)}" inputmode="numeric" placeholder="0"></label>
       ${t.cbAvail > 0 ? `<label class="l" for="payCb" style="grid-column:1/-1">Keshbekdan (bor: ${money(t.cbAvail)})<span style="display:flex;gap:6px"><input id="payCb" class="f num" value="${esc(state.pay.cb)}" inputmode="numeric" placeholder="0"><button class="btn sm" data-act="allcb">Hammasini</button></span></label>` : ""}${xCertPayHtml(t)}
       <button class="btn sm" data-act="allcash">Hammasi naqd <kbd>F4</kbd></button><button class="btn sm" data-act="allcard">Hammasi karta <kbd>F8</kbd></button>
     </div>
     <div class="tot" style="padding-top:0">
       ${t.cbEarn && state.cart.length ? `<div class="r"><span class="muted">Keshbek yoziladi</span><span class="num" style="color:var(--ok);font-weight:700">+${money(t.cbEarn)}</span></div>` : ""}
       ${t.change ? `<div class="r"><span class="muted">Qaytim</span><span class="num" style="font-weight:700">${money(t.change)}</span></div>` : ""}
       ${t.debt && state.cart.length && (i || xPaidAny()) ? `<div class="r"><span style="color:var(--danger);font-weight:600">Qarzga yoziladi</span><span class="num" style="color:var(--danger);font-weight:700">${money(t.debt)}</span></div>` : ""}
       ${t.debt && state.cart.length && !i ? `<div class="note">${xPaidAny() ? "Qolgan summani qarzga yozish uchun mijozni tanlang." : xSteps() ? "Pastdagi \xABNaqd\xBB yoki \xABKarta\xBB bir bosishda sotadi. Aralash to'lovda summalarni yozing." : "To'lovni kiriting yoki \xABHammasi naqd\xBB / \xABHammasi karta\xBB ni bosing."}</div>` : ""}
       <button class="btn primary" data-act="sell" ${!state.cart.length || (t.debt && !i) ? "disabled" : ""} style="padding:15px;font-size:18px">Sotish \xB7 ${money(t.total)} so'm <kbd>F9</kbd></button>
     </div>
   </aside></div>${xSaleBar(t, i)}`;
}
// Telefonda pastki savat paneli: soni, summa va bir bosishda sotish (naqd / karta).
// To'lov qo'lda kiritilgan bo'lsa (aralash, keshbek, sertifikat) — oddiy «Sotish» tugmasi.
function xStepNav() {
  let c = !state.cart.length;
  return `<nav class="steps" aria-label="Sotuv qadamlari">${[
    [1, "Tovarlar"],
    [2, "Mijoz"],
    [3, "To'lov"],
  ]
    .map(
      ([k, l]) =>
        `<button data-act="sstep" data-to="${k}" ${state.sstep === k ? 'aria-current="step"' : ""} ${k > 1 && c ? "disabled" : ""}><b>${k}</b>${l}</button>`,
    )
    .join("")}</nav>`;
}
function xPaidAny() {
  return !!(num(state.pay.cash) || num(state.pay.card) || num(state.pay.cb) || state.pay.cert);
}
function xSaleBar(t, client) {
  if (!state.cart.length) return "";
  let paid = xPaidAny(),
    sum = `<button class="sbar-sum" data-act="tocart" aria-label="Savatni ochish"><b>Savat \xB7 ${money(t.count)} dona</b><span class="num">${money(t.total)} so'm</span></button>`;
  if (xSteps()) {
    let sumTo = (k, lbl) =>
      `<button class="sbar-sum" data-act="sstep" data-to="${k}"><b>${lbl} \xB7 ${money(t.count)} dona</b><span class="num">${money(t.total)} so'm</span></button>`;
    if (state.sstep === 1)
      return `<div class="sbar">${sumTo(2, "Savat")}<button class="btn primary" data-act="sstep" data-to="2">Davom etish \u2192</button></div>`;
    if (state.sstep === 2)
      return `<div class="sbar"><button class="btn icon" data-act="sstep" data-to="1" aria-label="Tovarlarga qaytish">\u2190</button>${sumTo(2, "Savat")}<button class="btn primary" data-act="sstep" data-to="3">${client ? "To'lovga \u2192" : "Mijozsiz \u2192"}</button></div>`;
    sum = sumTo(3, "To'lanadi");
  }
  if (paid)
    return `<div class="sbar">${sum}<button class="btn primary" data-act="sell" ${t.debt && !client ? "disabled" : ""}>${t.debt ? "Qarz bilan sotish" : "Sotish"}</button></div>`;
  return `<div class="sbar">${sum}<button class="btn" data-act="qsell" data-how="card">\u{1F4B3} Karta</button><button class="btn primary" data-act="qsell" data-how="cash">\u{1F4B5} Naqd</button></div>`;
}
function pageProducts() {
  let n = (state.tq || "").toLowerCase(),
    e = state.tf || "all",
    t = activeProducts();
  (n &&
    (t = t.filter(
      (p) =>
        (p.name || "").toLowerCase().includes(n) ||
        bcs(p).some((b) => b.includes(n)) ||
        (p.cat || "").toLowerCase().includes(n),
    )),
    e === "low" && (t = t.filter((p) => num(p.qty) <= num(p.min || 3))));
  let i = activeProducts(),
    r = i.reduce((p, y) => p + Math.max(0, num(y.qty)), 0),
    s = i.reduce((p, y) => p + Math.max(0, num(y.qty)) * num(y.cost), 0),
    o = i.reduce((p, y) => p + Math.max(0, num(y.qty)) * num(y.price), 0);
  e === "neg" && (t = t.filter((p) => num(p.qty) < 0));
  let c = isOwner() || xCan("seeCost"),
    l = i.filter((p) => num(p.qty) < 0).length,
    h = i.filter((p) => num(p.qty) <= num(p.min || 3)).length,
    f = c ? i.filter((p) => num(p.price) <= num(p.cost)).length : 0;
  return `<h1 class="page">Tovarlar va do'kondagi qoldiq</h1>
  <div class="kpis">
    <div class="kpi"><div class="k">Tovar turlari</div><div class="v num">${money(i.length)}</div></div>
    <div class="kpi"><div class="k">Umumiy qoldiq</div><div class="v num">${money(r)} dona</div></div>
    ${c ? `<div class="kpi"><div class="k">Qoldiq qiymati (kirim narxida)</div><div class="v num">${money(s)}</div></div>` : ""}
    <div class="kpi"><div class="k">Qoldiq qiymati (sotuv narxida)</div><div class="v num">${money(o)}</div></div>
    <div class="kpi ${h ? "warn" : ""}"><div class="k">Tugayotgan tovarlar</div><div class="v num">${h}</div></div>
    <div class="kpi ${l ? "warn" : ""}"><div class="k">Minusdagi tovarlar</div><div class="v num">${l}</div></div>
  </div>
  ${f ? `<div class="note" style="margin-bottom:12px">${f} ta tovarning sotuv narxi kirim narxidan past yoki teng \u2014 ularni tekshiring (jadvalda sariq belgilangan).</div>` : ""}
  <div class="toolbar"><input id="tq" class="f" placeholder="Qidirish: nomi, shtrix-kod, toifa" value="${esc(state.tq || "")}">
    <span class="seg"><button data-tf="all" aria-pressed="${e === "all"}">Hammasi</button><button data-tf="low" aria-pressed="${e === "low"}">Tugayotganlar</button><button data-tf="neg" aria-pressed="${e === "neg"}">Minusdagilar</button></span>
    <span class="spacer"></span>${xProdHead()}</div>
  <div class="panel tbl-wrap"><table class="t"><thead><tr><th></th><th>Nomi</th><th>Toifa</th><th>Shtrix-kod</th>${c ? '<th class="r">Kirim narxi</th>' : ""}<th class="r">Sotuv narxi</th><th class="r">Qoldiq</th>${c ? '<th class="r">Qiymati</th>' : ""}</tr></thead>
  <tbody>${
    t
      .map(
        (
          p,
        ) => `<tr ${xCan("editProd") ? `class="click" data-editp="${esc(p.id)}"` : ""} ${c && num(p.price) <= num(p.cost) ? 'style="background:var(--amber-soft)"' : ""}><td style="width:48px">${p.img ? `<img class="thumb" src="${p.img}" alt="" loading="lazy">` : `<span class="thumb ph none" style="display:flex;align-items:center;justify-content:center;font-size:12px;color:var(--muted)">${initials(p.name)}</span>`}</td><td><b>${esc(p.name)}</b></td><td>${esc(p.cat || "")}</td><td class="num">${esc(bcs(p).join(", "))}</td>
   ${c ? `<td class="r num">${money(p.cost)}</td>` : ""}<td class="r num">${money(p.price)}</td><td class="r">${stockPill(p)}</td>${c ? `<td class="r num">${money(Math.max(0, num(p.qty)) * num(p.cost))}</td>` : ""}</tr>`,
      )
      .join("") || '<tr><td colspan="7" class="empty">Tovar topilmadi</td></tr>'
  }</tbody></table></div>`;
}
function pageClients() {
  let n = (state.cq || "").toLowerCase(),
    e = state.cf || "all",
    t = Object.values(state.clients).sort(
      (s, o) => num(o.debt) - num(s.debt) || (s.name || "").localeCompare(o.name || ""),
    );
  (n && (t = t.filter((s) => (s.name || "").toLowerCase().includes(n) || (s.phone || "").includes(n))),
    e === "debt" && (t = t.filter((s) => num(s.debt) > 0)));
  let i = Object.values(state.clients),
    r = i.reduce((s, o) => s + Math.max(0, num(o.debt)), 0);
  return `<h1 class="page">Mijozlar bazasi</h1>
  <div class="kpis"><div class="kpi"><div class="k">Mijozlar</div><div class="v num">${money(i.length)}</div></div>
   <div class="kpi"><div class="k">Qarzdor mijozlar</div><div class="v num">${i.filter((s) => num(s.debt) > 0).length}</div></div>
   <div class="kpi warn"><div class="k">Mijozlardan olinadigan qarz</div><div class="v num">${money(r)}</div></div></div>
  <div class="toolbar"><input id="cq" class="f" placeholder="Ism yoki telefon" value="${esc(state.cq || "")}">
   <span class="seg"><button data-cf="all" aria-pressed="${e === "all"}">Hammasi</button><button data-cf="debt" aria-pressed="${e === "debt"}">Qarzdorlar</button></span>
   <span class="spacer"></span><button class="btn primary" data-act="newclient">+ Yangi mijoz</button></div>
  <div class="panel tbl-wrap"><table class="t"><thead><tr><th>Mijoz</th><th>Telefon</th><th class="r">Chegirma</th><th class="r">Xaridlar</th><th class="r">Keshbek</th><th class="r">Qarzi</th><th></th></tr></thead><tbody>
  ${
    t
      .map((s) => {
        let o = state.sales.filter((c) => c.clientId === s.id);
        return `<tr class="click" data-client="${esc(s.id)}"><td><b>${esc(s.name)}</b>${s.tgId ? ` <span class="pill ok" title="Telegram botda ro'yxatdan o'tgan">Telegram</span>` : ""}${s.note ? `<div class="muted" style="font-size:12px">${esc(s.note)}</div>` : ""}</td><td class="num">${esc(s.phone || "")}</td>
   <td class="r">${num(s.discount) ? num(s.discount) + "%" : "\u2014"}</td><td class="r num">${o.length} ta \xB7 ${money(o.reduce((c, l) => c + num(l.total), 0))}</td>
   <td class="r num">${num(s.cashback) > 0 ? money(s.cashback) : "\u2014"}</td>
   <td class="r">${num(s.debt) > 0 ? `<span class="pill debt num">${money(s.debt)}</span>` : `<span class="pill ok">yo'q</span>`}</td>
   <td class="r">${num(s.debt) > 0 ? `<button class="btn sm warn" data-cpay="${esc(s.id)}">To'lov qabul qilish</button>` : ""}</td></tr>`;
      })
      .join("") || `<tr><td colspan="6" class="empty">Mijoz yo'q</td></tr>`
  }
  </tbody></table></div>`;
}
function pageSuppliers() {
  let n = Object.values(state.suppliers).sort((t, i) => num(i.debt) - num(t.debt)),
    e = n.reduce((t, i) => t + Math.max(0, num(i.debt)), 0);
  return `<h1 class="page">Yetkazib beruvchilar va mening qarzlarim</h1>
  <div class="kpis"><div class="kpi"><div class="k">Yetkazib beruvchilar</div><div class="v num">${n.length}</div></div>
   <div class="kpi warn"><div class="k">Mening qarzim (jami)</div><div class="v num">${money(e)}</div></div>
   <div class="kpi"><div class="k">So'nggi kirimlar</div><div class="v num">${xLive(state.purchases || []).length}</div></div></div>
  <div class="toolbar"><span class="spacer"></span><button class="btn" data-act="newsupp">+ Yetkazib beruvchi</button><button class="btn primary" data-act="intake">+ Kirim (tovar qabul qilish)</button></div>
  <div class="panel tbl-wrap"><table class="t"><thead><tr><th>Nomi</th><th>Telefon</th><th class="r">Kirimlar</th><th class="r">Mening qarzim</th><th></th></tr></thead><tbody>
  ${
    n
      .map((t) => {
        let i = xLive(state.purchases || []).filter((r) => r.supplierId === t.id);
        return `<tr class="click" data-supp="${esc(t.id)}"><td><b>${esc(t.name)}</b></td><td class="num">${esc(t.phone || "")}</td><td class="r num">${i.length} ta \xB7 ${money(i.reduce((r, s) => r + num(s.total), 0))}</td>
   <td class="r">${num(t.debt) > 0 ? `<span class="pill debt num">${money(t.debt)}</span>` : `<span class="pill ok">yo'q</span>`}</td>
   <td class="r">${num(t.debt) > 0 ? `<button class="btn sm warn" data-spay="${esc(t.id)}">To'lov qildim</button>` : ""}</td></tr>`;
      })
      .join("") || `<tr><td colspan="5" class="empty">Hali yetkazib beruvchi yo'q</td></tr>`
  }
  </tbody></table></div>`;
}
function reportRange(n) {
  let e = new Date(),
    t = new Date(e);
  if ((t.setHours(0, 0, 0, 0), n === "yest")) {
    let i = new Date(t);
    return (i.setDate(i.getDate() - 1), [i.getTime(), t.getTime()]);
  }
  if (n === "week") {
    let i = new Date(t);
    return (i.setDate(i.getDate() - 6), [i.getTime(), 1 / 0]);
  }
  if (n === "month") return [new Date(t.getFullYear(), t.getMonth(), 1).getTime(), 1 / 0];
  if (n === "prevmonth") {
    let i = new Date(t.getFullYear(), t.getMonth() - 1, 1),
      r = new Date(t.getFullYear(), t.getMonth(), 1);
    return [i.getTime(), r.getTime()];
  }
  if (n === "year") return [new Date(t.getFullYear(), 0, 1).getTime(), 1 / 0];
  if (n === "all") return [0, 1 / 0];
  if (n === "custom") {
    let i = state.repFrom ? new Date(state.repFrom + "T00:00:00").getTime() : 0,
      r = state.repTo ? new Date(state.repTo + "T00:00:00").getTime() + 864e5 : 1 / 0;
    return [i, r];
  }
  return [t.getTime(), 1 / 0];
}
function rangeData(n, e) {
  let t = Date.now() - LIVE_DAYS * 864e5;
  if (n >= t)
    return {
      sales: state.sales.filter((r) => r.ts >= n && r.ts < e),
      pays: state.payments.filter((r) => r.ts >= n && r.ts < e),
      ready: !0,
    };
  let i = n + "|" + e;
  if (state.repCache && state.repCache.key === i) return state.repCache;
  if (!state.repLoading || state.repLoading !== i) {
    state.repLoading = i;
    let r = (s) =>
      fsGetDocs(
        fsQuery(fsCollection(fire.db, s), fsWhere("ts", ">=", n), fsWhere("ts", "<", e === 1 / 0 ? 9e15 : e)),
      );
    Promise.all([r("sales"), r("payments")])
      .then(([s, o]) => {
        state.repLoading === i &&
          ((state.repCache = {
            key: i,
            ready: !0,
            sales: s.docs
              .map((c) => ({
                id: c.id,
                ...c.data(),
              }))
              .sort((c, l) => l.ts - c.ts),
            pays: xLive(
              o.docs.map((c) => ({
                id: c.id,
                ...c.data(),
              })),
            ),
          }),
          (state.repLoading = null),
          render());
      })
      .catch((s) => {
        ((state.repLoading = null), toast("Hisobotni yuklab bo'lmadi: internetni tekshiring"));
      });
  }
  return {
    sales: [],
    pays: [],
    ready: !1,
  };
}
function pageReport() {
  let [n, e] = reportRange(state.report),
    t = rangeData(n, e),
    i = t.sales,
    r = (P) => i.reduce((F, z) => F + num(z[P]), 0),
    s = r("total"),
    o = i.reduce((P, F) => P + (F.items || []).reduce((z, $) => z + num($.cost) * num($.qty), 0), 0),
    c = {};
  i.forEach((P) => {
    c[P.seller || "\u2014"] = (c[P.seller || "\u2014"] || 0) + num(P.total);
  });
  let l = {};
  i.forEach((P) =>
    (P.items || []).forEach((F) => {
      let z = F.name;
      ((l[z] = l[z] || {
        q: 0,
        s: 0,
      }),
        (l[z].q += num(F.qty)),
        (l[z].s += num(F.qty) * num(F.price)));
    }),
  );
  let h = Object.entries(l)
      .sort((P, F) => F[1].s - P[1].s)
      .slice(0, 10),
    f = h[0] ? h[0][1].s : 1,
    p = t.pays.filter((P) => P.kind === "client"),
    y = Object.values(state.clients).reduce((P, F) => P + Math.max(0, num(F.debt)), 0),
    S = Object.values(state.suppliers).reduce((P, F) => P + Math.max(0, num(F.debt)), 0),
    x = activeProducts().reduce((P, F) => P + Math.max(0, num(F.qty)) * num(F.cost), 0);
  return `<h1 class="page">Savdo hisoboti</h1>
  <div class="toolbar"><span class="seg">${[
    ["today", "Bugun"],
    ["yest", "Kecha"],
    ["week", "7 kun"],
    ["month", "Shu oy"],
    ["prevmonth", "O'tgan oy"],
    ["year", "Shu yil"],
    ["all", "Hammasi"],
    ["custom", "Sana tanlash"],
  ]
    .map(([P, F]) => `<button data-rep="${P}" aria-pressed="${state.report === P}">${F}</button>`)
    .join(
      "",
    )}</span><span class="spacer"></span><button class="btn" data-act="csv">Excelga yuklash (CSV)</button></div>
  ${state.report === "custom" ? `<div class="toolbar"><label class="l" for="repFrom">Dan<input type="date" id="repFrom" class="f" value="${esc(state.repFrom || "")}"></label><label class="l" for="repTo">Gacha<input type="date" id="repTo" class="f" value="${esc(state.repTo || "")}"></label></div>` : ""}
  ${t.ready ? "" : '<div class="note" style="margin-bottom:12px">Eski savdolar serverdan yuklanmoqda\u2026</div>'}
  <div class="kpis">
   <div class="kpi good"><div class="k">Savdo</div><div class="v num">${money(s)}</div></div>
   <div class="kpi"><div class="k">Cheklar soni</div><div class="v num">${i.length}</div></div>
   ${isOwner() ? `<div class="kpi"><div class="k">Taxminiy foyda</div><div class="v num">${money(s - o)}</div></div>` : ""}
   <div class="kpi"><div class="k">Berilgan chegirmalar</div><div class="v num">${money(r("discount"))}</div></div>
   <div class="kpi"><div class="k">Naqd</div><div class="v num">${money(r("cash"))}</div></div>
   <div class="kpi"><div class="k">Karta / Click</div><div class="v num">${money(r("card"))}</div></div>
   <div class="kpi warn"><div class="k">Qarzga berildi</div><div class="v num">${money(r("debt"))}</div></div>
   <div class="kpi"><div class="k">Qarzdan qaytdi</div><div class="v num">${money(p.reduce((P, F) => P + num(F.amount), 0))}</div></div>
  </div>
  <div class="kpis">
   <div class="kpi warn"><div class="k">Mijozlar qarzi (hozir)</div><div class="v num">${money(y)}</div></div>
   ${
     isOwner()
       ? `<div class="kpi warn"><div class="k">Mening qarzim (hozir)</div><div class="v num">${money(S)}</div></div>
   <div class="kpi"><div class="k">Ombordagi tovar qiymati</div><div class="v num">${money(x)}</div></div>`
       : ""
   }
  </div>
  ${xRepExtra(n, e)}${xSellerPanel(i, n, e)}
  <div class="two">
   <div class="panel"><div class="panel-h"><h2>Sotuvchilar bo'yicha</h2></div><div class="panel-b" style="display:grid;gap:10px">
    ${
      Object.entries(c)
        .map(
          ([P, F]) =>
            `<div><div style="display:flex;justify-content:space-between"><span>${esc(P)}</span><b class="num">${money(F)}</b></div><div class="bar"><i style="width:${s ? Math.round((F / s) * 100) : 0}%"></i></div></div>`,
        )
        .join("") || `<div class="muted">Bu davrda savdo yo'q</div>`
    }
   </div></div>
   <div class="panel"><div class="panel-h"><h2>Eng ko'p sotilganlar</h2></div><div class="panel-b" style="display:grid;gap:10px">
    ${h.map(([P, F]) => `<div><div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(P)} <span class="muted num">\xD7 ${money(F.q)}</span></span><b class="num">${money(F.s)}</b></div><div class="bar"><i style="width:${Math.round((F.s / f) * 100)}%"></i></div></div>`).join("") || `<div class="muted">Bu davrda savdo yo'q</div>`}
   </div></div>
  </div>
  <div class="panel tbl-wrap" style="margin-top:14px"><div class="panel-h"><h2>Cheklar</h2></div><table class="t"><thead><tr><th>\u2116</th><th>Vaqt</th><th>Sotuvchi</th><th>Mijoz</th><th class="r">Summa</th><th class="r">Qarz</th><th></th></tr></thead><tbody>
   ${i.map((P) => `<tr><td class="num">${P.no || ""}</td><td class="num">${fmtDateTime(P.ts)}</td><td>${esc(P.seller || "")}</td><td>${esc(P.clientName || "\u2014")}</td><td class="r num">${money(P.total)}</td><td class="r num">${num(P.debt) ? money(P.debt) : ""}</td><td class="r"><button class="btn sm" data-receipt="${esc(P.id)}">Chek</button></td></tr>`).join("") || `<tr><td colspan="7" class="empty">Bu davrda chek yo'q</td></tr>`}
  </tbody></table></div>`;
} /* ===== Sessiya ===== */
