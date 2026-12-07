# Known gaps

## Hero-bearing moba recording (blocked, 2026-12-07)

Wanted: a moba recording with heroes drafted, abilities learned, items bought, and 1280 ticks, that replays to its end with every checkpoint matching. Bevy's hero and respawn work waits on it.

Status: the probe is rust/crates/web/tests/moba_probe.rs, test records_a_match_with_heroes_abilities_and_items. The lobby, draft, start and skill-up steps run; the test fails at the purchase, and the recording is not written.

Failing assertion (window oscraft-heroes-rec, tree 8286f587, heroes3/rerun, 451.85 s):
- moba_probe.rs:731:10 "a base is on the field". The probe looks for units of kind "base". The pack names the bases base_sentinel_tree (player 0) and base_scourge_throne (player 1). The hero's own base is base_scourge_throne, id 1, 24.8 units from the hero.
- Earlier windows (heroes2 tree 12ad11eb, heroes4 tree cf3273a3) reached the purchase and failed there: "the hero buys branches (gold 895 -> 895)" with empty buy feedback. Those windows walked the hero to a courier point, which is not the shop. The shop reach in scenarios/moba/bot_lib.lua is 1.5 tiles from the base.

Next step: match the base by kind prefix "base_" and the owner's side, walk the hero there, then rerun the window. The purchase may still fail; if it does, its feedback line (HEROBUY) is the next evidence.

Evidence: the logs under /workspace/tmp/oscraft/heroes2, heroes3, heroes4, heroes5 and heroes3/rerun (heroes-ticket.log in each).
