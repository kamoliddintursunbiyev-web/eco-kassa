// Rasm jarayoni: photoproc.js ochadi va yopadi. Og'ir kutubxonalar (sharp, onnxruntime, zxing) faqat shu yerda yuklanadi.
import * as photo from './photo.js';
import { objectMask } from './photoai.js';

const JOBS = {
  cleanPhoto: (buf, { maskKey, ...o }) => photo.cleanPhoto(buf, { ...o, objMask: maskKey ? (jpg, W, H) => objectMask(jpg, W, H, maskKey) : null }),
  squareOriginal: photo.squareOriginal, toDataUrl: photo.toDataUrl, readCodes: photo.readCodes, designPhoto: photo.designPhoto,
};
process.on('message', async ({ id, fn, args }) => {
  let msg;
  try { msg = { id, ok: true, value: await JOBS[fn](...args) }; } catch (e) { msg = { id, ok: false, error: (e && e.message) || String(e) }; }
  if (process.connected) process.send(msg);
});
process.on('disconnect', () => process.exit(0));   // server o'chsa, bu jarayon ham qolmaydi
