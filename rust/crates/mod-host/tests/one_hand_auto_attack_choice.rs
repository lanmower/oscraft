use std::path::{Path, PathBuf};

use mod_host::{build_image, ModHost, ModRuntime};
use serde_json::json;
use sim::fixed::{self, HALF};

const OWNER: u8 = 0;
const FOE_PLAYER: u8 = 1;
const HERO_KIND: &str = "skeleton_king";
const FOE_KIND: &str = "axe";
const CASTER_KIND: &str = "antimage";
const HELLFIRE: &str = "skeleton_king_hellfire_blast";
const HERO_CELL: (i32, i32) = (92, 240);
const NEAR_CELL: (i32, i32) = (96, 240);
const FAR_CELL: (i32, i32) = (99, 240);
const AIM: (f64, f64) = (92.5, 236.5);
const CAST_TICKS: u32 = 40;
const LOW_HP: i32 = 1;
const STRIKE_TICKS: u32 = 16;
const RANGED_HERO_KIND: &str = "death_prophet";
const AUTO_NEAR: (i32, i32) = (96, 240);
const AUTO_FAR: (i32, i32) = (99, 240);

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

fn stem(rel: &str) -> &str {
    let file = rel.rsplit('/').next().unwrap_or(rel);
    file.strip_suffix(".lua").unwrap_or(file)
}

fn visit(files: &[(String, String)], module: &str, out: &mut Vec<(String, String)>) {
    let Some((rel, src)) = files.iter().find(|(rel, _)| stem(rel) == module) else { return };
    if out.iter().any(|(name, _)| name == rel) {
        return;
    }
    out.push((rel.clone(), src.clone()));
    for required in src.split("require(\"").skip(1).filter_map(|rest| rest.split('"').next()) {
        visit(files, required, out);
    }
}

fn pack_host() -> impl ModRuntime {
    let dir = pack_dir();
    let manifest: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(dir.join("manifest.json")).expect("the pack manifest"))
        .expect("a valid pack manifest");
    let rules = std::fs::read_to_string(dir.join(manifest["rules"].as_str().expect("the manifest rules file")))
        .expect("the pack rules file");
    let mut files = Vec::new();
    collect(&dir, "", &mut files);
    files.sort();
    let mut mods = Vec::new();
    for root in manifest["mods"].as_array().expect("the manifest mods list") {
        visit(&files, stem(root.as_str().expect("a mod file name")), &mut mods);
    }
    let image = build_image(&dir).expect("build the moba image");
    let mut host = ModHost::new(&image).expect("load the moba image");
    assert!(host.sim_mut().set_attr_rules_text(&rules), "the pack rules are accepted");
    host.load_mods(&mods).expect("load the moba mods");
    host.sim_mut().set_fog(false);
    host
}

fn spawn(host: &mut dyn ModRuntime, kind_name: &str, player: u8, cell: (i32, i32)) -> usize {
    let mut sim = host.sim_mut();
    let kind = sim.catalog().unit_index(kind_name).expect("the kind is in the moba catalog");
    let x = fixed::from_int(cell.0) + HALF;
    let y = fixed::from_int(cell.1) + HALF;
    sim.spawn_attributed(player, kind as u32, x, y).expect("the unit fits on the map")
}

fn fill_mana(host: &mut dyn ModRuntime, hero: usize) {
    let mut sim = host.sim_mut();
    let max = sim.unit_max_mana(hero);
    assert!(sim.set_mana_within(hero, max), "the hero has the mana to cast");
}

fn advance(host: &mut dyn ModRuntime, ticks: u32) {
    for _ in 0..ticks {
        host.advance().expect("advance the match");
    }
}

fn ui(host: &mut dyn ModRuntime, call: &str, args: serde_json::Value) {
    host.dispatch_action("ui", &json!({ "call": call, "args": args, "player": OWNER }))
        .expect("the ui call is accepted");
}

fn select(host: &mut dyn ModRuntime, hero: usize) {
    host.dispatch_action("select", &json!({ "ids": [hero], "player": OWNER })).expect("the selection is accepted");
}

fn field() -> (impl ModRuntime, usize, usize) {
    let mut host = pack_host();
    let hero = spawn(&mut host, HERO_KIND, OWNER, HERO_CELL);
    fill_mana(&mut host, hero);
    select(&mut host, hero);
    ui(&mut host, "one_hand", json!({ "on": true }));
    let slot = host.sim().ability_slot(hero, HELLFIRE).expect("Hellfire Blast is in a hero slot");
    host.sim_mut().rank_up(hero, slot).expect("the ability takes its first rank");
    (host, hero, slot)
}

fn one_hand_cast(host: &mut dyn ModRuntime, hero: usize, slot: usize) -> i32 {
    ui(host, "cast_at", json!({ "slot": slot, "x": AIM.0, "z": AIM.1 }));
    advance(host, CAST_TICKS);
    host.sim().last_cast(hero).0
}


fn idle_hero(one_hand_on: bool) -> (impl ModRuntime, usize) {
    let mut host = pack_host();
    let hero = spawn(&mut host, RANGED_HERO_KIND, OWNER, HERO_CELL);
    select(&mut host, hero);
    ui(&mut host, "one_hand", json!({ "on": one_hand_on }));
    (host, hero)
}

fn idle_strike_target(host: &mut dyn ModRuntime, hero: usize) -> i32 {
    advance(host, STRIKE_TICKS);
    host.sim().strike_of(hero)
}

#[test]
fn one_hand_auto_attack_picks_the_nearest_foe_when_nothing_threatens() {
    let (mut host, hero) = idle_hero(true);
    let near = spawn(&mut host, FOE_KIND, FOE_PLAYER, AUTO_NEAR);
    spawn(&mut host, FOE_KIND, FOE_PLAYER, AUTO_FAR);
    assert_eq!(idle_strike_target(&mut host, hero), near as i32, "an idle one-hand hero strikes the nearest foe");
}

#[test]
fn one_hand_auto_attack_switches_to_a_foe_that_takes_the_hero_as_its_target() {
    let (mut host, hero) = idle_hero(true);
    let near = spawn(&mut host, FOE_KIND, FOE_PLAYER, AUTO_NEAR);
    let far = spawn(&mut host, FOE_KIND, FOE_PLAYER, AUTO_FAR);
    host.sim_mut().set_strike_target(far, hero as i32).expect("the far foe takes the hero as its target");
    let picked = idle_strike_target(&mut host, hero);
    assert_eq!(picked, far as i32, "the one-hand auto-attack turns to the foe threatening the hero");
    assert_ne!(picked, near as i32, "the nearer foe is not struck once the far one threatens the hero");
}

#[test]
fn with_one_hand_off_auto_attack_keeps_the_nearest_foe_despite_a_threat() {
    let (mut host, hero) = idle_hero(false);
    let near = spawn(&mut host, FOE_KIND, FOE_PLAYER, AUTO_NEAR);
    let far = spawn(&mut host, FOE_KIND, FOE_PLAYER, AUTO_FAR);
    host.sim_mut().set_strike_target(far, hero as i32).expect("the far foe takes the hero as its target");
    assert_eq!(idle_strike_target(&mut host, hero), near as i32, "the threat term is one-hand only, so the nearest foe is kept");
}
