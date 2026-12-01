use std::sync::atomic::{AtomicU32, Ordering};
use std::time::Instant;

use crate::arrays::Sim;
use crate::*;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum System {
    Rebucket,
    Vision,
    Paths,
    Buffs,
    Healers,
    Projectiles,
    Units,
}

pub const SYSTEM_COUNT: usize = 7;
pub const COST_BUCKET_US: u64 = 2;
pub const COST_BUCKETS: usize = 2048;

const ZERO: AtomicU32 = AtomicU32::new(0);
const ROW: [AtomicU32; COST_BUCKETS] = [ZERO; COST_BUCKETS];
static COSTS: [[AtomicU32; COST_BUCKETS]; SYSTEM_COUNT] = [ROW; SYSTEM_COUNT];

fn record(system: System, cost_us: u64) {
    let bucket = usize::try_from(cost_us / COST_BUCKET_US)
        .unwrap_or(COST_BUCKETS - 1)
        .min(COST_BUCKETS - 1);
    COSTS[system as usize][bucket].fetch_add(1, Ordering::Relaxed);
}

#[cfg(not(all(target_arch = "wasm32", target_os = "unknown")))]
fn clock() -> Option<Instant> {
    Some(Instant::now())
}

#[cfg(all(target_arch = "wasm32", target_os = "unknown"))]
fn clock() -> Option<Instant> {
    None
}

fn lap(system: System, since: Option<Instant>) -> Option<Instant> {
    let now = clock()?;
    if let Some(since) = since {
        record(system, u64::try_from(now.duration_since(since).as_micros()).unwrap_or(u64::MAX));
    }
    Some(now)
}

impl Sim {
    pub const TICK_SYSTEMS: [&'static str; SYSTEM_COUNT] = [
        "rebucket",
        "vision",
        "paths",
        "buffs",
        "healers",
        "projectiles",
        "units",
    ];
    pub const TICK_COST_BUCKET_US: u64 = COST_BUCKET_US;
    pub const TICK_COST_BUCKETS: usize = COST_BUCKETS;

    pub fn tick_cost_bucket(system: usize, bucket: usize) -> u32 {
        match COSTS.get(system).and_then(|row| row.get(bucket)) {
            Some(n) => n.load(Ordering::Relaxed),
            None => 0,
        }
    }

    pub fn tick(&mut self) {
        self.tick_with_cadence(true, true);
    }

    pub fn tick_with_cadence(&mut self, run_paths: bool, run_vision: bool) {
        let mut mark = clock();
        self.in_tick = true;
        self.rebucket();
        mark = lap(System::Rebucket, mark);
        if run_vision && self.fog && self.ticks % VIS_PERIOD == 0 {
            self.refresh_vision();
        }
        mark = lap(System::Vision, mark);
        if run_paths {
            self.paths.tick(&self.grid);
        }
        mark = lap(System::Paths, mark);
        self.tick_statuses();
        self.tick_buffs();
        mark = lap(System::Buffs, mark);
        self.tick_healers();
        mark = lap(System::Healers, mark);
        self.tick_projectiles();
        mark = lap(System::Projectiles, mark);
        self.tick_timed_life();
        self.tick_obstacles();
        self.tick_respawns();
        self.tick_groups();
        self.tick_spells();
        self.advance_order_queue();
        for i in 0..self.n {
            if self.alive[i] == 0 {
                continue;
            }
            let before = (self.pos_x[i], self.pos_y[i], self.tgt_x[i], self.tgt_y[i]);
            if self.abil_on {
                self.tick_cooldowns(i);
            }
            self.fire_triggers(i);
            if self.alive[i] == 0 {
                continue;
            }
            self.tick_swing(i);
            self.regen_shield(i);
            self.regen_health(i);
            self.tick_healing(i);
            if self.channel_left[i] > 0 {
                self.tick_channel(i);
                continue;
            }
            if self.stunned(i) {
                self.vel_x[i] = 0;
                self.vel_y[i] = 0;
                continue;
            }
            if self.order_kind[i] == ORDER_HOLD || self.engaged(i) || (self.swing_busy(i) && !self.strikes_on_move(i)) {
                self.separate(i);
            } else if let Some(seam) = self.movement_seam.clone() {
                seam(self, i, before);
            } else {
                self.step_movement(i, before);
            }
            if (self.pos_x[i], self.pos_y[i], self.tgt_x[i], self.tgt_y[i]) != before {
                self.touch(i);
            }
            self.note_idle(i);
            self.attack(i);
        }
        self.fire_destroyed();
        lap(System::Units, mark);
        self.in_tick = false;
        self.ticks = self.ticks.wrapping_add(1);
    }

    pub fn set_movement_seam(&mut self, seam: Option<crate::arrays::MovementSeam>) {
        self.movement_seam = seam;
    }

    pub fn step_movement(&mut self, i: usize, before: (i32, i32, i32, i32)) {
        self.attack_chase(i);
        if !self.chasing(i) {
            self.run_walk_waypoint(i);
        }
        self.advance_follow(i);
        self.run_route_for(i);
        self.run_steer(i);
        self.run_integrate(i);
        self.advance_patrol(i);
        if !self.turns_to_strike(i) {
            self.run_face_move(i, before.0, before.1);
        }
    }

    pub fn set_kinematic_seams(&mut self, seams: KinematicSeams) {
        self.kinematic_seams = seams;
    }

    fn run_route_for(&mut self, i: usize) {
        match self.kinematic_seams.route_for.clone() {
            Some(seam) => seam(self, i),
            None => self.route_for(i),
        }
    }

    fn run_walk_waypoint(&mut self, i: usize) {
        match self.kinematic_seams.walk_waypoint.clone() {
            Some(seam) => seam(self, i),
            None => self.walk_waypoint(i),
        }
    }

    pub fn route_for_unit(&mut self, i: usize) {
        self.route_for(i);
    }

    pub fn walk_waypoint_unit(&mut self, i: usize) {
        self.walk_waypoint(i);
    }

    fn run_steer(&mut self, i: usize) {
        match self.kinematic_seams.steer.clone() {
            Some(seam) => seam(self, i),
            None => self.steer(i),
        }
    }

    fn run_integrate(&mut self, i: usize) {
        match self.kinematic_seams.integrate.clone() {
            Some(seam) => seam(self, i),
            None => self.integrate(i),
        }
    }

    fn run_face_move(&mut self, i: usize, px: i32, py: i32) {
        match self.kinematic_seams.face_move.clone() {
            Some(seam) => seam(self, i, px, py),
            None => self.face_move(i, px, py),
        }
    }

    pub fn steer_unit(&mut self, i: usize) {
        self.steer(i);
    }

    pub fn integrate_unit(&mut self, i: usize) {
        self.integrate(i);
    }

    pub fn face_unit(&mut self, i: usize, px: i32, py: i32) {
        self.face_move(i, px, py);
    }

    pub(crate) fn tick_cooldowns(&mut self, i: usize) {
        for slot in 0..ABILITY_SLOTS {
            let idx = i * ABILITY_SLOTS + slot;
            if self.abil_cd[idx] > 0 {
                self.abil_cd[idx] -= 1;
                if self.abil_cd[idx] == 0 {
                    self.trig_ready[idx] = 1;
                }
            }
        }
        for key in i * crate::inventory::INV_SLOTS..(i + 1) * crate::inventory::INV_SLOTS {
            self.item_cd[key] = (self.item_cd[key] - 1).max(0);
        }
    }
}