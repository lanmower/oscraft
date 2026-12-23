# oscraft

oscraft holds the game content of a deterministic game and publishes the game. The game itself is bevy's web build (AnEntrypoint/bevy); Pages serves it at https://lanmower.github.io/oscraft/.

## What is here

- `scenarios/moba` (a 5v5 match), `scenarios/bota` (the same match with other heroes), `scenarios/duel-routes`, `scenarios/production-routes` and `scenarios/stress-routes`: unit, ability, item and map definitions (`.osd`), the compiled image (`.osdt`), the rules text (`attr_rules.txt`), the recordings with their hashes, and the models, icons, sounds and textures.
- `scenarios/moba/tools`: the generators that keep the definitions in step with the 6.88g source tables beside them.
- `scripts/cutover`: fetches bevy's release, verifies it and lays out the Pages site.
- `work/`, `closes/`, `247420/` and `.gm/prd/`: gm's bookkeeping.

## What runs

- Pages (`.github/workflows/pages.yml`) fetches bevy's latest `game-preview` release, checks its digest and its `game-release` run, and deploys its `game`, `shell` and `vendor` directories side by side under a root page that opens the game, or the online page when the address names a room.
- CI (`.github/workflows/ci.yml`) runs `node scripts/check-all.mjs` and a headless browser check of the live site. The checks compare the images and recordings here with bevy's copies, which bevy's own CI replays and hash-matches, and fail when a tracked file has no reader (`node scripts/check-tracked-readers.mjs --list` prints each file with its reader).

- Game tests (`.github/workflows/game-tests.yml`, started by hand or by a push to `ci/game-tests`) check the released game: `tests/game_rules.rs` plays the packs here against the old rules and plays bot matches to a winner, bevy's full-match witness plays each game in a browser, and `scripts/witness/live-online.mjs` plays a host and a joiner on the live site. A failure there is a defect of the game or of the deploy, not a gate on a push.

The Lua rules, the old client and the old tools are in history at `d8e0e3a0`.
