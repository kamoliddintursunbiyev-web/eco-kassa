// Tovar rasmi: qo'lni olib tashlash (Gemini niqobi), bezakli fon va yozuv. Tovarning o'zi AI bilan qayta chizilmaydi.
import assert from "node:assert/strict";
import test from "node:test";
import { pickMaskModel, pickImageModel, parseSeg, pickItem, boxPx, polyPx, cleanLines, bgPrompt, MASK_PROMPT } from "../../bot/photoai.js";

test("model tanlash: niqobga oddiy flash, fonga eng arzon flash rasm modeli", () => {
  const names = ["gemini-2.5-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-image", "gemini-3.1-flash-lite-image", "gemini-3-pro-image-preview", "gemini-2.5-flash-preview-tts"];
  assert.equal(pickMaskModel(names), "gemini-3.8-flash");
  assert.equal(pickMaskModel([]), "gemini-2.5-flash");
  assert.equal(pickImageModel(names), "gemini-3.1-flash-lite-image");
  assert.equal(pickImageModel(["gemini-3-pro-image-preview", "gemini-2.5-flash"]), "");   // pro — qimmat, olinmaydi
  assert.equal(pickImageModel(["gemini-2.5-flash-image", "gemini-3.1-flash-image"]), "gemini-3.1-flash-image");
});

test("niqob javobi: ```json``` ichida ham o'qiladi, qo'l bo'lagi tanlanmaydi", () => {
  const txt = '```json\n[{"box_2d":[100,300,900,700],"mask":"data:image/png;base64,AAA","label":"hand"},{"box_2d":[200,350,800,650],"mask":"data:image/png;base64,BBB","label":"hand cream tube"}]\n```';
  const items = parseSeg(txt);
  assert.equal(items.length, 2);
  assert.equal(pickItem(items).label, "hand cream tube");
  assert.equal(pickItem(parseSeg("tushunmadim")), null);
  assert.equal(pickItem([{ box_2d: [0, 0, 500, 500], label: "fingers" }]), null);
});

test("niqob koordinatalari: quti va ko'pburchak pikselga to'g'ri o'tadi", () => {
  assert.deepEqual(boxPx([250, 100, 750, 900], 1000, 800), { left: 100, top: 200, width: 800, height: 400 });
  const box = [0, 500, 1000, 1000];                          // o'ng yarmi (W=200, H=100)
  // Butun rasmga nisbatan berilgan nuqtalar (hammasi quti ichida) — shundayligicha
  assert.deepEqual(polyPx([[600, 100], [900, 900]], box, 200, 100), [[120, 10], [180, 90]]);
  // Quti ichida nisbiy nuqtalar (rasmga nisbatan olinsa qutidan chiqadi) — qutiga moslanadi
  assert.deepEqual(polyPx([[0, 0], [1000, 1000]], box, 200, 100), [[100, 0], [200, 100]]);
});

test("yozuv: 3 qatorgacha, qisqa, xavfli belgilarsiz; «-» — yozuvsiz", () => {
  assert.deepEqual(cleanLines(["Qo'lni yumshatadi", "  - Terini quruqlikdan saqlaydi ", "", "<b>75 ml</b>", "To'rtinchisi"]), ["Qo'lni yumshatadi", "Terini quruqlikdan saqlaydi", "b75 ml/b"]);
  assert.deepEqual(cleanLines("Bir\nIkki"), ["Bir", "Ikki"]);
  assert.deepEqual(cleanLines("-"), []);
  assert.ok(cleanLines(["x".repeat(60)])[0].length <= 38);
});

test("Gemini so'rovlari: niqob qo'lni chiqaradi, fon bo'sh (tovar, qo'l, yozuvsiz)", () => {
  assert.match(MASK_PROMPT, /exclude any hand/);
  const p = bgPrompt("Nivea qo'l kremi 75 ml", "Krem");
  assert.match(p, /no product/); assert.match(p, /no hands/); assert.match(p, /no text/);
  assert.match(p, /Nivea qo'l kremi 75 ml/);
});
