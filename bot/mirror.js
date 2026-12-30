// Firestore yozuvlarining xotiradagi jonli nusxasi (onSnapshot orqali).
// Nega: bot har xabarda va har daqiqada bir xil yozuvlarni qayta o'qirdi — bu bepul kunlik limitni (50 000 o'qish) yerdi,
// limit tugasa esa bot mijozga umuman javob bermay qolardi. Nusxa tayyor bo'lsa, o'qish kerak emas: limit tugagan
// paytda ham ro'yxatdan o'tish ishlayveradi (yozish limiti alohida). Nusxa hali kelmagan bo'lsa — odatdagidek o'qiladi.

/** Bitta hujjat. get() → ma'lumot yoki null; replace()/patch() — o'zimiz yozgan qiymat darhol ko'rinsin. */
export function mirrorDoc(db, path, label = path) {
  let ready = false, data = null;
  db.doc(path).onSnapshot(d => { data = d.exists ? d.data() : null; ready = true; }, e => { ready = false; console.error(`${label} nusxa`, e.message); });
  return {
    ready: () => ready,
    peek: () => (ready ? data || {} : null),
    async get() { if (ready) return data; const d = await db.doc(path).get(); return d.exists ? d.data() : null; },
    replace(v) { if (ready) data = v; },
  };
}

/** Butun to'plam (kichiklari uchun: bot foydalanuvchilari, mijozlar).
    own: true — bu to'plamni faqat shu server yozadi: o'zimiz o'zgartirgan yozuvni kechikkan snapshot orqaga qaytarmasin. */
export function mirrorCol(db, name, { own = false } = {}) {
  let ready = false; const map = new Map(), touched = new Set();
  db.collection(name).onSnapshot(snap => {
    for (const ch of snap.docChanges()) {
      const id = ch.doc.id;
      if (ch.type === 'removed') { map.delete(id); touched.delete(id); continue; }
      if (own && touched.has(id)) continue;
      map.set(id, ch.doc.data());
    }
    ready = true;
  }, e => { ready = false; console.error(`${name} nusxa`, e.message); });
  return {
    ready: () => ready,
    async get(id) {
      id = String(id);
      if (ready || touched.has(id)) return map.has(id) ? { ...map.get(id) } : null;
      const d = await db.doc(`${name}/${id}`).get(); return d.exists ? d.data() : null;
    },
    /** [[id, ma'lumot], ...] */
    async entries() {
      if (ready) return [...map.entries()];
      return (await db.collection(name).get()).docs.map(d => [d.id, d.data()]);
    },
    /** Yozilgan qiymatni nusxaga qo'shish. base — nusxada hali bo'lmagan yozuvning ma'lum qiymati. */
    patch(id, v, base) { id = String(id); if (own) touched.add(id); map.set(id, { ...(map.get(id) || base || {}), ...v }); },
  };
}
