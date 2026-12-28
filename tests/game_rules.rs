use std::collections::BTreeMap;

use bevy_jayzee::games::moba::action::{encode, CourierOrder, RuleAction};
use bevy_jayzee::games::moba::game::Game;
use bevy_jayzee::games::moba::live::MobaEngine;
use bevy_jayzee::shell::plugin::{route_bot_orders, skip_carried_orders, BotRoutes};
use bevy_jayzee::shell::seam::{Engine, Order, OutEvent, ACT_ATTACK, ACT_BUY, ACT_CAST, ACT_SKILL, MAX_SEATS, ORDER_MOVE};
use jayzee_engine::adapter::load_native;
use jayzee_engine::bots::{BotWorld, Bots};
use jayzee_engine::grid::SOLID;
use jayzee_engine::world::ABILITY_SLOTS;

const TILE: i32 = 65_536;
const SECOND: u32 = 16;
const MINUTE: u32 = 60 * SECOND;
const ANCIENT_FILTER: i64 = 2048;
const NEUTRAL: u8 = 255;
const LONGEST_MATCH_MINUTES: u32 = 75;
const UNIT_SLOTS: usize = 1024;

fn load(pack: &str) -> MobaEngine {
    let dir = std::env::var("OSCRAFT_DIR").expect("OSCRAFT_DIR names the oscraft checkout");
    let image = std::fs::read(format!("{dir}/scenarios/{pack}/{pack}.osdt")).expect("the image");
    let rules = std::fs::read_to_string(format!("{dir}/scenarios/{pack}/attr_rules.txt")).expect("the rules");
    MobaEngine::new(load_native(&image, &rules, UNIT_SLOTS).expect("the pack loads"))
}

fn tick(engine: &mut MobaEngine, orders: &[Order]) {
    Engine::tick(engine, orders).expect("the match ticks");
}

fn wait(engine: &mut MobaEngine, ticks: u32) {
    for _ in 0..ticks {
        tick(engine, &[]);
    }
}

fn game(engine: &mut MobaEngine) -> Game<'_> {
    Game { w: &mut engine.world, r: &mut engine.rules }
}

fn hero_of(engine: &MobaEngine, seat: u8) -> usize {
    let world = &engine.world;
    (0..world.n).find(|&unit| world.is_hero(unit) && world.owner(unit) == seat).expect("the seat has a hero")
}

fn slot_of(engine: &mut MobaEngine, unit: usize, ability: &str) -> usize {
    game(engine).slot_of(unit, ability).expect("the unit has the ability")
}

fn open_ground(engine: &MobaEngine) -> (i32, i32) {
    let land = engine.terrain();
    let clear = |x: usize, y: usize| (y - 4..=y + 4).all(|cy| (x - 4..=x + 4).all(|cx| land.flags[cy * land.w + cx] & SOLID == 0));
    let (cx, cy) = (land.w / 2, land.h / 2);
    let (x, y) = (0..40usize).flat_map(|ring| [(cx + ring, cy), (cx - ring, cy), (cx, cy + ring), (cx, cy - ring), (cx + ring, cy + ring), (cx - ring, cy - ring)]).find(|&(x, y)| clear(x, y)).expect("open ground near the middle");
    (x as i32 * TILE, y as i32 * TILE)
}

fn rival_seat(engine: &MobaEngine) -> u8 {
    (1..MAX_SEATS as u8).find(|&seat| engine.team_of(seat) != engine.team_of(0)).expect("a rival seat")
}

fn duel(pack: &str, hero: &str, foe: &str) -> (MobaEngine, usize, usize) {
    let mut engine = load(pack);
    let rival = rival_seat(&engine);
    assert!(engine.seat_hero(0, hero) && engine.seat_hero(rival, foe), "both heroes are seated");
    wait(&mut engine, 2);
    let (mine, theirs) = (hero_of(&engine, 0), hero_of(&engine, rival));
    let (x, y) = open_ground(&engine);
    engine.world.set_position(mine, x, y);
    engine.world.set_position(theirs, x + TILE, y);
    tick(&mut engine, &[Order::new(0, mine as u32, ORDER_MOVE, x, y), Order::new(rival, theirs as u32, ORDER_MOVE, x + TILE, y)]);
    wait(&mut engine, 2);
    (engine, mine, theirs)
}

fn attack(unit: usize, target: usize) -> Order {
    Order { player: 0, unit: unit as u32, kind: ACT_ATTACK, x: 0, y: 0, aux: target as i32 }
}

fn strike_down(engine: &mut MobaEngine, hero: usize, victim: usize) -> bool {
    (0..20 * SECOND).any(|now| {
        let orders = if now % (4 * SECOND) == 0 { vec![attack(hero, victim)] } else { Vec::new() };
        tick(engine, &orders);
        engine.world.alive[victim] == 0
    })
}

fn fight(engine: &mut MobaEngine, hero: usize, victim: usize) -> String {
    let world = &engine.world;
    format!("hero at {:?} alive {}, victim at {:?} alive {} hp {} of {}, order {:?}, hero sees the victim {}", world.position(hero), world.alive[hero], world.position(victim), world.alive[victim], world.hp[victim], world.hp_max[victim], engine.order_of(hero as u32), engine.is_visible(0, victim as u32))
}

fn cast(engine: &mut MobaEngine, unit: usize, ability: &str) {
    let slot = slot_of(engine, unit, ability);
    engine.world.set_skill_rank(unit, slot, 1);
    engine.world.energy[unit] = 2000 * TILE;
    tick(engine, &[Order { player: 0, unit: unit as u32, kind: ACT_CAST, x: slot as i32, y: 0, aux: -1 }]);
}

fn winner(engine: &mut MobaEngine) -> Option<u8> {
    engine.hud(0);
    wait(engine, SECOND);
    engine.hud(0).winner
}

fn the_fall_of_an_ancient_wins(pack: &str) {
    for loser in 0..2u8 {
        let mut engine = load(pack);
        assert!(engine.seat_hero(0, "sven") || engine.seat_hero(0, "lina") || pack == "bota");
        wait(&mut engine, 32);
        assert_eq!(winner(&mut engine), None, "{pack}: nobody has won yet");
        let owned: Vec<usize> = (0..engine.world.n).filter(|&unit| engine.world.alive[unit] != 0 && engine.world.owner(unit) != NEUTRAL && engine.team_of(engine.world.owner(unit)) == loser).collect();
        let ancients: Vec<usize> = owned.into_iter().filter(|&unit| game(&mut engine).filter_bits(unit) & ANCIENT_FILTER != 0).collect();
        assert_eq!(ancients.len(), 1, "{pack}: side {loser} has one ancient");
        engine.world.remove_unit(ancients[0]);
        let after_the_ancient = winner(&mut engine);
        let buildings: Vec<usize> = (0..engine.world.n).filter(|&unit| engine.world.alive[unit] != 0 && engine.is_structure(unit as u32) && engine.world.owner(unit) != NEUTRAL && engine.team_of(engine.world.owner(unit)) == loser).collect();
        for &unit in &buildings {
            engine.world.remove_unit(unit);
        }
        let after_every_building = winner(&mut engine);
        assert_eq!(after_the_ancient, Some(1 - loser), "{pack}: side {loser} lost its ancient; once its other {} buildings went too, the winner was {after_every_building:?}", buildings.len());
    }
}

#[test]
fn moba_is_won_when_an_ancient_falls() {
    the_fall_of_an_ancient_wins("moba");
}

#[test]
fn bota_is_won_when_an_ancient_falls() {
    the_fall_of_an_ancient_wins("bota");
}

fn apart(pack: &str, hero: &str, foe: &str, tiles: i32) -> (MobaEngine, usize, usize) {
    let (mut engine, mine, theirs) = duel(pack, hero, foe);
    let (x, y) = open_ground(&engine);
    assert!(engine.world.set_position(theirs, x + tiles * TILE, y), "the foe stands {tiles} tiles off");
    let rival = rival_seat(&engine);
    tick(&mut engine, &[Order::new(rival, theirs as u32, ORDER_MOVE, x + tiles * TILE, y)]);
    engine.take_out();
    (engine, mine, theirs)
}

#[test]
fn a_ranged_arrow_leaves_before_its_hit_sounds() {
    let (mut engine, mine, theirs) = apart("moba", "drow_ranger", "sven", 6);
    let (mut arrow, mut sound) = (None, None);
    for now in 0..4 * SECOND {
        let orders = if now == 0 { vec![attack(mine, theirs)] } else { Vec::new() };
        tick(&mut engine, &orders);
        for event in engine.take_out() {
            match event {
                OutEvent::Effect(fx) if fx.kind == "attack_arrow" => arrow = arrow.or(Some(now)),
                OutEvent::Sound { to: Some(0), name, .. } if name.starts_with("hit_") => sound = sound.or(Some(now)),
                _ => {}
            }
        }
    }
    let (arrow, sound) = (arrow.expect("an arrow is shown"), sound.expect("the hit sounds"));
    assert!(sound >= arrow + 2, "six tiles of flight: the arrow left on tick {arrow}, the hit sounded on tick {sound}");
}

#[test]
fn spell_damage_makes_no_weapon_sound() {
    let (mut engine, mine, theirs) = apart("moba", "sven", "drow_ranger", 4);
    let slot = slot_of(&mut engine, mine, "sven_storm_bolt");
    tick(&mut engine, &[Order { player: 0, unit: mine as u32, kind: ACT_SKILL, x: slot as i32, y: 0, aux: -1 }]);
    engine.world.set_skill_rank(mine, slot, 1);
    engine.world.energy[mine] = 2000 * TILE;
    engine.take_out();
    let before = engine.world.hp[theirs];
    tick(&mut engine, &[Order { player: 0, unit: mine as u32, kind: ACT_CAST, x: slot as i32, y: 0, aux: theirs as i32 }]);
    let gap = (engine.world.position(theirs).0 - engine.world.position(mine).0) / TILE;
    let spent = 2000 * TILE - engine.world.energy[mine];
    let refused: Vec<String> = engine
        .take_out()
        .into_iter()
        .filter_map(|event| match event {
            OutEvent::Message { text, .. } => Some(text),
            _ => None,
        })
        .collect();
    let mut heard = Vec::new();
    let mut seen = Vec::new();
    for now in 0..2 * SECOND {
        if engine.world.hp[theirs] < before {
            break;
        }
        tick(&mut engine, &[]);
        let (at, to) = (engine.world.position(mine).0, engine.world.position(theirs).0);
        seen.push((now, at / 6554, to / 6554, (2000 * TILE - engine.world.energy[mine]) / TILE, engine.world.hp[theirs]));
        let gap = (engine.world.position(theirs).0 - engine.world.position(mine).0) / TILE;
        heard.extend(engine.take_out().into_iter().filter_map(|event| match event {
            OutEvent::Sound { to: Some(0), name, .. } if name.starts_with("hit_") => Some(format!("{name} on tick {now}, {gap} tiles apart")),
            _ => None,
        }));
    }
    assert!(engine.world.hp[theirs] < before, "the bolt lands");
    assert!(heard.is_empty(), "a spell sounded like a weapon: {heard:?}; {gap} tiles apart at the cast, {spent} energy spent by then, refusals {refused:?}, {} at the end, (tick, caster x, foe x, spent, foe hp) {seen:?}", 2000 * TILE - engine.world.energy[mine]);
}

#[test]
fn darkness_makes_it_night() {
    let (mut engine, stalker, _) = duel("moba", "night_stalker", "axe");
    assert!(!game(&mut engine).is_night(), "the match starts by day");
    cast(&mut engine, stalker, "night_stalker_darkness");
    wait(&mut engine, 3 * SECOND);
    assert!(engine.world.counter(stalker, "darkness_until") > 0, "darkness was cast");
    assert!(game(&mut engine).is_night(), "darkness makes it night");
}

fn neutral_answers_an_attack(kind: &str) {
    let (mut engine, hero, rival) = duel("moba", "sven", "axe");
    let (x, y) = engine.world.position(hero);
    engine.world.set_position(rival, x + 40 * TILE, y);
    game(&mut engine).cmd_spawn(kind, i64::from(x + TILE), i64::from(y), NEUTRAL);
    let known = engine.world.n;
    wait(&mut engine, 2);
    let creep = (0..engine.world.n).rev().find(|&unit| engine.world.alive[unit] != 0 && game(&mut engine).unit_kind(unit) == kind).unwrap_or_else(|| panic!("{kind} was spawned among {known} units"));
    engine.world.set_health(hero, 20_000 * TILE, 20_000 * TILE);
    engine.world.set_health(creep, 20_000 * TILE, 20_000 * TILE);
    tick(&mut engine, &[attack(hero, creep)]);
    let mut struck = false;
    let mut used = false;
    for _ in 0..20 * SECOND {
        tick(&mut engine, &[]);
        struck |= engine.world.hp[creep] < 19_990 * TILE;
        used |= (0..ABILITY_SLOTS).any(|slot| engine.world.abil_cd[creep * ABILITY_SLOTS + slot] > 0);
    }
    assert!(struck, "the hero hit {kind}");
    assert!(used, "{kind} never used its ability in 20 s under attack");
}

#[test]
fn a_centaur_khan_under_attack_stomps() {
    neutral_answers_an_attack("neutral_centaur_khan");
}

#[test]
fn roshan_under_attack_slams() {
    neutral_answers_an_attack("roshan");
}

#[test]
fn primal_split_gives_no_bonus_that_stays() {
    let (mut engine, hero, rival) = duel("moba", "brewmaster", "axe");
    let (x, y) = engine.world.position(hero);
    engine.world.set_position(rival, x + 40 * TILE, y);
    wait(&mut engine, SECOND);
    let before = engine.world.hp_max[hero] / TILE;
    cast(&mut engine, hero, "brewmaster_primal_split");
    let mut split = false;
    for _ in 0..25 * SECOND {
        tick(&mut engine, &[]);
        split |= engine.world.alive[hero] == 0;
    }
    assert!(split && engine.world.alive[hero] != 0, "the hero split and came back");
    assert_eq!(engine.world.hp_max[hero] / TILE, before, "the health limit is the one from before the split");
}

#[test]
fn a_first_kill_pays_the_killer_and_costs_the_victim() {
    let (mut engine, hero, victim) = duel("moba", "sven", "crystal_maiden");
    let rival = engine.world.owner(victim);
    let most = engine.world.hp_max[victim];
    engine.world.set_health(victim, TILE, most);
    let (mine, theirs) = (engine.world.gold(0), engine.world.gold(rival));
    let fell = strike_down(&mut engine, hero, victim);
    assert!(fell, "the victim fell: {}", fight(&mut engine, hero, victim));
    wait(&mut engine, 2);
    let (gained, lost) = (engine.world.gold(0) - mine, theirs - engine.world.gold(rival));
    println!("KILL_GOLD killer +{gained}, victim -{lost}");
    assert!(gained >= 309, "100 + 9 for level 1 and 200 for first blood, got {gained}");
    assert!((15..=30).contains(&lost), "30 gold for level 1, less passive gold, got {lost}");
}

#[test]
fn a_buyback_brings_the_hero_back_for_gold() {
    let (mut engine, hero, victim) = duel("moba", "sven", "crystal_maiden");
    let rival = engine.world.owner(victim);
    engine.world.add_resources(rival, 5000, 0);
    let most = engine.world.hp_max[victim];
    engine.world.set_health(victim, TILE, most);
    let fell = strike_down(&mut engine, hero, victim);
    assert!(fell, "the victim fell: {}", fight(&mut engine, hero, victim));
    wait(&mut engine, 4);
    let gold = engine.world.gold(rival);
    tick(&mut engine, &[encode(rival, victim as u32, &RuleAction::Buyback)]);
    wait(&mut engine, 4);
    let paid = gold - engine.world.gold(rival);
    println!("BUYBACK paid {paid}");
    assert!(engine.world.alive[victim] != 0, "the hero is back");
    assert!((140..=150).contains(&paid), "50 * (1 + (100 + 1.5 * level^2) / 50) is 150 at level 1, less passive gold, paid {paid}");
}

#[test]
fn runes_come_on_time_and_pay() {
    let mut engine = load("moba");
    assert!(engine.seat_hero(0, "sven"));
    wait(&mut engine, 4);
    let hero = hero_of(&engine, 0);
    let mut rounds = Vec::new();
    for round in 0..3 {
        let runes: Vec<(String, i64, i64)> = game(&mut engine).ground_items().into_iter().filter(|row| row.name.starts_with("bottle_")).map(|row| (row.name, row.x, row.y)).collect();
        println!("RUNES round {round} tick {} {runes:?}", engine.tick_number());
        for (name, x, y) in &runes {
            let gold = engine.world.gold(0);
            engine.world.set_position(hero, *x as i32, *y as i32);
            wait(&mut engine, SECOND);
            println!("RUNE {name} gold {}", engine.world.gold(0) - gold);
            rounds.push((round, name.clone(), engine.world.gold(0) - gold));
        }
        let left = game(&mut engine).ground_items().into_iter().filter(|row| row.name.starts_with("bottle_")).count();
        assert_eq!(left, 0, "round {round}: every rune is picked up by a hero standing on it");
        let next = (engine.tick_number() / (2 * MINUTE) + 1) * 2 * MINUTE + 4;
        while engine.tick_number() < next {
            tick(&mut engine, &[]);
        }
    }
    let paid = |round: usize| rounds.iter().filter(|row| row.0 == round && row.1 == "bottle_bounty").map(|row| row.2).collect::<Vec<_>>();
    assert!(!paid(0).is_empty() && paid(0).iter().all(|gold| (100..=110).contains(gold)), "the first bounty pays 100: {rounds:?}");
    assert_eq!(paid(1).len(), 1, "one bounty rune at 2:00: {rounds:?}");
    assert!((54..=64).contains(&paid(1)[0]), "50 + 2 a minute at 2:00: {rounds:?}");
    assert_eq!(rounds.iter().filter(|row| row.0 == 1).count(), 2, "a bounty and a power rune at 2:00: {rounds:?}");
}

#[test]
fn the_courier_brings_a_stashed_item() {
    let mut engine = load("moba");
    assert!(engine.seat_hero(0, "sven"));
    wait(&mut engine, 4 * SECOND);
    let hero = hero_of(&engine, 0);
    engine.world.add_resources(0, 2000, 0);
    let boots = engine.world.cat.item_index("boots").expect("boots");
    tick(&mut engine, &[Order { player: 0, unit: hero as u32, kind: ACT_BUY, x: 0, y: 0, aux: boots as i32 }]);
    wait(&mut engine, SECOND);
    engine.take_out();
    let slot = game(&mut engine).unit_items(hero).into_iter().find(|row| row.name == "boots").expect("the hero bought boots at its start").slot;
    tick(&mut engine, &[encode(0, hero as u32, &RuleAction::StashItem { slot: slot as u8 })]);
    engine.take_out();
    wait(&mut engine, 2);
    let held: Vec<String> = game(&mut engine).unit_items(hero).into_iter().map(|row| row.name).collect();
    let stashed: Vec<String> = game(&mut engine).unit_stash(hero).into_iter().map(|row| row.name).collect();
    assert!(stashed.iter().any(|name| name == "boots"), "the boots are in the stash: held {held:?}, stash {stashed:?}, messages {:?}", engine.take_out());
    let (x, y) = open_ground(&engine);
    engine.world.set_position(hero, x, y);
    engine.world.set_health(hero, 20_000 * TILE, 20_000 * TILE);
    tick(&mut engine, &[encode(0, hero as u32, &RuleAction::Courier(CourierOrder::Transfer))]);
    let came = (0..2 * MINUTE).find(|_| {
        tick(&mut engine, &[]);
        game(&mut engine).unit_items(hero).iter().any(|row| row.name == "boots")
    });
    println!("COURIER delivered after {came:?} ticks");
    assert!(came.is_some(), "the courier brought the boots within two minutes");
}

fn lane_creeps(engine: &MobaEngine) -> usize {
    (0..engine.world.n).filter(|&unit| engine.world.alive[unit] != 0 && engine.world.owner(unit) != NEUTRAL && engine.is_mobile(unit as u32) && !engine.world.is_hero(unit)).count()
}

fn waves_keep_coming_for_an_hour(pack: &str) {
    let mut engine = load(pack);
    let mut last_new_unit = 0;
    let mut used = engine.world.n;
    for now in 0..60 * MINUTE {
        tick(&mut engine, &[]);
        if engine.world.n > used {
            used = engine.world.n;
            last_new_unit = now;
        }
        if now % (5 * MINUTE) == 0 {
            println!("WAVES {pack} {} min, {} lane units alive, {used} of {UNIT_SLOTS} unit slots used", now / MINUTE, lane_creeps(&engine));
        }
    }
    let alive = lane_creeps(&engine);
    assert!(alive > 6, "{pack}: {alive} lane units are left after an hour; the last new unit came at minute {} and {used} of {UNIT_SLOTS} slots are used", last_new_unit / MINUTE);
}

#[test]
fn moba_waves_keep_coming_for_an_hour() {
    waves_keep_coming_for_an_hour("moba");
}

#[test]
fn bota_waves_keep_coming_for_an_hour() {
    waves_keep_coming_for_an_hour("bota");
}

fn bots_play_to_the_end(pack: &str) {
    let mut engine = load(pack);
    let seats: Vec<u8> = (0..MAX_SEATS as u8).collect();
    engine.draft_heroes(&seats);
    let mut bots = Bots::default();
    bots.sync(&seats);
    let terrain = engine.terrain();
    let mut routes = BotRoutes::default();
    let mut events: BTreeMap<String, usize> = BTreeMap::new();
    let mut won = None;
    for now in 0..LONGEST_MATCH_MINUTES * MINUTE {
        let mut orders = engine.bot_orders(&mut bots, now);
        route_bot_orders(&engine, &terrain, &seats, &mut orders, &mut routes);
        skip_carried_orders(&engine, &seats, &mut orders, &mut routes, now);
        tick(&mut engine, &orders);
        for event in engine.take_out() {
            let name = match event {
                OutEvent::Event { name, .. } => format!("event {name}"),
                OutEvent::Sound { name, .. } => format!("sound {name}"),
                OutEvent::Effect(fx) => format!("effect {}", fx.kind),
                OutEvent::Message { .. } => "message".to_owned(),
                OutEvent::Camera { .. } => "camera".to_owned(),
            };
            *events.entry(name).or_default() += 1;
        }
        let view = engine.hud(0);
        if now % (5 * MINUTE) == 0 || view.winner.is_some() {
            let count = engine.world.n;
            let mut standing = [0; 2];
            let mut ancients = [0; 2];
            for unit in 0..count {
                let owner = engine.world.owner(unit);
                if engine.world.alive[unit] == 0 || owner == NEUTRAL || !engine.is_structure(unit as u32) {
                    continue;
                }
                let side = usize::from(engine.team_of(owner));
                standing[side] += 1;
                ancients[side] += usize::from(game(&mut engine).filter_bits(unit) & ANCIENT_FILTER != 0);
            }
            let rows: Vec<String> = view.scoreboard.iter().map(|row| format!("{} L{} {}/{}/{} cs{} g{} i{}", row.hero, row.level, row.kills, row.deaths, row.assists, row.last_hits, row.gold, row.items.len())).collect();
            println!("MATCH {pack} {} min kills {:?} structures {standing:?} ancients {ancients:?} unit slots used {count} of {UNIT_SLOTS} winner {:?} | {}", now / MINUTE, view.kills, view.winner, rows.join(" | "));
        }
        if view.winner.is_some() {
            won = view.winner;
            break;
        }
    }
    println!("MATCH_EVENTS {pack} {events:?}");
    assert!(won.is_some(), "{pack}: no winner in {LONGEST_MATCH_MINUTES} minutes");
}

#[test]
fn ten_bots_play_moba_to_a_winner() {
    bots_play_to_the_end("moba");
}

#[test]
fn ten_bots_play_bota_to_a_winner() {
    bots_play_to_the_end("bota");
}
