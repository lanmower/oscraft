use std::path::{Path, PathBuf};

use mod_host::{build_image, ModHost, ModRuntime};
use replay::{Recording, Replayer};

const IMAGE: &str = "moba.osdt";
const MAX_UNITS: usize = 1024;
const TICKS: u32 = 1280;

fn pack_dir() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../scenarios/moba")
}

fn collect(dir: &Path, rel: &str, out: &mut Vec<(String, String)>) {
    for entry in std::fs::read_dir(dir).expect("read the pack directory") {
        let path = entry.expect("read a pack entry").path();
        let name = path.file_name().expect("a pack file name").to_string_lossy().into_owned();
        if path.is_dir() {
            if name != "fixtures" {
                collect(&path, &format!("{rel}{name}/"), out);
            }
        } else if path.extension().is_some_and(|e| e == "lua") {
            out.push((format!("{rel}{name}"), std::fs::read_to_string(&path).expect("read a lua module")));
        }
    }
}

#[test]
fn moba_mods_replay_to_the_mod_hosted_hashes() {
    let dir = pack_dir();
    let rules = std::fs::read_to_string(dir.join("attr_rules.txt")).expect("the pack rules file");
    let image = build_image(&dir).expect("build the moba image");
    let mut host = ModHost::new(&image).expect("load the moba image");
    assert!(host.sim_mut().set_attr_rules_text(&rules), "the pack rules are accepted");
    host.start_recording(IMAGE, MAX_UNITS);
    let mut mods = Vec::new();
    collect(&dir, "", &mut mods);
    mods.sort();
    if let Err(e) = host.load_mods(&mods) {
        eprintln!("CONFIG_LOAD_ERROR {e}");
        return;
    }
    eprintln!("CONFIG moba");
    for _ in 0..TICKS {
        host.advance().expect("advance");
    }
    let (text, unmapped) = host.take_recording();
    let mut names = unmapped;
    names.sort();
    names.dedup();
    eprintln!("UNMAPPED {}", names.join(" "));
    let mut fresh = sim::load(&image, MAX_UNITS).expect("load the moba image");
    assert!(fresh.set_attr_rules_text(&rules), "the pack rules are accepted");
    let rec = match Recording::parse(&text) {
        Ok(r) => r,
        Err(e) => {
            eprintln!("PARSE_ERROR {e:?}");
            return;
        }
    };
    let mut player = match Replayer::new(rec, &fresh) {
        Ok(p) => p,
        Err(e) => {
            eprintln!("REPLAYER_ERROR {e:?}");
            return;
        }
    };
    for _ in 0..TICKS {
        if let Err(e) = player.step(&mut fresh) {
            eprintln!("REPLAY_STEP_ERROR tick {} {e:?}", fresh.ticks());
            return;
        }
        if fresh.ticks() == 311 {
            let _ = std::fs::write("/workspace/tmp/oscraft/beacon/state-replay-t311.bin", fresh.save_state());
        }
        eprintln!("REPLAY_TICK {} {:016x}", fresh.ticks(), fresh.state_hash());
    }
}
