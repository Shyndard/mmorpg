import {
  game,
  classes,
  skills,
  monsters,
  experience,
  distance,
  face,
  living,
  clearLine,
  setLevel,
  act,
  dt,
} from './data.js'
import { height, move } from '../shared/world.js'

function reward(sim, mob) {
  const amount = monsters[mob.type].xp
  for (const [id, last] of mob.participants) {
    const p = sim.players.get(id)
    if (
      !living(p) ||
      sim.time - last > game.participationWindow ||
      distance(p, mob) > game.rewardRadius ||
      !p.nextXp
    )
      continue
    p.xp += amount
    sim.emit({ op: 'xp', id, amount }, p)
    while (p.nextXp && p.xp >= p.nextXp) {
      p.xp -= p.nextXp
      setLevel(p, p.level + 1)
      if (!p.nextXp) p.xp = 0
      sim.emit({ op: 'level', id }, p)
    }
  }
  mob.participants.clear()
}

export function hit(sim, source, target, base, skill = -1) {
  if (
    !living(target) ||
    !living(source) ||
    source.kind === target.kind ||
    target.kind === 'npc' ||
    target.god
  )
    return
  const attacking = source.kind === 'player'
  const crit = Math.random() < game.criticalChance
  const scaling = attacking ? 1 + (source.level - 1) * experience.damagePerLevel : 1
  const amount = Math.round(base * scaling * (crit ? game.criticalMultiplier : 1))
  const p = attacking ? source : target
  p.recovery = game.recoveryDelay
  target.hp = Math.max(0, target.hp - amount)
  if (attacking) {
    target.participants.set(p.id, sim.time)
    if (!target.aggro || !living(sim.players.get(target.aggro))) target.aggro = p.id
  } else {
    p.resource = Math.min(p.maxResource, p.resource + (classes[p.job].onHurt || 0))
  }
  sim.emit({ op: 'hit', from: source.id, target: target.id, amount, crit, skill }, target)
  if (!target.hp) {
    act(target, 'dead', 0)
    if (attacking) {
      reward(sim, target)
      target.respawn = game.respawnDelay
      for (const player of sim.players.values()) if (player.auto === target.id) player.auto = null
    } else {
      p.auto = p.charge = p.input = null
      p.cast = 0
      p.vy = 0
      p.y = height(p.x, p.z)
    }
  } else if (!target.cast && !target.charge && target.anim !== 'attack') {
    act(target, 'hurt', game.hurtDuration)
  }
}

function reachable(p, mob, range) {
  return (
    living(mob) &&
    !mob.returning &&
    distance(p, mob) <= range &&
    Math.abs(p.y - mob.y) <= range &&
    clearLine(p, mob)
  )
}

function strike(sim, p, index, id) {
  const skill = skills[p.job][index]
  const target = sim.mobs.get(id)
  if (!skill.area && !skill.sprint) {
    if (!reachable(p, target, skill.range)) return sim.error(p, 'Votre cible est hors de portée.')
    face(p, target)
  }
  sim.emit({ op: 'fx', id: p.id, skill: index, target: skill.area || skill.sprint ? null : target.id }, p)
  act(p, 'attack', game.attackDuration, index)
  if (skill.area) {
    for (const m of sim.mobs.values()) if (reachable(p, m, skill.range)) hit(sim, p, m, skill.damage, index)
  } else if (skill.sprint) {
    p.sprint = skill.duration
    p.speed = game.speed * skill.sprint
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

export function useSkill(sim, p, index, id) {
  if (!living(p) || !Number.isInteger(index)) return
  const skill = skills[p.job][index]
  if (!skill || p.cast || p.gcd || p.charge) return
  if (p.cd[index]) return sim.error(p, 'Compétence en recharge.')
  if (p.resource < skill.cost) return sim.error(p, classes[p.job].resource + ' insuffisante.')
  const target = sim.mobs.get(id)
  if (!skill.area && !skill.sprint) {
    if (!living(target)) return sim.error(p, 'Sélectionnez un ennemi.')
    if (!reachable(p, target, skill.range)) return sim.error(p, 'Cible hors de portée ou à couvert.')
    p.auto = id
    face(p, target)
  }
  p.resource = Math.min(p.maxResource, p.resource - skill.cost + (skill.gain || 0))
  p.cd[index] = skill.cd
  p.gcd = game.globalCooldown
  if (skill.cast) {
    p.cast = skill.cast
    p.castTarget = id
    act(p, 'cast', skill.cast, index)
  } else strike(sim, p, index, id)
}

export function chargeStep(sim, p) {
  const { id, index } = p.charge
  const m = sim.mobs.get(id),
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
    if (clearLine(p, m)) {
      act(p, 'attack', game.attackDuration, index)
      hit(sim, p, m, skill.damage, index)
    }
  }
}

export function combatTick(sim, p) {
  if (p.cast > 0) {
    p.cast = Math.max(0, p.cast - dt)
    if (!p.cast) strike(sim, p, p.skill, p.castTarget)
    return
  }
  if (!p.auto || p.swing || p.action > 0 || p.charge) return
  const m = sim.mobs.get(p.auto)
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
  hit(sim, p, m, cls.damage)
}
