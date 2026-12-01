use std::path::{Path, PathBuf};

use mod_host::{build_image, ModHost, ModRuntime};
use replay::{Command, Recording, Replayer};
use serde_json::json;
use sim::fixed;

const IMAGE: &str = "production-routes.osdt";
const MAX_UNITS: usize = 1024;
const TICKS: u32 = 1280;
const MOVES: [(u8, i32, i32); 2] = [(0, 36000, 12000), (1, 4000, 12000)];
const START_GOLD: i32 = 5000;
const START_GAS: i32 = 5000;
const REPLAY: &str = "production-routes-mod.replay";
const HASHES: &str = "production-routes-mod.hashes";
const MODULES: &str = "production-routes-mod.modules";

fn pack_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../scenarios/production-routes")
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

fn hash_table(hashes: &[(u32, u64)]) -> String {
    hashes.iter().map(|(tick, hash)| format!("{tick} {hash:016x}\n")).collect()
}

fn replayed_table(image: &[u8], rules: &str, text: &str) -> String {
    let mut fresh = sim::load(image, MAX_UNITS).expect("load the production image");
    assert!(fresh.set_attr_rules_text(rules), "the pack rules are accepted");
    let rec = Recording::parse(text).expect("parse the recording");
    let mut player = Replayer::new(rec, &fresh).expect("start the replay");
    let mut hashes = vec![(fresh.ticks(), fresh.state_hash())];
    for _ in 0..TICKS {
        player.step(&mut fresh).expect("replay a tick without the mods");
        hashes.push((fresh.ticks(), fresh.state_hash()));
    }
    hash_table(&hashes)
}

fn record() -> (String, String, String) {
    let dir = pack_dir();
    let rules = std::fs::read_to_string(dir.join("attr_rules.txt")).expect("the pack rules file");
    let image = build_image(&dir).expect("build the production image");
    let mut host = ModHost::new(&image).expect("load the production image");
    assert!(host.sim_mut().set_attr_rules_text(&rules), "the pack rules are accepted");
    host.start_recording(IMAGE, MAX_UNITS);
    host.load_mods(&mods(&dir)).expect("load the production mods");
    for (player, x, y) in MOVES {
        assert!(host.record_command(Command::OrderAll { player, x: fixed::from_milli(x), y: fixed::from_milli(y) }), "the move is accepted");
    }
    assert!(host.record_command(Command::AddResources { player: 0, gold: START_GOLD, gas: START_GAS }), "the opening resources are accepted");
    let barracks_kind = host.sim().catalog().unit_index("barracks").expect("the barracks kind") as u32;
    let placed = (6..60).flat_map(|y| (4..60).map(move |x| (x, y)))
        .find(|&(bx, by)| host.record_command(Command::SpawnFor { player: 0, kind: barracks_kind, x: fixed::from_int(bx) + fixed::HALF, y: fixed::from_int(by) + fixed::HALF }))
        .expect("a cell takes the barracks");
    let barracks = host.sim().count() - 1;
    assert!(host.sim().alive(barracks), "the barracks stands at {placed:?}");
    for _ in 0..200 {
        host.advance().expect("advance");
    }
    host.dispatch_action("research", &json!({ "unit": barracks, "name": "forged_plate", "player": 0 })).expect("the research action is accepted");
    for _ in 200..600 {
        host.advance().expect("advance");
    }
    host.dispatch_action("research", &json!({ "unit": barracks, "name": "swift_legs", "player": 0 })).expect("the second research action is accepted");
    for _ in 600..TICKS {
        host.advance().expect("advance the mod-hosted production");
    }
    let modules: String = host.module_commands().iter().map(|(tick, module, line)| format!("{tick} {module} {line}\n")).collect();
    let text = host.finish_recording().expect("every command the mods applied has a replay form");
    let table = replayed_table(&image, &rules, &text);
    (text, table, modules)
}

#[test]
#[ignore]
fn write_the_production_mod_hosted_oracle() {
    let (text, table, modules) = record();
    let out = pack_dir().join("replays");
    std::fs::create_dir_all(&out).expect("the replays directory");
    std::fs::write(out.join(REPLAY), text).expect("write the replay");
    std::fs::write(out.join(HASHES), table).expect("write the hash table");
    std::fs::write(out.join(MODULES), modules).expect("write the module log");
    std::fs::write(pack_dir().join("production-routes.osdt"), build_image(&pack_dir()).expect("build the image")).expect("write the image");
}

#[test]
fn the_committed_production_oracle_is_what_the_mods_produce() {
    let out = pack_dir().join("replays");
    let (text, table, modules) = record();
    assert_eq!(std::fs::read_to_string(out.join(MODULES)).expect("the committed module log"), modules, "the module log is the mod-hosted output");
    assert_eq!(std::fs::read_to_string(out.join(REPLAY)).expect("the committed replay"), text, "the replay is the mod-hosted output");
    assert_eq!(std::fs::read_to_string(out.join(HASHES)).expect("the committed hashes"), table, "the hashes are the replayed output");
}
