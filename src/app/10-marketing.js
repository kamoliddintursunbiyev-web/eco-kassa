/* ===== Marketing va tahlil ===== */
/* ---------- Shtrix-kod chizish (EAN-13 / Code128) ---------- */
var xEL = [
    "0001101",
    "0011001",
    "0010011",
    "0111101",
    "0100011",
    "0110001",
    "0101111",
    "0111011",
    "0110111",
    "0001011",
  ],
  xEG = [
    "0100111",
    "0110011",
    "0011011",
    "0100001",
    "0011101",
    "0111001",
    "0000101",
    "0010001",
    "0001001",
    "0010111",
  ],
  xER = [
    "1110010",
    "1100110",
    "1101100",
    "1000010",
    "1011100",
    "1001110",
    "1010000",
    "1000100",
    "1001000",
    "1110100",
  ],
  xEP = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"],
  xC128 =
    "212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232 2331112".split(
      " ",
    );
function xEanCheck(d12) {
  let s = 0;
  for (let i = 0; i < 12; i++) s += +d12[i] * (i % 2 ? 3 : 1);
  return (10 - (s % 10)) % 10;
}
function xEanOk(c) {
  return /^\d{13}$/.test(c) && xEanCheck(c.slice(0, 12)) === +c[12];
}
function xEanBits(c) {
  let p = xEP[+c[0]],
    b = "101";
  for (let i = 1; i < 7; i++) b += (p[i - 1] === "L" ? xEL : xEG)[+c[i]];
  b += "01010";
  for (let i = 7; i < 13; i++) b += xER[+c[i]];
  return b + "101";
}
function xC128Bits(t) {
  t = String(t).replace(/[^\x20-\x7e]/g, "");
  let v = [104],
    sum = 104;
  for (let i = 0; i < t.length; i++) {
    let k = t.charCodeAt(i) - 32;
    v.push(k);
    sum += k * (i + 1);
  }
  v.push(sum % 103, 106);
  return v
    .map((k) =>
      xC128[k]
        .split("")
        .map((w, j) => (j % 2 ? "0" : "1").repeat(+w))
        .join(""),
    )
    .join("");
}
function xBarSvg(code, h) {
  code = String(code || "");
  if (!code) return "";
  let bits = xEanOk(code) ? xEanBits(code) : xC128Bits(code),
    q = 10,
    W = bits.length + q * 2,
    r = "";
  for (let i = 0; i < bits.length;) {
    if (bits[i] === "1") {
      let j = i;
      while (bits[j] === "1") j++;
      r += `<rect x="${i + q}" y="0" width="${j - i}" height="${h || 50}"/>`;
      i = j;
    } else i++;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${h || 50}" preserveAspectRatio="none" style="width:100%;height:100%;display:block" shape-rendering="crispEdges"><rect width="${W}" height="${h || 50}" fill="#fff"/><g fill="#000">${r}</g></svg>`;
}
function xNewEan(prefix) {
  let used = new Set();
  activeProducts().forEach((p) => bcs(p).forEach((c) => used.add(c)));
  Object.values(state.certs || {}).forEach((c) => used.add(c.code));
  for (let k = 0; k < 50; k++) {
    let b = (prefix || "200") + String(Math.floor(Math.random() * 1e9)).padStart(9, "0"),
      c = b + xEanCheck(b);
    if (!used.has(c)) return c;
  }
  return "";
}

/* ---------- Aksiyalar ---------- */
var xDays = ["Yak", "Dush", "Sesh", "Chor", "Pay", "Jum", "Shan"];
function xPromos() {
  return (state.settings || {}).promos || [];
}
function xPromoActive(p, now) {
  now = now || new Date();
  if (!p || !p.on) return !1;
  let d = fmtDay(now.getTime());
  if (p.from && d < p.from) return !1;
  if (p.to && d > p.to) return !1;
  if (p.days && p.days.length && !p.days.includes(now.getDay())) return !1;
  return !0;
}
function xPromoIn(p, pid) {
  let pr = state.products[pid];
  if (!pr) return !1;
  if (p.scope === "all") return !0;
  if (p.scope === "cat") return (pr.cat || "") === p.cat;
  return (p.pids || []).includes(pid);
}
function xBdayNear(cl) {
  if (!cl || !cl.bday) return !1;
  let r = num((state.settings || {}).bdayRange ?? 3),
    t = new Date();
  t.setHours(0, 0, 0, 0);
  let [, m, d] = cl.bday.split("-").map(Number);
  if (!m || !d) return !1;
  for (let y of [t.getFullYear() - 1, t.getFullYear(), t.getFullYear() + 1]) {
    let b = new Date(y, m - 1, d);
    if (Math.abs((b - t) / 864e5) <= r) return !0;
  }
  return !1;
}
function xPromo(cart) {
  let out = {
    amt: 0,
    list: [],
  };
  if (!cart || !cart.length) return out;
  let ps = xPromos().filter((p) => xPromoActive(p)),
    av = {},
    pr = {},
    agg = {};
  cart.forEach((l) => {
    av[l.pid] = (av[l.pid] || 0) + num(l.qty);
    pr[l.pid] = num(l.price);
  });
  let add = (nm, v) => {
    v = Math.round(v);
    if (v > 0) {
      agg[nm] = (agg[nm] || 0) + v;
    }
  };
  ps.filter((p) => p.type === "set" && (p.pids || []).length > 1).forEach((p) => {
    let k = Math.min(...p.pids.map((id) => Math.floor(av[id] || 0)));
    if (k <= 0) return;
    let full = p.pids.reduce((s, id) => s + (pr[id] || 0), 0) * k,
      d = full - num(p.price) * k;
    if (d > 0) {
      add(p.name, d);
      p.pids.forEach((id) => (av[id] -= k));
    }
  });
  let cl = state.cartClient ? state.clients[state.cartClient] : null,
    bp = num((state.settings || {}).bdayPct),
    bd = bp > 0 && xBdayNear(cl),
    of = xOffer(cl);
  Object.keys(av).forEach((pid) => {
    let a = av[pid],
      price = pr[pid] || 0;
    if (a <= 0) return;
    let best = 0,
      bn = "";
    ps.forEach((p) => {
      if (!xPromoIn(p, pid)) return;
      let d =
        p.type === "pct"
          ? (a * price * Math.min(100, num(p.pct))) / 100
          : p.type === "nx" && num(p.n) > 0
            ? Math.floor(a / (num(p.n) + 1)) * price
            : 0;
      d > best && ((best = d), (bn = p.name));
    });
    if (bd) {
      let d = (a * price * bp) / 100;
      d > best && ((best = d), (bn = "\u{1F382} Tug'ilgan kun " + bp + "%"));
    }
    if (of) {
      let d = (a * price * num(of.pct)) / 100;
      d > best && ((best = d), (bn = xOfferTag + " " + num(of.pct) + "%"));
    }
    best > 0 && add(bn, best);
  });
  out.list = Object.entries(agg).map(([name, amt]) => ({
    name,
    amt,
  }));
  out.amt = out.list.reduce((s, x) => s + x.amt, 0);
  return out;
}
function xPromoCartHtml(t) {
  let p = t && t.promo;
  if (!p || !p.list.length) return "";
  return p.list
    .map(
      (x) =>
        `<div class="r"><span style="color:var(--ok);font-weight:600">\u{1F381} ${esc(x.name)}</span><span class="num" style="color:var(--ok)">−${money(x.amt)}</span></div>`,
    )
    .join("");
}
function xPromoDesc(p) {
  let w =
      p.type === "pct"
        ? `${num(p.pct)}% chegirma`
        : p.type === "nx"
          ? `${num(p.n)} ta olsa, ${num(p.n) + 1}-si sovg'a`
          : `To'plam: ${money(p.price)} so'm`,
    s =
      p.type === "set"
        ? (p.pids || []).map((id) => (state.products[id] || {}).name || "?").join(" + ")
        : p.scope === "all"
          ? "hamma tovarlar"
          : p.scope === "cat"
            ? `\xAB${p.cat}\xBB toifasi`
            : `${(p.pids || []).length} ta tovar`,
    d = [
      p.from || p.to
        ? `${p.from ? p.from.split("-").reverse().join(".") : "…"} — ${p.to ? p.to.split("-").reverse().join(".") : "…"}`
        : "muddatsiz",
      p.days && p.days.length ? p.days.map((i) => xDays[i]).join(", ") : "",
    ]
      .filter(Boolean)
      .join(" \xB7 ");
  return `${w} \xB7 ${s} \xB7 ${d}`;
}
function xPromoEdit(i, preset) {
  let p =
    i >= 0
      ? JSON.parse(JSON.stringify(xPromos()[i]))
      : Object.assign(
          {
            id: newId(),
            name: "",
            type: "pct",
            pct: 10,
            n: 2,
            price: 0,
            scope: "pids",
            cat: "",
            pids: [],
            from: "",
            to: "",
            days: [],
            on: !0,
          },
          preset || {},
        );
  state._pe = {
    i,
    p,
  };
  xPromoDraw();
}
function xPromoDraw() {
  let { p } = state._pe,
    cats = [
      ...new Set(
        activeProducts()
          .map((x) => x.cat || "")
          .filter(Boolean),
      ),
    ].sort(),
    qq = (state._peQ || "").toLowerCase(),
    plist = activeProducts()
      .filter((x) => !qq || (x.name || "").toLowerCase().includes(qq) || bcs(x).some((b) => b.includes(qq)))
      .slice(0, 60),
    showP = p.type === "set" || p.scope === "pids";
  openModal(
    state._pe.i >= 0 ? "Aksiyani tahrirlash" : "Yangi aksiya",
    `<div class="fg">
  <label class="l" for="peName" style="grid-column:1/-1">Nomi (chekda va kassada ko'rinadi)<input id="peName" class="f" value="${esc(p.name)}" placeholder="Masalan: Kuzgi chegirma"></label>
  <label class="l" for="peType">Turi<select id="peType" class="f"><option value="pct" ${p.type === "pct" ? "selected" : ""}>Foizli chegirma</option><option value="nx" ${p.type === "nx" ? "selected" : ""}>N ta olsa, bittasi sovg'a (2+1)</option><option value="set" ${p.type === "set" ? "selected" : ""}>To'plam (set) narxi</option></select></label>
  ${p.type === "pct" ? `<label class="l" for="pePct">Chegirma (%)<input id="pePct" class="f num" value="${num(p.pct)}" inputmode="decimal"></label>` : p.type === "nx" ? `<label class="l" for="peN">Nechta olsa (2 bo'lsa — 3-si sovg'a)<input id="peN" class="f num" value="${num(p.n)}" inputmode="numeric"></label>` : `<label class="l" for="pePrice">To'plam narxi (so'm)<input id="pePrice" class="f num" value="${num(p.price) || ""}" inputmode="numeric"></label>`}
  ${p.type !== "set" ? `<label class="l" for="peScope">Qaysi tovarlarga<select id="peScope" class="f"><option value="all" ${p.scope === "all" ? "selected" : ""}>Hamma tovarlar</option><option value="cat" ${p.scope === "cat" ? "selected" : ""}>Bitta toifa</option><option value="pids" ${p.scope === "pids" ? "selected" : ""}>Tanlangan tovarlar</option></select></label>` : ""}
  ${p.type !== "set" && p.scope === "cat" ? `<label class="l" for="peCat">Toifa<select id="peCat" class="f">${cats.map((c) => `<option ${c === p.cat ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>` : ""}
  <label class="l" for="peFrom">Boshlanishi<input id="peFrom" type="date" class="f" value="${esc(p.from)}"></label>
  <label class="l" for="peTo">Tugashi<input id="peTo" type="date" class="f" value="${esc(p.to)}"></label>
  <div style="grid-column:1/-1"><div class="l">Hafta kunlari (hech biri belgilanmasa — har kuni)</div><div class="chips" style="margin-top:6px">${xDays.map((d, i) => `<button type="button" data-peday="${i}" aria-pressed="${(p.days || []).includes(i)}">${d}</button>`).join("")}</div></div>
 </div>
 ${
   showP
     ? `<div style="margin-top:12px"><div class="l">${p.type === "set" ? "To'plamga kiradigan tovarlar (har biridan 1 dona)" : "Tovarlar"} \xB7 tanlandi: <b>${(p.pids || []).length}</b></div>
 ${(p.pids || []).length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${p.pids.map((id) => `<span class="pill">${esc((state.products[id] || {}).name || "?")} <button type="button" class="btn sm" style="padding:0 6px;min-height:0" data-pepid="${esc(id)}">\xD7</button></span>`).join("")}</div>` : ""}
 <input id="peQ" class="f" placeholder="Tovar qidirish yoki skanerlash…" value="${esc(state._peQ || "")}" autocomplete="off">
 <div class="tbl-wrap" style="max-height:30vh;margin-top:6px"><table class="t"><tbody>${plist.map((x) => `<tr class="click" data-pepid="${esc(x.id)}"><td>${(p.pids || []).includes(x.id) ? "✅" : "⬜"} ${esc(x.name)}</td><td class="r num">${money(x.price)}</td></tr>`).join("")}</tbody></table></div></div>`
     : ""
 }
 ${p.type === "set" && (p.pids || []).length ? `<div class="note" style="margin-top:8px">Alohida narxi: <b>${money(p.pids.reduce((s, id) => s + num((state.products[id] || {}).price), 0))}</b> so'm → to'plam: <b>${money(p.price)}</b> so'm</div>` : ""}`,
    `${state._pe.i >= 0 ? '<button class="btn danger" data-x="pedel">O\'chirish</button><span class="spacer"></span>' : ""}<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-x="pesave">Saqlash</button>`,
  );
  let qf = qsel("#peQ");
  qf && state._peFocus && (qf.focus(), qf.setSelectionRange(qf.value.length, qf.value.length));
}
function xPeRead() {
  let p = state._pe.p,
    v = (id) => (qsel("#" + id) || {}).value;
  v("peName") != null && (p.name = v("peName").trim());
  v("peType") && (p.type = v("peType"));
  v("pePct") != null && (p.pct = num(v("pePct")));
  v("peN") != null && (p.n = num(v("peN")));
  v("pePrice") != null && (p.price = num(v("pePrice")));
  v("peScope") && (p.scope = v("peScope"));
  v("peCat") != null && (p.cat = v("peCat"));
  p.from = v("peFrom") || "";
  p.to = v("peTo") || "";
}
async function xPromoSave() {
  xPeRead();
  let { i, p } = state._pe;
  if (!p.name) {
    toast("Aksiya nomini yozing");
    return;
  }
  if (p.type === "set" && (p.pids || []).length < 2) {
    toast("To'plamga kamida 2 ta tovar tanlang");
    return;
  }
  if (p.type === "set" && !num(p.price)) {
    toast("To'plam narxini yozing");
    return;
  }
  if (p.type !== "set" && p.scope === "pids" && !(p.pids || []).length) {
    toast("Tovarlarni tanlang");
    return;
  }
  let l = xPromos().slice();
  i >= 0 ? (l[i] = p) : l.push(p);
  state.settings.promos = l;
  await dbUpdate("meta", "settings", {
    promos: l,
  });
  state._pe = null;
  state._peQ = "";
  closeModal();
  toast("Aksiya saqlandi");
  render();
}

/* ---------- Sovg'a sertifikati ---------- */
function xCertAmt() {
  let c = state.pay && state.pay.cert && (state.certs || {})[state.pay.cert];
  return c ? Math.max(0, num(c.balance)) : 0;
}
function xCertFind(code) {
  code = String(code || "").trim();
  return Object.values(state.certs || {}).find((c) => c.code === code);
}
function xCertApply(code, quiet) {
  let c = xCertFind(code);
  if (!c) {
    quiet || toast("Bunday sertifikat topilmadi");
    return !1;
  }
  if (num(c.balance) <= 0) {
    toast("Sertifikat ishlatib bo'lingan");
    return !0;
  }
  if (c.until && fmtDay(Date.now()) > c.until) {
    toast("Sertifikat muddati o'tgan");
    return !0;
  }
  state.pay = Object.assign({}, state.pay, {
    cert: c.id,
  });
  closeModal();
  toast(`Sertifikat qo'shildi \xB7 ${money(c.balance)} so'm`);
  render();
  return !0;
}
function xCertScan(code) {
  return /^\d{13}$/.test(String(code)) && !!xCertFind(code) && xCertApply(code, !0);
}
function xCertPayHtml(t) {
  let c = state.pay && state.pay.cert && (state.certs || {})[state.pay.cert];
  if (c)
    return `<div style="grid-column:1/-1;display:flex;gap:8px;align-items:center" class="note">\u{1F39F} Sertifikat <b class="num">${esc(c.code)}</b>: −${money(t.cert)} <span class="muted">(bor: ${money(c.balance)})</span><span class="spacer"></span><button class="btn sm" data-x="certoff">Olib tashlash</button></div>`;
  return state.cart && state.cart.length
    ? '<button class="btn sm" data-x="certpay" style="grid-column:1/-1">\u{1F39F} Sovg\'a sertifikati bilan to\'lash</button>'
    : "";
}
async function xAfterSale(r, id) {
  if (num(r.cert) > 0 && r.certId) {
    await dbUpdate("certs", r.certId, {
      balance: incBy(-num(r.cert)),
      lastUse: Date.now(),
    });
    await dbSet("certUses", newId(), {
      certId: r.certId,
      saleId: id,
      saleNo: r.no,
      amount: num(r.cert),
      ts: Date.now(),
      seller: state.seller || "",
    });
  }
  r.clientId &&
    (await dbUpdate("clients", r.clientId, {
      lastTs: r.ts,
      spent: incBy(num(r.total)),
      ...((r.promos || []).some((p) => String(p.name || "").startsWith(xOfferTag))
        ? {
            offer: null,
          }
        : {}),
    }));
}
function xCertSell() {
  openModal(
    "Sovg'a sertifikati sotish",
    `<div class="fg">
  <label class="l" for="ceAmt">Summa (so'm)<input id="ceAmt" class="f num" inputmode="numeric" placeholder="100 000"></label>
  <label class="l" for="cePay">To'lov<select id="cePay" class="f"><option value="cash">Naqd</option><option value="card">Karta / Click</option></select></label>
  <label class="l" for="ceWho">Kim uchun (ixtiyoriy)<input id="ceWho" class="f" placeholder="Ism"></label>
  <label class="l" for="ceUntil">Amal qilish muddati<input id="ceUntil" type="date" class="f" value="${fmtDay(Date.now() + 365 * 864e5)}"></label>
 </div><div class="chips" style="margin-top:10px">${[50000, 100000, 200000, 300000, 500000].map((v) => `<button type="button" data-ceamt="${v}">${money(v)}</button>`).join("")}</div>`,
    '<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-x="cedo">Sotish va chop etish</button>',
  );
}
async function xCertDo(btn) {
  let a = num((qsel("#ceAmt") || {}).value);
  if (a <= 0) {
    toast("Summani yozing");
    return;
  }
  let code = xNewEan("290");
  if (!code) {
    toast("Kod yaratib bo'lmadi");
    return;
  }
  btn && (btn.disabled = !0);
  let id = newId(),
    c = {
      code,
      amount: a,
      balance: a,
      ts: Date.now(),
      pay: (qsel("#cePay") || {}).value || "cash",
      who: ((qsel("#ceWho") || {}).value || "").trim(),
      until: (qsel("#ceUntil") || {}).value || "",
      seller: state.seller || "",
    };
  await dbSet("certs", id, c);
  state.certs = Object.assign({}, state.certs, {
    [id]: {
      id,
      ...c,
    },
  });
  closeModal();
  toast("Sertifikat sotildi");
  xCertPrint(id);
}
function xCertPrint(id) {
  let c = (state.certs || {})[id];
  if (!c) return;
  let shop = (state.settings || {}).shopName || DEF_SHOP,
    logo = (state.settings || {}).theme && state.settings.theme.logo;
  xPrintHtml(`<style>@page{size:100mm 65mm;margin:0}body{margin:0;font-family:Arial,sans-serif}.c{width:100mm;height:65mm;box-sizing:border-box;padding:5mm 6mm;border:1.5mm solid #2f6b4f;display:flex;flex-direction:column;justify-content:space-between}.t{font-size:13pt;font-weight:700;color:#2f6b4f}.a{font-size:24pt;font-weight:800}.s{font-size:9pt;color:#444}.b{height:13mm}</style>
 <div class="c"><div style="display:flex;justify-content:space-between;align-items:center"><div><div class="t">${esc(shop)}</div><div class="s">SOVG'A SERTIFIKATI</div></div>${logo ? `<img src="${logo}" style="height:14mm">` : ""}</div>
 <div class="a">${money(c.amount)} so'm</div>
 <div class="s">${c.who ? `Kimga: <b>${esc(c.who)}</b> \xB7 ` : ""}${c.until ? "Amal qiladi: " + c.until.split("-").reverse().join(".") + " gacha" : ""}</div>
 <div><div class="b">${xBarSvg(c.code, 40)}</div><div class="s" style="text-align:center;letter-spacing:2px">${esc(c.code)}</div></div></div>`);
}

/* ---------- Chop etish (yorliq, sertifikat) ---------- */
function xPrintHtml(body) {
  let f = document.createElement("iframe");
  f.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(f);
  let d = f.contentWindow.document;
  d.open();
  d.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>Chop etish</title></head><body>${body}</body></html>`,
  );
  d.close();
  setTimeout(() => {
    try {
      f.contentWindow.focus();
      f.contentWindow.print();
    } catch (e) {
      console.error(e);
    }
    setTimeout(() => f.remove(), 60000);
  }, 400);
}
var xLblSizes = {
  "58x40": [58, 40],
  "40x30": [40, 30],
  "30x20": [30, 20],
  A4: [0, 0],
};
function xLabelModal() {
  state._lb = state._lb || {
    items: {},
    size: (state.settings || {}).lblSize || "40x30",
    price: !0,
    name: !0,
  };
  state._lb.kind = state._lb.kind || xLblCfg().kind;
  let L = state._lb,
    lc = xLblCfg(),
    qq = (state._lbQ || "").toLowerCase(),
    list = activeProducts()
      .filter((x) => !qq || (x.name || "").toLowerCase().includes(qq) || bcs(x).some((b) => b.includes(qq)))
      .slice(0, 80),
    sel = Object.entries(L.items).filter(([id, n]) => n > 0 && state.products[id]),
    noBc = activeProducts().filter((p) => !bcs(p).length).length;
  openModal(
    "Yorliq va shtrix-kod chop etish",
    `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
  <label class="l" for="lbSize" style="margin:0">Yorliq o'lchami<select id="lbSize" class="f">${Object.keys(
    xLblSizes,
  )
    .map(
      (k) =>
        `<option value="${k}" ${k === L.size ? "selected" : ""}>${k === "A4" ? "A4 varaq (oddiy printer)" : k.replace("x", "\xD7") + " mm"}</option>`,
    )
    .join("")}</select></label>
  <label class="l" for="lbKind" style="margin:0">Kod turi<select id="lbKind" class="f">${Object.entries(
    xLblKinds,
  )
    .map(([k, v]) => `<option value="${k}" ${k === L.kind ? "selected" : ""}>${v}</option>`)
    .join("")}</select></label>
  <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="lbName" ${L.name ? "checked" : ""}> Nomi</label>
  <label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="lbPrice" ${L.price ? "checked" : ""}> Narxi</label>
  <span class="spacer"></span><button class="btn sm" data-x="lball">Qoldiq bo'yicha hammasi</button></div>
 ${isOwner() && noBc ? `<div class="note" style="margin-top:10px">${noBc} ta tovarda shtrix-kod yo'q. <button class="btn sm" data-x="lbgen">Ularga shtrix-kod yaratish</button></div>` : ""}
 <input id="lbQ" class="f" style="margin-top:10px" placeholder="Tovar qidirish yoki skanerlash…" value="${esc(state._lbQ || "")}" autocomplete="off">
 <div class="tbl-wrap" style="max-height:40vh;margin-top:6px"><table class="t"><thead><tr><th>Tovar</th><th>Shtrix-kod</th><th class="r">Narx</th><th class="r">Nechta yorliq</th></tr></thead><tbody>
 ${list.map((x) => `<tr><td>${esc(x.name)}</td><td class="num muted">${esc(bcs(x)[0] || "—")}</td><td class="r num">${money(x.price)}</td><td class="r"><input class="f num" style="width:64px;text-align:right" data-lbn="${esc(x.id)}" value="${L.items[x.id] || ""}" placeholder="0" inputmode="numeric"></td></tr>`).join("")}
 </tbody></table></div>
 <div class="note" style="margin-top:8px">Tanlandi: <b>${sel.length}</b> xil tovar, <b>${sel.reduce((s, x) => s + num(x[1]), 0)}</b> ta yorliq. ${L.size === "A4" ? "A4 varaqqa oddiy printer orqali chiqadi." : lc.method === "qz" && lc.printer ? `Printer: <b>${esc(lc.printer)}</b> (oynasiz chiqadi).` : `Chop etish oynasi ochiladi. Alohida yorliq printerini ulash: Sozlamalar \u2192 \xABYorliq printeri\xBB.`}</div>`,
    '<button class="btn" data-x="lbclear">Tozalash</button><span class="spacer"></span><button class="btn" data-close="x">Yopish</button><button class="btn primary" data-x="lbprint">\u{1F5A8} Chop etish</button>',
  );
  let qf = qsel("#lbQ");
  qf && state._lbFocus && (qf.focus(), qf.setSelectionRange(qf.value.length, qf.value.length));
}
async function xLabelGen() {
  if (!isOwner()) return;
  let l = activeProducts().filter((p) => !bcs(p).length),
    n = 0;
  for (let p of l) {
    let c = xNewEan("200");
    if (!c) continue;
    p.barcode = c;
    await dbUpdate("products", p.id, {
      barcode: c,
    });
    state._lb.items[p.id] = Math.max(1, Math.ceil(num(p.qty)));
    n++;
  }
  toast(`${n} ta tovarga shtrix-kod berildi \xB7 yorliq soni qoldiq bo'yicha yozildi`);
  xLabelModal();
}

