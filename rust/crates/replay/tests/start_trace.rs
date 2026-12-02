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
    let scenario = std::env::var("SCENARIO").unwrap_or_else(|_| "duel-routes".to_owned());
    let root = format!("{}/../../../scenarios/{scenario}", env!("CARGO_MANIFEST_DIR"));
    let image = std::fs::read(format!("{root}/{scenario}.osdt")).expect("the image");
    let rules = std::fs::read_to_string(format!("{root}/attr_rules.txt")).expect("the rules");
    let steps: u32 = std::env::var("TRACE_STEPS").ok().and_then(|s| s.parse().ok()).unwrap_or(0);
    let max_units: usize = std::env::var("MAX_UNITS").ok().and_then(|s| s.parse().ok()).unwrap_or(1024);
    let mut sim = sim::load(&image, max_units).expect("load the scenario");
    assert!(sim.set_attr_rules_text(&rules), "the rules are accepted");
    if steps > 0 {
        let text = std::fs::read_to_string(format!("{root}/replays/{scenario}.replay")).expect("the replay");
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
