use std::path::{Path, PathBuf};

use mod_host::{build_image, ModHost, ModRuntime};
use replay::{Command, Recording, Replayer};
use sim::fixed;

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
fn moba_mods_replay_to_the_mod_hosted_checkpoints() {
    let dir = pack_dir();
    let rules = std::fs::read_to_string(dir.join("attr_rules.txt")).expect("the pack rules file");
    let image = build_image(&dir).expect("build the moba image");
    let mut host = ModHost::new(&image).expect("load the moba image");
    assert!(host.sim_mut().set_attr_rules_text(&rules), "the pack rules are accepted");
    host.start_recording(IMAGE, MAX_UNITS);
    let mut mods = Vec::new();
    collect(&dir, "", &mut mods);
    mods.sort();
    host.load_mods(&mods).expect("load the moba mods");
    let host_trace_at: Option<u32> = std::env::var("OSCRAFT_HOST_TRACE_AT").ok().and_then(|s| s.parse().ok());
    for t in 0..TICKS {
        host.advance().expect("advance the mod-hosted moba run");
        if host_trace_at == Some(t + 1) {
            if let Ok(path) = std::env::var("OSCRAFT_HOST_TRACE_OUT") {
                let out: String = host.sim().state_hash_trace().into_iter().map(|(label, bytes)| format!("{label}\t{}\n", bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())).collect();
                std::fs::write(path, out).expect("write the host trace");
            }
        }
    }
    let text = host.finish_recording().expect("every command the mods applied has a replay form");
    if let Ok(path) = std::env::var("OSCRAFT_RECORD_MOBA") {
        std::fs::write(&path, &text).expect("write the moba recording");
    }
    let mut fresh = sim::load(&image, MAX_UNITS).expect("load the moba image");
    assert!(fresh.set_attr_rules_text(&rules), "the pack rules are accepted");
    let rec = Recording::parse(&text).expect("parse the moba recording");
    let mut player = Replayer::new(rec, &fresh).expect("start the moba replay");
    let trace_at: Option<u32> = std::env::var("OSCRAFT_TRACE_AT").ok().and_then(|s| s.parse().ok());
    for t in 0..TICKS {
        player.step(&mut fresh).expect("replay a moba tick without the mods");
        if trace_at == Some(t + 1) {
            if let Ok(path) = std::env::var("OSCRAFT_TRACE_OUT") {
                let out: String = fresh.state_hash_trace().into_iter().map(|(label, bytes)| format!("{label}\t{}\n", bytes.iter().map(|b| format!("{b:02x}")).collect::<String>())).collect();
                std::fs::write(path, out).expect("write the trace");
            }
        }
    }
    assert_eq!(player.end_hash(), Some(fresh.state_hash()), "the moba replay ends at the mod-hosted run's last checkpoint");
    let _ = (Command::Cadence { paths: true, vision: true }, fixed::from_milli(0));
}
