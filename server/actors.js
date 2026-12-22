import { height, move } from '../shared/world.js'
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

export function player(id, { name, race, job, color }) {
  const p = { id, kind: 'player', name, race, job, color, seq: 0, xp: 0 }
  setLevel(p, 1)
  resetPlayer(p)
  return p
}

export function creature(id, type, x, z) {
  const origin = place(x, z)
  if (!origin) return null
  const { hp, name, level } = monsters[type]
  return {
    ...origin,
    id,
    type,
    name,
    level,
    origin,
    hp,
    maxHp: hp,
    kind: 'mob',
    participants: new Map(),
    anim: 'idle',
    skill: -1,
    action: 0,
    aggro: null,
    returning: false,
    yaw: Math.random() * Math.PI * 2,
    wander: Math.random() * 3,
    swing: 0,
    slowTime: 0,
    stuck: 0,
    windup: 0,
    dodge: 0,
  }
}

export function stepPlayer(sim, p) {
  if (!living(p)) return
  const cls = classes[p.job]
  for (const key of ['action', 'swing', 'recovery', 'gcd', 'sprint']) p[key] = Math.max(0, p[key] - dt)
  for (let i = 0; i < p.cd.length; i++) p.cd[i] = Math.max(0, p.cd[i] - dt)
  if (!p.sprint) p.speed = game.speed
  p.resource = Math.min(p.maxResource, p.resource + dt * cls.regen)
  if (!p.recovery) p.hp = Math.min(p.maxHp, p.hp + dt * game.recoveryRate * p.maxHp)

  if (p.input && sim.time - p.input.time > server.inputTimeout) p.input = null
  const input = p.input
  const moving = input && (input.x || input.z)
  const ground = height(p.x, p.z)
  if (p.jump && p.vy === 0 && p.y <= ground + 0.01) p.vy = game.jump
  p.jump = false
  if (p.charge) chargeStep(sim, p)
  else if (input) {
    p.seq = input.seq
    if (!p.cast && !p.action) p.yaw = input.yaw
    if (moving) move(p, input.x * p.speed * dt, input.z * p.speed * dt)
  }
  const floor = height(p.x, p.z)
  if (!p.vy && p.y <= ground + 0.01 && ground - floor < 0.6) p.y = floor
  p.vy -= dt * game.gravity
  p.y += dt * p.vy
  if (p.y <= floor) {
    p.y = floor
    p.vy = 0
  }
  combatTick(sim, p)
  if (!p.action && !p.cast) {
    const anim =
      p.vy > 0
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
  m.y = height(m.x, m.z)
  if (!m.action) m.anim = anim
}

export function stepMob(sim, m) {
  if (!living(m)) {
    m.respawn -= dt
    if (m.respawn <= 0) Object.assign(m, creature(m.id, m.type, m.origin.x, m.origin.z))
    return
  }
  const stats = monsters[m.type]
  m.action = Math.max(0, m.action - dt)
  m.swing = Math.max(0, m.swing - dt)
  m.slowTime = Math.max(0, m.slowTime - dt)
  if (!m.action) act(m, 'idle', 0)
  let target = sim.players.get(m.aggro)
  if (m.aggro && (!living(target) || distance(target, m.origin) > game.leash)) {
    // Continue the encounter if another contributor is still fighting.
    target = null
    for (const [id, last] of m.participants) {
      const p = sim.players.get(id)
      if (living(p) && sim.time - last < game.participationWindow && distance(p, m.origin) <= game.leash) {
        target = p
        m.aggro = p.id
        break
      }
    }
  }
  if (m.aggro && (!target || m.stuck > 3)) {
    m.aggro = null
    m.returning = true
    m.windup = m.dodge = 0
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
    for (const p of sim.players.values()) {
      const d = distance(p, m)
      if (living(p) && d < best && clearLine(m, p)) {
        best = d
        target = p
        m.aggro = p.id
      }
    }
  }
  if (target) {
    face(m, target)
    const d = distance(m, target)
    const slow = m.slowTime ? 1 - m.slow : 1
    if (m.dodge > 0) {
      // Goblins strafe briefly after a strike.
      const speed = stats.speed * slow * dt
      move(m, Math.cos(m.yaw) * speed, -Math.sin(m.yaw) * speed)
      m.y = height(m.x, m.z)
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
      hit(sim, m, target, stats.damage)
    }
    return
  }
  m.wander -= dt
  if (m.wander <= 0) {
    m.wander = 3 + Math.random() * 6
    m.stuck = 0
    const t = Math.random() * 2 * Math.PI,
      r = Math.random() * stats.wander
    m.goal = { x: m.origin.x + Math.sin(t) * r, z: m.origin.z + Math.cos(t) * r }
  }
  if (m.goal && m.stuck < 0.5 && distance(m, m.goal) > 0.1) walk(m, m.goal, game.wanderSpeed, 'walk')
}
