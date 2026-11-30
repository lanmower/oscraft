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

## Baseline measurements

- The "rank 8 hero view lock measurements" named in the owner's item do not exist in this repo or in /workspace/tmp/oscraft/survey. No input-to-motion lag figure has been recorded. The baseline will be measured as part of the browser step below.

## Plan (windows, each under 7 minutes, each pushed when green)

1. Sim witnesses: one-hand point and item casts; auto-attack target choice (nearest in class order, never random) for a walking and an idle hero.
2. Browser lag probe (swiftshader, moba pack, live match): synthetic gamepad stick and arrow keys via CDP; record time from input to the first frame the hero's drawn position changes. Baseline for the arrow keys first, then the stick.
3. Twin-stick walking tuning against the measured lag, then re-measure.
4. One-hand browser run: a stick hero with one-hand on fires at the best target without a second key press; record the per-cast fire latency.
