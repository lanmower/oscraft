#!/usr/bin/env node
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contentType } from "../dev/mime.mjs";
import { sleep } from "../lib/sleep.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const [siteArg, outArg, laneArg] = process.argv.slice(2);
if (!siteArg || !outArg) {
  console.error("usage: capture-duel-frames.mjs <site-dir> <out-dir> [laneZ]");
  process.exit(2);
}
const site = path.resolve(siteArg);
const out = path.resolve(outArg);
const pack = process.env.CAPTURE_PACK ?? "scenarios/duel-routes";
const replayText = fs.readFileSync(process.env.CAPTURE_REPLAY ? path.resolve(process.env.CAPTURE_REPLAY) : path.join(root, pack, "replays", "duel-routes.replay"), "utf8");
const ticks = process.env.CAPTURE_TICKS
  ? process.env.CAPTURE_TICKS.split(",").map(Number)
  : fs.readFileSync(path.join(root, "scenarios", "duel-routes", "replays", "duel-routes.hashes"), "utf8")
      .split("\n").filter(Boolean).map((line) => Number(line.split(" ")[0])).filter((tick) => tick % 64 === 0);
const sha256 = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");
const DEADLINE = {
  launch: 60000, connect: 60000, navigate: 30000, call: 60000,
  world: Number(process.env.WORLD_WAIT_MS ?? 240000), replay: 120000, models: 150000, frame: 120000,
  overall: Number(process.env.CAPTURE_OVERALL_MS ?? 400000), page: 10000,
};

let currentStage = "start";
function stage(msg) {
  currentStage = msg;
  console.error(`${new Date().toISOString()} ${msg}`);
}

function within(promise, ms, what) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${what} exceeded ${ms} ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function proxyPacUrl(httpProxy) {
  const hostPort = new URL(httpProxy).host;
  const script = `function FindProxyForURL(url, host) { if (host === "127.0.0.1" || host === "localhost" || host === "[::1]") return "DIRECT"; return "PROXY ${hostPort}"; }`;
  return `data:application/x-ns-proxy-autoconfig,${encodeURIComponent(script)}`;
}

function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url ?? "/").split("?")[0]).replace(/^\/+/, "") || "index.html";
    const file = path.join(site, rel);
    if (file !== site && !file.startsWith(site + path.sep)) {
      res.writeHead(403).end();
      return;
    }
    fs.readFile(file, (err, body) => {
      if (err) {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "content-type": contentType(file), "cache-control": "no-store" });
      res.end(body);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function connect(port, events) {
  let pages = [];
  for (let i = 0; i < 80 && pages.length === 0; i += 1) {
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
      pages = (await list.json()).filter((t) => t.type === "page");
    } catch {
      await sleep(250);
    }
  }
  if (pages.length === 0) throw new Error("no chromium page target");
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
  await within(new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error("CDP socket failed"));
  }), DEADLINE.connect, "the CDP socket");
  let nextId = 0;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === "Page.frameNavigated" || msg.method === "Inspector.targetCrashed" || msg.method === "Page.javascriptDialogOpening") {
      events.push(`${msg.method} ${JSON.stringify(msg.params ?? {}).slice(0, 200)}`);
      return;
    }
    if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params.exceptionDetails;
      events.push(`exception ${d.exception?.description ?? d.text}`);
      return;
    }
    if (msg.method === "Runtime.consoleAPICalled" && ["error", "warning", "assert"].includes(msg.params.type)) {
      events.push(`console.${msg.params.type} ${msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ")}`.slice(0, 400));
      return;
    }
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    if (msg.error) waiter.reject(new Error(msg.error.message));
    else waiter.resolve(msg.result);
  };
  const send = (method, params = {}, ms = DEADLINE.call) => within(new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  }), ms, `CDP ${method}`);
  const evaluate = async (expression, ms = DEADLINE.call) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, ms);
    if (r.exceptionDetails) {
      const ex = r.exceptionDetails.exception;
      const detail = ex?.description ?? (ex?.value !== undefined ? String(ex.value) : r.exceptionDetails.text);
      throw new Error(`${detail} (${expression.slice(0, 80)})`);
    }
    return r.result.value;
  };
  return { send, evaluate, close: () => ws.close() };
}

async function waitFor(label, probe, ms) {
  const until = Date.now() + ms;
  for (;;) {
    if (await probe()) return;
    if (Date.now() > until) throw new Error(`timed out waiting for ${label}`);
    await sleep(1000);
  }
}

async function probeValue(evaluateExpression, ms) {
  try {
    return { value: await cdp.evaluate(evaluateExpression, ms), error: null };
  } catch (error) {
    return { value: null, error: error.message };
  }
}

const events = [];
let server = null;
let child = null;
let cdp = null;
let profile = null;
let cleaned = false;

function cleanup() {
  if (cleaned) return;
  cleaned = true;
  try { cdp?.close(); } catch {}
  if (child) {
    try { process.kill(-child.pid, "SIGKILL"); } catch {}
  }
  try { server?.close(); } catch {}
  if (profile) {
    try { fs.rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) {
  process.on(signal, () => {
    stage(`stopped by ${signal} during: ${currentStage}; browser killed`);
    cleanup();
    process.exit(143);
  });
}
process.on("exit", cleanup);
setTimeout(() => {
  stage(`overall deadline ${DEADLINE.overall} ms exceeded during: ${currentStage}`);
  cleanup();
  process.exit(124);
}, DEADLINE.overall);

let exitCode = 1;
try {
  stage("launch: starting the local site server");
  server = await serve();
  const port = 9500 + Math.floor(Math.random() * 1000);
  profile = fs.mkdtempSync(path.join(os.tmpdir(), "oscraft-capture-"));
  const chromium = process.env.CHROMIUM_PATH ?? "/usr/bin/chromium";
  stage(`launch: starting chromium on port ${port}`);
  const httpProxy = process.env.HTTP_PROXY || process.env.http_proxy;
  const proxyArgs = httpProxy ? [`--proxy-pac-url=${proxyPacUrl(httpProxy)}`] : [];
  child = spawn(chromium, [
    `--user-data-dir=${profile}`, `--remote-debugging-port=${port}`, "--remote-debugging-address=127.0.0.1",
    "--no-first-run", "--no-default-browser-check", "--no-sandbox", "--disable-dev-shm-usage",
    "--ignore-gpu-blocklist",
    ...proxyArgs,
    ...(process.env.CHROMIUM_EXTRA_FLAGS ?? "").split(" ").filter(Boolean),
    "about:blank",
  ], { stdio: "ignore", detached: true });
  child.on("exit", (code, signal) => stage(`chromium exited (code ${code}, signal ${signal})`));
  stage("connect: attaching to the page over CDP");
  cdp = await within(connect(port, events), DEADLINE.connect, "CDP connect");
  stage("connect: CDP attached");
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Inspector.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 2, mobile: false });
  const { port: sitePort } = server.address();
  if (process.env.CAPTURE_PROFILE) await cdp.send("Profiler.enable").then(() => cdp.send("Profiler.start"));
  stage(`page: navigating to play.html (pack ${pack})`);
  await cdp.send("Page.navigate", { url: `http://127.0.0.1:${sitePort}/js/client/play.html?ci=1&capture=1&pack=${pack}&nomods=1${laneArg ? "&laneZ=" + laneArg : ""}${process.env.CAPTURE_BAND ? "&band=" + encodeURIComponent(process.env.CAPTURE_BAND) : ""}` }, DEADLINE.navigate);
  if (process.env.CAPTURE_PROFILE) {
    stage("profile: sampling the page main thread for 20 s");
    await sleep(20000);
    const stopped = await cdp.send("Profiler.stop", {}, 90000).catch((e) => { stage(`profile: stop failed: ${e.message}`); return {}; });
    if (stopped.profile) fs.writeFileSync(process.env.CAPTURE_PROFILE, JSON.stringify(stopped.profile));
    stage(`profile: ${stopped.profile ? "written to " + process.env.CAPTURE_PROFILE : "not written"}`);
    cleanup();
    process.exit(stopped.profile ? 0 : 1);
  }
  stage("page: waiting for the world to build");
  let worldProbe = { value: null, error: "not probed yet" };
  await waitFor("the world", async () => {
    worldProbe = await probeValue("typeof window.__ciWorldReady === 'function' && window.__ciWorldReady() === true", 15000);
    if (worldProbe.error) stage(`world probe: ${worldProbe.error}`);
    return worldProbe.value === true;
  }, DEADLINE.world).catch((error) => {
    throw new Error(`${error.message}; last world probe: ${worldProbe.error ?? `value ${JSON.stringify(worldProbe.value)}`}`);
  });
  stage("page: world built");
  stage(`replay: loading ${replayText.length} bytes`);
  const loaded = await within(cdp.evaluate(`window.__ciCaptureLoad(${JSON.stringify(replayText)})`, DEADLINE.replay), DEADLINE.replay + 5000, "the replay load");
  stage(`replay: loaded at tick ${loaded}`);
  fs.mkdirSync(out, { recursive: true });
  stage("models: waiting for the unit models");
  await cdp.evaluate("window.__ciCaptureReady()", DEADLINE.models);
  stage("models: unit models loaded");
  const sums = [];
  for (const [index, tick] of ticks.entries()) {
    const label = `frame ${index + 1}/${ticks.length} tick ${tick}`;
    stage(`${label}: checking the run`);
    const alive = await probeValue(`typeof window.__ciCaptureFrame === 'function'`, 15000);
    if (alive.error) throw new Error(`the page did not answer before tick ${tick}: ${alive.error}`);
    if (alive.value !== true) {
      throw new Error(`the page reloaded before tick ${tick}: its capture hooks are gone`);
    }
    stage(`${label}: drawing`);
    const dataUrl = await cdp.evaluate(`window.__ciCaptureFrame(${tick})`, DEADLINE.frame);
    const bytes = Buffer.from(String(dataUrl).replace(/^data:image\/png;base64,/, ""), "base64");
    const name = `tick-${String(tick).padStart(4, "0")}.png`;
    fs.writeFileSync(path.join(out, name), bytes);
    stage(`${label}: drawn (${bytes.length} bytes)`);
    fs.appendFileSync(path.join(out, "state.jsonl"), JSON.stringify({ tick, state: await cdp.evaluate("window.__ciCaptureState()", 30000) }) + "\n");
    sums.push(`${sha256(bytes)}  ${name}`);
  }
  fs.writeFileSync(path.join(out, "SHA256SUMS"), sums.join("\n") + "\n");
  fs.writeFileSync(path.join(out, "ticks.txt"), ticks.join("\n") + "\n");
  fs.writeFileSync(path.join(out, "events.txt"), events.join("\n") + "\n");
  console.log(`CAPTURE_OK frames=${ticks.length} replayLoadedAtTick=${loaded} out=${out}`);
  exitCode = 0;
} catch (err) {
  stage(`FAILED during ${currentStage}: ${err.message}`);
  if (cdp) {
    const state = await cdp.evaluate("JSON.stringify({ hook: typeof window.__ciWorldReady, body: document.body.dataset.phase ?? null, text: document.body.innerText.slice(0, 300) })", DEADLINE.page).catch((e) => `state unavailable: ${e.message}`);
    console.error(`page state: ${state}`);
  }
  for (const e of events.slice(-25)) console.error(`page event: ${e}`);
} finally {
  cleanup();
}
process.exit(exitCode);
