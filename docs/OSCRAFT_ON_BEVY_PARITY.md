# Oscraft on Bevy: capability parity

The capability ledger and the owner's decisions for the move to bevy. Rows and D1 to D12 are as generated at `d8e0e3a0`; paths under docs/ and rust/ named below are in history. The generator was removed with the old build, so edit this file by hand.

Plan: `specs/oscraft-on-bevy.md`. Stage S0 is this file: every capability row has a Bevy target, and S1 to S6 carry them.

## Stages

| stage | meaning | rows |
|---|---|---|
| S1 | Sim inside Bevy FixedUpdate | 96 |
| S2 | Headless server and two clients | 1 |
| S3 | Bevy client renderer and HUD | 3 |
| S4 | Lua mods on the Bevy host | 12 |
| S5 | RTS real-time optimization | 0 |
| S6 | Cutover | 0 |
| owner-gap | decided by the owner; no stage yet | 5 |

## Capability rows

| id | capability | oscraft status | Bevy target | stage | Bevy status |
|---|---|---|---|---|---|
| CAP-MAP-1 | Load a map grid and its walkability from map data | implemented | Sim map, terrain and fog in Bevy FixedUpdate (rust/crates/sim) | S1 | planned |
| CAP-MAP-2 | Report walkability of a cell and find the nearest walkable cell | implemented | Sim map, terrain and fog in Bevy FixedUpdate (rust/crates/sim) | S1 | planned |
| CAP-MAP-3 | Block or open a terrain cell at runtime, from the sim or the mod API (`game.edit_terrain`) | claimed | Sim map, terrain and fog in Bevy FixedUpdate (rust/crates/sim) | S1 | planned |
| CAP-MAP-4 | Clamp positions to map bounds | implemented | Sim map, terrain and fog in Bevy FixedUpdate (rust/crates/sim) | S1 | planned |
| CAP-MAP-5 | Define one start position per player in map data | claimed | Sim map, terrain and fog in Bevy FixedUpdate (rust/crates/sim) | S1 | planned |
| CAP-MAP-6 | Place neutral objects that belong to no player | claimed | Sim map, terrain and fog in Bevy FixedUpdate (rust/crates/sim) | S1 | planned |
| CAP-MAP-7 | Reveal cells within each unit's sight radius and hide cells outside friendly sight | claimed | Sim map, terrain and fog in Bevy FixedUpdate (rust/crates/sim) | S1 | planned |
| CAP-MAP-8 | Grant sight over elevated cells and deny sight from lower ground | claimed | Sim map, terrain and fog in Bevy FixedUpdate (rust/crates/sim) | S1 | planned |
| CAP-MAP-9 | Remember a seen enemy unit at its last known position until it is seen again | claimed | Sim map, terrain and fog in Bevy FixedUpdate (rust/crates/sim) | S1 | planned |
| CAP-MAP-10 | Author custom terrain tiles in an editor: the mod API sets and reads tile ids (`game.set_tile`, `game.tile`); prop placement is map data | partial | Terrain editor tool: no Bevy stage in the spec | owner-gap | owner-held |
| CAP-MAP-11 | Place neutral objects and start positions by a map author through map data | claimed | Sim map, terrain and fog in Bevy FixedUpdate (rust/crates/sim) | S1 | planned |
| CAP-UNIT-1 | Spawn a unit of a catalog kind for a player at fixed-point coordinates | implemented | Sim unit catalog, transport and air rules (rust/crates/sim) | S1 | planned |
| CAP-UNIT-2 | Read a unit's position, hp, owner and alive state | implemented | Sim unit catalog, transport and air rules (rust/crates/sim) | S1 | planned |
| CAP-UNIT-3 | Load a unit catalog with per-kind stats | implemented | Sim unit catalog, transport and air rules (rust/crates/sim) | S1 | planned |
| CAP-UNIT-4 | Classify units as worker, structure, air or projectile | implemented | Sim unit catalog, transport and air rules (rust/crates/sim) | S1 | planned |
| CAP-UNIT-5 | Let air units cross terrain that ground units cannot cross | claimed | Sim unit catalog, transport and air rules (rust/crates/sim) | S1 | planned |
| CAP-UNIT-6 | Refuse ground-only weapons against air targets | claimed | Sim unit catalog, transport and air rules (rust/crates/sim) | S1 | planned |
| CAP-UNIT-7 | Load ground units into a transport up to a size-based capacity and unload them | claimed | Sim unit catalog, transport and air rules (rust/crates/sim) | S1 | planned |
| CAP-UNIT-8 | Unload loaded units at a chosen point, including behind enemy lines | claimed | Sim unit catalog, transport and air rules (rust/crates/sim) | S1 | planned |
| CAP-ABIL-1 | Cast an ability gated by cooldown and energy | implemented | Sim ability casting, effects and refusals (rust/crates/sim) | S1 | planned |
| CAP-ABIL-2 | Check target filter, range and move range on a cast | implemented | Sim ability casting, effects and refusals (rust/crates/sim) | S1 | planned |
| CAP-ABIL-3 | Apply an effect list: damage, heal, move, spawn, buff, order, remove behaviour, shield bonus, vital fraction, create healer, calldown | implemented | Sim ability casting, effects and refusals (rust/crates/sim) | S1 | planned |
| CAP-ABIL-4 | Refuse an effect kind with no implementation under a named refusal | implemented | Sim ability casting, effects and refusals (rust/crates/sim) | S1 | planned |
| CAP-ABIL-5 | Hold the caster through a channelled ability and end it early when interrupted | claimed | Sim ability casting, effects and refusals (rust/crates/sim) | S1 | planned |
| CAP-ABIL-6 | Author custom abilities in a graphical editor: the mod API lists the catalogue (`game.list_abilities`) and defines abilities (`game.ability`); the graphical editor is the page's editor.html | partial | Ability editor tool: no Bevy stage in the spec | owner-gap | owner-held |
| CAP-BEH-1 | Apply a timed buff to a unit and count it down each tick | implemented | Sim behaviours, buffs and upgrades (rust/crates/sim) | S1 | planned |
| CAP-BEH-2 | Clear a buff from a unit | implemented | Sim behaviours, buffs and upgrades (rust/crates/sim) | S1 | planned |
| CAP-BEH-3 | Remove a behaviour from a unit through an effect | implemented | Sim behaviours, buffs and upgrades (rust/crates/sim) | S1 | planned |
| CAP-BEH-4 | Declare behaviours with a trigger (idle, attacked, spawned, ability_ready) in data | implemented | Sim behaviours, buffs and upgrades (rust/crates/sim) | S1 | planned |
| CAP-BEH-5 | Fire behaviour triggers during the tick | implemented | Sim behaviours, buffs and upgrades (rust/crates/sim) | S1 | planned |
| CAP-BEH-6 | Raise a class-wide stat in levels, with each level costing more than the last | claimed | Sim behaviours, buffs and upgrades (rust/crates/sim) | S1 | planned |
| CAP-BEH-7 | Stack upgrade levels separately for each unit class | claimed | Sim behaviours, buffs and upgrades (rust/crates/sim) | S1 | planned |
| CAP-BEH-8 | Apply upgrades to units already on the field, not only to new units | claimed | Sim behaviours, buffs and upgrades (rust/crates/sim) | S1 | planned |
| CAP-BEH-9 | Apply a stated stacking rule to buffs of the same kind | claimed | Sim behaviours, buffs and upgrades (rust/crates/sim) | S1 | planned |
| CAP-ORD-2 | Issue a move order to a set of units | implemented | Sim orders, movement and flow fields (rust/crates/sim) | S1 | planned |
| CAP-ORD-3 | Steer and integrate unit movement each tick | implemented | Sim orders, movement and flow fields (rust/crates/sim) | S1 | planned |
| CAP-ORD-4 | Path to a goal with shared flow fields | implemented | Sim orders, movement and flow fields (rust/crates/sim) | S1 | planned |
| CAP-ORD-5 | Stop, attack-move, patrol and hold orders | implemented | Sim orders, movement and flow fields (rust/crates/sim) | S1 | planned |
| CAP-ORD-7 | Push colliding units apart instead of letting them overlap | claimed | Sim orders, movement and flow fields (rust/crates/sim) | S1 | planned |
| CAP-ORD-8 | Limit how many units pass narrow or blocked cells at once | claimed | Sim orders, movement and flow fields (rust/crates/sim) | S1 | planned |
| CAP-PROD-1 | Produce a unit from a building over time | implemented | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-2 | Gather resource_a and resource_b through harvest steps | implemented | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-3 | Deduct production costs before starting a unit | implemented | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-4 | Cancel a queued unit with refund | implemented | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-5 | Scale patch income with workers up to a saturation count | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-6 | Gate gas harvesting on an extractor building with a per-geyser saturation count | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-7 | Set a fixed opening resource amount and opening worker count per start | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-8 | Set a fixed mineral patch and geyser count per base from map data | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-9 | Charge a fixed capacity per unit and refuse production past the capacity cap | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-10 | Raise the capacity cap with providers, bounded by a per-race maximum | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-11 | Reserve capacity when production is queued and release it on cancel | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-12 | Move a newly finished unit to the building's rally point | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-13 | Require prerequisite buildings or research before a unit, building or upgrade can be made | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-14 | Run one research at a time per building for a fixed time at a resource cost | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-PROD-15 | Apply completed research to every matching unit at once | claimed | Sim production, economy and capacity (rust/crates/sim) | S1 | planned |
| CAP-CMB-1 | Single-target attack with damage and cooldown | implemented | Sim combat, projectiles and healing (rust/crates/sim) | S1 | planned |
| CAP-CMB-2 | Area damage around a point | implemented | Sim combat, projectiles and healing (rust/crates/sim) | S1 | planned |
| CAP-CMB-3 | Ranged damage through launched and ticked projectiles | implemented | Sim combat, projectiles and healing (rust/crates/sim) | S1 | planned |
| CAP-CMB-4 | Heal units over time through healers | implemented | Sim combat, projectiles and healing (rust/crates/sim) | S1 | planned |
| CAP-CMB-5 | Scale final damage by weapon damage type and target size category | claimed | Sim combat, projectiles and healing (rust/crates/sim) | S1 | planned |
| CAP-CMB-6 | Hold attacks to weapon range and move the unit into range first | claimed | Sim combat, projectiles and healing (rust/crates/sim) | S1 | planned |
| CAP-CMB-7 | Apply a fixed miss chance to ranged attacks on high ground or under cover | claimed | Sim combat, projectiles and healing (rust/crates/sim) | S1 | planned |
| CAP-CMB-8 | Block enemy targeting of cloaked and burrowed units unless a detector covers them | claimed | Sim combat, projectiles and healing (rust/crates/sim) | S1 | planned |
| CAP-SHLD-1 | Absorb incoming damage with shields | implemented | Sim shields, armour and regeneration (rust/crates/sim) | S1 | planned |
| CAP-SHLD-2 | Grant a shield bonus of p0 whole hit points through an effect; p1 above 0 removes what is left of the bonus after p1 ticks; p2 above 0 refuses an attributed target the bonus for p2 ticks after its last grant | implemented | Sim shields, armour and regeneration (rust/crates/sim) | S1 | planned |
| CAP-SHLD-3 | Reduce incoming damage with armour | implemented | Sim shields, armour and regeneration (rust/crates/sim) | S1 | planned |
| CAP-SHLD-4 | Apply a vital-fraction effect | implemented | Sim shields, armour and regeneration (rust/crates/sim) | S1 | planned |
| CAP-SHLD-5 | Regenerate shields after a delay in which the unit takes no damage | claimed | Sim shields, armour and regeneration (rust/crates/sim) | S1 | planned |
| CAP-SHLD-6 | Regenerate hit points over time for unit classes that declare it | claimed | Sim shields, armour and regeneration (rust/crates/sim) | S1 | planned |
| CAP-PLR-1 | Own units by player index (16 players) | implemented | Sim players and alliances (rust/crates/sim) | S1 | planned |
| CAP-PLR-2 | Report per-player unit presence and resources | implemented | Sim players and alliances (rust/crates/sim) | S1 | planned |
| CAP-PLR-3 | Alliances and team-based target filtering | implemented | Sim players and alliances (rust/crates/sim) | S1 | planned |
| CAP-EVT-1 | Define rectangular regions on the map | implemented | Sim regions, trigger zones and event queue (rust/crates/sim) | S1 | planned |
| CAP-EVT-2 | Fire trigger zones on unit enter and leave | implemented | Sim regions, trigger zones and event queue (rust/crates/sim) | S1 | planned |
| CAP-EVT-3 | Deliver game events (spawned, attacked, died) to scripts | implemented | Event delivery to scripts through the mod host | S4 | planned |
| CAP-EVT-4 | Author custom triggers and events in a graphical editor: the mod API lists the events (`game.list_events`) and registers triggers (`game.trigger`) | partial | Trigger and event editor tool: no Bevy stage in the spec | owner-gap | owner-held |
| CAP-TIME-1 | Advance the sim at a fixed tick rate | implemented | Sim tick clock, cooldowns and timers in Bevy FixedUpdate | S1 | planned |
| CAP-TIME-2 | Per-unit cooldowns and timers | implemented | Sim tick clock, cooldowns and timers in Bevy FixedUpdate | S1 | planned |
| CAP-TIME-3 | Named delayed actions scheduled by mods | implemented | Named delayed actions scheduled by mods through the mod host (timers stay in the sim) | S4 | planned |
| CAP-LUA-1 | Load a mod file into a fresh environment and bind on_tick | implemented | piccolo mod host linked into the Bevy server and client (oscraft mod-host) | S4 | planned |
| CAP-LUA-2 | Reload the mod when its file changes | implemented | piccolo mod host linked into the Bevy server and client (oscraft mod-host) | S4 | planned |
| CAP-LUA-3 | Keep a state table across ticks | implemented | piccolo mod host linked into the Bevy server and client (oscraft mod-host) | S4 | planned |
| CAP-LUA-4 | Report script errors with path and line | implemented | piccolo mod host linked into the Bevy server and client (oscraft mod-host) | S4 | planned |
| CAP-LUA-5 | Host functions spawn_unit and get_unit_count | implemented | piccolo mod host linked into the Bevy server and client (oscraft mod-host) | S4 | planned |
| CAP-LUA-6 | Host functions for orders, damage, buffs and queries | implemented | piccolo mod host linked into the Bevy server and client (oscraft mod-host) | S4 | planned |
| CAP-LUA-7 | Instruction and memory limits for mod scripts | implemented | piccolo mod host linked into the Bevy server and client (oscraft mod-host) | S4 | planned |
| CAP-DET-1 | Fixed-point (Q16.16) arithmetic for sim math | implemented | Sim fixed-point math and FNV-1a state hash, compared with native hashes | S1 | planned |
| CAP-DET-2 | FNV-1a state hash over sim state | implemented | Sim fixed-point math and FNV-1a state hash, compared with native hashes | S1 | planned |
| CAP-DET-3 | Identical mod and state reproduce identical hashes across runs | implemented | Sim fixed-point math and FNV-1a state hash, compared with native hashes | S1 | planned |
| CAP-DET-4 | Record every accepted order with its tick so a match can be replayed | claimed | Sim records every accepted order with its tick in the replay writer | S1 | planned |
| CAP-DET-5 | Play a replay at a chosen speed, paused, or seeked | claimed | Sim replay playback at speed, paused or seeked; controls in the Bevy client | S1 | planned |
| CAP-DET-6 | Advance lockstep clients by exchanging per-tick inputs and comparing state hashes | claimed | Per-tick state-hash comparison over Lightyear replaces lockstep input exchange (D4) | S2 | planned |
| CAP-GROUND-1 | Place, drop from a unit slot, pick up, remove and re-count items lying on the ground, kept in the state hash and the save | claimed | Sim ground items and item owners (rust/crates/sim) | S1 | planned |
| CAP-GROUND-2 | Set the charges of an item held in an inventory slot | claimed | Sim ground items and item owners (rust/crates/sim) | S1 | planned |
| CAP-GROUND-3 | Swap the item held in an inventory slot for another kind in place, keeping the slot and its cooldown | claimed | Sim ground items and item owners (rust/crates/sim) | S1 | planned |
| CAP-GROUND-4 | Per-item owner: an item slot records a player that follows the item through a replacement or a move and clears with the item; an unowned item reports its holder's player | claimed | Sim ground items and item owners (rust/crates/sim) | S1 | planned |
| CAP-ITEMUSE-1 | Use an inventory item on a unit or a prop as an order the pack answers: the host validates holder, slot and target and calls the pack's on_item_use(unit, slot, item, kind, target, state); works for items with no ability of their own | claimed | Sim item use orders validated by the host (rust/crates/sim) | S1 | planned |
| CAP-ITEM-1 | Item use that turns the used slot into another item (toggle, use-count chain, empty copy after the last charge) without a script: effect kind `item_form`, with the slot and its cooldown kept | claimed | Sim item effects and charges (rust/crates/sim) | S1 | planned |
| CAP-ITEM-2 | Item stat `spell_block`: the holder absorbs one unit-targeted enemy cast (costs paid, no effect), logged for `game.take_blocks`; item stat `true_strike`: the holder's attacks ignore evasion; item flag no_drop | claimed | Sim item effects and charges (rust/crates/sim) | S1 | planned |
| CAP-GROUND-5 | Ground item owner: a dropped item carries the owner of its slot and the unit that picks it up gets that owner, in the state hash and the save | claimed | Sim ground items and item owners (rust/crates/sim) | S1 | planned |
| CAP-TREE-1 | Destructible trees and temporary blockers: a TREE cell bit tested beside BLOCKED, per-obstacle alive flag and regrow or expiry tick in the state hash and the save, hero guard on regrow, queries by circle | claimed | Sim destructible trees and temporary blockers (rust/crates/sim) | S1 | planned |
| CAP-GROUP-1 | Respawn a dead spawn-group member as another unit kind, and make a spawned unit a spawn-group member homed where it stands | claimed | Sim spawn groups and facing (rust/crates/sim) | S1 | planned |
| CAP-GROUP-2 | A spawned neutral and a respawning spawn-group member take a facing (degrees): spawn_neutral's fourth argument, cmd_respawn_as's third, kept for later lives | claimed | Sim spawn groups and facing (rust/crates/sim) | S1 | planned |
| CAP-FACE-1 | Unit heading and turn rate: turn toward travel, turn to face a strike target before the swing starts; heading and step in the state hash and the save | claimed | Sim unit heading and turn rate (rust/crates/sim) | S1 | planned |
| CAP-LUA-8 | Deterministic random numbers from the sim generator, and string and table helpers for pack Lua | claimed | piccolo mod host linked into the Bevy server and client (oscraft mod-host) | S4 | planned |
| CAP-HOLD-1 | Hold-fire flag: a unit that holds fire strikes nothing even when the pack commands a target; flag in the state hash and the save | claimed | Sim hold-fire flag (rust/crates/sim) | S1 | planned |
| CAP-PRES-5 | Camera distance without a point, camera rotation lock | claimed | Camera distance and rotation lock in the Bevy client | S3 | planned |
| CAP-QUERY-1 | Player controller (bot or human) and placed prop queries for packs | claimed | Pack queries exposed through the mod host | S4 | planned |
| CAP-PERS-1 | Read a map data image and check its version | implemented | Sim map data image and save and load (rust/crates/sim, rust/crates/data) | S1 | planned |
| CAP-PERS-2 | Write map data to a versioned image | implemented | Sim map data image and save and load (rust/crates/sim, rust/crates/data) | S1 | planned |
| CAP-PERS-3 | Save and load live sim state | implemented | Sim map data image and save and load (rust/crates/sim, rust/crates/data) | S1 | planned |
| CAP-PERS-4 | Continue a loaded save with the same state hashes as uninterrupted play | claimed | Sim map data image and save and load (rust/crates/sim, rust/crates/data) | S1 | planned |
| CAP-PERS-5 | Ship mods as versioned packages that the host checks before loading | claimed | Versioned mod packages checked by the mod host before loading | S4 | planned |
| CAP-PRES-1 | Camera control | unsupported-headless | Bevy 3D camera control in the client | S3 | planned |
| CAP-PRES-2 | Sound playback | unsupported-headless | Sound playback in the Bevy client: no stage in the spec | owner-gap | owner-held |
| CAP-PRES-3 | UI panels and dialogs | unsupported-headless | Bevy UI panels and dialogs in the client | S3 | planned |
| CAP-PRES-4 | Chat messages | unsupported-headless | Chat messages: no Bevy stage in the spec | owner-gap | owner-held |

## Games

| scenario | Bevy target | stage |
|---|---|---|
| duel-routes | Headless Bevy sim replays duel-routes to the native hashes (S1 witness) | S1 |
| moba | 5v5 MOBA plays end to end on the Bevy server and client | S6 |
| bota | bota plays end to end on the Bevy server and client | S6 |

## Decisions and reasons

- D1: Oscraft's Rust sim crate runs inside Bevy FixedUpdate as the one authority; Avian physics is not used for RTS units and stays for the planet and character scenes. Reason: The sim already owns fixed-point math and the state hash (CAP-DET-1, CAP-DET-2); physics would add a second source of truth for unit positions and break the hash.
- D2: RTS mode ticks at 16 Hz (oscraft SIM_TICKS_PER_SECOND); Bevy's 64 Hz stays for scenes that are not RTS. Reason: 16 Hz is the rate oscraft's orders, deltas and hashes are tuned to; 64 Hz would quadruple per-client bytes. The 60 and 64 Hz discrepancy between AGENTS.md and src/protocol.rs is settled by this choice and resolved in S2.
- D3: A headless Bevy server is the authority and replaces the browser host and its WebRTC data channels. Reason: Host-authoritative orders need one place that decides which units obey (docs/HOST.md); a browser tab that hosts ends the match when it closes.
- D4: Desync detection by per-tick state-hash comparison replaces lockstep input exchange (CAP-DET-6). Reason: Lockstep stalls every client on the slowest peer and cannot admit spectators or late joiners (docs/HOST.md, MAX_PLAYERS 10 with spectators); CAP-DET-6 has no gate today, and the hash comparison keeps the desync check that the lockstep claim was for.
- D5: Native clients use Lightyear over UDP; browser clients use WebTransport with WebSocket as the fallback. Reason: Lightyear is already the Bevy networking layer (Cargo.toml:14); WebTransport is the browser path nearest to UDP, and WebSocket covers browsers without it.
- D6: Nostr stays optional room discovery (kind 30078, announced every 15 s, expired at 45 s); game data does not travel over it. Reason: Discovery needs a public directory; relays are a poor data path for 16 Hz state and would expose match traffic to them.
- D7: Bevy 3D renders the client and HUD, and the browser build enables webgl2 next to webgpu. Reason: oscraft's browser path is WebGL2 today; a WebGPU-only build would drop browsers that do not have WebGPU.
- D8: The piccolo mod host is linked into the Bevy server and client with every script API unchanged. Reason: Every game function is kept (owner rule 2026-11-25), and piccolo is pure Rust, so it runs natively and in wasm without a second VM.
- D9: oscraft-replay 3 files stay readable and must replay to the same hashes in Bevy. Reason: The recorded replays are the regression oracle that the cutover in S6 is judged against.
- D10: Fog-filtered sends, delta snapshots and command batching are S5 transport work; the sim does not change to support them. Reason: A sim change would move the hash baseline that S1 and S2 are measured against.
- D11: The editor rows (CAP-MAP-10, CAP-ABIL-6, CAP-EVT-4) and the sound and chat rows (CAP-PRES-2, CAP-PRES-4) are owner-decided gaps, not planned stages. Reason: The spec names no stage for editors, audio or chat; giving them a stage would be a scope decision the owner has not made.
- D12: The second CAP-LUA-1 row (deterministic random numbers and string helpers) is renamed CAP-LUA-8. Reason: The parity ledger needs unique ids; the first CAP-LUA-1 is the row GAMEPLAY_PARITY cites (GP-MOD-6).

## Architecture decisions (owner direction 2026-11-30)

Labels as given in specs/oscraft-on-bevy.md. The ledger's own D11 and D12 above are different decisions that share these numbers; the owner should confirm the labels.

- D11: each game is a native Bevy plugin. Lua rules become ECS systems on FixedUpdate; .osd and .tsv stay data. Reason: the spec's decided architecture (oscraft-on-bevy.md, first paragraph).
- D12: authoritative state keeps oscraft's integer and Q16.16 fixed point at 16 Hz with the same state hash. Avian and f32 are used only for presentation and quantised collision queries. Reason: the same spec paragraph.
- D13: networking is wireweave (browser-page host, binary data channels, Nostr room discovery). Lightyear, UDP and WebTransport are dropped. Reason: the same spec paragraph; specs/bevy-extra-gaps.md cites D13 for dropping Lightyear.
- D14: recorded oscraft replays must hash-match per game before any oscraft code is removed. Reason: the same spec paragraph. Met for moba, bota, duel-routes, and the S1 duel, production and stress packs on bevy 7ddb921 (7f3198d).
- D15: not recorded. The spec says D1 to D15 are recorded, but its text does not state D15. The owner must supply it.
