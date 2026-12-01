//! The sim's read and write surface for the kinematic functions (steer, integrate, face_move).
//!
//! Each method is one of the reads or writes those functions make, or a sim-side helper they call
//! (flow field lookup, footprint and clearance checks, separation, effective speed, the cell-room
//! check, the refusal log, turning). The surface is recorded in docs/ENGINE_PORT_MAP.md; it shrinks
//! as the helpers move native in the pathing and combat steps.

use crate::arrays::{cell_of, Sim};
use crate::facing::angle_of;
use crate::fixed;
use crate::movement::isqrt;
use crate::rules::Refusal;

pub struct KinView<'a> {
    sim: &'a mut Sim,
}

impl Sim {
    pub fn kin(&mut self) -> KinView<'_> {
        KinView { sim: self }
    }
}

impl KinView<'_> {
    pub fn pos(&self, i: usize) -> (i32, i32) {
        (self.sim.pos_x[i], self.sim.pos_y[i])
    }

    pub fn vel(&self, i: usize) -> (i32, i32) {
        (self.sim.vel_x[i], self.sim.vel_y[i])
    }

    pub fn tgt(&self, i: usize) -> (i32, i32) {
        (self.sim.tgt_x[i], self.sim.tgt_y[i])
    }

    pub fn radius(&self, i: usize) -> i32 {
        self.sim.radius[i]
    }

    pub fn is_flying(&self, i: usize) -> bool {
        self.sim.flying[i] != 0
    }

    pub fn is_blocked(&self, i: usize) -> bool {
        self.sim.blocked[i] != 0
    }

    pub fn order_kind(&self, i: usize) -> u8 {
        self.sim.order_kind[i]
    }

    pub fn attack_order(&self, i: usize) -> i32 {
        self.sim.attack_order[i]
    }

    pub fn dest_id(&self, i: usize) -> u8 {
        self.sim.dests.id[i]
    }

    pub fn heading(&self, i: usize) -> i32 {
        self.sim.heading[i]
    }

    pub fn turn_step(&self, i: usize) -> i32 {
        self.sim.turn_step[i]
    }

    pub fn set_pos(&mut self, i: usize, x: i32, y: i32) {
        self.sim.pos_x[i] = x;
        self.sim.pos_y[i] = y;
    }

    pub fn set_vel(&mut self, i: usize, x: i32, y: i32) {
        self.sim.vel_x[i] = x;
        self.sim.vel_y[i] = y;
    }

    pub fn set_tgt(&mut self, i: usize, x: i32, y: i32) {
        self.sim.tgt_x[i] = x;
        self.sim.tgt_y[i] = y;
    }

    pub fn set_blocked(&mut self, i: usize, blocked: bool) {
        self.sim.blocked[i] = u8::from(blocked);
    }

    pub fn set_order_kind(&mut self, i: usize, kind: u8) {
        self.sim.order_kind[i] = kind;
    }

    pub fn grid_size(&self) -> (i32, i32) {
        (self.sim.grid.w as i32, self.sim.grid.h as i32)
    }

    pub fn walkable(&self, cx: i32, cy: i32) -> bool {
        self.sim.grid.walkable(cx, cy)
    }

    pub fn cur_field(&self) -> Option<usize> {
        self.sim.cur_field
    }

    pub fn field_dir(&self, slot: usize, cx: i32, cy: i32) -> Option<(i32, i32)> {
        self.sim.paths.field(slot).dir_fixed(cx, cy)
    }

    pub fn effective_speed(&self, i: usize) -> i32 {
        self.sim.effective_speed(i)
    }

    pub fn rooted(&self, i: usize) -> bool {
        self.sim.rooted(i)
    }

    pub fn separation(&self, i: usize) -> (i32, i32) {
        self.sim.separation(i)
    }

    pub fn friendly_footprint_at(&self, i: usize, x: i32, y: i32) -> bool {
        self.sim.friendly_footprint_at(i, x, y)
    }

    pub fn clearance_kept(&self, radius: i32, from_x: i32, from_y: i32, to_x: i32, to_y: i32) -> bool {
        self.sim.clearance_kept(radius, from_x, from_y, to_x, to_y)
    }

    pub fn cell_has_room(&self, x: i32, y: i32) -> bool {
        self.sim.cell_has_room(x, y)
    }

    pub fn refuse_cell_full(&mut self) {
        self.sim.refuse(Refusal::CellFull);
    }

    pub fn turn_toward(&mut self, i: usize, target: i32) {
        self.sim.turn_toward(i, target);
    }

    pub fn bearing_of(dx: i64, dy: i64) -> Option<i32> {
        angle_of(dx, dy)
    }

    pub fn isqrt64(n: i64) -> i64 {
        isqrt(n)
    }

    pub fn cell_of(world: i32) -> i32 {
        cell_of(world)
    }

    pub fn player(&self, i: usize) -> u8 {
        self.sim.player[i]
    }

    pub fn routed(&self, i: usize) -> u8 {
        self.sim.routed[i]
    }

    pub fn set_routed(&mut self, i: usize, routed: u8) {
        self.sim.routed[i] = routed;
    }

    pub fn set_cur_field(&mut self, slot: Option<usize>) {
        self.sim.cur_field = slot;
    }

    pub fn route_slot(&mut self, i: usize) -> usize {
        self.sim.route_slot(i)
    }

    pub fn field_unreachable(&self, slot: usize, x: i32, y: i32) -> bool {
        self.sim.paths.field(slot).unreachable_from(x, y)
    }

    pub fn field_want(&self, slot: usize) -> (i32, i32) {
        (self.sim.paths.want_x[slot], self.sim.paths.want_y[slot])
    }

    pub fn needs_route(&self, i: usize, x: i32, y: i32) -> bool {
        self.sim.needs_route(i, x, y)
    }

    pub fn dest_step(&self, i: usize) -> u8 {
        self.sim.dests.step[i]
    }

    pub fn set_dest_step(&mut self, i: usize, step: u8) {
        self.sim.dests.step[i] = step;
    }

    pub fn waypoint_at(&self, player: u8, id: u8, step: usize) -> Option<(i32, i32, bool)> {
        self.sim.waypoint_at(player, id, step)
    }

    pub fn waypoint_clear(&mut self, i: usize) {
        self.sim.waypoint_clear(i);
    }

    pub fn request_destination(&mut self, i: usize, player: u8) {
        self.sim.request_destination(i, player);
    }

    pub fn issue_attack_move(&mut self, i: usize, x: i32, y: i32) -> bool {
        self.sim.issue_order_kind(i, crate::ORDER_ATTACK_MOVE, x, y).is_ok()
    }

    pub fn waypoint_reach(&self) -> i64 {
        i64::from(fixed::from_milli(self.sim.attributed.rules.waypoint_reach_milli))
    }

    pub fn dist2(ax: i32, ay: i32, bx: i32, by: i32) -> i64 {
        crate::arrays::dist2(ax, ay, bx, by)
    }
}
