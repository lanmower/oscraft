import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const [shardArg, countArg] = process.argv.slice(2);
const shard = Number(shardArg ?? 0);
const count = Number(countArg ?? 1);
if (!Number.isInteger(shard) || !Number.isInteger(count) || count < 1 || shard < 0 || shard >= count) {
  console.error("usage: run-shard.mjs <shard> <count>");
  process.exit(2);
}
const source = fs.readFileSync(path.join(root, "scripts", "check-all.mjs"), "utf8");
const block = source.slice(source.indexOf("const GATE_CHECKS = ["), source.indexOf("];", source.indexOf("const GATE_CHECKS = [")));
const listed = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const needsHost = /chromium|gpu|bevy|playwright|browser/i;
const removedSubject = /(js\/host\/|render3d|hud\.js|hud_canvas|hud-canvas|hud-hot|rust\/crates|\brust\/|\bcargo\b|mod-host)/;
const hostInput = /(hy3d|\/workspace\/|\.\.\/\.\.\/\.\.\/)/;
const LOCAL_ONLY = {
  "js/client/swap-admit-check.mjs": "reads staged build output that only this host has",
  "scripts/check-content-contract-status.mjs": "reads the hy3d content contract outside the repo",
  "scripts/check-final-asset-status.mjs": "reads hy3d final-asset status outside the repo",
  "scripts/check-first-draw-passes.mjs": "needs the first-draw captures that only this host records",
  "scripts/witness/matchmaking-race-check.mjs": "needs the local relay ports",
};
const skipped = [];
const present = listed.filter((f) => {
  if (!fs.existsSync(path.join(root, f))) return false;
  if (needsHost.test(f)) return false;
  if (LOCAL_ONLY[f]) { skipped.push(f); console.log("SKIP " + f + " (local gate only: " + LOCAL_ONLY[f] + ")"); return false; }
  if (hostInput.test(fs.readFileSync(path.join(root, f), "utf8"))) { skipped.push(f); console.log("SKIP " + f + " (needs an input outside the repo: local gate only)"); return false; }
  if (removedSubject.test(fs.readFileSync(path.join(root, f), "utf8"))) { skipped.push(f); return false; }
  return true;
});
for (const f of skipped) console.log("SKIP " + f + " (tests code the cutover removed)");
const mine = present.filter((_, i) => i % count === shard);
const results = [];
for (const file of mine) {
  const started = Date.now();
  const r = spawnSync(process.execPath, [file], { cwd: root, encoding: "utf8", timeout: 300000, maxBuffer: 64 * 1024 * 1024 });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const ok = r.status === 0;
  results.push({ file, ok, seconds });
  console.log((ok ? "PASS " : "FAIL ") + file + " (" + seconds + " s, rc " + r.status + ")");
  if (!ok) console.log(String(r.stdout ?? "").slice(-800) + String(r.stderr ?? "").slice(-800));
}
const failed = results.filter((r) => !r.ok).length;
console.log("shard " + shard + " of " + count + ": " + (results.length - failed) + " of " + results.length + " checks passed; " + present.length + " present in total, " + listed.length + " listed");
process.exit(failed ? 1 : 0);
