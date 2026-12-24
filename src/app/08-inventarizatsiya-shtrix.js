/* ===== Inventarizatsiya (qoldiqni sanash) ===== */
function invAll() {
  return Object.values(state.inventory || {});
}
function invOpen() {
  return invAll().find((x) => x.status === "open");
}
function invCnt(s, pid) {
  let v = (s.counts || {})[pid];
  return v == null || v === "" ? null : num(v);
}
function invScope(s) {
  let all = activeProducts();
  return s && s.cat ? all.filter((p) => (p.cat || "") === s.cat) : all;
}
function invRows(s) {
  let sc = invScope(s),
    ids = new Set(sc.map((p) => p.id));
  Object.keys(s.counts || {}).forEach((pid) => {
    if (!ids.has(pid) && invCnt(s, pid) != null && state.products[pid]) {
      sc.push(state.products[pid]);
      ids.add(pid);
    }
  });
  return sc.map((p) => {
    let c = invCnt(s, p.id),
      sys = num(p.qty);
    return {
      p,
      c,
      sys,
      d: c == null ? 0 : c - sys,
    };
  });
}
function invSums(rows) {
  let short = 0,
    over = 0,
    nd = 0;
  rows.forEach((r) => {
    if (r.c == null || !r.d) return;
    nd++;
    let v = r.d * (num(r.p.cost) || num(r.p.price));
    r.d < 0 ? (short += -v) : (over += v);
  });
  return {
    short,
    over,
    nd,
    done: rows.filter((r) => r.c != null).length,
    all: rows.length,
  };
}
function invMonthDone() {
  let d = new Date(),
    m0 = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return invAll().some((x) => x.status === "done" && num(x.finished) >= m0);
}
function invPage() {
  let s = invOpen();
  return s ? invCountPage(s) : invHomePage();
}
function invHomePage() {
  let own = isOwner(),
    st = state.settings || {},
    day = st.invDay == null ? 1 : num(st.invDay),
    hist = invAll()
      .filter((x) => x.status === "done")
      .sort((a, b) => num(b.finished) - num(a.finished)),
    last = hist[0],
    today = new Date().getDate(),
    due = day > 0 && today >= day && !invMonthDone();
  return `<h1 class="page">Inventarizatsiya</h1>
 ${due ? `<div class="note" style="border-left:4px solid var(--warn,#d97706);margin-bottom:12px"><b>Bu oy inventarizatsiya hali qilinmagan.</b> Tovarlarni sanab, qoldiqni tekshirish vaqti keldi.</div>` : ""}
 <div class="panel" style="max-width:720px"><div class="panel-b" style="display:grid;gap:12px">
  <div class="note">Inventarizatsiya — do'kondagi tovarlarni bittalab sanab, dasturdagi qoldiq bilan solishtirish. Sanash paytida skaner yoki telefon kamerasidan foydalanasiz. Oxirida dastur qaysi tovar kam yoki ortiqcha chiqqanini va farq necha so'm ekanini ko'rsatadi.${last ? `<br>Oxirgi inventarizatsiya: <b>${fmtDateTime(last.finished)}</b>` : "<br><b>Hali inventarizatsiya qilinmagan.</b>"}</div>
  ${
    own
      ? `<div><button class="btn primary" data-inv="start" style="padding:12px 18px">\u{1F4CB} Inventarizatsiyani boshlash</button></div>
  <label class="l" for="invDay" style="max-width:340px">Eslatma kuni (bot rahbarga Telegramda eslatadi, soat 10:00)<select id="invDay" class="f">
   <option value="0" ${day === 0 ? "selected" : ""}>Eslatma o'chiq</option>
   ${Array.from(
     {
       length: 28,
     },
     (_, i) => i + 1,
   )
     .map((i) => `<option value="${i}" ${day === i ? "selected" : ""}>Har oyning ${i}-kuni</option>`)
     .join("")}
  </select></label>`
      : `<div class="muted">Inventarizatsiyani do'kon egasi boshlaydi. Boshlangach, shu yerda tovarlarni sanaysiz.</div>`
  }
 </div></div>
 <h2 style="margin-top:18px">O'tgan inventarizatsiyalar</h2>
 <div class="panel"><div class="tbl-wrap"><table class="t"><thead><tr><th>Sana</th><th>Kim</th><th class="r">Sanaldi</th><th class="r">Kam chiqdi</th><th class="r">Ortiqcha</th><th></th></tr></thead><tbody>
 ${hist.map((x) => `<tr><td class="num">${fmtDateTime(x.finished)}</td><td>${esc(x.finishedBy || "")}${x.cat ? ` <span class="pill">${esc(x.cat)}</span>` : ""}</td><td class="r num">${money(x.nCount)} ta</td><td class="r num" style="color:${num(x.short) ? "var(--danger,#dc2626)" : "inherit"}">${num(x.short) ? "−" + money(x.short) : "0"}</td><td class="r num">${num(x.over) ? "+" + money(x.over) : "0"}</td><td class="r"><button class="btn sm" data-invview="${esc(x.id)}">Ko'rish</button></td></tr>`).join("") || `<tr><td colspan="6" class="muted">Hali yo'q</td></tr>`}
 </tbody></table></div></div>`;
}
function invCountPage(s) {
  let own = isOwner(),
    rows = invRows(s),
    sm = invSums(rows),
    f = state.invF || "todo",
    qq = (state.invQ || "").trim().toLowerCase(),
    list = rows.filter((r) =>
      f === "todo" ? r.c == null : f === "diff" ? r.c != null && r.d : f === "done" ? r.c != null : !0,
    );
  qq &&
    (list = list.filter(
      (r) => (r.p.name || "").toLowerCase().includes(qq) || bcs(r.p).some((b) => b.includes(qq)),
    ));
  list.sort((a, b) => (a.p.name || "").localeCompare(b.p.name || ""));
  let pct = sm.all ? Math.round((sm.done / sm.all) * 100) : 0,
    ae = document.activeElement,
    keep =
      ae && ae.dataset && ae.dataset.invq
        ? {
            pid: ae.dataset.invq,
            v: ae.value,
          }
        : null,
    chip = (k, t) => `<button data-invf="${k}" aria-pressed="${f === k}">${t}</button>`;
  return `<h1 class="page">Inventarizatsiya ketmoqda</h1>
 <div class="note" style="margin-bottom:12px">Boshlandi: <b>${fmtDateTime(s.started)}</b> \xB7 ${esc(s.startedBy || "")}${s.cat ? ` \xB7 faqat \xAB${esc(s.cat)}\xBB toifasi` : " \xB7 hamma tovarlar"}. Iloji bo'lsa, sanash paytida sotuv qilmang.</div>
 <div class="kpis">
  <div class="kpi"><div class="k">Sanaldi</div><div class="v num">${sm.done} / ${sm.all}</div><div class="muted" style="font-size:12px">${pct}%</div></div>
  <div class="kpi"><div class="k">Farqi bor</div><div class="v num">${sm.nd} ta</div></div>
  <div class="kpi"><div class="k">Kam chiqdi</div><div class="v num" style="color:${sm.short ? "var(--danger,#dc2626)" : "inherit"}">${sm.short ? "−" : ""}${money(sm.short)}</div></div>
  <div class="kpi"><div class="k">Ortiqcha</div><div class="v num">${sm.over ? "+" : ""}${money(sm.over)}</div></div>
 </div>
 <div class="panel" style="margin-top:12px"><div class="panel-b" style="display:grid;gap:10px">
  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
   <input id="invScan" class="f" style="flex:1;min-width:220px" placeholder="Shtrix-kodni skanerlang yoki nomini yozib Enter bosing" autocomplete="off">
   ${hasCamScanner() ? '<button class="btn" data-inv="cam">\u{1F4F7} Kamera</button>' : ""}
  </div>
  <div class="muted" style="font-size:13px">Har skanerlashda tovar soni 1 taga ko'payadi. Sonni qo'lda ham yozishingiz mumkin.</div>
 </div></div>
 <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:12px 0">
  <div class="chips">${chip("todo", "Sanalmagan")}${chip("done", "Sanalgan")}${chip("diff", "Farqi bor")}${chip("all", "Hammasi")}</div>
  <input id="invQ" class="f" style="max-width:240px" placeholder="Qidirish…" value="${esc(state.invQ || "")}" autocomplete="off">
 </div>
 <div class="panel"><div class="tbl-wrap" style="max-height:60vh"><table class="t"><thead><tr><th>Tovar</th><th class="r">Dasturda</th><th class="r" style="width:150px">Sanaldi</th><th class="r">Farq</th></tr></thead><tbody>
 ${
   list
     .slice(0, 300)
     .map(
       (
         r,
       ) => `<tr><td><b>${esc(r.p.name)}</b>${r.p.barcode ? `<div class="muted num" style="font-size:12px">${esc(r.p.barcode)}</div>` : ""}</td><td class="r num">${money(r.sys)}</td>
  <td class="r"><span style="display:inline-flex;gap:4px;align-items:center"><input id="iq_${esc(r.p.id)}" class="f num" style="width:70px;text-align:right" data-invq="${esc(r.p.id)}" value="${keep && keep.pid === r.p.id ? esc(keep.v) : r.c == null ? "" : r.c}" placeholder="—" inputmode="decimal"><button class="btn sm" data-invplus="${esc(r.p.id)}" aria-label="Bittaga ko'paytirish">+1</button></span></td>
  <td class="r num">${r.c == null ? '<span class="muted">—</span>' : r.d < 0 ? `<span class="pill out">${money(r.d).replace("-", "−")}</span>` : r.d > 0 ? `<span class="pill ok">+${money(r.d)}</span>` : '<span class="pill">✓</span>'}</td></tr>`,
     )
     .join("") ||
   `<tr><td colspan="4" class="muted">${f === "todo" ? "Hammasi sanab bo'lindi ✓" : "Bu ro'yxat bo'sh"}</td></tr>`
 }
 </tbody></table></div>${list.length > 300 ? `<div class="panel-b muted">Birinchi 300 ta ko'rsatildi — qidiruvdan foydalaning.</div>` : ""}</div>
 <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
  ${own ? '<button class="btn primary" data-inv="finish" style="padding:12px 18px">✅ Yakunlash va qoldiqni to\'g\'rilash</button><button class="btn danger" data-inv="cancel">Bekor qilish</button>' : "<span class=\"muted\">Sanab bo'lgach, do'kon egasi \xABYakunlash\xBB tugmasini bosadi.</span>"}
 </div>`;
}
function invFind(t) {
  t = String(t || "").trim();
  if (!t) return null;
  let all = activeProducts(),
    b = all.find((p) => hasBc(p, t));
  if (b) return b;
  let l = t.toLowerCase(),
    m = all.filter((p) => (p.name || "").toLowerCase().includes(l));
  return m.length === 1 ? m[0] : m.find((p) => (p.name || "").toLowerCase() === l) || null;
}
function invAdd(code) {
  let s = invOpen();
  if (!s) {
    toast("Inventarizatsiya boshlanmagan");
    return;
  }
  let p = invFind(code);
  if (!p) {
    toast("Topilmadi: " + code);
    return;
  }
  let n = (invCnt(s, p.id) || 0) + 1;
  s.counts = Object.assign({}, s.counts, {
    [p.id]: n,
  });
  dbUpdate("inventory", s.id, {
    ["counts." + p.id]: incBy(1),
  });
  toast(p.name + " — " + money(n) + " ta");
  render();
}
function invCam() {
  camScan((c) => {
    invAdd(c);
    setTimeout(() => {
      state.tab === "inventar" && invOpen() && invCam();
    }, 700);
  });
}
function invView(id) {
  let x = (state.inventory || {})[id];
  if (!x) return;
  let it = (x.items || [])
    .slice()
    .sort((a, b) => (a.diff === 0) - (b.diff === 0) || num(a.diff) - num(b.diff));
  openModal(
    "Inventarizatsiya \xB7 " + fmtDateTime(x.finished),
    `<div class="note">${esc(x.finishedBy || "")} \xB7 sanaldi: <b>${money(x.nCount)}</b> ta \xB7 kam chiqdi: <b>${money(x.short)}</b> so'm \xB7 ortiqcha: <b>${money(x.over)}</b> so'm${x.zeroed ? ` \xB7 sanalmagan ${money(x.zeroed)} ta tovar 0 qilindi` : ""}</div>
 <div class="tbl-wrap" style="max-height:55vh"><table class="t"><thead><tr><th>Tovar</th><th class="r">Dasturda</th><th class="r">Sanaldi</th><th class="r">Farq</th><th class="r">So'm</th></tr></thead><tbody>
 ${it.map((r) => `<tr><td>${esc(r.name)}</td><td class="r num">${money(r.sys)}</td><td class="r num">${money(r.real)}</td><td class="r num">${r.diff > 0 ? "+" : ""}${r.diff ? money(r.diff).replace("-", "−") : "✓"}</td><td class="r num">${r.diff ? money(r.diff * r.val).replace("-", "−") : ""}</td></tr>`).join("")}
 </tbody></table></div>`,
    `<button class="btn" data-close="x">Yopish</button><button class="btn primary" data-invcsv="${esc(id)}">⬇ Excelga</button>`,
  );
}
function invCsv(id) {
  let x = (state.inventory || {})[id];
  if (!x) return;
  let rows = [
    ["Tovar", "Shtrix-kod", "Dasturda", "Sanaldi", "Farq", "Narx (tannarx)", "Farq so'mda"],
    ...(x.items || []).map((r) => [r.name, r.barcode || "", r.sys, r.real, r.diff, r.val, r.diff * r.val]),
  ];
  downloadFile(
    `inventarizatsiya-${fmtDay(x.finished)}.csv`,
    "﻿" +
      rows.map((r) => r.map((c) => '"' + String(c ?? "").replace(/"/g, '""') + '"').join(";")).join("\r\n"),
    "text/csv",
  );
}
async function invFinish() {
  let s = invOpen();
  if (!s || !isOwner()) return;
  let zero = !!(qsel("#invZero") && qsel("#invZero").checked),
    rows = invRows(s),
    items = [],
    short = 0,
    over = 0,
    nz = 0,
    now = Date.now();
  for (let r of rows) {
    let real = r.c;
    if (real == null) {
      if (!zero) continue;
      real = 0;
      nz++;
    }
    let sys = num(r.p.qty),
      diff = real - sys,
      val = num(r.p.cost) || num(r.p.price);
    items.push({
      pid: r.p.id,
      name: r.p.name || "",
      barcode: r.p.barcode || "",
      sys,
      real,
      diff,
      val,
    });
    if (!diff) continue;
    diff < 0 ? (short += -diff * val) : (over += diff * val);
    await dbUpdate("products", r.p.id, {
      qty: incBy(diff),
    });
    await dbSet("stockLog", newId(), {
      pid: r.p.id,
      name: r.p.name,
      from: sys,
      to: real,
      delta: diff,
      why: "Inventarizatsiya",
      who: state.seller,
      ts: now,
    });
  }
  await dbUpdate("inventory", s.id, {
    status: "done",
    finished: now,
    finishedBy: state.seller,
    items,
    short,
    over,
    nCount: items.length - nz,
    zeroed: nz,
    nDiff: items.filter((i) => i.diff).length,
  });
  closeModal();
  state.invF = "todo";
  state.invQ = "";
  toast("Inventarizatsiya yakunlandi, qoldiqlar to'g'rilandi");
  setTimeout(() => invView(s.id), 300);
}
document.addEventListener("click", (n) => {
  let t = n.target.closest("[data-inv],[data-invf],[data-invplus],[data-invview],[data-invcsv]");
  if (!t) return;
  let d = t.dataset;
  if (d.invf) {
    state.invF = d.invf;
    render();
    return;
  }
  if (d.invplus) {
    let s = invOpen(),
      p = state.products[d.invplus];
    if (s && p) invAdd(p.barcode || p.name);
    return;
  }
  if (d.invview) {
    invView(d.invview);
    return;
  }
  if (d.invcsv) {
    invCsv(d.invcsv);
    return;
  }
  let a = d.inv;
  if (a === "cam") {
    invCam();
    return;
  }
  if (!isOwner()) {
    toast("Faqat do'kon egasi");
    return;
  }
  if (a === "start") {
    if (invOpen()) {
      render();
      return;
    }
    let cats = [
      ...new Set(
        activeProducts()
          .map((p) => p.cat || "")
          .filter(Boolean),
      ),
    ].sort();
    openModal(
      "Inventarizatsiyani boshlash",
      `<label class="l" for="invCat">Qaysi tovarlar sanaladi?<select id="invCat" class="f"><option value="">Hamma tovarlar (${activeProducts().length} ta)</option>${cats.map((c) => `<option value="${esc(c)}">Faqat \xAB${esc(c)}\xBB toifasi (${activeProducts().filter((p) => p.cat === c).length} ta)</option>`).join("")}</select></label>
  <div class="note" style="margin-top:10px">Boshlangach, sotuvchilar ham o'z qurilmasidan sanashga qo'shilishi mumkin. Qoldiq faqat siz \xABYakunlash\xBB bosganingizda o'zgaradi.</div>`,
      '<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-inv="dostart">Boshlash</button>',
    );
    return;
  }
  if (a === "dostart") {
    if (invOpen()) {
      closeModal();
      render();
      return;
    }
    let id = newId(),
      cat = (qsel("#invCat") || {}).value || "";
    state.inventory = Object.assign({}, state.inventory, {
      [id]: {
        id,
        status: "open",
        started: Date.now(),
        startedBy: state.seller,
        cat,
        counts: {},
      },
    });
    dbSet("inventory", id, {
      status: "open",
      started: Date.now(),
      startedBy: state.seller,
      cat,
      counts: {},
      ts: Date.now(),
    });
    state.invF = "todo";
    state.invQ = "";
    closeModal();
    switchTab("inventar");
    return;
  }
  if (a === "finish") {
    let s = invOpen();
    if (!s) return;
    let rows = invRows(s),
      sm = invSums(rows),
      left = sm.all - sm.done;
    openModal(
      "Inventarizatsiyani yakunlash",
      `<div class="note">Sanaldi: <b>${sm.done}</b> ta tovar. Farqi bor: <b>${sm.nd}</b> ta.<br>Kam chiqdi: <b>${money(sm.short)}</b> so'm \xB7 Ortiqcha: <b>${money(sm.over)}</b> so'm <span class="muted">(tannarx bo'yicha)</span></div>
  ${left ? `<div class="note" style="margin-top:10px"><b>${left}</b> ta tovar sanalmadi. Odatda ularning qoldig'i o'zgarmaydi.<label style="display:flex;gap:8px;align-items:center;margin-top:8px"><input type="checkbox" id="invZero"> Sanalmagan tovarlar do'konda yo'q — qoldig'ini 0 qilish</label></div>` : ""}
  <div class="note" style="margin-top:10px">\xABTasdiqlash\xBB bosilgach, dasturdagi qoldiqlar sanalgan songa tenglanadi. Har bir o'zgarish \xABQoldiq tarixi\xBBga \xABInventarizatsiya\xBB deb yoziladi.</div>`,
      '<button class="btn" data-close="x">Ortga</button><button class="btn primary" data-inv="dofinish">Tasdiqlash</button>',
    );
    return;
  }
  if (a === "dofinish") {
    t.disabled = !0;
    invFinish();
    return;
  }
  if (a === "cancel") {
    openModal(
      "Bekor qilish",
      `<div class="note">Sanalgan sonlar saqlanmaydi, qoldiqlar o'zgarmaydi. Bekor qilinsinmi?</div>`,
      '<button class="btn" data-close="x">Yo\'q</button><button class="btn danger" data-inv="docancel">Ha, bekor qilish</button>',
    );
    return;
  }
  if (a === "docancel") {
    let s = invOpen();
    s &&
      ((s.status = "cancelled"),
      dbUpdate("inventory", s.id, {
        status: "cancelled",
        cancelled: Date.now(),
        cancelledBy: state.seller,
      }));
    closeModal();
    render();
    return;
  }
});
document.addEventListener(
  "keydown",
  (n) => {
    if (n.key !== "Enter" || !n.target || n.target.id !== "invScan") return;
    n.preventDefault();
    n.stopPropagation();
    let v = n.target.value.trim();
    n.target.value = "";
    v && invAdd(v);
  },
  !0,
);
document.addEventListener(
  "input",
  (n) => {
    if (n.target && n.target.id === "invQ") {
      state.invQ = n.target.value;
      clearTimeout(state._invT);
      state._invT = setTimeout(() => render(), 300);
    }
  },
  !0,
);
document.addEventListener(
  "change",
  (n) => {
    let t = n.target;
    if (!t) return;
    if (t.id === "invDay") {
      isOwner() &&
        dbUpdate("meta", "settings", {
          invDay: num(t.value),
        });
      toast("Saqlandi");
      return;
    }
    if (t.dataset && t.dataset.invq) {
      let s = invOpen();
      if (!s) return;
      let v = t.value.trim(),
        pid = t.dataset.invq,
        val = v === "" ? null : Math.max(0, num(v));
      s.counts = Object.assign({}, s.counts, {
        [pid]: val,
      });
      dbUpdate("inventory", s.id, {
        ["counts." + pid]: val,
      });
      render();
    }
  },
  !0,
);
/* ===== /Inventarizatsiya ===== */

/* ===== Bir tovarga bir necha shtrix-kod ===== */
function bcs(p) {
  return p
    ? [...new Set([p.barcode, ...(p.barcodes || [])].map((x) => String(x || "").trim()).filter(Boolean))]
    : [];
}
function hasBc(p, c) {
  c = String(c || "").trim();
  return !!c && bcs(p).includes(c);
}
function bcSplit(v) {
  let a = [
    ...new Set(
      String(v || "")
        .split(/[,;\s]+/)
        .map((x) => x.trim())
        .filter(Boolean),
    ),
  ];
  return {
    barcode: a[0] || "",
    barcodes: a.slice(1),
  };
}
function bcMerge(s, r, o) {
  let have = bcs(s),
    nw = bcs(r).filter((c) => !have.includes(c));
  if (!nw.length) return;
  if (!s.barcode) o.barcode = nw.shift();
  if (nw.length) o.barcodes = [...(s.barcodes || []), ...nw];
}
/* @dup-start — bot/dup.js bilan bir xil qoida (tools/test/dup.test.mjs solishtiradi) */
function prodDupOf(codes, exceptId) {
  let want = [...new Set((codes || []).map((c) => String(c || "").trim()).filter(Boolean))];
  for (let c of want) {
    let p = activeProducts().find((x) => x.id !== exceptId && hasBc(x, c));
    if (p) return { code: c, product: p };
  }
  return null;
}
function prodNameKey(s) {
  return String(s || "")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[\u02BB\u02BC'`\u2018\u2019"\u00AB\u00BB]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
function prodNameTwin(name, exceptId) {
  let k = prodNameKey(name);
  if (k.length < 3) return null;
  return activeProducts().find((x) => x.id !== exceptId && prodNameKey(x.name) === k) || null;
}
/* @dup-end */
function mpDupHint() {
  let box = qsel("#mpBarDup"),
    inp = qsel("#mpBar");
  if (!box || !inp) return null;
  let hit = prodDupOf([inp.value], state.mpBarsPid);
  box.innerHTML = hit
    ? `\u26D4 <b>Bu tovar bor:</b> \xAB${esc(hit.product.name)}\xBB \xB7 qoldiq ${money(num(hit.product.qty))} dona \u2014 qayta qo'shilmaydi. Yangi kelganini \xABKirim\xBB qiling. <button type="button" class="btn sm" data-x="mpdupopen" data-pid="${esc(hit.product.id)}">Shu tovarni ochish</button>`
    : "";
  box.hidden = !hit;
  return hit;
}
document.addEventListener("input", (n) => {
  n.target && n.target.id === "mpBar" && mpDupHint();
});
function mpBarsChips() {
  return (
    (state.mpBars || [])
      .map(
        (c, i) =>
          `<span class="pill num" style="display:inline-flex;gap:6px;align-items:center;padding-right:4px">${esc(c)}<button type="button" class="btn sm" style="padding:0 7px;min-height:0" data-mpbardel="${i}" aria-label="O'chirish">\xD7</button></span>`,
      )
      .join("") || '<span class="muted" style="font-size:13px">Hozircha yo\'q</span>'
  );
}
function mpBarsDraw() {
  let b = qsel("#mpBarsBox");
  b && (b.innerHTML = mpBarsChips());
}
function mpBarsFinal() {
  let m = (qsel("#mpBar") || {}).value;
  m = String(m || "").trim();
  return [...new Set((state.mpBars || []).map((x) => String(x).trim()).filter((x) => x && x !== m))];
}
function mpBarAdd(code) {
  code = String(code || "").trim();
  let inp = qsel("#mpBarAdd");
  inp && (inp.value = "");
  if (!code) return;
  let main = String((qsel("#mpBar") || {}).value || "").trim();
  if (!main) {
    let m = qsel("#mpBar");
    m && (m.value = code);
    toast("Asosiy shtrix-kod: " + code);
    return;
  }
  if (code === main || (state.mpBars || []).includes(code)) {
    toast("Bu kod allaqachon qo'shilgan");
    return;
  }
  let other = activeProducts().find((p) => p.id !== state.mpBarsPid && hasBc(p, code));
  if (other) {
    toast(`Bu kod \xAB${other.name}\xBB tovarida bor`);
    return;
  }
  state.mpBars = [...(state.mpBars || []), code];
  mpBarsDraw();
  toast("Qo'shildi: " + code);
  inp && inp.focus();
}
document.addEventListener("click", (n) => {
  let t = n.target.closest("[data-mpbar],[data-mpbardel]");
  if (!t) return;
  if (t.dataset.mpbardel != null) {
    state.mpBars = (state.mpBars || []).filter((_, i) => i !== +t.dataset.mpbardel);
    mpBarsDraw();
    return;
  }
  if (t.dataset.mpbar === "add") {
    mpBarAdd((qsel("#mpBarAdd") || {}).value);
    return;
  }
  if (t.dataset.mpbar === "cam") camScan((c) => mpBarAdd(c));
});
document.addEventListener(
  "keydown",
  (n) => {
    if (n.key !== "Enter" || !n.target || n.target.id !== "mpBarAdd") return;
    n.preventDefault();
    n.stopPropagation();
    mpBarAdd(n.target.value);
  },
  !0,
);
/* ===== /shtrix-kodlar ===== */

