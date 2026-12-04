# Controls survey (queue item 11)

Date: 2026-11-30. Scope: movement, aim and cast paths, the baseline for twin-stick walking and the one-handed mode.

## Movement

- Keyboard and stick direction: js/client/hero_view_lock.js heroDirection(keys, yaw, stick) combines arrow keys and a stick vector in camera yaw. A stick vector is added before normalising, so an analog stick is already a direction, not a boolean.
- Hero run: js/client/hero_run.js stepHeroRun advances a goal point at TARGET_CELLS_PER_S = 24 and sends an order to it at most every REORDER_S = 0.25 s while held (or on a changed target when released). The order crosses the sim as a Command, so the walk starts one step after the input.
- Lock follow: js/client/hero_view_lock.js centredOnHero and approachTarget move the camera toward the hero (the rank 8 hero-view-lock path).
- Gamepad: js/client/twin_stick.js twinStick(pads) reads the left stick as move and the right stick as aim, with STICK_DEADZONE = 0.2 rescaled past the deadzone. js/client/play.js:1330 calls it each frame. Witness: js/client/twin-stick-check.mjs (logic only, no motion).
- Aim: twin_stick.js aimPoint(hero, aim, yaw) places the aim point AIM_CELLS = 8 from the hero in the aim direction, independent of the move vector.

## Casts

- Keys: scenarios/moba/controls.lua resolve_key maps keys to actions (cast, quickcast, item, attack move, stop, hold, shop, and so on). CFG.keys supplies the bindings.
- Cast resolution: cast_key (controls.lua ~425) refuses with noHero, noAbility or cooldown; a unit or point target arms a targeting state (or fires at once under quickcast); a no-target cast walks into reach and fires.
- Item casts: item_key (controls.lua ~460).
- Pad casts: PAD_CAST_SLOTS = [0, 1, 2, 3] in twin_stick.js. Witness: rust/crates/mod-host/tests/pad_cast_at.rs.

## One-handed mode (already partly built)

- Setting: controls.lua ONE_HAND_SETTING "onehand", toggled by the ui call one_hand. When on, every targeted cast and item cast goes through one_hand_fire (controls.lua ~415): it picks targeting.best_in_range and walks then fires; with no unit in range a unit cast is refused with noTarget (pad_cast_at.rs asserts this).
- Auto-attack: set_strike_on_move(hero, one_hand_on) (controls.lua ~526) lets a walking hero strike. The sim gate is rust/crates/sim/src/combat.rs ~129 (walking and strike_on_move == 0 means no strike). Witnesses: rust/crates/mod-host/tests/one_hand_strike_on_move.rs and strike_on_move_keeps_walking_through_the_swing.rs.
- Target choice: scenarios/moba/targeting.lua best_in_reach ranks reach candidates by class_order (with the aggro target and a class override), then nearest distance, then lowest id. It is deterministic. It has no random input, and no threat metric beyond the class order and aggro.
- Gap: the point-target and item-target one-hand paths have no witness of their own. Auto-attack acquisition outside an active cast is not witnessed as nearest-or-threat.

## Baseline measurements (step 2, 2026-11-30)

- The "rank 8 hero view lock measurements" named in the owner's item do not exist in this repo or in /workspace/tmp/oscraft/survey. This probe is the baseline.
- Probe: scripts/witness/controls-lag.mjs (live moba match, swiftshader, hero view lock engaged via #hero-lock aria-pressed, keyboard arrows through Input.dispatchKeyEvent, stick through a shimmed navigator.getGamepads). Lag = first animation frame where the local hero's position changes by more than 0.05 cells, minus the input time on the page clock. Run: /workspace/tmp/oscraft/controls/lag-run.txt; result JSON copied to docs/evidence/controls-lag-baseline.json.
- Twelve trials each, alternating direction:
  - arrow keys: p50 6.9 ms, p90 52.2 ms, mean 185.9 ms, min 5.2 ms, max 2076 ms (one stall); 12 of 12 moved.
  - stick: p50 48.1 ms, p90 55.7 ms, mean 30.1 ms, min 5.2 ms, max 55.9 ms; 12 of 12 moved.
- Floor: TICKS_PER_SECOND is 16 (scenarios/moba/attack_spells.lua and others), so a sim step is 62.5 ms. The hero moves only on a sim step, so an order lands in the next step, up to 62.5 ms later. A p90 under 50 ms cannot come from sim-side tuning alone. It needs the local hero drawn ahead of the sim (presentation prediction), which is a decision for the owner.
- Step 3 (presentation prediction, js/client/hero_predict.js, wired through shownUnits and driveLockedHero; the sim and its commands are unchanged). Live A/B in one match (docs/evidence/controls-lag-ab.json, prediction off then on, drawn positions):
  - stick: p50 6.2 -> 6.5 ms, p90 54.4 -> 16.0 ms.
  - arrows: p50 6.7 -> 6.1 ms, p90 44.8 -> 47.3 ms (under 50 in both arms; prediction did not change the arrow p90).
- Caveat: every rAF gap in the run was over 100 ms (345 gaps, max 1328 ms), so swiftshader renders at a few frames per second. These are not GPU numbers, and frame quantisation sets the floor for the measurement.
- The 2 s arrow stall (2025 ms) appeared in the first arm's first trial only. It did not recur in the second arm. Not root-caused; consistent with first-use work on the main thread.
- Also: the first attempt measured nothing (1 of 12 arrow, 0 of 12 stick moved) because driveLockedHero runs only while the hero view lock is engaged. The probe now engages the lock first.

## Plan (windows, each under 7 minutes, each pushed when green)

1. Sim witnesses: one-hand point and item casts; auto-attack target choice (nearest in class order, never random) for a walking and an idle hero.
2. Browser lag probe (swiftshader, moba pack, live match): synthetic gamepad stick and arrow keys via CDP; record time from input to the first frame the hero's drawn position changes. Baseline for the arrow keys first, then the stick.
3. Twin-stick walking tuning against the measured lag, then re-measure.
4. One-hand browser run: a stick hero with one-hand on fires at the best target without a second key press; record the per-cast fire latency.

## Decision (2026-12-02, owner, reversible): one-hand point casts with no foe in reach

- A one-hand point cast with no foe in reach fires at the aim point when the cast has one, otherwise along the hero's facing at the ability's cast range. It does not fire at the hero's own feet.
- Implementation: scenarios/moba/controls.lua one_hand_fire (facing_unit_vector, one_hand_point); cast_key and cast_at pass the aim through.
- Witness: rust/crates/mod-host/tests/one_hand_point_cast.rs (three tests: facing, aim point, foe in reach).
- Reversal: restore the previous one_hand_fire (the hero's own position as the point when no foe is in reach) and drop the facing and aim assertions in one_hand_point_cast.rs. The commit that introduced this is the one that adds this section.


## Step 4 result on the GPU (2026-12-04, window oscraft-onehand-gpu, tree 2e7cfdcf)

The lag probe now runs on the GPU Chrome when LAG_GPU=1 (no SwiftShader flags). Every arm moved the hero in 12 of 12 samples; the software-rendered run had shown zero motion because its frames stalled, not because the controls failed.

- one-hand off, arrow: p50 6.4 ms, mean 13.9 ms, p90 33.9 ms
- one-hand off, stick: p50 59.8 ms, mean 54.6 ms, p90 100.2 ms
- one-hand on, arrow: p50 67.9 ms, mean 80.2 ms, p90 126.2 ms
- one-hand on, stick: p50 127.9 ms, mean 111.0 ms, p90 135.8 ms
- frames over the window: 2841, 1073 over 50 ms, 267 over 100 ms, max 1254 ms

Reading: with one-hand off, arrows pan the camera at once, so motion appears within a frame. With one-hand on, arrows drive the hero through orders that the sim applies on its 16 Hz tick, so the first hero motion waits for a tick (62.5 ms) plus a frame. The one-hand arrow median (about 68 ms) is that bound. The two arms therefore measure different signals; the one-hand figure is not a regression. The frame stalls (1073 of 2841 frames over 50 ms) are a separate page-performance finding and remain open.
