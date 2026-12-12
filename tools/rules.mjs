// firestore.rules generatsiyasi: firestore.base.rules (bitta do'kon qoidalari) →
//   1) asosiy do'kon (Firestore ildizi) — o'zgarishsiz;
//   2) har bir yangi do'kon: shops/{shop}/... — xuddi shu qoidalar, yo'llar do'kon ichida,
//      + to'lov muddati (activeUntil) tugasa kassa qurilmalari ishlamaydi,
//      + birinchi rahbarni faqat do'konni ochgan qurilma o'rnatadi, bot tokenini kassa o'qiy olmaydi;
//   3) signupReq — do'kon ochish so'rovi (server bajaradi).
// Ishlatish: node tools/rules.mjs  (build.mjs ham chaqiradi)
import { readFileSync, writeFileSync } from 'node:fs';

const base = readFileSync(new URL('../firestore.base.rules', import.meta.url), 'utf8').replace(/\r\n/g, '\n');   // Windows'da git CRLF beradi
const open = base.indexOf('match /databases/{db}/documents {');
const start = open + 'match /databases/{db}/documents {'.length;
const end = base.lastIndexOf('}', base.lastIndexOf('}') - 1);
const body = base.slice(start, end);

const must = (text, find) => { if (!text.includes(find)) throw new Error('rules.mjs: topilmadi: ' + find); return text; };
let shop = body.replaceAll('/databases/$(db)/documents/', '/databases/$(db)/documents/shops/$(shop)/');
shop = must(shop, 'function isDevice() {\n      return request.auth != null').replace(
  'function isDevice() {\n      return request.auth != null',
  'function shopDoc() {\n      return get(/databases/$(db)/documents/shops/$(shop)).data;\n    }\n' +
  '    function shopActive() {\n      return shopDoc().get(\'activeUntil\', 0) > request.time.toMillis() && shopDoc().get(\'blocked\', false) != true;\n    }\n' +
  '    function isDevice() {\n      return request.auth != null && shopActive()');
shop = must(shop, "&& !exists(/databases/$(db)/documents/shops/$(shop)/secret/owner);").replace(
  "&& !exists(/databases/$(db)/documents/shops/$(shop)/secret/owner);",
  "&& !exists(/databases/$(db)/documents/shops/$(shop)/secret/owner)\n        && request.auth.uid == shopDoc().get('ownerDevice', '');");
// Ichki (do'kon) qamrovdagi funksiyalar tashqi bilan bir xil nomda bo'lmasin — oxiriga «S» qo'shiladi.
for (const name of [...new Set([...shop.matchAll(/function (\w+)\(/g)].map(m => m[1]))])
  shop = shop.replace(new RegExp(`\\b${name}\\(`, 'g'), `${name}S(`);
const indent = t => t.split('\n').map(l => (l.trim() ? '  ' + l : l)).join('\n');

let rootBody = must(body, "'clients','payments','stockLog','certUses','private']);").replace(
  "'clients','payments','stockLog','certUses','private']);",
  "'clients','payments','stockLog','certUses','private','shops','signupReq','payReq']);");
// Boshqa do'konlarning kartasi va so'rovlarini asosiy do'kon qurilmalari ham o'qiy olmaydi.
rootBody = must(rootBody, "'tgUsers','private','imgBackup']);").replace(
  "'tgUsers','private','imgBackup']);", "'tgUsers','private','imgBackup','shops','signupReq','payReq']);");

const out = `${base.slice(0, start)}${rootBody}
    // ================= Ko'p do'konli platforma =================
    // Do'kon ochish so'rovi: faqat o'z qurilmasi uchun, server bajaradi va natijani yozadi.
    match /signupReq/{uid} {
      allow read: if request.auth != null && request.auth.uid == uid;
      allow create: if request.auth != null && request.auth.uid == uid
        && request.resource.data.keys().hasOnly(['name', 'phone', 'ts', 'claim'])
        && (!('claim' in request.resource.data) || (request.resource.data.claim is string && request.resource.data.claim.size() <= 100))
        && request.resource.data.name is string && request.resource.data.name.size() <= 60
        && request.resource.data.phone is string && request.resource.data.phone.size() <= 20;
      allow update, delete: if false;
    }
    // Obunani uzaytirish so'rovi: faqat shu do'konga ulangan qurilma (muddat tugagandan keyin ham). Server o'qiydi.
    match /payReq/{shop} {
      allow read, delete: if false;
      allow create, update: if request.auth != null
        && exists(/databases/$(db)/documents/shops/$(shop)/devices/$(request.auth.uid))
        && request.resource.data.keys().hasOnly(['ts', 'uid'])
        && request.resource.data.uid == request.auth.uid && request.resource.data.ts is number;
    }
    // Do'kon kartasi (nom, muddat): manzilini bilgan o'qiydi, ro'yxatini hech kim ololmaydi. Faqat server yozadi.
    // Egasining telefoni bu yerda EMAS — shops/{shop}/private/owner da.
    // Platforma egasi (asosiy do'kon rahbari, tizimga kirgan): hamma do'konlar ro'yxatini ko'radi,
    // bloklaydi/ochadi va to'lovdan keyin muddatni uzaytiradi. Boshqa maydonlarga tegolmaydi.
    match /shops/{shop} {
      allow get: if true;
      allow list: if isOwner();
      allow create, delete: if false;
      allow update: if isOwner()
        && request.resource.data.diff(resource.data).affectedKeys().hasOnly(['blocked', 'activeUntil', 'plan', 'paidAt', 'paidBy'])
        && request.resource.data.get('activeUntil', 0) is number
        && request.resource.data.get('plan', 'trial') in ['trial', 'paid']
        && request.resource.data.get('blocked', false) is bool;
      // Egasining telefoni: faqat platforma egasi o'qiydi.
      match /private/owner {
        allow get: if isOwner();
      }
${indent(shop)}
    }
${base.slice(end)}`;
const text = out.replace("rules_version = '2';", "rules_version = '2';\n// AVTOMATIK YARATILGAN — firestore.base.rules ni tahrirlang, so'ng: node tools/rules.mjs");
writeFileSync(new URL('../firestore.rules', import.meta.url), text);
writeFileSync(new URL('../bot/firestore.rules', import.meta.url), text);   // server o'zi e'lon qiladi
console.log('firestore.rules yangilandi');
