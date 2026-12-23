import { sleep } from "../lib/sleep.mjs";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { proxyPacArgs } from "../lib/proxy-pac.mjs";

const [siteUrl, outFile] = process.argv.slice(2);
if (!siteUrl || !outFile) {
  console.error("usage: live-site.mjs <site-url> <out.json>");
  process.exit(2);
}
const chromePath = process.env.CHROME_PATH || "/usr/bin/chromium";
const swiftshader = process.env.WITNESS_SWIFTSHADER === "1";
const expectedVersion = process.env.EXPECT_VERSION || "";
const port = 9461 + Math.floor(Math.random() * 500);
const url = siteUrl.replace(/\/?$/, "/");
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "live-site-"));

const chrome = spawn(chromePath, [
  "--headless=new", "--user-data-dir=" + profile, "--remote-debugging-port=" + port, "--remote-debugging-address=127.0.0.1",
  "--no-first-run", "--no-default-browser-check", "--no-sandbox", "--disable-dev-shm-usage", "--ignore-gpu-blocklist",
  ...(swiftshader ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : []),
  ...proxyPacArgs(process.env), "about:blank",
], { stdio: "ignore", detached: true });
const chromeClosed = new Promise((resolve) => { chrome.once("close", resolve); chrome.once("error", resolve); });
const stopChrome = async () => { try { process.kill(-chrome.pid); } catch {} await Promise.race([chromeClosed, sleep(10000)]); };
const json = async (p, method = "GET") => (await fetch("http://127.0.0.1:" + port + p, { method })).json();
async function pageUrl() {
  for (let i = 0; i < 120; i++) {
    try { const pages = (await json("/json/list")).filter((t) => t.type === "page"); if (pages.length) return pages[0].webSocketDebuggerUrl; } catch {}
    await sleep(500);
  }
  throw new Error("no DevTools page on port " + port);
}
const result = { url, chrome: chromePath, swiftshader, failures: [], exceptions: [] };
try {
  const wsUrl = await pageUrl();
  const ws = new WebSocket(wsUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  let id = 0; const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === "Page.loadEventFired") { const p = pending.get("load"); if (p) { pending.delete("load"); p.resolve(); } }
    if (m.method === "Runtime.exceptionThrown") result.exceptions.push(String(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 200));
    const p = pending.get(m.id); if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const i = ++id; pending.set(i, { resolve, reject }); ws.send(JSON.stringify({ id: i, method, params })); });
  const evaluate = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result.value;
  await send("Runtime.enable"); await send("Page.enable");
  const started = Date.now();
  const loaded = new Promise((resolve) => { const t = setTimeout(() => resolve(false), 240000); pending.set("load", { resolve: () => { clearTimeout(t); resolve(true); }, reject: () => resolve(false) }); });
  await send("Page.navigate", { url });
  const loadFired = await loaded;
  result.timings = { loadEventMs: loadFired ? Date.now() - started : null };
  const canvasDeadline = Date.now() + 240000;
  let canvas = null;
  while (Date.now() < canvasDeadline && !canvas) {
    canvas = await evaluate("(() => { const c = document.querySelector('canvas'); return c && c.width > 0 && c.height > 0 ? { w: c.width, h: c.height } : null; })()");
    if (!canvas) await sleep(500);
  }
  result.timings.canvasMs = canvas ? Date.now() - started : null;
  const wasmDeadline = Date.now() + 300000;
  let wasmStatus = null;
  while (Date.now() < wasmDeadline) {
    wasmStatus = await evaluate("fetch('bevy-game-bare_bg.wasm', { method: 'HEAD' }).then((r) => r.status).catch((e) => 'error ' + e.message)");
    if (wasmStatus === 200) break;
    await sleep(1000);
  }
  result.timings.wasmMs = wasmStatus === 200 ? Date.now() - started : null;
  const planetDeadline = Date.now() + 300000;
  let served = ["unread"];
  while (served.length && Date.now() < planetDeadline) {
    served = await evaluate("fetch('../version.json?' + Date.now(), { cache: 'no-store' }).then((r) => r.json()).then(({ leftOut }) => leftOut?.length ? Promise.all(leftOut.map((rel) => fetch('../' + rel + '?' + Date.now(), { method: 'HEAD', cache: 'no-store' }).then((r) => r.status === 404 ? null : rel + ' ' + r.status))) : ['version.json names no files left out']).then((all) => all.filter(Boolean)).catch((e) => ['error ' + e.message])");
    if (served.length) await sleep(5000);
  }
  result.planetSwitch = await evaluate("import('./site.mjs?' + Date.now()).then(({ site }) => site.planet).catch((e) => 'error ' + e.message)");
  result.planetFiles = served;
  result.planetState = await evaluate("document.body.dataset.planetState || ''");
  result.title = await evaluate("document.title");
  result.canvas = canvas;
  result.wasm = wasmStatus;
  result.version = await evaluate("fetch('../version.json', { cache: 'no-store' }).then((r) => r.json()).catch((e) => 'error ' + e.message)");
  result.page = await evaluate("location.pathname");
  if (!result.page.endsWith("/game/index.html")) result.failures.push("the root opened " + result.page + ", not the game page");
  if (!canvas) result.failures.push("no game canvas within 300 s");
  if (result.title !== "bevy-jayzee game") result.failures.push("title is " + JSON.stringify(result.title));
  if (result.wasm !== 200) result.failures.push("wasm status " + result.wasm);
  if (typeof result.version !== "object" || result.version.game !== "bevy") result.failures.push("version.json does not name bevy");
  if (expectedVersion && (typeof result.version !== "object" || result.version.version !== expectedVersion)) result.failures.push("version is not " + expectedVersion);
  if (served.length) result.failures.push("the site serves planet files: " + served.join(", "));
  if (result.planetSwitch !== false) result.failures.push("the site's planet switch is " + result.planetSwitch);
  if (result.planetState) result.failures.push("the page built the planet");
  if (result.exceptions.length) result.failures.push(result.exceptions.length + " page exceptions");
  ws.close();
} catch (error) {
  result.failures.push(String(error.message));
} finally {
  await stopChrome();
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
fs.writeFileSync(outFile, JSON.stringify(result, null, 2) + "\n");
console.log(JSON.stringify({ failures: result.failures, title: result.title, canvas: result.canvas, wasm: result.wasm, version: result.version }));
process.exit(result.failures.length ? 1 : 0);
