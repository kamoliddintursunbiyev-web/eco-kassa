// Bosh ekrandagi namuna kassa: yorliq bosilsa chekka qator qo'shiladi. Hech narsa serverga yuborilmaydi.
(() => {
  const T = JSON.parse(document.getElementById("demo").textContent);
  const $ = (s) => document.querySelector(s);
  const rows = $(".rows"), total = $(".sum output"), sell = $(".sell"), state = $(".state");
  const money = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, " ");
  let cart = new Map([[0, 2]]), sold = false;

  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  const reset = () => { sold = false; cart = new Map(); };

  function draw(fresh) {
    rows.replaceChildren(...[...cart].map(([i, q]) => {
      const li = el("li", null, i === fresh ? "new" : ""), [name, price] = T.goods[i];
      li.append(el("span", name), el("span", `${q} × ${money(price)}`), el("b", money(q * price)));
      if (!sold) {
        const x = el("button", "−");
        x.type = "button";
        x.setAttribute("aria-label", `${T.remove}: ${name}`);
        x.onclick = () => {
          if (q > 1) cart.set(i, q - 1); else cart.delete(i);
          draw();
          (rows.querySelector("button") || $(".tag")).focus();
        };
        li.append(x);
      }
      return li;
    }));
    if (!cart.size) rows.append(el("li", T.empty, "empty"));
    total.textContent = `${money([...cart].reduce((s, [i, q]) => s + q * T.goods[i][1], 0))} ${T.cur}`;
    sell.textContent = sold ? T.again : T.sell;
    sell.disabled = !cart.size;
    state.textContent = sold ? T.sold : "";
  }

  document.querySelectorAll(".tag").forEach((b, i) => {
    b.onclick = () => {
      if (sold) reset();
      cart.set(i, (cart.get(i) || 0) + 1);
      draw(i);
    };
  });
  sell.onclick = () => {
    if (sold) reset(); else sold = true;
    draw();
  };
  draw();
  // Kunduzgi / tungi ko'rinish (kassa bilan bir xil kalit)
  const mode = $(".mode");
  if (mode) mode.onclick = () => {
    const r = document.documentElement, dark = r.dataset.scheme ? r.dataset.scheme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
    r.dataset.scheme = dark ? "light" : "dark";
    try { localStorage.setItem("eco.mode", r.dataset.scheme); } catch {}
  };
})();
