use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use replay::{Recording, Replayer};

const IMAGE: &str = "duel-routes.osdt";
const MAX_UNITS: usize = 1024;

fn scenario(dir: &str) -> (Vec<u8>, String, String, String) {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../scenarios").join(dir);
    let image = std::fs::read(root.join(IMAGE)).expect("the image");
    let rules = std::fs::read_to_string(root.join("attr_rules.txt")).expect("the rules");
    let replay = std::fs::read_to_string(root.join("replays").join(format!("{}.replay", "duel-routes"))).expect("the replay");
    let hashes = std::fs::read_to_string(root.join("replays").join("duel-routes.hashes")).expect("the hashes");
    (image, rules, replay, hashes)
}

fn replay_with_seam(image: &[u8], rules: &str, text: &str, hashes: &str, seam: bool) -> usize {
    let mut sim = sim::load(image, MAX_UNITS).expect("load");
    assert!(sim.set_attr_rules_text(rules));
    let calls = Arc::new(AtomicUsize::new(0));
    if seam {
        let counter = calls.clone();
        sim.set_movement_seam(Some(Arc::new(move |sim: &mut sim::Sim, i: usize, before: (i32, i32, i32, i32)| {
            counter.fetch_add(1, Ordering::Relaxed);
            sim.step_movement(i, before);
        })));
    }
    let rec = Recording::parse(text).expect("parse");
    let mut player = Replayer::new(rec, &sim).expect("start");
    for line in hashes.lines().skip(1) {
        let mut parts = line.split_whitespace();
        let tick: u32 = parts.next().unwrap().parse().unwrap();
        let hash = u64::from_str_radix(parts.next().unwrap(), 16).unwrap();
        let _ = player.step(&mut sim);
        assert_eq!((sim.ticks(), sim.state_hash()), (tick, hash), "tick {tick} with seam {seam}");
    }
    calls.load(Ordering::Relaxed)
}

#[test]
fn the_default_seam_leaves_the_duel_hashes_unchanged() {
    let (image, rules, replay, hashes) = scenario("duel-routes");
    assert_eq!(replay_with_seam(&image, &rules, &replay, &hashes, false), 0);
    let calls = replay_with_seam(&image, &rules, &replay, &hashes, true);
    assert!(calls > 0, "the seam is called for moving units");
}
