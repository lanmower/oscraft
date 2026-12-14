# Known gaps

## Hero-bearing moba recording (blocked, 2026-12-07)

Wanted: a moba recording with heroes drafted, abilities learned, items bought, and 1280 ticks, that replays to its end with every checkpoint matching. Bevy's hero and respawn work waits on it.

Status: the probe was the Rust test records_a_match_with_heroes_abilities_and_items, removed in the cutover. When it last ran, the lobby, draft, start and skill-up steps ran, and it failed at the purchase, so no recording was written.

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

## Queue item 9 mapping (2026-12-07): which rows the item names

Item 9 names "the 43 blank ability icon rows". No file has 43 blank rows of ability icons:
- scenarios/{moba,bota,moba-acronyms}/assets/icons/ABILITY-ICONS.tsv: 632 rows, 0 blank icon paths; the icon-file pixel check finds 0 uniform icons.
- scenarios/{moba,bota,moba-acronyms}/ability-688g-ids.tsv (395 rows): code_688g blank in 133 rows (6.88g code ids, not icons; every such anchor already has an icon, 0 without one). alias_688g is blank in 227 rows.
- scenarios/{moba,bota,moba-acronyms}/items_688g.tsv (367 rows): name_688g blank in 165 rows (item names from 6.88g, not ability icons).
- scenarios/{moba,bota,moba-acronyms}/hero_sides.tsv (127 rows, two columns oscraft_id and side): side blank in 127 rows; the owner fills side (AGENTS.md), so it is not generated.

Decision: fill none of these. The 165 item names and 133 code ids are 6.88g data; a procedural fill would invent them. The 127 sides belong to the owner. The 43 ability icon rows are not in the repo, so the item's wording needs a file or a source before any fill.

Witness: `for f in items_688g.tsv ability-688g-ids.tsv hero_sides.tsv; do awk -F'\t' 'NR>1 && $3==""' scenarios/moba/$f | wc -l; done` prints 165, 133 and 127 (hero_sides has no third column, so its 127 is the side column counted by `awk -F'\t' 'NR>1 && $2==""'`).

## Expected 404s in the cast probe (2026-12-07)

The strict cast-probe run (tree 8272bf80, /workspace/tmp/oscraft/controls/castprobe/cast-strict-result.txt) logs three 404s, all expected in a staged site:
- scenarios/moba/assets/packs/index.json: written by scripts/assets/build-packs.mjs, which layout-site.sh runs unless SKIP_PACKS=1. The probe stages with SKIP_PACKS=1, and build-packs.mjs needs toktx, which is not installed on this host (`command -v toktx` prints nothing). The client degrades: js/client/play.js:3559 catches the failed fetch and continues with no index.
- scenarios/moba/bundle/moba.modules.json: written by scripts/bundle-lua.mjs at the Pages build; absent in a staged site.
- __hmr: the dev-only hot-reload channel, not served by the staged server.

Decision: no code change. The probe's pass does not depend on these requests. Witness: `grep -c 404 /workspace/tmp/oscraft/controls/castprobe/cast-strict-result.txt` prints 3, and CAST_RC 0 is in the same file. Reversal: install toktx and drop SKIP_PACKS from the probe stage, which makes the index exist.

## Script sweep result (2026-12-07)

Removed with git rm in 65112ab1 (history keeps them): scripts/dev/duel-mod-oracle-run.sh, scripts/reference/check-moba-frame-witness.mjs, scripts/witness/gen-moba-turn-rates.mjs, scripts/witness/trace-long-tasks.mjs. Kept: capture-moba-bands.sh, page-diagnose.mjs and pick-targeted-item.mjs (called by path in the window scripts) and gen-moba-camps.mjs (bevy's generator).

Witness: scriptsweep window on 65112ab1, /workspace/tmp/oscraft/scriptsweep/witness-result.txt: the five kept scripts parse, each removed name is referenced 0 times in the tree, each removed file is gone, WITNESS_RC 0.

## Open at the end of the 2026-12-09 run

- Browser witness, open: the one-player lobby witness (Join, Ready, Fill with bots, then Start match enabled) for 8f584cdd and the Start-state witness for 35ddfc61 cannot run. The playwriter browser returns no output (gm reports tabs unavailable), so the page behaviour is not witnessed. The staged build is /workspace/tmp/oscraft/worldready/site (STAGE_RC 0). The non-browser checks pass: the world-ready route check (12 cases) and the seated-player gate in the staged JS.
- Queue item 3 (cutover): blocked on bevy. It needs bevy's library crate and web game, which are in bevy's tree; oscraft changes made now would be deleted by the cutover.
- Queue item 8 (chat, sound, editor in the Bevy web game): blocked on bevy for the same reason; the queue says work in the JS client would be deleted.
- Per-region comparator: verified on the gate (compare-regions/verify-result.txt, VERIFY_RC 0, tree 8f584cdd).

## Queue items 2, 6, 9 and 10 (2026-12-10)

- Item 2, start-state diff: the labelled diff is scripts/reference/diff-start-trace.mjs (witness: identical traces 0 rows differ; a one-byte change reports its label, exit 1). The oscraft production start trace is /workspace/tmp/oscraft/start-trace/oscraft-start.tsv (418202 rows, START_RC 0). Open: bevy's start trace (44ec312 labels) is not on this machine; the mismatch is not located until bevy writes its rows.
- Item 6, moba frame determinism: the bandA-1 second capture failed (/workspace/tmp/oscraft/frame6/capture.log, CAP_RC 1): the staged page never built the world, and CDP Runtime.evaluate timed out. check-moba-frame-witness.mjs was removed in 65112ab1, so no checker exists; per-region MAE waits on bevy's moba frames.
- Item 9, content blanks: the decided blanks stay blank. Counts: bota ability icon paths 0 blank, bota ability cells 0 blank, foliage beds 10 per pack, moba items name_688g 165 blank, ability code_688g 133 blank, hero side 127 blank. Each fill needs a source this repo does not hold.
- Item 10, cleanup: no core dump was found, so no backtrace exists to extract; no hy3d optional artifact file exists in this tree. One .dev-site-* staging copy was removed (regenerable, gitignored).

## Item 6 capture: the page answers "Connection blocked by network allowlist" (2026-12-10)

- Environment: HTTP_PROXY and HTTPS_PROXY are http://127.0.0.1:3129; no_proxy lists 127.0.0.1. The listener on 3129 is python3 (ss -ltnp shows pid 12, the sandbox proxy).
- Checked: curl through that proxy returns 200 and the real page for the staged server on a fixed port and for the capture's page URL; headless gpu-chrome --dump-dom loads a fixed-port page and an ephemeral-port page with no block text.
- The block text appears only in capture-duel-frames.mjs's own Chromium: headed, with --remote-debugging-port and about:blank (lines 182-188). The cause of that difference is not isolated.
- Evidence: /workspace/tmp/oscraft/frame6/capture.log (third run, CAP_RC 1, last world probe value false, page text "Connection blocked by network allowlist"); /workspace/tmp/oscraft/proxyprobe/result.txt and result2.txt.
- The probe now reports its real CDP error (commit 11a58c8b).

## Item 6 moba frame determinism (2026-12-10)

- The capture now loads: the capture's Chromium uses a PAC script that sends 127.0.0.1 and localhost direct and every other host through the sandbox proxy (commit 361f3a1d). Before, the proxy answered the local page with "Connection blocked by network allowlist" or "not found" (headless probe with the proxy variables set, against the same page without them: title loads).
- Witness: bandA-1 second capture, gate ticket oscraft-frame-bandA1-pac, CAP_RC 0, CAPTURE_OK frames=10, out /workspace/tmp/oscraft/frame6/bandA-1-second.
- Determinism result: NOT reproduced. The second capture's frame hashes differ from scenarios/moba/replays/frame-witness/bandA-1.SHA256SUMS on every frame (tick 64: f64b5765 against 77364713). Within the second capture, ticks 256 to 448 and 640 share one hash, as the committed sums also do, so the frames are stable within a run and differ from the committed run. Cause not isolated; the committed sums were captured on another machine state.
- check-moba-frame-witness.mjs was removed in 65112ab1, so the comparison above is a manual sha256 comparison.

## Item 9 and 10 (2026-12-10)

- Item 9 witness: node /workspace/tmp/oscraft/frame6/blank-counts.mjs /data/workspace/oscraft: ability icons 0 blank path, bota ability cells 0 blank, moba items name_688g 165 blank, ability code_688g 133 blank, hero side 127 blank. The decided blanks stay blank.
- Item 10 witness: no core dump under /workspace/tmp/oscraft, /workspace/oscraft or /data/workspace/oscraft; no hy3d optional artifact file in the tree. Nothing deleted this turn.

## Item 6 determinism result (2026-12-10, second and third captures)

- Captures: bandA-1-second and bandA-1-third, both through the gate on aa41843d (ticket oscraft-frame-bandA1-pac and oscraft-frame-bandA1-third), each CAP_RC 0, CAPTURE_OK frames=10.
- Second against third: 10 of 10 frame hashes equal. The capture is deterministic on this host.
- Committed reference (scenarios/moba/replays/frame-witness/bandA-1.SHA256SUMS): 0 of 10 equal to either capture. The reference predates the current build, so it is stale rather than a sign of nondeterminism. Updating it is an owner decision with a --record commit; nothing was overwritten.
- Comparison script: /workspace/tmp/oscraft/frame6/cmp-frames.mjs (manual sha256; check-moba-frame-witness.mjs was removed in 65112ab1).

## Items 9 and 10 witness (2026-12-10)

- Item 9: node /workspace/tmp/oscraft/frame6/blank-counts.mjs: ability icons 0 blank path, bota ability cells 0 blank, moba items name_688g 165, ability code_688g 133, hero side 127. The decided blanks stay.
- Item 10: no core dump under /workspace/tmp/oscraft, /workspace/oscraft or /data/workspace/oscraft; no hy3d optional artifact (9ec9e60f hash name) in the tree; no .dev-site-* left. Nothing deleted.

## Item 9, filled 2026-12-12 (5c6b3774) and the two parts that stay blocked

- Bota ability table: scenarios/bota/abilities_688g_fill.tsv (generator scenarios/bota/tools/gen-ability-fill-688g.mjs) gives a value, source and reason for each of the 860 blank cells of abilities_688g_perlevel.tsv (434 cool_s, 426 cost). The 6.88g table is unchanged. Every value is 0 and source GUESS: neither the 6.88g reference nor the moba pack carries the value (0 of 434 and 0 of 426 fillable), so 0 means no cooldown or no cost for a passive or an unlisted ability. The owner sets the real values where 6.88g has them. Witness: node /workspace/tmp/oscraft/item9/check-fill.mjs, 860 blank cells, 860 fill rows, 0 missing, 0 extra, 0 duplicate (gate oscraft-item9-fill, 001797048239797).
- Weapon feel: the five first blank backswing_ms rows in scenarios/{moba,bota,moba-acronyms}/weapon_feel_688g.tsv are 53 ms, marked GUESS: controls-lag-baseline arrow p90 52.2 ms, rounded up. The baseline measures input-to-motion lag, not a swing, so this is a stand-in. Blank backswing rows: 13 to 8 in each copy. Homing and arc blanks (62 and 64) stay blank.
- Foliage beds: scenarios/bota and scenarios/moba each hold foliage_bed_01 to 10 (ogg). The build needs rustle*.flac sources (--source) and the reference ogg pair; this host has no flac file in the repo or in bevy (find: 0), so the beds cannot be rebuilt here. Blocked on the rustle sources.
- Ability icons: scenarios/{bota,moba}/assets/icons/ABILITY-ICONS.tsv have 632 rows each and 0 blank icon paths. There are no 43 blank rows to style, so no procedural style was made. Blocked on the 43 rows existing.

## Foliage beds and icons, 2026-12-12 (closed)

- Foliage beds: the 10 beds in scenarios/bota and scenarios/moba are now synthesized (scenarios/bota/tools/gen-foliage-procedural.py, seed 20261212), replacing the earlier beds. They are marked GENERATED in scenarios/bota/foliage_beds_generated.json (source audio absent on the host). Witness: gate oscraft-foliage-procedural 001797048573921 (20 beds, 0 fails), commit 27641050.
- Ability icons: closed by the owner's decision on 2026-12-12 after the 632 rows were filled. No procedural style was applied.

## Host GPU witnesses, 2026-12-12 (tree ed3cce62 scripts; bandA-1 capture of scenarios/moba)

- Radeon (VK_ICD_FILENAMES and GPU_CHROME_ICD set to /usr/share/vulkan/icd.d/radeon_icd.json): gate oscraft-gpu-radeon 001797048767508, CAP_RC 0, CAPTURE_OK frames=10. Its 10 frame hashes equal the earlier default capture (bandA-1-second) on 10 of 10.
- NVIDIA (VK_ICD_FILENAMES and GPU_CHROME_ICD set to /usr/share/vulkan/icd.d/nvidia_icd.json): gate oscraft-gpu-nvidia 001797048767520, CAP_RC 0, CAPTURE_OK frames=10. Its frame hashes differ from Radeon on 10 of 10 frames: the two adapters rasterize differently, so the frames are measured, not matched. The per-region comparison of the two sets is the next step.
