# Bevy frame reference (duel-routes)

This is the WebGL2 reference the bevy peer's S3 client matches. It is produced by the page capture in this repo, and every frame set is pinned by the frame witness, which check-all verifies.

## Where it is

- Reference frames (local, not committed; PNG): /workspace/tmp/oscraft/reference/frames-lane-4.5/, frames-lane-12.5/, frames-lane-20.5/. Full map: /workspace/tmp/oscraft/reference/frames/. Each directory holds tick-NNNN.png (21 frames, ticks 0 to 1280 in steps of 64), SHA256SUMS, ticks.txt and state.jsonl.
- Committed witness (in git): scenarios/duel-routes/replays/frame-witness/ (witness.json, and per set: SHA256SUMS, state.jsonl, ticks.txt for full, lane-4.5, lane-12.5, lane-20.5). The witness binds each set to the committed replay (duel-routes.replay) and hash table (duel-routes.hashes).
- The sim the frames come from: scenarios/duel-routes/replays/duel-routes.replay and duel-routes.hashes; capacity 1024; rules applied before tick 0.

## What a frame is

- PNG, 2560 x 1440, 8-bit RGBA, from the page at device scale factor 2 (CSS viewport 1280 x 720), read after one renderer draw at the replay tick.
- Lane sets are the same ticks framed on one lane: the fit uses the units within 4 cells of the lane's z (4.5, 12.5, 20.5), and the tallest unit is capped at 96 px. Unit heights measured in the reference: lane 4.5 73 px tallest and 60 px shortest; lane 12.5 70 and 42; lane 20.5 73 and 60. Every unit is in frame.
- Fog is off in capture: all sim units are drawn; state.jsonl shownToPlayer is the fog-filtered count.

## How to compare a Bevy frame set

    node scripts/reference/compare-frames.mjs <reference-dir> <bevy-frame-dir> 0.5

It matches tick-NNNN.png by name, and reports the mean absolute error over the RGB channels for each tick. It exits 1 when any tick is over the tolerance. Frames must be the same size (2560 x 1440). The tolerance 0.5 is the one used to check our own determinism: identical runs score 0.

## Determinism of the reference

- Two independent captures of the full map gave identical SHA256SUMS, and the lane 4.5 set was captured twice with identical checksums.
- The capture pins the splat time, turns the live camera off, and refuses page navigations, so the frames do not depend on wall-clock time.

## Known limits

- The frames use placeholder unit models (moba models, see the README in /workspace/tmp/oscraft/reference/), not duel art. A match means the scene geometry and camera agree, not the final art.
- The lanes show the units in their lane; the full map shows the whole map where units spread across lanes.
