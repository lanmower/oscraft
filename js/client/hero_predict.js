export const PREDICT_SPEED_CELLS_PER_S = 24;
export const PREDICT_LEAD_MAX_CELLS = 0.6;
export const RELEASE_DECAY_MS = 80;
const TURN_DOT = 0.9;

export function createPredictor() {
  return { dir: null, startMs: 0, start: null, releasedMs: null };
}

function dot(a, b) {
  return a.x * b.x + a.z * b.z;
}

export function stepPredictor(state, nowMs, direction, drawn) {
  if (!direction) {
    if (state.dir === null || state.releasedMs !== null) return state;
    return { ...state, releasedMs: nowMs };
  }
  const continuing = state.dir !== null && state.releasedMs === null && dot(state.dir, direction) >= TURN_DOT;
  if (continuing) return state;
  return {
    dir: { x: direction.x, z: direction.z },
    startMs: nowMs,
    start: { x: drawn.x, z: drawn.z },
    releasedMs: null,
  };
}

export function predictedPoint(state, nowMs, drawn) {
  if (state.dir === null) return { x: drawn.x, z: drawn.z };
  const elapsedS = Math.max(0, nowMs - state.startMs) / 1000;
  const reach = Math.min(PREDICT_LEAD_MAX_CELLS, PREDICT_SPEED_CELLS_PER_S * elapsedS);
  const moved = (drawn.x - state.start.x) * state.dir.x + (drawn.z - state.start.z) * state.dir.z;
  let ahead = Math.max(0, reach - moved);
  if (state.releasedMs !== null) ahead *= Math.exp(-Math.max(0, nowMs - state.releasedMs) / RELEASE_DECAY_MS);
  return { x: drawn.x + state.dir.x * ahead, z: drawn.z + state.dir.z * ahead };
}
