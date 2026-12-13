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
const token = process.env.BEVY_BUNDLE_TOKEN || "";
const fail = (message) => { console.error("fetch-bevy-bundle: " + message); process.exit(1); };
const headers = { accept: "application/vnd.github+json", "user-agent": "oscraft-pages" };
if (token) headers.authorization = "Bearer " + token;

const release = process.env.BEVY_RELEASE_JSON
  ? JSON.parse(fs.readFileSync(process.env.BEVY_RELEASE_JSON, "utf8"))
  : await (async () => {
      const res = await fetch("https://api.github.com/repos/" + repo + "/releases/latest", { headers });
      if (!res.ok) fail("release lookup for " + repo + " returned " + res.status);
      return res.json();
    })();

const assetUrl = (name) => {
  const asset = (release.assets ?? []).find((a) => a.name === name);
  if (!asset) fail("release " + (release.tag_name ?? "?") + " has no asset " + name);
  return asset.browser_download_url;
};
const download = async (url) => {
  const res = await fetch(url, { headers, redirect: "follow" });
  if (!res.ok) fail("download " + url + " returned " + res.status);
  return Buffer.from(await res.arrayBuffer());
};

const tarball = await download(assetUrl("bevy-web.tar.gz"));
const expected = (await download(assetUrl("bevy-web.tar.gz.sha256"))).toString("utf8").trim().split(/\s+/)[0];
const actual = crypto.createHash("sha256").update(tarball).digest("hex");
if (actual !== expected) fail("sha256 of bevy-web.tar.gz is " + actual + ", expected " + expected);

const work = fs.mkdtempSync(path.join(os.tmpdir(), "bevy-bundle-"));
const archive = path.join(work, "bevy-web.tar.gz");
fs.writeFileSync(archive, tarball);
const entries = execFileSync("tar", ["-tzf", archive], { encoding: "utf8" }).split("\n").filter(Boolean);
for (const entry of entries) {
  if (path.isAbsolute(entry) || entry.split(/[\\/]/).includes("..")) fail("archive entry escapes the bundle: " + entry);
}
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
execFileSync("tar", ["-xzf", archive, "-C", outDir]);
fs.rmSync(work, { recursive: true, force: true });
console.log("fetched bevy " + (release.tag_name ?? "?") + " into " + outDir + " (" + entries.length + " archive entries)");
