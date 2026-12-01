# Sim engine port map (for the Bevy ECS port)

Date: 2026-12-01. Scope: rust/crates/sim/src (13,108 lines, 52 files). This maps the fields each subsystem owns and what the state hash covers, before any subsystem is ported. The duel and production oracles (1281 hashes each) and the stress recording (scenarios/stress-routes) are the checks.

## What the hash covers

sim/src/hash.rs state_hash() reads, in order: cat_digest, cap, abil_on, fog, the pathing pool (paths), n, head, ticks, night, day_cycle, rng, the event log (log_tick/unit/kind/x/y), the spell tables, last_hit, bash_ready, the inventory and stash arrays, item_cd, inv_owner, the xp and unit-kill arrays, unit_credits, hitter_id and hitter_tick, the dests (waypoints), aggro, chase, expiry, order_memory, order_queue, groups, grid flags and tiles, props, item and block locks, counters, ground items, xp_rate, unit_scale, hold_fire, strike_on_move, turn_step and heading, the move-tree state, obstacles and tree_guard, grid heights, the unit arrays pos_x/pos_y, vel_x/vel_y, tgt_x/tgt_y, hp, hp_max, radius, speed, damage, armor, range_q, range_sq, period, cooldown, shield*, heavy_hit, sight_cells, player, alive, type_of, filter, response, flying, targets, kind, blocked, routed, order_kind, patrol, follow_target, amount, resource_a/b, abil_idx, abil_cd, abil_rank, energy, changed_at, the trigger flags, and winner.

Consequence: every subsystem writes state the hash reads, so a subsystem is checked by the hash only when the rest of the state is already exact. The native port therefore needs a hybrid stage (below).

## Subsystems and the fields they own

| Subsystem | Files (lines) | Fields owned (Sim) |
|---|---|---|
| Movement | movement.rs (681), point_move.rs (16), facing.rs (104), displace.rs (117) | pos_x, pos_y, vel_x, vel_y, tgt_x, tgt_y, heading, turn_step, order_kind, follow_target, patrol_x, patrol_y, hold_fire |
| Pathing | pathfinding.rs (502), astar.rs (128), waypoints.rs (125), obstacles.rs (278), grid (in arrays.rs) | paths (pool), dests, grid.flags, grid.tiles, grid.heights, obstacles, tree_guard, obstacle_cover, move_tree_half, move_tree_regrow |
| Combat | combat.rs (642), swing.rs (221), shields.rs (139), damage_by.rs (59) | hp, hp_max, damage, armor, range_q, range_sq, period, cooldown, shield*, heavy_hit, last_hit, hitter_id, hitter_tick, swing_*, kill_queue, killer, strike_target, strike_stamp, attack_order |
| Vision and fog | fog.rs (157), refresh.rs (27), sight_cells | sight_cells, fog flag, walk_probe |
| Attributes | attributes.rs (485), rules.rs (657) | armour_scale, speed_floor, speed_cap, miss_chance, magic_keep, damage_keep, response_keep, attributed, counters |
| Economy and items | inventory.rs (465), store.rs (367), ground.rs (137), carry.rs (29) | inv_*, stash_*, item_cd, item_lock_*, ground, ground_next, resource_a/b, amount |
| Spells and abilities | spell.rs (1642), buffs.rs (106), status.rs (164), healers.rs (100) | abil_*, energy, buff_*, aura_*, m_* (magic), block_until, spell tables |
| Aggro, orders, groups | aggro.rs (185), acquire.rs (67), order_queue.rs (150), order_memory.rs (62), spawn_groups.rs (129), behaviours.rs (124) | aggro, chase, order_queue, order_memory, groups, dests (shared with pathing), trig_* |
| Units and lifecycle | arrays.rs (1139), timed_life.rs (70), morph.rs (45), item_form.rs (41) | n, cap, head, player, alive, type_of, filter, response, flying, targets, kind, blocked, routed, expiry, changed_at, winner |
| Loader and catalog | loader.rs (1339), props.rs (29), filters.rs (4), limits.rs (15) | cat (read-only at runtime), props |
| Persistence and hash | persist.rs (840), hash.rs (355), modapi.rs (409), fx.rs (71), projectiles.rs (48) | not state (save/load and the hash read the others); fx and hits are transient |

## Hybrid stage (needed before the first subsystem can be checked)

A subsystem can only be checked by the hash if the rest of the sim runs unchanged. The mechanism: the sim's tick is split into the subsystem steps, each callable by name, so the Bevy movement step can run in place of the sim's movement step. The duel and production oracles then check native movement against the sim's other subsystems each tick, and the 1281 hashes stay green. The stress recording is checked the same way once movement is native.

Proposed first step: movement. Steps: (1) add Sim::tick_without(subsystem) in oscraft (a skip set; default empty, so the replays and hashes are unchanged) and a test that the empty skip set changes nothing; (2) port movement.rs, point_move.rs, facing.rs and displace.rs into Bevy as systems over the same fields in fixed point; (3) in bevy, run the sim with movement skipped and the native movement step after each tick; (4) the duel, production and stress hashes must match at every tick.

Pathing (pathfinding, astar, waypoints) is the second step, since movement reads it. Combat, vision and fog, attributes, and the hash follow, with the sim crate removed once nothing calls it.

## Kinematics bridge (the sim's surface for native steer, integrate and face_move)

rust/crates/sim/src/kin_api.rs: KinView, from Sim::kin(). Native kinematic functions receive a KinView (through the per-function seams KinematicSeams in arrays.rs). The surface is the complete list of reads, writes and sim-side helpers those functions use. It shrinks as the helpers move native.

- Unit reads: pos, vel, tgt, radius, is_flying, is_blocked, order_kind, attack_order, dest_id, heading, turn_step.
- Unit writes: set_pos, set_vel, set_tgt, set_blocked, set_order_kind.
- Grid: grid_size, walkable (cell coordinates).
- Flow field: cur_field, field_dir (pathing: moves to the pathing step).
- Sim-side helpers (move native in the pathing and combat steps): effective_speed (status and spell state, combat step), rooted (status), separation (spatial buckets, combat step), friendly_footprint_at (spatial buckets), clearance_kept (grid), cell_has_room (cell occupancy).
- Refusal and turning: refuse_cell_full (refusal log), turn_toward (heading state, combat step).
- Pure: bearing_of (facing angle), isqrt64, cell_of.

Witness: the replay crate's tests, the duel and production mod oracles and the stress recording are unchanged with the view present (no behaviour change).
