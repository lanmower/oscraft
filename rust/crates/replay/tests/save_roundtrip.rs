#[test]
fn the_saved_state_loads_to_the_same_hash() {
    let root = format!("{}/../../../scenarios/duel-routes", env!("CARGO_MANIFEST_DIR"));
    let image = std::fs::read(format!("{root}/duel-routes.osdt")).expect("the image");
    let rules = std::fs::read_to_string(format!("{root}/attr_rules.txt")).expect("the rules");
    let text = std::fs::read_to_string(format!("{root}/replays/duel-routes-mod.replay")).expect("the replay");
    let rec = replay::Recording::parse(&text).expect("parse the replay");
    let mut sim = sim::load(&image, 1024).expect("load the duel");
    assert!(sim.set_attr_rules_text(&rules), "the rules are accepted");
    let mut player = replay::Replayer::new(rec, &sim).expect("start the replay");
    while sim.ticks() < 600 {
        player.step(&mut sim).expect("step the replay");
    }
    let saved = sim.save_state();
    let before = sim.state_hash();
    let mut fresh = sim::load(&image, 1024).expect("load the duel again");
    assert!(fresh.set_attr_rules_text(&rules), "the rules are accepted");
    fresh.load_state(&saved).expect("load the saved state");
    println!("ROUNDTRIP ticks {} {} hash before {before:016x} after {:016x} bytes {}", sim.ticks(), fresh.ticks(), fresh.state_hash(), saved.len());
    assert_eq!(before, fresh.state_hash(), "the loaded state hashes as the saved one");
}
