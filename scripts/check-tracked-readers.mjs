import fs from "node:fs";
import path from "node:path";
import { PACKS, packReaders, readText, root, trackedBlobs } from "./lib/pack-files.mjs";

const tracked = new Set(trackedBlobs().keys());
const readers = new Map();
const name = (file, reader) => { if (tracked.has(file) && !readers.has(file)) { readers.set(file, reader); return true; } return false; };

const BOOKKEEPING = ["work/", "closes/", "247420/", ".gm/prd/"];
const FIXED = {
  ".github/workflows/ci.yml": "GitHub Actions",
  ".github/workflows/pages.yml": "GitHub Actions",
  ".gitignore": "git",
  "AGENTS.md": "the agents working here",
  "README.md": "people reading the repository",
  "docs/OSCRAFT_ON_BEVY_PARITY.md": "the owner's decision record named by the cutover spec",
  "scripts/reference/compare-frames.mjs": "bevy scripts/rts-capture-window.sh and rts-compare-subset.sh",
  "scripts/reference/png.mjs": "bevy scripts/rts-frame-diff.mjs and eight more",
};
for (const [file, reader] of Object.entries(FIXED)) name(file, reader);
for (const file of tracked) if (BOOKKEEPING.some((prefix) => file.startsWith(prefix))) name(file, "gm");

const pending = [".github/workflows/ci.yml", ".github/workflows/pages.yml", "scripts/reference/compare-frames.mjs"];
const visit = (file, reader) => { if (name(file, reader) && /\.(mjs|cjs|js|py|sh)$/.test(file)) pending.push(file); };
while (pending.length) {
  const file = pending.pop();
  const text = readText(file);
  const here = path.posix.dirname(file);
  for (const [, quoted] of text.matchAll(/["'`]([^"'`\n]+)["'`]/g)) {
    if (quoted.startsWith(".")) visit(path.posix.normalize(path.posix.join(here, quoted)), file);
    else {
      visit(quoted, file);
      if (here.endsWith("/tools")) visit(path.posix.join(path.posix.dirname(here), quoted), file);
    }
  }
  for (const [, tool] of text.matchAll(/\$\{TOOLS\}\/([a-z0-9-]+\.mjs)/g)) visit(`scenarios/moba/tools/${tool}`, file);
  for (const [, script] of text.matchAll(/node (scripts\/[\w./-]+)/g)) visit(script, file);
}

for (const pack of PACKS) {
  for (const [file, reader] of packReaders(pack).named) name(file, reader);
  for (const file of tracked) if (new RegExp(`^scenarios/${pack}/replays/[^/]+\\.(replay|hashes)$`).test(file)) name(file, "scripts/check-bevy-copies.mjs");
}

const unread = [...tracked].filter((file) => !readers.has(file));
if (process.argv.includes("--list")) for (const [file, reader] of [...readers].sort()) console.log(`${file}\t${reader}`);
if (unread.length) {
  for (const file of unread.slice(0, 200)) console.log("NO READER " + file);
  console.log(`tracked readers: ${unread.length} of ${tracked.size} tracked files have no reader`);
  process.exit(1);
}
for (const file of tracked) if (!fs.existsSync(path.join(root, file))) throw new Error(`${file} is tracked and missing`);
console.log(`tracked readers ok: ${tracked.size} files, each with a reader`);
