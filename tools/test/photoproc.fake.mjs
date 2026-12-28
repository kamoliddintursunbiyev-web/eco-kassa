// photoproc.test.mjs uchun soxta rasm jarayoni.
process.on("message", ({ id, fn, args }) => {
  if (fn === "echo") process.send({ id, ok: true, value: { buf: args[0], opt: args[1], env: Object.keys(process.env) } });
  if (fn === "fail") process.send({ id, ok: false, error: "empty" });
  if (fn === "die") process.exit(7);
  // "hang" — javob bermaydi
});
process.on("disconnect", () => process.exit(0));
