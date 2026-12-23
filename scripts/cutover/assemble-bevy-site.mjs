import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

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
const isPlanetFile = (rel) => /^game\/(planet-|pump-worker\.)/.test(rel);
const isGamePage = (rel) => /^game\/[^/]+\.html$/.test(rel);
const PLANET_GATE = "query.get('planet') === '0'";
const PAGE_HEAD = '<meta charset="utf-8">';
const PLANET_OFF = "game/planet-off.js";
const PLANET_OFF_TEXT = `{
  const read = URLSearchParams.prototype.get;
  URLSearchParams.prototype.get = function (name) {
    return name === "planet" ? "0" : read.call(this, name);
  };
}
`;
const kept = Object.keys(files).filter((rel) => !isPlanetFile(rel));
const pages = kept.filter(isGamePage);
if (kept.length < Object.keys(files).length && !fs.readFileSync(path.join(bundleDir, "game/renderer.mjs"), "utf8").includes(PLANET_GATE)) {
  fail("game/renderer.mjs no longer has the planet gate " + PLANET_GATE + ", so this site cannot turn the planet off");
}
fs.rmSync(siteDir, { recursive: true, force: true });
fs.mkdirSync(siteDir, { recursive: true });
for (const rel of kept) {
  const to = path.join(siteDir, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(bundleDir, rel), to);
}
for (const rel of pages) {
  const text = fs.readFileSync(path.join(siteDir, rel), "utf8");
  if (text.split(PAGE_HEAD).length !== 2) fail(rel + " has no single " + PAGE_HEAD + " to put the planet switch after");
  fs.writeFileSync(path.join(siteDir, rel), text.replace(PAGE_HEAD, PAGE_HEAD + '<script src="./planet-off.js"></script>'));
}
if (pages.length) fs.writeFileSync(path.join(siteDir, PLANET_OFF), PLANET_OFF_TEXT);
const unresolved = [];
for (const rel of kept) {
  if (!/\.(html|js|mjs)$/.test(rel) || rel.startsWith("vendor/xstate/")) continue;
  const text = fs.readFileSync(path.join(siteDir, rel), "utf8");
  for (const [, ref] of text.matchAll(/(?:from\s+|import\(\s*|src=|href=)["'](\.{1,2}\/[^"']+)["']/g)) {
    const target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), ref.split(/[?#]/)[0]));
    if (isPlanetFile(target)) continue;
    if (target.startsWith("..") || !fs.existsSync(path.join(siteDir, target))) unresolved.push(rel + " -> " + ref);
  }
}
if (unresolved.length) fail("the site lacks files its pages load: " + unresolved.join(", "));
fs.writeFileSync(path.join(siteDir, "version.json"), JSON.stringify({ game: "bevy", version: manifest.version, bundleSha256: crypto.createHash("sha256").update(manifestText).digest("hex"), fileCount: kept.length }, null, 2) + "\n");
console.log("assembled " + kept.length + " files at the root without " + (Object.keys(files).length - kept.length) + " planet files, version " + manifest.version);
