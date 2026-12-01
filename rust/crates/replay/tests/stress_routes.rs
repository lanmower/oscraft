use std::path::{Path, PathBuf};

use replay::{Command, Recording, Replayer};
use sim::fixed;

const IMAGE: &str = "stress-routes.osdt";
const MAX_UNITS: usize = 4096;
const TICKS: u32 = 1280;
const SEATS: u8 = 10;
const PER_SEAT: usize = 300;
const SEAT_X: [i32; 5] = [6, 30, 54, 78, 102];
const SEAT_Y: [i32; 2] = [6, 26];
const GATHER: (i32, i32) = (65, 22);

fn pack() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../scenarios/stress-routes")
}

fn load(image: &[u8], rules: &str) -> sim::Sim {
    let mut sim = sim::load(image, MAX_UNITS).expect("load the stress image");
    assert!(sim.set_attr_rules_text(rules), "the rules are accepted");
    sim
}

fn record(image: &[u8], rules: &str) -> (String, String) {
    let mut sim = load(image, rules);
    let mut rec = Recording::new(IMAGE, MAX_UNITS, &sim);
    let kind = sim.catalog().unit_index("tender").expect("the tender kind") as u32;
    for player in 0..SEATS {
        let (x0, y0) = (SEAT_X[(player % 5) as usize], SEAT_Y[(player / 5) as usize]);
        let mut placed = 0;
        'cells: for dy in 0..16 {
            for dx in 0..20 {
                if placed == PER_SEAT {
                    break 'cells;
                }
                let x = fixed::from_int(x0 + dx) + fixed::HALF;
                let y = fixed::from_int(y0 + dy) + fixed::HALF;
                if rec.apply(&mut sim, Command::SpawnFor { player, kind, x, y }) {
                    placed += 1;
                }
            }
        }
        assert_eq!(placed, PER_SEAT, "seat {player} takes {PER_SEAT} units");
    }
    for player in 0..SEATS {
        let x = fixed::from_int(GATHER.0) + fixed::HALF;
        let y = fixed::from_int(GATHER.1) + fixed::HALF;
        assert!(rec.apply(&mut sim, Command::OrderAll { player, x, y }), "seat {player} is ordered");
    }
    let mut hashes = vec![(sim.ticks(), sim.state_hash())];
    for _ in 0..TICKS {
        rec.tick(&mut sim, true, true);
        hashes.push((sim.ticks(), sim.state_hash()));
    }
    let table: String = hashes.iter().map(|(tick, hash)| format!("{tick} {hash:016x}\n")).collect();
    (rec.render(&sim), table)
}

fn image() -> Vec<u8> {
    osdt_data::generate(&pack()).expect("compile the stress-routes pack")
}

fn rules() -> String {
    std::fs::read_to_string(pack().join("attr_rules.txt")).expect("read the stress-routes rules")
}

#[test]
#[ignore]
fn write_the_stress_recording() {
    let (replay, table) = record(&image(), &rules());
    let out = pack().join("replays");
    std::fs::create_dir_all(&out).expect("the replays directory");
    std::fs::write(pack().join("stress-routes.osdt"), image()).expect("write the image");
    std::fs::write(out.join("stress-routes.replay"), replay).expect("write the replay");
    std::fs::write(out.join("stress-routes.hashes"), table).expect("write the hashes");
}

#[test]
fn the_committed_stress_recording_replays_every_tick_hash() {
    let image = image();
    let rules = rules();
    let out = pack().join("replays");
    let replay = std::fs::read_to_string(out.join("stress-routes.replay")).expect("the committed replay");
    let table = std::fs::read_to_string(out.join("stress-routes.hashes")).expect("the committed hashes");
    let (fresh_replay, fresh_table) = record(&image, &rules);
    assert_eq!(fresh_table, table, "the committed hashes are the recorder's output");
    assert_eq!(fresh_replay, replay, "the committed replay is the recorder's output");
    let expected: Vec<(u32, u64)> = table
        .lines()
        .map(|line| {
            let mut parts = line.split_whitespace();
            (parts.next().unwrap().parse().unwrap(), u64::from_str_radix(parts.next().unwrap(), 16).unwrap())
        })
        .collect();
    let mut sim = load(&image, &rules);
    let rec = Recording::parse(&replay).expect("parse the replay");
    let mut player = Replayer::new(rec, &sim).expect("start the replay");
    for &(tick, hash) in &expected[1..] {
        player.step(&mut sim).expect("replay a tick");
        assert_eq!((sim.ticks(), sim.state_hash()), (tick, hash), "tick {tick}");
    }
}
