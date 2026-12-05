import { viewProjection } from "./render3d.js";

function parseBand(text) {
  if (!text) return null;
  const [z, halfWidth, xMin, xMax] = String(text).split(",").map(Number);
  if (![z, halfWidth, xMin, xMax].every(Number.isFinite)) throw new Error("capture band wants z,halfWidth,xMin,xMax: " + text);
  return { z, halfWidth, xMin, xMax };
}

export function installCapture(env) {
  const captureFit = { pitch: 0.7, minHeightPx: 24, unitHeight: 1, maxDistance: 200, maxHeightPx: 96 };
  window.__fxOff = true;
  window.__ciWorldReady = () => env.ready();
  window.__ciCaptureState = () => {
    const game = env.game();
    const fogview = env.fog();
    const sim = env.simUnits();
    const drawCounts = env.drawCounts();
    const unitMeshes = env.unitMeshes();
    return {
      ticks: game ? game.ticks() : null,
      worldBuilt: env.ready(),
      renderer: !!env.renderer(),
      live: env.live(),
      simUnits: sim.length,
      shownUnits: env.currentUnits().length,
      shownUnitsNote: "capture draws every sim unit (fog bypassed); shownToPlayer is the fog-filtered count",
      shownToPlayer: fogview ? fogview.filter(sim).length : null,
      fogFilter: !!fogview,
      unitDraws: typeof drawCounts === "object" ? drawCounts.unit : null,
      terrainDraws: typeof drawCounts === "object" ? drawCounts.terrain : null,
      orbitOrigin: env.orbitOrigin(),
      fit: window.__ciLastFit ?? null,
      modelStatus: [...new Set(sim.map((u) => u.type))].map((t) => [t, unitMeshes[t] === undefined ? "pending" : unitMeshes[t] === null ? "failed" : "loaded"]),
      modelQueue: env.modelQueueLength(),
      modelRunning: env.modelRunning(),
      samplePositions: sim.slice(0, 3).map((u) => [u.id, u.type, u.x, u.z, u.player]),
    };
  };
  window.__ciCaptureLoad = (text) => {
    const game = env.game();
    game.replay_load(text);
    return game.ticks();
  };
  const liveSetCamera = env.renderer().setCamera;
  env.renderer().setCamera = (opts) => (opts && opts.captureAim === true ? liveSetCamera.call(env.renderer(), opts) : undefined);
  window.__ciCaptureReady = async () => {
    for (const u of env.currentUnits()) if (env.unitMeshes()[u.type] === undefined) env.queueUnitModel(u.type, true);
    const until = performance.now() + 120000;
    while (env.modelRunning() > 0 || env.modelQueueLength() > 0) {
      if (performance.now() > until) throw new Error("capture: unit models did not load");
      await env.delay(100);
    }
    return true;
  };
  const projectCapture = (x, y, z) => {
    const canvas = env.canvas();
    const m = viewProjection(env.renderer().camera, canvas.width / canvas.height);
    const cw = m[3] * x + m[7] * y + m[11] * z + m[15];
    const cx = (m[0] * x + m[4] * y + m[8] * z + m[12]) / cw;
    const cy = (m[1] * x + m[5] * y + m[9] * z + m[13]) / cw;
    return { px: (cx * 0.5 + 0.5) * canvas.width, py: (0.5 - cy * 0.5) * canvas.height, inFront: cw > 0 };
  };
  const insideFrame = (p) => {
    const canvas = env.canvas();
    return p.inFront && p.px >= 0 && p.px <= canvas.width && p.py >= 0 && p.py <= canvas.height;
  };
  const aimCapture = (target, distance) => env.renderer().setCamera({ target, distance, pitch: captureFit.pitch, maxDistance: captureFit.maxDistance, minDistance: 1, captureAim: true });
  const fitCapture = (tick) => {
    const band = parseBand(env.captureBand());
    const laneZ = env.captureLaneZ();
    const inCrop = (u) => (band
      ? Math.abs(u.z - band.z) <= band.halfWidth && u.x >= band.xMin && u.x <= band.xMax
      : laneZ === null || Math.abs(u.z - laneZ) <= 4);
    const units = env.currentUnits().filter(inCrop);
    if (!units.length) throw new Error("capture: no units at tick " + tick);
    const target = [units.reduce((s, u) => s + u.x, 0) / units.length, 0, units.reduce((s, u) => s + u.z, 0) / units.length];
    const framed = (d) => {
      aimCapture(target, d);
      return units.every((u) => insideFrame(projectCapture(u.x, 0, u.z)) && insideFrame(projectCapture(u.x, captureFit.unitHeight, u.z)));
    };
    if (!framed(captureFit.maxDistance)) throw new Error("capture check failed at tick " + tick + ": units not all in frame even at distance " + captureFit.maxDistance);
    let lo = 1;
    let hi = captureFit.maxDistance;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      if (framed(mid)) hi = mid;
      else lo = mid;
    }
    const rowsAt = (d) => {
      aimCapture(target, d);
      return units.map((u) => {
        const base = projectCapture(u.x, 0, u.z);
        const top = projectCapture(u.x, captureFit.unitHeight, u.z);
        return { id: u.id, type: u.type, inside: insideFrame(base) && insideFrame(top), heightPx: Math.round(Math.abs(base.py - top.py)) };
      });
    };
    let distance = hi;
    let rows = rowsAt(distance);
    const tallest = Math.max(...rows.map((r) => r.heightPx));
    if (tallest > captureFit.maxHeightPx) {
      distance = distance * tallest / captureFit.maxHeightPx;
      rows = rowsAt(distance);
    }
    const fit = { tick, distance, units: rows.length, minHeightPx: Math.min(...rows.map((r) => r.heightPx)), rows };
    const bad = rows.filter((r) => !r.inside || r.heightPx < captureFit.minHeightPx);
    if (bad.length) throw new Error("capture check failed at tick " + tick + ": " + JSON.stringify({ distance, minHeightPx: fit.minHeightPx, bad }));
    return fit;
  };
  window.__ciCaptureFrame = (tick) => {
    if (!env.ready() || !env.renderer()) throw new Error("capture before the world is built");
    const game = env.game();
    game.replay_seek(tick);
    if (game.ticks() !== tick) throw new Error(`capture reached tick ${game.ticks()} for ${tick}`);
    env.resetFrameClock();
    globalThis.__ciClockMs = 0;
    window.__ciLastFit = fitCapture(tick);
    env.draw();
    return readbackPng(env.canvas());
  };
}

function readbackPng(canvas) {
  const gl = canvas.getContext("webgl2");
  const w = gl.drawingBufferWidth;
  const h = gl.drawingBufferHeight;
  const pixels = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  const ctx = out.getContext("2d");
  const image = ctx.createImageData(w, h);
  const row = w * 4;
  for (let y = 0; y < h; y++) image.data.set(pixels.subarray((h - 1 - y) * row, (h - y) * row), y * row);
  ctx.putImageData(image, 0, 0);
  return out.toDataURL("image/png");
}
