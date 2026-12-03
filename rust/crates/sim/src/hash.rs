use crate::arrays::{Sim, DEFAULT_PERCENT};
use crate::loader::Catalog;
use crate::pathfinding::Grid;

struct Fnv {
    h: u64,
    label: String,
    trace: Option<Trace>,
}

impl Fnv {
    fn new(trace: bool) -> Fnv {
        Fnv { h: 0xcbf2_9ce4_8422_2325, label: String::new(), trace: trace.then(Vec::new) }
    }

    fn at(&mut self, label: &str) {
        if self.trace.is_some() {
            self.label.clear();
            self.label.push_str(label);
        }
    }

    fn bytes(&mut self, b: &[u8]) {
        if let Some(t) = self.trace.as_mut() {
            t.push((self.label.clone(), b.to_vec()));
        }
        for &x in b {
            self.h = (self.h ^ u64::from(x)).wrapping_mul(0x0000_0100_0000_01b3);
        }
    }

    fn i32s(&mut self, v: &[i32]) {
        for x in v {
            self.bytes(&x.to_le_bytes());
        }
    }

    fn u32s(&mut self, v: &[u32]) {
        for x in v {
            self.bytes(&x.to_le_bytes());
        }
    }

    fn u64s(&mut self, v: &[u64]) {
        for x in v {
            self.bytes(&x.to_le_bytes());
        }
    }

    fn u16s(&mut self, v: &[u16]) {
        for x in v {
            self.bytes(&x.to_le_bytes());
        }
    }
}

pub type Trace = Vec<(String, Vec<u8>)>;

impl Sim {
    pub(crate) fn panel_fingerprint(&self) -> u64 {
        let mut h = Fnv::new(false);
        h.u64s(&[self.n as u64]);
        h.i32s(&self.hp);
        h.i32s(&self.hp_max);
        h.i32s(&self.shield);
        h.i32s(&self.energy);
        h.bytes(&self.alive);
        h.bytes(&self.player);
        h.i32s(&self.type_of);
        h.i32s(&self.abil_idx);
        h.i32s(&self.abil_cd);
        h.bytes(&self.abil_rank);
        h.i32s(&self.item_cd);
        h.u32s(&self.inv_kind);
        h.u32s(&self.inv_count);
        h.u32s(&self.stash_kind);
        h.u32s(&self.stash_count);
        h.u32s(&self.xp_total);
        h.u32s(&self.unit_kills);
        h.u32s(&self.unit_deaths);
        h.u32s(&self.unit_credits);
        h.i32s(&self.buff_kind);
        h.i32s(&self.buff_left);
        h.i32s(&self.resource_a);
        h.i32s(&self.resource_b);
        h.i32s(&[self.winner]);
        h.h
    }

    pub fn panel_generation(&mut self) -> u32 {
        let fingerprint = self.panel_fingerprint();
        if fingerprint != self.panel_seen {
            self.panel_seen = fingerprint;
            self.panel_gen = self.panel_gen.wrapping_add(1);
        }
        self.panel_gen
    }

    pub fn count_panel_rebuild(&mut self) {
        self.panel_rebuilds += 1;
    }

    pub fn panel_rebuilds(&self) -> u64 {
        self.panel_rebuilds
    }
}

pub(crate) fn catalog_digest(cat: &Catalog, grid: &Grid) -> u64 {
    crate::digest::catalog_digest(cat, grid)
}

impl Sim {
    fn walk_state(&self, trace: bool) -> (u64, Trace) {
        let mut h = Fnv::new(trace);
        h.at("cat_digest_cap_as_u64");
        h.u64s(&[self.cat_digest, self.cap as u64]);
        h.at("abil_on_as_u8_fog_as_u8");
        h.bytes(&[self.abil_on as u8, self.fog as u8]);
        let mut pool = Vec::new();
        crate::persist::pool_bytes(&self.paths, &mut pool);
        h.at("pool");
        h.bytes(&pool);
        h.at("n_as_u64_head_as_u64_ticks_as_u64");
        h.u64s(&[self.n as u64, self.head as u64, self.ticks as u64]);
        h.at("night_as_u8");
        h.bytes(&[self.night as u8]);
        h.at("day_cycle");
        h.u32s(&self.day_cycle);
        h.at("rng");
        h.u64s(&[self.rng]);
        h.at("log_len_as_u64_log_dropped");
        h.u64s(&[self.log_len as u64, self.log_dropped]);
        h.at("log_tick_log_len");
        h.u32s(&self.log_tick[..self.log_len]);
        h.at("log_unit_log_len");
        h.i32s(&self.log_unit[..self.log_len]);
        h.at("log_kind_log_len");
        h.bytes(&self.log_kind[..self.log_len]);
        h.at("log_x_log_len");
        h.i32s(&self.log_x[..self.log_len]);
        h.at("log_y_log_len");
        h.i32s(&self.log_y[..self.log_len]);
        for (name, table) in SPELL_TABLE_NAMES.into_iter().zip(self.spell.tables()) {
            h.at(name);
            h.i32s(table);
        }
        h.at("last_hit");
        h.u32s(&self.last_hit);
        h.at("bash_ready");
        h.u32s(&self.bash_ready);
        h.at("inv_kind");
        h.u32s(&self.inv_kind);
        h.at("inv_count");
        h.u32s(&self.inv_count);
        h.at("stash_kind");
        h.u32s(&self.stash_kind);
        h.at("stash_count");
        h.u32s(&self.stash_count);
        h.at("item_cd");
        h.i32s(&self.item_cd);
        h.at("inv_owner");
        h.bytes(&self.inv_owner);
        h.at("xp_total");
        h.u32s(&self.xp_total);
        h.at("xp_curve");
        h.u32s(&self.xp_curve);
        h.at("unit_kills");
        h.u32s(&self.unit_kills);
        h.at("unit_deaths");
        h.u32s(&self.unit_deaths);
        h.at("unit_credits");
        h.u32s(&self.unit_credits);
        h.at("hitter_id");
        h.i32s(&self.hitter_id);
        h.at("hitter_tick");
        h.u32s(&self.hitter_tick);
        h.at("dests_id");
        h.bytes(&self.dests.id);
        h.at("dests_step");
        h.bytes(&self.dests.step);
        h.at("aggro_target");
        h.i32s(&self.aggro.target);
        h.at("aggro_until");
        h.u32s(&self.aggro.until);
        h.at("aggro_invuln_until");
        h.u32s(&self.aggro.invuln_until);
        h.at("aggro_reduce_pct");
        h.bytes(&self.aggro.reduce_pct);
        h.at("aggro_heal");
        h.i32s(&self.aggro.heal);
        h.at("chase_target");
        h.i32s(&self.chase.target);
        h.at("chase_ret_kind");
        h.bytes(&self.chase.ret_kind);
        h.at("chase_ret_x");
        h.i32s(&self.chase.ret_x);
        h.at("chase_ret_y");
        h.i32s(&self.chase.ret_y);
        h.at("expiry_expires");
        h.u32s(&self.expiry.expires);
        h.at("order_memory_set");
        h.bytes(&self.order_memory.set);
        h.at("order_memory_x");
        h.i32s(&self.order_memory.x);
        h.at("order_memory_y");
        h.i32s(&self.order_memory.y);
        h.at("order_queue_len");
        h.bytes(&self.order_queue.len);
        h.at("order_queue_kind");
        h.bytes(&self.order_queue.kind);
        h.at("order_queue_x");
        h.i32s(&self.order_queue.x);
        h.at("order_queue_y");
        h.i32s(&self.order_queue.y);
        h.at("order_queue_target");
        h.i32s(&self.order_queue.target);
        h.at("groups_member");
        h.bytes(&self.groups.member);
        h.at("groups_anchor_x");
        h.i32s(&self.groups.anchor_x);
        h.at("groups_anchor_y");
        h.i32s(&self.groups.anchor_y);
        h.at("groups_waiting");
        h.bytes(&self.groups.waiting);
        h.at("groups_revive_at");
        h.u32s(&self.groups.revive_at);
        h.at("groups_heading");
        h.i32s(&self.groups.heading);
        h.at("grid_flags");
        h.bytes(&self.grid.flags);
        h.at("grid_tiles");
        h.bytes(&self.grid.tiles);
        h.at("props_len_as_u64");
        h.u64s(&[self.props.len() as u64]);
        for d in &self.props {
            h.at("d_id");
            h.u32s(&[d.id]);
            h.at("d_kind_to_le_bytes");
            h.bytes(&d.kind.to_le_bytes());
            h.at("d_x_d_y_d_rotation");
            h.i32s(&[d.x, d.y, d.rotation]);
        }
        if self.item_lock_until.iter().any(|&t| t != 0) {
            h.at("item_lock_until");
            h.u32s(&self.item_lock_until);
            h.at("item_lock_kind");
            h.u32s(&self.item_lock_kind);
        }
        if self.block_until.iter().any(|&t| t != 0) {
            h.at("block_until");
            h.u32s(&self.block_until);
        }
        let live_counters = self.counters.iter().filter(|(_, &v)| v != 0).count();
        if live_counters != 0 {
            h.at("live_counters_as_u64");
            h.u64s(&[live_counters as u64]);
            for ((unit, name), value) in self.counters.iter().filter(|(_, &v)| v != 0) {
                h.at("unit_as_u64_value_as_u64");
                h.u64s(&[*unit as u64, *value as u64]);
                h.at("name_as_bytes");
                h.bytes(name.as_bytes());
            }
        }
        if self.ground_next != 0 {
            h.at("ground_len_as_u64_ground_next_as_u64");
            h.u64s(&[self.ground.len() as u64, self.ground_next as u64]);
            for g in &self.ground {
                h.at("g_id_g_kind_g_count_u32_from_g_owner");
                h.u32s(&[g.id, g.kind, g.count, u32::from(g.owner)]);
                h.at("g_x_g_y");
                h.i32s(&[g.x, g.y]);
            }
        }
        if self.xp_rate.iter().any(|&r| r != DEFAULT_PERCENT) {
            let bytes: Vec<u8> = self.xp_rate.iter().flat_map(|r| r.to_le_bytes()).collect();
            h.at("bytes");
            h.bytes(&bytes);
        }
        if self.unit_scale.iter().any(|&s| s != DEFAULT_PERCENT) {
            let bytes: Vec<u8> = self.unit_scale.iter().flat_map(|s| s.to_le_bytes()).collect();
            h.at("bytes");
            h.bytes(&bytes);
        }
        if self.hold_fire.iter().any(|&f| f != 0) {
            h.at("hold_fire");
            h.bytes(&self.hold_fire);
        }
        if self.strike_on_move.iter().any(|&f| f != 0) {
            h.at("strike_on_move");
            h.bytes(&self.strike_on_move);
        }
        if self.turn_step.iter().any(|&t| t != 0) {
            h.at("turn_step");
            h.i32s(&self.turn_step);
            h.at("heading");
            h.i32s(&self.heading);
        }
        if self.move_tree_half >= 0 {
            h.at("move_tree_half");
            h.i32s(&[self.move_tree_half]);
            h.at("move_tree_regrow");
            h.u32s(&[self.move_tree_regrow]);
        }
        if !self.obstacles.is_empty() {
            h.at("obstacles_len_as_u64");
            h.u64s(&[self.obstacles.len() as u64]);
            h.at("tree_guard");
            h.i32s(&[self.tree_guard]);
            for o in &self.obstacles {
                h.at("o_x0_o_y0_o_w_o_h_o_prop");
                h.i32s(&[o.x0, o.y0, o.w, o.h, o.prop]);
                h.at("o_until");
                h.u32s(&[o.until]);
                h.at("o_alive_as_u8_o_temp_as_u8");
                h.bytes(&[o.alive as u8, o.temp as u8]);
            }
        }
        h.at("grid_heights");
        h.bytes(&self.grid.heights);
        h.at("grid_height_step");
        h.i32s(&[self.grid.height_step]);
        h.at("pos_x");
        h.i32s(&self.pos_x);
        h.at("pos_y");
        h.i32s(&self.pos_y);
        h.at("vel_x");
        h.i32s(&self.vel_x);
        h.at("vel_y");
        h.i32s(&self.vel_y);
        h.at("tgt_x");
        h.i32s(&self.tgt_x);
        h.at("tgt_y");
        h.i32s(&self.tgt_y);
        h.at("hp");
        h.i32s(&self.hp);
        h.at("hp_max");
        h.i32s(&self.hp_max);
        h.at("radius");
        h.i32s(&self.radius);
        h.at("speed");
        h.i32s(&self.speed);
        h.at("damage");
        h.i32s(&self.damage);
        h.at("armor");
        h.i32s(&self.armor);
        h.at("range_q");
        h.i32s(&self.range_q);
        h.at("range_sq");
        h.i32s(&self.range_sq);
        h.at("period");
        h.i32s(&self.period);
        h.at("cooldown");
        h.i32s(&self.cooldown);
        h.at("shield");
        h.i32s(&self.shield);
        h.at("shield_max");
        h.i32s(&self.shield_max);
        h.at("shield_timed");
        h.i32s(&self.shield_timed);
        h.at("shield_until");
        h.u32s(&self.shield_until);
        h.at("shield_lock");
        h.u32s(&self.shield_lock);
        h.at("heavy_hit");
        h.u32s(&self.heavy_hit);
        h.at("sight_cells");
        h.i32s(&self.sight_cells);
        h.at("player");
        h.bytes(&self.player);
        h.at("alive");
        h.bytes(&self.alive);
        h.at("type_of");
        h.i32s(&self.type_of);
        h.at("filter");
        h.u32s(&self.filter);
        h.at("response");
        h.bytes(&self.response);
        h.at("flying");
        h.bytes(&self.flying);
        h.at("targets");
        h.bytes(&self.targets);
        h.at("kind");
        h.bytes(&self.kind);
        h.at("blocked");
        h.bytes(&self.blocked);
        h.at("routed");
        h.bytes(&self.routed);
        h.at("order_kind");
        h.bytes(&self.order_kind);
        h.at("patrol_x");
        h.i32s(&self.patrol_x);
        h.at("patrol_y");
        h.i32s(&self.patrol_y);
        h.at("follow_target");
        h.i32s(&self.follow_target);
        h.at("amount");
        h.i32s(&self.amount);
        h.at("resource_a");
        h.i32s(&self.resource_a);
        h.at("resource_b");
        h.i32s(&self.resource_b);
        h.at("abil_idx");
        h.i32s(&self.abil_idx);
        h.at("abil_cd");
        h.i32s(&self.abil_cd);
        h.at("abil_rank");
        h.bytes(&self.abil_rank);
        h.at("energy");
        h.i32s(&self.energy);
        h.at("changed_at");
        h.u32s(&self.changed_at);
        h.at("trig_hit");
        h.bytes(&self.trig_hit);
        h.at("trig_spawn");
        h.bytes(&self.trig_spawn);
        h.at("trig_idle");
        h.bytes(&self.trig_idle);
        h.at("trig_death");
        h.bytes(&self.trig_death);
        h.at("trig_ready");
        h.bytes(&self.trig_ready);
        h.at("std_slice_from_ref_winner");
        h.i32s(std::slice::from_ref(&self.winner));
        h.at("buff_kind");
        h.i32s(&self.buff_kind);
        h.at("buff_left");
        h.i32s(&self.buff_left);
        h.at("aura_player");
        h.bytes(&self.aura_player);
        h.at("aura_left");
        h.i32s(&self.aura_left);
        h.at("aura_timer");
        h.i32s(&self.aura_timer);
        h.at("aura_period");
        h.i32s(&self.aura_period);
        h.at("aura_amt");
        h.i32s(&self.aura_amt);
        h.at("aura_rad");
        h.i32s(&self.aura_rad);
        h.at("aura_x");
        h.i32s(&self.aura_x);
        h.at("aura_y");
        h.i32s(&self.aura_y);
        h.at("aura_target");
        h.i32s(&self.aura_target);
        h.at("aura_caster");
        h.i32s(&self.aura_caster);
        h.at("m_alive");
        h.bytes(&self.m_alive);
        h.at("m_timer");
        h.i32s(&self.m_timer);
        h.at("m_caster");
        h.i32s(&self.m_caster);
        h.at("m_ability");
        h.i32s(&self.m_ability);
        h.at("m_target");
        h.i32s(&self.m_target);
        h.at("m_x");
        h.i32s(&self.m_x);
        h.at("m_y");
        h.i32s(&self.m_y);
        h.at("vis");
        h.bytes(&self.vis);
        h.at("channel_left");
        h.i32s(&self.channel_left);
        h.at("channel_ai");
        h.i32s(&self.channel_ai);
        h.at("channel_x");
        h.i32s(&self.channel_x);
        h.at("channel_y");
        h.i32s(&self.channel_y);
        h.at("channel_target");
        h.i32s(&self.channel_target);
        h.at("status_left");
        h.i32s(&self.status_left);
        h.at("slow_mul");
        h.i32s(&self.slow_mul);
        h.at("seen");
        h.bytes(&self.seen);
        h.at("seen_x");
        h.i32s(&self.seen_x);
        h.at("seen_y");
        h.i32s(&self.seen_y);
        h.at("has_seer_map_b_b_as_u8");
        h.bytes(&self.has_seer.map(|b| b as u8));
        h.at("team");
        h.bytes(&self.team);
        for a in self.alliance {
            h.at("a_to_le_bytes");
            h.bytes(&a.to_le_bytes());
        }
        for v in self.vision {
            h.at("v_to_le_bytes");
            h.bytes(&v.to_le_bytes());
        }
        h.at("controller");
        h.bytes(&self.controller);
        h.at("attributed_is_attributed");
        h.bytes(&self.attributed.is_attributed);
        if self.class_override.iter().any(|&c| c >= 0) {
            let bytes: Vec<u8> = self.class_override.iter().map(|&c| c as u8).collect();
            h.at("bytes");
            h.bytes(&bytes);
        }
        if self.hold_override.iter().any(|&c| c >= 0) {
            let bytes: Vec<u8> = self.hold_override.iter().map(|&c| c as u8).collect();
            h.at("bytes");
            h.bytes(&bytes);
        }
        if self.strike_target.iter().any(|&c| c >= 0) {
            h.at("strike_target");
            h.i32s(&self.strike_target);
        }
        if self.attack_order.iter().any(|&c| c >= 0) {
            h.at("attack_order");
            h.i32s(&self.attack_order);
        }
        if self.swing_left.iter().any(|&t| t > 0) || self.swing.active() {
            h.at("swing_target");
            h.i32s(&self.swing_target);
            h.at("swing_left");
            h.i32s(&self.swing_left);
            for table in self.swing.tables() {
                h.at("table");
                h.i32s(table);
            }
        }
        h.at("armour_scale");
        h.i32s(&self.armour_scale);
        h.at("speed_floor");
        h.i32s(&self.speed_floor);
        h.at("speed_cap");
        h.i32s(&self.speed_cap);
        h.at("miss_chance");
        h.i32s(&self.miss_chance);
        h.at("magic_keep");
        h.i32s(&self.magic_keep);
        h.at("damage_keep");
        h.i32s(&self.damage_keep);
        h.at("response_keep");
        h.i32s(&self.response_keep);
        h.at("researched");
        h.bytes(&self.researched);
        h.at("attributed_home_x");
        h.i32s(&self.attributed.home_x);
        h.at("attributed_home_y");
        h.i32s(&self.attributed.home_y);
        h.at("attributed_waiting");
        h.bytes(&self.attributed.waiting);
        h.at("attributed_respawn_at");
        h.u32s(&self.attributed.respawn_at);
        h.at("attributed_gold");
        h.i32s(&self.attributed.gold);
        h.at("attributed_mana_max");
        h.i32s(&self.attributed.mana_max);
        h.at("crate_digest_attr_bytes_attributed_rules");
        h.bytes(&crate::digest::attr_bytes(&self.attributed.rules, &self.attributed.defs));
        h.at("anon");
        h.u64s(&[
            self.stats.deaths as u64,
            self.stats.vision_refreshes as u64,
            self.stats.casts as u64,
            self.stats.casts_refused as u64,
            self.stats.missiles_lost as u64,
            self.stats.ability_damage as u32 as u64,
            self.stats.buffs_dropped as u64,
            self.stats.summoned as u64,
        ]);
        for c in self.stats.refused_by {
            h.at("c_as_u64");
            h.u64s(&[c as u64]);
        }
        h.at("stats_last_refusal_as_u8");
        h.bytes(&[self.stats.last_refusal as u8]);
        (h.h, h.trace.take().unwrap_or_default())
    }
}

impl Sim {
    pub fn state_hash(&self) -> u64 {
        self.walk_state(false).0
    }

    pub fn state_hash_trace(&self) -> Trace {
        self.walk_state(true).1
    }
}

const SPELL_TABLE_NAMES: [&str; 47] = ["upg", "smod", "applied", "tmod_code", "tmod_amt", "tmod_left", "tmod_key", "dot_src", "dot_key", "dot_amt", "dot_period", "dot_left", "dot_next", "dot_type", "zone_left", "zone_caster", "zone_ai", "zone_x", "zone_y", "zone_period", "zone_next", "zone_delay", "zone_rank", "zone_follow", "charge_n", "charge_t", "chain_left", "chain_caster", "chain_cur", "chain_prev", "chain_dmg", "chain_radius", "chain_type", "chain_wait", "chain_delay", "ill_out", "ill_in", "taunter", "hex_speed", "hits_taken", "hits_made", "status_flags", "stat_bounds", "disp_left", "disp_vx", "disp_vy", "blind_pct"];
