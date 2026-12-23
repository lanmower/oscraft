import { sleep } from "../lib/sleep.mjs";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const outDir = process.argv[2];
if (!outDir) {
  console.error("usage: fetch-bevy-bundle.mjs <out-dir>");
  process.exit(2);
}
const repo = process.env.BEVY_REPO || "AnEntrypoint/bevy";
const tag = process.env.BEVY_RELEASE_TAG || "game-preview";
const assetName = process.env.BEVY_ASSET || "game-bundle.tar.gz";
const workflowName = process.env.BEVY_WORKFLOW || "game-release";
const apiBase = process.env.BEVY_API_BASE || "https://api.github.com";
const attempts = Number(process.env.BEVY_FETCH_ATTEMPTS || 5);
const baseDelay = Number(process.env.BEVY_RETRY_DELAY_MS || 2000);
const runnerToken = process.env.GITHUB_TOKEN || "";
const fail = (message) => { console.error("fetch-bevy-bundle: " + message); process.exit(1); };

const headers = { accept: "application/vnd.github+json", "user-agent": "oscraft-pages" };
if (runnerToken) headers.authorization = "Bearer " + runnerToken;

const retryable = (status) => status === 403 || status === 429 || status >= 500;
const request = async (url, accept) => {
  let last = "no attempt";
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, { headers: accept ? { ...headers, accept } : headers, redirect: "follow" });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      const body = (await res.text()).slice(0, 160).replace(/\s+/g, " ");
      last = "status " + res.status + " " + body;
      if (!retryable(res.status)) fail("GET " + url + " returned " + res.status + ": " + body);
    } catch (error) {
      last = "network error " + error.message;
    }
    if (attempt < attempts) {
      const wait = baseDelay * 2 ** (attempt - 1);
      console.error("fetch-bevy-bundle: attempt " + attempt + " of " + attempts + " failed (" + last + "), retrying in " + wait + " ms");
      await sleep(wait);
    }
  }
  fail("GET " + url + " failed after " + attempts + " attempts: " + last);
};
const json = async (p) => JSON.parse((await request(apiBase + p, "application/vnd.github+json")).toString("utf8"));

const release = process.env.BEVY_RELEASE_JSON
  ? JSON.parse(fs.readFileSync(process.env.BEVY_RELEASE_JSON, "utf8"))
  : await json("/repos/" + repo + "/releases/tags/" + tag);
const asset = (release.assets ?? []).find((a) => a.name === assetName);
if (!asset) fail("release " + (release.tag_name ?? tag) + " has no asset " + assetName);
const target = release.target_commitish;
if (!/^[0-9a-f]{40}$/.test(target ?? "")) fail("release target_commitish is not a full commit id");

const runs = process.env.BEVY_RUNS_JSON
  ? JSON.parse(fs.readFileSync(process.env.BEVY_RUNS_JSON, "utf8"))
  : await json("/repos/" + repo + "/actions/runs?head_sha=" + target + "&per_page=50");
const witness = (runs.workflow_runs ?? []).find((r) => r.name === workflowName && r.head_sha === target && r.conclusion === "success");
if (!witness) fail("no successful " + workflowName + " run for commit " + target);

const tarball = await request(asset.browser_download_url, "application/octet-stream");
const digest = String(asset.digest ?? "");
if (!digest.startsWith("sha256:")) fail("asset " + assetName + " carries no sha256 digest");
const actual = crypto.createHash("sha256").update(tarball).digest("hex");
if (actual !== digest.slice("sha256:".length)) fail("sha256 of " + assetName + " is " + actual + ", release says " + digest);

const work = fs.mkdtempSync(path.join(os.tmpdir(), "bevy-bundle-"));
const archive = path.join(work, assetName);
fs.writeFileSync(archive, tarball);
const entries = execFileSync("tar", ["-tzf", archive], { encoding: "utf8" }).split("\n").filter(Boolean);
for (const entry of entries) {
  if (path.isAbsolute(entry) || entry.split(/[\\/]/).includes("..")) fail("archive entry escapes the bundle: " + entry);
}
const extracted = path.join(work, "x");
fs.mkdirSync(extracted);
execFileSync("tar", ["-xzf", archive, "-C", extracted]);

const copyTree = (from, to) => {
  if (!fs.existsSync(from)) fail("archive has no " + path.relative(extracted, from));
  fs.cpSync(from, to, { recursive: true });
};
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
for (const tree of ["game", "shell", "vendor"]) copyTree(path.join(extracted, tree), path.join(outDir, tree));
const bundleManifest = path.join(extracted, "manifest.json");
if (!fs.existsSync(bundleManifest)) fail("archive has no manifest.json");
const { planetSwitch, planetFiles } = JSON.parse(fs.readFileSync(bundleManifest, "utf8"));
fs.writeFileSync(path.join(outDir, "index.html"), '<!doctype html><html lang="en"><meta charset="utf-8"><title>bevy-jayzee game</title><link rel="icon" href="data:,"><a href="game/index.html">Play</a><script>location.replace((new URLSearchParams(location.search).has("room") ? "game/net.html" : "game/index.html") + location.search + location.hash)</script></html>\n');

const files = {};
const list = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) list(p);
    else files[path.relative(outDir, p).split(path.sep).join("/")] = crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex");
  }
};
list(outDir);
const manifest = {
  game: "bevy",
  version: tag + "@" + target.slice(0, 12),
  gameWitness: "PASS",
  witness: { workflow: workflowName, runId: witness.id, conclusion: witness.conclusion, headSha: target, releaseTag: tag },
  planetSwitch,
  planetFiles,
  files,
};
fs.writeFileSync(path.join(outDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
fs.rmSync(work, { recursive: true, force: true });
console.log("fetched bevy " + tag + " (" + target.slice(0, 12) + ", " + workflowName + " run " + witness.id + ") into " + outDir + ": " + Object.keys(files).length + " files");
