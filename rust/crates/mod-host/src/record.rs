use replay::{Command as Replayed, Recording};
use sim::Sim;

use crate::piccolo_host::{Cmd, PACK_TIMED_STAT_KEY};

pub enum Mapped {
    Replay(Replayed),
    Silent,
    Unmapped(String),
}

fn unmapped(cmd: &Cmd) -> Mapped {
    let text = format!("{cmd:?}");
    Mapped::Unmapped(text.split([' ', '(', '{']).next().unwrap_or_default().to_owned())
}

pub fn map(cmd: &Cmd, sim: &Sim) -> Mapped {
    use Cmd as C;
    let living = match cmd {
        C::Damage { caster, .. } => Some(*caster),
        C::Buff { unit, .. } | C::Cast { unit, .. } | C::Attack { unit, .. } | C::Follow { unit, .. } | C::UseItem { unit, .. } | C::Buy { unit, .. } | C::Sell { unit, .. } | C::Unstash { unit, .. } | C::MoveItem { unit, .. } | C::StashItem { unit, .. } | C::SkillUp { unit, .. } | C::AttackMove { unit, .. } | C::PackStash { unit } | C::Order { unit, .. } | C::Hold { unit } => Some(*unit),
        _ => None,
    };
    if living.is_some_and(|unit| !sim.alive(unit)) {
        return Mapped::Silent;
    }
    match cmd {
        C::Fx(_) => Mapped::Silent,
        C::Ui { body } => Mapped::Replay(Replayed::Ui { body: body.clone() }),
        C::Order { unit, x, y } => Mapped::Replay(Replayed::Order { unit: *unit, x: *x, y: *y }),
        C::Hold { unit } => Mapped::Replay(Replayed::Hold { unit: *unit }),
        C::Damage { caster, target, dmg } => Mapped::Replay(Replayed::Damage { caster: *caster, target: *target, dmg: *dmg }),
        C::Buff { unit, kind, ticks } => Mapped::Replay(Replayed::Buff { unit: *unit, kind: *kind, ticks: *ticks }),
        C::Cast { unit, slot, target, x, y } => Mapped::Replay(Replayed::Cast { unit: *unit, slot: *slot, target: *target, x: *x, y: *y }),
        C::UseItem { unit, slot, target, x, y } => Mapped::Replay(Replayed::UseItem { unit: *unit, slot: *slot, target: *target, x: *x, y: *y }),
        C::Buy { unit, item } => Mapped::Replay(Replayed::Buy { unit: *unit, item: *item }),
        C::Sell { unit, slot } => Mapped::Replay(Replayed::Sell { unit: *unit, slot: *slot }),
        C::Unstash { unit, slot } => Mapped::Replay(Replayed::Unstash { unit: *unit, slot: *slot }),
        C::PackStash { unit } => Mapped::Replay(Replayed::PackStash { unit: *unit }),
        C::Attack { unit, target } => Mapped::Replay(Replayed::Attack { unit: *unit, target: *target }),
        C::SetOwner { unit, player } => Mapped::Replay(Replayed::SetOwner { unit: *unit, player: *player }),
        C::SetFog { on } => Mapped::Replay(Replayed::Fog { on: *on }),
        C::GiveAbility { unit, slot, name } => Mapped::Replay(Replayed::GiveAbility { unit: *unit, slot: *slot, name: name.clone() }),
        C::AddGold { player, amount } => Mapped::Replay(Replayed::AddGold { player: *player, amount: *amount }),
        C::AddUnitGold { unit, amount } => Mapped::Replay(Replayed::AddUnitGold { unit: *unit, amount: *amount }),
        C::RemoveUnit { unit } => Mapped::Replay(Replayed::Remove { unit: *unit }),
        C::GiveItem { unit, item, count } => Mapped::Replay(Replayed::GiveItem { unit: *unit, item: *item, count: *count }),
        C::SkillUp { unit, slot } => Mapped::Replay(Replayed::SkillUp { unit: *unit, slot: *slot }),
        C::SetAlliance { a, b, kind } => Mapped::Replay(Replayed::SetAlliance { a: *a, b: *b, kind: *kind }),
        C::AddPlayer { player, controller } => Mapped::Replay(Replayed::AddPlayer { player: *player, controller: *controller }),
        C::RemovePlayer { player } => Mapped::Replay(Replayed::RemovePlayer { player: *player }),
        C::SetInvulnerable { unit, ticks } => Mapped::Replay(Replayed::Invulnerable { unit: *unit as u32, ticks: *ticks }),
        C::SetReduction { unit, pct } => Mapped::Replay(Replayed::Reduction { unit: *unit as u32, pct: *pct }),
        C::SetHealing { unit, hp_per_s } => Mapped::Replay(Replayed::Healing { unit: *unit as u32, hp_per_s: *hp_per_s }),
        C::SetRespawn { unit, delay_s } => Mapped::Replay(Replayed::SetRespawnDelay { unit: *unit, delay_s: *delay_s }),
        C::RespawnAs { unit, kind, heading } => Mapped::Replay(Replayed::RespawnAs { unit: *unit, kind: *kind, heading: *heading }),
        C::SetHome { unit, x, y } => Mapped::Replay(Replayed::SetHome { unit: *unit, x: *x, y: *y }),
        C::SetHoldOverride { unit, hold } => Mapped::Replay(Replayed::SetHoldOverride { unit: *unit, hold: *hold }),
        C::SetStrike { unit, target } => Mapped::Replay(Replayed::SetStrike { unit: *unit, target: *target }),
        C::TimedStat { unit, code, delta, ticks } => Mapped::Replay(Replayed::TimedStat { unit: *unit, code: *code, delta: *delta, ticks: *ticks, key: PACK_TIMED_STAT_KEY }),
        C::DropGround { item, count, x, y } => Mapped::Replay(Replayed::DropGround { item: *item, count: *count, x: *x, y: *y }),
        C::DropUnitItem { unit, slot, x, y } => Mapped::Replay(Replayed::DropUnitItem { unit: *unit, slot: *slot, x: *x, y: *y }),
        C::PickupGround { unit, id } => Mapped::Replay(Replayed::PickupGround { unit: *unit, id: *id }),
        C::RemoveGround { id } => Mapped::Replay(Replayed::RemoveGround { id: *id }),
        C::SetGroundCount { id, count } => Mapped::Replay(Replayed::SetGroundCount { id: *id, count: *count }),
        C::SetItemCharges { unit, slot, count } => Mapped::Replay(Replayed::SetItemCharges { unit: *unit, slot: *slot, count: *count }),
        C::ReplaceItem { unit, slot, item, count } => Mapped::Replay(Replayed::ReplaceItem { unit: *unit, slot: *slot, item: *item, count: *count }),
        C::SetItemOwner { unit, slot, player } => Mapped::Replay(Replayed::SetItemOwner { unit: *unit, slot: *slot, player: *player }),
        C::Spawn { index, x, y, owner, route } => Mapped::Replay(Replayed::Spawn { handle: 0, index: *index as u32, x: *x, y: *y, owner: *owner, route: *route }),
        C::DeclareSide { side } => Mapped::Replay(Replayed::DeclareSide { side: *side }),
        C::AttackMove { unit, x, y } => Mapped::Replay(Replayed::AttackMove { unit: *unit as u32, x: *x, y: *y }),
        C::SetTeam { player, team } => Mapped::Replay(Replayed::SetTeam { player: *player, team: *team }),
        C::SaveOrder { unit, x, y } => Mapped::Replay(Replayed::SaveOrder { unit: *unit, x: *x, y: *y }),
        C::RestoreOrder { unit } => Mapped::Replay(Replayed::RestoreOrder { unit: *unit }),
        C::Victory { player } => Mapped::Replay(Replayed::Victory { player: *player }),
        C::Defeat { player } => Mapped::Replay(Replayed::Defeat { player: *player }),
        other => unmapped(other),
    }
}

pub fn apply(recorder: &mut Option<Recording>, sim: &Sim, unmapped: &mut Vec<String>, mapped: Mapped) {
    let Some(recorder) = recorder.as_mut() else { return };
    match mapped {
        Mapped::Replay(command) => recorder.record_applied(sim, command),
        Mapped::Silent => {}
        Mapped::Unmapped(name) => {
            unmapped.push(name);
            recorder.mark_incomplete(sim.ticks());
        }
    }
}
