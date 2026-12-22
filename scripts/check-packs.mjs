import { PACKS, packReaders, readJson, trackedBlobs } from "./lib/pack-files.mjs";

const tracked = trackedBlobs();
const REMOVED_KEYS = ["mods", "modules", "fixtures", "tables"];
let failures = 0;
const fail = (message) => { failures += 1; console.log("FAIL " + message); };

for (const pack of PACKS) {
  const { manifest, definitions, named } = packReaders(pack);
  if (manifest.name !== pack) fail(`${pack}: manifest names ${manifest.name}`);
  for (const key of REMOVED_KEYS) if (key in manifest) fail(`${pack}: manifest still lists ${key}`);
  for (const [file, reader] of named) if (!tracked.has(file)) fail(`${file} is named by ${reader} and is not tracked`);
  if (manifest.assets) {
    for (const item of readJson(`scenarios/${pack}/assets/${manifest.assets.catalogue}`).items) {
      const file = `scenarios/${pack}/assets/${item.path}`;
      if (!tracked.has(file)) fail(`${file} is in the catalogue and is not tracked`);
    }
    const props = readJson(`scenarios/${pack}/assets/${manifest.assets.props}`);
    const placed = new Set([...definitions.matchAll(/^prop\(\d+, "([^"]+)"/gm)].map((m) => m[1]));
    for (const kind of placed) if (!props[kind]) fail(`${pack}: placed prop ${kind} has no model in props.json`);
  }
  console.log(`${pack}: ${named.size} files named by the pack`);
}
if (failures) process.exit(1);
console.log(`packs ok: ${PACKS.length} packs, every named file is tracked`);
