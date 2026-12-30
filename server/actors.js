import { limits } from './security.js'
import { hasMount, mounts } from '../shared/mounts.js'
import { dismount, ridingAllowed } from './mounts.js'
import { stepRaid } from './raid.js'
import zones from '../config/zones.json' with { type: 'json' }
import { dangerTier } from '../shared/rules.js'
import bosses from '../config/bosses.json' with { type: 'json' }
import { newProfile } from './progression.js'
import { blocked, height, flightHeight, move, swimming } from '../shared/world.js'
import {
  server,
  classes,
  monsters,
  game,
  act,
  living,
  setLevel,
  resetPlayer,
  place,
  distance,
  face,
  clearLine,
  dt,
} from './data.js'
import { hit, combatTick, chargeStep } from './combat.js'
import { clearGmPowers, ignoredByMobs, powers } from './powers.js'

export function player(id, { name, race, job, color }) {
  const p = {
    id,
    kind: 'player',
    world: 'frostvale',
    name,
    race,
    job,
    color,
    seq: 0,
    xp: 0,
    gathering: 0,
    invites: {},
    profile: newProfile(),
    profileDirty: true,
  }
  setLevel(p, 1)
  resetPlayer(p)
  clearGmPowers(p)
  return p
}

export function creature(id, type, x, z, boss = false) {
  const spec = monsters[type]
  const world = spec.world ?? 'frostvale'
  const aquatic = !!spec.aquatic
  const origin = place(x, z, aquatic, world)
  if (!origin) return null
  origin.world = world
  const outdoor = world !== 'plelan'
  const tier = outdoor ? dangerTier(origin.x, origin.z) : 0
  const zone = outdoor ? zones[tier] : { level: spec.level, hp: 1, damage: 1 }
  const level = Math.max(spec.level, zone.level)
  const hp = Math.round(spec.hp * zone.hp * game.mobHealth * (boss ? bosses.hpMultiplier : 1))
  const damage = spec.damage * zone.damage
  const name = boss ? (bosses.variants[type]?.name ?? spec.name) : spec.name
  return {
    ...origin,
    id,
    type,
    world,
    name,
    level,
    tier,
    damage,
    origin,
    boss,
    aquatic,
    shiny: !boss && Math.random() < game.shinyChance,
    wave: 0,
    spent: false,
    finalWave: false,
    hp,
    maxHp: hp,
    kind: 'mob',
    participants: new Map(),
    anim: 'idle',
    skill: -1,
    action: 0,
    aggro: null,
    returning: false,
    intruder: false,
    yaw: Math.random() * Math.PI * 2,
    wander: Math.random() * 3,
    swing: 0,
    slowTime: 0,
    stuck: 0,
    windup: 0,
    shot: null,
    dodge: 0,
  }
}

export function landNoclip(p) {
  if (!p) return
  p.noclip = false
  p.vy = 0
  p.jump = false
  if (
    !Number.isFinite(p.x) ||
    !Number.isFinite(p.z) ||
    blocked(p.x, p.z, 0.36, true, false, p.world)
  ) {
    const dest = p.world === 'plelan' ? { x: 0, z: 0 } : place(p.x, p.z, true)
    if (dest) {
      p.x = dest.x
      p.z = dest.z
    } else resetPlayer(p)
  }
  p.y = swimming(p.x, p.z, p.world) ? 0.12 : height(p.x, p.z, p.world)
}

export function stepPlayer(sim, p) {
  if (!living(p)) return
  const cls = classes[p.job]
  for (const key of ['action', 'swing', 'recovery', 'gcd', 'sprint', 'gathering'])
    p[key] = Math.max(0, p[key] - dt)
  for (let i = 0; i < p.cd.length; i++) p.cd[i] = Math.max(0, p.cd[i] - dt)
  if (!p.gm) clearGmPowers(p)
  else if (p.gmCd) for (const key of Object.keys(p.gmCd)) p.gmCd[key] = Math.max(0, p.gmCd[key] - dt)
  p.swim = swimming(p.x, p.z, p.world)
  p.slowTime = Math.max(0, p.slowTime - dt)
  if (p.mount != null && (!ridingAllowed(p, sim.time) || !hasMount(p, p.profile, p.mount))) dismount(p)
  if (p.noclip && !p.gm) landNoclip(p)
  if (p.noclip) {
    p.swim = false
    p.speed = game.noclipSpeed
    p.resource = Math.min(
      p.maxResource,
      p.resource + dt * cls.regen * (p.recovery ? game.combatRegen : game.restRegen),
    )
    if (!p.recovery) p.hp = Math.min(p.maxHp, p.hp + dt * game.recoveryRate * p.maxHp)
    if (p.input && sim.time - p.input.time > server.inputTimeout) p.input = null
    const input = p.input
    const moving = input && (input.x || input.z)
    p.jump = false
    p.charge = null
    if (input) {
      p.seq = input.seq
      if (!p.cut && !p.cast && !p.action && (!p.gathering || moving)) p.yaw = input.yaw
      if (moving) move(p, input.x * p.speed * dt, input.z * p.speed * dt)
      const climb = (input.rise ? 1 : 0) - (input.sink ? 1 : 0)
      p.vy = climb * p.speed
      const next = p.y + p.vy * dt
      p.y = flightHeight(p.x, p.z, p.world, next)
      if (p.y !== next) p.vy = 0
    } else p.vy = 0
    combatTick(sim, p)
    if (!p.action && !p.cast) {
      const anim = p.vy > 0 ? 'jump' : p.vy < 0 ? 'fall' : !moving ? 'idle' : 'run'
      act(p, anim, 0)
    }
    return
  }
  p.speed =
    (p.swim ? game.swim : p.sprint ? p.sprintSpeed : (mounts[p.mount]?.speed ?? game.speed)) *
    (p.slowTime ? 1 - p.slow : 1) *
    (p.gm && p.haste ? powers.haste : 1)
  p.resource = Math.min(
    p.maxResource,
    p.resource + dt * cls.regen * (p.recovery ? game.combatRegen : game.restRegen),
  )
  if (!p.recovery) p.hp = Math.min(p.maxHp, p.hp + dt * game.recoveryRate * p.maxHp)

  if (p.input && sim.time - p.input.time > server.inputTimeout) p.input = null
  const input = p.input
  const moving = input && (input.x || input.z)
  const ground = height(p.x, p.z, p.world)
  if (p.jump && input && !(p.jumpAt > sim.time) && !p.swim && p.vy === 0 && p.y <= ground + 0.01) {
    p.vy = game.jump
    p.jumpAt = sim.time + limits.jumpSeconds
  }
  p.jump = false
  if (p.charge) chargeStep(sim, p)
  else if (input) {
    p.seq = input.seq
    if (!p.cut && !p.cast && !p.action && (!p.gathering || moving)) p.yaw = input.yaw
    if (moving) move(p, input.x * p.speed * dt, input.z * p.speed * dt)
  }
  p.swim = swimming(p.x, p.z, p.world)
  if (p.mount != null && !ridingAllowed(p, sim.time)) dismount(p)
  if (p.swim) {
    p.vy = 0
    p.y = 0.12
  }
  const floor = p.swim ? 0.12 : height(p.x, p.z, p.world)
  if (!p.vy && p.y <= ground + 0.01 && ground - floor < 0.6) p.y = floor
  p.vy -= dt * (p.swim ? game.gravity * 0.28 : game.gravity)
  p.y += dt * p.vy
  if (p.y <= floor) {
    p.y = floor
    p.vy = 0
  }
  combatTick(sim, p)
  if (!p.action && !p.cast) {
    const anim = p.swim
      ? moving
        ? 'swim'
        : 'float'
      : p.vy > 0
        ? 'jump'
        : p.vy < 0
          ? 'fall'
          : p.charge
            ? 'run'
            : !moving
              ? 'idle'
              : input.strafe
                ? 'strafe'
                : Math.hypot(input.x, input.z) < 0.6
                  ? 'walk'
                  : 'run'
    act(p, anim, 0)
  }
}

function walk(m, dest, speed, anim) {
  const d = distance(m, dest)
  if (d < 0.08) return
  face(m, dest)
  const step = Math.min(d, speed * dt)
  move(m, Math.sin(m.yaw) * step, Math.cos(m.yaw) * step)
  // Slide along the less obstructed side when a trunk stops direct movement.
  if (distance(m, dest) > d - step * 0.95) {
    if (distance(m, dest) > d - step * 0.05) {
      const turn = m.yaw + (m.stuck < 1.4 ? 1 : -1) * Math.PI * 0.49
      move(m, Math.sin(turn) * step, Math.cos(turn) * step)
    }
    m.stuck += dt
  } else m.stuck = 0
  m.y = height(m.x, m.z, m.world)
  if (!m.action) m.anim = anim
}

export function stepMob(sim, m, nearby) {
  if (m.mega) return stepRaid(sim, m, nearby)
  if ((m.summon || m.rift) && !living(m)) {
    sim.mobs.delete(m.id)
    return
  }
  if (!living(m)) {
    m.respawn -= dt
    if (m.respawn <= 0) Object.assign(m, creature(m.id, m.type, m.origin.x, m.origin.z, m.boss))
    return
  }
  const stats = monsters[m.type]
  if (m.shot) {
    const shot = m.shot
    shot.left -= dt
    if (shot.left <= 0) {
      const victim = sim.players.get(shot.id) || sim.pets.get(shot.id)
      if (
        living(victim) &&
        !ignoredByMobs(victim) &&
        distance(m, victim) <= stats.range + 2 &&
        clearLine(m, victim)
      )
        hit(sim, m, victim, m.damage)
      m.shot = null
    }
  }
  m.action = Math.max(0, m.action - dt)
  m.swing = Math.max(0, m.swing - dt)
  m.slowTime = Math.max(0, m.slowTime - dt)
  if (!m.action) act(m, 'idle', 0)
  let target = sim.players.get(m.aggro) || sim.pets.get(m.aggro)
  if (ignoredByMobs(target)) {
    target = null
    m.aggro = null
  }
  if (m.summon) {
    // Reacquire within this room without resetting health at the outdoor leash.
    if (!living(target) || distance(m, target) === Infinity) {
      target = sim.players.get(sim.mobs.get(m.summon)?.aggro)
      m.aggro = target?.id
    }
    m.stuck = 0
  }
  if (!m.summon && m.aggro && (!living(target) || distance(target, m.origin) > game.leash)) {
    // Continue the encounter if another contributor is still fighting.
    target = null
    for (const [id, last] of m.participants) {
      const p = sim.players.get(id)
      if (
        living(p) &&
        !ignoredByMobs(p) &&
        sim.time - last < game.participationWindow &&
        distance(p, m.origin) <= game.leash
      ) {
        target = p
        m.aggro = p.id
        break
      }
    }
  }
  if (m.aggro && (!target || m.stuck > 3)) {
    m.aggro = null
    m.returning = true
    m.windup = m.dodge = m.wave = 0
    m.spent = m.finalWave = false
    m.stuck = 0
    m.participants.clear()
  }
  if (m.returning) {
    walk(m, m.origin, stats.speed * 1.3, 'run')
    if (distance(m, m.origin) < 0.2 || m.stuck > 3) {
      Object.assign(m, m.origin, { hp: m.maxHp, returning: false, stuck: 0, wander: 1, goal: null })
    }
    return
  }
  if (!target) {
    let best = stats.aggro
    for (const p of nearby) {
      if (p.kind !== 'player') continue
      const d = distance(p, m)
      if (living(p) && !ignoredByMobs(p) && d < best && clearLine(m, p)) {
        best = d
        target = p
        m.aggro = p.id
      }
    }
    if (!target)
      for (const pet of nearby) {
        if (pet.kind !== 'pet') continue
        const d = distance(pet, m)
        if (living(pet) && d < best && clearLine(m, pet)) {
          best = d
          target = pet
          m.aggro = pet.id
        }
      }
  }
  if (target) {
    face(m, target)
    const d = distance(m, target)
    const wave = bosses.shockwave
    if (
      m.boss &&
      (m.wave ||
        (!m.spent && m.hp <= m.maxHp * wave.threshold) ||
        (m.spent && !m.finalWave && m.hp <= m.maxHp * bosses.secondWave))
    ) {
      if (!m.wave) m.wave = wave.windup
      act(m, 'cast', m.wave)
      m.wave = Math.max(0, m.wave - dt)
      if (!m.wave) {
        if (m.spent) m.finalWave = true
        m.spent = true
        for (const p of nearby)
          if (
            p.kind === 'player' &&
            living(p) &&
            !ignoredByMobs(p) &&
            distance(p, m) <= wave.radius &&
            clearLine(m, p)
          )
            hit(sim, m, p, m.damage * wave.power)
      }
      return
    }
    const slow = m.slowTime ? 1 - m.slow : 1
    if (m.dodge > 0) {
      // Goblins strafe briefly after a strike.
      const speed = stats.speed * slow * dt
      move(m, Math.cos(m.yaw) * speed, -Math.sin(m.yaw) * speed)
      m.y = height(m.x, m.z, m.world)
      m.dodge -= dt
      if (!m.action) m.anim = 'strafe'
    } else if (d > stats.range || !clearLine(m, target)) {
      // A golem's heavy attack can be avoided by stepping out of reach.
      m.windup = 0
      const speed = stats.rushBeyond && d > stats.rushBeyond ? stats.rushSpeed : stats.speed
      walk(m, target, speed * slow, 'run')
    } else if (!m.swing) {
      if (stats.windup && m.windup < stats.windup) {
        act(m, 'cast', stats.windup - m.windup)
        m.windup += dt
        return
      }
      act(m, 'attack', game.attackDuration)
      m.windup = 0
      m.dodge = stats.dodgeTime || 0
      m.swing = stats.frenzyAt && m.hp / m.maxHp <= stats.frenzyAt ? stats.frenzyPeriod : stats.period
      if (stats.projectile) {
        m.shot = { id: target.id, left: stats.projectile }
        sim.emit(
          { op: 'fx', id: m.id, target: target.id, projectile: stats.projectile, color: stats.tint },
          m,
        )
      } else hit(sim, m, target, m.damage * (m.boss ? bosses.damageMultiplier : 1))
    }
    return
  }
  m.wander -= dt
  if (m.wander <= 0) {
    m.wander = 3 + Math.random() * 6
    m.stuck = 0
    const t = Math.random() * 2 * Math.PI,
      r = Math.random() * stats.wander
    m.goal = { world: m.world, x: m.origin.x + Math.sin(t) * r, z: m.origin.z + Math.cos(t) * r }
  }
  if (m.goal && m.stuck < 0.5 && distance(m, m.goal) > 0.1) walk(m, m.goal, game.wanderSpeed, 'walk')
}
