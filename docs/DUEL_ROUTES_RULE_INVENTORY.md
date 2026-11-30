# duel-routes rule inventory (for the Bevy plugin skeleton)

Date: 2026-11-30. Source: scenarios/duel-routes/ (manifest.json, the mods list, and the .lua modules). This is the rule list the Bevy plugin follows (docs/OSCRAFT_ON_BEVY_PLUGINS.md section 4, item 1). It records what exists; it does not port anything.

## Data (loaded once; rules read it, never edit it)

- Object data: units.osd, units_extra.osd, abilities.osd, behaviours.osd, economy.osd, tuning.osd, map.osd, 0_names.osd (the list positions are the codes; the sim refuses a map whose lists differ).
- Attribute rules: attr_rules.txt (the rules text the sim parses).
- Map image: duel-routes.osdt (the packed image; its sha is in the frame witness).
- UI: ui.json (effects and panels; not read by the sim).

## Module order (manifest "mods", run in this order each tick)

1. clock.lua: on_tick. Day and night clock (TICKS_PER_SECOND 16; rule keys day_s, night_s).
2. harvest.lua: on_tick. Worker gather and deposit. Constants GATHER_TICKS 32, DEPOSIT_TICKS 8, ARRIVE_SLACK 32768, SCAN_BUDGET 64. Role and class from unit filters (survey, role_of, class_of); nearest resource and nearest base (dist2 on Q16.16); step() is the worker state machine (head, stop, arrived, gather_ticks).
3. economy_start.lua: on_tick. Opening state for each player at start (OPENING_GOLD 0, OPENING_GAS 0, OPENING_WORKERS 4, PATCHES_PER_BASE 8, GEYSERS_PER_BASE 2, PLAYERS 16). open_player and base_fields lay out the start.
4. production.lua: on_tick and on_action. Training and research queues. unit_info and research_info read the catalog; prereqs and is_done gate research; train_block and capacity_cap gate training; step_research, step_train, finish_train, cancel_train advance jobs; start_research and complete_research; seed runs once at start. on_action(name, args) takes the player's commands.
5. transport.lua: on_action. load_unit and unload_transport_at / unload_transport move cargo (SIZE_UNITS 1, 2, 4; ARRIVE_SLACK 32768). No on_tick.
6. unit_rules.lua: on_tick. Per-unit combat rules: armour scale (armour_scale, K from armour_per_point_q16), magic keep, damage keep (DAMAGE_REDUCTION 30), response keep (REDUCED_RESPONSE 1, IMMUNE_RESPONSE 2, REDUCED_PCT), speed bounds (SPEED_MAX, SPEED_MIN, SPEED_POINT, MELEE). Values come from game.rule keys.

## Hooks

- on_tick(state): clock, harvest, economy_start, production, unit_rules.
- on_action(name, args): production, transport.
- on_died, on_skill_up, on_cast_request: none in the duel.

## Natives the duel modules call (grouped)

- Reads: unit position, hp, player, alive, type; game.rule(key); game.ticks; resource amounts; research bits; unit filters for roles.
- Writes (each recorded as a replay command when mod-hosted, per item 8): set_hp, set_speed_bounds, set_armour_scale, set_damage_keep, set_magic_keep, set_response_keep, order and stop, load and unload, spawn, research and train jobs, set_resources.
- Determinism: all arithmetic is integer or Q16.16. The Bevy port must match the sim's rounding (tdiv, from_milli) exactly.

## What the Bevy port has to match

- The same module order, the same tick rate (the duel's clock is 16 Hz, TICKS_PER_SECOND 16; the Bevy doc's 64 Hz is the RTS and jayzee tick, so the duel port keeps 16 Hz), and the same state hash fields (see AGENTS.md on which sim fields are hashed and which queues are not).
- The oracle is scenarios/duel-routes/replays/duel-routes.hashes (state_hash 26db72911a8cef88 at tick 1280, after the beacon art decision in 0fe07af7).

## Open for the port

- Whether the Bevy port re-implements the sim core in Rust (the Lua rules are the spec) or calls oscraft's sim crate. The Bevy doc's D14 says the oracle is a state hash over f32 bit patterns, but oscraft's sim is fixed-point; the two cannot both hold. Decide before writing src/games/duel_routes.
