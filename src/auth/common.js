// Ro'yxat va kirish sahifalari uchun umumiy: Firebase, mavzu tugmasi, yordamchilar.
import { initializeApp } from "firebase/app";
import { getAuth, onAuthStateChanged, signInAnonymously } from "firebase/auth";
import { initializeFirestore } from "firebase/firestore";

export const $ = (s) => document.querySelector(s);
export const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const cleanCode = (s) => {
  let t = String(s || "").trim();
  const m = t.match(/[?&]d=([a-z0-9-]+)/i);   // kassa havolasi qo'yilsa ham ishlaydi
  if (m) t = m[1];
  return t.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 40);
};
export function msg(text, kind = "") { const el = $(".msg"); if (el) { el.textContent = text; el.className = "msg " + kind; } }

export function recentShops() {
  try { const l = JSON.parse(localStorage.getItem("eco.recent") || "[]"); return Array.isArray(l) ? l.filter((x) => x && x.id) : []; } catch { return []; }
}

// Kunduzgi / tungi ko'rinish (kassa bilan bir xil kalit: eco.mode)
$(".mode") && ($(".mode").onclick = () => {
  const r = document.documentElement, dark = r.dataset.scheme ? r.dataset.scheme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  r.dataset.scheme = dark ? "light" : "dark";
  try { localStorage.setItem("eco.mode", r.dataset.scheme); } catch {}
});

let ready = null;
/** Firebase'ga anonim kirish (kassa bilan bir xil qurilma identifikatori). */
export function firebase() {
  if (ready) return ready;
  ready = new Promise((resolve, reject) => {
    const app = initializeApp(window.ECO_FIREBASE_CONFIG);
    const db = initializeFirestore(app, {});
    const auth = getAuth(app);
    const t = setTimeout(() => reject(new Error("timeout")), 20000);
    onAuthStateChanged(auth, (u) => {
      if (u) { clearTimeout(t); resolve({ db, user: u }); return; }
      signInAnonymously(auth).catch((e) => { clearTimeout(t); reject(e); });
    });
  });
  return ready;
}
