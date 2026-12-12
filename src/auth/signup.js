// Yangi do'kon ochish (royxat.html). So'rov signupReq/<qurilma> ga yoziladi, server do'konni yaratadi (30 kun bepul).
// Keyin kassa shu qurilmada «birinchi sozlash»ni ochadi: rahbar login va parolini egasi o'zi qo'yadi.
import { doc, getDoc, onSnapshot, setDoc } from "firebase/firestore";
import { $, esc, msg, firebase } from "./common.js";

const form = $("#signup");
// Egasi paneldan siz uchun ochgan do'kon: royxat.html?claim=<do'kon>.<kod> — nom va telefon allaqachon yozilgan.
const claim = (new URLSearchParams(location.search).get("claim") || "").trim().slice(0, 100);
if (claim) {
  $("#name").closest("label").hidden = true;
  $("#phone").closest("label").hidden = true;
  $(".card h2").textContent = "Do'koningiz tayyor";
  $(".card .sub").textContent = "Do'kon siz uchun ochilgan. Shartlarni belgilang va qabul qiling — keyin rahbar login-parolini qo'yasiz.";
  form.querySelector("button").textContent = "Do'konni qabul qilish";
}

function waiting(shop) {
  try { localStorage.setItem("eco.shop", shop); localStorage.setItem("eco.firstSetup", shop); } catch {}
  $(".card").innerHTML = `<h2>So'rovingiz qabul qilindi 🕓</h2>
    <p class="sub">Do'koningiz egasining tasdig'ini kutmoqda. Tasdiqlangach, 30 kunlik bepul muddat boshlanadi va kassa o'zi ochiladi.</p>
    <div>Do'kon kodi:</div>
    <div class="code">${esc(shop)}</div>
    <a class="go" href="./?d=${encodeURIComponent(shop)}">Kassani ochish</a>`;
}

function done(shop) {
  try { localStorage.setItem("eco.shop", shop); localStorage.setItem("eco.firstSetup", shop); } catch {}
  $(".card").innerHTML = `<h2>Do'koningiz ochildi 🎉</h2>
    <p class="sub">Keyingi qadamda rahbar uchun login va parol yaratasiz. Bu ishni shu qurilmada qiling.</p>
    <div>Do'kon kodi (boshqa kompyuter yoki telefondan kirishda kerak bo'ladi):</div>
    <div class="code">${esc(shop)}</div>
    <div class="terms">30 kun bepul. Muddat tugashidan oldin kassada va Telegram'da eslatma chiqadi. To'lov qilinmasa, kassa yopiladi, ma'lumotlaringiz o'chmaydi.</div>
    <a class="go" href="./?d=${encodeURIComponent(shop)}">Kassani ochish</a>`;
}

async function existing() {
  try {
    const { db, user } = await firebase();
    const d = await getDoc(doc(db, "signupReq", user.uid));
    const r = d.exists() && d.data().result;
    if (r && r.ok) {
      msg("");
      $(".card").insertAdjacentHTML("afterbegin", `<div class="terms">Bu qurilmadan <b>${esc(r.shop)}</b> do'koni allaqachon ochilgan. <a href="./?d=${encodeURIComponent(r.shop)}">Kassaga o'tish</a></div>`);
    }
  } catch {}
}

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const name = claim ? "" : $("#name").value.trim(), phone = claim ? "" : $("#phone").value.trim();
  if (!claim && name.length < 2) return msg("Do'kon nomini yozing (kamida 2 harf).", "err");
  if (!claim && phone.replace(/\D/g, "").length < 9) return msg("Telefon raqamni to'liq yozing.", "err");
  if (!$("#agree").checked) return msg("Davom etish uchun shartlar bilan tanishganingizni belgilang.", "err");
  const btn = form.querySelector("button"); btn.disabled = true;
  msg("Do'kon ochilmoqda…");
  let db, user;
  try { ({ db, user } = await firebase()); } catch { btn.disabled = false; return msg("Internetga ulanib bo'lmadi. Qayta urinib ko'ring.", "err"); }
  const ref = doc(db, "signupReq", user.uid);
  try {
    await setDoc(ref, claim ? { name, phone, claim, ts: Date.now() } : { name, phone, ts: Date.now() });
  } catch {
    btn.disabled = false;
    return msg("Bu qurilmadan do'kon allaqachon ochilgan yoki internet yo'q. Kirish sahifasidan foydalaning.", "err");
  }
  const timer = setTimeout(() => { btn.disabled = false; msg("Server javob bermadi. Birozdan keyin qayta urinib ko'ring yoki bizga qo'ng'iroq qiling.", "err"); }, 25000);
  const stop = onSnapshot(ref, (d) => {
    const r = d.exists() && d.data().result;
    if (!r) return;
    stop(); clearTimeout(timer);
    if (!r.ok) { btn.disabled = false; return msg(r.error || "Xatolik", "err"); }
    r.pending ? waiting(r.shop) : done(r.shop);
  }, () => {});
});
existing();
