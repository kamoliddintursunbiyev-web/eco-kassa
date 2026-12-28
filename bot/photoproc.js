// Tovar rasmi bilan ishlash — alohida jarayonda (photoworker.js), ish tugagach u o'chadi.
// Sababi: fon kesuvchi model (u2netp, wasm) bir marta ishlagach ~350 MB xotira oladi va wasm uni hech qachon qaytarmaydi,
// session.release() ham yordam bermaydi. Server ichida ishlasa, bitta rasmdan keyin bu xotira doim band turadi (Railway hisobiga yoziladi).
// Jarayon birinchi rasmda ochiladi (2–3 soniya), PHOTO_IDLE_MS (standart 5 daqiqa) ish bo'lmasa yopiladi.
// Bu yerda sharp, onnxruntime va zxing import qilinmaydi: ular faqat photoworker.js da.
import { fork } from 'node:child_process';

export const IDLE_MS = Number(process.env.PHOTO_IDLE_MS) || 5 * 60e3;
export const JOB_MS = Number(process.env.PHOTO_JOB_MS) || 3 * 60e3;   // Gemini niqobi ikki urinishda 80 soniyagacha kutadi

/** Rasm jarayonini ochib-yopadigan mijoz. Testlar uchun worker va vaqtlarni almashtirsa bo'ladi. */
export function photoClient({ worker = new URL('./photoworker.js', import.meta.url), idleMs = IDLE_MS, jobMs = JOB_MS } = {}) {
  let cur = null, seq = 0;

  function start() {
    // Rasm jarayoniga botning maxfiy kalitlari kerak emas.
    const { BOT_TOKEN, FIREBASE_SA, HUB_KEY, ...env } = process.env;
    const proc = fork(worker, [], { serialization: 'advanced', env });
    const me = { proc, jobs: new Map(), idle: null };
    const fail = why => {
      if (cur === me) cur = null;
      clearTimeout(me.idle);
      for (const j of me.jobs.values()) { clearTimeout(j.timer); j.reject(new Error(why)); }
      me.jobs.clear();
    };
    proc.on('message', ({ id, ok, value, error }) => {
      const j = me.jobs.get(id); if (!j) return;
      me.jobs.delete(id); clearTimeout(j.timer);
      if (!me.jobs.size) rest(me);
      ok ? j.resolve(value) : j.reject(new Error(error));
    });
    proc.on('error', e => fail('rasm jarayoni: ' + e.message));
    proc.on('exit', (code, sig) => fail(`rasm jarayoni to'xtadi (${sig || code})`));
    return me;
  }
  // Bo'sh turgan jarayon idleMs dan keyin yopiladi. Taymer serverni (va testlarni) ushlab turmaydi.
  function rest(me) {
    clearTimeout(me.idle);
    me.idle = setTimeout(() => stop(me), idleMs);
    me.idle.unref(); me.proc.unref(); me.proc.channel?.unref();
  }
  function stop(me) { if (cur === me) cur = null; clearTimeout(me.idle); me.proc.kill('SIGKILL'); }

  function call(fn, ...args) {
    const me = cur || (cur = start()), id = ++seq;
    clearTimeout(me.idle); me.proc.ref(); me.proc.channel?.ref();
    return new Promise((resolve, reject) => {
      // Osilib qolgan ish jarayon bilan birga to'xtatiladi: keyingi rasm toza jarayonda boshlanadi.
      const timer = setTimeout(() => { console.error('rasm jarayoni: vaqt tugadi', fn); stop(me); }, jobMs);
      me.jobs.set(id, { resolve, reject, timer });
      me.proc.send({ id, fn, args }, e => { if (e && me.jobs.delete(id)) { clearTimeout(timer); reject(e); } });
    });
  }
  return { call, pid: () => (cur ? cur.proc.pid : null) };
}

const { call } = photoClient();
export const cleanPhoto = (buf, { baseUrl, bg, size, maskKey } = {}) => call('cleanPhoto', buf, { baseUrl, bg, size, maskKey });
export const squareOriginal = (buf, bg, Z) => call('squareOriginal', buf, bg, Z);
export const toDataUrl = (buf, max) => call('toDataUrl', buf, max);
export const readCodes = buf => call('readCodes', buf);
export const designPhoto = (cut, { bg, lines, size } = {}) => call('designPhoto', cut, { bg, lines, size });
