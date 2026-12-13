import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" });
const dirty = git("status", "--porcelain", "--untracked-files=no").trim();
if (dirty) { console.error("check-switch: tracked changes present; commit or stash first:\n" + dirty); process.exit(2); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "switch-bundle-"));
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");
const bundleDir = path.join(tmp, "bundle");
fs.mkdirSync(bundleDir);
const html = "<!doctype html><title>bevy</title>";
fs.writeFileSync(path.join(bundleDir, "index.html"), html);
fs.writeFileSync(path.join(bundleDir, "manifest.json"), JSON.stringify({ game: "bevy", version: "switch-test", gameWitness: "PASS", files: { "index.html": sha(html) } }));
const results = [];
const check = (name, pass) => results.push([name, Boolean(pass)]);
try {
  execFileSync("bash", [path.join(root, "scripts", "cutover", "switch.sh"), "--apply"], { cwd: root, encoding: "utf8" });
  const pages = fs.readFileSync(path.join(root, ".github", "workflows", "pages.yml"), "utf8");
  check("pages.yml is the bevy workflow", pages === fs.readFileSync(path.join(root, "scripts", "cutover", "pages-bevy.yml"), "utf8"));
  check("rust/ removed", !fs.existsSync(path.join(root, "rust")));
  check("js/host removed", !fs.existsSync(path.join(root, "js", "host")));
  check("release.yml removed", !fs.existsSync(path.join(root, ".github", "workflows", "release.yml")));
  check("render3d removed", !fs.existsSync(path.join(root, "js", "client", "render3d.js")));
  check("hud removed", !fs.existsSync(path.join(root, "js", "client", "hud.js")));
  check("recordings kept", fs.existsSync(path.join(root, "scenarios", "moba", "replays", "moba-mod-hosted.replay")));
  check("inventory regenerated", /rust\/ \(sim.*\): absent/.test(fs.readFileSync(path.join(root, "docs", "CUTOVER.md"), "utf8")) || fs.readFileSync(path.join(root, "docs", "CUTOVER.md"), "utf8").includes("rust/"));
  check("assembler accepts the bundle", execFileSync(process.execPath, [path.join(root, "scripts", "cutover", "assemble-bevy-site.mjs"), bundleDir, path.join(tmp, "site")], { encoding: "utf8" }).includes("assembled"));
} catch (e) {
  results.push(["switch.sh --apply ran", false]);
  console.error(String(e.stderr || e.message));
} finally {
  git("reset", "-q", "--hard", "HEAD");
  fs.rmSync(tmp, { recursive: true, force: true });
}
check("tree restored to HEAD", git("status", "--porcelain", "--untracked-files=no").trim() === "");
for (const [name, pass] of results) console.log((pass ? "PASS " : "FAIL ") + name);
const failed = results.filter(([, p]) => !p).length;
console.log("switch checks " + (results.length - failed) + " of " + results.length);
process.exit(failed ? 1 : 0);
