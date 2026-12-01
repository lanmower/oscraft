use std::fmt::Write as _;

fn hex(bytes: &[u8]) -> String {
    bytes.iter().fold(String::with_capacity(bytes.len() * 2), |mut s, b| {
        let _ = write!(s, "{b:02x}");
        s
    })
}

#[test]
#[ignore]
fn write_the_sim_start_trace() {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../../../scenarios/duel-routes");
    let image = std::fs::read(format!("{root}/duel-routes.osdt")).expect("the duel image");
    let rules = std::fs::read_to_string(format!("{root}/attr_rules.txt")).expect("the rules");
    let steps: u32 = std::env::var("TRACE_STEPS").ok().and_then(|s| s.parse().ok()).unwrap_or(0);
    let mut sim = sim::load(&image, 1024).expect("load the duel");
    assert!(sim.set_attr_rules_text(&rules), "the rules are accepted");
    if steps > 0 {
        let text = std::fs::read_to_string(format!("{root}/replays/duel-routes.replay")).expect("the replay");
        let rec = replay::Recording::parse(&text).expect("parse the replay");
        let mut player = replay::Replayer::new(rec, &sim).expect("start the replay");
        for _ in 0..steps {
            player.step(&mut sim).expect("step the replay");
        }
    }
    let mut out = String::new();
    for (label, bytes) in sim.state_hash_trace() {
        let _ = writeln!(out, "{label}\t{}", hex(&bytes));
    }
    let path = std::env::var("TRACE_OUT").expect("set TRACE_OUT to the output file");
    std::fs::write(path, out).expect("write the trace");
}
