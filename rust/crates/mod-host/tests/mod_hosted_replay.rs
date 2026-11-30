use std::path::{Path, PathBuf};

use mod_host::{build_image, ModHost, ModRuntime};
use replay::{Command, Recording, Replayer};
use sim::fixed;

const IMAGE: &str = "duel-routes.osdt";
const MAX_UNITS: usize = 1024;
const TICKS: u32 = 1280;
const MOVES: [(u8, i32, i32); 2] = [(0, 36000, 12000), (1, 4000, 12000)];

fn pack_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../scenarios/duel-routes")
}

fn mods(dir: &Path) -> Vec<(String, String)> {
    let manifest: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(dir.join("manifest.json")).expect("read the manifest")).expect("parse the manifest");
    manifest["mods"]
        .as_array()
        .expect("the manifest lists mods")
        .iter()
        .map(|m| {
            let name = m.as_str().expect("a mod name").to_owned();
            let src = std::fs::read_to_string(dir.join(&name)).expect("read a mod");
            (name, src)
        })
        .collect()
}

#[test]
fn a_mod_hosted_duel_replays_to_the_same_hashes_without_the_mods() {
    let dir = pack_dir();
    let rules = std::fs::read_to_string(dir.join("attr_rules.txt")).expect("the pack rules file");
    let image = build_image(&dir).expect("build the duel image");
    let mut host = ModHost::new(&image).expect("load the duel image");
    assert!(host.sim_mut().set_attr_rules_text(&rules), "the pack rules are accepted");
    host.start_recording(IMAGE, MAX_UNITS);
    host.load_mods(&mods(&dir)).expect("load the duel mods");
    for (player, x, y) in MOVES {
        assert!(host.record_command(Command::OrderAll { player, x: fixed::from_milli(x), y: fixed::from_milli(y) }), "the move is accepted");
    }
    for _ in 0..TICKS {
        host.advance().expect("advance the mod-hosted duel");
    }
    let text = host.finish_recording().expect("every command the mods applied has a replay form");
    let mut fresh = sim::load(&image, MAX_UNITS).expect("load the duel image");
    assert!(fresh.set_attr_rules_text(&rules), "the pack rules are accepted");
    let rec = Recording::parse(&text).expect("parse the recording");
    let mut player = Replayer::new(rec, &fresh).expect("start the replay");
    for _ in 0..TICKS {
        player.step(&mut fresh).expect("replay a tick without the mods");
    }
    assert_eq!(player.end_hash(), Some(fresh.state_hash()), "the replay ends at the mod-hosted state's last checkpoint");
}
