import fs from "node:fs";
import path from "node:path";
import { decodePng } from "./png.mjs";

const [refDir, candDir, tolArg] = process.argv.slice(2);
if (!refDir || !candDir) {
  console.error("usage: compare-frames.mjs <reference-dir> <candidate-dir> [mean-abs-tolerance]");
  process.exit(2);
}
const tolerance = Number(tolArg ?? 0.5);
const names = fs.readdirSync(refDir).filter((f) => /^tick-\d{4}\.png$/.test(f)).sort();
if (names.length === 0) {
  console.error(`compare-frames: no tick-NNNN.png in ${refDir}`);
  process.exit(2);
}
let failed = 0;
for (const name of names) {
  const candFile = path.join(candDir, name);
  if (!fs.existsSync(candFile)) {
    console.log(`${name} MISSING`);
    failed += 1;
    continue;
  }
  const a = decodePng(path.join(refDir, name));
  const b = decodePng(candFile);
  if (a.w !== b.w || a.h !== b.h || a.ch !== b.ch) {
    console.log(`${name} SIZE ${a.w}x${a.h} vs ${b.w}x${b.h}`);
    failed += 1;
    continue;
  }
  let sum = 0;
  for (let y = 0; y < a.h; y++) {
    const ra = a.rows[y];
    const rb = b.rows[y];
    for (let i = 0; i < a.w * a.ch; i++) {
      if (a.ch === 4 && i % 4 === 3) continue;
      sum += Math.abs(ra[i] - rb[i]);
    }
  }
  const mean = sum / (a.w * a.h * 3);
  const ok = mean <= tolerance;
  if (!ok) failed += 1;
  console.log(`${name} mean ${mean.toFixed(3)} ${ok ? "ok" : "FAIL"}`);
}
console.log(`compare-frames: ${names.length - failed} of ${names.length} within mean absolute error ${tolerance}`);
process.exit(failed ? 1 : 0);
