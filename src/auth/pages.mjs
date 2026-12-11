// royxat.html va kirish.html matnlari. build.mjs ularni shell.html ga qo'yadi.
export const PAGES = [
  {
    file: "royxat.html", entry: "signup.js", robots: "index,follow",
    title: "Do'kon ochish · Eco Kassa",
    desc: "Eco Kassa'da do'koningizni oching: 30 kun bepul, keyin oyiga 10 AQSH dollari.",
    body: `<section class="intro"><h1>Do'koningizni <em>1 daqiqada</em> oching</h1>
<p>Sotuv, ombor, mijozlar qarzi va hisobot bitta kassada. Kompyuterda ham, telefonda ham ishlaydi.</p>
<ul class="facts">
<li><span class="n">1</span><div><b>Nom va telefon</b>Do'kon nomi va telefon raqamingizni yozasiz.</div></li>
<li><span class="n">2</span><div><b>Login va parol</b>Keyingi oynada rahbar uchun login va parol yaratasiz.</div></li>
<li><span class="n">3</span><div><b>30 kun bepul</b>Bir oy to'liq ishlatasiz. Keyin oyiga 10 $.</div></li>
</ul></section>
<section class="card"><h2>Yangi do'kon</h2><p class="sub">Kartangiz so'ralmaydi.</p>
<form id="signup" novalidate>
<label for="name">Do'kon nomi<input id="name" type="text" maxlength="60" autocomplete="organization" required placeholder="Masalan: Gul do'koni"></label>
<label for="phone">Telefon raqam<input id="phone" type="tel" inputmode="tel" maxlength="20" autocomplete="tel" required placeholder="+998 90 123 45 67"></label>
<div class="terms"><b>Shartlar:</b> birinchi 30 kun bepul. Keyin obuna oyiga 10 AQSH dollari. Muddat tugashidan oldin kassada va Telegram'da ogohlantiramiz. To'lov qilinmasa, kassa va Telegram do'kon ishlamay qoladi, ma'lumotlaringiz esa saqlanib turadi va to'lovdan keyin hammasi joyida ochiladi.</div>
<label class="check" for="agree"><input id="agree" type="checkbox"> Shartlar bilan tanishdim</label>
<button class="go" type="submit">Do'konni ochish</button>
<p class="msg" role="status" aria-live="polite"></p>
</form>
<a class="ghost" href="kirish.html">Do'koningiz bormi? Kirish</a></section>`,
  },
  {
    file: "kirish.html", entry: "login.js", robots: "noindex",
    title: "Kirish · Eco Kassa",
    desc: "Eco Kassa'dagi do'koningizga kirish.",
    body: `<section class="intro"><h1>Xush <em>kelibsiz</em></h1>
<p>Do'kon kodini yozing. Login va parolni keyingi oynada, kassaning o'zida kiritasiz.</p>
<ul class="facts">
<li><span class="n">?</span><div><b>Kod qayerda?</b>Do'kon ochilganda ko'rsatilgan. Kassada: Sozlamalar → «Telegram bot va obuna».</div></li>
<li><span class="n">✓</span><div><b>Yangi qurilma</b>Birinchi marta kirishda internet kerak, keyin oflayn ham ishlaydi.</div></li>
</ul></section>
<section class="card"><h2>Kassaga kirish</h2><p class="sub">Shu qurilmada ochilgan do'konlar pastda turadi.</p>
<div id="recent"></div>
<form id="login" novalidate>
<label for="code">Do'kon kodi<input id="code" type="text" maxlength="200" autocomplete="off" autocapitalize="none" spellcheck="false" required placeholder="masalan: gul-dokoni"></label>
<button class="go" type="submit">Davom etish</button>
<p class="msg" role="status" aria-live="polite"></p>
</form>
<a class="ghost" href="royxat.html">Yangi do'kon ochish (30 kun bepul)</a></section>`,
  },
];
