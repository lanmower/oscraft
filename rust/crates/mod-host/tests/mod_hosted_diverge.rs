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

fn all_mods(dir: &Path) -> Vec<(String, String)> {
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

fn run(name: &str, mods: &[(String, String)]) {
    let dir = pack_dir();
    let rules = std::fs::read_to_string(dir.join("attr_rules.txt")).expect("the pack rules file");
    let image = build_image(&dir).expect("build the duel image");
    let mut host = ModHost::new(&image).expect("load the duel image");
    assert!(host.sim_mut().set_attr_rules_text(&rules), "the pack rules are accepted");
    eprintln!("CONFIG {name}");
    host.start_recording(IMAGE, MAX_UNITS);
    if let Err(e) = host.load_mods(mods) {
        eprintln!("CONFIG_LOAD_ERROR {name} {e}");
        return;
    }
    for (player, x, y) in MOVES {
        assert!(host.record_command(Command::OrderAll { player, x: fixed::from_milli(x), y: fixed::from_milli(y) }));
    }
    for _ in 0..TICKS {
        host.advance().expect("advance");
    }
    let text = match host.finish_recording() {
        Ok(t) => t,
        Err(e) => {
            eprintln!("CONFIG_RECORD_ERROR {name} {e}");
            return;
        }
    };
    let mut fresh = sim::load(&image, MAX_UNITS).expect("load the duel image");
    assert!(fresh.set_attr_rules_text(&rules));
    let rec = Recording::parse(&text).expect("parse the recording");
    let mut player = Replayer::new(rec, &fresh).expect("start the replay");
    for _ in 0..TICKS {
        if let Err(e) = player.step(&mut fresh) {
            eprintln!("REPLAY_STEP_ERROR tick {} {e:?}", fresh.ticks());
            return;
        }
        eprintln!("REPLAY_TICK {} {:016x}", fresh.ticks(), fresh.state_hash());
    }
}

#[test]
fn replay_ticks_for_comparison_with_the_mod_host() {
    let dir = pack_dir();
    let mods = all_mods(&dir);
    run("none", &[]);
    for (name, src) in &mods {
        run(&format!("only-{name}"), &[(name.clone(), src.clone())]);
    }
    run("all", &mods);
}
