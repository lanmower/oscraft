import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const witnessDir = path.join(root, "scenarios", "moba", "replays", "frame-witness");
const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const fail = (what) => {
  console.error(`check-moba-frame-witness: ${what}`);
  process.exit(1);
};
const replay = fs.readFileSync(path.join(root, "scenarios", "moba", "replays", "moba-mod-hosted.replay"));
const witness = JSON.parse(fs.readFileSync(path.join(witnessDir, "witness.json"), "utf8"));
if (witness.replaySha256 !== sha256(replay)) fail("the committed moba recording differs from the witness");
let frames = 0;
for (const [name, entry] of Object.entries(witness.parts)) {
  for (const [ext, want] of [["SHA256SUMS", entry.sumsSha256], ["state.jsonl", entry.stateSha256], ["ticks.txt", entry.ticksSha256]]) {
    const bytes = fs.readFileSync(path.join(witnessDir, `${name}.${ext}`));
    if (sha256(bytes) !== want) fail(`${name}.${ext} differs from the witness`);
  }
  const ticks = fs.readFileSync(path.join(witnessDir, `${name}.ticks.txt`), "utf8").split("\n").filter(Boolean);
  const sums = fs.readFileSync(path.join(witnessDir, `${name}.SHA256SUMS`), "utf8").split("\n").filter(Boolean);
  if (sums.length !== ticks.length || ticks.length !== entry.frames) fail(`${name}: ${sums.length} checksums, ${ticks.length} ticks, want ${entry.frames}`);
  frames += ticks.length;
}
console.log(`moba frame witness ok: ${Object.keys(witness.parts).length} part(s), ${frames} frames, recording ${replay.length} bytes`);
