// Telegram do'kon sahifasi uchun tovarlar ro'yxati: serverning xotirasidan beriladi, Firestore'dan o'qilmaydi.
// Oldin har bir mijoz do'konni ochganda butun katalog (1800+ yozuv) Firestore'dan o'qilardi va kunlik bepul limit tugardi.
//   GET /katalog/<do'kon|main>.json          — {items:[{id,name,price,cat,img,inStock}]}
//   GET /katalog/<do'kon|main>/rasm/<id>     — kassada saqlangan (base64) rasm
// Faqat mijozga baribir ochiq ma'lumot: tannarx, qoldiq soni va yashirilgan tovarlar chiqmaydi.
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';

const num = v => Number(v) || 0;
const hash = s => createHash('sha1').update(s).digest('hex').slice(0, 10);

/** catalogDoc qoidasi bilan bir xil: arxiv va noTg yashirin, minusga sotish yoqilgan bo'lsa hammasi mavjud. */
export function publicItems(products, settings, imgBase = '') {
  const neg = (settings || {}).allowNegative !== false, out = [];
  for (const p of products) {
    if (!p || !p.id || !p.name || p.archived || p.noTg) continue;
    const raw = String(p.img || '');
    const img = raw.startsWith('data:') ? `${imgBase}${encodeURIComponent(p.id)}?v=${hash(raw)}` : raw;
    out.push({ id: p.id, name: String(p.name), price: num(p.price), cat: String(p.cat || ''), img, inStock: num(p.qty) > 0 || neg });
  }
  return out;
}

/** Firestore'dagi «catalog» nusxasi (do'kon sahifasi server javob bermaganda shundan o'qiydi). Oldin uni har bir kassa
    qurilmasi butun ro'yxatni (1800+ yozuv) o'qib turib yangilardi; endi faqat server, faqat o'zgargan tovarni yozadi. */
export function catalogDoc(p, neg = true) {
  return { name: p.name || '', price: num(p.price), cat: p.cat || '', img: p.img || '', inStock: !p.archived && (num(p.qty) > 0 || neg), hidden: !!p.archived || !!p.noTg };
}
export function catalogSync(write) {
  const seen = new Map();
  return (changes, ready, neg) => {
    for (const ch of changes) {
      if (ch.type === 'removed') { seen.delete(ch.doc.id); continue; }
      const v = catalogDoc(ch.doc.data(), neg), key = hash(JSON.stringify(v));
      if (seen.get(ch.doc.id) === key) continue;
      seen.set(ch.doc.id, key);
      if (ready) write(ch.doc.id, v);   // birinchi to'liq ro'yxat faqat eslab qolinadi
    }
  };
}

/** getShop(id) → { products: Map, settings } yoki null (do'kon yo'q yoki ma'lumot hali yuklanmagan). true qaytarsa — so'rov bajarildi. */
export function katalogHandler(getShop, { ttl = 30e3 } = {}) {
  const cache = new Map();
  return (req, res) => {
    const u = new URL(req.url, 'http://x'), m = /^\/katalog\/([a-z0-9-]{1,40})(?:\.json|\/rasm\/([^/]{1,200}))$/.exec(u.pathname);
    if (!m) return false;
    const head = { 'Access-Control-Allow-Origin': '*', 'X-Content-Type-Options': 'nosniff' };
    const fail = code => { res.writeHead(code, { ...head, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end('{"error":"yo\'q"}'); return true; };
    if (req.method !== 'GET') return fail(405);
    const id = m[1] === 'main' ? '' : m[1], shop = getShop(id);
    if (!shop) return fail(503);
    if (m[2]) {
      let pid; try { pid = decodeURIComponent(m[2]); } catch { return fail(400); }
      const p = shop.products.get(pid), im = p && !p.archived && !p.noTg && /^data:(image\/(?:webp|jpeg|png));base64,(.+)$/s.exec(String(p.img || ''));
      if (!im) return fail(404);
      res.writeHead(200, { ...head, 'Content-Type': im[1], 'Cache-Control': 'public, max-age=604800' });
      res.end(Buffer.from(im[2], 'base64')); return true;
    }
    let c = cache.get(id);
    if (!c || Date.now() - c.ts > ttl) {
      const host = req.headers.host || '', proto = /^(localhost|127\.)/.test(host) ? 'http' : 'https';
      const body = JSON.stringify({ items: publicItems(shop.products.values(), shop.settings, `${proto}://${host}/katalog/${m[1]}/rasm/`) });
      c = { ts: Date.now(), tag: `"${hash(body)}"`, gz: gzipSync(body), body }; cache.set(id, c);
    }
    const h = { ...head, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache', ETag: c.tag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === c.tag) { res.writeHead(304, h); res.end(); return true; }
    const gz = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    res.writeHead(200, gz ? { ...h, 'Content-Encoding': 'gzip' } : h); res.end(gz ? c.gz : c.body); return true;
  };
}
