import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { REBUILT_MODELS, UPRIGHT_MODELS, modelFault } from "../lib/upright-models.mjs";

const [bundleDir, siteDir] = process.argv.slice(2);
if (!bundleDir || !siteDir) {
  console.error("usage: assemble-bevy-site.mjs <bundle-dir> <site-dir>");
  process.exit(2);
}
const fail = (message) => { console.error("assemble-bevy-site: " + message); process.exit(1); };
const manifestPath = path.join(bundleDir, "manifest.json");
if (!fs.existsSync(manifestPath)) fail("manifest.json is missing from " + bundleDir);
const manifestText = fs.readFileSync(manifestPath, "utf8");
const manifest = JSON.parse(manifestText);
if (manifest.game !== "bevy") fail("manifest.game must be bevy");
if (manifest.gameWitness !== "PASS") fail("manifest.gameWitness must be PASS (got " + JSON.stringify(manifest.gameWitness) + ")");
if (typeof manifest.version !== "string" || manifest.version.length === 0) fail("manifest.version is missing");
const files = manifest.files ?? {};
if (!files["index.html"]) fail("manifest lists no index.html");
for (const [rel, expected] of Object.entries(files)) {
  const abs = path.join(bundleDir, rel);
  if (path.relative(bundleDir, abs).startsWith("..")) fail("manifest path escapes the bundle: " + rel);
  if (!fs.existsSync(abs)) fail("bundle file missing: " + rel);
  const actual = crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex");
  if (actual !== expected) fail("sha256 mismatch for " + rel);
}
const { planetSwitch, planetFiles } = manifest;
if (!planetSwitch?.file || !planetSwitch.on || !planetSwitch.off || !planetFiles?.length) fail("the bundle names no planet switch and planet files, so this site cannot leave the planet out");
const unknown = [planetSwitch.file, ...planetFiles].filter((rel) => !files[rel]);
if (unknown.length) fail("the bundle lacks planet files its manifest names: " + unknown.join(", "));
if (fs.readFileSync(path.join(bundleDir, planetSwitch.file), "utf8") !== planetSwitch.on) fail(planetSwitch.file + " is not the switch the manifest describes");
const leftOut = new Set(planetFiles);
const kept = Object.keys(files).filter((rel) => !leftOut.has(rel));
fs.rmSync(siteDir, { recursive: true, force: true });
fs.mkdirSync(siteDir, { recursive: true });
for (const rel of kept) {
  const to = path.join(siteDir, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(bundleDir, rel), to);
}
fs.writeFileSync(path.join(siteDir, planetSwitch.file), planetSwitch.off);
const structures = [...UPRIGHT_MODELS, ...REBUILT_MODELS];
for (const name of structures) {
  const rel = "game/assets/rts/models/" + name + ".glb.zst";
  if (!files[rel]) fail("the bundle lacks the structure model " + rel);
  const fault = modelFault(name, execFileSync("zstd", ["-d", "-q", "-c", path.join(siteDir, rel)], { maxBuffer: 1 << 26 }));
  if (fault) fail(rel + " is a " + fault + " model: bevy's rts-assets-1 archive is wrong");
}
const unresolved = [];
for (const rel of kept) {
  if (!/\.(html|js|mjs)$/.test(rel) || rel.startsWith("vendor/xstate/")) continue;
  const text = fs.readFileSync(path.join(siteDir, rel), "utf8");
  for (const [, ref] of text.matchAll(/(?:from\s+|import\(\s*|src=|href=)["'](\.{1,2}\/[^"']+)["']/g)) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), ref.split(/[?#]/)[0]));
    if (leftOut.has(target)) continue;
    if (target.startsWith("..") || !fs.existsSync(path.join(siteDir, target))) unresolved.push(rel + " -> " + ref);
  }
}
if (unresolved.length) fail("the site lacks files its pages load: " + unresolved.join(", "));
fs.writeFileSync(path.join(siteDir, "version.json"), JSON.stringify({ game: "bevy", version: manifest.version, bundleSha256: crypto.createHash("sha256").update(manifestText).digest("hex"), fileCount: kept.length, leftOut: planetFiles }, null, 2) + "\n");
console.log("assembled " + kept.length + " files at the root without " + planetFiles.length + " planet files, " + structures.length + " structure models checked, version " + manifest.version);
