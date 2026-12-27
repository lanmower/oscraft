import crypto from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeModelFixtures } from "./model-fixture.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const fetcher = path.join(here, "fetch-bevy-bundle.mjs");
const assembler = path.join(here, "assemble-bevy-site.mjs");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "fetch-bevy-"));
const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const target = "9c4f8a58927b36902f59b41bfc9c6e72c9edfed7";
const serveDir = path.join(tmp, "served");
fs.mkdirSync(serveDir);
const bundleTree = path.join(tmp, "tree");
fs.mkdirSync(path.join(bundleTree, "game"), { recursive: true });
fs.mkdirSync(path.join(bundleTree, "shell"), { recursive: true });
fs.mkdirSync(path.join(bundleTree, "vendor"), { recursive: true });
fs.writeFileSync(path.join(bundleTree, "game", "index.html"), '<!doctype html><meta charset="utf-8"><title>bevy</title>');
fs.writeFileSync(path.join(bundleTree, "game", "bevy-game-bare.js"), "export const g = 1;");
fs.writeFileSync(path.join(bundleTree, "game", "net.js"), 'import { n } from "../shell/net.mjs";');
fs.writeFileSync(path.join(bundleTree, "shell", "net.mjs"), "export const n = 1;");
fs.writeFileSync(path.join(bundleTree, "vendor", "lib.js"), "export const v = 1;");
const planetSwitch = { file: "game/site.mjs", on: "export const site = { planet: true };\n", off: "export const site = { planet: false };\n" };
fs.writeFileSync(path.join(bundleTree, planetSwitch.file), planetSwitch.on);
fs.writeFileSync(path.join(bundleTree, "game", "planet-host.mjs"), "export {};");
writeModelFixtures(bundleTree);
fs.writeFileSync(path.join(bundleTree, "manifest.json"), JSON.stringify({ planetSwitch, planetFiles: ["game/planet-host.mjs"] }));
const archiveFor = (name, members) => {
  const tgz = path.join(serveDir, name + ".tar.gz");
  if (members) {
    const stage = path.join(tmp, "stage-" + name);
    fs.mkdirSync(stage, { recursive: true });
    for (const [rel, body] of Object.entries(members)) { const safe = rel.replace(/^\.\.\//, "escaped/"); fs.mkdirSync(path.dirname(path.join(stage, safe)), { recursive: true }); fs.writeFileSync(path.join(stage, safe), body); }
    const transform = Object.keys(members).filter((rel) => rel.startsWith("../")).map((rel) => "s|^\\./escaped/" + path.basename(rel) + "$|" + rel + "|");
    execFileSync("tar", ["-czf", tgz, ...transform.flatMap((t) => ["--transform", t]), "-C", stage, "."]);
  } else {
    execFileSync("tar", ["-czf", tgz, "-C", bundleTree, "."]);
  }
  return tgz;
};
const server = http.createServer((req, res) => {
  const file = path.join(serveDir, decodeURIComponent(req.url.slice(1)));
  if (!file.startsWith(serveDir) || !fs.existsSync(file)) { res.statusCode = 404; res.end("nope"); return; }
  res.end(fs.readFileSync(file));
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = "http://127.0.0.1:" + server.address().port;
const scenario = (name, { digestOverride, conclusion = "success", omitAsset = false, members } = {}) => {
  const tgz = archiveFor(name, members);
  const bytes = fs.readFileSync(tgz);
  fs.copyFileSync(tgz, path.join(serveDir, name + "-asset.tar.gz"));
  const release = path.join(tmp, name + "-release.json");
  const assets = omitAsset ? [] : [{ name: "game-bundle.tar.gz", digest: "sha256:" + (digestOverride ?? sha(bytes)), browser_download_url: base + "/" + name + "-asset.tar.gz" }];
  fs.writeFileSync(release, JSON.stringify({ tag_name: "game-preview", target_commitish: target, assets }));
  const runs = path.join(tmp, name + "-runs.json");
  fs.writeFileSync(runs, JSON.stringify({ workflow_runs: [{ id: 49172771978, name: "game-release", head_sha: target, conclusion }] }));
  return { release, runs };
};
const runNode = (args, env) => new Promise((resolve) => {
  const child = spawn(process.execPath, args, { env });
  let stdout = "", stderr = "";
  child.stdout.on("data", (d) => { stdout += d; });
  child.stderr.on("data", (d) => { stderr += d; });
  child.on("close", (code) => resolve({ rc: code, stdout, stderr }));
});
const run = async (name, opts) => {
  const { release, runs } = scenario(name, opts);
  const out = path.join(tmp, "out-" + name);
  const fetched = await runNode([fetcher, out], { ...process.env, BEVY_RELEASE_JSON: release, BEVY_RUNS_JSON: runs });
  if (fetched.rc !== 0) return { rc: fetched.rc, stderr: fetched.stderr, stdout: fetched.stdout };
  const site = out + "-site";
  const assembled = await runNode([assembler, out, site], process.env);
  return { rc: assembled.rc, stderr: fetched.stderr + assembled.stderr, stdout: fetched.stdout + assembled.stdout, site };
};
const results = [];
const check = (name, pass) => results.push([name, Boolean(pass)]);
const good = await run("good");
check("release fetched by tag, digest and witness verified, game, shell and vendor laid out side by side under a root page that opens the game", good.rc === 0 && /game\/index\.html/.test(fs.readFileSync(path.join(good.site, "index.html"), "utf8")) && fs.existsSync(path.join(good.site, "game", "bevy-game-bare.js")) && fs.existsSync(path.join(good.site, "shell", "net.mjs")) && fs.existsSync(path.join(good.site, "vendor", "lib.js")));
check("version stamp names the release and commit", good.rc === 0 && JSON.parse(fs.readFileSync(path.join(good.site, "version.json"), "utf8")).version === "game-preview@9c4f8a58927b");
check("the planet switch of the bundle reaches the site", good.rc === 0 && fs.readFileSync(path.join(good.site, planetSwitch.file), "utf8") === planetSwitch.off && !fs.existsSync(path.join(good.site, "game", "planet-host.mjs")));
const badDigest = await run("baddigest", { digestOverride: "0".repeat(64) });
check("digest mismatch refused", badDigest.rc === 1 && /sha256/.test(badDigest.stderr));
const noRun = await run("norun", { conclusion: "failure" });
check("no successful game-release run refused", noRun.rc === 1 && /no successful game-release run/.test(noRun.stderr));
const noAsset = await run("noasset", { omitAsset: true });
check("missing release asset refused", noAsset.rc === 1 && /has no asset/.test(noAsset.stderr));
const escape = await run("escape", { members: { "game/index.html": "x", "../outside.js": "y" } });
check("archive entry escaping the bundle refused", escape.rc === 1 && /escapes/.test(escape.stderr));
const apiState = { apiHits: 0, assetHits: 0, apiFailures: 0, assetFailures: 0 };
const apiTarball = fs.readFileSync(archiveFor("apigood"));
const apiTarballSha = sha(apiTarball);
const apiServer = http.createServer((req, res) => {
  const url = req.url.split("?")[0];
  if (url.startsWith("/repos/AnEntrypoint/bevy/releases/tags/")) {
    apiState.apiHits += 1;
    if (apiState.apiHits <= apiState.apiFailures) { res.statusCode = 403; res.end('{"message":"API rate limit exceeded"}'); return; }
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ tag_name: "game-preview", target_commitish: target, assets: [{ name: "game-bundle.tar.gz", digest: "sha256:" + apiTarballSha, browser_download_url: apiBaseUrl + "/asset/game-bundle.tar.gz" }] }));
    return;
  }
  if (url.startsWith("/repos/AnEntrypoint/bevy/actions/runs")) {
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ workflow_runs: [{ id: 49172771978, name: "game-release", head_sha: target, conclusion: "success" }] }));
    return;
  }
  if (url === "/asset/game-bundle.tar.gz") {
    apiState.assetHits += 1;
    if (apiState.assetHits <= apiState.assetFailures) { res.statusCode = 403; res.end("forbidden"); return; }
    res.end(apiTarball);
    return;
  }
  res.statusCode = 404;
  res.end("nope");
});
await new Promise((r) => apiServer.listen(0, "127.0.0.1", r));
const apiBaseUrl = "http://127.0.0.1:" + apiServer.address().port;
const runApi = async (name, out) => {
  const env = { ...process.env, BEVY_API_BASE: apiBaseUrl, BEVY_RETRY_DELAY_MS: "5" };
  delete env.GITHUB_TOKEN;
  delete env.BEVY_BUNDLE_TOKEN;
  delete env.BEVY_RELEASE_JSON;
  delete env.BEVY_RUNS_JSON;
  const r = await runNode([fetcher, path.join(tmp, "api-" + name)], env);
  return r;
};
const apiRetry = await runApi("retry");
apiState.apiHits = 0; apiState.assetHits = 0; apiState.apiFailures = 2; apiState.assetFailures = 0;
const apiRetry2 = await runApi("retry2");
check("API 403 twice then success, with no token and no bundle secret", apiRetry2.rc === 0 && apiState.apiHits === 3 && /attempt 1 of 5 failed.*403/.test(apiRetry2.stderr));
apiState.apiHits = 0; apiState.assetHits = 0; apiState.apiFailures = 0; apiState.assetFailures = 1;
const dlRetry = await runApi("dlretry");
check("download 403 once then success", dlRetry.rc === 0 && apiState.assetHits === 2);
apiState.apiHits = 0; apiState.apiFailures = 999; apiState.assetFailures = 0;
const alwaysDenied = await runApi("denied");
check("API 403 on every try fails after 5 attempts with the status", alwaysDenied.rc === 1 && /failed after 5 attempts.*403/.test(alwaysDenied.stderr) && apiState.apiHits === 5);
apiServer.close();
server.close();
fs.rmSync(tmp, { recursive: true, force: true });
for (const [name, pass] of results) console.log((pass ? "PASS " : "FAIL ") + name);
const failed = results.filter(([, p]) => !p).length;
console.log("fetch checks " + (results.length - failed) + " of " + results.length);
process.exit(failed ? 1 : 0);
