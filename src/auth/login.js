// Kirish (kirish.html): do'kon kodi orqali o'z kassangizga o'tish. Login va parol kassaning o'zida so'raladi.
import { doc, getDoc } from "firebase/firestore";
import { $, esc, msg, cleanCode, recentShops, firebase } from "./common.js";

const list = recentShops();
if (list.length) {
  $("#recent").innerHTML = `<ul class="recent">${list.slice(0, 5).map((x) => `<li><a href="./?d=${encodeURIComponent(x.id)}"><span>${esc(x.name || x.id)}</span><small>${esc(x.id)}</small></a></li>`).join("")}</ul><div class="or">yoki boshqa do'kon</div>`;
}

$("#login").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const code = cleanCode($("#code").value);
  if (!code) return msg("Do'kon kodini yozing.", "err");
  if (code === "main") return void location.assign("./?d=main");
  const btn = ev.target.querySelector("button"); btn.disabled = true;
  msg("Tekshirilmoqda…");
  try {
    const { db } = await firebase();
    const d = await getDoc(doc(db, "shops", code));
    if (!d.exists()) { btn.disabled = false; return msg("Bunday kodli do'kon topilmadi. Kodni tekshiring.", "err"); }
    location.assign("./?d=" + encodeURIComponent(code));
  } catch {
    btn.disabled = false;
    msg("Internetga ulanib bo'lmadi. Qayta urinib ko'ring.", "err");
  }
});
