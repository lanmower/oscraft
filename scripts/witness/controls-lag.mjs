#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contentType } from "../dev/mime.mjs";
import { sleep } from "../lib/sleep.mjs";
import { proxyPacArgs } from "../lib/proxy-pac.mjs";

const [siteArg, outArg] = process.argv.slice(2);
if (!siteArg || !outArg) {
  console.error("usage: controls-lag.mjs <site-dir> <out.json>");
  process.exit(2);
}
const site = path.resolve(siteArg);
const out = path.resolve(outArg);
const TRIALS = Number(process.env.LAG_TRIALS ?? 12);
const PACK = process.env.LAG_PACK ?? "scenarios/moba";
const MOVED_CELLS = 0.05;
const HOLD_MS = 1200;
const SETTLE_MS = 900;
const DEADLINE = { connect: 60000, call: 60000, world: 240000, live: 300000, trial: 20000 };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
void root;

function within(promise, ms, what) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(what + " exceeded " + ms + " ms")), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function serve() {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url ?? "/").split("?")[0]).replace(/^\/+/, "") || "index.html";
    const file = path.join(site, rel);
    if (file !== site && !file.startsWith(site + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, body) => {
      if (err) { console.error("404 " + rel); res.writeHead(404).end(); return; }
      res.writeHead(200, { "content-type": contentType(file), "cache-control": "no-store" });
      res.end(body);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

const PAD_SHIM = `(() => {
  const pad = { id: "lag-pad", index: 0, connected: true, mapping: "standard",
    axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
  window.__lagPad = pad;
  navigator.getGamepads = () => [pad];
})();`;

async function connect(port, events) {
  let pages = [];
  for (let i = 0; i < 80 && pages.length === 0; i += 1) {
    try {
      const list = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) });
      pages = (await list.json()).filter((t) => t.type === "page");
    } catch { await sleep(250); }
  }
  if (pages.length === 0) throw new Error("no chromium page target");
  const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
  await within(new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error("CDP socket failed")); }), DEADLINE.connect, "the CDP socket");
  let nextId = 0;
  const pending = new Map();
  const trace = [];
  let completeResolve;
  const traceComplete = new Promise((resolve) => { completeResolve = resolve; });
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.method === "Tracing.dataCollected") { for (const e of msg.params.value) trace.push(e); return; }
    if (msg.method === "Tracing.tracingComplete") { completeResolve(); return; }
    if (msg.method === "Runtime.exceptionThrown") { events.push("exception " + (msg.params.exceptionDetails.exception?.description ?? "")); return; }
    if (msg.method === "Log.entryAdded") { events.push("log " + msg.params.entry.level + " " + msg.params.entry.source + " " + msg.params.entry.text.slice(0, 200) + " " + (msg.params.entry.url ?? "")); return; }
    if (msg.method === "Runtime.consoleAPICalled") { events.push("console." + msg.params.type + " " + msg.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 300)); return; }
    const waiter = pending.get(msg.id);
    if (!waiter) return;
    pending.delete(msg.id);
    if (msg.error) waiter.reject(new Error(msg.error.message)); else waiter.resolve(msg.result);
  };
  const send = (method, params = {}, ms = DEADLINE.call) => within(new Promise((resolve, reject) => {
    const id = ++nextId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  }), ms, "CDP " + method);
  const evaluate = async (expression, ms = 8000) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, ms);
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text) + " (" + expression.slice(0, 80) + ")");
    return r.result.value;
  };
  return { send, evaluate, close: () => ws.close(), trace, traceComplete };
}

async function waitFor(label, probe, ms) {
  const until = Date.now() + ms;
  for (;;) {
    if (await probe()) return;
    if (Date.now() > until) throw new Error("timed out waiting for " + label);
    await sleep(250);
  }
}

const BUTTON = (label) => `[...document.querySelectorAll("button.flow-action")].find((x) => x.textContent.trim() === ${JSON.stringify(label)})`;

const READY = (label) => `(() => { const b = ${BUTTON(label)}; return !!b && !b.disabled; })()`;

const CLICK = (label) => `(() => { const b = ${BUTTON(label)}; if (!b || b.disabled) return false; b.click(); return true; })()`;

async function clickWhenEnabled(cdp, label, ms) {
  await waitFor("the " + label + " button", () => cdp.evaluate(READY(label)).catch(() => false), ms);
  await cdp.evaluate(CLICK(label));
  return label;
}

const DRIVE_INPUT = `(() => {
  window.__lag = { hero: null, frames: [], inputs: [], gaps: [], last: null };
  const hero = (window.__ciShown?.() ?? []).find((u) => u.player === 0 && window.__ciIsHero(u.id));
  window.__lag.hero = hero ? hero.id : null;
  const sample = () => {
    const t = performance.now();
    if (window.__lag.last !== null) window.__lag.gaps.push({ at: t, ms: t - window.__lag.last });
    window.__lag.last = t;
    const u = (window.__ciShown?.() ?? []).find((x) => x.id === window.__lag.hero);
    if (u) window.__lag.frames.push({ t, x: u.x, z: u.z });
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
  window.addEventListener("keydown", (e) => { if (e.key.startsWith("Arrow")) window.__lag.inputs.push({ t: performance.now(), key: e.key }); }, true);
  return window.__lag.hero;
})()`;

function firstMotion(frames, startT, start) {
  for (const f of frames) {
    if (f.t < startT) continue;
    if (Math.hypot(f.x - start.x, f.z - start.z) > MOVED_CELLS) return f.t;
  }
  return null;
}

function stats(values) {
  const v = values.filter((x) => x !== null).sort((a, b) => a - b);
  if (v.length === 0) return { n: 0 };
  const pick = (p) => v[Math.min(v.length - 1, Math.floor(p * (v.length - 1) + 0.5))];
  return { n: v.length, mean: v.reduce((s, x) => s + x, 0) / v.length, p50: pick(0.5), p90: pick(0.9), max: v[v.length - 1], min: v[0] };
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
  if (child) { try { process.kill(-child.pid, "SIGKILL"); } catch {} }
  try { server?.close(); } catch {}
  if (profile) { try { fs.rmSync(profile, { recursive: true, force: true }); } catch {} }
}
for (const signal of ["SIGTERM", "SIGINT", "SIGHUP"]) process.on(signal, () => { cleanup(); process.exit(143); });
process.on("exit", cleanup);

let exitCode = 1;
try {
  server = await serve();
  const port = 9500 + Math.floor(Math.random() * 1000);
  profile = fs.mkdtempSync(path.join(os.tmpdir(), "oscraft-lag-"));
  const chromium = [process.env.CHROMIUM_PATH, process.env.PLAYWRITER_BROWSER_PATH, "/config/.local/bin/chrome", "/usr/bin/chromium-browser"].filter(Boolean).find((p) => fs.existsSync(p)) ?? "/usr/bin/chromium-browser";
  const chromiumLog = path.join(profile, "chromium.log");
  const chromiumOut = fs.openSync(chromiumLog, "w");
  child = spawn(chromium, [
    "--user-data-dir=" + profile, "--remote-debugging-port=" + port, "--remote-debugging-address=127.0.0.1",
    "--no-first-run", "--no-default-browser-check", "--no-sandbox", "--disable-dev-shm-usage",
    "--ignore-gpu-blocklist", "--enable-logging=stderr", "--v=0", ...proxyPacArgs(process.env),
    ...(process.env.CHROMIUM_EXTRA_FLAGS ?? "").split(" ").filter(Boolean),
    "about:blank",
  ], { stdio: ["ignore", chromiumOut, chromiumOut], detached: true });
  child.on("exit", (code, signal) => events.push("chromium exited code " + code + " signal " + signal));
  try {
    cdp = await connect(port, events);
  } catch (err) {
    const tail = fs.existsSync(chromiumLog) ? fs.readFileSync(chromiumLog, "utf8").split("\n").slice(-30).join("\n") : "(no log)";
    throw new Error(err.message + ": looked for the DevTools endpoint at http://127.0.0.1:" + port + "/json/list; binary " + chromium + " exists=" + fs.existsSync(chromium) + "; child exit=" + (child.exitCode ?? "running") + "; chromium log tail:\n" + tail);
  }
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Log.enable");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", { source: PAD_SHIM });
  await cdp.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  const url = "http://127.0.0.1:" + server.address().port + "/js/client/play.html?" + new URLSearchParams({ ci: 1, host: 1, ns: "lag", pack: PACK }) + "#match-lag";
  await cdp.send("Page.navigate", { url });
  await waitFor("the page to answer", async () => {
    const answered = await cdp.evaluate("1 + 1", 4000).then((v) => v === 2).catch(() => false);
    if (!answered) {
      const frame = await cdp.send("Page.getFrameTree", {}, 4000).then((r) => r.frameTree.frame.url).catch((e) => "frameTree failed: " + e.message);
      console.error("[page not answering " + new Date().toISOString() + "] frame " + frame + " events " + events.slice(-5).join(" | "));
    }
    return answered;
  }, 90000);
  const worldDeadline = Date.now() + DEADLINE.world;
  let printed = 0;
  const worldReport = async (label) => {
    const url = await cdp.send("Page.getFrameTree", {}, 4000).then((r) => r.frameTree.frame.url).catch((e) => "frameTree failed: " + e.message);
    const page = await cdp.evaluate("JSON.stringify({ href: location.href, ready: document.readyState, shown: typeof window.__ciShown, lobby: typeof window.oscraft?.lobby, phase: document.body ? document.body.dataset.phase ?? null : null })", 4000).catch((e) => "evaluate failed: " + e.message);
    console.error("[world " + label + " " + new Date().toISOString() + "] frame " + url + " page " + page);
    for (const line of events.slice(printed)) console.error("  " + line);
    printed = events.length;
  };
  for (;;) {
    const ready = await cdp.evaluate("typeof window.__ciShown === 'function' && typeof window.oscraft?.lobby === 'function'", 4000).catch(() => false);
    if (ready === true) break;
    if (Date.now() > worldDeadline) {
      await worldReport("timeout");
      throw new Error("timed out waiting for the world");
    }
    await worldReport("wait");
    await sleep(5000);
  }
  const steps = {};
  steps.mode = await cdp.evaluate("window.oscraft.lobby('mode', { code: 'ap' })");
  steps.claim = await cdp.evaluate("window.oscraft.lobby('claim', { slot: 0 })");
  await waitFor("the hero list", () => cdp.evaluate("document.getElementById('gui-flow')?.dataset.stage === 'hero' && [...document.querySelectorAll('.flow-hero')].some((e) => e.dataset.acro === 'PUD')").catch(() => false), 120000);
  await cdp.evaluate("[...document.querySelectorAll('.flow-hero')].find((e) => e.dataset.acro === 'PUD').click(); true");
  await waitFor("the podium", () => cdp.evaluate("document.getElementById('gui-flow')?.dataset.stage === 'podium'").catch(() => false), 60000);
  steps.fill = await clickWhenEnabled(cdp, "Fill with bots", 60000);
  steps.ready = await clickWhenEnabled(cdp, "Ready", 60000);
  steps.start = await clickWhenEnabled(cdp, "Start match", 120000);
  await waitFor("the live phase", () => cdp.evaluate("document.body.dataset.phase === 'live'").catch(() => false), DEADLINE.live).catch(async (err) => {
    const state = await cdp.evaluate("JSON.stringify({ phase: document.body.dataset.phase ?? null, stage: document.getElementById('gui-flow')?.dataset.stage ?? null, buttons: [...document.querySelectorAll('button.flow-action')].map((b) => b.textContent.trim() + (b.disabled ? ' (disabled)' : '')) })").catch(() => "unavailable");
    throw new Error(err.message + ": " + state);
  });
  steps.phase = await cdp.evaluate("document.body.dataset.phase");
  steps.lock = await cdp.evaluate("(() => { const b = document.getElementById('hero-lock'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); return document.getElementById('hero-lock')?.getAttribute('aria-pressed') ?? null; })()");
  if (steps.lock !== "true") throw new Error("the hero view lock did not engage: aria-pressed is " + steps.lock);
  if (process.env.LAG_ONEHAND === "1") steps.onehand = await cdp.evaluate("(() => { window.oscraft.lobby('one_hand', { on: true }); return true; })()");
  const heroId = await cdp.evaluate(DRIVE_INPUT);
  if (heroId === null || heroId === undefined) throw new Error("no local hero in the live match");
  await sleep(1500);

  const readLog = () => cdp.evaluate("JSON.stringify(window.__lag)").then(JSON.parse);
  const heroAt = async () => cdp.evaluate("(() => { const u = window.__ciShown().find((x) => x.id === window.__lag.hero); return u ? { x: u.x, z: u.z } : null; })()");

  if (process.env.CAST_PROBE === "1") {
    const lockButton = await cdp.evaluate("(() => { const el = document.getElementById('hero-lock'); if (!el) return null; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { onclick: typeof el.onclick, display: cs.display, flow: document.body.dataset.flow ?? null, x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height }; })()");
    const hitBefore = lockButton ? await cdp.evaluate(`(() => { const el = document.elementFromPoint(${lockButton.x}, ${lockButton.y}); return el ? { id: el.id, cls: String(el.className).slice(0, 60), tag: el.tagName } : null; })()`) : null;
    const ariaBefore = await cdp.evaluate("document.getElementById('hero-lock')?.getAttribute('aria-pressed') ?? null");
    if (ariaBefore !== "true" && lockButton && lockButton.w > 0) {
      await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: lockButton.x, y: lockButton.y, button: "left", clickCount: 1 });
      await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: lockButton.x, y: lockButton.y, button: "left", clickCount: 1 });
    } else if (ariaBefore !== "true") {
      await cdp.evaluate("document.getElementById('hero-lock').click(); true");
    }
    let lockOn = false;
    for (let i = 0; i < 30 && !lockOn; i += 1) {
      await sleep(100);
      lockOn = (await cdp.evaluate("document.getElementById('hero-lock')?.getAttribute('aria-pressed') ?? null")) === "true";
    }
    const lock = { lockOn, button: lockButton, hitBefore, ariaBefore, ariaAfter: await cdp.evaluate("document.getElementById('hero-lock')?.getAttribute('aria-pressed') ?? null"), html: await cdp.evaluate("document.getElementById('hero-lock')?.outerHTML.slice(0, 200) ?? null") };
    const learned = await cdp.evaluate(`window.__ciLearn(${heroId}, 0)`);
    await sleep(300);
    const cooldownAt = (slot) => cdp.evaluate(`window.__ciCooldown(${heroId}, ${slot})`);
    const before = await cooldownAt(0);
    const pressedAt = await cdp.evaluate("(() => { window.__lagPad.buttons[0].pressed = true; window.__lagPad.buttons[0].value = 1; return performance.now(); })()");
    let firedAt = null;
    let cooldownAtFire = null;
    for (const until = Date.now() + 8000; Date.now() < until && firedAt === null; ) {
      const value = await cooldownAt(0);
      if (value > 0) {
        cooldownAtFire = value;
        firedAt = await cdp.evaluate("performance.now()");
      } else {
        await sleep(16);
      }
    }
    await cdp.evaluate("(() => { window.__lagPad.buttons[0].pressed = false; window.__lagPad.buttons[0].value = 0; return true; })()");
    const castProbe = { heroId, lock, learned, before, presses: 1, oneHand: lockOn, fired: firedAt !== null, cooldownAtFire, latencyMs: firedAt === null ? null : firedAt - pressedAt, events: events.slice(-12) };
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({ castProbe }, null, 2) + "\n");
    console.log("CASTPROBE " + JSON.stringify({ fired: castProbe.fired, latencyMs: castProbe.latencyMs, before }));
    exitCode = castProbe.fired && lockOn ? 0 : 1;
    process.exit(exitCode);
  }
  if (process.env.RESTORE_CHECK === "1") {
    const readTicks = () => cdp.evaluate("Number(document.body.dataset.ticks ?? 0)").catch(() => 0);
    await waitFor("the host to pass tick 650", async () => (await readTicks()) >= 650, 180000);
    const storedKeys = () => cdp.evaluate(`new Promise((resolve) => {
      const open = indexedDB.open("oscraft-snapshots", 1);
      open.onerror = () => resolve(-1);
      open.onsuccess = () => {
        const db = open.result;
        const query = db.transaction("snapshots", "readonly").objectStore("snapshots").getAllKeys();
        query.onsuccess = () => { db.close(); resolve(query.result.length); };
        query.onerror = () => resolve(-1);
      };
    })`).catch(() => -1);
    await waitFor("a stored snapshot", async () => (await storedKeys()) > 0, 60000).catch(async (err) => {
      const state = await cdp.evaluate("JSON.stringify({ ticks: document.body.dataset.ticks ?? null, saved: document.body.dataset.snapshotSaved ?? null, skipped: document.body.dataset.snapshotSkipped ?? null, tooLarge: document.body.dataset.snapshotTooLarge ?? null, phase: document.body.dataset.phase ?? null, keys: null })").catch((e) => "evaluate failed " + e.message);
      console.error("restore diagnostics " + state + " storedKeys " + (await storedKeys()));
      console.error(events.slice(-25).join("\n"));
      throw err;
    });
    const ticksBeforeReload = await readTicks();
    await cdp.send("Page.reload", {});
    let restored = null;
    await waitFor("the restored room", async () => {
      restored = await cdp.evaluate("({ tick: document.body.dataset.restoredTick ?? null, hash: document.body.dataset.restoredHash ?? null, refused: document.body.dataset.snapshotRefused ?? null, phase: document.body.dataset.phase ?? null })").catch(() => null);
      return restored !== null && (restored.tick !== null || restored.refused !== null);
    }, 240000);
    const restore = { ticksBeforeReload, ...restored, ok: restored.tick !== null && restored.refused === null && Number(restored.tick) >= 600 };
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify({ restore, events: events.slice(0, 40) }, null, 2) + "\n");
    console.log("RESTORE " + JSON.stringify(restore));
    exitCode = restore.ok ? 0 : 1;
    process.exit(exitCode);
  }
  const arms = {};
  if (process.env.LAG_TRACE) await cdp.send("Tracing.end").catch(() => {});
  if (process.env.LAG_TRACE) await cdp.send("Tracing.start", { categories: "devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,v8.execute,blink.user_timing", transferMode: "ReportEvents" });
  for (const arm of ["off", "on"]) {
  await cdp.evaluate("window.__ciNoPredict = " + (arm === "off") + "; true");
  await sleep(800);
  const arrowTrials = [];
  for (let i = 0; i < TRIALS; i += 1) {
    const key = i % 2 === 0 ? "ArrowRight" : "ArrowLeft";
    const start = await heroAt();
    const before = (await readLog()).frames.length;
    const inputAt = await cdp.evaluate("performance.now()");
    await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key, code: key, windowsVirtualKeyCode: key === "ArrowRight" ? 39 : 37 });
    await sleep(HOLD_MS);
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: key === "ArrowRight" ? 39 : 37 });
    await sleep(SETTLE_MS);
    const log = await readLog();
    const lagMs = firstMotion(log.frames.slice(before), inputAt, start);
    const pressed = log.inputs.filter((e) => e.key === key && e.t >= inputAt - 1);
    arrowTrials.push({ key, inputAt, eventAt: pressed.length ? pressed[pressed.length - 1].t : null, motionAt: lagMs, lagMs: lagMs === null ? null : lagMs - inputAt });
  }

  const stickTrials = [];
  for (let i = 0; i < TRIALS; i += 1) {
    const x = i % 2 === 0 ? 1 : -1;
    const start = await heroAt();
    const before = (await readLog()).frames.length;
    const inputAt = await cdp.evaluate("(() => { window.__lagPad.axes[0] = " + x + "; window.__lagPad.axes[1] = 0; return performance.now(); })()");
    await sleep(HOLD_MS);
    await cdp.evaluate("(() => { window.__lagPad.axes[0] = 0; return true; })()");
    await sleep(SETTLE_MS);
    const log = await readLog();
    const motionAt = firstMotion(log.frames.slice(before), inputAt, start);
    stickTrials.push({ x, inputAt, motionAt, lagMs: motionAt === null ? null : motionAt - inputAt });
  }

  const arrowLag = arrowTrials.map((t) => t.lagMs);
  const stickLag = stickTrials.map((t) => t.lagMs);
  arms[arm] = {
    arrow: { stats: stats(arrowLag), moved: arrowLag.filter((x) => x !== null).length, samples: arrowTrials },
    stick: { stats: stats(stickLag), moved: stickLag.filter((x) => x !== null).length, samples: stickTrials },
  };
  }
  const gaps = (await readLog()).gaps.map((g) => g.ms);
  const result = {
    pack: PACK, trials: TRIALS, steps, heroId,
    onehand: { enabled: process.env.LAG_ONEHAND === "1", item: process.env.ONEHAND_ITEM ?? null },
    frames: { n: gaps.length, maxMs: Math.max(...gaps), over50: gaps.filter((g) => g > 50).length, over100: gaps.filter((g) => g > 100).length },
    arms,
    events: events.slice(0, 40),
  };
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (process.env.LAG_TRACE) { await cdp.send("Tracing.end"); await within(cdp.traceComplete, 120000, "trace completion"); fs.writeFileSync(process.env.LAG_TRACE, JSON.stringify(cdp.trace)); }
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + "\n");
  for (const arm of ["off", "on"]) console.log(arm, JSON.stringify({ arrow: arms[arm].arrow.stats, arrowMoved: arms[arm].arrow.moved, stick: arms[arm].stick.stats, stickMoved: arms[arm].stick.moved }));
  exitCode = 0;
} catch (err) {
  console.error("controls-lag: " + err.message);
  console.error(events.slice(0, 20).join("\n"));
} finally {
  cleanup();
  process.exit(exitCode);
}
