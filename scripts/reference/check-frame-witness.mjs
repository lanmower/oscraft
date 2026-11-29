import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const replays = path.join(root, "scenarios", "duel-routes", "replays");
const witnessDir = path.join(replays, "frame-witness");
const MIN_HEIGHT_PX = 24;

const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const fail = (what) => {
  console.error(`check-frame-witness: ${what}`);
  process.exit(1);
};
const assetsDir = path.join(root, "scenarios", "duel-routes", "assets", "models");
function unitModels() {
  const names = new Set();
  const dir = path.join(root, "scenarios", "duel-routes");
  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith(".osd")) continue;
    for (const m of fs.readFileSync(path.join(dir, file), "utf8").matchAll(/model="([^"]+)"/g)) names.add(m[1]);
  }
  return [...names].sort();
}

function artOf() {
  const art = {};
  for (const name of unitModels()) {
    const glb = fs.readFileSync(path.join(assetsDir, name + ".glb"));
    const jsonLen = glb.readUInt32LE(12);
    const doc = JSON.parse(glb.subarray(20, 20 + jsonLen).toString("utf8"));
    const images = {};
    for (const img of doc.images ?? []) if (img.uri) images[img.uri] = sha256(fs.readFileSync(path.join(assetsDir, decodeURIComponent(img.uri))));
    art[name] = { glb: sha256(glb), images };
  }
  return art;
}
const lines = (bytes) => bytes.toString("utf8").split("\n").filter(Boolean);

function checkpointTicks() {
  return lines(fs.readFileSync(path.join(replays, "duel-routes.hashes")))
    .map((line) => Number(line.split(" ")[0]))
    .filter((tick) => tick % 64 === 0);
}

function record(args) {
  fs.mkdirSync(witnessDir, { recursive: true });
  const entries = {};
  for (const arg of args) {
    const eq = arg.indexOf("=");
    if (eq < 1) fail(`--record wants name=dir, got ${arg}`);
    const name = arg.slice(0, eq);
    const dir = path.resolve(arg.slice(eq + 1));
    const parts = { SHA256SUMS: fs.readFileSync(path.join(dir, "SHA256SUMS")), "state.jsonl": fs.readFileSync(path.join(dir, "state.jsonl")), "ticks.txt": fs.readFileSync(path.join(dir, "ticks.txt")) };
    for (const [ext, bytes] of Object.entries(parts)) fs.writeFileSync(path.join(witnessDir, `${name}.${ext}`), bytes);
    entries[name] = { sumsSha256: sha256(parts.SHA256SUMS), stateSha256: sha256(parts["state.jsonl"]), ticksSha256: sha256(parts["ticks.txt"]) };
  }
  const file = path.join(witnessDir, "witness.json");
  const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).entries ?? {} : {};
  const witness = {
    replaySha256: sha256(fs.readFileSync(path.join(replays, "duel-routes.replay"))),
    hashesSha256: sha256(fs.readFileSync(path.join(replays, "duel-routes.hashes"))),
    entries: { ...previous, ...entries },
    art: artOf(),
  };
  fs.writeFileSync(path.join(witnessDir, "witness.json"), JSON.stringify(witness, null, 2) + "\n");
  console.log(`frame witness recorded: ${Object.keys(entries).join(", ")}`);
}

function verify() {
  const witness = JSON.parse(fs.readFileSync(path.join(witnessDir, "witness.json"), "utf8"));
  if (witness.replaySha256 !== sha256(fs.readFileSync(path.join(replays, "duel-routes.replay")))) fail("the committed replay differs from the witness");
  if (witness.hashesSha256 !== sha256(fs.readFileSync(path.join(replays, "duel-routes.hashes")))) fail("the committed hash table differs from the witness");
  if (JSON.stringify(witness.art) !== JSON.stringify(artOf())) fail("the duel unit art differs from the frame witness: re-capture the frames");
  const expected = checkpointTicks().join(",");
  const names = Object.keys(witness.entries ?? {});
  if (names.length === 0) fail("no frame sets recorded");
  let frames = 0;
  for (const name of names) {
    const w = witness.entries[name];
    const sums = fs.readFileSync(path.join(witnessDir, `${name}.SHA256SUMS`));
    const state = fs.readFileSync(path.join(witnessDir, `${name}.state.jsonl`));
    const ticksBytes = fs.readFileSync(path.join(witnessDir, `${name}.ticks.txt`));
    if (sha256(sums) !== w.sumsSha256 || sha256(state) !== w.stateSha256 || sha256(ticksBytes) !== w.ticksSha256) fail(`${name}: a witness file differs from its recorded sha256`);
    const ticks = lines(ticksBytes).map(Number);
    if (ticks.join(",") !== expected) fail(`${name}: ticks are not the replay checkpoints`);
    const sumLines = lines(sums);
    if (sumLines.length !== ticks.length) fail(`${name}: ${sumLines.length} checksums for ${ticks.length} ticks`);
    const distinct = new Set(sumLines.map((line) => line.split(" ")[0])).size;
    if (distinct < 2) fail(`${name}: ${distinct} distinct frame(s), need more than 1`);
    const rows = lines(state).map((line) => JSON.parse(line));
    if (rows.length !== ticks.length) fail(`${name}: ${rows.length} state rows for ${ticks.length} ticks`);
    rows.forEach((row, i) => {
      const s = row.state;
      if (row.tick !== ticks[i] || s.ticks !== ticks[i]) fail(`${name}: state row ${i} is at tick ${row.tick}, want ${ticks[i]}`);
      if (!(s.unitDraws > 0)) fail(`${name}: tick ${ticks[i]} draws no units`);
      const fit = s.fit;
      if (!fit || fit.minHeightPx < MIN_HEIGHT_PX || fit.rows.some((r) => !r.inside)) fail(`${name}: tick ${ticks[i]} breaks the frame fit`);
    });
    frames += ticks.length;
  }
  console.log(`frame witness ok: ${names.length} frame set(s), ${frames} frames, every unit in frame and at least ${MIN_HEIGHT_PX} px`);
}

const [mode, ...rest] = process.argv.slice(2);
if (mode === "--record") record(rest);
else verify();
