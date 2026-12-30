# Eco Aroma Kassa

Bitta PWA: kompyuterda (POS), brauzerda va telefonda (Android APK / "Bosh ekranga qo'shish") ishlaydi.
Ma'lumotlar Firebase (Firestore) da, internetsiz ham ishlaydi va internet qaytganda sinxronlanadi.

## Tuzilishi

| Joy | Nima |
|---|---|
| `src/app.js` | **Kassa ilovasining kodi — o'zgarishlar shu yerda qilinadi** |
| `src/styles.css` | Asosiy dizayn (CSS) |
| `src/shell.html` | Sahifa skeleti (yon menyu, sarlavha) |
| `src/vendor/` | Firebase SDK (siqilgan, qo'l tegizilmaydi) |
| `index.html` | **Yig'ilgan natija** — GitHub Pages shuni ko'rsatadi. Qo'lda tahrirlanmaydi |
| `src/shop/` | **Telegram do'kon (Mini App) kodi** — `shop.js` (ekranlar), `logic.js` (savat, qidiruv, buyurtma), `shop.css`, `shell.html` |
| `shop.html` | Yig'ilgan do'kon — qo'lda tahrirlanmaydi (`npm run build`) |
| `src/sayt/` | **Rasmiy sayt (uz/ru/en)** — matnlar `text.mjs` da; `npm run build` uni `sayt/` ga yig'adi (`sayt/img/` dagi rasmlar qo'lda qo'yiladi) |
| `bot/` | Telegram bot serveri (Railway) — buyurtmalar, kunlik hisobot, tungi zaxira |
| `firestore.rules` | Baza xavfsizlik qoidalari |
| `sw.js`, `manifest.json` | Oflayn rejim va telefonga o'rnatish |

## O'zgartirish tartibi

```bash
npm install          # bir marta
# src/app.js yoki src/styles.css ni tahrirlang
npm run build        # index.html qayta yig'iladi
npm run check        # e'lon qilinmagan nom / sintaksis tekshiruvi
npm test             # do'kon mantig'i va bot buyurtma oqimi testlari
python3 tools/smoke/run.py   # har bir bo'lim kompyuter va telefon o'lchamida ochilishini sinaydi
```

Keyin `index.html` va `shop.html` bilan birga commit qiling. Telefonlar yangi versiyani olishi uchun `sw.js` dagi
`eco-kassa-vNN` raqamini oshiring.

## Zaxira

- Bot har kecha 22:00 da rahbarlarga zaxira fayl yuboradi (yakshanba — to'liq, boshqa kunlar — yengil), `/zaxira` — darhol to'liq.
- Kassa: Sozlamalar → «Zaxira faylini yuklab olish» / «Zaxiradan tiklash» / «Zaxira faylini tekshirish».
- Tiklash faqat bazada **yo'q** yozuvlarni qaytaradi, mavjudlariga tegmaydi va natija hisobotini ko'rsatadi.

## Telegram bot (rahbar uchun)

- **Yangi tovar qo'shish** (`/yangi`, «➕ Yangi tovar» tugmasi yoki shunchaki tovar rasmini tashlash, faqat rahbar):
  bot fonni kesadi (kassadagi `ai/u2netp.onnx` modeli, sayt orqali yuklanadi), nomi va toifasini rasmdan
  kassadagi Gemini kaliti bilan taklif qiladi, keyin shtrix-kod (rasm yoki raqam; kodsiz tovarga `200…` kod beradi),
  toifa, kelish/sotish narxi, soni va muddatni so'raydi. Tasdiqlangach tovar `products` ga, qoldiq «Qoldiq tarixi»ga
  «Yangi tovar (Telegram bot)» deb yoziladi. Chala qoralama `botDrafts/{tgId}` da turadi, `/bekor` — bekor qilish.
  Tovarning 2-3 xil shtrix-/QR kodi bo'lsa (boshqa partiya, boshqa zavod): birinchi koddan keyin bot «yana kod bormi?» deb so'raydi
  (rasm yoki raqam; rasmda bir nechta kod bo'lsa — «Hammasi shu tovarniki»). Ko'pi bilan 5 ta kod; asosiysi `barcode`, qolgani `barcodes`.
  Shu nomli tovar bor-u, kodi boshqa bo'lsa — «🔗 Ha, shu — yangi kodini unga qo'shish» tugmasi yangi tovar ochmasdan kodni bor tovarga qo'shadi.
  Rasm ishlari alohida jarayonda bajariladi (`bot/photoproc.js` → `bot/photoworker.js`) va 5 daqiqa ish bo'lmasa u yopiladi
  (`PHOTO_IDLE_MS`): model ishlagach ~350 MB xotira oladi va uni faqat jarayon yopilganda qaytaradi.
  Rasm: fonni u2netp kesadi, Gemini esa «faqat tovar» niqobini beradi — ikkalasining kesishmasi tovarni ushlab turgan
  qo'lni olib tashlaydi (tovar piksellari o'zgarmaydi). Keyin «🎨 Bezakli rasm»: tovarga mos fon (Gemini rasm modeli, ~$0.034–0.045
  dona; bo'lmasa — tovar rangidan gradient) va qadoqdagi 2-3 afzallik yozuvi (`bot/assets/GolosText.ttf`, OFL). Tugmalar:
  «Shu rasm», «Boshqa fon», «Yozuvni o'zgartirish», «Oddiy oq fon». Kod: `bot/photoai.js`, `bot/photo.js` (`designPhoto`).
  O'z kaliti yo'q do'konlarga AI fon kuniga `AI_FREE_PHOTO_BG` (3) ta.
- **Bor tovarga rasm qo'yish** (`/surat` yoki «🖼 Rasm qo'yish», faqat rahbar): tovar kodi (rasm/raqam) yoki nomi bilan topiladi, keyin surati
  yuboriladi. Bot fonni kesib ko'rsatadi, tasdiqlangach faqat `img`/`imgClean` yoziladi (`products` va, bo'lsa, `catalog` nusxasi) —
  narx, son va kodlar o'zgarmaydi, AI so'rov ketmaydi. Rasm 300 px qilib saqlanadi: do'kon sahifasi hamma tovarni birga yuklaydi.
  «Yangi tovar» oqimida bor tovar chiqsa ham shu tugma taklif qilinadi. Qoralama: `botDrafts/surat_{tgId}`.
- **Bor tovarga kod qo'shish** (`/kod` yoki «🔢 Kod qo'shish», faqat rahbar): tovarni hozirgi kodi (rasm/raqam) yoki nomi bilan topib,
  yangi kodini qo'shadi. Kod boshqa tovarda bo'lsa — rad etiladi. Kassa, sotuv va marketpleyslar tovarni har qaysi kodi bilan topadi.
- **Rasxod** (`/rasxod` yoki «💸 Rasxod», faqat rahbar): summa, turi, qayerdan to'langani va izoh so'raladi,
  `expenses` ga kassadagi «Xarajat» bilan bir xil yoziladi («Kassadagi naqd» smena naqdidan ayiriladi).
- **Ogohlantirishlar** (Sozlamalar → «Telegram ogohlantirishlar»): katta chegirma, tannarxdan arzon sotuv, qaytarish,
  xarajat/to'lov tuzatilishi, kassada pul kam chiqishi. Rahbarning o'z harakatlari uchun xabar kelmaydi.
- **Ovozli kunlik hisobot** (21:30, yoki `/ovoz`, «🔊 Ovozli hisobot» tugmasi). Ovoz uchun kalit:
  kassadagi AI kaliti (Google Gemini, «Tahlil» bo'limida) avtomatik ishlatiladi; yoki Railway'da
  `AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION` (Madina ovozi), ixtiyoriy `TTS_VOICE`, `TTS_MODEL`, `GEMINI_API_KEY`.
- **Qarz eslatmasi** (Sozlamalar → «Qarz eslatmasi», odatda o'chiq): botdagi qarzdor mijozlarga har N kunda eslatma.

## Boshqa do'konlarga sotish

1. Yangi odamga rasmiy sayt havolasini yuboring (`sayt/`): «Do'konni ochish» → nom, telefon → o'z login/paroli. 30 kun bepul.
2. Har do'konning ma'lumoti alohida: `shops/<id>/...` (tovar, ombor, mijoz, qarz, xodim, hisobot, bot). Bir do'kon boshqasinikini ko'rmaydi.
3. Asosiy botda `/dokonlar`: do'konni tanlab, to'lovdan keyin 1/3/6/12 oyga uzaytirasiz yoki to'xtatasiz. Narx: oyiga 10 $ (`PRICE_USD`: `bot/platform.js` va `src/app.js`; sayt: `src/sayt/text.mjs`).
4. Muddat tugashiga 3 kun qolganda va tugaganda platforma egasiga va do'kon rahbariga xabar boradi; do'kon egasi kassada
   «Obunani uzaytirish»ni bossa, so'rov (`payReq/<id>`) platforma egasiga tugmalar bilan keladi.
5. Egasining telefoni `shops/<id>/private/owner` da (yopiq); ochiq kartada faqat nom, muddat va reja turadi.

## Telegram do'kon (Mini App)

- Katalog kassadagi tovarlardan avtomatik (`catalog`): rasm, narx, mavjudlik. «Telegram'da ko'rsatmaslik» belgisi bo'lgan tovar chiqmaydi.
- Qidiruv lotin/kirill va apostrofni farqlamaydi («шампунь» = «shampun», «o‘simlik» = «osimlik»), toifa bo'yicha ham topadi.
- Tovarni bosganda katta rasm va soni bilan karta ochiladi. Savat Telegram'ning pastki asosiy tugmasida (MainButton), «Orqaga» — Telegram tugmasi.
- Buyurtma: ism, telefon («📱 Raqamim» — Telegram'dagi raqamni bir bosishda oladi), olib ketish yoki yetkazish, «Qachon kerak?», izoh.
- `shop.html#re=pid:2,pid2:1` — savatni to'ldiradi (botdagi «🔁 Qayta buyurtma» tugmasi shuni ochadi).
- Buyurtma hujjati `firestore.rules` dagi kalitlarga mos bo'lishi shart — test buni tekshiradi.

## Buyurtma oqimi (bot, `bot/orders.js`)

1. Mijoz buyurtma beradi → bot unga **raqam** beradi (#1, #2, …), narxlarni katalogdagi joriy narx bilan solishtiradi
   (o'zgargan yoki sotuvda yo'q tovar bo'lsa rahbarga ⚠️ bilan yozadi) va rahbarlarga
   **«✅ Qabul qilish» / «❌ Bekor qilish»** tugmalari bilan xabar yuboradi.
2. Mijozga (faqat Telegram imzosi tasdiqlangan bo'lsa): «yuborildi» → «qabul qilindi» → «topshirildi» yoki «bekor qilindi».
   Holat kassadan ham, Telegram'dagi tugmadan ham o'zgartirilishi mumkin — barcha rahbarlardagi xabar yangilanadi.
3. Mijozda **«📦 Buyurtmalarim»** tugmasi: oxirgi buyurtmalar holati va «🔁 Qayta buyurtma».

## Tovar rasmlari (havola bilan)
- `rasm/<shtrix-kod>.webp` — kichik rasm fayllari, GitHub Pages tarqatadi. Tovarda faqat havola saqlanadi, shuning uchun baza va do'kon sahifasi og'irlashmaydi.
- Kassa → Tovarlar → «Exceldan»: `Nomi;Shtrix-kod;Rasm` ustunli CSV. Faylda narx, tannarx va qoldiq ustuni bo'lmasa, faqat rasm qo'yiladi: rasmi bor tovarga tegilmaydi, yangi tovar ochilmaydi.
- Bekor qilish: o'sha faylda `Rasm` ustuniga `-` yozib qayta yuklash (faqat shu yo'l bilan qo'yilgan rasmlar olib tashlanadi).
