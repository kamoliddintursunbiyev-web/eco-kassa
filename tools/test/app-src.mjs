// Kassa ilovasining to'liq manbasi: src/app/ dagi bo'limlar (build.mjs bilan bir xil tartibda).
import fs from "fs";
const dir = new URL("../../src/app/", import.meta.url);
export const appSrc = fs.readdirSync(dir).filter((f) => f.endsWith(".js")).sort()
  .map((f) => fs.readFileSync(new URL(f, dir), "utf8")).join("");
