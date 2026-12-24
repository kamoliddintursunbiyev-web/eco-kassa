/* ===== Yorliq printeri (QZ Tray) va avtomatik kod ===== */
// Har bir kompyuterning o'z sozlamasi (printer nomi har kompyuterda boshqa bo'ladi)
function xLblCfg() {
  return Object.assign(
    {
      method: "dialog",
      printer: "",
      dpi: 203,
      kind: "bar",
      rot: 0,
    },
    store.get("eco.lblPrinter", {}),
  );
}
function xLblSet(p) {
  store.set("eco.lblPrinter", Object.assign(xLblCfg(), p));
}
var xLblKinds = {
  bar: "Shtrix-kod",
  qr: "QR kod",
  both: "Shtrix-kod + QR",
};
function xOwnCode(c) {
  return /^2[0-8]\d{11}$/.test(String(c || ""));
}
function xLoadJs(src) {
  state._js = state._js || {};
  return (
    state._js[src] ||
    (state._js[src] = new Promise((ok, no) => {
      let s = document.createElement("script");
      s.src = src;
      s.onload = ok;
      s.onerror = () => {
        delete state._js[src];
        no(new Error("Yuklanmadi: " + src));
      };
      document.head.appendChild(s);
    }))
  );
}

/* --- Yorliqni rasm (canvas) qilib chizish: printerga aniq nuqtama-nuqta chiqadi --- */
function xWrap(x, text, maxW, maxLines) {
  let words = String(text || "")
      .split(/\s+/)
      .filter(Boolean),
    lines = [],
    cur = "";
  for (let w of words) {
    let t = cur ? cur + " " + w : w;
    if (x.measureText(t).width <= maxW || !cur) cur = t;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  cur && lines.push(cur);
  if (lines.length > maxLines) {
    lines = lines.slice(0, maxLines);
    let l = lines[maxLines - 1];
    while (l.length > 1 && x.measureText(l + "…").width > maxW) l = l.slice(0, -1);
    lines[maxLines - 1] = l + "…";
  }
  return lines.map((l) => {
    while (l.length > 1 && x.measureText(l).width > maxW) l = l.slice(0, -1);
    return l;
  });
}
function xDrawBars(x, bits, X, Y, Wd, Hd) {
  let m = Math.max(1, Math.floor(Wd / (bits.length + 8))),
    tot = bits.length * m,
    x0 = Math.round(X + (Wd - tot) / 2);
  for (let i = 0; i < bits.length;) {
    if (bits[i] === "1") {
      let j = i;
      while (bits[j] === "1") j++;
      x.fillRect(x0 + i * m, Math.round(Y), (j - i) * m, Math.round(Hd));
      i = j;
    } else i++;
  }
  return m;
}
function xDrawQr(x, code, X, Y, S) {
  if (typeof qrcode !== "function") return 0;
  let q = qrcode(0, "M");
  q.addData(String(code), /^\d+$/.test(code) ? "Numeric" : "Byte");
  q.make();
  let n = q.getModuleCount(),
    m = Math.max(1, Math.floor(S / (n + 2))),
    sz = n * m,
    x0 = Math.round(X + (S - sz) / 2),
    y0 = Math.round(Y + (S - sz) / 2);
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++) q.isDark(r, c) && x.fillRect(x0 + c * m, y0 + r * m, m, m);
  return sz;
}
function xLblCanvas(p, o) {
  let k = (o.dpi || 203) / 25.4,
    W = Math.round(o.w * k),
    H = Math.round(o.h * k),
    cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  let x = cv.getContext("2d");
  x.fillStyle = "#fff";
  x.fillRect(0, 0, W, H);
  x.fillStyle = "#000";
  x.textBaseline = "top";
  let code = bcs(p)[0] || "",
    kind = code ? o.kind || "bar" : "none",
    pad = Math.round(1.2 * k),
    L = pad,
    R = W - pad,
    T = pad,
    B = H - pad,
    font = (px, b) => (x.font = `${b ? "bold " : ""}${Math.round(px)}px Arial, sans-serif`),
    isEan = code && xEanOk(code),
    bits = code ? (isEan ? xEanBits(code) : xC128Bits(code)) : "";
  let botH = 0;
  if (kind === "both") {
    botH = Math.round((B - T) * 0.36);
    let S = Math.min(B - T - botH - pad, Math.round((R - L) * 0.4));
    xDrawQr(x, code, L, T, S);
    L += S + pad;
  }
  if (kind === "qr") {
    let S = Math.min(B - T, Math.round((R - L) * 0.48));
    xDrawQr(x, code, L, T + (B - T - S) / 2, S);
    L += S + pad;
  }
  let cw = R - L,
    nameFs = Math.max(14, H * 0.105),
    priceFs = Math.max(18, H * 0.17),
    codeFs = Math.max(12, H * 0.075),
    y = T;
  if (o.name) {
    font(nameFs, 1);
    let ls = xWrap(x, p.name, cw, kind === "qr" ? 3 : 2);
    ls.forEach((l) => {
      x.fillText(l, L, y);
      y += nameFs * 1.12;
    });
  }
  if (o.price) {
    let pr = money(p.price),
      fit = (f) => {
        font(f, 1);
        let a = x.measureText(pr + " ").width;
        font(f * 0.5, 1);
        return a + x.measureText("so'm").width;
      };
    while (fit(priceFs) > cw && priceFs > 10) priceFs *= 0.94;
    let som = fit(priceFs) <= cw;
    font(priceFs, 1);
    x.fillText(pr, L, y);
    if (som) {
      let pw = x.measureText(pr + " ").width;
      font(priceFs * 0.5, 1);
      x.fillText("so'm", L + pw, y + priceFs * 0.42);
    }
    y += priceFs * 1.1;
  }
  if (kind === "none") {
    font(codeFs);
    x.fillText(o.shop || "", L, B - codeFs);
    return cv;
  }
  font(codeFs);
  let cy = B - codeFs;
  if (kind === "qr") {
    x.textAlign = "left";
    x.fillText(code, L, cy);
    return cv;
  }
  if (kind === "both") {
    let X0 = pad,
      Wf = W - 2 * pad,
      by = B - botH;
    xDrawBars(x, bits, X0, by, Wf, botH - codeFs - Math.round(0.3 * k));
    x.textAlign = "center";
    x.fillText(code, X0 + Wf / 2, cy);
    x.textAlign = "left";
    return cv;
  }
  let bh = cy - y - Math.round(0.6 * k);
  if (bh < (6 * k) / 2) bh = Math.max(10, cy - y - 2);
  xDrawBars(x, bits, L, y, cw, bh);
  x.textAlign = "center";
  x.fillText(code, L + cw / 2, cy);
  x.textAlign = "left";
  return cv;
}
async function xLblImages(sel, L) {
  if (L.kind && L.kind !== "bar") {
    try {
      await xLoadJs("qrcode.js");
    } catch (e) {
      toast("QR kutubxonasi yuklanmadi — internetni tekshiring");
      throw e;
    }
  }
  let a4 = L.size === "A4",
    [w, h] = a4 ? [48, 30] : xLblSizes[L.size] || [40, 30],
    c = xLblCfg(),
    shop = (state.settings || {}).shopName || "";
  return sel.map(([id, n]) => {
    let p = state.products[id];
    return {
      p,
      n: Math.min(500, Math.max(1, Math.round(num(n)))),
      w,
      h,
      url: xLblCanvas(p, {
        w,
        h,
        dpi: a4 ? 300 : c.dpi,
        kind: L.kind,
        name: L.name,
        price: L.price,
        shop,
      }).toDataURL("image/png"),
    };
  });
}

/* --- Chop etish: alohida printer (QZ Tray) yoki oddiy oyna --- */
async function xLabelPrint() {
  let L = state._lb,
    sel = Object.entries(L.items).filter(([id, n]) => num(n) > 0 && state.products[id]);
  if (!sel.length) {
    toast("Yorliq sonini yozing");
    return;
  }
  L.kind = L.kind || xLblCfg().kind;
  let imgs;
  try {
    imgs = await xLblImages(sel, L);
  } catch (e) {
    console.error(e);
    return;
  }
  let c = xLblCfg(),
    a4 = L.size === "A4";
  if (c.method === "qz" && !a4) {
    if (!c.printer) {
      toast("Avval Sozlamalar → «Yorliq printeri» bo'limida printerni tanlang");
      return;
    }
    let btn = qsel('[data-x="lbprint"]');
    btn && ((btn.disabled = !0), (btn.textContent = "Chop etilmoqda…"));
    try {
      let qz = await xQz(),
        tot = 0;
      for (let im of imgs) {
        let cfg = qz.configs.create(c.printer, {
          size: {
            width: im.w,
            height: im.h,
          },
          units: "mm",
          margins: 0,
          copies: im.n,
          colorType: "blackwhite",
          density: c.dpi / 25.4,
          interpolation: "nearest-neighbor",
          scaleContent: !0,
          rotation: +c.rot || 0,
        });
        await qz.print(cfg, [
          {
            type: "pixel",
            format: "image",
            flavor: "base64",
            data: im.url.split(",")[1],
          },
        ]);
        tot += im.n;
      }
      toast(`${tot} ta yorliq «${c.printer}» printeriga yuborildi`);
    } catch (e) {
      console.error(e);
      toast(xQzErr(e));
    }
    btn && ((btn.disabled = !1), (btn.textContent = "\u{1F5A8} Chop etish"));
    return;
  }
  let W = imgs[0].w,
    H = imgs[0].h,
    size = xLblSizes[L.size] || [40, 30];
  xPrintHtml(`<style>@page{${a4 ? "size:A4;margin:8mm" : `size:${size[0]}mm ${size[1]}mm;margin:0`}}body{margin:0}${a4 ? ".wrap{display:flex;flex-wrap:wrap;gap:2mm}" : ""}
 img{width:${W}mm;height:${H}mm;display:block;image-rendering:pixelated;${a4 ? "outline:0.2mm dashed #bbb;" : "page-break-after:always;"}}</style>
 <div class="wrap">${imgs.map((im) => Array(im.n).fill(`<img src="${im.url}">`).join("")).join("")}</div>`);
}

/* --- QZ Tray bilan ulanish --- */
function xQzErr(e) {
  let m = String((e && e.message) || e || "");
  if (/Unable to establish|websocket|connect/i.test(m))
    return "QZ Tray ishlamayapti. Kompyuterda QZ Tray dasturini oching (soat yonidagi yashil belgi).";
  if (/Request blocked|rejected|denied/i.test(m)) return "QZ Tray ruxsat bermadi — oynada «Allow» ni bosing.";
  if (/printer/i.test(m)) return "Printer topilmadi: " + m;
  return "Chop etishda xato: " + m;
}
async function xQz() {
  await xLoadJs("qz-tray.js");
  let qz = window.qz;
  if (!state._qzInit) {
    qz.api.setPromiseType((r) => new Promise(r));
    qz.security.setSignatureAlgorithm("SHA512");
    qz.security.setCertificatePromise((res) => {
      xQzCert()
        .then((c) => res((c && c.pem) || undefined))
        .catch(() => res());
    });
    qz.security.setSignaturePromise((toSign) => (res) => {
      xQzCert()
        .then(async (c) => {
          if (!c || !c.key) return res();
          let s = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", c.key, new TextEncoder().encode(toSign));
          res(xB64(s));
        })
        .catch(() => res());
    });
    state._qzInit = 1;
  }
  if (!qz.websocket.isActive())
    await qz.websocket.connect({
      retries: 2,
      delay: 1,
    });
  return qz;
}
async function xQzPrinters() {
  let qz = await xQz(),
    l = await qz.printers.find();
  return Array.isArray(l) ? l : [l];
}

/* --- Bir martalik ruxsat sertifikati: kalit shu kompyuterda yaratiladi va tashqariga chiqmaydi --- */
function xB64(buf) {
  let b = new Uint8Array(buf),
    s = "";
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s);
}
function xIdb() {
  return new Promise((ok, no) => {
    let r = indexedDB.open("eco-qz", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("k");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function xIdbGet(k) {
  let d = await xIdb();
  return new Promise((ok, no) => {
    let r = d.transaction("k").objectStore("k").get(k);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
}
async function xIdbPut(k, v) {
  let d = await xIdb();
  return new Promise((ok, no) => {
    let t = d.transaction("k", "readwrite");
    t.objectStore("k").put(v, k);
    t.oncomplete = () => ok();
    t.onerror = () => no(t.error);
  });
}
async function xQzCert(make) {
  if (state._qzCert) return state._qzCert;
  let c = await xIdbGet("cert").catch(() => null);
  if (!c && make) {
    c = await xMakeCert();
    await xIdbPut("cert", c);
  }
  return c && (state._qzCert = c);
}
var xDer = {
  tl(t, b) {
    let n = b.length,
      l;
    if (n < 128) l = [n];
    else {
      l = [];
      while (n) {
        l.unshift(n & 255);
        n >>= 8;
      }
      l.unshift(0x80 | l.length);
    }
    return [t, ...l, ...b];
  },
  seq(...a) {
    return xDer.tl(0x30, a.flat());
  },
  set(...a) {
    return xDer.tl(0x31, a.flat());
  },
  int(b) {
    b = [...b];
    while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b.shift();
    if (b[0] & 0x80) b.unshift(0);
    return xDer.tl(2, b);
  },
  oid(s) {
    let p = s.split(".").map(Number),
      o = [40 * p[0] + p[1]];
    for (let v of p.slice(2)) {
      let t = [v & 127];
      v = Math.floor(v / 128);
      while (v) {
        t.unshift((v & 127) | 128);
        v = Math.floor(v / 128);
      }
      o.push(...t);
    }
    return xDer.tl(6, o);
  },
  utf8(s) {
    return xDer.tl(0x0c, [...new TextEncoder().encode(s)]);
  },
  time(d) {
    let z = (n) => String(n).padStart(2, "0"),
      s =
        z(d.getUTCFullYear() % 100) +
        z(d.getUTCMonth() + 1) +
        z(d.getUTCDate()) +
        z(d.getUTCHours()) +
        z(d.getUTCMinutes()) +
        z(d.getUTCSeconds()) +
        "Z";
    return xDer.tl(
      0x17,
      [...s].map((c) => c.charCodeAt(0)),
    );
  },
  oct(b) {
    return xDer.tl(4, b);
  },
  bit(b) {
    return xDer.tl(3, [0, ...b]);
  },
};
async function xMakeCert() {
  let D = xDer,
    kp = await crypto.subtle.generateKey(
      {
        name: "RSASSA-PKCS1-v1_5",
        modulusLength: 2048,
        publicExponent: new Uint8Array([1, 0, 1]),
        hash: "SHA-512",
      },
      !1,
      ["sign", "verify"],
    ),
    spki = [...new Uint8Array(await crypto.subtle.exportKey("spki", kp.publicKey))],
    shop = ((state.settings || {}).shopName || DEF_SHOP).slice(0, 60),
    name = D.seq(
      D.set(D.seq(D.oid("2.5.4.3"), D.utf8("Eco Kassa"))),
      D.set(D.seq(D.oid("2.5.4.10"), D.utf8(shop))),
      D.set(D.seq(D.oid("2.5.4.11"), D.utf8("kamoliddintursunbiyev-web.github.io"))),
    ),
    alg = D.seq(D.oid("1.2.840.113549.1.1.13"), [5, 0]),
    ser = [...crypto.getRandomValues(new Uint8Array(16))];
  ser[0] &= 0x7f;
  ser[0] |= 1;
  let now = new Date(),
    from = new Date(now.getTime() - 864e5),
    to = new Date(now.getTime() + 20 * 365 * 864e5),
    ext = D.tl(
      0xa3,
      D.seq(
        D.seq(D.oid("2.5.29.19"), [1, 1, 0xff], D.oct(D.seq([1, 1, 0xff]))),
        D.seq(D.oid("2.5.29.15"), [1, 1, 0xff], D.oct([3, 2, 1, 0x86])),
      ),
    ),
    tbs = D.seq(
      D.tl(0xa0, D.int([2])),
      D.int(ser),
      alg,
      name,
      D.seq(D.time(from), D.time(to)),
      name,
      spki,
      ext,
    ),
    sig = [
      ...new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", kp.privateKey, new Uint8Array(tbs))),
    ],
    der = D.seq(tbs, alg, D.bit(sig)),
    b64 = xB64(new Uint8Array(der));
  return {
    key: kp.privateKey,
    pem: "-----BEGIN CERTIFICATE-----\n" + b64.match(/.{1,64}/g).join("\n") + "\n-----END CERTIFICATE-----\n",
    ts: Date.now(),
  };
}
async function xQzCertDownload() {
  try {
    let c = await xQzCert(!0);
    let a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([c.pem], {
        type: "application/x-x509-ca-cert",
      }),
    );
    a.download = "override.crt";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      URL.revokeObjectURL(a.href);
      a.remove();
    }, 1000);
    if (window.qz && qz.websocket.isActive()) await qz.websocket.disconnect().catch(() => {});
    toast("override.crt yuklab olindi");
  } catch (e) {
    console.error(e);
    toast("Faylni yaratib bo'lmadi: " + (e.message || e));
  }
}

/* ===== Chek printeri (QZ Tray orqali tanlab ulash) — yangi ===== */
function xRcpCfg() {
  return Object.assign(
    {
      method: "dialog",
      printer: "",
    },
    store.get("eco.rcpPrinter", {}),
  );
}
function xRcpSet(p) {
  store.set("eco.rcpPrinter", Object.assign(xRcpCfg(), p));
}
function xRcpHtml(n) {
  let e = state.settings.paper === "58";
  return `<!doctype html><html><head><meta charset="utf-8"><style>@page{margin:0}body{margin:0;font-family:"Courier New",monospace;font-size:${e ? "9px" : "12px"};font-weight:600;width:${e ? "48mm" : "72mm"}}pre{white-space:pre-wrap;margin:0;font-family:inherit}</style></head><body><pre>${esc(receiptText(n))}</pre></body></html>`;
}
async function xRcpQzPrint(n) {
  let c = xRcpCfg(),
    e = state.settings.paper === "58",
    qz = await xQz(),
    lines = String(receiptText(n)).split("\n").length,
    cfg = qz.configs.create(c.printer, {
      size: {
        width: e ? 48 : 72,
        height: Math.ceil(lines * (e ? 3.6 : 4.8)) + 12,
      },
      units: "mm",
      margins: 0,
      scaleContent: !0,
      colorType: "blackwhite",
    });
  await qz.print(cfg, [
    {
      type: "pixel",
      format: "html",
      flavor: "plain",
      data: xRcpHtml(n),
    },
  ]);
}
function dv(n) {
  let c = xRcpCfg();
  if (c.method === "qz" && c.printer) {
    xRcpQzPrint(n)
      .then(() => toast("Chek «" + c.printer + "» printeriga yuborildi"))
      .catch((err) => {
        console.error(err);
        toast("Chek printeriga yuborilmadi — oddiy chop etish oynasi ochildi");
        dvDialog(n);
      });
    return;
  }
  dvDialog(n);
}
function xRcpPanel() {
  let c = xRcpCfg(),
    pl = state._qzPrinters || (c.printer ? [c.printer] : []);
  return `<div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-h"><h2>\u{1F9FE} Chek printeri (kassa)</h2></div><div class="panel-b" style="display:grid;gap:12px">
  <div class="note">Har bir kompyuter uchun alohida: <b>chek</b> bir printerga, <b>yorliq (shtrix-kod/QR)</b> pastdagi boshqa printerga chiqadi. Printerni tanlash uchun bepul <b>QZ Tray</b> kerak (<a href="https://qz.io/download/" target="_blank" rel="noopener">qz.io/download</a>). Sozlama faqat shu kompyuterda saqlanadi.</div>
  <label class="l" for="rcpMethod">Chek qayerga chiqsin<select id="rcpMethod" class="f"><option value="dialog" ${c.method !== "qz" ? "selected" : ""}>Oddiy (kompyuterning asosiy printeriga / chop etish oynasi)</option><option value="qz" ${c.method === "qz" ? "selected" : ""}>Tanlangan chek printeriga, oynasiz (QZ Tray orqali)</option></select></label>
  <div id="rcpQzBox" ${c.method === "qz" ? "" : "hidden"} style="display:${c.method === "qz" ? "grid" : "none"};gap:10px">
   <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn" data-x="rcpconn">\u{1F50C} Ulash va printerlarni topish</button><span class="muted" style="font-size:13px" id="rcpSt">${esc(state._rcpSt || "")}</span></div>
   <label class="l" for="rcpPrinter">Chek printeri<select id="rcpPrinter" class="f"><option value="">— tanlang —</option>${pl.map((p) => `<option value="${esc(p)}" ${p === c.printer ? "selected" : ""}>${esc(p)}</option>`).join("")}</select></label>
   <div><button class="btn primary" data-x="rcptest">\u{1F5A8} Sinov cheki</button></div>
  </div>
 </div></div>`;
}
async function xRcpConnect() {
  let st = () => {
    let b = qsel("#rcpSt");
    b && (b.textContent = state._rcpSt || "");
  };
  state._rcpSt = "Ulanmoqda…";
  st();
  try {
    let l = await xQzPrinters();
    state._qzPrinters = l;
    let c = xRcpCfg();
    if (!c.printer) {
      let guess = l.find(
        (p) =>
          /pos|receipt|check|chek|xp-?80|xp-?58|rongta|epson|tm-|80|58/i.test(p) &&
          !/label|lbl|tsc|godex|zebra|365|360|420|460|barcode/i.test(p),
      );
      guess &&
        xRcpSet({
          printer: guess,
        });
    }
    state._rcpSt = `Ulandi ✔ · ${l.length} ta printer topildi`;
  } catch (err) {
    console.error(err);
    state._rcpSt = xQzErr(err);
  }
  let b = qsel("#rcpPrinter");
  if (b) {
    let c = xRcpCfg();
    b.innerHTML =
      '<option value="">— tanlang —</option>' +
      (state._qzPrinters || [])
        .map((p) => `<option value="${esc(p)}" ${p === c.printer ? "selected" : ""}>${esc(p)}</option>`)
        .join("");
  }
  st();
}
document.addEventListener("click", (ev) => {
  let b = ev.target.closest && ev.target.closest("[data-x]");
  if (!b) return;
  let a = b.dataset.x;
  if (a === "rcpconn") {
    xRcpConnect();
    return;
  }
  if (a === "rcptest") {
    let c = xRcpCfg();
    if (!c.printer) {
      toast("Avval chek printerini tanlang");
      return;
    }
    xRcpQzPrint({
      no: "SINOV",
      seller: state.seller || "",
      ts: Date.now(),
      items: [
        {
          name: "Sinov tovari",
          qty: 1,
          price: 1000,
        },
      ],
      sub: 1000,
      total: 1000,
      cash: 1000,
    })
      .then(() => toast("Sinov cheki yuborildi"))
      .catch((err) => {
        console.error(err);
        toast(xQzErr(err));
      });
  }
});
document.addEventListener("change", (ev) => {
  let t = ev.target;
  if (!t) return;
  if (t.id === "rcpMethod") {
    xRcpSet({
      method: t.value,
    });
    let b = qsel("#rcpQzBox");
    b && ((b.hidden = t.value !== "qz"), (b.style.display = t.value === "qz" ? "grid" : "none"));
    t.value === "qz" && !state._qzPrinters && xRcpConnect();
    return;
  }
  if (t.id === "rcpPrinter") {
    xRcpSet({
      printer: t.value,
    });
    toast("Chek printeri: " + (t.value || "tanlanmagan"));
  }
});

/* --- Sozlamalar sahifasidagi bo'lim --- */
function xLblPanel() {
  let c = xLblCfg();
  return `<div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-h"><h2>\u{1F3F7} Yorliq printeri (shtrix-kod / QR)</h2></div><div class="panel-b" style="display:grid;gap:12px">
  <div class="note">Chek printeri o'z joyida qoladi. Yorliqlar <b>alohida yorliq printeriga</b> oynasiz chiqishi uchun shu kompyuterga bepul <b>QZ Tray</b> dasturini o'rnating: <a href="https://qz.io/download/" target="_blank" rel="noopener">qz.io/download</a>. Sozlama faqat shu kompyuter uchun saqlanadi.</div>
  <label class="l" for="lpMethod">Yorliq qayerga chiqsin<select id="lpMethod" class="f"><option value="qz" ${c.method === "qz" ? "selected" : ""}>Alohida yorliq printeriga (QZ Tray orqali)</option><option value="dialog" ${c.method !== "qz" ? "selected" : ""}>Chop etish oynasi orqali (oddiy)</option></select></label>
  <div id="lpQzBox" ${c.method === "qz" ? "" : "hidden"}>${xLpQzInner()}</div>
  <label class="l" for="lpKind">Yorliqdagi kod turi<select id="lpKind" class="f">${Object.entries(xLblKinds)
    .map(([k, v]) => `<option value="${k}" ${k === c.kind ? "selected" : ""}>${v}</option>`)
    .join("")}</select></label>
  <div class="note">Skaneringiz QR kodni o'qiy olishini bilish uchun «Sinov yorlig'i»ni chiqarib, skanerni QR ga tuting. O'qisa — «QR kod» yoki «Shtrix-kod + QR» ni tanlang; o'qimasa — «Shtrix-kod» qoldiring.</div>
 </div></div>`;
}
function xLpQzInner() {
  let c = xLblCfg(),
    pl = state._qzPrinters || (c.printer ? [c.printer] : []),
    st = state._qzSt || "";
  return `<div style="display:grid;gap:10px">
  <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><button class="btn" data-x="lpconn">\u{1F50C} Ulash va printerlarni topish</button><span class="muted" style="font-size:13px">${esc(st)}</span></div>
  <label class="l" for="lpPrinter">Yorliq printeri<select id="lpPrinter" class="f"><option value="">— tanlang —</option>${pl.map((p) => `<option value="${esc(p)}" ${p === c.printer ? "selected" : ""}>${esc(p)}</option>`).join("")}</select></label>
  <label class="l" for="lpDpi">Printer aniqligi<select id="lpDpi" class="f"><option value="203" ${+c.dpi !== 300 ? "selected" : ""}>203 dpi (ko'pchilik yorliq printerlari)</option><option value="300" ${+c.dpi === 300 ? "selected" : ""}>300 dpi</option></select></label>
  <label class="l" for="lpRot">Yorliq yon yoki teskari chiqsa — burish<select id="lpRot" class="f">${[0, 90, 180, 270].map((d) => `<option value="${d}" ${+c.rot === d ? "selected" : ""}>${d ? d + "\xB0" : "Burmaslik"}</option>`).join("")}</select></label>
  <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-x="lptest">\u{1F5A8} Sinov yorlig'i</button></div>
  <details class="note"><summary><b>Har safar «Allow» so'ramasligi uchun</b> (bir marta qilinadi)</summary>
   <ol style="margin:8px 0 0 18px;padding:0;display:grid;gap:4px">
    <li><button class="btn sm" data-x="lpcert">override.crt faylini yuklab olish</button></li>
    <li>Faylni <b>C:\\Program Files\\QZ Tray</b> papkasiga nusxalang (Windows ruxsat so'rasa — «Davom etish»).</li>
    <li>QZ Tray'ni yoping va qayta oching (soat yonidagi belgi → Exit, keyin Pusk → QZ Tray).</li>
   </ol></details>
 </div>`;
}
async function xLpConnect() {
  state._qzSt = "Ulanmoqda…";
  xLpDraw();
  try {
    let l = await xQzPrinters();
    state._qzPrinters = l;
    let c = xLblCfg();
    if (!c.printer) {
      let guess = l.find((p) =>
        /xp-?3|label|lbl|tsc|godex|zebra|xprinter|gprinter|hprt|tspl|365|360|420|460|barcode/i.test(p),
      );
      guess &&
        xLblSet({
          printer: guess,
        });
    }
    state._qzSt = `Ulandi \u2714 · ${l.length} ta printer topildi`;
  } catch (e) {
    console.error(e);
    state._qzSt = xQzErr(e);
  }
  xLpDraw();
}
function xLpDraw() {
  let b = qsel("#lpQzBox");
  b && (b.innerHTML = xLpQzInner());
}
function xLpTest() {
  let c = xLblCfg(),
    tp = {
      id: "_t",
      name: "Sinov yorlig'i · Eco Kassa",
      price: 125000,
      barcode: "2001234567893",
    };
  state.products = state.products || {};
  let had = state.products._t;
  state.products._t = tp;
  let keep = state._lb;
  state._lb = {
    items: {
      _t: 1,
    },
    size: (state.settings || {}).lblSize || "40x30",
    name: !0,
    price: !0,
    kind: "both",
  };
  Promise.resolve(xLabelPrint()).finally(() => {
    state._lb = keep;
    had ? (state.products._t = had) : delete state.products._t;
  });
}

/* --- Kodsiz tovarga kassa o'zi kod beradi --- */
function xAutoCode(v, extra) {
  state._autoCode = null;
  v = String(v || "").trim();
  if (v || (extra && extra.length)) return v;
  let c = xNewEan("200");
  c && (state._autoCode = c);
  return c;
}
function xLblOpen(items, msg) {
  if (!xCan("labels")) return;
  let c = xLblCfg();
  state._lb = state._lb || {
    items: {},
    size: (state.settings || {}).lblSize || "40x30",
    price: !0,
    name: !0,
    kind: c.kind,
  };
  state._lb.items = items;
  state._lbQ = "";
  xLabelModal();
  msg && toast(msg);
}
function xAfterAutoCode(qty) {
  let code = state._autoCode;
  state._autoCode = null;
  if (!code) return;
  let n = 0;
  (function look() {
    let p = activeProducts().find((x) => hasBc(x, code));
    if (p) {
      xLblOpen(
        {
          [p.id]: Math.max(1, Math.ceil(num(qty) || num(p.qty) || 1)),
        },
        "Tovarga kod berildi: " + code,
      );
      return;
    }
    if (++n < 15) setTimeout(look, 200);
    else toast("Tovarga kod berildi: " + code);
  })();
}
async function xAfterIntake(lines) {
  try {
    if (!xCan("labels") || !lines || !lines.length) return;
    let items = {},
      ed = xCan("editProd");
    for (let l of lines) {
      let p = state.products[l.pid];
      if (!p) continue;
      let c = bcs(p);
      if (!c.length) {
        if (!ed) continue;
        let nc = xNewEan("200");
        if (!nc) continue;
        p.barcode = nc;
        await dbUpdate("products", p.id, {
          barcode: nc,
        });
        c = [nc];
      }
      xOwnCode(c[0]) && (items[p.id] = Math.max(1, Math.ceil(num(l.qty))));
    }
    Object.keys(items).length && xLblOpen(items, "Kelgan tovarlarga yorliq chop eting");
  } catch (e) {
    console.error(e);
  }
}
document.addEventListener("click", (n) => {
  let b = n.target.closest && n.target.closest("[data-x]");
  if (!b) return;
  let a = b.dataset.x;
  if (a === "lpconn") {
    xLpConnect();
    return;
  }
  if (a === "lptest") {
    xLpTest();
    return;
  }
  if (a === "lpcert") {
    xQzCertDownload();
    return;
  }
  if (a === "mpdupopen") {
    let p = state.products[b.dataset.pid];
    p && (xCan("editProd") ? jy(p) : toast("Bu tovar bor: " + p.name));
    return;
  }
  if (a === "mpcode") {
    let i = qsel("#mpBar");
    if (!i) return;
    if (i.value.trim()) {
      toast("Bu tovarda kod bor");
      return;
    }
    let c = xNewEan("200");
    if (!c) {
      toast("Kod yaratib bo'lmadi");
      return;
    }
    i.value = c;
    toast("Kod berildi: " + c);
    return;
  }
});
document.addEventListener("change", (n) => {
  let t = n.target;
  if (!t) return;
  if (t.id === "lpMethod") {
    xLblSet({
      method: t.value,
    });
    let b = qsel("#lpQzBox");
    b && (b.hidden = t.value !== "qz");
    t.value === "qz" && !state._qzPrinters && xLpConnect();
    return;
  }
  if (t.id === "lpPrinter") {
    xLblSet({
      printer: t.value,
    });
    toast("Yorliq printeri: " + (t.value || "tanlanmagan"));
    return;
  }
  if (t.id === "lpDpi") {
    xLblSet({
      dpi: +t.value,
    });
    return;
  }
  if (t.id === "lpRot") {
    xLblSet({
      rot: +t.value,
    });
    return;
  }
  if (t.id === "lpKind") {
    xLblSet({
      kind: t.value,
    });
    state._lb && (state._lb.kind = t.value);
    toast("Saqlandi");
    return;
  }
  if (t.id === "lbKind") {
    state._lb.kind = t.value;
    xLblSet({
      kind: t.value,
    });
    return;
  }
});
/* ===== /Yorliq printeri ===== */

