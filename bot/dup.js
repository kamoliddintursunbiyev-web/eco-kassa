// Takror tovar: bitta shtrix-kod — bitta tovar. Bot (rasm/chat/«➕ Yangi tovar») va server qo'riqchisi shu
// faylni ishlatadi; kassa (src/app.js) ichida xuddi shu qoida «prodDupOf» bilan takrorlangan (test bilan solishtiriladi).

/** Tovarning barcha shtrix-kodlari (asosiy + qo'shimcha), takrorsiz. */
export const codesOf = p => [...new Set([p && p.barcode, ...((p && p.barcodes) || [])]
  .map(x => String(x || '').trim()).filter(Boolean))];

/** Nomni solishtirish uchun: kichik harf, apostrof/qo'shtirnoqsiz, ortiqcha bo'shliqsiz. */
export const nameKey = s => String(s || '').toLowerCase().normalize('NFKC')
  .replace(/[ʻʼ'`‘’"«»]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const live = (p, exceptId) => p && !p.archived && p.id !== exceptId;

/** Shu kodlardan biri boshqa (arxivda bo'lmagan) tovarda bormi? → { code, product } yoki null. */
export function codeOwner(products, codes, exceptId) {
  const want = [...new Set((codes || []).map(c => String(c || '').trim()).filter(Boolean))];
  for (const c of want) {
    const p = (products || []).find(x => live(x, exceptId) && codesOf(x).includes(c));
    if (p) return { code: c, product: p };
  }
  return null;
}

/** Aynan shu nomli boshqa tovar (nom 3 harfdan qisqa bo'lsa — tekshirilmaydi). */
export function nameTwin(products, name, exceptId) {
  const k = nameKey(name);
  if (k.length < 3) return null;
  return (products || []).find(x => live(x, exceptId) && nameKey(x.name) === k) || null;
}

/** Bazadagi takrorlar: bir kod bir nechta tovarda. → [{ code, items: [tovar, ...] }] (eskisi birinchi). */
export function dupGroups(products) {
  const by = new Map();
  for (const p of products || []) {
    if (!live(p)) continue;
    for (const c of codesOf(p)) { if (!by.has(c)) by.set(c, []); by.get(c).push(p); }
  }
  return [...by.entries()].filter(([, a]) => a.length > 1)
    .map(([code, a]) => ({ code, items: [...a].sort(older) }))
    .sort((a, b) => String(a.items[0].name || '').localeCompare(String(b.items[0].name || '')));
}

const older = (a, b) => (Number(a.created) || 0) - (Number(b.created) || 0) || String(a.id).localeCompare(String(b.id));

/**
 * Server qo'riqchisi: yangi qo'shilgan tovar p ning kodi undan OLDIN qo'shilgan tovarda bormi?
 * Bo'lsa — { code, product: eskisi }. Eskisi o'zi takror bo'lsa ham (eski ma'lumot) yangisi baribir to'xtatiladi.
 */
export function newcomerDup(products, p) {
  if (!live(p)) return null;
  const mine = codesOf(p);
  for (const c of mine) {
    const first = (products || []).filter(x => live(x, p.id) && codesOf(x).includes(c) && older(x, p) < 0).sort(older)[0];
    if (first) return { code: c, product: first };
  }
  return null;
}

/** /takror javobi: bazada bir xil kodli tovarlar ro'yxati (matn). h: { esc, money, LINE } */
export function dupReport(groups, h) {
  if (!groups.length) return `✅ <b>Takror tovar yo'q</b>\n${h.LINE}\nHar bir shtrix-kod faqat bitta tovarda.`;
  const L = [`⚠️ <b>Bir xil shtrix-kodli tovarlar: ${groups.length}</b>`, h.LINE];
  for (const g of groups.slice(0, 25)) {
    L.push(`🔢 <code>${h.esc(g.code)}</code>`, ...g.items.map((p, i) => `   ${i ? '•' : '◦'} ${h.esc(p.name || '—')} · ${h.money(Number(p.qty) || 0)} dona${i ? '' : ' <i>(birinchisi)</i>'}`));
  }
  if (groups.length > 25) L.push(`…va yana ${groups.length - 25} ta`);
  L.push('', 'Tuzatish: kassada ortiqchasining qoldig\'ini birinchisiga «Kirim» qiling, keyin ortiqchasini arxivga oling (Tovarlar → tovar → «Arxivga»).');
  return L.join('\n');
}

const csvCell = v => { const s = String(v ?? ''); return /[",;\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
/** /tovarlar fayli: Excel ochadigan CSV (UTF-8 BOM, «;» ajratgich). Takror kodlar alohida belgilanadi. */
export function productsCsv(products) {
  const act = (products || []).filter(p => p && !p.archived);
  const dup = new Set(dupGroups(act).map(g => g.code));
  const day = ts => (ts ? new Date(Number(ts) + 5 * 3600e3).toISOString().slice(0, 10).split('-').reverse().join('.') : '');
  const rows = [['Nomi', 'Shtrix-kod', 'Toifa', 'Sotuv narxi', 'Qoldiq', 'Qo\'shilgan', 'Takror kod']];
  for (const p of [...act].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))))
    rows.push([p.name || '', codesOf(p).join(', '), p.cat || '', Number(p.price) || 0, Number(p.qty) || 0, day(p.created), codesOf(p).some(c => dup.has(c)) ? 'HA' : '']);
  return '﻿' + rows.map(r => r.map(csvCell).join(';')).join('\r\n') + '\r\n';
}
