import { dismount } from './mounts.js'
import { endCut } from './woodcutting.js'
import raid from '../config/raid.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import { contribute } from './social.js'
import { unlocked, killXp } from '../shared/rules.js'
import bosses from '../config/bosses.json' with { type: 'json' }
import talents from '../config/talents.json' with { type: 'json' }
import defense from '../config/defense.json' with { type: 'json' }
import { inTown, height, move } from '../shared/world.js'
import { act, classes, clearLine, distance, dt, experience, face, game, living, skills } from './data.js'
import { rewardKill, grantXp } from './progression.js'
import { ignoredByMobs } from './powers.js'

// Only an explicit hostile target can opt an attack into PvP. Recheck
// allegiance, protection and life at impact, including delayed casts.
export function enemy(sim, p, id, pvp) {
  const mob = sim.mobs.get(id)
  if (mob) return mob.returning || distance(p, mob) === Infinity ? null : mob
  if (p.instance) return null
  const other = pvp && sim.players.get(id)
  if (
    !living(other) ||
    other === p ||
    other.world !== p.world ||
    (other.hidden && !p.gm) ||
    other.instance ||
    other.god ||
    other.protectedUntil > sim.time ||
    (p.party && p.party === other.party) ||
    (p.guild && p.guild === other.guild)
  )
    return null
  return other
}

function ownerOf(sim, entity) {
  if (entity.kind === 'player') return entity
  if (entity.kind === 'pet') return sim.players.get(entity.owner)
  return null
}

function reward(sim, mob) {
  const recipients = new Set(),
    guilds = new Set()
  for (const [id, last] of mob.participants) {
    const p = sim.players.get(id)
    if (!living(p) || sim.time - last > game.participationWindow || distance(p, mob) > game.rewardRadius)
      continue
    rewardKill(sim, p, mob)
    recipients.add(p)
    if (p.guild) guilds.add(p.guild)
    for (const member of p.party?.members || []) {
      const ally = sim.players.get(member)
      if (living(ally) && distance(ally, mob) <= social.xpRadius) recipients.add(ally)
    }
  }
  for (const p of recipients) grantXp(sim, p, killXp(p.level, mob))
  for (const team of guilds) {
    contribute(sim, team, 'kill')
    if (mob.type === 6 || mob.type === 7) contribute(sim, team, 'octopus')
    if (mob.mega && !mob.dungeon) contribute(sim, team, 'vesper')
    if (mob.boss) contribute(sim, team, 'boss')
    if (mob.level >= 5) contribute(sim, team, 'elite')
  }
  mob.participants.clear()
}

export function hit(sim, source, target, base, skill = -1, lethal = false) {
  if (target && distance(source, target) === Infinity) return
  if (source.instance || target?.instance) {
    if (!source.dungeon || source.instance !== target?.instance) return
  }
  if (target?.shield && !lethal) return
  if (!living(target) || !living(source) || target.kind === 'npc' || target.god) return
  if (target.kind === 'guard') return
  if (source.kind === 'mob' && ignoredByMobs(target)) return
  const pvp = source.kind === 'player' && target.kind === 'player'
  if (pvp) {
    if (!enemy(sim, source, target.id, true)) return
    if (target.lastOpponent !== source.id || !target.recovery)
      sim.clients
        .get(target.id)
        ?.send({ op: 'log', text: source.name + ' vous attaque en JcJ !', channel: 'JcJ' })
    target.lastOpponent = source.id
    source.protectedUntil = 0
    source.recovery = game.recoveryDelay
    if (source.world !== 'plelan' && (inTown(source.x, source.z) || inTown(target.x, target.z))) {
      if (source.wantedUntil <= sim.time)
        sim.clients
          .get(source.id)
          ?.send({ op: 'log', text: 'Agression en ville ! La garde vous poursuit.', channel: 'Garde' })
      source.wantedUntil = sim.time + defense.wantedSeconds
    }
  } else if (source.kind === target.kind) return
  if (source.kind === 'player' && target.kind === 'pet') return
  if (source.kind === 'pet' && target.kind === 'player') return
  const attacker = ownerOf(sim, source)
  const victim = ownerOf(sim, target)
  const attackingPlayer = !!attacker && target.kind === 'mob'
  if (source.kind === 'mob' && victim && !source.mega && !source.summon) {
    const gap = Math.min(game.maxGap, Math.max(0, source.level - victim.level))
    base *= game.mobDamage * game.gapDamage ** gap
  }
  if (attackingPlayer && !target.mega && !target.summon) {
    const gap = Math.min(game.maxGap, Math.max(0, target.level - attacker.level))
    base /= game.gapArmor ** gap
  }
  const crit =
    source.kind !== 'guard' && !source.mega && Math.random() < (attacker?.crit ?? game.criticalChance)
  if (victim) base *= 1 - (victim.armor || 0) * (target.kind === 'pet' ? 0.4 : 1)
  if (victim && victim.wardUntil > sim.time) base *= 1 - victim.ward
  const scaling = attackingPlayer || pvp ? 1 + (attacker.level - 1) * experience.damagePerLevel : 1
  if (source.kind === 'player' && skill >= 0) {
    const effects = [skills[source.job][skill]]
    for (const id of source.profile.learned) {
      const effect = talents.passives[source.job][talents.nodes[id].passive]
      if (
        effect?.skill === skill &&
        (!effect.slowed || target.slowTime) &&
        (!effect.sprinting || source.sprint) &&
        (!effect.below || target.hp < target.maxHp * effect.below)
      )
        effects.push(effect)
    }
    for (const effect of effects) {
      base *= 1 + (effect.bonus || 0)
      source.hp = Math.min(source.maxHp, source.hp + (effect.heal || 0))
      source.resource = Math.min(source.maxResource, source.resource + (effect.refund || 0))
    }
    base += source.damage - classes[source.job].damage
  }
  let amount = Math.max(1, Math.round(base * scaling * (crit ? game.criticalMultiplier : 1)))
  if (victim) {
    if (target === victim && victim.cut) endCut(sim, victim, 'Une attaque interrompt la récolte !')
    victim.recovery = game.recoveryDelay
  }
  const execute = target.kind === 'mob' && attacker?.gm && (lethal || attacker.smite)
  if (execute) amount = target.hp
  else if (target.mega) {
    // Even a coordinated burst must leave time for each phase's opening cast.
    const phases = (target.dungeon ? raid.dungeon : raid).phases
    const floor = phases[target.phase + 1]?.threshold || 0
    amount = Math.min(amount, Math.max(0, target.hp - Math.floor(target.maxHp * floor)))
    if (!amount) return
  }
  if (victim) dismount(victim)
  if (attacker) dismount(attacker)
  target.hp = Math.max(0, target.hp - amount)
  if (attackingPlayer) {
    attacker.recovery = game.recoveryDelay
    target.participants.set(attacker.id, sim.time)
    if (target.summon) sim.mobs.get(target.summon)?.participants.set(attacker.id, sim.time)
    if (skills[source.job]?.[skill]?.taunt || !target.aggro || !living(sim.players.get(target.aggro)))
      target.aggro = attacker.id
  } else if (victim?.kind === 'player') {
    victim.resource = Math.min(victim.maxResource, victim.resource + (classes[victim.job].onHurt || 0))
  }
  sim.emit({ op: 'hit', from: source.id, target: target.id, amount, crit, skill }, target)
  if (!target.hp) {
    act(target, 'dead', 0)
    if (target.kind === 'mob') {
      if (source.kind === 'guard') target.participants.clear()
      else if (!target.summon) reward(sim, target)
      target.wave = 0
      if (target.mega) target.pattern = null
      target.respawn = target.mega ? raid.respawn : target.boss ? bosses.respawn : game.respawnDelay
      for (const player of sim.players.values()) if (player.auto === target.id) player.auto = null
    } else if (target.kind === 'player') {
      target.wantedUntil = 0
      for (const player of sim.players.values()) {
        if (player.auto === target.id) player.auto = null
        if (player.charge?.id === target.id) player.charge = null
        if (player.castTarget === target.id) player.cast = 0
      }
      target.auto = target.charge = target.input = null
      target.cast = 0
      target.vy = 0
      target.y = height(target.x, target.z, target.world)
    } else if (target.kind === 'pet') {
      target.dead = true
      const owner = sim.players.get(target.owner)
      if (owner) sim.error(owner, target.name + ' est tombé. Ramenez-le chez Joël.')
    }
  } else if (!target.mega && !target.cast && !target.charge && target.anim !== 'attack') {
    act(target, 'hurt', game.hurtDuration)
  }
}

function reachable(p, mob, range) {
  return (
    living(mob) &&
    (!mob.hidden || p.gm) &&
    !mob.returning &&
    distance(p, mob) <= range &&
    Math.abs(p.y - mob.y) <= range &&
    clearLine(p, mob)
  )
}

function restore(sim, p, ally, skill, index) {
  let power = skill.restore * (p.healPower || 1),
    refund = 0
  for (const key of p.profile.learned) {
    const passive = talents.passives[p.job][talents.nodes[key].passive]
    if (passive?.skill !== index || (passive.below && ally.hp >= ally.maxHp * passive.below)) continue
    power *= 1 + (passive.healing || 0)
    refund += passive.refund || 0
  }
  if (skill.ward) {
    ally.ward = skill.ward
    ally.wardUntil = sim.time + skill.duration
  }
  const amount = Math.min(
    ally.maxHp - ally.hp,
    Math.round(power * (1 + (p.level - 1) * experience.damagePerLevel)),
  )
  if (amount <= 0) return
  ally.hp += amount
  p.resource = Math.min(p.maxResource, p.resource + refund)
  sim.emit({ op: 'heal', id: ally.id, amount: Math.ceil(amount), from: p.id }, ally)
  if (p !== ally)
    for (const m of sim.mobs.values()) {
      const last = m.participants.get(ally.id)
      if (
        living(m) &&
        last !== undefined &&
        sim.time - last <= game.participationWindow &&
        distance(p, m) <= game.rewardRadius
      ) {
        m.participants.set(p.id, sim.time)
        p.recovery = game.recoveryDelay
      }
    }
}

function strike(sim, p, index, id, pvp) {
  const skill = skills[p.job][index]
  const healing = skill.restore && (skill.area || !skill.damage || (!pvp && !sim.mobs.has(id)))
  const target = healing ? sim.players.get(id) : enemy(sim, p, id, pvp)
  if (!skill.area && !skill.sprint) {
    if (!reachable(p, target, skill.range)) return sim.error(p, 'Votre cible est hors de portée.')
    if (p !== target) face(p, target)
  }
  sim.emit(
    {
      op: 'fx',
      healing: !!healing,
      x: p.x,
      z: p.z,
      id: p.id,
      skill: index,
      target: skill.area || skill.sprint ? null : target.id,
    },
    p,
  )
  act(p, 'attack', game.attackDuration, index)
  if (healing) {
    for (const ally of skill.area ? sim.players.values() : [target])
      if ((!skill.area || (p.auto !== ally.id && ally.auto !== p.id)) && reachable(p, ally, skill.range))
        restore(sim, p, ally, skill, index)
  } else if (skill.area) {
    // Splash damage affects monsters and the designated opponent only.
    const targets = [...sim.mobs.values()]
    if (target?.kind === 'player') targets.push(target)
    for (const m of targets)
      if (reachable(p, m, skill.range)) {
        if (skill.slow) {
          m.slow = skill.slow
          m.slowTime = skill.duration
        }
        hit(sim, p, m, skill.damage, index)
      }
  } else if (skill.sprint) {
    p.sprint = skill.duration
    p.speed = p.sprintSpeed = game.speed * skill.sprint
  } else if (skill.chargeSpeed) {
    p.charge = { id, index }
  } else {
    if (skill.slow) {
      target.slow = skill.slow
      target.slowTime = skill.duration
    }
    hit(sim, p, target, skill.damage, index)
  }
}

export function useSkill(sim, p, index, id, pvp = false) {
  if (!living(p) || !Number.isInteger(index)) return
  const skill = skills[p.job][index]
  if (!skill || p.cast || p.gcd || p.charge) return
  if (!unlocked(p.profile.learned, index))
    return sim.error(p, 'Apprenez cette compétence dans les talents (T).')
  if (p.cd[index]) return sim.error(p, 'Compétence en recharge.')
  if (p.resource < skill.cost) return sim.error(p, classes[p.job].resource + ' insuffisante.')
  if (!skill.area && !skill.sprint) {
    if (skill.restore && id == null) id = p.id
    const healing = skill.restore && (!skill.damage || !pvp) && sim.players.has(id)
    const target = healing ? sim.players.get(id) : skill.damage ? enemy(sim, p, id, pvp) : null
    if (!living(target))
      return sim.error(p, skill.restore ? 'Sélectionnez un allié en vie.' : 'Sélectionnez un ennemi.')
    if (!reachable(p, target, skill.range)) return sim.error(p, 'Cible hors de portée ou à couvert.')
    if (!healing) p.auto = id
    if (p !== target) face(p, target)
  }
  dismount(p)
  p.resource = Math.min(p.maxResource, p.resource - skill.cost + (skill.gain || 0))
  p.cd[index] = skill.cd
  p.gcd = game.globalCooldown
  if (skill.cast) {
    p.cast = skill.cast
    p.castTarget = id
    p.castPvp = pvp
    act(p, 'cast', skill.cast, index)
  } else strike(sim, p, index, id, pvp)
}

export function chargeStep(sim, p) {
  const { id, index } = p.charge
  const m = enemy(sim, p, id, true),
    skill = skills[p.job][index]
  if (!living(m) || m.returning) {
    p.charge = null
    return
  }
  face(p, m)
  const d = distance(p, m)
  const step = Math.min(d - 1.6, skill.chargeSpeed * dt)
  if (step > 0) {
    move(p, Math.sin(p.yaw) * step, Math.cos(p.yaw) * step)
    if (distance(p, m) >= d - 0.01) {
      p.charge = null
      return
    }
  }
  if (distance(p, m) <= 1.62) {
    p.charge = null
    if (reachable(p, m, 1.65)) {
      act(p, 'attack', game.attackDuration, index)
      hit(sim, p, m, skill.damage, index)
    }
  }
}

export function combatTick(sim, p) {
  if (p.cast > 0) {
    p.cast = Math.max(0, p.cast - dt)
    if (!p.cast) strike(sim, p, p.skill, p.castTarget, p.castPvp)
    return
  }
  if (!p.auto || p.swing || p.action > 0 || p.charge) return
  const m = enemy(sim, p, p.auto, true)
  if (!living(m) || m.returning || distance(p, m) > game.targetDistance) {
    p.auto = null
    return
  }
  const cls = classes[p.job]
  if (!reachable(p, m, cls.range)) return
  face(p, m)
  act(p, 'attack', game.attackDuration)
  p.swing = cls.period
  p.resource = Math.min(p.maxResource, p.resource + (cls.onAttack || 0))
  sim.emit({ op: 'fx', id: p.id, skill: -1, target: m.id }, p)
  hit(sim, p, m, p.damage)
}
