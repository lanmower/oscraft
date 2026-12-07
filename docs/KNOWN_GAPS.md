# Known gaps

## Hero-bearing moba recording (blocked, 2026-12-07)

Wanted: a moba recording with heroes drafted, abilities learned, items bought, and 1280 ticks, that replays to its end with every checkpoint matching. Bevy's hero and respawn work waits on it.

Status: the probe is rust/crates/web/tests/moba_probe.rs, test records_a_match_with_heroes_abilities_and_items. The lobby, draft, start and skill-up steps run; the test fails at the purchase, and the recording is not written.

Failing assertion (window oscraft-heroes-rec, tree 8286f587, heroes3/rerun, 451.85 s):
- moba_probe.rs:731:10 "a base is on the field". The probe looks for units of kind "base". The pack names the bases base_sentinel_tree (player 0) and base_scourge_throne (player 1). The hero's own base is base_scourge_throne, id 1, 24.8 units from the hero.
- Earlier windows (heroes2 tree 12ad11eb, heroes4 tree cf3273a3) reached the purchase and failed there: "the hero buys branches (gold 895 -> 895)" with empty buy feedback. Those windows walked the hero to a courier point, which is not the shop. The shop reach in scenarios/moba/bot_lib.lua is 1.5 tiles from the base.

Next step: match the base by kind prefix "base_" and the owner's side, walk the hero there, then rerun the window. The purchase may still fail; if it does, its feedback line (HEROBUY) is the next evidence.

Evidence: the logs under /workspace/tmp/oscraft/heroes2, heroes3, heroes4, heroes5 and heroes3/rerun (heroes-ticket.log in each).

## Weapon-feel blanks (queue item 9, decided 2026-12-07)

scenarios/moba/weapon_feel_688g.tsv (and the bota and moba-acronyms copies) has 83 rows: 13 blank backswing_ms, 62 blank homing, 64 blank arc, 10 rows with an evidence entry. The queue asked for five blanks chosen against the measured lag in docs/evidence/controls-lag-baseline.json (arrow p50 6.9 ms, p90 52.2 ms, one 2076 ms outlier).

Decision: no blank is filled. The lag baseline measures input-to-motion latency; it does not give a unit's swing, homing or arc, so any value chosen from it would be invented game data. The five blanks stay blank until a source (6.88g unit.ini or a measured weapon) provides one. Reversal: fill a row when its source is recorded in the evidence column.

Witness: `awk -F'\t' 'NR>1 && $3==""' scenarios/moba/weapon_feel_688g.tsv | wc -l` gives 13 (backswing_ms blanks).

## Queue item 9 inventory (2026-12-07): the three named gaps are not in these tables

- Ability icon rows: scenarios/{bota,moba}/assets/icons/ABILITY-ICONS.tsv has 632 rows each. Every icon file exists and is non-empty; a pixel check (/workspace/tmp/oscraft/icons/blank_check.py, PNG decode) finds 0 uniform icons in either pack. No "43 blank ability icon rows" exists in this table.
- Bota ability table: scenarios/bota/abilities-inventory.tsv has 1765 rows; 0 rows have a blank cell in hero, slot, ability, kind or recipe. scenarios/bota/abilities_688g.tsv has 0 blank rows. No blank bota ability row exists here.
- Foliage beds: scenarios/bota/assets/sounds and scenarios/moba/assets/sounds each hold foliage_bed_01 to foliage_bed_10 (10 each). The bota build script (scenarios/bota/tools/build-foliage-beds.py) already writes them from --source and --reference.

Decision: nothing is changed. The queue names 43 rows and a blank bota table, and this repo has neither. The owner needs to name the table or file those rows are in before any fill is chosen; until then item 9's three sub-tasks are blocked on that fact.

Witness: `awk -F'\t' 'NR>3 && $3==""' scenarios/bota/assets/icons/ABILITY-ICONS.tsv | wc -l` is 0 (the path column is read after the three-line header), and `tail -n +2 scenarios/bota/abilities-inventory.tsv | awk -F'\t' '$1==""||$2==""||$3==""||$4==""||$5==""' | wc -l` is 0.
