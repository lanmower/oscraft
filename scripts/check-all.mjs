import { spawnSync } from "node:child_process";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const strict = args.includes("--strict");
const listOnly = args.includes("--list");
const asJson = args.includes("--json");
const GATE_CPU_BUDGET_S = 30;
const GATE_HANG_WATCHDOG_MS = 600000;

const tools = (name) => ["scenarios/moba/tools/" + name, "--check"];

const GATE_CHECKS = [
  "scripts/check-ability-effect-mapping.mjs",
  "scripts/check-doc-claims.mjs",
  "scripts/check-design-record.mjs",
  "scripts/check-bevy-parity.mjs",
  "scripts/witness/bevy-parity-red.mjs",
  "scripts/check-mod-host-port.mjs",
  "scripts/witness/mod-host-port-red.mjs",
  "scripts/check-attr-rules-anchors.mjs",
  "scripts/witness/attr-rules-anchor-red.mjs",
  "js/client/lobby-link-check.mjs",
  "js/client/room-match-check.mjs",
  "scripts/witness/matchmaking-race-check.mjs",
  "js/client/twin-stick-check.mjs",
  "scripts/witness/clear-target-check.mjs",
  "scripts/witness/first-hit-timing-check.mjs",
  "scripts/witness/strike-while-walking-check.mjs",
  "scripts/witness/sleep-check.mjs",
  "scripts/check-pillar-coverage.mjs",
  "scripts/witness/run-gated-check.mjs",
  "scripts/witness/heavy-jobs-check.cjs",
  "scripts/witness/strike-live-gate-check.mjs",
  "scripts/witness/leg-clock-check.mjs",
  "js/client/lobby-mirror-check.mjs",
  "js/client/lobby-replay-check.mjs",
  "js/client/world-ready-check.mjs",
  "js/client/locked-target-check.mjs",
  "scripts/check-pack-archive.mjs",
  "scripts/check-site-bundle.mjs",
  "scripts/check-wasip3-parity.mjs",
  "scripts/check-relay-tie-order.mjs",
  "scripts/check-release-layout.mjs",
  "scripts/check-shipped-assets.mjs",
  "scripts/check-first-draw-median.mjs",
  "scripts/check-first-draw-passes.mjs",
  "scripts/check-generators-temp-copy.mjs",
  "scripts/check-external-inputs.mjs",
  "js/client/boot-overlap-check.mjs",
  "js/client/frame-chain-check.mjs",
  "js/client/safe-storage-check.mjs",
  "js/client/hud-hot-check.mjs",
  "js/client/key-names-check.mjs",
  "scripts/check-wire-codec.mjs",
  "scripts/check-hook-order.mjs",
  "scripts/check-generated-lua.mjs",
  "scripts/check-lua-bundle.mjs",
  "scripts/check-example-mods.mjs",
  "scripts/check-effect-mapping-depth.mjs",
  "scripts/check-perf-probes.mjs",
  "scripts/check-browser-witnesses.mjs",
  "scripts/check-naming-doc.mjs",
  "scripts/check-generated-lua-mutation.mjs",
  "scripts/check-acronyms.mjs",
  "scripts/check-content-contract-status.mjs",
  "scripts/check-final-asset-status.mjs",
  "scripts/check-identifier-regime-runtime.mjs",
  "scenarios/moba/tools/gen-moba-acronym-pack.mjs --check",
  "scenarios/bota/tools/build-bota-pack.mjs --check",
  "scenarios/bota/tools/check-bota-pack.mjs",
  "scripts/check-modulepreload.mjs",
  "scripts/check-pack-allow-list.mjs",
  "scripts/reference/check-frame-witness.mjs",
  "scripts/check-staged-secrets.mjs",
  "scripts/check-hero-models.mjs",
  "scripts/check-moba-image.mjs",
  "scenarios/moba/tools/check-camp-placement.mjs",
  "scenarios/moba/tools/check-mode-hud.mjs",
  "js/client/camera-mouse-check.mjs",
  "js/client/draft-clock-check.mjs",
  "js/client/hero-run-check.mjs",
  "js/client/hero-trajectory-check.mjs",
  "js/client/movement-callsite-check.mjs",
  "js/client/movement-lock-release-check.mjs",
  "js/client/movement-sequence-check.mjs",
  "js/client/camera-target-audit-check.mjs",
  "js/client/lock-engage-order-check.mjs",
  "js/client/hero-view-lock-check.mjs",
  "js/client/hud-canvas-check.mjs",
  "js/client/hud-canvas-keys-check.mjs",
  "js/client/lobby-seats-check.mjs",
  "js/client/minimap-check.mjs",
  "js/client/mode-badge-check.mjs",
  "js/client/model-order-check.mjs",
  "js/client/net-readout-check.mjs",
  "js/client/net-recovery-check.mjs",
  "js/client/notice-toast-check.mjs",
  "js/client/ping-wheel-check.mjs",
  "js/client/swap-admit-check.mjs",
  "js/client/zoom-check.mjs",
];

const GATE_GENERATORS = [
  "gen-abilities-688g-missing.mjs",
  "gen-abilities.mjs",
  "gen-buff-fx.mjs",
  "gen-hero-sides.mjs",
  "gen-shops-688g.mjs",
  "gen-tower-bodies.mjs",
  "gen-trees-688g.mjs",
  "retire-688g-abilities.mjs",
  "apply-items-688g.mjs",
  "apply-pathing-688g.mjs",
  "gen-ability-fx.mjs",
  "gen-lane-routes-688g.mjs",
  "gen-melee-reach.mjs",
];

const DRIFT = [];

const EXTERNAL = [
  { id: "js/client/editor-check.mjs", reason: "needs the built rust/target/debug/osdt-data binary" },
  { id: "gen-turn-rates.mjs", reason: "needs G688_UNIT_INI set to the 6.88g unit.ini that turn_rates.lua was generated from" },
  { id: "gen-ability-keys.mjs", reason: "needs the hy3d g688-lni directory" },
  { id: "gen-ability-text-688g.mjs", reason: "needs G688_LNI set to the hy3d 6.88g lni directory holding ability.ini" },
  { id: "gen-neutral-688g.mjs", reason: "needs --src with the 6.88g war3map.j script" },
  { id: "gen-ability-inventory.mjs", reason: "needs REF_HEROES_SRC set to the directory of npc_dota_hero_*.txt reference files" },
  { id: "gen-heroes.mjs", reason: "needs --src ref-heroes-src; without it --check attempts a SteamDatabase fetch" },
];

const nodeEntry = (kind, id, state, argv, extra) => Object.assign({ kind: kind, id: id, state: state, argv: argv }, extra || {});
const specEntry = (id) => {
  const [file, ...argv] = id.split(" ");
  return { kind: "check", id, state: "gate", exe: process.execPath, argv: [file, ...argv] };
};
const G688_LNI = process.env.G688_LNI || "";
const abilityTextGate = G688_LNI
  ? [nodeEntry("gen", "gen-ability-text-688g.mjs", "gate", ["scenarios/moba/tools/gen-ability-text-688g.mjs", "--check", join(G688_LNI, "ability.ini")])]
  : [];
const G688_UNIT_INI = process.env.G688_UNIT_INI || "";
const turnRatesDrift = G688_UNIT_INI
  ? [nodeEntry("gen", "gen-turn-rates.mjs", "drift", tools("gen-turn-rates.mjs"), { output: "turn_rates.lua", reason: "a --check failure means the committed rates diverged from the 6.88g unit.ini named by G688_UNIT_INI" })]
  : [];
const REF_HEROES_SRC = process.env.REF_HEROES_SRC || "";
const inventoryGate = REF_HEROES_SRC
  ? [nodeEntry("gen", "gen-ability-inventory.mjs", "gate", ["scenarios/moba/tools/gen-ability-inventory.mjs", "--check", "--src=" + REF_HEROES_SRC])]
  : [];
const entries = [
  { kind: "check", id: "git diff --check", state: "gate", exe: "git", argv: ["diff", "--check"] },
  ...GATE_CHECKS.map((id) => id.includes(" ") ? specEntry(id) : nodeEntry("check", id, "gate", [id])),
  ...GATE_GENERATORS.map((id) => nodeEntry("gen", id, "gate", tools(id))),
  ...DRIFT.map((d) => nodeEntry("gen", d.id, "drift", tools(d.id), { output: d.output, reason: d.reason })),
  ...turnRatesDrift,
  ...abilityTextGate,
  ...inventoryGate,
  ...EXTERNAL.filter((e) => !(G688_LNI && e.id === "gen-ability-text-688g.mjs") && !(G688_UNIT_INI && e.id === "gen-turn-rates.mjs") && !(REF_HEROES_SRC && e.id === "gen-ability-inventory.mjs")).map((e) => ({ kind: e.id.startsWith("js/") ? "check" : "gen", id: e.id, state: "external", reason: e.reason })),
];

if (listOnly) {
  for (const e of entries) console.log(e.state.padEnd(8) + " " + e.id + (e.reason ? "  " + e.reason : ""));
  console.log("LIST gates=" + entries.filter((e) => e.state === "gate").length + " drift=" + entries.filter((e) => e.state === "drift").length + " external=" + entries.filter((e) => e.state === "external").length);
  process.exit(0);
}

const rows = [];
for (const e of entries) {
  if (e.state === "external") { rows.push(Object.assign({}, e, { verdict: "SKIP", ms: 0, text: e.reason })); continue; }
  const begun = process.hrtime.bigint();
  const r = spawnSync("/bin/sh", ["-c", `ulimit -c 0 && ulimit -S -t ${GATE_CPU_BUDGET_S} && exec "$@"`, "sh", e.exe || process.execPath, ...e.argv], { cwd: root, encoding: "utf8", timeout: GATE_HANG_WATCHDOG_MS, maxBuffer: 4 * 1024 * 1024 });
  const ms = Number((process.hrtime.bigint() - begun) / 1000000n);
  const text = (String(r.stdout || "") + String(r.stderr || "")).trim();
  const code = r.status === null ? 124 : r.status;
  const last = r.signal === "SIGXCPU" ? `CPU budget of ${GATE_CPU_BUDGET_S} s exceeded` : r.signal ? `killed by ${r.signal} (hang watchdog ${GATE_HANG_WATCHDOG_MS} ms)` : text.split("\n").map((s) => s.trim()).filter(Boolean).at(-1) || "";
  let verdict = e.state === "gate" ? (code === 0 ? "ok" : "FAIL") : (code === 0 ? "ok" : "DRIFT");
  if (e.state === "drift" && /ENOENT|usage:|required|--src/.test(text)) verdict = "SKIP";
  rows.push(Object.assign({}, e, { verdict: verdict, code: code, ms: ms, text: last.slice(0, 150) }));
}

const gates = rows.filter((r) => r.state === "gate");
const failed = rows.filter((r) => r.verdict === "FAIL");
const drift = rows.filter((r) => r.verdict === "DRIFT");
const skipped = rows.filter((r) => r.verdict === "SKIP");
const ok = gates.filter((r) => r.verdict === "ok").length;
for (const r of rows) console.log(r.kind.padEnd(5) + " " + r.id.padEnd(48) + " " + r.verdict.padEnd(6) + " " + String(r.ms).padStart(6) + "ms  " + r.text);
for (const r of drift) console.log("DRIFT " + r.output + ": " + r.reason);
for (const r of skipped) if (r.state !== "external") console.log("SKIP " + r.id + ": " + r.text);
console.log("RESULT gates=" + gates.length + " ok=" + ok + " failed=" + failed.length + " drift=" + drift.length + " skipped=" + skipped.length + " strict=" + strict);
if (asJson) console.log(JSON.stringify({ gates: gates.length, ok: ok, failed: failed.length, drift: drift.length, skipped: skipped.length, rows: rows }, null, 2));
process.exit(failed.length || (strict && drift.length) ? 1 : 0);
