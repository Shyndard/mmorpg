import { capital, capitalDistance } from '../shared/geography.js'
import rules from '../config/defense.json' with { type: 'json' }
import { blocked, cityRadius, clearLine, height, inTown, move } from '../shared/world.js'
import { act, distance, dt, face, game, living } from './data.js'
import { hit } from './combat.js'

export function createGuards() {
  return new Map(
    [...rules.posts, ...rules.royalPosts.map(([name, x, z]) => [name, capital.x + x, capital.z + z])].map(
      ([name, x, z], i) => {
        const royal = capitalDistance(x, z) < capital.radius
        const facing = royal
          ? Math.abs(x - capital.x) === 3
            ? 0
            : Math.atan2(x - capital.x, z - capital.z)
          : Math.atan2(x, z)
        const id = 'guard' + i
        return [
          id,
          {
            id,
            name,
            kind: 'guard',
            job: 0,
            race: 0,
            color: royal ? '#98541d' : '#23669e',
            x,
            z,
            y: height(x, z),
            yaw: facing,
            facing,
            royal,
            home: { x, z },
            repath: 0,
            hp: 1,
            maxHp: 1,
            anim: 'idle',
            skill: -1,
            action: 0,
            swing: 0,
            path: [],
          },
        ]
      },
    ),
  )
}

// Search only when the direct route is obstructed. Stop at a reachable
// striking position, even when the target is standing in a doorway.
function detour(from, goal, reach) {
  const x = Math.round(from.x),
    z = Math.round(from.z)
  // Rounding beside a wall may put the starting cell inside it.
  const queue = [],
    visited = new Set()
  for (let i = x - 1; i <= x + 1; i++)
    for (let j = z - 1; j <= z + 1; j++) {
      const start = { x: i, z: j }
      if (!blocked(i, j) && clearLine(from, start, 0, 0.36)) {
        queue.push(start)
        visited.add(i * 1024 + j)
      }
    }
  queue.sort((a, b) => distance(from, a) - distance(from, b))
  const limit = (from.royal ? capital.radius : cityRadius) + rules.pursuitMargin + 2
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i]
    if (distance(cell, goal) <= reach && clearLine(cell, goal)) {
      const path = []
      for (let p = cell; p; p = p.parent) path.push({ x: p.x, z: p.z })
      return path
    }
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const x = cell.x + dx,
        z = cell.z + dz,
        key = x * 1024 + z
      if (
        visited.has(key) ||
        (from.royal ? capitalDistance(x, z) : Math.max(Math.abs(x), Math.abs(z))) > limit
      )
        continue
      visited.add(key)
      if (!blocked(x, z) && !blocked(x - dx / 2, z - dz / 2)) queue.push({ x, z, parent: cell })
    }
  }
  return []
}

function pursue(sim, guard, goal, reach) {
  if (clearLine(guard, goal, 0, 0.36)) {
    guard.path.length = 0
    guard.repath = 0
  } else if (guard.goal !== goal.id || sim.time >= guard.repath) {
    guard.path = detour(guard, goal, reach)
    guard.repath = sim.time + 0.8
  }
  guard.goal = goal.id
  while (guard.path.length && distance(guard, guard.path.at(-1)) < 0.14) guard.path.pop()
  const next = guard.path.at(-1) || goal
  const step = Math.min(distance(guard, next), rules.speed * dt)
  face(guard, next)
  move(guard, Math.sin(guard.yaw) * step, Math.cos(guard.yaw) * step)
  guard.y = height(guard.x, guard.z)
  if (!guard.action) guard.anim = 'run'
}

export function stepGuards(sim) {
  const threats = []
  for (const mob of sim.mobs.values()) {
    if (!living(mob)) continue
    if (inTown(mob.x, mob.z)) mob.intruder = true
    else if (!inTown(mob.x, mob.z, rules.pursuitMargin)) mob.intruder = false
    if (mob.intruder) threats.push(mob)
  }
  for (const p of sim.players.values())
    if (
      p.world !== 'plelan' &&
      living(p) &&
      !p.god &&
      !p.hidden &&
      p.wantedUntil > sim.time &&
      inTown(p.x, p.z, rules.pursuitMargin)
    )
      threats.push(p)

  // Dispatch the nearest available sentry to each threat. Other gates stay staffed.
  const available = new Set(sim.guards.values()),
    assignments = new Map()
  while (available.size && threats.length) {
    let best = Infinity,
      chosen,
      index
    for (const guard of available)
      for (const [i, threat] of threats.entries()) {
        if (guard.royal !== capitalDistance(threat.x, threat.z) < capital.radius + rules.pursuitMargin)
          continue
        const d = distance(guard, threat) - (guard.goal === threat.id ? 2 : 0)
        if (d < best) {
          best = d
          chosen = guard
          index = i
        }
      }
    if (!chosen) break
    available.delete(chosen)
    assignments.set(chosen, threats.splice(index, 1)[0])
  }
  for (const g of sim.guards.values()) {
    const target = assignments.get(g)
    g.swing = Math.max(0, g.swing - dt)
    g.action = Math.max(0, g.action - dt)
    if (!g.action) act(g, 'idle', 0)
    if (!target && distance(g, g.home) < 0.1) {
      g.yaw = g.facing
      g.goal = null
      continue
    }
    if (!target || distance(g, target) > rules.range || !clearLine(g, target)) {
      pursue(sim, g, target || g.home, target ? rules.range : 0.8)
      continue
    }
    face(g, target)
    if (g.swing) continue
    act(g, 'attack', game.attackDuration)
    g.swing = rules.period
    sim.emit({ op: 'fx', id: g.id, skill: -1, target: target.id }, g)
    hit(sim, g, target, target.kind === 'mob' ? rules.mobDamage : rules.damage)
  }
}
