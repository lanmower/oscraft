# Bota port notes (spec item 3)

Oracle: scenarios/bota/replays/bota-mod-hosted.replay, recorded by rust/crates/mod-host/tests/bota_mod_hosted_replay.rs (image bota.osdt, 1280 ticks, 20 checkpoints).

Finding from comparing it with the moba recording (scenarios/moba/replays/moba-mod-hosted.replay):

- The two recordings have 246298 lines each, and their bodies differ in 12 lines (lines 4254 to 4265).
- Those lines are the creep spawns at tick 2: bota spawns unit kinds 176 and 179 where moba spawns 279 and 282. Everything else is the same command stream.
- So bota runs the same mod logic on a different unit catalog. The bevy bota port can reuse the moba plugin's rules and take the bota catalog and data (roster, abilities, camps, creeps) as its input, rather than being a fresh port.

Next: map the bota catalog's kind indices (176, 179 and the rest of the bota spawns) to unit names, load the bota image in the bevy moba plugin, and witness the bota recording with the bota oracle.
