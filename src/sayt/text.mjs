// Rasmiy sayt matnlari. Uchala tilda kalitlar bir xil bo'lishi shart (tools/test/sayt.test.mjs tekshiradi).
// Faqat dasturda bor imkoniyatlar yoziladi.
export const BASE = "https://kamoliddintursunbiyev-web.github.io/eco-kassa/";

// Ochiq aloqa raqami (egasi ruxsati bilan). Kassadagi nusxasi: src/app.js SALES_PHONE.
export const PHONE = "+998 93 270 47 17";

export const LANGS = {
  uz: {
    path: "sayt/", name: "O‘zbekcha", short: "O‘z",
    title: "Eco Kassa: do‘kon uchun kassa, ombor va qarz daftari",
    desc: "Sotuv, ombor, mijozlar qarzi va hisobot bitta dasturda. Kompyuter va telefonda, internet uzilganda ham ishlaydi. Birinchi 30 kun bepul.",
    skip: "Asosiy qismga o‘tish", langLabel: "Til",
    nav: { can: "Imkoniyatlar", start: "Boshlash", price: "Narxi", faq: "Savollar" }, enter: "Kassaga kirish", mode: "Kunduzgi yoki tungi ko‘rinish",
    h1: "Do‘koningiz hisobi bitta kassada",
    lead: "Sotuv, ombor, mijozlar qarzi va hisobot. Kompyuterda ham, telefonda ham ishlaydi. Internet uzilsa, savdo to‘xtamaydi.",
    cta: "Do‘konni ochish", ctaNote: "30 kun bepul, keyin oyiga $10. Do‘kon nomi va telefon raqami yetarli.",
    demo: {
      label: "Sinab ko‘ring: narx yorlig‘ini bosing", shop: "Namuna do‘kon", empty: "Chek bo‘sh. Javondan tovar tanlang.",
      total: "Jami", sell: "Sotish", again: "Yangi chek", sold: "Sotildi. Kassada ombor qoldig‘i ham kamayadi.", cur: "so‘m", remove: "Bittasini olib tashlash",
      goods: [["Yashil choy", 18000], ["Qahva", 64000], ["Asal", 75000], ["Guruch", 22000], ["Shampun", 46000], ["Sovun", 8000]],
    },
    blocks: [
      {
        h: "Sotuvchi tez sotadi", p: "Tovar nomi, shtrix-kod yoki telefon kamerasi bilan topiladi. Chek bir necha bosishda tayyor.",
        li: ["Naqd, karta yoki ikkalasi aralash to‘lov", "Chegirma, keshbek va sovg‘a sertifikati", "Qarzga sotish: qarz mijoz nomiga yoziladi", "Savatni kechiktirish va tovarni qaytarib olish", "58 va 80 mm chek qog‘ozi"],
        img: "sotuv", alt: "Eco Kassa sotuv oynasi: chapda tovarlar, o‘ngda savat va to‘lov",
      },
      {
        h: "Omborda nima borligi ko‘rinib turadi", p: "Har bir sotuv qoldiqni o‘zi kamaytiradi. Tugayotgan tovar va yaroqlilik muddati alohida ro‘yxatda.",
        li: ["Tovarlarni Exceldan yuklash", "Yetkazib beruvchidan kirim va unga qarzingiz", "Inventarizatsiya va qoldiq tarixi", "Narx yorlig‘i va shtrix-kod chop etish"],
        img: "ombor", alt: "Eco Kassa ombor oynasi: tovarlar, kirim narxi, sotuv narxi va qoldiq",
      },
      {
        h: "Rahbar do‘konni telefondan kuzatadi", p: "Savdo, foyda, xarajat va qarzlar telefonda ham ochiladi. Telegram botingizni ulasangiz, hisobot o‘zi keladi.",
        li: ["Har kuni kechqurun kunlik hisobot", "Katta chegirma, qaytarish va kassadagi kamomad haqida xabar", "Mijozlar uchun Telegram do‘kon va buyurtmalar", "Har bir xodimga alohida ruxsatlar"],
        img: "telefon", alt: "Eco Kassa bosh sahifasi telefonda: bugungi savdo, foyda va cheklar",
      },
    ],
    start: {
      h: "Bugunning o‘zida boshlaysiz",
      steps: [
        ["Do‘konni oching", "Do‘kon nomi va telefon raqamini yozasiz, keyin rahbar uchun login va parol yaratasiz."],
        ["Tovarlarni kiriting", "Bittalab qo‘shasiz yoki tayyor Excel ro‘yxatini yuklaysiz."],
        ["Soting", "Brauzerda ishlaydi, o‘rnatish shart emas. Xohlasangiz, telefon ekraniga qo‘shib qo‘yasiz."],
      ],
    },
    price: { h: "30 kun bepul, keyin oyiga 10 AQSH dollari", p: "Muddat tugashidan oldin kassada va Telegram’da ogohlantiramiz. To‘lov qilinmasa, kassa ishlamay qoladi, lekin ma’lumotlaringiz o‘chmaydi: to‘lovdan keyin hammasi joyida ochiladi." },
    faq: {
      h: "Ko‘p so‘raladigan savollar",
      q: [
        ["Internet uzilib qolsa nima bo‘ladi?", "Kassa ishlashda davom etadi. Internet qaytganda sotuvlar o‘zi yuboriladi. Faqat har bir qurilmani birinchi marta ulashda internet kerak."],
        ["Maxsus uskuna kerakmi?", "Yo‘q. Oddiy kompyuter yoki telefon yetarli. Shtrix-kod skaneri va chek printeri bo‘lsa, ish tezlashadi."],
        ["Soliq uchun fiskal chek chiqaradimi?", "Yo‘q. Eco Kassa do‘konning ichki hisobini yuritadi va onlayn-NKT o‘rnini bosmaydi. Fiskal chekni hozirgidek o‘z qurilmangizda chiqarasiz."],
        ["Dastur qaysi tilda?", "Kassa oynasi hozircha faqat o‘zbek tilida."],
        ["Ma’lumotlarim saqlanib qoladimi?", "Ma’lumotlar Google Firebase bazasida turadi. Zaxira faylini istagan payt yuklab olasiz. Telegram bot ulangan bo‘lsa, u har kecha yuboriladi."],
        ["Sotuvchi foyda va tannarxni ko‘radimi?", "Faqat siz ruxsat bersangiz. Narx, qoldiq, qaytarish va hisobotga ruxsat har bir xodim uchun alohida belgilanadi."],
      ],
    },
    end: "Birinchi chekni bugun uring", call: "Savol va to‘lov bo‘yicha", foot: "Do‘konlar uchun kassa dasturi",
  },
  ru: {
    path: "sayt/ru/", name: "Русский", short: "Рус",
    title: "Eco Kassa: касса, склад и учёт долгов для магазина",
    desc: "Продажи, склад, долги клиентов и отчёты в одной программе. Работает на компьютере и телефоне, даже без интернета. Первые 30 дней бесплатно.",
    skip: "Перейти к содержанию", langLabel: "Язык",
    nav: { can: "Возможности", start: "Как начать", price: "Цена", faq: "Вопросы" }, enter: "Войти в кассу", mode: "Светлая или тёмная тема",
    h1: "Весь учёт магазина в одной кассе",
    lead: "Продажи, склад, долги клиентов и отчёты. Работает и на компьютере, и на телефоне. Если пропадёт интернет, торговля не остановится.",
    cta: "Открыть магазин", ctaNote: "30 дней бесплатно, затем $10 в месяц. Нужны только название и телефон.",
    demo: {
      label: "Попробуйте: нажмите на ценник", shop: "Пример магазина", empty: "Чек пуст. Выберите товар с полки.",
      total: "Итого", sell: "Продать", again: "Новый чек", sold: "Продано. В кассе уменьшится и остаток на складе.", cur: "сум", remove: "Убрать одну штуку",
      goods: [["Зелёный чай", 18000], ["Кофе", 64000], ["Мёд", 75000], ["Рис", 22000], ["Шампунь", 46000], ["Мыло", 8000]],
    },
    blocks: [
      {
        h: "Продавец работает быстро", p: "Товар находится по названию, штрихкоду или через камеру телефона. Чек готов за несколько нажатий.",
        li: ["Оплата наличными, картой или вместе", "Скидки, кешбэк и подарочные сертификаты", "Продажа в долг с записью на клиента", "Отложенная корзина и возврат товара", "Чековая лента 58 и 80 мм"],
        img: "sotuv", alt: "Окно продажи Eco Kassa: слева товары, справа корзина и оплата",
      },
      {
        h: "Остатки на складе всегда на виду", p: "Каждая продажа сама уменьшает остаток. Для заканчивающихся товаров и сроков годности есть отдельные списки.",
        li: ["Загрузка товаров из Excel", "Приход от поставщика и ваш долг ему", "Инвентаризация и история остатков", "Печать ценников и штрихкодов"],
        img: "ombor", alt: "Склад в Eco Kassa: товары, закупочная цена, цена продажи и остаток",
      },
      {
        h: "Владелец следит за магазином с телефона", p: "Продажи, прибыль, расходы и долги открываются и на телефоне. Подключите свой Telegram-бот, и отчёты будут приходить сами.",
        li: ["Отчёт за день каждый вечер", "Сообщения о больших скидках, возвратах и недостаче в кассе", "Telegram-магазин и заказы для клиентов", "Отдельные права для каждого сотрудника"],
        img: "telefon", alt: "Главная страница Eco Kassa на телефоне: продажи за день, прибыль и чеки",
      },
    ],
    start: {
      h: "Начать можно сегодня",
      steps: [
        ["Откройте магазин", "Укажите название и телефон, затем создайте логин и пароль владельца."],
        ["Добавьте товары", "По одному или сразу готовым списком из Excel."],
        ["Продавайте", "Касса работает в браузере, устанавливать ничего не нужно. При желании добавьте её на экран телефона."],
      ],
    },
    price: { h: "30 дней бесплатно, затем 10 долларов США в месяц", p: "Перед окончанием срока предупредим в кассе и в Telegram. Без оплаты касса перестанет работать, но данные не удалятся: после оплаты всё откроется на прежнем месте." },
    faq: {
      h: "Частые вопросы",
      q: [
        ["Что будет, если пропадёт интернет?", "Касса продолжит работать. Когда связь вернётся, продажи отправятся сами. Интернет обязателен только при первом подключении каждого устройства."],
        ["Нужно ли особое оборудование?", "Нет. Хватит обычного компьютера или телефона. Со сканером штрихкодов и чековым принтером работа идёт быстрее."],
        ["Печатает ли она фискальный чек для налоговой?", "Нет. Eco Kassa ведёт внутренний учёт магазина и не заменяет онлайн-ККМ. Фискальный чек вы, как и сейчас, пробиваете на своём устройстве."],
        ["На каком языке программа?", "Интерфейс кассы пока только на узбекском языке."],
        ["Сохранятся ли мои данные?", "Данные хранятся в базе Google Firebase. Резервную копию можно скачать в любой момент. Если подключён Telegram-бот, он присылает её каждую ночь."],
        ["Видит ли продавец прибыль и закупочную цену?", "Только если вы разрешите. Доступ к ценам, остаткам, возвратам и отчётам настраивается для каждого сотрудника отдельно."],
      ],
    },
    end: "Пробейте первый чек сегодня", call: "Вопросы и оплата", foot: "Кассовая программа для магазинов",
  },
  en: {
    path: "sayt/en/", name: "English", short: "Eng",
    title: "Eco Kassa: point of sale, stock and customer debts for shops",
    desc: "Sales, stock, customer debts and reports in one app. Works on computer and phone, even offline. The first 30 days are free.",
    skip: "Skip to content", langLabel: "Language",
    nav: { can: "Features", start: "Get started", price: "Pricing", faq: "Questions" }, enter: "Sign in", mode: "Light or dark theme",
    h1: "Run your whole shop from one till",
    lead: "Sales, stock, customer debts and reports, on your computer and your phone. If the internet drops, you keep selling.",
    cta: "Open your shop", ctaNote: "Free for 30 days, then $10 a month. All you need is a shop name and a phone number.",
    demo: {
      label: "Try it: tap a price tag", shop: "Sample shop", empty: "The receipt is empty. Pick something from the shelf.",
      total: "Total", sell: "Sell", again: "New receipt", sold: "Sold. In the app, your stock goes down too.", cur: "UZS", remove: "Remove one",
      goods: [["Green tea", 18000], ["Coffee", 64000], ["Honey", 75000], ["Rice", 22000], ["Shampoo", 46000], ["Soap", 8000]],
    },
    blocks: [
      {
        h: "Cashiers sell quickly", p: "Find an item by name, by barcode or with the phone camera. A receipt takes a few taps.",
        li: ["Cash, card or a mix of both", "Discounts, cashback and gift certificates", "Sales on credit, recorded against the customer", "Parked carts and returns", "58 and 80 mm receipt paper"],
        img: "sotuv", alt: "Eco Kassa sales screen: items on the left, cart and payment on the right",
      },
      {
        h: "You can see what is in stock", p: "Every sale lowers the stock count. Items running low and expiry dates have their own lists.",
        li: ["Import items from Excel", "Supplier deliveries and what you owe them", "Stocktaking and stock history", "Price tag and barcode printing"],
        img: "ombor", alt: "Eco Kassa stock screen: items with cost price, selling price and quantity",
      },
      {
        h: "Owners check the shop from a phone", p: "Sales, profit, expenses and debts all open on your phone. Connect your own Telegram bot and the reports come to you.",
        li: ["A daily report every evening", "Alerts for large discounts, returns and cash shortages", "A Telegram shop where customers can order", "Separate permissions for each employee"],
        img: "telefon", alt: "Eco Kassa home screen on a phone: today’s sales, profit and receipts",
      },
    ],
    start: {
      h: "Start today",
      steps: [
        ["Open your shop", "Enter a shop name and phone number, then create the owner’s login and password."],
        ["Add your items", "One by one, or all at once from an Excel list."],
        ["Start selling", "It runs in the browser, so there is nothing to install. You can add it to your phone’s home screen."],
      ],
    },
    price: { h: "Free for 30 days, then 10 US dollars a month", p: "We warn you in the till and in Telegram before your time runs out. Without payment the till stops working, but your data is not deleted: pay, and everything opens where you left it." },
    faq: {
      h: "Common questions",
      q: [
        ["What happens if the internet goes down?", "The till keeps working and sends the sales when the connection returns. You only need internet the first time you connect each device."],
        ["Do I need special equipment?", "No. An ordinary computer or phone is enough. A barcode scanner and a receipt printer make the work faster."],
        ["Does it print fiscal receipts for the tax office?", "No. Eco Kassa keeps your shop’s internal records and does not replace Uzbekistan’s online cash register. You issue fiscal receipts on your own device, as you do now."],
        ["What language is the app in?", "For now the till itself is only in Uzbek."],
        ["Is my data safe?", "Your data is stored in Google Firebase. You can download a backup at any time, and a connected Telegram bot sends one every night."],
        ["Can cashiers see profit and cost prices?", "Only if you allow it. Access to prices, stock, returns and reports is set for each employee."],
      ],
    },
    end: "Ring up your first sale today", call: "Questions and payment", foot: "Point of sale for shops",
  },
};
