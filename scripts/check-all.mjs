import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const CHECKS = [
  ["scripts/cutover/check-fetch-bevy-bundle.mjs"],
  ["scripts/cutover/check-assemble-bevy-site.mjs"],
  ["scripts/check-packs.mjs"],
  ["scripts/check-bevy-copies.mjs"],
  ["scripts/check-hero-models.mjs"],
  ["scripts/check-pillar-coverage.mjs"],
  ["scripts/check-generators-temp-copy.mjs"],
  ["scenarios/moba/tools/apply-items-688g.mjs", "--check"],
  ["scenarios/moba/tools/apply-pathing-688g.mjs", "--check"],
  ["scenarios/moba/tools/gen-abilities.mjs", "--check"],
  ["scenarios/moba/tools/gen-abilities-688g-missing.mjs", "--check"],
  ["scenarios/moba/tools/gen-lane-routes-688g.mjs", "--check"],
  ["scenarios/moba/tools/gen-tower-bodies.mjs", "--check"],
  ["scenarios/moba/tools/apply-building-facing-688g.mjs", "--check"],
  ["scripts/check-upright-models.mjs"],
  ["scripts/check-tracked-readers.mjs"],
];

let failed = 0;
for (const argv of CHECKS) {
  const started = Date.now();
  const run = spawnSync(process.execPath, argv, { cwd: root, encoding: "utf8", timeout: 300000, maxBuffer: 64 * 1024 * 1024 });
  const text = (String(run.stdout ?? "") + String(run.stderr ?? "")).trim();
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (run.status === 0) console.log(`PASS ${argv.join(" ")} (${seconds} s) ${text.split("\n").at(-1)}`);
  else {
    failed += 1;
    console.log(`FAIL ${argv.join(" ")} (${seconds} s, rc ${run.status})\n${text.slice(-4000)}`);
  }
}
console.log(`${CHECKS.length - failed} of ${CHECKS.length} checks passed`);
process.exit(failed ? 1 : 0);
