#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { contentType } from "../dev/mime.mjs";

const [siteArg, outArg] = process.argv.slice(2);
if (!siteArg || !outArg) {
  console.error("usage: page-diagnose.mjs <site-dir> <out-dir>");
  process.exit(2);
}
const site = path.resolve(siteArg);
const out = path.resolve(outArg);
fs.mkdirSync(out, { recursive: true });
const CALL_MS = 30000;
const PAGE_MS = 90000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const within = (promise, ms, what) => {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(what + " exceeded " + ms + " ms")), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url ?? "/").split("?")[0]).replace(/^\/+/, "") || "index.html";
    const file = path.join(site, rel);
    if (file !== site && !file.startsWith(site + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, body) => {
      if (err) { res.writeHead(404).end(); return; }
      res.writeHead(200, { "content-type": contentType(file), "cache-control": "no-store" });
      res.end(body);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function connect(port) {
  let pages = [];
  for (let i = 0; i < 80 && pages.length === 0; i += 1) {
    try {
      const list = await fetch("http://127.0.0.1:" + port + "/json/list", { signal: AbortSignal.timeout(2000) });
      pages = (await list.json()).filter((t) => t.type === "page");
    } catch { await sleep(250); }
  }
  if (pages.length === 0) throw new Error("no page target on port " + port);
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
  await within(new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error("socket failed")); }), CALL_MS, "the socket");
  let nextId = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === "Runtime.exceptionThrown") events.push("exception " + (msg.params.exceptionDetails.exception?.description ?? ""));
    else if (msg.method === "Runtime.consoleAPICalled") events.push("console." + msg.params.type + " " + msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300));
    else if (msg.method === "Log.entryAdded") events.push("log " + msg.params.entry.level + " " + msg.params.entry.text.slice(0, 200));
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    if (msg.error) waiter.reject(new Error(msg.error.message)); else waiter.resolve(msg.result);
  };
  const send = (method, params = {}, ms = CALL_MS) => within(new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  }), ms, "CDP " + method);
  const evaluate = async (expression, ms = CALL_MS) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true }, ms);
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };
  return { send, evaluate, events, close: () => ws.close() };
}

function summarise(profile) {
  const self = new Map();
  const total = profile.timeDeltas.reduce((s, d) => s + d, 0) || 1;
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const counts = new Map();
  for (const id of profile.samples) counts.set(id, (counts.get(id) ?? 0) + 1);
  for (const [id, n] of counts) {
    const frame = byId.get(id)?.callFrame ?? {};
    const key = (frame.functionName || "(anonymous)") + " " + (frame.url || "") + ":" + (frame.lineNumber ?? -1);
    self.set(key, (self.get(key) ?? 0) + n);
  }
  const samples = profile.samples.length || 1;
  return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => ({ share: Math.round((1000 * n) / samples) / 10, frame: k }));
}

const server = await serve();
const port = 9500 + Math.floor(Math.random() * 1000);
const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), "oscraft-diag-"));
const chromium = [process.env.CHROMIUM_PATH, process.env.PLAYWRITER_BROWSER_PATH, "/config/.local/bin/chrome", "/usr/bin/chromium-browser"].filter(Boolean).find((p) => fs.existsSync(p));
const logFile = path.join(out, "chromium.log");
const logFd = fs.openSync(logFile, "w");
const child = spawn(chromium, [
  "--user-data-dir=" + profileDir, "--remote-debugging-port=" + port, "--remote-debugging-address=127.0.0.1",
  "--no-first-run", "--no-default-browser-check", "--no-sandbox", "--disable-dev-shm-usage",
  "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
  "--enable-logging=stderr", "--v=0", "about:blank",
], { stdio: ["ignore", logFd, logFd], detached: true });
const report = { chromium, port, pages: {} };
let exitCode = 1;
try {
  const cdp = await connect(port);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");
  await cdp.send("Performance.enable");
  for (const [name, query] of [["plain", "host=1&ns=diag&pack=scenarios/moba"], ["ci", "ci=1&host=1&ns=diag&pack=scenarios/moba"]]) {
    const url = "http://127.0.0.1:" + server.address().port + "/js/client/play.html?" + query + "#match-diag";
    const started = Date.now();
    await cdp.send("Page.navigate", { url }, PAGE_MS).catch((e) => ({ error: e.message }));
    const answer = await cdp.evaluate("1 + 1", 15000).then((v) => v).catch((e) => "no answer: " + e.message);
    const metrics = await cdp.send("Performance.getMetrics", {}, 15000).then((r) => Object.fromEntries(r.metrics.map((m) => [m.name, m.value]))).catch((e) => "metrics failed: " + e.message);
    const state = await cdp.evaluate("JSON.stringify({ href: location.href, ready: document.readyState, shown: typeof window.__ciShown, lobby: typeof window.oscraft?.lobby, scripts: document.scripts.length })", 15000).catch((e) => "state failed: " + e.message);
    let profile = null;
    await cdp.send("Profiler.enable", {}, 15000).catch(() => null);
    await cdp.send("Profiler.start", {}, 15000).catch(() => null);
    await sleep(5000);
    const stopped = await cdp.send("Profiler.stop", {}, 60000).catch((e) => ({ error: e.message }));
    if (stopped.profile) {
      fs.writeFileSync(path.join(out, name + "-profile.cpuprofile"), JSON.stringify(stopped.profile));
      profile = summarise(stopped.profile);
    }
    report.pages[name] = { url, answer, state, metrics, profileTop: profile, profileError: stopped.error ?? null, elapsedMs: Date.now() - started, events: cdp.events.slice(0, 40) };
  }
  cdp.close();
  exitCode = 0;
} catch (err) {
  report.error = err.message;
} finally {
  fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify(report, null, 2).slice(0, 12000));
  try { process.kill(-child.pid, "SIGKILL"); } catch {}
  server.close();
  fs.rmSync(profileDir, { recursive: true, force: true });
  process.exit(exitCode);
}
