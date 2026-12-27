import path from "node:path";
import { sleep } from "./lib/sleep.mjs";
import { PACKS, trackedBlobs } from "./lib/pack-files.mjs";

const KNOWN_DRIFT = new Map([
  ["scenarios/bota/map.osd", "de13afcaed9a24b7248e3941fafc1d3346bfb61d"],
  ["scenarios/moba/map.osd", "de13afcaed9a24b7248e3941fafc1d3346bfb61d"],
]);
const ATTEMPTS = 5;
const headers = { accept: "application/vnd.github+json", "user-agent": "oscraft-ci" };
if (process.env.GITHUB_TOKEN) headers.authorization = "Bearer " + process.env.GITHUB_TOKEN;

async function bevyTree(dir) {
  const url = `https://api.github.com/repos/AnEntrypoint/bevy/git/trees/main:${dir}?recursive=1`;
  for (let attempt = 1; ; attempt += 1) {
    const response = await fetch(url, { headers });
    if (response.ok) {
      const body = await response.json();
      if (body.truncated) throw new Error(`the listing of ${dir} is truncated`);
      return body.tree.filter((entry) => entry.type === "blob").map((entry) => [`${dir}/${entry.path}`, entry.sha]);
    }
    if (attempt === ATTEMPTS) throw new Error(`${url} answered ${response.status} on ${ATTEMPTS} attempts`);
    await sleep(2000 * attempt);
  }
}

const bevy = new Map([...(await bevyTree("testdata")), ...(await bevyTree("data/osd"))]);
const RECORDED = /\.(osdt|replay|hashes)$/;

function bevyPathOf(pack, rel) {
  if (rel.endsWith(".osd")) return `data/osd/${pack}/${rel}`;
  if (RECORDED.test(rel) || rel === "attr_rules.txt" || rel === "assets/prop_sizes.json") return `testdata/${pack}/${path.posix.basename(rel)}`;
  return null;
}

const failures = [];
let equal = 0;
let onlyHere = 0;
let drifted = 0;
const tracked = trackedBlobs();
for (const target of bevy.keys()) {
  const [, , pack, name, ...deeper] = target.split("/");
  if (!target.startsWith("data/osd/") || deeper.length || !PACKS.includes(pack) || !name.endsWith(".osd")) continue;
  if (!tracked.has(`scenarios/${pack}/${name}`)) failures.push(`bevy's ${target} has no copy at scenarios/${pack}/${name}`);
}
for (const [file, sha] of tracked) {
  const [top, pack, ...rest] = file.split("/");
  if (top !== "scenarios" || !PACKS.includes(pack)) continue;
  const rel = rest.join("/");
  const target = bevyPathOf(pack, rel);
  if (!target) continue;
  const theirs = bevy.get(target);
  if (theirs === sha) equal += 1;
  else if (!theirs && !RECORDED.test(rel)) onlyHere += 1;
  else if (!theirs) failures.push(`${file} has no copy at ${target} in bevy`);
  else if (KNOWN_DRIFT.get(file) === theirs) drifted += 1;
  else failures.push(`${file} (${sha.slice(0, 8)}) differs from bevy's ${target} (${theirs.slice(0, 8)})`);
}
for (const failure of failures) console.log("FAIL " + failure);
if (failures.length || equal === 0) process.exit(1);
console.log(`bevy copies ok: ${equal} files equal bevy's main, ${drifted} known drift, ${onlyHere} definition files only here`);
