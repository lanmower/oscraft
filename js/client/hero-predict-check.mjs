import { PREDICT_LEAD_MAX_CELLS, RELEASE_DECAY_MS, createPredictor, predictedPoint, stepPredictor } from "./hero_predict.js";

let failures = 0;
const expect = (ok, what) => {
  if (!ok) {
    failures += 1;
    console.error("FAIL " + what);
  }
};
const EAST = { x: 1, z: 0 };
const NORTH = { x: 0, z: 1 };
const at = (x, z) => ({ x, z });
const proj = (p, from) => (p.x - from.x) * EAST.x + (p.z - from.z) * EAST.z;

{
  const s = createPredictor();
  const drawn = at(10, 10);
  expect(predictedPoint(s, 0, drawn).x === 10, "no input leaves the drawn point alone");
}

{
  let s = createPredictor();
  const drawn = at(10, 10);
  s = stepPredictor(s, 1000, EAST, drawn);
  const one = predictedPoint(s, 1016, drawn);
  expect(one.x - 10 > 0.3, "one frame after the press the hero is already drawn ahead (" + (one.x - 10).toFixed(3) + ")");
  expect(Math.abs(one.z - 10) < 1e-9, "a due east press does not drift north");
}

{
  let s = createPredictor();
  const drawn = at(10, 10);
  s = stepPredictor(s, 0, EAST, drawn);
  let last = -Infinity;
  let monotone = true;
  for (let t = 0; t <= 1000; t += 16) {
    const p = proj(predictedPoint(s, t, drawn), drawn);
    if (p + 1e-12 < last) monotone = false;
    last = p;
  }
  expect(monotone, "the predicted lead grows monotonically while the sim has not moved");
  expect(Math.abs(last - PREDICT_LEAD_MAX_CELLS) < 1e-9, "the lead stops at the cap (" + last + ")");
}

{
  let s = createPredictor();
  const start = at(10, 10);
  s = stepPredictor(s, 0, EAST, start);
  const sim = at(10 + PREDICT_LEAD_MAX_CELLS, 10);
  const p = predictedPoint(s, 500, sim);
  expect(Math.abs(p.x - sim.x) < 1e-9, "once the sim has moved the lead, nothing extra is drawn");
}

{
  let s = createPredictor();
  const drawn = at(10, 10);
  s = stepPredictor(s, 0, EAST, drawn);
  const before = predictedPoint(s, 400, drawn);
  s = stepPredictor(s, 400, null, drawn);
  const atRelease = predictedPoint(s, 400, drawn);
  expect(Math.abs(atRelease.x - before.x) < 1e-12, "release does not move the hero in the release frame");
  const later = predictedPoint(s, 400 + RELEASE_DECAY_MS * 6, drawn);
  expect(later.x - 10 < 0.01, "the lead decays away after release (" + (later.x - 10) + ")");
  let prev = atRelease.x;
  let stepMax = 0;
  for (let t = 400; t <= 400 + RELEASE_DECAY_MS * 6; t += 16) {
    const x = predictedPoint(s, t, drawn).x;
    stepMax = Math.max(stepMax, Math.abs(x - prev));
    prev = x;
  }
  expect(stepMax < 0.2, "the release decay has no visible snap per 16 ms frame (" + stepMax.toFixed(3) + ")");
}

{
  let s = createPredictor();
  const drawn = at(10, 10);
  s = stepPredictor(s, 0, EAST, drawn);
  const before = s;
  s = stepPredictor(s, 100, { x: 0.99, z: 0.141 }, drawn);
  expect(s === before, "a direction within the turn tolerance keeps the same prediction");
  s = stepPredictor(s, 200, NORTH, at(11, 10));
  expect(s.dir.z === 1 && s.start.x === 11, "a turn past the tolerance re-anchors at the drawn point");
}

if (failures > 0) {
  console.error("hero-predict-check: " + failures + " failure(s)");
  process.exit(1);
}
console.log("hero-predict-check ok");
