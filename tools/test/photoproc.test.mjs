// Rasm jarayoni: ish bo'lmasa yopiladi (xotira bo'shaydi), yiqilsa yoki osilib qolsa — xato qaytadi va keyingi rasm yangi jarayonda ishlaydi.
import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { photoClient } from "../../bot/photoproc.js";

const make = (o) => photoClient({ worker: new URL("./photoproc.fake.mjs", import.meta.url), ...o });
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (f) => { for (let i = 0; i < 100 && !f(); i++) await sleep(20); return f(); };

test("Buffer va sozlamalar o'zgarmay boradi va qaytadi; bot kalitlari rasm jarayoniga o'tmaydi", async () => {
  process.env.BOT_TOKEN = "1:x"; process.env.FIREBASE_SA = "{}"; process.env.HUB_KEY = "k";
  const c = make(), r = await c.call("echo", Buffer.from([1, 2, 255]), { bg: undefined, lines: ["a"] });
  assert.ok(Buffer.isBuffer(r.buf)); assert.deepEqual([...r.buf], [1, 2, 255]);
  assert.deepEqual(r.opt, { bg: undefined, lines: ["a"] });
  assert.ok(!r.env.some((k) => ["BOT_TOKEN", "FIREBASE_SA", "HUB_KEY"].includes(k)));
  for (const k of ["BOT_TOKEN", "FIREBASE_SA", "HUB_KEY"]) delete process.env[k];
});

test("ketma-ket rasmlar bitta jarayonda; ish tugab, vaqt o'tsa jarayon yopiladi; keyin yangisi ochiladi", async () => {
  const c = make({ idleMs: 300 });
  await c.call("echo"); const pid = c.pid();
  await sleep(150); await c.call("echo"); assert.equal(c.pid(), pid);
  await sleep(200); assert.equal(c.pid(), pid);              // ikkinchi ish hisobni qaytadan boshladi
  assert.ok(await until(() => !alive(pid))); assert.equal(c.pid(), null);
  await c.call("echo"); assert.notEqual(c.pid(), pid);
});

test("ishdagi xato chaqiruvchiga yetadi, jarayon ishlayveradi", async () => {
  const c = make(); await c.call("echo"); const pid = c.pid();
  await assert.rejects(c.call("fail"), /empty/);
  await c.call("echo"); assert.equal(c.pid(), pid);
});

test("jarayon yiqilsa yoki osilib qolsa — xato, keyingi rasm ishlaydi", async () => {
  const c = make({ jobMs: 400 });
  await assert.rejects(c.call("die"), /to'xtadi/);
  await c.call("echo");
  await assert.rejects(c.call("hang"), /to'xtadi/);
  await c.call("echo");
});

test("server rasm kutubxonalarini o'zi yuklamaydi", () => {
  const read = (f) => fs.readFileSync(new URL(`../../bot/${f}`, import.meta.url), "utf8");
  for (const f of fs.readdirSync(new URL("../../bot/", import.meta.url)).filter((f) => f.endsWith(".js") && !["photo.js", "photoworker.js"].includes(f)))
    assert.doesNotMatch(read(f), /^import .*(sharp|onnxruntime-web|zxing-wasm|\.\/photo\.js)/m, f);
});
