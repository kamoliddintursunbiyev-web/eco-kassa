// Do'konning sof mantiqi (DOM va Firebase'siz) — node:test bilan tekshiriladi.

const CYR = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z", и: "i", й: "y", к: "k",
  л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "s",
  ч: "ch", ш: "sh", щ: "sh", ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya", ў: "o", қ: "q", ғ: "g", ҳ: "h",
};

// Qidiruv uchun: kichik harf, kirill → lotin, apostroflar va ortiqcha bo'shliqlar olib tashlanadi.
// "Атир", "atir", "ATIR" va "o‘g‘it" / "og'it" bir xil topiladi.
export function fold(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[а-яёўқғҳ]/g, (ch) => CYR[ch] ?? ch)
    .replace(/[ʻʼ'‘’`´]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function matches(product, query) {
  const q = fold(query);
  if (!q) return true;
  const hay = fold(`${product.name || ""} ${product.cat || ""}`);
  return q.split(" ").every((word) => hay.includes(word));
}

export function visible(catalog) {
  return Object.values(catalog)
    .filter((p) => p && !p.hidden && p.name)
    .sort((a, b) => Number(!!b.inStock) - Number(!!a.inStock) || fold(a.name).localeCompare(fold(b.name), "en"));
}

export function categories(products) {
  return [...new Set(products.map((p) => p.cat).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export const MAX_QTY = 99;

export function setQty(cart, id, qty) {
  const next = { ...cart };
  const n = Math.max(0, Math.min(MAX_QTY, Math.floor(Number(qty) || 0)));
  if (n) next[id] = n;
  else delete next[id];
  return next;
}

// Savatdagi faqat hozir mavjud va sotuvdagi tovarlar hisoblanadi.
export function lines(cart, catalog) {
  return Object.entries(cart)
    .map(([id, qty]) => ({ p: catalog[id], qty }))
    .filter((l) => l.p && !l.p.hidden && l.p.inStock && l.qty > 0);
}

export const total = (ls) => ls.reduce((sum, l) => sum + l.qty * (Number(l.p.price) || 0), 0);
export const count = (ls) => ls.reduce((sum, l) => sum + l.qty, 0);

export function money(n) {
  return Math.round(Number(n) || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
}

// "#re=pid:2,pid2:1" — botdagi «Qayta buyurtma» tugmasi shu ko'rinishda savatni to'ldiradi.
export function parseReorder(hash) {
  const m = /(?:^|[#&])re=([^&]*)/.exec(String(hash || ""));
  if (!m) return null;
  const out = {};
  for (const part of decodeURIComponent(m[1]).split(",")) {
    const [id, q] = part.split(":");
    const qty = Math.floor(Number(q));
    if (/^[\w-]{1,64}$/.test(id || "") && qty > 0) out[id] = Math.min(MAX_QTY, (out[id] || 0) + qty);
  }
  return Object.keys(out).length ? out : null;
}

export const WHEN = ["Iloji boricha tez", "Bugun kechqurun", "Ertaga"];

export function phoneOk(phone) {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("998")) return digits.length === 12;   // O'zbekiston: +998 XX XXX XX XX
  return digits.length === 9 || (digits.length >= 10 && digits.length <= 15);
}

// Buyurtma hujjati Firestore qoidasidagi kalitlar ro'yxatiga to'liq mos (firestore.rules → orders).
export function buildOrder(form, ls, user, initData, now = Date.now()) {
  const when = WHEN.includes(form.when) && form.when !== WHEN[0] ? `[${form.when}] ` : "";
  const delivery = form.delivery === "delivery" ? "delivery" : "pickup";
  return {
    ts: now,
    status: "new",
    src: initData ? "telegram" : "web",
    name: String(form.name || "").trim().slice(0, 80),
    phone: String(form.phone || "").trim().slice(0, 30),
    delivery,
    address: delivery === "delivery" ? String(form.address || "").trim().slice(0, 200) : "",
    comment: (when + String(form.comment || "").trim()).slice(0, 300),
    items: ls.slice(0, 50).map((l) => ({ pid: l.p.id, name: l.p.name, qty: l.qty, price: Number(l.p.price) || 0 })),
    total: total(ls),
    tgId: user ? user.id : 0,
    tgUser: user && user.username ? user.username : "",
    initData: String(initData || "").slice(0, 4096),
  };
}

export function validate(form, ls) {
  if (!ls.length) return "Savat bo'sh";
  if (!String(form.name || "").trim()) return "Ismingizni yozing";
  if (!phoneOk(form.phone)) return "Telefon raqamini to'liq yozing";
  if (form.delivery === "delivery" && !String(form.address || "").trim()) return "Manzilni yozing";
  return "";
}
