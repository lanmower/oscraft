import fs from "node:fs";
import path from "node:path";
import { decodePng } from "./png.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const [refDir, candDir, tolArg] = args.filter((a) => !a.startsWith("--"));
if (!refDir || !candDir) {
  console.error("usage: compare-frames.mjs <reference-dir> <candidate-dir> [mean-abs-tolerance] [--grid=COLSxROWS] [--region-tol=N]");
  process.exit(2);
}
const tolerance = Number(tolArg ?? 0.5);
const grid = flag("grid") ? flag("grid").split("x").map(Number) : null;
if (grid && (grid.length !== 2 || grid.some((n) => !(n > 0)))) {
  console.error(`compare-frames: bad --grid=${flag("grid")}`);
  process.exit(2);
}
const regionTolerance = Number(flag("region-tol") ?? tolerance);
const names = fs.readdirSync(refDir).filter((f) => /^tick-\d{4}\.png$/.test(f)).sort();
if (names.length === 0) {
  console.error(`compare-frames: no tick-NNNN.png in ${refDir}`);
  process.exit(2);
}

function regionErrors(a, b, [cols, rows]) {
  const sums = new Float64Array(cols * rows);
  const counts = new Float64Array(cols * rows);
  for (let y = 0; y < a.h; y++) {
    const ra = a.rows[y];
    const rb = b.rows[y];
    const cy = Math.floor((y * rows) / a.h);
    for (let x = 0; x < a.w; x++) {
      const cell = cy * cols + Math.floor((x * cols) / a.w);
      for (let c = 0; c < 3; c++) {
        sums[cell] += Math.abs(ra[x * a.ch + c] - rb[x * a.ch + c]);
      }
      counts[cell] += 3;
    }
  }
  let worst = { mean: -1, col: 0, row: 0 };
  sums.forEach((sum, cell) => {
    const mean = sum / counts[cell];
    if (mean > worst.mean) worst = { mean, col: cell % cols, row: Math.floor(cell / cols) };
  });
  return worst;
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
  let tickFailed = false;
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
  if (!ok) tickFailed = true;
  let line = `${name} mean ${mean.toFixed(3)} ${ok ? "ok" : "FAIL"}`;
  if (grid) {
    const worst = regionErrors(a, b, grid);
    const regionOk = worst.mean <= regionTolerance;
    if (!regionOk) tickFailed = true;
    line += ` region-max ${worst.mean.toFixed(3)} at ${worst.col},${worst.row} of ${grid[0]}x${grid[1]} ${regionOk ? "ok" : "FAIL"}`;
  }
  if (tickFailed) failed += 1;
  console.log(line);
}
console.log(`compare-frames: ${names.length - failed} of ${names.length} within mean absolute error ${tolerance}${grid ? ` and region tolerance ${regionTolerance}` : ""}`);
process.exit(failed ? 1 : 0);
