import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const fetcher = path.join(here, "fetch-bevy-bundle.mjs");
const assembler = path.join(here, "assemble-bevy-site.mjs");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fetch-bevy-"));
const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const html = "<!doctype html><title>bevy</title>";
const stage = path.join(tmp, "stage");
fs.mkdirSync(path.join(stage, "pkg"), { recursive: true });
fs.writeFileSync(path.join(stage, "index.html"), html);
fs.writeFileSync(path.join(stage, "pkg", "game_bg.wasm"), "wasm");
const manifest = (witness) => JSON.stringify({ game: "bevy", version: "standin-1", gameWitness: witness, files: { "index.html": sha(Buffer.from(html)), "pkg/game_bg.wasm": sha(Buffer.from("wasm")) } });
const serveDir = path.join(tmp, "served");
fs.mkdirSync(serveDir);
const build = (name, witness, mutateSha) => {
  fs.writeFileSync(path.join(stage, "manifest.json"), manifest(witness));
  const tgz = path.join(serveDir, name + ".tar.gz");
  execFileSync("tar", ["-czf", tgz, "-C", stage, "index.html", "pkg", "manifest.json"]);
  const digest = mutateSha ? "0".repeat(64) : sha(fs.readFileSync(tgz));
  fs.writeFileSync(tgz + ".sha256", digest + "  bevy-web.tar.gz\n");
  return tgz;
};
const server = http.createServer((req, res) => {
  const file = path.join(serveDir, decodeURIComponent(req.url.slice(1)));
  if (!file.startsWith(serveDir) || !fs.existsSync(file)) { res.statusCode = 404; res.end("nope"); return; }
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const releaseFor = (tgz) => {
  const name = path.basename(tgz, ".tar.gz");
  fs.copyFileSync(tgz, path.join(serveDir, "bevy-web.tar.gz"));
  fs.copyFileSync(tgz + ".sha256", path.join(serveDir, "bevy-web.tar.gz.sha256"));
  const json = path.join(tmp, name + "-release.json");
  fs.writeFileSync(json, JSON.stringify({ tag_name: "standin-" + name, assets: [
    { name: "bevy-web.tar.gz", browser_download_url: base + "/bevy-web.tar.gz" },
    { name: "bevy-web.tar.gz.sha256", browser_download_url: base + "/bevy-web.tar.gz.sha256" },
  ] }));
  return json;
};
const runNode = (args, env = process.env) => new Promise((resolve) => {
  const child = spawn(process.execPath, args, { env });
  let stdout = "", stderr = "";
  child.stdout.on("data", (d) => { stdout += d; });
  child.stderr.on("data", (d) => { stderr += d; });
  child.on("close", (code) => resolve({ rc: code, stdout, stderr }));
});
const run = async (release, out) => {
  const fetched = await runNode([fetcher, out], { ...process.env, BEVY_RELEASE_JSON: release });
  if (fetched.rc !== 0) return { rc: fetched.rc, stdout: fetched.stdout, stderr: fetched.stderr };
  const site = out + "-site";
  const assembled = await runNode([assembler, out, site]);
  return { rc: assembled.rc, stdout: fetched.stdout + assembled.stdout, stderr: fetched.stderr + assembled.stderr, assembled: assembled.stdout, site };
};
const results = [];
const check = (name, pass) => results.push([name, Boolean(pass)]);
const good = await run(releaseFor(build("good", "PASS", false)), path.join(tmp, "out-good"));
check("stand-in release fetched, sha verified, extracted", good.rc === 0 && fs.existsSync(path.join(tmp, "out-good", "index.html")));
check("fetched bundle assembles at the root", good.rc === 0 && fs.existsSync(path.join(good.site, "pkg", "game_bg.wasm")) && JSON.parse(fs.readFileSync(path.join(good.site, "version.json"), "utf8")).version === "standin-1");
const badSha = await run(releaseFor(build("badsha", "PASS", true)), path.join(tmp, "out-badsha"));
check("sha256 mismatch refused", badSha.rc === 1 && /sha256/.test(badSha.stderr));
const failWitness = await run(releaseFor(build("failw", "FAIL", false)), path.join(tmp, "out-failw"));
check("failing game witness refused at assembly", failWitness.rc === 1 && /gameWitness/.test(failWitness.stderr));
const noAssetJson = path.join(tmp, "noasset.json");
fs.writeFileSync(noAssetJson, JSON.stringify({ tag_name: "x", assets: [] }));
const noAsset = await run(noAssetJson, path.join(tmp, "out-none"));
check("missing release asset refused", noAsset.rc === 1 && /no asset/.test(noAsset.stderr));
server.close();
fs.rmSync(tmp, { recursive: true, force: true });
for (const [name, pass] of results) console.log((pass ? "PASS " : "FAIL ") + name);
const failed = results.filter(([, p]) => !p).length;
console.log("fetch checks " + (results.length - failed) + " of " + results.length);
process.exit(failed ? 1 : 0);
