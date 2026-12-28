// EAN shtrix-kod tekshiruv raqami. Rasm kutubxonalarisiz: asosiy server ularni yuklamasligi uchun photo.js dan alohida.
export function eanCheck(d12) {
  let s = 0;
  for (let i = 0; i < 12; i++) s += Number(d12[i]) * (i % 2 ? 3 : 1);
  return String((10 - (s % 10)) % 10);
}
export function eanValid(c) {
  c = String(c || '');
  if (/^\d{13}$/.test(c)) return eanCheck(c.slice(0, 12)) === c[12];
  if (/^\d{8}$/.test(c)) { let s = 0; for (let i = 0; i < 7; i++) s += Number(c[i]) * (i % 2 ? 1 : 3); return String((10 - (s % 10)) % 10) === c[7]; }
  return false;
}
