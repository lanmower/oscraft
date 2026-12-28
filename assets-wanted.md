# Assets wanted from hy3d

One line per asset: id, role, why, state.

- ancient-of-lore-lowpoly | Sentinel ranged barracks (ancient_of_lore) | flat: the studio low-poly stage crushed one axis (geometry glb 0.84x0.91x0.77, lowpoly glb 1.19x0.06x1.28); simplify and texture from the geometry stage instead | done 2026-12-28: hy3d 472c3437, live in game-preview 4d6ceb84
- spirit-tower-lowpoly | Scourge tower (spirit_tower) | flat: same stage (geometry 0.62x1.01x0.60, lowpoly 0.93x0.14x1.34) | done 2026-12-28: hy3d 472c3437, live in game-preview 4d6ceb84
- pugna_nether_ward_1..4 | nether ward (summon) | placeholder pillar-obelisk | wanted
- rattletrap_power_cog_1..4 | power cog (summon) | placeholder pillar-obelisk | wanted
- juggernaut_healing_ward | healing ward (summon) | placeholder pillar-obelisk | wanted
- shadow_shaman_serpent_ward_1..3 | serpent ward (summon) | placeholder pillar-obelisk | wanted
- venomancer_plague_ward_1..4 | plague ward (summon) | placeholder pillar-obelisk | wanted
- witch_doctor_death_ward_1..3 | death ward (summon) | placeholder pillar-obelisk | wanted
- weaver_beetle_1..4 | swarm beetle (summon) | placeholder pillar-obelisk | wanted
- visage_familiar_1..3 | flying familiar (summon) | placeholder pillar-obelisk | wanted
- undying_zombie, undying_tombstone_unit | zombie and tombstone (summons) | placeholder pillar-obelisk | wanted
- techies_land_mine, techies_stasis_trap_ward, techies_remote_mine | mines and trap | placeholder pillar-obelisk | wanted
- templar_assassin_psionic_trap_unit, tusk_frozen_sigil_unit, storm_spirit_static_remnant_unit, creep_tornado_unit | trap, sigil, remnant, tornado | placeholder pillar-obelisk | wanted
- tormentor | neutral objective | placeholder pillar-obelisk | wanted
- outpost, base_outbuilding, base_outbuilding_large | capture point and base buildings | placeholder tower-hexagon-base | wanted
- courier_* (21 skins in units_courier_skins.osd) | courier cosmetics | all share courier-skinned, so a skin choice shows no change; design original critters, not the Valve ones | wanted
- sentinel_creep, sentinel_creep_ranged, sentinel_creep_siege and their super and mega forms | Sentinel lane creeps | reuse the Scourge creep models, so the two sides look alike | wanted

Delivery: `scenarios/{moba,bota}/assets/models/<id>.glb` upright (Y up, front +z, identity node rotation), KTX2 textures and meshopt like the other structures, `assets.json` bytes updated.
