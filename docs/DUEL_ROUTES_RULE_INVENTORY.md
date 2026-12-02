# duel-routes rule inventory (for the Bevy plugin)

Source: scenarios/duel-routes/ (manifest.json "mods" and the six .lua modules), read 2026-12-02. This records what the rules do and what they touch. It does not port anything. Corrects the 2026-11-30 version: the writes list named set_hp, which no module calls, and omitted most of the natives.

## Data the rules read (loaded once, never edited)

- Object data: units.osd, units_extra.osd, abilities.osd, behaviours.osd, economy.osd, tuning.osd, map.osd, 0_names.osd. Read through game.unit_info, game.unit_kinds, game.research_info, game.econ, game.capacity_limits, game.prereqs, game.seat_start, game.map_size, game.walkable.
- Attribute rules: attr_rules.txt, read through game.rule. Keys read: day_s, night_s, armour_per_point_q16, move_speed_max, move_speed_min, speed_point_q16, melee_range_q16, reduced_response_pct. A missing key fails the module load (assert in clock.lua and unit_rules.lua).
- Economy keys read through game.econ: workers_per_extractor, workers_per_mineral, gas_per_trip.
- Unit info fields read: worker, product, structure, name, capacity, capacity_provided, cost, gas, build_ticks, radius_q16, rally_x_q16, rally_y_q16, size, transport, flying, resource (1 mineral, 2 geyser).
- Research info fields read: building, cost, gas, time, to_new. Prerequisites: game.prereqs(name, kind) returns entries {kind, name}.
- UI (ui.json) is not read by the rules.
- Map image: duel-routes.osdt (its checksum is in the frame witness).

## Tick and order

- Tick rate: 16 per second (TICKS_PER_SECOND in clock.lua). The duel keeps 16 Hz.
- Hooks run in manifest order each tick: clock, harvest, economy_start, production, transport, unit_rules. transport.lua has no on_tick; the others run on_tick in that order.
- on_action(name, args) runs in module order for every action: production (cancel_train, resume_train, research), then transport (load, unload). Each module handles only its own names, so the two definitions do not conflict. The host collects every module that defines on_action (piccolo_host.rs live_hooks).
- production.lua registers game.trigger("on_spawned"): each new unit is registered as a producer if it has a product, and completed research with to_new is applied to it.
- Not used by the duel: on_died, on_skill_up, on_cast_request.
- Commands issued from on_tick or on_action take effect on the next step (AGENTS.md step order).

## Rules, module by module

1. clock.lua (on_tick). Day and night from the rule keys: phase = time mod (day + night), set_clock(is_day, phase, day, night). The clock is a value the rules set; no other module reads it.

2. harvest.lua (on_tick). Worker state machine per worker unit: SEEK (0), GATHER (1), RETURN (2), DEPOSIT (3).
   - Constants: GATHER_TICKS 32, DEPOSIT_TICKS 8, ARRIVE_SLACK 32768, SCAN_BUDGET 64 (searches per tick), PLAYERS 16.
   - State per worker: target, timer, carry, gas flag, last ordered point (dx, dy). Kept in trips, rebuilt each tick from the live worker list.
   - survey() reads every unit once: workers, resources (mineral and geyser with amount > 0), bases per player, structures per player (position and radius).
   - Role and class come from unit kind info (role_of caches per kind; a producer whose product is a worker and is a structure is a base).
   - SEEK: nearest usable resource (a geyser is usable only inside a structure's reach). GATHER: when the timer runs out, take_amount from the resource (gas: econ gas_per_trip; mineral: unit_harvest), remove the resource when empty (cmd_remove). RETURN: nearest live base of the player. DEPOSIT: cmd_add_gold or cmd_add_gas for players below 16.
   - Crowding: gather time scales with other workers on the same resource (gather_ticks, saturation from econ).
   - Movement is order_unit to a point, re-issued only when the point changes (head) and stopped on arrival (stop).

3. economy_start.lua (on_tick). Runs once (started flag). For each seat with a start point: set_resources (OPENING_GOLD 0, OPENING_GAS 0 added), spawn OPENING_WORKERS 4 workers at the start, spawn 8 patches and 2 geysers as neutrals at fixed offsets (ONE = 65536 per cell).

4. production.lua (on_tick, on_action, on_spawned trigger). Training and research.
   - Caches: unit and research info, prerequisites, econ limits (capacity_limits, once).
   - Watch list: buildings that have a product or running research (register on spawn; dropped when they have neither).
   - train_block returns the reason a training order is refused: NoTrain, CannotAfford (gold or gas short), Prerequisite (a unit kind the player has, or a research bit), CapacityBlocked (used + capacity > min(base + provided, max)).
   - Snapshot per player per tick: unit kinds owned, used and provided capacity, plus capacity of jobs in progress.
   - step_train: when a training job is idle and affordable, pay cost and gas, start build_ticks (at least 1). On completion, spawn the unit beside the building and order it to the rally point if one is set (finish_train: the map width clamps x).
   - Research: start_research checks building kind, not already done, not busy, prerequisites, cost. On completion (step_research), set_research_bit, record the order, apply_research to every unit of the player.
   - cancel_train refunds cost and gas and holds the building (held); resume_train releases the hold.
   - seed() registers every existing unit once.
   - Natives: resources, add_resources, spawn, cmd_order, set_research_bit, research_bit, apply_research, capacity_limits, map_size, alive, unit_kind, unit_position.

5. transport.lua (on_action; no on_tick). Cargo.
   - load_unit(transport, unit): refused when the transport has no capacity, the unit flies, the owners differ, or the unit is not within reach. Capacity: sizes 1, 2, 4 (SIZE_UNITS) summed. Hides the unit (hide_unit) and records it in cargo.
   - unload_transport_at(transport, x, y): clamps the point to the map, refuses a non-flying cargo onto an unwalkable point, unhides each unit at the point (unhide_unit), clears the cargo, returns the count. unload_transport unloads at the transport's own position.
   - Natives: alive, unit_player, unit_position, unit_kind, unit_info, hide_unit, unhide_unit, walkable, map_size.

6. unit_rules.lua (on_tick). Runs last. Per living unit, every tick:
   - set_armour_scale(armour_scale(armour_of)); armour_scale uses K = armour_per_point_q16.
   - set_magic_keep(100 - magic base, reduced by the magic-resist stat 11).
   - set_damage_keep(100 - clamp(stat 30, -100, 100)).
   - set_response_keep: immune response gives 0, reduced response gives reduced_response_pct, otherwise 100.
   - set_speed_bounds(floor, cap): floor = min(move_speed_min * speed_point, own speed); cap = max(move_speed_max * speed_point, type speed). An own speed of 0 gives 0 and MAX.
   - set_miss_chance(0 if weapon range <= melee_range_q16, else unit_miss_chance).
   - tdiv (truncating division) and from_milli (milli to Q16.16) define the rounding; the port must match them.

## Natives the duel rules call

- Reads: time, ticks, rule, econ, capacity_limits, unit_info, unit_kind, unit_kinds, unit_radius, unit_speed, unit_amount, unit_harvest, unit_class, unit_miss_chance, unit_alive, unit_player, unit_position, units, alive, is_structure, resources, research_bit, research_info, prereqs, seat_start, map_size, walkable, weapon, armour_of, magic_base, stat_value, response_of, type_speed, take_amount (reads and removes).
- Writes (each is a replay command when mod-hosted, per the record work in oscraft's queue, item 8): set_clock, set_resources, add_resources, set_research_bit, apply_research, spawn, spawn_neutral, cmd_order, order_unit, cmd_remove, cmd_add_gold, cmd_add_gas, hide_unit, unhide_unit, set_armour_scale, set_magic_keep, set_damage_keep, set_response_keep, set_speed_bounds, set_miss_chance, take_amount.

## State and arithmetic

- Every rule keeps its state in module-local tables (above). Those tables are not in the sim's hash; the sim's state is what the natives write.
- Integers and Q16.16 only. No floats in the rules.

## Resolved and open

- Resolved: the state is fixed-point. The 2026-11-30 version called the oracle an f32 hash, which conflicts with D15 in docs/OSCRAFT_ON_BEVY_PLUGINS.md (authoritative state is fixed-point).
- Open: whether the port re-implements the sim core (bevy's native engine is already a fixed-point port of it, see docs/ENGINE_PORT_PLAN.md) or calls the sim crate. The duel plugin should use the same engine path as the native witness.
- Open: the hash fields. The rules write sim state; the field list and order are oscraft's sim hash (rust/crates/sim/src/hash.rs), which the plugin has to reproduce.
