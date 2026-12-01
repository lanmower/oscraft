use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;

use replay::{Recording, Replayer};
use sim::{FaceSeam, KinematicSeams, UnitSeam};

const MAX_UNITS: usize = 1024;

fn check(dir: &str, seams: bool) -> usize {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../scenarios").join(dir);
    let image = std::fs::read(root.join("duel-routes.osdt")).or_else(|_| std::fs::read(root.join(format!("{dir}.osdt")))).expect("the image");
    let rules = std::fs::read_to_string(root.join("attr_rules.txt")).expect("the rules");
    let replay = std::fs::read_to_string(root.join("replays").join("duel-routes.replay")).expect("the replay");
    let hashes = std::fs::read_to_string(root.join("replays").join("duel-routes.hashes")).expect("the hashes");
    let mut sim = sim::load(&image, MAX_UNITS).expect("load");
    assert!(sim.set_attr_rules_text(&rules));
    let calls = Arc::new(AtomicUsize::new(0));
    if seams {
        let (a, b, c) = (calls.clone(), calls.clone(), calls.clone());
        let steer: UnitSeam = Arc::new(move |sim, i| {
            a.fetch_add(1, Ordering::Relaxed);
            sim.steer_unit(i);
        });
        let integrate: UnitSeam = Arc::new(move |sim, i| {
            b.fetch_add(1, Ordering::Relaxed);
            sim.integrate_unit(i);
        });
        let face: FaceSeam = Arc::new(move |sim, i, px, py| {
            c.fetch_add(1, Ordering::Relaxed);
            sim.face_unit(i, px, py);
        });
        let route: UnitSeam = {
            let d = calls.clone();
            Arc::new(move |sim, i| {
                d.fetch_add(1, Ordering::Relaxed);
                sim.route_for_unit(i);
            })
        };
        let walk: UnitSeam = {
            let e = calls.clone();
            Arc::new(move |sim, i| {
                e.fetch_add(1, Ordering::Relaxed);
                sim.walk_waypoint_unit(i);
            })
        };
        sim.set_kinematic_seams(KinematicSeams { steer: Some(steer), integrate: Some(integrate), face_move: Some(face), route_for: Some(route), walk_waypoint: Some(walk) });
    }
    let rec = Recording::parse(&replay).expect("parse");
    let mut player = Replayer::new(rec, &sim).expect("start");
    for line in hashes.lines().skip(1) {
        let mut parts = line.split_whitespace();
        let tick: u32 = parts.next().unwrap().parse().unwrap();
        let hash = u64::from_str_radix(parts.next().unwrap(), 16).unwrap();
        let _ = player.step(&mut sim);
        assert_eq!((sim.ticks(), sim.state_hash()), (tick, hash), "tick {tick} seams {seams}");
    }
    calls.load(Ordering::Relaxed)
}

#[test]
fn the_kinematic_seams_leave_the_duel_hashes_unchanged() {
    assert_eq!(check("duel-routes", false), 0);
    assert!(check("duel-routes", true) > 0, "the seams are called for moving units");
}
