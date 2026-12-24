/* Firebase funksiyalari (vendor/firebase.js ichida siqilgan nomlar bilan) */
var fsIncrement = Ly,
  fsSetDoc = wn,
  fsDoc = ct,
  fsUpdateDoc = xy,
  fsGetDocs = Xa,
  fsCollection = ai,
  fsWriteBatch = ad,
  fsOnSnapshot = ks,
  fsQuery = As,
  fsWhere = Ss,
  fsGetDoc = sd,
  fsOrderBy = Ry,
  fsLimit = Py,
  initializeApp = Yc,
  initializeFirestore = _y,
  persistentLocalCache = Oy,
  persistentMultipleTabManager = Vy,
  getAuth = Sl,
  onAuthStateChanged = El,
  signInAnonymously = Il;

/* ---------- Ko'p do'konli platforma ----------
   ?d=<do'kon> — yangi do'konlar ma'lumoti shops/<do'kon>/... ostida (asosiy Eco Aroma — ildizda, ?d=main).
   Barcha fsDoc/fsCollection chaqiruvlari avtomatik shu do'kon ichiga yo'naltiriladi. */
var SHOP = (() => {
  try {
    let q = new URLSearchParams(location.search).get("d");
    if (q === "main") return (localStorage.removeItem("eco.shop"), "");
    if (q) return ((q = q.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40)), localStorage.setItem("eco.shop", q), q);
    return (localStorage.getItem("eco.shop") || "").replace(/[^a-z0-9-]/g, "");
  } catch {
    return "";
  }
})();
var SALES_PHONE = "+998 93 270 47 17"; /* sayt: src/sayt/text.mjs PHONE */
var PRICE_USD = 10; /* oylik obuna; bot/platform.js da ham shu son */
var DEF_SHOP = SHOP ? "Do'kon" : "Eco Aroma",
  SHOP_KIND = SHOP ? "" : "kosmetika "; /* AI maslahatlari uchun */
var rootDoc = ct,
  rootCollection = ai;
fsDoc = (db, ...p) => (SHOP && db && db.type === "firestore" ? ct(db, "shops", SHOP, ...p) : ct(db, ...p));
fsCollection = (db, ...p) => (SHOP && db && db.type === "firestore" ? ai(db, "shops", SHOP, ...p) : ai(db, ...p));
var GLOBAL_KEYS = ["eco.shop", "eco.mode", "eco.fbconfig", "eco.bp"],
  nsKey = (k) => (SHOP && String(k).startsWith("eco.") && !GLOBAL_KEYS.includes(k) ? "eco@" + SHOP + k.slice(3) : k);

var state = {
    db: null,
    dl: null,
    products: {},
    clients: {},
    suppliers: {},
    sales: [],
    payments: [],
    purchases: [],
    settings: {
      shopName: DEF_SHOP,
      staff: [],
      phone: "",
      footer: "Xaridingiz uchun rahmat!",
      allowNegative: !0,
      maxDisc: 10,
      sellerPrice: !1,
    },
    tab: "sotuv",
    cart: [],
    cartClient: null,
    discount: {
      type: "pct",
      val: 0,
    },
    pay: {
      cash: "",
      card: "",
      cb: "",
    },
    q: "",
    report: "today",
    loaded: !1,
  },
  qsel = (n, e = document) => e.querySelector(n),
  esc = (n) =>
    String(n ?? "").replace(
      /[&<>"']/g,
      (e) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[e],
    ),
  money = (n) =>
    Math.round(Number(n) || 0)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, " "),
  num = (n) => {
    let e = parseFloat(String(n).replace(/\s/g, "").replace(",", "."));
    return isFinite(e) ? e : 0;
  },
  newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
  pad2 = (n) => String(n).padStart(2, "0"),
  fmtDateTime = (n) => {
    let e = new Date(n);
    return `${pad2(e.getDate())}.${pad2(e.getMonth() + 1)}.${String(e.getFullYear()).slice(2)} ${pad2(e.getHours())}:${pad2(e.getMinutes())}`;
  },
  fmtDay = (n) => {
    let e = new Date(n);
    return `${e.getFullYear()}-${pad2(e.getMonth() + 1)}-${pad2(e.getDate())}`;
  };
function toast(n) {
  let e = document.createElement("div");
  ((e.className = "toast"),
    (e.textContent = n),
    document.body.appendChild(e),
    setTimeout(() => e.remove(), 2600));
}
var store = {
  get(n, e) {
    n = nsKey(n);
    try {
      let t = localStorage.getItem(n);
      return t == null ? e : JSON.parse(t);
    } catch {
      return e;
    }
  },
  set(n, e) {
    n = nsKey(n);
    try {
      localStorage.setItem(n, JSON.stringify(e));
    } catch {}
  },
};
state.seller = null;
state.role = null;
state.bp = store.get("eco.bp", "1");
var isOwner = () => state.role === "owner",
  bufHex = (n) => [...new Uint8Array(n)].map((e) => e.toString(16).padStart(2, "0")).join(""),
  pbkdf2 = async (n, e, t = 1e5) => {
    let i = await crypto.subtle.importKey("raw", new TextEncoder().encode(n), "PBKDF2", !1, ["deriveBits"]),
      r = new Uint8Array(e.match(/../g).map((s) => parseInt(s, 16)));
    return bufHex(
      await crypto.subtle.deriveBits(
        {
          name: "PBKDF2",
          salt: r,
          iterations: t,
          hash: "SHA-256",
        },
        i,
        256,
      ),
    );
  },
  nT = () => bufHex(crypto.getRandomValues(new Uint8Array(16)));
async function hashPassword(n) {
  let e = nT();
  return {
    salt: e,
    iter: 31e4,
    hash: await pbkdf2(n, e, 31e4),
  };
}
async function iT(n, e) {
  return n
    ? n.hash && n.salt
      ? (await pbkdf2(e, n.salt, n.iter || 1e5)) === n.hash
      : n.pinHash
        ? (await legacyHash(e)) === n.pinHash
        : !1
    : !1;
}
var normText = (n) =>
    String(n || "")
      .trim()
      .toLowerCase()
      .replace(/[’‘`ʻʼ´]/g, "'")
      .replace(/\s+/g, " "),
  legacyHash = async (n) => {
    let e = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("eco-aroma:" + n));
    return [...new Uint8Array(e)].map((t) => t.toString(16).padStart(2, "0")).join("");
  };
var fire = {
    app: null,
    db: null,
    auth: null,
    user: null,
    pending: 0,
    unsubs: [],
  },
  incBy = (n) => fsIncrement(Number(n) || 0);
function trackWrite(n) {
  (fire.pending++,
    renderConn(),
    n.then(
      () => {
        (fire.pending--, renderConn());
      },
      (e) => {
        (fire.pending--,
          renderConn(),
          console.error(e),
          toast("Serverga yozib bo'lmadi: " + (e.code || e.message)));
      },
    ));
}
async function dbSet(n, e, t) {
  if (!fire.db) throw (toast("Baza ulanmagan"), new Error("nodb"));
  let i = {
    ...t,
  };
  (delete i.id, (i.by = fire.user ? fire.user.email : ""), trackWrite(fsSetDoc(fsDoc(fire.db, n, e), i)));
}
async function dbUpdate(n, e, t) {
  trackWrite(fsUpdateDoc(fsDoc(fire.db, n, e), t));
}
function renderConn() {
  let n = qsel("#conn");
  if (!n) return;
  let e = navigator.onLine;
  fire.pending > 0
    ? ((n.className = "conn off"),
      (n.textContent = e
        ? `Yuborilmoqda\u2026 (${fire.pending})`
        : `Internet yo'q \xB7 ${fire.pending} ta yozuv kutmoqda`))
    : ((n.className = "conn " + (e ? "on" : "off")),
      (n.textContent = e ? "Serverda saqlangan \u2713" : "Internet yo'q \xB7 ishlayveradi"));
}
window.addEventListener("online", renderConn);
window.addEventListener("offline", renderConn);
function downloadFile(n, e, t) {
  let i = new Blob([e], {
      type: t,
    }),
    r = document.createElement("a");
  ((r.href = URL.createObjectURL(i)),
    (r.download = n),
    document.body.appendChild(r),
    r.click(),
    setTimeout(() => {
      (URL.revokeObjectURL(r.href), r.remove());
    }, 1500));
}
async function rT() {
  let n = async (t) =>
    (await fsGetDocs(fsCollection(fire.db, t))).docs.map((r) => [t + "/" + r.id, r.data()]);
  toast("Zaxira tayyorlanmoqda\u2026");
  let e = [];
  for (let t of [
    "products",
    "clients",
    "suppliers",
    "sales",
    "payments",
    "purchases",
    "meta",
    "returns",
    "expenses",
    "shifts",
    "inventory",
    "stockLog",
    "certs",
    "certUses",
    "broadcasts",
    "orders",
    "catalog",
  ])
    e = e.concat(await n(t));
  (downloadFile(
    `eco-kassa-zaxira-${fmtDay(Date.now())}.json`,
    JSON.stringify({
      app: "eco-aroma-kassa",
      v: 2,
      ts: Date.now(),
      docs: e,
    }),
    "application/json",
  ),
    store.set("eco.lastBackup", Date.now()),
    toast(`Zaxira yuklab olindi \xB7 ${e.length} ta yozuv`),
    render());
}
