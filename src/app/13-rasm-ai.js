/* ===== Rasm va AI ===== */
/* ---------- Rasm: fonni tozalash va AI bilan rasm ---------- */
var xAiBase = "./ai/",
  xSegP = null;
var xAiPresets = {
  oq: [
    "⬜ Oq studiya",
    "Professional e-commerce product photo of this exact product on a pure white seamless background, soft even studio lighting, subtle natural shadow under the product, product centered and fully visible, square 1:1 composition.",
  ],
  marmar: [
    "\u{1FAA8} Marmar stol",
    "Premium cosmetics product photo of this exact product standing on a light marble surface, soft natural window light, minimal luxury style, softly blurred neutral background, square 1:1 composition.",
  ],
  tabiat: [
    "\u{1F33F} Tabiat",
    "Fresh natural cosmetics product photo of this exact product surrounded by green leaves and a few delicate flowers, bright daylight, clean airy aesthetic, square 1:1 composition.",
  ],
  hammom: [
    "\u{1F6C1} Spa / hammom",
    "Product photo of this exact product in a bright modern bathroom spa setting, soft towels and candles gently blurred in the background, calm warm light, square 1:1 composition.",
  ],
  sovga: [
    "\u{1F381} Sovg'a",
    "Festive gift-style product photo of this exact product with elegant gift box, ribbon and soft bokeh lights, warm cozy mood, square 1:1 composition.",
  ],
};
var xAiKeep =
  " Keep the product itself exactly as in the reference photo: same shape, colors, packaging, label and text. Do not add any new text, logos or watermarks.";
function xLoadScript(src) {
  return new Promise((ok, no) => {
    let s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = () => no(new Error("load"));
    document.head.appendChild(s);
  });
}
function xSeg() {
  if (xSegP) return xSegP;
  xSegP = (async () => {
    window.ort || (await xLoadScript(xAiBase + "ort.wasm.min.js"));
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.wasmPaths = new URL(xAiBase, location.href).href;
    return ort.InferenceSession.create(new URL(xAiBase + "u2netp.onnx", location.href).href, {
      executionProviders: ["wasm"],
    });
  })();
  xSegP.catch(() => {
    xSegP = null;
  });
  return xSegP;
}
function xCv(w, h) {
  let c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}
function xImgEl(src) {
  return new Promise((ok, no) => {
    let i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => no(new Error("img"));
    i.src = src;
  });
}
function xFileData(file, max) {
  return new Promise((ok, no) => {
    let u = URL.createObjectURL(file);
    xImgEl(u)
      .then((i) => {
        let k = Math.min(1, (max || 1280) / Math.max(i.naturalWidth, i.naturalHeight)),
          c = xCv(Math.round(i.naturalWidth * k), Math.round(i.naturalHeight * k));
        c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u);
        ok(c.toDataURL("image/jpeg", 0.92));
      })
      .catch((e) => {
        URL.revokeObjectURL(u);
        no(e);
      });
  });
}
async function xCleanCanvas(src, o) {
  o = o || {};
  let img = await xImgEl(src),
    W = img.naturalWidth,
    H = img.naturalHeight,
    k = Math.min(1, 1024 / Math.max(W, H));
  W = Math.round(W * k);
  H = Math.round(H * k);
  let base = xCv(W, H);
  base.getContext("2d").drawImage(img, 0, 0, W, H);
  let S = 320,
    N = S * S,
    inp = xCv(S, S),
    ix = inp.getContext("2d");
  ix.drawImage(base, 0, 0, S, S);
  let px = ix.getImageData(0, 0, S, S).data,
    mx = 1;
  for (let i = 0; i < N; i++) for (let c = 0; c < 3; c++) px[i * 4 + c] > mx && (mx = px[i * 4 + c]);
  let f = new Float32Array(3 * N),
    mean = [0.485, 0.456, 0.406],
    sd = [0.229, 0.224, 0.225];
  for (let i = 0; i < N; i++)
    for (let c = 0; c < 3; c++) f[c * N + i] = (px[i * 4 + c] / mx - mean[c]) / sd[c];
  let s = await xSeg(),
    r = await s.run({
      [s.inputNames[0]]: new ort.Tensor("float32", f, [1, 3, S, S]),
    }),
    out = r[s.outputNames[0]].data,
    lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < N; i++) {
    out[i] < lo && (lo = out[i]);
    out[i] > hi && (hi = out[i]);
  }
  let m = xCv(S, S),
    mc = m.getContext("2d"),
    md = mc.createImageData(S, S);
  for (let i = 0; i < N; i++) {
    let a = (out[i] - lo) / (hi - lo || 1);
    a = Math.min(1, Math.max(0, (a - 0.06) / 0.88));
    md.data[i * 4 + 3] = Math.round(a * 255);
  }
  mc.putImageData(md, 0, 0);
  let cut = xCv(W, H),
    cx = cut.getContext("2d");
  cx.drawImage(base, 0, 0);
  cx.globalCompositeOperation = "destination-in";
  cx.drawImage(m, 0, 0, W, H);
  let ad = cx.getImageData(0, 0, W, H).data,
    x0 = W,
    y0 = H,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++)
      if (ad[(y * W + x) * 4 + 3] > 40) {
        x < x0 && (x0 = x);
        x > x1 && (x1 = x);
        y < y0 && (y0 = y);
        y > y1 && (y1 = y);
      }
  if (x1 < 0) throw new Error("empty");
  let bw = x1 - x0 + 1,
    bh = y1 - y0 + 1,
    Z = o.size || 640,
    pad = Math.round(Z * 0.08),
    sc = Math.min((Z - 2 * pad) / bw, (Z - 2 * pad) / bh),
    dw = bw * sc,
    dh = bh * sc,
    oc = xCv(Z, Z),
    ox = oc.getContext("2d");
  ox.fillStyle = o.bg || "#ffffff";
  ox.fillRect(0, 0, Z, Z);
  ox.save();
  o.shadow !== !1 &&
    ((ox.shadowColor = "rgba(0,0,0,.16)"), (ox.shadowBlur = Z * 0.03), (ox.shadowOffsetY = Z * 0.012));
  ox.filter = "brightness(1.04) contrast(1.05) saturate(1.06)";
  ox.drawImage(cut, x0, y0, bw, bh, (Z - dw) / 2, (Z - dh) / 2, dw, dh);
  ox.restore();
  return oc;
}
async function xSquare(src, bg) {
  let i = await xImgEl(src),
    Z = Math.min(1024, Math.max(i.naturalWidth, i.naturalHeight)),
    c = xCv(Z, Z),
    x = c.getContext("2d"),
    k = Math.max(Z / i.naturalWidth, Z / i.naturalHeight);
  x.fillStyle = bg || "#ffffff";
  x.fillRect(0, 0, Z, Z);
  x.drawImage(
    i,
    (Z - i.naturalWidth * k) / 2,
    (Z - i.naturalHeight * k) / 2,
    i.naturalWidth * k,
    i.naturalHeight * k,
  );
  return c;
}
async function xCvSmall(c) {
  let b = await new Promise((r) => c.toBlob(r, "image/png"));
  return shrinkImage(b, 400);
}
function xImgBg() {
  return (state.settings || {}).imgBg || "#ffffff";
}
function xImgAuto() {
  return (state.settings || {}).imgAuto !== !1;
}
function xImgMsg(t) {
  let e = qsel("#mpImgMsg");
  e && (e.innerHTML = t || "");
}
function xImgShow(src) {
  let b = qsel("#mpImgBox");
  b && (b.innerHTML = `<img src="${src}" alt="">`);
}
function xImgTools() {
  return `<button type="button" class="btn sm" data-x="imgclean">✨ Fonni tozalash</button><button type="button" class="btn sm" data-x="imgai">\u{1F3A8} AI bilan rasm</button><span id="mpImgMsg" class="muted" style="font-size:12px"></span>`;
}
function xImgSrcNow() {
  if (state._mpOrig) return state._mpOrig;
  if (state.mpImg) return state.mpImg;
  let i = qsel("#mpImgBox img");
  return i ? i.src : "";
}
async function xImgClean() {
  let src = xImgSrcNow();
  if (!src) {
    toast("Avval rasm tanlang");
    return;
  }
  xImgMsg("⏳ Fon tozalanmoqda… (birinchi marta 10–30 soniya)");
  try {
    let c = await xCleanCanvas(src, {
      bg: xImgBg(),
    });
    state._mpPrev = state.mpImg !== void 0 ? state.mpImg : (qsel("#mpImgBox img") || {}).src;
    state.mpImg = await xCvSmall(c);
    xImgShow(state.mpImg);
    xImgMsg('✅ Tayyor. <button type="button" class="btn sm" data-x="imgundo">Asl rasmni qaytarish</button>');
  } catch (e) {
    console.error(e);
    xImgMsg("");
    toast(
      e.message === "empty" ? "Rasmda tovar topilmadi" : "Fonni tozalab bo'lmadi — internetni tekshiring",
    );
  }
}
function xAiPanel(ctx) {
  let has = ctx === "ad" ? !!state._adSrc : !!xImgSrcNow(),
    key = xAiKey();
  if (!key)
    return `<div class="note">AI bilan rasm yaratish uchun Google Gemini kaliti kerak. Uni <b>Aksiya va mijozlar → Rasm sozlamalari</b> bo'limida kiritasiz.</div>`;
  let p = state._aiP || "oq";
  return `<div style="display:grid;gap:8px">
 <div class="chips">${Object.entries(xAiPresets)
   .map(([k, v]) => `<button type="button" data-aip="${k}" aria-pressed="${p === k}">${v[0]}</button>`)
   .join("")}</div>
 ${has ? `<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="aiUseImg" ${state._aiUse !== !1 ? "checked" : ""}> Mening rasmimdan foydalanish (tavsiya — tovar o'zgarmaydi)</label>` : "<div class=\"note\">Rasm yo'q — AI tovar nomidan rasm chizadi. Bunday rasm haqiqiy tovarga o'xshamasligi mumkin; mijozlarga ko'rsatishdan oldin tekshiring.</div>"}
 <input id="aiExtra" class="f" placeholder="Qo'shimcha istak (ixtiyoriy): masalan, pushti rangli fon" value="${esc(state._aiExtra || "")}">
 <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><button type="button" class="btn primary" data-x="aigen" data-ctx="${ctx}">\u{1F3A8} Yaratish</button><span class="muted" style="font-size:12px">1 rasm ≈ 500–900 so'm (Google hisobidan)</span></div>
 <div id="aiOut"></div></div>`;
}
async function xGemModel(key, fresh) {
  let st = state.settings || {};
  if (!fresh) {
    if (st.aiModel) return st.aiModel;
    if (state._gemModel) return state._gemModel;
  }
  let r = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models?pageSize=200&key=" + encodeURIComponent(key),
    ),
    j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "HTTP " + r.status);
  let ms = (j.models || [])
      .filter(
        (m) =>
          /image/i.test(m.name) &&
          !/imagen/i.test(m.name) &&
          (m.supportedGenerationMethods || []).includes("generateContent"),
      )
      .map((m) => m.name.replace(/^models\//, "")),
    sc = (n) =>
      (/flash/.test(n) ? 20 : 0) +
      (/preview|exp/.test(n) ? -10 : 0) +
      (/pro/.test(n) ? -5 : 0) +
      parseFloat((n.match(/(\d+(\.\d+)?)/) || [0, 0])[1]);
  ms.sort((a, b) => sc(b) - sc(a));
  if (!ms.length) throw new Error("Bu kalitda rasm yaratadigan model topilmadi");
  return (state._gemModel = ms[0]);
}
async function xGemGen(prompt, img) {
  let key = xAiKey();
  if (!key) throw new Error("Gemini kaliti kiritilmagan");
  let model = await xGemModel(key),
    parts = [
      {
        text: prompt,
      },
    ];
  if (img) {
    let m = img.match(/^data:(.*?);base64,(.*)$/);
    m &&
      parts.push({
        inline_data: {
          mime_type: m[1],
          data: m[2],
        },
      });
  }
  let r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts,
            },
          ],
          generationConfig: {
            responseModalities: ["TEXT", "IMAGE"],
          },
        }),
      },
    ),
    j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "HTTP " + r.status);
  let ps = (((j.candidates || [])[0] || {}).content || {}).parts || [],
    im = ps.find((x) => x.inlineData || x.inline_data);
  if (!im)
    throw new Error(
      "AI rasm qaytarmadi" +
        (ps
          .map((x) => x.text)
          .filter(Boolean)
          .join(" ")
          ? ": " +
            ps
              .map((x) => x.text)
              .filter(Boolean)
              .join(" ")
              .slice(0, 160)
          : ""),
    );
  let d = im.inlineData || im.inline_data;
  return `data:${d.mimeType || d.mime_type || "image/png"};base64,${d.data}`;
}
async function xImgToData(src, max) {
  let i = await xImgEl(src),
    k = Math.min(1, (max || 1024) / Math.max(i.naturalWidth, i.naturalHeight)),
    c = xCv(Math.round(i.naturalWidth * k), Math.round(i.naturalHeight * k));
  c.getContext("2d").drawImage(i, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.9);
}
async function xAiGen(btn, ctx) {
  let out = qsel("#aiOut");
  if (!out) return;
  let p = xAiPresets[state._aiP || "oq"],
    extra = ((qsel("#aiExtra") || {}).value || "").trim(),
    use = qsel("#aiUseImg") ? qsel("#aiUseImg").checked : !1,
    src = use ? (ctx === "ad" ? state._adSrc : xImgSrcNow()) : "",
    nm = ctx === "ad" ? state._adName || "" : ((qsel("#mpName") || {}).value || "").trim(),
    cat = ctx === "ad" ? "" : ((qsel("#mpCat") || {}).value || "").trim(),
    prompt = src
      ? p[1] + xAiKeep
      : p[1].replace(
          "this exact product",
          `a cosmetics product: ${nm || "skin care product"}${cat ? " (" + cat + ")" : ""}`,
        ) + " No text on the image.";
  extra && (prompt += " Additional wish from the shop owner (may be in Uzbek): " + extra);
  btn && (btn.disabled = !0);
  out.innerHTML = '<div class="note">⏳ AI rasm chizmoqda… 10–40 soniya</div>';
  try {
    let res = await xGemGen(prompt, src ? await xImgToData(src, 1024) : null);
    state._aiRes = res;
    if (ctx === "ad") {
      out.innerHTML = `<img src="${res}" style="max-width:100%;border-radius:10px;border:1px solid var(--line)"><div style="display:flex;gap:8px;margin-top:8px;flex-wrap:wrap"><button type="button" class="btn primary" data-x="aidl">⬇ Yuklab olish</button><button type="button" class="btn" data-x="aigen" data-ctx="ad">\u{1F504} Yana bitta</button></div>`;
    } else {
      let c = await xSquare(res, xImgBg());
      state._aiSmall = await xCvSmall(c);
      out.innerHTML = `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><img src="${state._aiSmall}" style="width:140px;height:140px;object-fit:cover;border-radius:10px;border:1px solid var(--line)"><div style="display:grid;gap:6px"><button type="button" class="btn primary" data-x="aiuse">✅ Shu rasmni qo'yish</button><button type="button" class="btn" data-x="aigen" data-ctx="prod">\u{1F504} Yana bitta</button></div></div>`;
    }
  } catch (e) {
    console.error(e);
    out.innerHTML = `<div class="note" style="color:var(--danger)">Xato: ${esc(e.message || e)}</div>`;
  }
  btn && (btn.disabled = !1);
}
function xAdModal() {
  let ps = activeProducts().filter((p) => p.img);
  state._adSrc = state._adSrc || "";
  openModal(
    "AI bilan reklama rasmi",
    `<div class="note">Instagram yoki Telegram uchun chiroyli tovar rasmi. Tovarni tanlasangiz, uning rasmidan foydalaniladi. Rasmga yozuvni keyin Canva'da qo'shgan ma'qul — AI yozgan matn ko'pincha xato chiqadi.</div>
 <label class="l" for="adProd" style="margin-top:8px">Tovar<select id="adProd" class="f"><option value="">— tanlanmagan —</option>${ps.map((p) => `<option value="${esc(p.id)}" ${state._adPid === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("")}</select></label>
 <div style="margin-top:10px">${xAiPanel("ad")}</div>`,
  );
}
async function xImgBatch(btn) {
  if (!isOwner()) return;
  let l = activeProducts().filter((p) => p.img && !p.imgClean),
    n = 0,
    bad = 0;
  if (!l.length) {
    toast("Tozalanadigan rasm yo'q");
    return;
  }
  btn && (btn.disabled = !0);
  let msg = qsel("#aiBatchMsg");
  for (let p of l) {
    msg && (msg.textContent = `⏳ ${n + bad + 1} / ${l.length}: ${p.name}`);
    try {
      let c = await xCleanCanvas(p.img, {
          bg: xImgBg(),
        }),
        d = await xCvSmall(c);
      await dbSet("imgBackup", p.id, {
        img: p.img,
        ts: Date.now(),
      });
      await dbUpdate("products", p.id, {
        img: d,
        imgClean: !0,
      });
      n++;
    } catch (e) {
      console.error(e);
      bad++;
    }
  }
  msg &&
    (msg.textContent = `✅ ${n} ta rasm tozalandi${bad ? `, ${bad} tasini bo'lmadi` : ""}. Asl rasmlar zaxirada saqlandi.`);
  btn && (btn.disabled = !1);
}
function xImgSettings() {
  let st = state.settings || {},
    n = activeProducts().filter((p) => p.img && !p.imgClean).length,
    bg = xImgBg();
  return `<div class="panel" style="margin-top:14px"><div class="panel-h"><h2>\u{1F5BC} Rasm sozlamalari</h2><span class="spacer"></span><button class="btn sm primary" data-x="admodal">\u{1F3A8} Reklama rasmi yaratish</button></div><div class="panel-b" style="display:grid;gap:10px">
  <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="aiAuto" ${xImgAuto() ? "checked" : ""}> Tovar rasmi yuklanganda fonini avtomatik tozalash va o'rtaga joylash</label>
  <div><div class="l" style="margin-bottom:6px">Rasm foni</div><div class="chips">${[
    ["#ffffff", "Oq"],
    ["#f3f4f6", "Och kulrang"],
    ["#fbf6ee", "Krem"],
    ["#eef6f1", "Och yashil"],
    ["#fdeef3", "Och pushti"],
  ]
    .map(
      ([c, t]) =>
        `<button type="button" data-aibg="${c}" aria-pressed="${bg === c}"><span style="display:inline-block;width:12px;height:12px;border-radius:3px;border:1px solid #ccc;background:${c};vertical-align:-2px"></span> ${t}</button>`,
    )
    .join("")}</div></div>
  <label class="l" for="aiKey">Google Gemini API kaliti (AI yordamchi va AI rasm uchun)<span class="inrow"><input id="aiKey" class="f" type="password" autocomplete="off" placeholder="${xAiKey() ? "•••• saqlangan" : "AIza…"}"><button type="button" class="btn sm" data-x="aikeysave">Saqlash va tekshirish</button></span></label>
  <div id="aiKeyMsg" class="muted" style="font-size:13px">${xAiKey() ? "Kalit saqlangan" + (st.aiModel ? " \xB7 model: " + esc(st.aiModel) : "") : "Kalitni <b>aistudio.google.com</b> saytidan olasiz (Get API key). Rasm yaratish pullik: Google'da to'lov (billing) yoqilgan bo'lishi kerak."}</div>
  ${n ? `<div class="note">${n} ta tovarning rasmi hali tozalanmagan. <button type="button" class="btn sm" data-x="aibatch">✨ Hammasini tozalash</button> <span id="aiBatchMsg"></span></div>` : ""}
 </div></div>`;
}
/* hodisalar */
document.addEventListener(
  "change",
  async (n) => {
    let t = n.target;
    if (!t) return;
    if (t.id === "mpImg" && t.files && t.files[0]) {
      n.stopImmediatePropagation();
      let f = t.files[0];
      t.value = "";
      try {
        state._mpOrig = await xFileData(f, 1280);
        state.mpImg = await shrinkImage(f, 400);
        xImgShow(state.mpImg);
        toast(`Rasm tayyor (${Math.round(state.mpImg.length / 1365)} KB)`);
        xImgAuto() && xImgClean();
      } catch (e) {
        console.error(e);
        toast("Rasmni o'qib bo'lmadi");
      }
      return;
    }
    if (t.id === "adProd") {
      state._adPid = t.value;
      let p = state.products[t.value];
      state._adSrc = (p && p.img) || "";
      state._adName = p ? p.name : "";
      xAdModal();
      return;
    }
    if (t.id === "aiAuto" && isOwner()) {
      dbUpdate("meta", "settings", {
        imgAuto: t.checked,
      });
      state.settings.imgAuto = t.checked;
      toast("Saqlandi");
      return;
    }
  },
  !0,
);
document.addEventListener(
  "click",
  async (n) => {
    n.target.closest('[data-act="mpimgdel"]') && (state._mpOrig = null);
    let t = n.target.closest("[data-x],[data-aip],[data-aibg]");
    if (!t) return;
    let d = t.dataset;
    if (d.aip) {
      state._aiP = d.aip;
      t.parentElement
        .querySelectorAll("[data-aip]")
        .forEach((b) => b.setAttribute("aria-pressed", String(b === t)));
      return;
    }
    if (d.aibg) {
      if (!isOwner()) return;
      dbUpdate("meta", "settings", {
        imgBg: d.aibg,
      });
      state.settings.imgBg = d.aibg;
      render();
      return;
    }
    let a = d.x;
    if (a === "imgclean") xImgClean();
    else if (a === "imgundo") {
      state.mpImg = state._mpPrev;
      state.mpImg ? xImgShow(state.mpImg) : xImgShow("");
      xImgMsg("Asl rasm qaytarildi");
    } else if (a === "imgai") {
      let box = qsel("#mpAi");
      if (!box) return;
      box.hidden = !box.hidden;
      box.hidden || (box.innerHTML = xAiPanel("prod"));
    } else if (a === "aigen") {
      state._aiExtra = (qsel("#aiExtra") || {}).value || "";
      qsel("#aiUseImg") && (state._aiUse = qsel("#aiUseImg").checked);
      xAiGen(t, d.ctx || "prod");
    } else if (a === "aiuse") {
      state.mpImg = state._aiSmall;
      xImgShow(state.mpImg);
      let b = qsel("#mpAi");
      b && ((b.innerHTML = ""), (b.hidden = !0));
      xImgMsg("✅ AI rasm qo'yildi — \xABSaqlash\xBB ni bosing");
    } else if (a === "aidl" && state._aiRes) {
      let l = document.createElement("a");
      l.href = state._aiRes;
      l.download = `eco-aroma-reklama-${Date.now()}.png`;
      document.body.appendChild(l);
      l.click();
      l.remove();
    } else if (a === "aicask") xAicAsk((qsel("#aicQ") || {}).value);
    else if (a === "aicq") xAicAsk(xAicQuick[+d.i][1]);
    else if (a === "aicmic") xAicMic();
    else if (a === "aicsay") xAicSay(+d.i);
    else if (a === "aicclr") {
      xAicStop();
      state._aic = {
        log: [],
        q: "",
      };
      render();
    } else if (a === "admodal") xAdModal();
    else if (a === "aibatch") xImgBatch(t);
    else if (a === "aikeysave") {
      let v = ((qsel("#aiKey") || {}).value || "").trim(),
        m = qsel("#aiKeyMsg");
      if (!v && !xAiKey()) {
        toast("Kalitni kiriting");
        return;
      }
      let key = v || xAiKey();
      m && (m.textContent = "⏳ Tekshirilmoqda…");
      try {
        state._gemModel = null;
        let mdl = await xGemModel(key, !0);
        await xAiSave(key, {
          aiModel: mdl,
        });
        state.settings.aiModel = mdl;
        m && (m.innerHTML = `✅ Kalit ishlayapti \xB7 model: <b>${esc(mdl)}</b>`);
      } catch (e) {
        if (/rasm yaratadigan model topilmadi/.test(e.message)) {
          await xAiSave(key, {});
          state._gemTxt = null;
          m &&
            (m.innerHTML =
              "✅ Kalit saqlandi. AI yordamchi ishlaydi. Rasm yaratish uchun Google'da to'lov (billing) yoqilishi kerak.");
          return;
        }
        m && (m.innerHTML = `<span style="color:var(--danger)">Kalit ishlamadi: ${esc(e.message)}</span>`);
      }
    }
  },
  !0,
);

/* ===== /Rasm va AI ===== */
/* ===== Telegram ogohlantirishlar (rahbar uchun) =====
   Bot shubhali harakatlar haqida rahbarga darhol yozadi: katta chegirma, tannarxdan arzon sotuv,
   qaytarish, xarajat/to'lov tuzatilishi, kassada pul kam chiqishi. Rahbarning o'z harakatlari hisobga olinmaydi. */
function alertsCfg() {
  return Object.assign({ on: !0, discPct: 10, discSum: 50000, voice: !0 }, (state.settings || {}).alerts || {});
}
function debtRemindCfg() {
  return Object.assign({ on: !1, days: 7, min: 10000 }, (state.settings || {}).debtRemind || {});
}
function debtRemindSave() {
  let v = (id) => qsel("#" + id),
    d = {
      on: !!(v("drOn") && v("drOn").checked),
      days: Math.max(3, num(v("drDays") && v("drDays").value) || 7),
      min: Math.max(0, num(v("drMin") && v("drMin").value)),
    };
  dbUpdate("meta", "settings", { debtRemind: d });
  state.settings.debtRemind = d;
  toast(d.on ? "Saqlandi — qarz eslatmasi yoqildi" : "Saqlandi");
}
function alertsPanelHtml() {
  let a = alertsCfg(),
    d = debtRemindCfg();
  return `<div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-h"><h2>🔔 Telegram ogohlantirishlar</h2></div><div class="panel-b" style="display:grid;gap:12px">
   <div class="note">Botda /rahbar bilan ulangan telefonlarga darhol xabar keladi: katta chegirma, tannarxdan arzon sotuv, tovar qaytarish, xarajat yoki to'lov tuzatilishi, kassada pul kam chiqishi. Sizning o'z harakatlaringiz uchun xabar kelmaydi.</div>
   <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="alOn" ${a.on !== !1 ? "checked" : ""}> Ogohlantirishlar yoqilgan</label>
   <div class="grid2" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
    <label class="l" for="alPct">Chegirma shu foizdan oshsa (%)<input id="alPct" class="f num" value="${num(a.discPct)}" inputmode="numeric"></label>
    <label class="l" for="alSum">yoki shu summadan oshsa (so'm)<input id="alSum" class="f num" value="${num(a.discSum)}" inputmode="numeric"></label>
   </div>
   <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="alVoice" ${a.voice !== !1 ? "checked" : ""}> Kunlik hisobotni ovozli xabar qilib ham yuborish (21:30)</label>
  </div></div>
  <div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-h"><h2>📒 Qarz eslatmasi</h2></div><div class="panel-b" style="display:grid;gap:12px">
   <div class="note">Botda ro'yxatdan o'tgan qarzdor mijozlarga bot o'zi muloyim eslatma yozadi (kuniga bir marta, 12:00 dan keyin). Oxirgi 3 kunda xarid qilganlarga yozilmaydi. Kimga yuborilgani sizga xabar qilinadi.</div>
   <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="drOn" ${d.on ? "checked" : ""}> Qarz eslatmasi yoqilgan</label>
   <div class="grid2" style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
    <label class="l" for="drDays">Har necha kunda bir marta<select id="drDays" class="f">${[3, 5, 7, 10, 14, 30].map((x) => `<option value="${x}" ${num(d.days) === x ? "selected" : ""}>${x} kun</option>`).join("")}</select></label>
    <label class="l" for="drMin">Qarz shundan kam bo'lsa yozilmasin (so'm)<input id="drMin" class="f num" value="${num(d.min)}" inputmode="numeric"></label>
   </div>
  </div></div>`;
}
function alertsSave() {
  let v = (id) => qsel("#" + id),
    a = {
      on: !!(v("alOn") && v("alOn").checked),
      discPct: Math.max(1, Math.min(100, num(v("alPct") && v("alPct").value) || 10)),
      discSum: Math.max(0, num(v("alSum") && v("alSum").value)),
      voice: !!(v("alVoice") && v("alVoice").checked),
    };
  dbUpdate("meta", "settings", { alerts: a });
  state.settings.alerts = a;
  toast("Saqlandi");
}
function pageSettings() {
  setTimeout(xBotStateLoad, 50);
  let n = state.settings;
  return `<h1 class="page">Sozlamalar</h1>
  <div class="panel" style="max-width:640px"><div class="panel-b" style="display:grid;gap:12px">
   <label class="l" for="setName">Do'kon nomi (chekda chiqadi)<input id="setName" class="f" value="${esc(n.shopName || "")}"></label>
   <label class="l" for="setPhone">Do'kon telefoni (chek pastida)<input id="setPhone" class="f" value="${esc(n.phone || "")}"></label>
   <label class="l" for="setFooter">Chek oxiridagi yozuv<input id="setFooter" class="f" value="${esc(n.footer || "")}"></label>
   <label class="l" for="setPaper">Chek qog'ozi kengligi<select id="setPaper" class="f"><option value="80" ${n.paper !== "58" ? "selected" : ""}>80 mm</option><option value="58" ${n.paper === "58" ? "selected" : ""}>58 mm</option></select></label>
   <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="setAuto" ${n.autoPrint ? "checked" : ""}> Sotgandan keyin chekni avtomatik chiqarish</label>
   <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="setNeg" ${n.allowNegative !== !1 ? "checked" : ""}> Omborda yo'q tovarni minusga sotishga ruxsat</label>
   <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="setSPrice" ${n.sellerPrice ? "checked" : ""}> Sotuvchi narxni o'zgartira olsin</label>
   <label class="l" for="setCb">Keshbek foizi (%) \u2014 har xariddan mijozga yoziladi, 0 = o'chiq<input id="setCb" class="f num" value="${num(n.cashbackPct || 0)}" inputmode="decimal"></label>
   <label class="l" for="setMaxDisc">Sotuvchi bera oladigan eng katta chegirma (%)<input id="setMaxDisc" class="f num" value="${num(n.maxDisc ?? 10)}" inputmode="numeric"></label>
   <div><button class="btn primary" data-act="savesettings">Saqlash</button></div>
  </div></div>
  ${themeSettingsHtml()}
  ${xNavPanel()}
  ${SHOP ? xBotPanel() : ""}
  <div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-h"><h2>Xodimlar (login va parol)</h2><span class="spacer"></span><button class="btn sm primary" data-act="addstaff">+ Yangi profil</button></div>
   <div class="tbl-wrap"><table class="t"><thead><tr><th>Ism</th><th>Login</th><th>Roli</th><th></th></tr></thead><tbody>
   ${(n.staff || []).map((e, t) => `<tr><td><b>${esc(e.name)}</b>${e.off ? ' <span class="pill">yopilgan</span>' : ""}</td><td class="num">${esc(e.login || "\u2014")}</td><td>${e.role === "owner" ? "Rahbar" : "Sotuvchi"}</td><td class="r"><button class="btn sm" data-editstaff="${t}">Tahrirlash</button>${e.main ? "" : ` <button class="btn sm ${e.off ? "" : "danger"}" data-staffoff="${t}">${e.off ? "Ochish" : "Yopish"}</button>`}</td></tr>`).join("")}
   </tbody></table></div><div class="panel-b note" style="margin:0 14px 14px">Profilni faqat rahbar yaratadi va parolini o'zgartiradi. Har bir chekda kim sotgani yoziladi.</div></div>
  ${isOwner() ? alertsPanelHtml() : ""}
  ${isOwner() ? xMarketPanel() : ""}
  <div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-h"><h2>Zaxira nusxa (backup)</h2></div><div class="panel-b" style="display:grid;gap:12px">
   <div class="note">Hamma ma'lumot Google serverida (Firebase) saqlanadi va istalgan qurilmadan ko'rinadi. Ma'lumotni o'chirish taqiqlangan \u2014 tovar faqat arxivga olinadi. Qo'shimcha xavfsizlik uchun haftada bir marta zaxira faylini olib qo'ying.
   ${(() => {
     let e = store.get("eco.lastBackup", 0);
     return e ? `<br>Oxirgi zaxira: <b>${fmtDateTime(e)}</b>` : "<br><b>Hali zaxira olinmagan.</b>";
   })()}</div>
   <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="backup">Zaxira faylini yuklab olish</button>
   <label class="btn" for="impFile" style="display:inline-block">Zaxiradan tiklash\u2026<input type="file" id="impFile" accept=".json,.gz,application/json,application/gzip" hidden></label>
   <label class="btn" for="chkFile" style="display:inline-block">🔍 Zaxira faylini tekshirish…<input type="file" id="chkFile" accept=".json,.gz,application/json,application/gzip" hidden></label></div>
  </div></div>
  <div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-b" style="display:grid;gap:12px">
   <div class="note"><b>Chek printeri.</b> \xABChekni chiqarish\xBB tugmasi chop etish oynasini ochadi \u2014 chek printeringizni tanlang. Kompyuterda \xABEco Kassa.bat\xBB orqali ochsangiz, chek oynasiz, to'g'ridan-to'g'ri asosiy (default) printerga chiqadi. Windows'da chek printerini \xABAsosiy printer\xBB qilib qo'ying.</div>
   <div class="note"><b>Shtrix-kod skaneri.</b> \xABSotuv\xBB sahifasidagi qidiruv maydoni doim faol turadi. Skaner kodni o'qisa, tovar savatga o'zi tushadi. Yangi tovarni qo'shishda \xABShtrix-kod\xBB maydoniga bosib, skanerni tovarga tuting.</div>
  </div></div>${xRcpPanel()}${xLblPanel()}`;
}
function openModal(n, e, t) {
  qsel("#modalRoot").innerHTML =
    `<div class="modal-bg" data-close="bg"><div class="modal" role="dialog" aria-modal="true" aria-label="${esc(n)}"><div class="mh"><h3>${esc(n)}</h3><button class="btn sm" data-close="x" aria-label="Yopish">\u2715</button></div><div class="mb">${e}</div>${t ? `<div class="mf">${t}</div>` : ""}</div></div>`;
  let i = qsel("#modalRoot input, #modalRoot select");
  i && i.focus();
}
var closeModal = () => {
  qsel("#modalRoot").innerHTML = "";
};
qsel("#modalRoot").addEventListener("click", (n) => {
  let e = n.target.closest("[data-close]");
  e && (e.dataset.close === "x" || n.target === e) && closeModal();
});
document.addEventListener("keydown", (n) => {
  n.key === "Escape" && qsel("#modalRoot").innerHTML && closeModal();
});
function jy(n) {
  ((n = n || {}),
    (state.mpImg = void 0),
    (state._mpOrig = null),
    (state._mpPrev = void 0),
    (state.mpBars = [...(n.barcodes || [])]),
    (state.mpBarsPid = n.id || ""),
    openModal(
      n.id ? "Tovarni tahrirlash" : "Yangi tovar",
      `<div class="fg">
    <div class="imgedit"><span id="mpImgBox">${n.img ? `<img src="${n.img}" alt="">` : `<span class="ph">Rasm yo'q</span>`}</span>
      <span style="display:grid;gap:6px"><label class="btn" for="mpImg" style="display:inline-block;text-align:center">\u{1F4F7} Rasm olish / tanlash<input type="file" id="mpImg" accept="image/*" hidden></label><button type="button" class="btn sm" data-act="mpimgdel">Rasmni olib tashlash</button>${xImgTools()}</span></div><div id="mpAi" style="grid-column:1/-1" hidden></div>
    <label class="l" for="mpName" style="grid-column:1/-1">Nomi<input id="mpName" class="f" value="${esc(n.name || "")}"></label>
    <label class="l" for="mpBar">Shtrix-kod<span class="inrow"><input id="mpBar" class="f num" value="${esc(n.barcode || "")}" placeholder="Skanerlang">${hasCamScanner() ? `<button type="button" class="btn sm" data-act="mpbarcam" aria-label="Kamera bilan o'qish">\u{1F4F7}</button>` : ""}<button type="button" class="btn sm" data-x="mpcode" title="Kodi yo'q tovarga kassa o'zi kod beradi">\u{1F522} Kod berish</button></span><span class="muted" style="font-size:12px;font-weight:400">Bo'sh qolsa, saqlashda kassa o'zi kod beradi</span><span id="mpBarDup" role="alert" style="font-size:13px;font-weight:400;color:var(--danger,#c62828)" hidden></span></label>
    <div style="grid-column:1/-1"><div class="l">Qo'shimcha shtrix-kodlar <span class="muted" style="font-weight:400">— shu tovar boshqa zavodda ishlab chiqarilgan bo'lsa</span></div><div id="mpBarsBox" style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0">${mpBarsChips()}</div><span class="inrow"><input id="mpBarAdd" class="f num" placeholder="Skanerlang yoki yozib Enter bosing" autocomplete="off"><button type="button" class="btn sm" data-mpbar="add">+ Qo'shish</button>${hasCamScanner() ? '<button type="button" class="btn sm" data-mpbar="cam" aria-label="Kamera bilan o\'qish">\u{1F4F7}</button>' : ""}</span></div>
    <label class="l" for="mpCat">Toifa<input id="mpCat" class="f" value="${esc(n.cat || "")}" placeholder="Atir, gel, kosmetika\u2026"></label>
    ${xCan("seeCost") ? `<label class="l" for="mpCost">Kirim narxi<input id="mpCost" class="f num" value="${n.cost ?? ""}" inputmode="numeric"></label>` : `<input type="hidden" id="mpCost" value="${n.cost ?? ""}">`}
    <label class="l" for="mpPrice">Sotuv narxi<input id="mpPrice" class="f num" value="${n.price ?? ""}" inputmode="numeric"></label>
    <label class="l" for="mpQty">${n.id ? "Haqiqiy qoldiq (sanab chiqilgan)" : "Boshlang'ich qoldiq (dona)"}<input id="mpQty" class="f num" value="${n.qty ?? ""}" inputmode="decimal" ${xCan("editStock") ? "" : "readonly title=\"Qoldiqni o'zgartirishga ruxsat yo'q \u2014 kirim orqali qo'shiladi\""}></label>
    ${n.id ? `<label class="l" for="mpWhy">Qoldiq o'zgarsa \u2014 sababi<input id="mpWhy" class="f" placeholder="Inventarizatsiya, singan, qaytdi\u2026"></label>` : ""}
    ${xExpField(n)}
    <label class="l" for="mpMin">Kam qoldi deb ogohlantirish (dona)<input id="mpMin" class="f num" value="${n.min ?? 3}" inputmode="numeric"></label></div>`,
      `${n.id ? `<button class="btn danger" data-delp="${esc(n.id)}">Arxivga olish</button><span class="spacer"></span>` : ""}<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-savep="${esc(n.id || "")}">Saqlash</button>`,
    ));
}
function Ky(n) {
  ((n = n || {}),
    openModal(
      n.id ? "Mijozni tahrirlash" : "Yangi mijoz",
      `<div class="fg">
   <label class="l" for="mcName">Ism<input id="mcName" class="f" value="${esc(n.name || "")}"></label>
   <label class="l" for="mcPhone">Telefon<input id="mcPhone" class="f num" value="${esc(n.phone || "")}" placeholder="+998"></label>
   <label class="l" for="mcDisc">Doimiy chegirma (%)<input id="mcDisc" class="f num" value="${n.discount ?? ""}" inputmode="decimal" placeholder="0"></label>
   ${n.id || !isOwner() ? "" : `<label class="l" for="mcDebt">Eski qarzi (bo'lsa)<input id="mcDebt" class="f num" inputmode="numeric" placeholder="0"></label>`}
   <label class="l" for="mcBday">Tug'ilgan kuni (yilini taxminiy qo'ysangiz ham bo'ladi)<input id="mcBday" type="date" class="f" value="${esc(n.bday || "")}"></label>
   <label class="l" for="mcNote" style="grid-column:1/-1">Izoh<input id="mcNote" class="f" value="${esc(n.note || "")}"></label></div>`,
      `<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-savec="${esc(n.id || "")}">Saqlash</button>`,
    ));
}
function OT(n) {
  let e = state.clients[n];
  if (!e) return;
  let t = state.sales.filter((s) => s.clientId === n),
    i = state.payments.filter((s) => s.kind === "client" && s.refId === n),
    r = [
      ...t.map((s) => ({
        ts: s.ts,
        t: `Xarid \u2116${s.no || ""} \xB7 ${money(s.total)}`,
        d: num(s.debt) ? "+" + money(s.debt) : "",
      })),
      ...i.map((s) => ({
        ts: s.ts,
        t: `To'lov${s.note ? " \xB7 " + s.note : ""}`,
        d: "\u2212" + money(s.amount),
        p: s,
      })),
    ].sort((s, o) => o.ts - s.ts);
  openModal(
    e.name,
    `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><span class="num">${esc(e.phone || "")}</span>${num(e.discount) ? `<span class="pill ok">${num(e.discount)}% chegirma</span>` : ""}${e.tgId ? '<span class="pill ok">Telegram botda</span>' : ""}<span class="spacer"></span>${num(e.cashback) > 0 ? `<span class="pill ok num">Keshbek: ${money(e.cashback)}</span>` : ""}${num(e.debt) > 0 ? `<span class="pill debt num">Qarzi: ${money(e.debt)}</span>` : `<span class="pill ok">Qarzi yo'q</span>`}</div>
   <div class="tbl-wrap"><table class="t"><thead><tr><th>Sana</th><th>Amal</th><th class="r">Qarzga</th></tr></thead><tbody>${r.map((s) => `<tr><td class="num">${fmtDateTime(s.ts)}</td><td>${esc(s.t)}${s.p ? xPayBtn(s.p) : ""}</td><td class="r num">${s.d}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Tarix yo'q</td></tr>`}</tbody></table></div>`,
    `<button class="btn" data-editc="${esc(n)}">Tahrirlash</button><span class="spacer"></span>${num(e.debt) > 0 ? `<button class="btn warn" data-cpay="${esc(n)}">To'lov qabul qilish</button>` : ""}<button class="btn primary" data-sellto="${esc(n)}">Shu mijozga sotish</button>`,
  );
}
function Gy(n, e) {
  let t = n === "client" ? state.clients[e] : state.suppliers[e];
  t &&
    openModal(
      n === "client" ? `${t.name} \u2014 qarz to'lovi` : `${t.name} \u2014 men to'lov qildim`,
      `<div class="note">Hozirgi qarz: <b class="num">${money(t.debt)}</b> so'm</div>
   <div class="fg"><label class="l" for="pyAmt">Summa<input id="pyAmt" class="f num" inputmode="numeric" value="${Math.max(0, num(t.debt))}"></label>
   <label class="l" for="pyType">Turi<select id="pyType" class="f"><option>Naqd</option><option>Karta / Click</option><option>Bank o'tkazma</option></select></label></div>
   <label class="l" for="pyNote">Izoh<input id="pyNote" class="f"></label>`,
      `<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-dopay="${n}|${esc(e)}">Saqlash</button>`,
    );
}
function VT(n) {
  ((n = n || {}),
    openModal(
      n.id ? "Yetkazib beruvchini tahrirlash" : "Yangi yetkazib beruvchi",
      `<div class="fg"><label class="l" for="msName">Nomi<input id="msName" class="f" value="${esc(n.name || "")}"></label>
   <label class="l" for="msPhone">Telefon<input id="msPhone" class="f num" value="${esc(n.phone || "")}"></label>
   ${n.id ? "" : `<label class="l" for="msDebt">Hozirgi qarzim (bo'lsa)<input id="msDebt" class="f num" inputmode="numeric" placeholder="0"></label>`}</div>`,
      `<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-saves="${esc(n.id || "")}">Saqlash</button>`,
    ));
}
function LT(n) {
  let e = state.suppliers[n];
  if (!e) return;
  let t = state.purchases.filter((s) => s.supplierId === n),
    i = state.payments.filter((s) => s.kind === "supplier" && s.refId === n),
    r = [
      ...t.map((s) => ({
        ts: s.ts,
        t: `Kirim: ${(s.items || []).length} xil tovar \xB7 ${money(s.total)}`,
        d: num(s.debt) ? "+" + money(s.debt) : "",
      })),
      ...i.map((s) => ({
        ts: s.ts,
        t: `To'lov${s.note ? " \xB7 " + s.note : ""}`,
        d: "\u2212" + money(s.amount),
        p: s,
      })),
    ].sort((s, o) => o.ts - s.ts);
  openModal(
    e.name,
    `<div style="display:flex;gap:8px;align-items:center"><span class="num">${esc(e.phone || "")}</span><span class="spacer"></span>${num(e.debt) > 0 ? `<span class="pill debt num">Mening qarzim: ${money(e.debt)}</span>` : `<span class="pill ok">Qarz yo'q</span>`}</div>
   <div class="tbl-wrap"><table class="t"><thead><tr><th>Sana</th><th>Amal</th><th class="r">Qarzga</th></tr></thead><tbody>${r.map((s) => `<tr><td class="num">${fmtDateTime(s.ts)}</td><td>${esc(s.t)}${s.p ? xPayBtn(s.p) : ""}</td><td class="r num">${s.d}</td></tr>`).join("") || `<tr><td colspan="3" class="muted">Tarix yo'q</td></tr>`}</tbody></table></div>`,
    `<span class="spacer"></span>${num(e.debt) > 0 ? `<button class="btn warn" data-spay="${esc(n)}">To'lov qildim</button>` : ""}<button class="btn primary" data-intakefor="${esc(n)}">Yangi kirim</button>`,
  );
}
var intake = null;
function openIntake(n) {
  ((intake =
    intake && intake.open && !intake.fixOf
      ? intake
      : {
          open: !0,
          supplierId: n || "",
          lines: [],
          paid: "",
        }),
    n && (intake.supplierId = n),
    renderIntakeModal());
}
function renderIntakeModal() {
  let n = Object.values(state.suppliers).sort((t, i) => (t.name || "").localeCompare(i.name || "")),
    e = intake.lines.reduce((t, i) => t + num(i.qty) * num(i.cost), 0);
  openModal(
    intake.fixOf ? "\u270F\uFE0F Kirimni tuzatish" : "Kirim \u2014 tovar qabul qilish",
    `${intake.fixOf ? `<div class="note" style="margin-bottom:8px">Asl kirim: <b>${fmtDateTime(intake.fixSrc.ts)}</b> \xB7 qabul qilgan: <b>${esc(intake.fixSrc.seller || "")}</b>${isOwner() ? "" : ` \xB7 tuzatish uchun qoldi: <b>${xFixLeftTxt(intake.fixSrc)}</b>`}. Soni, narxi, muddatni to'g'rilang, keraksiz tovarni \xD7 bilan olib tashlang. Qoldiq va qarz farq bo'yicha o'zi to'g'rilanadi.</div><label class="l" for="fxWhyIn" style="margin-bottom:8px">Tuzatish sababi (majburiy)<input id="fxWhyIn" class="f" value="${esc(intake.why || "")}" placeholder="Masalan: soni xato yozilgan"></label>` : `<div class="note" style="margin-bottom:8px">\u{1F464} Qabul qiluvchi: <b>${esc(state.seller || "")}</b> \xB7 ${fmtDateTime(Date.now())}</div>`}<label class="l" for="inSup">Yetkazib beruvchi<select id="inSup" class="f"><option value="">\u2014 tanlang \u2014</option>${n.map((t) => `<option value="${esc(t.id)}" ${t.id === intake.supplierId ? "selected" : ""}>${esc(t.name)}</option>`).join("")}</select></label>
   <label class="l" for="inFind">Tovar qo'shish (nomi yoki shtrix-kod)<input id="inFind" class="f" autocomplete="off" placeholder="Qidirish yoki skanerlash"></label><div id="inSug"></div>
   <div class="tbl-wrap"><table class="t"><thead><tr><th>Tovar</th><th class="r">Soni</th><th class="r">Kirim narxi</th><th>Yaroqlilik muddati</th><th class="r">Summa</th><th></th></tr></thead><tbody>
   ${intake.lines.map((t, i) => `<tr><td>${esc(t.name)}</td><td class="r"><input class="f num" style="width:80px;text-align:right" data-iq="${i}" value="${t.qty}"></td><td class="r"><input class="f num" style="width:110px;text-align:right" data-ic="${i}" value="${t.cost}"></td><td><input type="date" class="f" style="width:150px" data-iexp="${i}" value="${esc(t.exp || "")}"></td><td class="r num">${money(num(t.qty) * num(t.cost))}</td><td><button class="btn sm danger" data-irm="${i}" aria-label="Olib tashlash">\xD7</button></td></tr>`).join("") || `<tr><td colspan="6" class="muted">Tovar qo'shilmagan</td></tr>`}
   </tbody></table></div>
   <div class="fg"><div class="note">Jami: <b class="num">${money(e)}</b> so'm</div><label class="l" for="inPaid">Hozir to'ladim<input id="inPaid" class="f num" value="${esc(intake.paid)}" inputmode="numeric" placeholder="0"></label></div>
   <div class="note">Qolgan <b class="num">${money(Math.max(0, e - num(intake.paid)))}</b> so'm yetkazib beruvchiga qarzimga yoziladi. Tovarlar qoldig'i ko'payadi.</div>`,
    `<button class="btn" data-act="intakecancel">Bekor qilish</button><button class="btn primary" data-act="intakesave" ${!intake.supplierId || !intake.lines.length ? "disabled" : ""}>${intake.fixOf ? "Tuzatishni saqlash" : "Kirimni saqlash"}</button>`,
  );
}
function Wy(n) {
  let e = n >= 0 ? state.settings.staff[n] : null;
  openModal(
    e ? `${e.name} \u2014 profil` : "Yangi profil",
    `<div class="fg">
   <label class="l" for="stName">Ismi<input id="stName" class="f" value="${esc(e ? e.name : "")}"></label>
   <label class="l" for="stLogin">Login (lotin harflari, raqam)<input id="stLogin" class="f" autocomplete="off" autocapitalize="none" value="${esc((e && e.login) || "")}"></label>
   <label class="l" for="stRole">Roli<select id="stRole" class="f" ${e && e.main ? "disabled" : ""}><option value="seller" ${!e || e.role !== "owner" ? "selected" : ""}>Sotuvchi</option><option value="owner" ${e && e.role === "owner" ? "selected" : ""}>Rahbar</option></select></label>
   <label class="l" for="stPw">${e ? "Yangi parol (o'zgartirmasangiz bo'sh qoldiring)" : "Parol (kamida 6 belgi)"}<input id="stPw" class="f" type="password" autocomplete="new-password"></label>
   <label class="l" for="stPw2">Parolni takrorlang<input id="stPw2" class="f" type="password" autocomplete="new-password"></label></div>
   ${xPermForm(e)}
   <div class="note">Rahbar profili hamma bo'limlarni ko'radi va boshqaradi. Sotuvchi faqat sotadi, qoldiqni o'zgartira olmaydi.</div>`,
    `<button class="btn" data-close="x">Bekor qilish</button><button class="btn primary" data-act="savestaff" data-ix="${n}">Saqlash</button>`,
  );
}
async function MT(n) {
  if (!isOwner()) {
    toast("Faqat rahbar");
    return;
  }
  let e = [...(state.settings.staff || [])],
    t = n >= 0 ? e[n] : null,
    i = qsel("#stName").value.trim(),
    r = normText(qsel("#stLogin").value),
    s = t && t.main ? "owner" : qsel("#stRole").value,
    o = qsel("#stPw").value,
    c = qsel("#stPw2").value;
  if (!i) {
    toast("Ismini yozing");
    return;
  }
  if (!/^[a-z0-9._-]{3,30}$/.test(r)) {
    toast("Login 3\u201330 belgi: lotin harflari, raqam, . _ -");
    return;
  }
  if (e.some((f, p) => p !== n && normText(f.login) === r)) {
    toast("Bu login band \u2014 boshqasini tanlang");
    return;
  }
  if (!t || o) {
    if (o.length < 6) {
      toast("Parol kamida 6 belgi bo'lsin");
      return;
    }
    if (o !== c) {
      toast("Parollar bir xil emas");
      return;
    }
    if (s === "owner" && !xStrong(o)) {
      toast("Rahbar paroli kamida 8 belgi bo'lsin va harf hamda raqam aralash bo'lsin");
      return;
    }
  }
  if (t && t.role === "owner" && s !== "owner" && e.filter((f) => f.role === "owner" && !f.off).length < 2) {
    toast("Kamida bitta rahbar qolishi kerak");
    return;
  }
  let l = qsel('[data-act="savestaff"]');
  l && (l.disabled = !0);
  let h = {
    ...(t || {
      id: newId(),
      created: Date.now(),
    }),
    name: i,
    login: r,
    role: s,
    perms: xPermRead(),
  };
  if (o) {
    let f = await hashPassword(o);
    ((h = {
      ...h,
      ...f,
    }),
      delete h.pinHash,
      h.main &&
        trackWrite(
          fsSetDoc(fsDoc(fire.db, "secret", "owner"), {
            pinHash: await legacyHash(o),
          }),
        ));
  }
  (n < 0 ? e.push(h) : (e[n] = h),
    await dbUpdate("meta", "settings", {
      staff: e,
    }),
    closeModal(),
    toast("Saqlandi"),
    t && t.id && state.meId === t.id && ((state.seller = i), renderHeader()));
}
async function FT() {
  openModal("Qoldiq o'zgarishlari tarixi", '<div class="muted">Yuklanmoqda\u2026</div>');
  let e = (
    await fsGetDocs(fsQuery(fsCollection(fire.db, "stockLog"), fsOrderBy("ts", "desc"), fsLimit(300)))
  ).docs.map((t) => t.data());
  qsel("#modalRoot .mb").innerHTML =
    `<div class="note">Sotuv va kirimdan tashqari qoldiqqa qilingan har bir o'zgarish shu yerda yoziladi.</div><div class="tbl-wrap"><table class="t"><thead><tr><th>Sana</th><th>Tovar</th><th class="r">Edi \u2192 Bo'ldi</th><th>Kim</th><th>Sababi</th></tr></thead><tbody>${e.map((t) => `<tr><td class="num">${fmtDateTime(t.ts)}</td><td>${esc(t.name)}</td><td class="r num">${money(t.from)} \u2192 ${money(t.to)}</td><td>${esc(t.who || "")}</td><td>${esc(t.why || "")}</td></tr>`).join("") || `<tr><td colspan="5" class="muted">Hali o'zgarish yo'q</td></tr>`}</tbody></table></div>`;
}
function receiptText(n) {
  let t = "-".repeat(32),
    i = state.settings,
    r = (c, l) => {
      ((c = String(c)), (l = String(l)));
      let h = Math.max(1, 32 - c.length - l.length);
      return c + " ".repeat(h) + l;
    },
    s = (c) => {
      c = String(c);
      let l = Math.max(0, Math.floor((32 - c.length) / 2));
      return " ".repeat(l) + c;
    },
    o = [
      s((i.shopName || DEF_SHOP).toUpperCase()),
      r("Chek \u2116:", n.no),
      r("Kassa:", n.seller || ""),
      r("Vaqt:", fmtDateTime(n.ts)),
    ];
  return (
    n.clientName &&
      (o.push(r("Mijoz:", n.clientName)),
      n.clientPhone && o.push(r("Tel:", n.clientPhone)),
      o.push(r("Avvalgi qarz:", money(n.debtBefore || 0)))),
    o.push(t),
    (n.items || []).forEach((c, l) => {
      (o.push(`${l + 1} || ${c.name}`),
        o.push(r("", `${c.qty} x ${money(c.price)} = ${money(c.qty * c.price)}`)));
    }),
    o.push(
      t,
      r("Dona:", money((n.items || []).reduce((c, l) => c + num(l.qty), 0))),
      r("Jami:", money(n.sub)),
    ),
    num(n.discount) && o.push(r("Chegirma:", "-" + money(n.discount))),
    o.push(r("SUMMA:", money(n.total))),
    num(n.cbUsed) && o.push(r("Keshbekdan:", money(n.cbUsed))),
    num(n.cert) && o.push(r("Sertifikat:", money(n.cert))),
    num(n.cash) && o.push(r("Naqd:", money(n.cash))),
    num(n.card) && o.push(r("Karta:", money(n.card))),
    num(n.change) && o.push(r("Qaytim:", money(n.change))),
    n.clientName &&
      (num(n.debt) && o.push(r("Qarzga:", money(n.debt))),
      o.push(r("Qarz qoldig'i:", money(n.debtAfter || 0))),
      (num(n.cbEarned) || num(n.cbUsed)) &&
        (o.push(r("Keshbek:", "+" + money(n.cbEarned || 0))),
        o.push(r("Keshbek qoldig'i:", money(n.cbAfter || 0))))),
    o.push(t),
    i.phone && o.push(s(i.phone)),
    i.footer && o.push(s(i.footer)),
    o.join(`
`)
  );
}
function hv(n) {
  ((state._lastSale = n),
    openModal(
      `Chek \u2116${n.no}`,
      `<div class="receipt">${esc(receiptText(n))}</div>`,
      `${xRetBtn(n)}<button class="btn" data-close="x">Yopish <kbd>Esc</kbd></button><button class="btn primary" data-print="${esc(n.id)}">Chekni chiqarish <kbd>Enter</kbd></button>`,
    ));
  let e = qsel("[data-print]");
  e && e.focus();
}
function dvDialog(n) {
  let e = state.settings.paper === "58",
    t = `<!doctype html><html><head><meta charset="utf-8"><title>Chek ${n.no}</title><style>@page{size:${e ? "58mm" : "80mm"} auto;margin:2mm}body{margin:0;font-family:"Courier New",monospace;font-size:${e ? "9px" : "12px"};font-weight:600;width:${e ? "54mm" : "76mm"}}pre{white-space:pre-wrap;margin:0;font-family:inherit}</style></head><body><pre>${esc(receiptText(n))}</pre></body></html>`,
    i = document.getElementById("printFrame");
  (i && i.remove(),
    (i = document.createElement("iframe")),
    (i.id = "printFrame"),
    i.setAttribute("aria-hidden", "true"),
    (i.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0"),
    document.body.appendChild(i));
  let r = i.contentDocument;
  (r.open(),
    r.write(t),
    r.close(),
    setTimeout(() => {
      try {
        (i.contentWindow.focus(), i.contentWindow.print());
      } catch {
        toast("Chop etib bo'lmadi");
      }
    }, 200));
}
async function fv() {
  let n = cartTotals();
  if (!state.cart.length) return;
  let e = state.cartClient ? state.clients[state.cartClient] : null;
  if (n.debt && !xCan("debt")) {
    toast("Qarzga sotishga ruxsatingiz yo'q — to'liq to'lov oling");
    return;
  }
  if (n.debt && !e) {
    toast("Qarzga sotish uchun mijozni tanlang");
    return;
  }
  let t = nextReceiptNo(),
    i = newId(),
    r = {
      no: t,
      ts: Date.now(),
      seller: state.seller || "",
      items: state.cart.map((o) => ({
        pid: o.pid,
        name: o.name,
        qty: num(o.qty),
        price: num(o.price),
        cost: num(o.cost),
      })),
      sub: n.sub,
      discount: n.disc,
      promos: n.promo.list,
      cert: n.cert,
      certId: n.cert ? state.pay.cert : null,
      total: n.total,
      cash: Math.max(0, n.cash - n.change),
      card: n.card,
      change: n.change,
      debt: n.debt,
      cbUsed: n.cb,
      cbEarned: n.cbEarn,
      cbAfter: e ? Math.max(0, num(e.cashback)) - n.cb + n.cbEarn : 0,
      clientId: e ? e.id : null,
      clientName: e ? e.name : "",
      clientPhone: (e && e.phone) || "",
      debtBefore: e ? num(e.debt) : 0,
      debtAfter: e ? num(e.debt) + n.debt : 0,
    },
    s = qsel('[data-act="sell"]');
  s && (s.disabled = !0);
  try {
    await dbSet("sales", i, r);
    await xAfterSale(r, i);
    for (let o of state.cart)
      state.products[o.pid] &&
        (await dbUpdate("products", o.pid, {
          qty: incBy(-num(o.qty)),
        }));
    (e &&
      (n.debt || n.cb || n.cbEarn) &&
      (await dbUpdate("clients", e.id, {
        ...(n.debt
          ? {
              debt: incBy(n.debt),
            }
          : {}),
        ...(n.cbEarn - n.cb
          ? {
              cashback: incBy(n.cbEarn - n.cb),
            }
          : {}),
        lastRefCol: "sales",
        lastRefId: i,
        lastRefTs: r.ts,
      })),
      state.pendingOrder &&
        (await dbUpdate("orders", state.pendingOrder, {
          status: "done",
          saleNo: t,
          doneTs: Date.now(),
          by: state.seller || "",
        }),
        (state.pendingOrder = null)),
      (state.cart = []),
      (state.cartClient = null),
      (state.discount = {
        type: "pct",
        val: 0,
      }),
      (state.pay = {
        cash: "",
        card: "",
        cb: "",
      }),
      (state.q = ""),
      (state.sstep = 1),
      render(!0),
      toast(`Sotildi \xB7 ${money(n.total)} so'm`),
      xTgPost("web_app_trigger_haptic_feedback", { type: "notification", notification_type: "success" }),
      hv({
        id: i,
        ...r,
      }),
      state.settings.autoPrint &&
        dv({
          id: i,
          ...r,
        }));
  } catch (o) {
    (s && (s.disabled = !1),
      toast(
        o && o.code === "quota_exceeded"
          ? "Baza to'ldi: eski cheklarni arxivlash kerak"
          : "Saqlab bo'lmadi, qayta urinib ko'ring",
      ));
  }
}
document.addEventListener("click", async (n) => {
  let e = n.target.closest("button, tr[data-editp], tr[data-client], tr[data-supp], div[data-receipt]");
  if (!e) return;
  let t = e.dataset;
  if (t.add) {
    (xTouch() && document.activeElement && document.activeElement.blur && document.activeElement.blur(),
      addToCart(state.products[t.add]),
      (state.q = ""),
      render(!0));
    return;
  }
  if (t.rm != null) {
    (state.cart.splice(+t.rm, 1), render());
    return;
  }
  if (t.inc != null) {
    ((state.cart[+t.inc].qty = num(state.cart[+t.inc].qty) + 1), render());
    return;
  }
  if (t.dec != null) {
    let r = state.cart[+t.dec];
    ((r.qty = num(r.qty) - 1), r.qty <= 0 && state.cart.splice(+t.dec, 1), render());
    return;
  }
  if (t.dt) {
    ((state.discount.type = t.dt), render());
    return;
  }
  if (t.tf) {
    ((state.tf = t.tf), render());
    return;
  }
  if (t.cf) {
    ((state.cf = t.cf), render());
    return;
  }
  if (t.rep) {
    if (((state.report = t.rep), t.rep === "custom" && !state.repFrom)) {
      let r = new Date();
      ((state.repTo = fmtDay(r)), r.setDate(1), (state.repFrom = fmtDay(r)));
    }
    render();
    return;
  }
  if (t.pickc) {
    state.cartClient = t.pickc;
    let r = state.clients[t.pickc];
    (r &&
      num(r.discount) &&
      (state.discount = {
        type: "pct",
        val: num(r.discount),
      }),
      render());
    return;
  }
  if (t.editp) {
    xCan("editProd") && jy(state.products[t.editp]);
    return;
  }
  if (t.client && e.tagName === "TR") {
    if (n.target.closest("button")) return;
    OT(t.client);
    return;
  }
  if (t.supp && e.tagName === "TR") {
    if (n.target.closest("button")) return;
    LT(t.supp);
    return;
  }
  if (t.editc) {
    Ky(state.clients[t.editc]);
    return;
  }
  if (t.cpay) {
    Gy("client", t.cpay);
    return;
  }
  if (t.spay) {
    Gy("supplier", t.spay);
    return;
  }
  if (t.sellto) {
    state.cartClient = t.sellto;
    let r = state.clients[t.sellto];
    (r &&
      num(r.discount) &&
      (state.discount = {
        type: "pct",
        val: num(r.discount),
      }),
      closeModal(),
      switchTab("sotuv"));
    return;
  }
  if (t.receipt) {
    let r = state.sales.find((s) => s.id === t.receipt);
    r && hv(r);
    return;
  }
  if (t.print) {
    let r = state.sales.find((s) => s.id === t.print) || state._lastSale;
    r && dv(r);
    return;
  }
  if (t.act === "backup") {
    rT();
    return;
  }
  if (t.act === "csv") {
    let [r, s] = reportRange(state.report),
      o = rangeData(r, s);
    if (!o.ready) {
      toast("Hali yuklanmoqda\u2026");
      return;
    }
    oT(o.sales);
    return;
  }
  if (t.act === "doimport") {
    try {
      await sT(state._imp);
    } catch {
      toast("Bu fayl Eco Kassa zaxirasi emas");
    }
    return;
  }
  if (t.of) {
    ((state.of = t.of), render());
    return;
  }
  if (t.bp) {
    ((state.bp = t.bp), store.set("eco.bp", t.bp), render());
    return;
  }
  if (t.ordacc) {
    await dbUpdate("orders", t.ordacc, {
      status: "accepted",
      by: state.seller || "",
    });
    return;
  }
  if (t.ordcan) {
    if (e.dataset.confirm !== "1") {
      ((e.dataset.confirm = "1"), (e.textContent = "Rostdanmi? Yana bosing"));
      return;
    }
    await dbUpdate("orders", t.ordcan, {
      status: "cancelled",
      by: state.seller || "",
    });
    return;
  }
  if (t.ordsell) {
    let r = state.orders.find((s) => s.id === t.ordsell);
    r && kT(r);
    return;
  }
  if (t.editstaff != null) {
    isOwner() && Wy(+t.editstaff);
    return;
  }
  if (t.staffoff != null && isOwner()) {
    let r = [...(state.settings.staff || [])],
      s = {
        ...r[+t.staffoff],
      };
    ((s.off = !s.off),
      (r[+t.staffoff] = s),
      await dbUpdate("meta", "settings", {
        staff: r,
      }));
    return;
  }
  if (t.intakefor && isOwner()) {
    ((intake = null), openIntake(t.intakefor));
    return;
  }
  if (t.addi) {
    let r = state.products[t.addi];
    (r &&
      !intake.lines.find((o) => o.pid === r.id) &&
      intake.lines.push({
        pid: r.id,
        name: r.name,
        qty: 1,
        cost: num(r.cost),
      }),
      renderIntakeModal());
    let s = qsel("#inFind");
    s && s.focus();
    return;
  }
  if (t.irm != null) {
    (intake.lines.splice(+t.irm, 1), renderIntakeModal());
    return;
  }
  if (t.delp && isOwner()) {
    if (e.dataset.confirm !== "1") {
      ((e.dataset.confirm = "1"), (e.textContent = "Rostdan arxivga olinsinmi? Yana bosing"));
      return;
    }
    (await dbUpdate("products", t.delp, {
      archived: !0,
    }),
      closeModal(),
      toast("Tovar arxivga olindi"));
    return;
  }
  if (t.savep != null) {
    let r = qsel("#mpName").value.trim();
    if (!r) {
      toast("Tovar nomini yozing");
      return;
    }
    if (xDeny(t.savep ? "editProd" : "addProd")) return;
    let dupHit = prodDupOf([qsel("#mpBar").value, ...mpBarsFinal()], t.savep || "");
    if (dupHit) {
      mpDupHint();
      toast(
        t.savep
          ? `\u26D4 ${dupHit.code} kodi \xAB${dupHit.product.name}\xBB tovarida bor`
          : `\u26D4 Bu tovar bor: \xAB${dupHit.product.name}\xBB \u2014 qayta qo'shilmaydi. Yangi kelganini \xABKirim\xBB qiling`,
      );
      return;
    }
    let twin = !t.savep && prodNameTwin(r, "");
    if (twin && e.dataset.twin !== "1") {
      ((e.dataset.twin = "1"), (e.textContent = "Baribir saqlash"));
      toast(`\u26A0\uFE0F Shu nomli tovar bor: \xAB${twin.name}\xBB. Boshqa tovar bo'lsa \u2014 yana bosing`);
      return;
    }
    let s = {
        name: r,
        barcode: xAutoCode(qsel("#mpBar").value, mpBarsFinal()),
        barcodes: mpBarsFinal(),
        ...xExpPatch(t.savep),
        cat: qsel("#mpCat").value.trim(),
        cost: num(qsel("#mpCost").value),
        price: num(qsel("#mpPrice").value),
        min: num(qsel("#mpMin").value) || 3,
        ...(state.mpImg !== void 0
          ? {
              img: state.mpImg,
            }
          : {}),
      },
      o = num(qsel("#mpQty").value);
    xCan("editStock") || (o = t.savep ? num(state.products[t.savep].qty) : 0);
    if (t.savep) {
      let c = state.products[t.savep],
        l = o - num(c.qty);
      (await dbUpdate("products", t.savep, {
        ...s,
        ...(l
          ? {
              qty: incBy(l),
            }
          : {}),
      }),
        l &&
          (await dbSet("stockLog", newId(), {
            pid: t.savep,
            name: r,
            from: num(c.qty),
            to: o,
            delta: l,
            why: (qsel("#mpWhy") || {}).value || "",
            who: state.seller,
            ts: Date.now(),
          })));
    } else {
      let c = newId();
      (await dbSet("products", c, {
        ...s,
        qty: o,
        created: Date.now(),
      }),
        o &&
          (await dbSet("stockLog", newId(), {
            pid: c,
            name: r,
            from: 0,
            to: o,
            delta: o,
            why: "Yangi tovar",
            who: state.seller,
            ts: Date.now(),
          })));
    }
    (closeModal(), toast("Saqlandi"), xAfterAutoCode(o));
    return;
  }
  if (t.savec != null) {
    let r = qsel("#mcName").value.trim();
    if (!r) {
      toast("Mijoz ismini yozing");
      return;
    }
    let s = t.savec || newId(),
      o = state.clients[s] || {},
      c = {
        ...o,
      };
    delete c.id;
    let pfo = {
      name: r,
      phone: qsel("#mcPhone").value.trim(),
      discount: num(qsel("#mcDisc").value),
      note: qsel("#mcNote").value.trim(),
      bday: (qsel("#mcBday") || {}).value || "",
    };
    await (t.savec && o.id
      ? dbUpdate("clients", s, pfo)
      : dbSet("clients", s, {
          ...c,
          ...pfo,
          debt: num((qsel("#mcDebt") || {}).value),
          created: o.created || Date.now(),
        }));
    (closeModal(),
      toast("Mijoz saqlandi"),
      state._pickAfter && ((state.cartClient = s), (state._pickAfter = !1), render()));
    return;
  }
  if (t.saves != null) {
    let r = qsel("#msName").value.trim();
    if (!r) {
      toast("Nomini yozing");
      return;
    }
    if (!isOwner()) {
      toast("Faqat do'kon egasi");
      return;
    }
    let s = t.saves || newId(),
      o = state.suppliers[s] || {};
    (await dbSet("suppliers", s, {
      name: r,
      phone: qsel("#msPhone").value.trim(),
      debt: t.saves ? num(o.debt) : num((qsel("#msDebt") || {}).value),
    }),
      closeModal(),
      toast("Saqlandi"));
    return;
  }
  if (t.dopay) {
    let [r, s] = t.dopay.split("|"),
      o = num(qsel("#pyAmt").value);
    if (o <= 0) {
      toast("Summani kiriting");
      return;
    }
    let c = r === "client" ? "clients" : "suppliers",
      l = state[c][s];
    let pid = newId(),
      pts = Date.now();
    (await dbSet("payments", pid, {
      kind: r,
      refId: s,
      amount: o,
      method: qsel("#pyType").value,
      note: qsel("#pyNote").value.trim(),
      ts: pts,
      seller: state.seller || "",
    }),
      await dbUpdate(c, s, {
        debt: incBy(-o),
        ...(c === "clients"
          ? {
              lastRefCol: "payments",
              lastRefId: pid,
              lastRefTs: pts,
            }
          : {}),
      }),
      closeModal(),
      toast("To'lov saqlandi"));
    return;
  }
  let i = t.act;
  if (i === "hold") return void holdCart();
  if (i === "unhold") return void unholdCart(t.hid);
  if (i === "delhold") return void dropHeld(t.hid);
  if (i === "clear")
    ((state.pendingOrder = null),
      (state.cart = []),
      (state.pay = {
        cash: "",
        card: "",
        cb: "",
      }),
      (state.discount = {
        type: "pct",
        val: 0,
      }),
      render(!0));
  else if (i === "unclient") ((state.cartClient = null), render());
  else if (i === "allcash") {
    let r = cartTotals();
    ((state.pay = {
      cert: state.pay.cert,
      cb: state.pay.cb,
      cash: String(r.total - r.cb - r.cert),
      card: "",
    }),
      render());
  } else if (i === "allcard") {
    let r = cartTotals();
    ((state.pay = {
      cert: state.pay.cert,
      cb: state.pay.cb,
      cash: "",
      card: String(r.total - r.cb - r.cert),
    }),
      render());
  } else if (i === "qsell") {
    let r = cartTotals(),
      rest = String(Math.max(0, r.total - r.cb - r.cert));
    ((state.pay = {
      cert: state.pay.cert,
      cb: state.pay.cb,
      cash: t.how === "cash" ? rest : "",
      card: t.how === "card" ? rest : "",
    }),
      render(),
      fv());
  } else if (i === "modetoggle") {
    try {
      localStorage.setItem("eco.mode", xIsDark() ? "light" : "dark");
    } catch (e) {}
    (applyTheme(themeDraft || state.settings.theme), render());
    let bg = getComputedStyle(document.body).backgroundColor.match(/\d+/g);
    bg && xTgPost("web_app_set_header_color", { color: "#" + bg.slice(0, 3).map((x) => (+x).toString(16).padStart(2, "0")).join("") });
  } else if (i === "sstep") {
    ((state.sstep = state.cart.length ? Math.min(3, Math.max(1, +t.to || 1)) : 1), render());
    let top = qsel(".steps") || qsel("#main");
    top && top.scrollIntoView({ block: "start" });
  } else if (i === "tocart") {
    let c = qsel(".cart");
    c && c.scrollIntoView({ behavior: "smooth", block: "start" });
  } else if (i === "allcb") {
    let r = cartTotals();
    ((state.pay.cb = String(Math.min(r.cbAvail, r.total))), render());
  } else if (i === "sell") fv();
  else if (i === "newprod") xDeny("addProd") || jy();
  else if (i === "stocklog") FT();
  else if (i === "camscan")
    camScan((r) => {
      (state.tab !== "sotuv" && switchTab("sotuv"), onBarcode(r));
    });
  else if (i === "mpbarcam")
    camScan((r) => {
      let s = qsel("#mpBar");
      (s && (s.value = r), mpDupHint() || toast("Shtrix-kod: " + r));
    });
  else if (i === "mpimgdel") {
    state.mpImg = "";
    let r = qsel("#mpImgBox");
    r && (r.innerHTML = `<span class="ph">Rasm yo'q</span>`);
  } else if (i === "expprod") mT();
  else if (i === "doimport2") ((e.disabled = !0), await vT());
  else if (i === "newclient" || i === "newclientpos") ((state._pickAfter = i === "newclientpos"), Ky());
  else if (i === "newsupp") VT();
  else if (i === "intake") {
    if (xDeny("intake")) return;
    ((intake = null), openIntake());
  } else if (i === "intakecancel") ((intake = null), closeModal());
  else if (i === "intakesave" && intake && intake.fixOf) {
    ((e.disabled = !0), await xIntakeFixSave(e));
  } else if (i === "intakesave") {
    let r = intake.lines.reduce((l, h) => l + num(h.qty) * num(h.cost), 0),
      s = Math.min(r, num(intake.paid)),
      o = r - s,
      c = state.suppliers[intake.supplierId];
    ((e.disabled = !0),
      await dbSet("purchases", newId(), {
        ts: Date.now(),
        supplierId: intake.supplierId,
        supplierName: c ? c.name : "",
        items: intake.lines.map((l) => ({
          pid: l.pid,
          name: l.name,
          qty: num(l.qty),
          cost: num(l.cost),
          exp: l.exp || "",
        })),
        total: r,
        paid: s,
        debt: o,
        seller: state.seller || "",
      }));
    for (let l of intake.lines)
      state.products[l.pid] &&
        (await dbUpdate("products", l.pid, {
          qty: incBy(l.qty),
          cost: num(l.cost),
          ...xIntakeProd(l),
        }));
    (c &&
      o &&
      (await dbUpdate("suppliers", c.id, {
        debt: incBy(o),
      })),
      (state._inL = intake.lines.slice()),
      (intake = null),
      closeModal(),
      toast(`Kirim saqlandi \xB7 ${money(r)} so'm`),
      xAfterIntake(state._inL));
  } else if (i === "savesettings") {
    if (!isOwner()) return;
    (await dbUpdate("meta", "settings", {
      shopName: qsel("#setName").value.trim() || DEF_SHOP,
      phone: qsel("#setPhone").value.trim(),
      footer: qsel("#setFooter").value.trim(),
      paper: qsel("#setPaper").value,
      autoPrint: qsel("#setAuto").checked,
      allowNegative: qsel("#setNeg").checked,
      sellerPrice: qsel("#setSPrice").checked,
      maxDisc: num(qsel("#setMaxDisc").value),
      cashbackPct: Math.min(100, Math.max(0, num(qsel("#setCb").value))),
    }),
      toast("Sozlamalar saqlandi"));
  } else if (i === "savetheme") {
    if (!isOwner()) return;
    let r = {
      ...THEME_DEFAULT,
      ...(themeDraft || state.settings.theme || {}),
    };
    (themeDraft || state.settings.theme || {}).v !== 2 &&
      !themeDraft &&
      (r = {
        ...r,
        accent: THEME_DEFAULT.accent,
        side: THEME_DEFAULT.side,
        bg: THEME_DEFAULT.bg,
      });
    r.v = 2;
    (await dbUpdate("meta", "settings", {
      theme: r,
    }),
      (themeDraft = null),
      toast("Dizayn saqlandi"));
  } else if (i === "resettheme") {
    if (!isOwner()) return;
    ((themeDraft = {
      ...THEME_DEFAULT,
    }),
      applyTheme(themeDraft),
      render(),
      toast("Standart dizayn \u2014 saqlash uchun \xABDizaynni saqlash\xBBni bosing"));
  } else i === "addstaff" ? isOwner() && Wy(-1) : i === "savestaff" && (await MT(+e.dataset.ix));
});
document.addEventListener("input", (n) => {
  let e = n.target,
    t = e.dataset;
  if (e.id === "scan") {
    ((state.q = e.value), render());
    return;
  }
  if (e.id === "tq") {
    ((state.tq = e.value), render());
    return;
  }
  if (e.id === "cq") {
    ((state.cq = e.value), render());
    return;
  }
  if (t.qty != null) {
    ((state.cart[+t.qty].qty = num(e.value)), renderSoon());
    return;
  }
  if (t.price != null) {
    ((state.cart[+t.price].price = num(e.value)), renderSoon());
    return;
  }
  if (e.id === "discVal") {
    ((state.discount.val = e.value), renderSoon());
    return;
  }
  if (e.id === "payCash") {
    ((state.pay.cash = e.value), renderSoon());
    return;
  }
  if (e.id === "payCard") {
    ((state.pay.card = e.value), renderSoon());
    return;
  }
  if (e.id === "payCb") {
    ((state.pay.cb = e.value), renderSoon());
    return;
  }
  if (e.id === "clientQ") {
    let i = e.value.trim().toLowerCase(),
      r = qsel("#clientSug");
    if (!i) {
      r.innerHTML = "";
      return;
    }
    let s = Object.values(state.clients)
      .filter(
        (o) =>
          (o.name || "").toLowerCase().includes(i) ||
          (o.phone || "").replace(/\D/g, "").includes(i.replace(/\D/g, "") || "\xA7"),
      )
      .slice(0, 8);
    r.innerHTML = `<div class="sug">${s.map((o) => `<button data-pickc="${esc(o.id)}"><span>${esc(o.name)} <span class="muted num">${esc(o.phone || "")}</span></span>${num(o.debt) > 0 ? `<span class="pill debt num">${money(o.debt)}</span>` : ""}</button>`).join("")}<button data-act="newclientpos"><b>+ Yangi mijoz qo'shish</b></button></div>`;
    return;
  }
  if (e.id === "inFind") {
    let i = e.value.trim().toLowerCase(),
      r = qsel("#inSug");
    if (!i) {
      r.innerHTML = "";
      return;
    }
    let s = activeProducts()
      .filter((o) => (o.name || "").toLowerCase().includes(i) || hasBc(o, i))
      .slice(0, 8);
    r.innerHTML = `<div class="sug">${s.map((o) => `<button data-addi="${esc(o.id)}"><span>${esc(o.name)}</span><span class="muted num">${money(o.cost)}</span></button>`).join("") || `<div class="muted" style="padding:8px">Topilmadi \u2014 avval \xABTovarlar\xBB bo'limida yarating</div>`}</div>`;
    return;
  }
  if (e.id === "inSup") {
    ((intake.supplierId = e.value), renderIntakeModal());
    return;
  }
  if (t.iq != null) {
    intake.lines[+t.iq].qty = e.value;
    return;
  }
  if (t.ic != null) {
    intake.lines[+t.ic].cost = e.value;
    return;
  }
  if (e.id === "inPaid") {
    intake.paid = e.value;
    return;
  }
});
document.addEventListener(
  "change",
  async (n) => {
    if (n.target.id === "mpImg" && n.target.files[0]) {
      try {
        state.mpImg = await shrinkImage(n.target.files[0]);
        let e = qsel("#mpImgBox");
        (e && (e.innerHTML = `<img src="${state.mpImg}" alt="">`),
          toast(`Rasm tayyor (${Math.round(state.mpImg.length / 1365)} KB)`));
      } catch {
        toast("Rasmni o'qib bo'lmadi");
      }
      n.target.value = "";
      return;
    }
    if (n.target.id === "impProd" && n.target.files[0]) {
      (isOwner() && yT(n.target.files[0]), (n.target.value = ""));
      return;
    }
  },
  !0,
);
document.addEventListener("change", (n) => {
  if (n.target.id === "repFrom" || n.target.id === "repTo") {
    ((state[n.target.id] = n.target.value), render());
    return;
  }
  if (n.target.id === "impFile" && n.target.files[0]) {
    ((state._imp = n.target.files[0]),
      openModal(
        "Zaxiradan tiklash",
        `<div class="note">\xAB${esc(state._imp.name)}\xBB faylidan bazada <b>yo\'q</b> yozuvlar qaytariladi. Bazadagi mavjud yozuvlarga tegilmaydi. Davom etilsinmi?</div>`,
        '<button class="btn" data-close="x">Bekor qilish</button><button class="btn danger" data-act="doimport">Ha, tiklash</button>',
      ),
      (n.target.value = ""));
    return;
  }
  let e = n.target.dataset;
  ((e.iq != null || e.ic != null || n.target.id === "inPaid") && renderIntakeModal(),
    n.target.id === "inSup" && ((intake.supplierId = n.target.value), renderIntakeModal()));
});
var renderTimer = null;
function renderSoon() {
  (clearTimeout(renderTimer), (renderTimer = setTimeout(() => render(), 350)));
}
document.addEventListener("keydown", (n) => {
  if (state.gate) return;
  let e = !!qsel("#modalRoot").innerHTML;
  if (["F2", "F4", "F8", "F9"].includes(n.key)) {
    if ((n.preventDefault(), e)) return;
    if ((state.tab !== "sotuv" && switchTab("sotuv"), n.key === "F2")) {
      let t = qsel("#scan");
      t && t.focus();
    } else if (n.key === "F4") {
      let t = cartTotals();
      ((state.pay = {
        cert: state.pay.cert,
        cb: state.pay.cb,
        cash: String(t.total - t.cb - t.cert),
        card: "",
      }),
        render());
    } else if (n.key === "F8") {
      let t = cartTotals();
      ((state.pay = {
        cert: state.pay.cert,
        cb: state.pay.cb,
        cash: "",
        card: String(t.total - t.cb - t.cert),
      }),
        render());
    } else if (n.key === "F9") {
      let t = qsel('[data-act="sell"]');
      t && !t.disabled ? fv() : state.cart.length && toast("Qarzga sotish uchun mijozni tanlang");
    }
    return;
  }
  if (n.key === "Enter") {
    if (n.target.id === "scan") {
      n.preventDefault();
      let t = n.target.value.trim();
      if (!t) return;
      onBarcode(t);
      return;
    }
    if (n.target.id === "inFind") {
      n.preventDefault();
      let t = n.target.value.trim(),
        i =
          activeProducts().find((r) => hasBc(r, t)) ||
          (activeProducts().filter((r) => (r.name || "").toLowerCase().includes(t.toLowerCase())).length === 1
            ? activeProducts().find((r) => (r.name || "").toLowerCase().includes(t.toLowerCase()))
            : null);
      if (i) {
        (intake.lines.find((s) => s.pid === i.id) ||
          intake.lines.push({
            pid: i.id,
            name: i.name,
            qty: 1,
            cost: num(i.cost),
          }),
          renderIntakeModal());
        let r = qsel("#inFind");
        r && r.focus();
      }
    }
  }
});
function $T(n) {
  let e = {};
  return (
    ["apiKey", "authDomain", "projectId", "storageBucket", "messagingSenderId", "appId"].forEach((t) => {
      let i = new RegExp(t + `\\s*["']?\\s*:\\s*["']([^"']+)["']`).exec(n);
      i && (e[t] = i[1]);
    }),
    e.apiKey && e.projectId && e.appId ? e : null
  );
}
function showGate(n) {
  ((state.gate = !0),
    (qsel(".side").style.display = "none"),
    qsel(".app").classList.add("gated"),
    (qsel("#main").innerHTML = n));
  let e = qsel("#main input, #main textarea");
  e && e.focus();
}
function hideGate() {
  ((state.gate = !1),
    (qsel(".side").style.display = ""),
    qsel(".app").classList.remove("gated"),
    renderHeader(),
    render(!0));
}
function firstSetupHtml() {
  return `<div class="panel" style="max-width:560px;margin:40px auto"><div class="panel-h"><h2>Birinchi sozlash: Firebase</h2></div><div class="panel-b" style="display:grid;gap:12px">
  <div class="note">Firebase'dagi <b>firebaseConfig</b> matnini shu yerga qo'ying.</div>
  <textarea id="cfgText" class="f" rows="8" placeholder="const firebaseConfig = { apiKey: ... }"></textarea>
  <div><button class="btn primary" data-act="savecfg">Saqlash</button></div></div></div>`;
}
var authUi = {
    mode: "login",
    fails: 0,
    until: 0,
  },
  SESSION_MS = 7 * 864e5,
  sessKey = (n) => String(n.hash || n.pinHash || "").slice(0, 16);
function saveSession(n) {
  store.set("eco.sess", {
    id: n.id,
    k: sessKey(n),
    until: Date.now() + SESSION_MS,
  });
}
function restoreSession() {
  let n = store.get("eco.sess", null);
  if (!n || Date.now() > n.until) return !1;
  let e = state.settings.staff || [];
  if (!e.length) return !1;
  let t = e.find((i) => i.id === n.id);
  return !t || t.off || sessKey(t) !== n.k
    ? (store.set("eco.sess", null), !1)
    : ((state.seller = t.name),
      (state.role = t.role),
      (state.meId = t.id),
      saveSession(t),
      hideGate(),
      switchTab(state.tab),
      !0);
}
var Yy = 0;
document.addEventListener(
  "pointerdown",
  () => {
    if (!state.gate && state.meId && Date.now() - Yy > 6e4) {
      Yy = Date.now();
      let n = (state.settings.staff || []).find((e) => e.id === state.meId);
      n && saveSession(n);
    }
  },
  !0,
);
function authForm(n, e, t, i, r) {
  return `<form class="lock panel" id="authForm" style="padding:24px;text-align:left;display:grid;gap:12px" autocomplete="on">
  <div style="text-align:center">${(() => {
    try {
      let s = JSON.parse(localStorage.getItem("eco.theme") || "null");
      if (s && s.logo)
        return `<img class="brandlogo" src="${s.logo}" alt="" style="width:64px;height:64px;border-radius:16px">`;
    } catch {}
    return '<span class="drop" style="display:inline-block;width:34px;height:34px"></span>';
  })()}<h1 style="margin:10px 0 4px">${esc(n)}</h1><div class="muted">${esc(e || "")}</div></div>
  ${t}<div id="pinErr" style="color:var(--danger);min-height:20px;font-weight:600"></div>
  <button class="btn primary" type="submit" style="padding:13px;font-size:16px">${esc(i)}</button>${r || ""}</form>`;
}
var authFields = {
  name: '<label class="l" for="auName">Ismingiz<input id="auName" class="f" autocomplete="name"></label>',
  login: (n) =>
    `<label class="l" for="auLogin">Login<input id="auLogin" class="f" autocomplete="username" autocapitalize="none" value="${esc(n || "")}"></label>`,
  pw: (n, e) =>
    `<label class="l" for="auPw">${n || "Parol"}<span style="display:flex;gap:6px"><input id="auPw" class="f" type="password" autocomplete="${e || "current-password"}"><button type="button" class="btn sm" data-act="showpw" aria-label="Parolni ko'rsatish">\u{1F441}</button></span></label>`,
  pw2: '<label class="l" for="auPw2">Parolni takrorlang<input id="auPw2" class="f" type="password" autocomplete="new-password"></label>',
};
function showLogin() {
  if (authUi.mode === "device")
    return showGate(
      authForm(
        "Bu qurilmani do'konga ulash",
        "Rahbarning login va parolini kiriting. Bu bir marta, internet bilan qilinadi.",
        authFields.login() + authFields.pw(),
        "Ulash",
        `<button type="button" class="btn sm" data-act="firstsetup" style="justify-self:center">Do'konni birinchi marta sozlayapman</button>` +
          `<a class="btn sm" href="?new=1" style="justify-self:center">🆕 O'z do'koningizni oching — 30 kun bepul</a>`,
      ),
    );
  if (authUi.mode === "first")
    return showGate(
      authForm(
        "Rahbar profilini yaratish",
        "Shu login va parol bilan hamma narsani boshqarasiz. Eslab qoling!",
        authFields.name +
          authFields.login() +
          authFields.pw("Parol (kamida 8 belgi, harf + raqam)", "new-password") +
          authFields.pw2,
        "Yaratish",
      ),
    );
  showGate(
    authForm(
      state.settings.shopName || DEF_SHOP,
      "Tizimga kirish",
      authFields.login(store.get("eco.lastLogin", "")) + authFields.pw(),
      "Kirish",
    ),
  );
  let n = qsel("#auLogin");
  if (n && n.value) {
    let e = qsel("#auPw");
    e && e.focus();
  }
}
async function BT() {
  let n = (s) => {
      let o = qsel("#pinErr");
      o && (o.textContent = s);
    },
    e = normText((qsel("#auLogin") || {}).value),
    t = (qsel("#auPw") || {}).value || "";
  if (authUi.mode === "login") {
    if (Date.now() < authUi.until) {
      n(`Ko'p xato. ${Math.ceil((authUi.until - Date.now()) / 1e3)} soniyadan keyin urinib ko'ring`);
      return;
    }
    if (!e || !t) {
      n("Login va parolni kiriting");
      return;
    }
    let s =
      (state.settings.staff || []).find((o) => normText(o.login) === e) ||
      (state.settings.staff || []).find((o) => !o.login && normText(o.name) === e);
    if ((n("Tekshirilmoqda\u2026"), s && !s.off && (await iT(s, t))))
      (xSessLogin(s, t),
        s.role === "owner" &&
          !xStrong(t) &&
          setTimeout(
            () =>
              toast(
                "\u26A0\uFE0F Parolingiz oddiy. Sozlamalar \u2192 Xodimlar bo'limida kamida 8 belgili, harf va raqamli parol qo'ying",
              ),
            1800,
          ),
        (authUi.fails = 0),
        store.set("eco.lastLogin", e),
        saveSession(s),
        (state.seller = s.name),
        (state.role = s.role),
        (state.meId = s.id),
        (state.cart = []),
        s.role === "owner" && isMobile() && (state.tab = "bosh"),
        hideGate(),
        switchTab(state.tab));
    else {
      (authUi.fails++,
        authUi.fails >= 5 && ((authUi.until = Date.now() + 6e4), (authUi.fails = 0)),
        n(s && s.off ? "Bu profil yopilgan" : "Login yoki parol noto'g'ri"));
      let o = qsel("#auPw");
      o && ((o.value = ""), o.focus());
    }
    return;
  }
  let i = (s) =>
    Promise.race([
      s,
      new Promise((o, c) =>
        setTimeout(
          () =>
            c({
              code: "timeout",
            }),
          15e3,
        ),
      ),
    ]);
  if (authUi.mode === "first") {
    let s = (qsel("#auName").value || "").trim() || "Rahbar";
    if (!/^[a-z0-9._-]{3,30}$/.test(e)) {
      n("Login 3\u201330 belgi: lotin harflari, raqam, . _ -");
      return;
    }
    if (!xStrong(t)) {
      n("Parol kamida 8 belgi bo'lsin, harf va raqam aralash");
      return;
    }
    if (t !== qsel("#auPw2").value) {
      n("Parollar bir xil emas");
      return;
    }
  } else if (!t) {
    n("Parolni kiriting");
    return;
  }
  n("Tekshirilmoqda\u2026");
  let r = await legacyHash(t);
  try {
    if (authUi.mode === "first") {
      // Qayta urinish: avvalgi urinishda secret yozilib, internet uzilgan bo'lsa qayta yozish taqiqlanadi —
      // shunda to'xtamay davom etamiz (qurilma yozuvi parol mos kelsagina o'tadi).
      (await i(
        fsSetDoc(fsDoc(fire.db, "secret", "owner"), {
          pinHash: r,
        }),
      ).catch((x) => {
        if (!x || x.code !== "permission-denied") throw x;
      }),
        await i(
          fsSetDoc(fsDoc(fire.db, "devices", fire.user.uid), {
            pinHash: r,
            ts: Date.now(),
            ua: navigator.userAgent.slice(0, 120),
          }),
        ));
      let s = await hashPassword(t),
        o = null;
      try {
        let h = await i(fsGetDoc(fsDoc(fire.db, "meta", "settings")));
        o = h.exists() ? h.data() : null;
      } catch {}
      let c = ((o && o.staff) || []).filter((h) => h.role !== "owner"),
        l = {
          id: newId(),
          name: (qsel("#auName").value || "").trim() || "Rahbar",
          login: e,
          role: "owner",
          main: !0,
          created: Date.now(),
          ...s,
        };
      (await i(
        fsSetDoc(
          fsDoc(fire.db, "meta", "settings"),
          o
            ? {
                staff: [l, ...c],
              }
            : {
                ...state.settings,
                staff: [l],
              },
          {
            merge: !0,
          },
        ),
      ),
        store.set("eco.lastLogin", e));
    } else
      (await i(
        fsSetDoc(fsDoc(fire.db, "devices", fire.user.uid), {
          pinHash: r,
          ts: Date.now(),
          ua: navigator.userAgent.slice(0, 120),
        }),
      ),
        store.set("eco.lastLogin", e));
    (store.set("eco.device", fire.user.uid), (authUi.mode = "login"));
    try {
      localStorage.removeItem("eco.firstSetup");
    } catch {}
    startApp();
  } catch (s) {
    n(
      s.code === "timeout" || s.code === "unavailable"
        ? "Internet kerak \u2014 qayta urinib ko'ring"
        : authUi.mode === "first"
          ? "Do'kon allaqachon sozlangan yoki bu brauzer do'kon ochilgan brauzer emas \u2014 rahbar login/paroli bilan ulang yoki do'konni ochgan brauzerda sozlang"
          : "Rahbarning paroli noto'g'ri",
    );
  }
}
document.addEventListener(
  "submit",
  (n) => {
    n.target.id === "authForm" && (n.preventDefault(), BT());
  },
  !0,
);
document.addEventListener(
  "click",
  (n) => {
    let e = n.target.closest("[data-act]");
    if (e) {
      if (e.dataset.act === "showpw") {
        let t = qsel("#auPw");
        t && (t.type = t.type === "password" ? "text" : "password");
        return;
      }
      if (
        (e.dataset.act === "firstsetup" && ((authUi.mode = "first"), showLogin()),
        e.dataset.act === "savecfg")
      ) {
        let t = $T(qsel("#cfgText").value);
        if (!t) {
          toast("Matnda apiKey/projectId/appId topilmadi");
          return;
        }
        (store.set("eco.fbconfig", t), location.reload());
      }
      e.dataset.act === "lock" &&
        (xSessLogout(),
        store.set("eco.sess", null),
        (state.role = null),
        (state.seller = null),
        (state.meId = null),
        (state.cart = []),
        closeModal(),
        (authUi.mode = "login"),
        showLogin());
    }
  },
  !0,
);
var started = !1;
function startApp() {
  started ||
    ((started = !0),
    subscribeAll(),
    xSessWatch(),
    (authUi.mode = "login"),
    restoreSession() || showLogin(),
    renderConn());
}
// Telegram ichidagi kassa: bot rahbarni Telegram ID'si bo'yicha taniydi — login/parol so'ralmaydi.
// Kassa sessions/{uid} ga Telegram imzosini (tgInit) yozadi, bot uni tekshirib qurilmani ulaydi va sessiya beradi.
var xTgInit = (() => {
  try {
    return new URLSearchParams(location.hash.slice(1)).get("tgWebAppData") || "";
  } catch (e) {
    return "";
  }
})();
function xTgGate(t, sub) {
  showGate(
    `<div class="lock"><h1>${t}</h1>${sub ? `<div class="muted">${sub}</div>` : ""}<button class="btn primary" style="margin-top:16px" onclick="location.reload()">Qayta urinish</button></div>`,
  );
}
async function xTgAuth() {
  let uid = fire.user.uid,
    s0 = store.get("eco.sess", null),
    quick = store.get("eco.device", null) === uid && s0 && Date.now() < s0.until;
  quick || showGate('<div class="lock"><h1>Telegram orqali kirilmoqda\u2026</h1></div>');
  let w0 = Date.now();
  try {
    await fsSetDoc(fsDoc(fire.db, "sessions", uid), {
      role: "none",
      perms: {},
      staffId: null,
      ts: w0,
      tgInit: xTgInit,
    });
  } catch (e) {
    console.error(e);
    if (!quick) return xTgGate("Internet kerak", "Kassani Telegram ichida birinchi marta ochish uchun internet kerak.");
  }
  if (quick) return startApp();
  try {
    let sess = await new Promise((ok, no) => {
      let un = null,
        tm = setTimeout(() => {
          un && un();
          no(new Error("timeout"));
        }, 25e3);
      un = fsOnSnapshot(
        fsDoc(fire.db, "sessions", uid),
        (d) => {
          let x = d.exists() ? d.data() : null;
          if (!x || d.metadata.hasPendingWrites) return;
          if (x.staffId && x.role !== "none" && num(x.exp) > Date.now()) {
            clearTimeout(tm);
            un && un();
            ok(x);
          } else if (x.err === "tg" && num(x.ts) >= w0) {
            clearTimeout(tm);
            un && un();
            no(new Error("deny"));
          }
        },
        (e) => console.error(e),
      );
    });
    let st = await fsGetDoc(fsDoc(fire.db, "meta", "settings")),
      staff = ((st.exists() && st.data().staff) || []).find((x) => x.id === sess.staffId);
    if (!staff) throw new Error("staff");
    saveSession(staff);
    store.set("eco.device", uid);
    startApp();
  } catch (e) {
    console.error(e);
    e.message === "deny"
      ? xTgGate("Kirish mumkin emas", "Bu Telegram akkaunt botda rahbar sifatida qo'shilmagan.")
      : xTgGate("Bot javob bermadi", "Telegram bot ishlab turganini tekshirib, qayta urinib ko'ring.");
  }
}
var xShopInfo = null;
var xPayBtn = () => `<button class="btn primary" type="button" onclick="xPayAsk(this)">Obunani uzaytirish</button>`;
window.xPayAsk = async (b) => {
  b.disabled = !0;
  try {
    await fsSetDoc(rootDoc(fire.db, "payReq", SHOP), { ts: Date.now(), uid: fire.user.uid });
    b.textContent = "So'rov yuborildi";
    toast("So'rov yuborildi. Ro'yxatdagi telefoningizga bog'lanamiz.");
  } catch {
    b.disabled = !1;
    toast("Yuborib bo'lmadi. Internetni tekshiring yoki avval kassaga ulangan qurilmadan bosing.");
  }
};
/* Muddat tugashiga 7 kun qolganda rahbarga yuqorida eslatma chiqadi. */
function xSubBanner() {
  let left = SHOP ? xShopDaysLeft() : null,
    show = left != null && left <= 7 && !state.gate,
    el = qsel("#xSub");
  if (!show) return void (el && el.remove());
  el || ((el = document.createElement("div")), (el.id = "xSub"), document.body.prepend(el));
  el.className = "subbar" + (left <= 3 ? " urgent" : "");
  el.setAttribute("role", "status");
  el.innerHTML = `<span>${esc(xSubText(left))}</span>${isOwner() ? xPayBtn() : '<span class="muted">Rahbarga ayting.</span>'}`;
  xSubModal(left);
}
function xBotPanel() {
  let left = xShopDaysLeft(),
    plan = xShopInfo && xShopInfo.plan === "paid" ? "Obuna" : "Bepul sinov";
  return `<div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-h"><h2>Telegram bot va obuna</h2></div><div class="panel-b" style="display:grid;gap:10px">
  <div><b>${plan}:</b> ${left == null ? "—" : left + " kun qoldi"} (${xDay(xShopInfo && xShopInfo.activeUntil)} gacha) <span class="muted">· do'kon kodi: <b>${esc(SHOP)}</b> (boshqa qurilmadan kirishda kerak)</span></div>
  <div class="muted">Muddat tugaganda to'lov qilinmasa, kassa va Telegram do'kon ishlamay qoladi. Ma'lumotlaringiz o'chmaydi: to'lovdan keyin hammasi joyida ochiladi.</div>
  <div class="muted">Narxi: oyiga ${PRICE_USD} AQSH dollari. Aloqa: <a href="tel:${SALES_PHONE.replace(/ /g, "")}">${SALES_PHONE}</a></div>
  <div>${xPayBtn()}</div>
  <div class="muted">O'z botingizni ulang: Telegram'da @BotFather → /newbot → berilgan tokenni shu yerga qo'ying. Mijozlar botda do'koningizni ochadi, buyurtmalar sizga keladi.</div>
  <div id="xBotState" class="muted">Bot holati tekshirilmoqda…</div>
  <div style="display:flex;gap:8px"><input id="xBotToken" class="f" type="password" autocomplete="off" placeholder="123456789:AA…"><button class="btn primary" type="button" onclick="xBotSave()">Ulash</button></div>
  </div></div>`;
}
window.xBotSave = async () => {
  let t = (qsel("#xBotToken").value || "").trim();
  if (!/^\d{6,}:[A-Za-z0-9_-]{30,}$/.test(t)) return toast("Token noto'g'ri ko'rinishda");
  try {
    await fsSetDoc(fsDoc(fire.db, "private", "bot"), { token: t, ts: Date.now() });
    qsel("#xBotToken").value = "";
    toast("Bot ulanmoqda — 1 daqiqada tayyor bo'ladi");
  } catch {
    toast("Saqlab bo'lmadi — faqat rahbar ulay oladi");
  }
};
function xBotStateLoad() {
  if (!SHOP || !fire.db) return;
  fsGetDoc(fsDoc(fire.db, "meta", "botInfo"))
    .then((d) => {
      let el = qsel("#xBotState");
      el && (el.innerHTML = d.exists() && d.data().username ? `✅ Ulangan: <b>@${esc(d.data().username)}</b>` : "Bot hali ulanmagan.");
    })
    .catch(() => {});
}
/* ===== Obuna ogohlantirishlari =====
   Bepul sinov va obuna oxirida: 7 kun qolganda hammaga sariq tasma, 3 kun qolganda qizil tasma va rahbarga kuniga bir marta
   oyna chiqadi. Muddat tugasa yoki platforma egasi bloklasa, kassa yopiladi (xShopCheck), ma'lumot o'chmaydi. */
function xSubText(left) {
  let trial = !xShopInfo || xShopInfo.plan !== "paid";
  return left <= 0
    ? `${trial ? "Bepul sinov" : "Obuna"} muddati bugun tugaydi. To'lov qilinmasa, kassa ertadan ishlamay qoladi.`
    : `${trial ? "Bepul sinov" : "Obuna"} tugashiga ${left} kun qoldi. Keyin to'lov qilinmasa, kassa va Telegram do'kon ishlamay qoladi. Ma'lumotlaringiz saqlanib turadi.`;
}
function xSubModal(left) {
  if (!isOwner() || left > 3) return;
  let key = "eco.subWarn", today = new Date().toDateString();
  if (store.get(key, "") === today) return;
  store.set(key, today);
  openModal(
    "Muddat tugayapti",
    `<div style="display:grid;gap:10px"><p>${esc(xSubText(left))}</p>
     <p class="muted">Narxi: oyiga ${PRICE_USD} AQSH dollari. «Obunani uzaytirish»ni bossangiz, biz ro'yxatdagi telefoningizga bog'lanamiz.
     To'lov qabul qilingach, kassa uzilishsiz ishlashda davom etadi.</p>
     <p>Aloqa: <a href="tel:${SALES_PHONE.replace(/ /g, "")}"><b>${SALES_PHONE}</b></a></p></div>`,
    `${xPayBtn()}<button class="btn" data-close="x">Keyinroq</button>`,
  );
}

/* ===== Platforma (faqat asosiy do'kon rahbari): barcha do'konlar, bloklash/ochish, to'lovdan keyin uzaytirish ===== */
var xPlat = { list: null, phones: {}, err: "", busy: !1 };
function xPlatformOk() {
  return !SHOP && isOwner() && !xSaleOnly;
}
async function xPlatLoad() {
  if (xPlat.busy) return;
  xPlat.busy = !0;
  xPlat.err = "";
  try {
    let s = await fsGetDocs(rootCollection(fire.db, "shops"));
    xPlat.list = s.docs.map((d) => ({ id: d.id, ...d.data() }));
    await Promise.all(
      xPlat.list.map(async (x) => {
        if (xPlat.phones[x.id] !== void 0) return;
        try {
          let p = await fsGetDoc(rootDoc(fire.db, "shops", x.id, "private", "owner"));
          xPlat.phones[x.id] = (p.exists() && p.data().phone) || "";
        } catch {
          xPlat.phones[x.id] = "";
        }
      }),
    );
  } catch (e) {
    xPlat.err =
      e && e.code === "permission-denied"
        ? "Ro'yxatni ochib bo'lmadi: rahbar sifatida qayta kiring (Telegram bot ishlab turgan bo'lishi kerak)."
        : "Ro'yxatni yuklab bo'lmadi. Internetni tekshiring.";
  }
  xPlat.busy = !1;
  state.tab === "platforma" && render();
}
var xDay = (ts) => (ts ? new Date(ts).toLocaleDateString("ru-RU", { timeZone: "Asia/Tashkent" }) : "—");
function xPlatState(x) {
  let left = Math.ceil((num(x.activeUntil) - Date.now()) / 864e5);
  return x.blocked
    ? ['<span class="pill danger">Bloklangan</span>', 3]
    : left <= 0
      ? ['<span class="pill danger">Muddati tugagan</span>', 2]
      : left <= 7
        ? [`<span class="pill warn">${left} kun qoldi</span>`, 1]
        : [`<span class="pill ok">${left} kun qoldi</span>`, 0];
}
function xPlatformPage() {
  if (!xPlatformOk()) return xNoPerm();
  xPlat.list || xPlat.busy || setTimeout(xPlatLoad, 0);
  let l = (xPlat.list || []).slice().sort((a, b) => num(a.activeUntil) - num(b.activeUntil)),
    q = (state.platQ || "").toLowerCase(),
    rows = l.filter((x) => !q || (x.name + " " + x.id + " " + (xPlat.phones[x.id] || "")).toLowerCase().includes(q)),
    cnt = (f) => l.filter(f).length,
    act = cnt((x) => !x.blocked && num(x.activeUntil) > Date.now());
  return `<h1 class="page">Platforma: do'konlar</h1>
  <div class="kpis" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin-bottom:14px">
   <div class="panel"><div class="panel-b"><div class="muted">Jami do'kon</div><b style="font-size:26px">${l.length}</b></div></div>
   <div class="panel"><div class="panel-b"><div class="muted">Ishlayapti</div><b style="font-size:26px">${act}</b></div></div>
   <div class="panel"><div class="panel-b"><div class="muted">Pullik obuna</div><b style="font-size:26px">${cnt((x) => x.plan === "paid" && num(x.activeUntil) > Date.now())}</b></div></div>
   <div class="panel"><div class="panel-b"><div class="muted">Yopiq (blok yoki muddat)</div><b style="font-size:26px">${l.length - act}</b></div></div>
  </div>
  <div class="panel"><div class="panel-h"><h2>Barcha do'konlar</h2><span class="spacer"></span>
   <input class="f" style="max-width:240px" placeholder="Qidirish: nom, kod, telefon" value="${esc(state.platQ || "")}" oninput="xPlatQ(this.value)" id="platQ">
   <button class="btn sm" type="button" onclick="xPlatRefresh()">Yangilash</button></div>
   ${xPlat.err ? `<div class="panel-b note">${esc(xPlat.err)}</div>` : ""}
   ${!xPlat.list && !xPlat.err ? '<div class="panel-b muted">Yuklanmoqda…</div>' : ""}
   ${
     xPlat.list
       ? `<div class="tbl-wrap"><table class="t"><thead><tr><th>Do'kon</th><th>Telefon</th><th>Holati</th><th>Turi</th><th>Ochilgan</th><th>Qachongacha</th><th></th></tr></thead><tbody>
   ${
     rows
       .map(
         (x) => `<tr><td><b>${esc(x.name)}</b><div class="muted num" style="font-size:12px">kod: ${esc(x.id)}</div></td>
     <td class="num">${xPlat.phones[x.id] ? `<a href="tel:${esc(String(xPlat.phones[x.id]).replace(/[^\d+]/g, ""))}">${esc(xPlat.phones[x.id])}</a>` : "—"}</td>
     <td>${xPlatState(x)[0]}</td><td>${x.plan === "paid" ? "Pullik" : "Bepul sinov"}</td>
     <td class="num">${xDay(x.created)}</td><td class="num">${xDay(x.activeUntil)}</td>
     <td class="r" style="white-space:nowrap"><button class="btn sm primary" type="button" onclick="xPlatExtend('${esc(x.id)}')">To'lov oldim</button>
      ${x.blocked ? `<button class="btn sm" type="button" onclick="xPlatBlock('${esc(x.id)}',false)">Ochish</button>` : `<button class="btn sm danger" type="button" onclick="xPlatBlock('${esc(x.id)}',true)">Bloklash</button>`}</td></tr>`,
       )
       .join("") || '<tr><td colspan="7" class="muted">Hali do\'kon yo\'q. Saytdagi «Do\'konni ochish» orqali ro\'yxatdan o\'tganlar shu yerda chiqadi.</td></tr>'
   }
   </tbody></table></div>`
       : ""
   }
   <div class="panel-b note" style="margin:0 14px 14px">Bloklangan yoki muddati tugagan do'konning kassasi va Telegram do'koni ishlamaydi, ma'lumotlari o'chmaydi.
   «To'lov oldim» muddatni uzaytiradi va do'konni ochadi. Egasiga Telegram boti orqali xabar boradi (bot ulangan bo'lsa).</div></div>`;
}
window.xPlatQ = (v) => {
  state.platQ = v;
  render();
};
window.xPlatRefresh = () => {
  xPlat.list = null;
  xPlat.phones = {};
  render();
};
window.xPlatBlock = async (id, on) => {
  let x = (xPlat.list || []).find((s) => s.id === id);
  if (!x || !confirm(`${x.name}: ${on ? "bloklansinmi? Kassasi darhol yopiladi" : "qayta ochilsinmi"}?`)) return;
  try {
    await fsUpdateDoc(rootDoc(fire.db, "shops", id), { blocked: !!on });
    x.blocked = !!on;
    toast(on ? "Bloklandi" : "Ochildi");
  } catch {
    toast("Saqlab bo'lmadi: internet yoki rahbar sessiyasini tekshiring");
  }
  render();
};
window.xPlatExtend = (id) => {
  let x = (xPlat.list || []).find((s) => s.id === id);
  if (!x) return;
  let from = Math.max(num(x.activeUntil), Date.now());
  openModal(
    `${x.name}: to'lovni qayd etish`,
    `<div style="display:grid;gap:10px"><p>Hozirgi muddat: <b>${xDay(x.activeUntil)}</b>${x.blocked ? " (bloklangan)" : ""}.</p>
     <label class="l" for="platM">Necha oyga to'lov olindi?<select id="platM" class="f">${[1, 3, 6, 12]
       .map((m) => `<option value="${m}">${m} oy — ${m * PRICE_USD} $ → ${xDay(from + m * 30 * 864e5)} gacha</option>`)
       .join("")}</select></label>
     <p class="muted">Saqlangach, do'kon ochiladi va muddat uzayadi.</p></div>`,
    `<button class="btn primary" type="button" onclick="xPlatExtendGo('${esc(id)}')">Saqlash</button><button class="btn" data-close="x">Bekor</button>`,
  );
};
window.xPlatExtendGo = async (id) => {
  let x = (xPlat.list || []).find((s) => s.id === id),
    m = num(qsel("#platM") && qsel("#platM").value) || 1;
  if (!x) return;
  let until = Math.max(num(x.activeUntil), Date.now()) + m * 30 * 864e5,
    upd = { activeUntil: until, plan: "paid", blocked: !1, paidAt: Date.now(), paidBy: state.seller || "" };
  try {
    await fsUpdateDoc(rootDoc(fire.db, "shops", id), upd);
    Object.assign(x, upd);
    closeModal();
    toast(`${x.name}: ${xDay(until)} gacha uzaytirildi`);
  } catch {
    toast("Saqlab bo'lmadi: internet yoki rahbar sessiyasini tekshiring");
  }
  render();
};

/* ===== Marketpleyslar: Uzum Market va Yandex Market =====
   Kalitlar private/market da (faqat server o'qiydi, kassa qayta ko'rsatmaydi). Server har 15 daqiqada
   kassadagi qoldiqni (xohlasa narxni ham) shtrix-kod bo'yicha yuboradi; natija meta/market da. */
var xMk = { st: null };
function xMarketLoad() {
  fsGetDoc(fsDoc(fire.db, "meta", "market"))
    .then((d) => {
      xMk.st = d.exists() ? d.data() : {};
      let el = qsel("#mkState");
      el && (el.innerHTML = xMarketStateHtml());
    })
    .catch(() => {});
}
function xMarketStateHtml() {
  let s = xMk.st;
  if (!s || !s.ts) return "Hali yuborilmagan.";
  let one = (n, r) =>
    !r
      ? ""
      : r.ok
        ? `<div>✅ ${n}: ${r.sent} ta tovar yuborildi${r.prices ? `, ${r.prices} ta narx` : ""}${r.notFound ? ` \xB7 ${r.notFound} ta SKU kassada topilmadi (shtrix-kod mos emas)` : ""}</div>`
        : `<div>⚠️ ${n}: ${esc(r.error || "xato")}</div>`;
  return `<div class="muted">Oxirgi yuborish: ${fmtDateTime(s.ts)}</div>${one("Uzum", s.uzum)}${one("Yandex Market", s.yandex)}`;
}
function xMarketPanel() {
  setTimeout(xMarketLoad, 60);
  let c = (state.settings && state.settings.marketCfg) || {},
    u = c.uzum || {},
    y = c.yandex || {};
  return `<div class="panel" style="max-width:640px;margin-top:14px"><div class="panel-h"><h2>Marketpleyslar: Uzum va Yandex Market</h2></div><div class="panel-b" style="display:grid;gap:12px">
   <div class="note">Kassadagi qoldiq marketpleysdagi tovarlaringizga avtomatik yuboriladi (har 15 daqiqada). Tovarlar <b>shtrix-kod</b> bo'yicha bog'lanadi:
   marketpleysdagi kartochka shtrix-kodi kassadagi bilan bir xil bo'lishi kerak. Yangi kartochka yaratilmaydi. Kalitlar faqat serverda saqlanadi, bu yerda qayta ko'rinmaydi.
   Faqat o'z omboringizdan sotish (FBS) uchun: marketpleys omboridagi (FBO) tovar qoldig'iga ta'sir qilmaydi.</div>
   <fieldset style="border:1px solid var(--line);border-radius:10px;padding:12px;display:grid;gap:10px"><legend><b>Uzum Market</b></legend>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="mkUzOn" ${u.on ? "checked" : ""}> Qoldiqni Uzum'ga yuborish</label>
    <label class="l" for="mkUzTok">API token (seller.uzum.uz → Sozlamalar → API; «SKU_UPDATE» ruxsati bilan)<input id="mkUzTok" class="f" type="password" autocomplete="off" placeholder="${u.hasToken ? "saqlangan — o'zgartirish uchun yangisini yozing" : "token"}"></label>
    <label class="l" for="mkUzRes">Zaxira (har tovardan shuncha dona Uzum'ga ko'rsatilmaydi)<input id="mkUzRes" class="f num" inputmode="numeric" value="${num(u.reserve ?? 1)}"></label>
   </fieldset>
   <fieldset style="border:1px solid var(--line);border-radius:10px;padding:12px;display:grid;gap:10px"><legend><b>Yandex Market</b></legend>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="mkYmOn" ${y.on ? "checked" : ""}> Qoldiqni Yandex Market'ga yuborish</label>
    <label class="l" for="mkYmTok">Api-Key (partner.market.yandex.ru → Sozlamalar → API; «Tovarlar va kartochkalar» va «Narxlar» ruxsati)<input id="mkYmTok" class="f" type="password" autocomplete="off" placeholder="${y.hasToken ? "saqlangan — o'zgartirish uchun yangisini yozing" : "Api-Key"}"></label>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
     <label class="l" for="mkYmBiz">Kabinet raqami (businessId)<input id="mkYmBiz" class="f num" inputmode="numeric" value="${esc(y.businessId || "")}"></label>
     <label class="l" for="mkYmWh">Omboringiz raqami (warehouseId)<input id="mkYmWh" class="f num" inputmode="numeric" value="${esc(y.warehouseId || "")}"></label>
    </div>
    <label class="l" for="mkYmRes">Zaxira (dona)<input id="mkYmRes" class="f num" inputmode="numeric" value="${num(y.reserve ?? 1)}"></label>
    <label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="mkYmPr" ${y.prices ? "checked" : ""}> Narxni ham yuborish (so'mda)</label>
    <label class="l" for="mkYmMk">Narx ustamasi, % (komissiya uchun; 0 = kassadagi narx)<input id="mkYmMk" class="f num" inputmode="decimal" value="${num(y.markup || 0)}"></label>
   </fieldset>
   <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" type="button" onclick="xMarketSave()">Saqlash va hozir yuborish</button></div>
   <div id="mkState">${xMarketStateHtml()}</div>
  </div></div>`;
}
window.xMarketSave = async () => {
  let v = (id) => (qsel("#" + id).value || "").trim(),
    ch = (id) => !!qsel("#" + id).checked,
    uz = { on: ch("mkUzOn"), reserve: Math.max(0, Math.floor(num(v("mkUzRes")))) },
    ym = {
      on: ch("mkYmOn"),
      businessId: v("mkYmBiz").replace(/\D/g, ""),
      warehouseId: v("mkYmWh").replace(/\D/g, ""),
      reserve: Math.max(0, Math.floor(num(v("mkYmRes")))),
      prices: ch("mkYmPr"),
      markup: Math.max(0, Math.min(300, num(v("mkYmMk")))),
    },
    old = (state.settings && state.settings.marketCfg) || {};
  if (ym.on && (!ym.businessId || !ym.warehouseId)) return toast("Yandex uchun kabinet va ombor raqamini yozing");
  if (uz.on && !v("mkUzTok") && !(old.uzum || {}).hasToken) return toast("Uzum tokenini yozing");
  if (ym.on && !v("mkYmTok") && !(old.yandex || {}).hasToken) return toast("Yandex Api-Key'ni yozing");
  let secret = { uzum: { ...uz }, yandex: { ...ym }, ts: Date.now() },
    upd = {};
  v("mkUzTok") && (secret.uzum.token = v("mkUzTok"));
  v("mkYmTok") && (secret.yandex.token = v("mkYmTok"));
  try {
    // Tokenlar faqat yangi yozilganda yuboriladi; aks holda saqlangani qoladi (merge).
    await fsSetDoc(fsDoc(fire.db, "private", "market"), secret, { merge: !0 });
    upd.marketCfg = {
      uzum: { ...uz, hasToken: !!(v("mkUzTok") || (old.uzum || {}).hasToken) },
      yandex: { ...ym, hasToken: !!(v("mkYmTok") || (old.yandex || {}).hasToken) },
    };
    await fsUpdateDoc(fsDoc(fire.db, "meta", "settings"), upd);
    state.settings.marketCfg = upd.marketCfg;
    toast("Saqlandi. Server 1 daqiqa ichida yuboradi");
    setTimeout(xMarketLoad, 3e4);
    render();
  } catch {
    toast("Saqlab bo'lmadi: faqat rahbar o'zgartira oladi");
  }
};

async function xShopCheck() {
  /* Yangi do'kon: karta (nom, muddat) tekshiriladi. false — davom etmaslik. */
  if (!SHOP) return !0;
  let d;
  try {
    d = await fsGetDoc(rootDoc(fire.db, "shops", SHOP));
  } catch {
    return !0;
  }
  if (!d.exists()) {
    showGate(`<div class="lock"><h1>Do'kon topilmadi</h1><div class="muted">«${esc(SHOP)}» manzilida do'kon yo'q.</div>
      <a class="btn primary" style="margin-top:16px" href="royxat.html">🆕 Yangi do'kon ochish</a> <a class="btn" style="margin-top:16px" href="kirish.html">Boshqa do'konga kirish</a></div>`);
    return !1;
  }
  xShopInfo = d.data();
  try {
    /* Kirish sahifasi (kirish.html) shu qurilmada ochilgan do'konlarni ko'rsatadi */
    let r = JSON.parse(localStorage.getItem("eco.recent") || "[]").filter((x) => x && x.id !== SHOP);
    localStorage.setItem("eco.recent", JSON.stringify([{ id: SHOP, name: xShopInfo.name || "" }, ...r].slice(0, 5)));
  } catch {}
  document.title = (xShopInfo.name || "Do'kon") + " · Eco Kassa";
  state.settings.shopName = xShopInfo.name || state.settings.shopName;
  if (xShopInfo.pending) {
    /* Yangi do'kon: platforma egasi tasdiqlagach ochiladi (SIGNUP_MODE=approve) */
    showGate(`<div class="lock"><h1>${esc(xShopInfo.name || "Do'kon")}</h1>
      <div class="muted" style="margin:8px 0">Do'koningiz tasdiqlanishini kutmoqda. Tasdiqlangach, 30 kunlik bepul muddat boshlanadi va shu oyna o'zi ochiladi.</div>
      <div style="margin-top:12px">Aloqa: <a href="tel:${SALES_PHONE.replace(/ /g, "")}"><b>${SALES_PHONE}</b></a></div></div>`);
    let off = fsOnSnapshot(rootDoc(fire.db, "shops", SHOP), (s) => {
      let x = s.exists() && s.data();
      x && !x.pending && !x.blocked && num(x.activeUntil) > Date.now() && (off && off(), location.reload());
    }, () => {});
    return !1;
  }
  if (xShopInfo.blocked || num(xShopInfo.activeUntil) < Date.now()) {
    showGate(`<div class="lock"><h1>${esc(xShopInfo.name || "Do'kon")}</h1>
      <div class="muted" style="margin:8px 0">${xShopInfo.blocked ? "Kassa vaqtincha to'xtatilgan." : xShopInfo.plan === "paid" ? "Obuna muddati tugagan, kassa yopildi." : "30 kunlik bepul sinov tugadi, kassa yopildi."} Ma'lumotlaringiz saqlanib turibdi —
      to'lovdan so'ng hammasi o'z joyida ochiladi.</div>
      <div style="margin-top:16px">${xPayBtn()}</div>
      <div class="muted" style="margin-top:8px">Narxi: oyiga ${PRICE_USD} AQSH dollari. So'rovdan keyin ro'yxatdagi telefoningizga bog'lanamiz. To'lov qabul qilingach, shu oyna o'zi ochiladi.</div>
      <div style="margin-top:12px">Aloqa: <a href="tel:${SALES_PHONE.replace(/ /g, "")}"><b>${SALES_PHONE}</b></a></div></div>`);
    let off = fsOnSnapshot(rootDoc(fire.db, "shops", SHOP), (s) => {
      let x = s.exists() && s.data();
      x && !x.blocked && num(x.activeUntil) > Date.now() && (off && off(), location.reload());
    }, () => {});
    return !1;
  }
  return !0;
}
function xShopDaysLeft() {
  return xShopInfo ? Math.max(0, Math.ceil((num(xShopInfo.activeUntil) - Date.now()) / 864e5)) : null;
}
function showSignup() {
  showGate(
    authForm(
      "Yangi do'kon ochish",
      `Birinchi 30 kun bepul. Keyin oyiga ${PRICE_USD} AQSH dollari.`,
      '<label class="l" for="suName">Do\'kon nomi<input id="suName" class="f" maxlength="60" autocomplete="organization"></label>' +
        '<label class="l" for="suPhone">Telefon<input id="suPhone" class="f" type="tel" inputmode="tel" maxlength="20" placeholder="+998 90 123 45 67" autocomplete="tel"></label>',
      "Do'konni ochish",
      `<a class="btn sm" href="?d=main" style="justify-self:center">Bekor qilish</a>`,
    ),
  );
  qsel("#authForm").onsubmit = async (ev) => {
    ev.preventDefault();
    let err = qsel("#pinErr"),
      name = (qsel("#suName").value || "").trim(),
      phone = (qsel("#suPhone").value || "").trim();
    if (name.length < 2) return void (err.textContent = "Do'kon nomini yozing");
    if (phone.replace(/\D/g, "").length < 9) return void (err.textContent = "Telefon raqamni to'liq yozing");
    err.textContent = "Do'kon ochilmoqda\u2026";
    let ref = rootDoc(fire.db, "signupReq", fire.user.uid);
    try {
      await fsSetDoc(ref, { name, phone, ts: Date.now() });
    } catch {
      return void (err.textContent = "Ochib bo'lmadi — bu qurilmadan allaqachon so'rov yuborilgan yoki internet yo'q.");
    }
    let stop = fsOnSnapshot(ref, (d) => {
      let r = d.exists() && d.data().result;
      if (!r) return;
      stop();
      if (!r.ok) return void (err.textContent = r.error || "Xatolik");
      try {
        localStorage.setItem("eco.shop", r.shop);
        localStorage.setItem("eco.firstSetup", r.shop);
      } catch {}
      location.href = "?d=" + encodeURIComponent(r.shop);
    });
    setTimeout(() => {
      if (/ochilmoqda/.test(err.textContent)) err.textContent = "Server javob bermadi — birozdan keyin qayta urinib ko'ring.";
    }, 25e3);
  };
}
async function checkDevice() {
  if (new URLSearchParams(location.search).get("new") === "1") return void location.replace("royxat.html");
  if (!(await xShopCheck())) return;
  try {
    if (SHOP && localStorage.getItem("eco.firstSetup") === SHOP && xShopInfo && xShopInfo.ownerDevice === fire.user.uid)
      return ((authUi.mode = "first"), showLogin());
  } catch {}
  if (xSaleOnly && xTgInit) return xTgAuth();
  if (store.get("eco.device", null) === fire.user.uid) return startApp();
  showGate('<div class="lock"><h1>Tekshirilmoqda\u2026</h1></div>');
  try {
    let n = await fsGetDoc(fsDoc(fire.db, "meta", "settings"));
    return (store.set("eco.device", fire.user.uid), startApp());
  } catch (n) {
    n.code === "permission-denied"
      ? !SHOP && !xSaleOnly && new URLSearchParams(location.search).get("d") !== "main"
        ? location.replace("kirish.html")
        : ((authUi.mode = "device"), showLogin())
      : showGate(
          '<div class="lock"><h1>Internet kerak</h1><div class="muted">Bu qurilmani birinchi marta ulash uchun internet kerak.</div><button class="btn primary" style="margin-top:16px" onclick="location.reload()">Qayta urinish</button></div>',
        );
  }
}
state.tab = xSaleOnly ? "sotuv" : store.get("eco.tab", "sotuv");
document
  .querySelectorAll("#tabs button")
  .forEach((n) => n.setAttribute("aria-selected", String(n.dataset.tab === state.tab)));
cv();
setInterval(() => {
  (cv(), renderOrderBadges());
}, 2e4);
try {
  let n = JSON.parse(localStorage.getItem("eco.theme") || "null");
  (applyTheme(
    n
      ? {
          mode: n.mode,
          icons: n.line ? "line" : "emoji",
          logo: n.logo || "",
        }
      : null,
  ),
    n && n.css && (qsel("#themeVars").textContent = n.css));
} catch {}
var fbConfig =
  (typeof window.ECO_FIREBASE_CONFIG == "object" && window.ECO_FIREBASE_CONFIG) ||
  store.get("eco.fbconfig", null);
fbConfig
  ? ((fire.app = initializeApp(fbConfig)),
    (fire.db = initializeFirestore(fire.app, {
      localCache: persistentLocalCache({
        tabManager: persistentMultipleTabManager(),
      }),
    })),
    (fire.auth = getAuth(fire.app)),
    showGate('<div class="lock"><h1>Yuklanmoqda\u2026</h1></div>'),
    onAuthStateChanged(fire.auth, async (n) => {
      if (!n) {
        try {
          await signInAnonymously(fire.auth);
        } catch {
          showGate(
            '<div class="lock"><h1>Internet kerak</h1><div class="muted">Birinchi ochilishda internet kerak.</div><button class="btn primary" style="margin-top:16px" onclick="location.reload()">Qayta urinish</button></div>',
          );
        }
        return;
      }
      ((fire.user = n), checkDevice());
    }))
  : showGate(firstSetupHtml());
