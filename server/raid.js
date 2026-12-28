import raid from '../config/raid.json' with { type: 'json' }
import { threatened } from '../shared/raid.js'
import { act, dt, living, distance, face } from './data.js'
import { hit } from './combat.js'
import { ignoredByMobs } from './powers.js'

export function awaken(m) {
  const spec = m.dungeon ? raid.dungeon : raid
  Object.assign(m, {
    mega: true,
    level: spec.level,
    name: spec.name,
    hp: spec.hp,
    maxHp: spec.hp,
    phase: 0,
    turn: 0,
    pattern: null,
    aggro: null,
    swing: 0,
    yaw: Math.PI,
    shield: false,
    partySize: 0,
  })
  m.participants.clear()
  act(m, 'idle', 0)
}

function summon(sim, m, marks) {
  for (const { x, z } of marks) {
    const add = sim.spawn(0, x, z)
    Object.assign(add, {
      type: 6,
      name: 'Rejeton des abysses',
      level: m.level,
      summon: m.id,
      dungeon: true,
      instance: m.instance,
      hp: raid.dungeon.addHp,
      maxHp: raid.dungeon.addHp,
      damage: raid.dungeon.addDamage,
      aggro: m.aggro,
    })
    add.origin.instance = m.instance
  }
  m.shield = true
}

function clearBrood(sim, m) {
  let count = 0
  for (const add of sim.mobs.values())
    if (add.summon === m.id) {
      if (!living(m) || !living(add) || !m.aggro) sim.mobs.delete(add.id)
      else count++
    }
  m.shield = count > 0
}

export function stepRaid(sim, m, candidates) {
  if (m.shield) clearBrood(sim, m)
  if (!living(m)) {
    if (m.dungeon) return
    m.respawn -= dt
    if (m.respawn <= 0) awaken(m)
    return
  }
  const nearby = candidates.filter(
    (p) => p.kind === 'player' && living(p) && !ignoredByMobs(p) && distance(p, m) <= raid.radius,
  )
  if (!nearby.length) {
    if (m.aggro || m.partySize) {
      awaken(m)
      clearBrood(sim, m)
    }
    return
  }
  const spec = m.dungeon ? raid.dungeon : raid
  // Scale up only on arrivals, preserving damage already dealt.
  if (nearby.length > m.partySize) {
    m.partySize = nearby.length
    const hp = Math.round(spec.hp * (1 + (m.partySize - 1) * raid.perPlayer))
    m.hp += hp - m.maxHp
    m.maxHp = hp
  }
  const target =
    nearby.find((p) => p.id === m.aggro) || nearby.find((p) => m.participants.has(p.id)) || nearby[0]
  m.aggro = target.id
  if (m.pattern) {
    const cast = m.pattern
    cast.left -= dt
    if (cast.left > 0) return
    const phase = spec.phases[m.phase]
    sim.emit({ op: 'impact', id: m.id, key: cast.key, marks: cast.marks, yaw: cast.yaw }, m)
    for (const p of nearby)
      if (threatened(p, cast)) hit(sim, m, p, raid.attacks[cast.key].damage * phase.power)
    if (cast.key === 'brood') summon(sim, m, cast.marks)
    m.pattern = null
    m.swing = phase.rest
    act(m, 'attack', 0.55)
    return
  }
  const next = spec.phases[m.phase + 1]
  if (next && m.turn > 0 && !m.shield && m.hp <= m.maxHp * next.threshold) {
    m.phase++
    m.turn = 0
    m.swing = raid.transition
    sim.emit({ op: 'eruption', id: m.id }, m)
    act(m, 'cast', m.swing)
  }
  m.action = Math.max(0, m.action - dt)
  if (!m.action) act(m, 'idle', 0)
  m.swing = Math.max(0, m.swing - dt)
  if (m.swing || m.shield) return
  face(m, target)
  const phase = spec.phases[m.phase]
  const turn = m.turn++
  const key =
    phase.opening && turn === 0
      ? phase.opening
      : phase.pattern[(turn - (phase.opening ? 1 : 0)) % phase.pattern.length]
  const attack = raid.attacks[key]
  const marks = attack.targeted
    ? nearby.map(({ x, z }) => ({ x, z }))
    : Array.from({ length: attack.count || attack.rays || 1 }, (_, i) => {
        const yaw = m.yaw + (i * 2 * Math.PI) / (attack.count || attack.rays || 1)
        return {
          x: m.x + Math.sin(yaw) * (attack.orbit || 0),
          z: m.z + Math.cos(yaw) * (attack.orbit || 0),
          yaw,
        }
      })
  const duration = attack.duration / phase.speed
  m.pattern = { key, marks, yaw: m.yaw, duration, left: duration }
  act(m, 'cast', duration)
}
