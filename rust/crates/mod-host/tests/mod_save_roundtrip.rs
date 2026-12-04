use std::path::{Path, PathBuf};

use mod_host::{build_image, ModHost};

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
fn the_moba_state_at_600_loads_through_the_host_to_the_same_hash() {
    let dir = pack_dir();
    let rules = std::fs::read_to_string(dir.join("attr_rules.txt")).expect("the pack rules file");
    let image = build_image(&dir).expect("build the moba image");
    let mut host = ModHost::new(&image).expect("load the moba image");
    assert!(host.sim_mut().set_attr_rules_text(&rules), "the pack rules are accepted");
    let mut mods = Vec::new();
    collect(&dir, "", &mut mods);
    mods.sort();
    host.load_mods(&mods).expect("load the moba mods");
    for _ in 0..600 {
        host.advance().expect("advance the moba run");
    }
    let before = host.sim().state_hash();
    let saved = host.sim().save_state();
    host.load_state(&saved).expect("load the saved state through the host");
    assert_eq!(before, host.sim().state_hash(), "the loaded state hashes as the saved one");
}
