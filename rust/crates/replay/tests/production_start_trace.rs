use std::fmt::Write as _;

fn hex(bytes: &[u8]) -> String {
    bytes.iter().fold(String::with_capacity(bytes.len() * 2), |mut s, b| {
        let _ = write!(s, "{b:02x}");
        s
    })
}

#[test]
#[ignore]
fn write_the_production_start_trace() {
    let root = format!("{}/../../../scenarios/production-routes", env!("CARGO_MANIFEST_DIR"));
    let image = std::fs::read(format!("{root}/production-routes.osdt")).expect("the image");
    let rules = std::fs::read_to_string(format!("{root}/attr_rules.txt")).expect("the rules");
    let steps: u32 = std::env::var("TRACE_STEPS").ok().and_then(|s| s.parse().ok()).unwrap_or(0);
    let mut sim = sim::load(&image, 1024).expect("load the production");
    assert!(sim.set_attr_rules_text(&rules), "the rules are accepted");
    let text = std::fs::read_to_string(format!("{root}/replays/production-routes-mod.replay")).expect("the mod-hosted replay");
    let rec = replay::Recording::parse(&text).expect("parse the mod-hosted replay");
    let mut player = replay::Replayer::new(rec, &sim).expect("start the mod-hosted replay");
    for _ in 0..steps {
        player.step(&mut sim).expect("step the mod-hosted replay");
    }
    let mut out = String::new();
    for (label, bytes) in sim.state_hash_trace() {
        let _ = writeln!(out, "{label}\t{}", hex(&bytes));
    }
    let path = std::env::var("TRACE_OUT").expect("set TRACE_OUT to the output file");
    std::fs::write(path, out).expect("write the trace");
}
