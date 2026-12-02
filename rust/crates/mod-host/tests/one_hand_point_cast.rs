use std::path::{Path, PathBuf};

use mod_host::{build_image, ModHost, ModRuntime};
use serde_json::json;
use sim::fixed::{self, HALF};

const OWNER: u8 = 0;
const FOE_PLAYER: u8 = 1;
const FOE_KIND: &str = "axe";
const HERO_CELL: (i32, i32) = (92, 240);
const NEAR_CELL: (i32, i32) = (96, 240);
const AIM: (f64, f64) = (92.5, 236.5);
const CAST_TICKS: u32 = 40;
const POINT_HERO_KIND: &str = "crystal_maiden";
const POINT_ABILITY: &str = "crystal_maiden_crystal_nova";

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

fn point_field() -> (impl ModRuntime, usize, usize) {
    let mut host = pack_host();
    let hero = spawn(&mut host, POINT_HERO_KIND, OWNER, HERO_CELL);
    fill_mana(&mut host, hero);
    select(&mut host, hero);
    ui(&mut host, "one_hand", json!({ "on": true }));
    let slot = host.sim().ability_slot(hero, POINT_ABILITY).expect("Crystal Nova is in a hero slot");
    host.sim_mut().rank_up(hero, slot).expect("the ability takes its first rank");
    (host, hero, slot)
}

fn one_hand_point_cast(host: &mut dyn ModRuntime, slot: usize) {
    ui(host, "cast_at", json!({ "slot": slot, "x": AIM.0, "z": AIM.1 }));
    advance(host, CAST_TICKS);
}

fn distance_cells(a: (i32, i32), b: (i32, i32)) -> f64 {
    let dx = f64::from(a.0 - b.0) / 65_536.0;
    let dy = f64::from(a.1 - b.1) / 65_536.0;
    (dx * dx + dy * dy).sqrt()
}

const NO_CAST: (i32, i32, i32) = (-1, 0, 0);

#[test]
fn one_hand_point_cast_with_no_foe_fires_along_facing_not_at_the_feet() {
    let (mut host, hero, slot) = point_field();
    let feet = host.sim().position_fixed(hero);
    assert_eq!(host.sim().last_cast(hero), NO_CAST, "nothing has been cast yet");
    ui(&mut host, "cast", json!({ "slot": slot }));
    advance(&mut host, CAST_TICKS);
    let (target, x, y) = host.sim().last_cast(hero);
    assert_ne!((target, x, y), NO_CAST, "a one-hand point cast with no foe in reach still fires");
    assert_eq!(target, -1, "a point cast has no unit target");
    let reach = distance_cells(feet, (x, y));
    assert!(reach > 1.0, "the point is out in front of the hero, not at its feet (reach {reach:.2} cells)");
}

#[test]
fn one_hand_point_cast_at_an_aim_point_fires_at_the_aim() {
    let (mut host, hero, slot) = point_field();
    one_hand_point_cast(&mut host, slot);
    let (target, x, y) = host.sim().last_cast(hero);
    assert_eq!(target, -1, "a point cast has no unit target");
    let aim = ((AIM.0 * 65_536.0) as i32, (AIM.1 * 65_536.0) as i32);
    let off = distance_cells((x, y), aim);
    assert!(off <= 1.0, "the point is the aim point when one exists (off by {off:.2} cells)");
}

#[test]
fn one_hand_point_cast_fires_at_a_foe_in_reach() {
    let (mut host, hero, slot) = point_field();
    let foe = spawn(&mut host, FOE_KIND, FOE_PLAYER, NEAR_CELL);
    advance(&mut host, 1);
    assert_eq!(host.sim().last_cast(hero), NO_CAST, "nothing has been cast yet");
    one_hand_point_cast(&mut host, slot);
    let (_, x, y) = host.sim().last_cast(hero);
    assert_ne!((x, y), (0, 0), "a one-hand point cast with a foe in reach fires");
    let at_foe = distance_cells((x, y), host.sim().position_fixed(foe));
    assert!(at_foe <= 1.0, "the foe in reach is the one-hand point target (off by {at_foe:.2} cells)");
}
