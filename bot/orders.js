// Telegram do'kon buyurtmalari: raqam, narx tekshiruvi, mijozga holat xabarlari,
// rahbar uchun Telegramdan qabul/bekor qilish va mijozning «Buyurtmalarim» ro'yxati.
// Sof funksiyalar (pastki qism) testda tekshiriladi: tools/test/bot-orders.test.mjs

import { publicItems } from './katalog.js';

export const ORD_BTN = '📦 Buyurtmalarim';

const STATUS = {
  new: ['🕐', 'Yuborildi, tasdiq kutilmoqda'],
  accepted: ['✅', 'Qabul qilindi, tayyorlanmoqda'],
  done: ['🎉', 'Topshirildi'],
  cancelled: ['❌', 'Bekor qilindi'],
};
export const statusLine = (s) => (STATUS[s] ? `${STATUS[s][0]} ${STATUS[s][1]}` : String(s || ''));

// Mijoz yuborgan narxlarni katalogdagi joriy narx bilan solishtiradi.
export function recheck(items, catalog) {
  let total = 0;
  const changed = [], missing = [];
  for (const it of items || []) {
    const p = catalog[it.pid];
    const qty = Math.max(0, Number(it.qty) || 0);
    if (!p || p.hidden) { missing.push(it.name || it.pid); continue; }
    const price = Number(p.price) || 0;
    if (price !== Number(it.price)) changed.push({ name: p.name || it.name, was: Number(it.price) || 0, now: price });
    if (!p.inStock) missing.push(p.name || it.name);
    total += price * qty;
  }
  return { total, changed, missing };
}

export function reorderUrl(shopUrl, order) {
  const parts = (order.items || []).filter((i) => /^[\w-]{1,64}$/.test(String(i.pid || '')) && Number(i.qty) > 0)
    .map((i) => `${i.pid}:${Math.min(99, Math.floor(Number(i.qty)))}`);
  let hash = '';
  for (const p of parts) { if ((hash + ',' + p).length > 900) break; hash += (hash ? ',' : '') + p; }
  return hash ? `${shopUrl.split('#')[0]}#re=${hash}` : null;
}

export function adminKeyboard(id, status, confirmCancel = false) {
  if (confirmCancel) return { inline_keyboard: [[{ text: '❌ Ha, bekor qilish', callback_data: `ord:can2:${id}` }, { text: '↩️ Yo\'q', callback_data: `ord:back:${id}` }]] };
  const row = [];
  if (status === 'new') row.push({ text: '✅ Qabul qilish', callback_data: `ord:acc:${id}` });
  if (status === 'new' || status === 'accepted') row.push({ text: '❌ Bekor qilish', callback_data: `ord:can:${id}` });
  return { inline_keyboard: row.length ? [row] : [] };
}

export function itemsText(items, esc) {
  return (items || []).map((i) => `   • ${esc(i.name)} × ${i.qty}`).join('\n');
}

export function adminText(o, h) {
  const { esc, money, LINE } = h;
  const chk = o.check || {};
  const warn = [];
  if (o.verified === false) warn.push('⚠️ <i>Telegram orqali tasdiqlanmagan — ehtiyot bo\'ling</i>');
  if (chk.changed && chk.changed.length) warn.push(`⚠️ Narx o'zgargan: ${chk.changed.map((c) => `${esc(c.name)} ${money(c.was)} → ${money(c.now)}`).join('; ')}`);
  if (chk.missing && chk.missing.length) warn.push(`⚠️ Sotuvda yo'q: ${chk.missing.map(esc).join(', ')}`);
  const totalLine = chk.total != null && chk.total !== o.total
    ? `💵 <b>${money(chk.total)} so'm</b> <s>${money(o.total)}</s> (joriy narxda)`
    : `💵 <b>${money(o.total)} so'm</b>`;
  return `📨 <b>Telegram buyurtma${o.no ? ` #${o.no}` : ''}</b>${o.verified ? ' ✅' : ''}\n${LINE}\n`
    + `👤 ${esc(o.name)} · ${esc(o.phone)}${o.tgUser ? ` · @${esc(o.tgUser)}` : ''}\n${itemsText(o.items, esc)}\n${totalLine}\n`
    + `${o.delivery === 'delivery' ? `🚚 Yetkazish: ${esc(o.address)}` : '🏪 Do\'kondan olib ketadi'}${o.comment ? `\n💬 ${esc(o.comment)}` : ''}`
    + `${warn.length ? '\n\n' + warn.join('\n') : ''}`
    + `${o.status && o.status !== 'new' ? `\n\n<b>Holat:</b> ${statusLine(o.status)}${o.by ? ` · ${esc(o.by)}` : ''}${o.saleNo ? ` · chek ${esc(o.saleNo)}` : ''}` : ''}`;
}

export function customerText(o, status, h) {
  const { esc, money, LINE, shop } = h;
  const n = o.no ? ` #${o.no}` : '';
  const head = {
    new: `📨 <b>Buyurtmangiz${n} yuborildi</b>\nDo'kon tasdiqlashi bilan shu yerga xabar beramiz.`,
    accepted: `✅ <b>Buyurtmangiz${n} qabul qilindi</b>\n${o.delivery === 'delivery' ? 'Tayyorlab, manzilingizga yetkazamiz.' : 'Tayyorlab qo\'yamiz — do\'konga kelib olib ketishingiz mumkin.'}`,
    done: `🎉 <b>Buyurtmangiz${n} topshirildi</b>\n${esc(shop)}ni tanlaganingiz uchun rahmat! 🌿`,
    cancelled: `❌ <b>Buyurtmangiz${n} bekor qilindi</b>\nSavol bo'lsa, «☎️ Bog'lanish» tugmasi orqali do'konga yozing.`,
  }[status];
  if (!head) return null;
  return `${head}\n${LINE}\n${itemsText(o.items, esc)}\n💵 <b>${money(o.check && o.check.total != null ? o.check.total : o.total)} so'm</b>`;
}

export function myOrdersText(list, h) {
  const { esc, money, LINE, fmt } = h;
  if (!list.length) return `📦 Hozircha buyurtmangiz yo'q.\n\n«🛍 Do'kon» tugmasi orqali buyurtma bering — tayyorlab qo'yamiz 🌿`;
  return `📦 <b>Buyurtmalaringiz</b>\n${LINE}\n` + list.map((o) => `<b>#${o.no || '—'}</b> · ${fmt(o.ts)}\n${statusLine(o.status)}\n${itemsText(o.items, esc)}\n   💵 ${money(o.check && o.check.total != null ? o.check.total : o.total)} so'm`).join('\n\n');
}

// ---------- Bot bilan bog'lanish ----------
export function initOrders(d) {
  const { db, admin, tg, send, esc, money, LINE, fmt, sleep, admins, isAdmin, settings, verifyInitData, SHOP_URL, SINCE, live } = d;
  const h = { esc, money, LINE, fmt };
  const FV = admin.firestore.FieldValue;
  const unverified = [];
  let spamWarned = 0;

  async function nextNo() {
    const ref = db.doc('meta/botState');
    return db.runTransaction(async (t) => {
      const s = await t.get(ref);
      const no = (Number(s.exists && s.data().orderSeq) || 0) + 1;
      t.set(ref, { orderSeq: no }, { merge: true });
      return no;
    });
  }

  async function catalogFor(items) {
    const refs = [...new Set((items || []).map((i) => String(i.pid || '')).filter((id) => /^[\w-]{1,64}$/.test(id)))].map((id) => db.doc(`catalog/${id}`));
    const out = {};
    if (refs.length) for (const s of await db.getAll(...refs)) if (s.exists) out[s.id] = { id: s.id, ...s.data() };
    // Do'kon sahifasi tovarni to'g'ridan-to'g'ri kassadan oladi: katalogga hali ko'chmagan yangi tovar ham topilsin.
    const L = live && live();
    if (L) { const miss = refs.map((r) => L.products.get(r.id)).filter((p) => p && !out[p.id]); for (const p of publicItems(miss, L.settings)) out[p.id] = p; }
    return out;
  }

  async function refreshAdminMessages(id, o) {
    for (const m of o.adminMsgs || []) {
      await tg('editMessageText', { chat_id: m.chat, message_id: m.id, text: adminText({ id, ...o }, h), parse_mode: 'HTML', reply_markup: adminKeyboard(id, o.status), link_preview_options: { is_disabled: true } }).catch(() => {});
      await sleep(40);
    }
  }

  async function tellCustomer(ref, o, status) {
    if (!o.verified || !o.tgId || (o.told && o.told[status])) return;
    await ref.update({ [`told.${status}`]: Date.now() });
    const st = await settings();
    const text = customerText(o, status, { ...h, shop: st.shopName || 'Eco Aroma' });
    const url = status === 'cancelled' || status === 'done' ? reorderUrl(SHOP_URL, o) : null;
    if (text) await send(o.tgId, text, url ? { inline_keyboard: [[{ text: '🔁 Qayta buyurtma', web_app: { url } }]] } : undefined).catch(() => {});
  }

  async function onNew(ref, o) {
    const ok = verifyInitData(o.initData, o.tgId);
    const no = await nextNo();
    const check = recheck(o.items, await catalogFor(o.items));
    const base = { adminNotified: true, verified: ok, no, check, told: {}, initData: FV.delete() };
    await ref.update(base);
    const doc = { ...o, ...base };
    delete doc.initData;
    if (!ok) {
      // Saytdan (brauzer) kelgan buyurtmada Telegram ma'lumoti bo'lmaydi — bu oddiy holat. Spam deb faqat:
      // Telegram ID ko'rsatib tasdiqdan o'tmaganlar yoki bitta telefondan 10 daqiqada 3 tadan ko'pi, yoki umumiy 30 tadan ko'pi.
      const now = Date.now(), key = o.tgId ? 'tg' : 'ph:' + String(o.phone || '').replace(/\D/g, '').slice(-9);
      unverified.push({ t: now, key }); while (unverified.length && now - unverified[0].t > 600e3) unverified.shift();
      const same = unverified.filter(x => x.key === key).length;
      if (same > 3 || unverified.length > 30) {
        if (now - spamWarned > 3600e3) {
          spamWarned = now;
          for (const id of await admins()) { await send(id, '⚠️ <b>Diqqat:</b> 10 daqiqada ko\'p tasdiqlanmagan buyurtma keldi — spam bo\'lishi mumkin. Ular kassadagi «Buyurtmalar» bo\'limida «Tasdiqlanmagan» belgisi bilan turadi.'); await sleep(40); }
        }
        return;
      }
    }
    const msgs = [];
    for (const id of await admins()) {
      const r = await send(id, adminText({ id: ref.id, ...doc }, h), adminKeyboard(ref.id, 'new'));
      if (r && r.ok) msgs.push({ chat: id, id: r.result.message_id });
      await sleep(40);
    }
    if (msgs.length) await ref.update({ adminMsgs: msgs });
    await tellCustomer(ref, doc, 'new');
  }

  db.collection('orders').where('ts', '>=', SINCE).onSnapshot(async (snap) => {
    for (const ch of snap.docChanges()) {
      const o = ch.doc.data();
      try {
        if (ch.type === 'added' && o.status === 'new' && !o.adminNotified) { await onNew(ch.doc.ref, o); continue; }
        // Yangi kod ko'rgan buyurtmalardagina (told mavjud) holat xabari yuboriladi — eski buyurtmalarga spam bo'lmaydi.
        if (ch.type === 'removed' || !o.told || o.status === 'new') continue;
        if (!o.told[o.status]) {
          await tellCustomer(ch.doc.ref, o, o.status);
          if (!(o.told.admin === o.status)) { await ch.doc.ref.update({ 'told.admin': o.status }); await refreshAdminMessages(ch.doc.id, o); }
        }
      } catch (e) { console.error('order', ch.doc.id, e.message); }
    }
  }, (e) => console.error('orders listener', e.message));

  async function onCallback(q) {
    const [, act, id] = String(q.data).split(':');
    const answer = (text, alert = false) => tg('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: alert });
    if (!(await isAdmin(q.from.id))) return answer('Bu faqat rahbar uchun', true);
    if (!/^[\w-]{1,64}$/.test(id || '')) return answer('');
    const ref = db.doc(`orders/${id}`);
    const msg = q.message;
    if (act === 'can' || act === 'back') {
      const s = await ref.get();
      if (!s.exists) return answer('Buyurtma topilmadi', true);
      await tg('editMessageReplyMarkup', { chat_id: msg.chat.id, message_id: msg.message_id, reply_markup: adminKeyboard(id, s.data().status, act === 'can') });
      return answer('');
    }
    const want = act === 'acc' ? 'accepted' : act === 'can2' ? 'cancelled' : null;
    if (!want) return answer('');
    const by = `Telegram · ${[q.from.first_name, q.from.last_name].filter(Boolean).join(' ') || q.from.id}`;
    const res = await db.runTransaction(async (t) => {
      const s = await t.get(ref);
      if (!s.exists) return 'yo\'q';
      const cur = s.data().status;
      if (want === 'accepted' && cur !== 'new') return cur;
      if (want === 'cancelled' && !['new', 'accepted'].includes(cur)) return cur;
      t.update(ref, { status: want, by });
      return 'ok';
    });
    if (res === 'ok') return answer(want === 'accepted' ? 'Qabul qilindi ✅' : 'Bekor qilindi');
    const s = await ref.get();
    if (s.exists) await refreshAdminMessages(id, s.data());
    return answer(res === 'yo\'q' ? 'Buyurtma topilmadi' : `Holati allaqachon: ${statusLine(res)}`, true);
  }

  async function myOrders(chat, fromId, kb) {
    const snap = await db.collection('orders').where('tgId', '==', fromId).get();
    const list = snap.docs.map((x) => ({ id: x.id, ...x.data() })).filter((o) => o.verified === true).sort((a, b) => b.ts - a.ts).slice(0, 6);
    await send(chat, myOrdersText(list, h), kb);
    const last = list.find((o) => o.status === 'done' || o.status === 'cancelled');
    const url = last && reorderUrl(SHOP_URL, last);
    if (url) await send(chat, `🔁 <b>#${last.no || ''}</b> buyurtmani bir tugma bilan qaytarish:`, { inline_keyboard: [[{ text: '🔁 Qayta buyurtma', web_app: { url } }]] });
  }

  return { onCallback, myOrders };
}
