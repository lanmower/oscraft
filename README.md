# oscraft

oscraft is the content and the checks for a deterministic game. The packs are data and Lua: `scenarios/moba` (a 5v5 match), `scenarios/bota` (a selectable alternative pack), `scenarios/duel-routes`, `scenarios/production-routes` and `scenarios/stress-routes` (routes and stress tests). The playable game is bevy's web build; Pages serves it at the site root.

## What runs

- Pages (`.github/workflows/pages.yml`) fetches bevy's latest `game-preview` release, checks its digest and its `game-release` run for the release commit, lays the game at the root and deploys it (`scripts/cutover/`).
- CI (`.github/workflows/ci.yml`) runs the cutover tests, four shards of the node checks and a headless browser check of the live site.

## Checks

- `node scripts/check-all.mjs --list` lists the gate checks; `scripts/ci/run-shard.mjs <shard> <count>` runs one shard the way CI does.
- `node scripts/check-design-record.mjs` keeps the figures in DESIGN.md in step with the tree.

## Docs

- `AGENTS.md`: the rules for the packs (Lua sandbox, data, generators).
- `DESIGN.md`: the decision record for the current work.
- `docs/CUTOVER.md`: what the switch to bevy removed, and the recordings that must still hash-match.
- `docs/KNOWN_GAPS.md`: what is still missing, and why.
