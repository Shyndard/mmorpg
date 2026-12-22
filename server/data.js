import game from '../config/game.json' with { type: 'json' }
import server from '../config/server.json' with { type: 'json' }
import classes from '../config/classes.json' with { type: 'json' }
import races from '../config/races.json' with { type: 'json' }
import skills from '../config/skills.json' with { type: 'json' }
import monsters from '../config/monsters.json' with { type: 'json' }
import spawns from '../config/spawns.json' with { type: 'json' }
import experience from '../config/experience.json' with { type: 'json' }
import { height, blocked } from '../shared/world.js'
export { game, server, classes, races, skills, monsters, spawns, experience }
export const dt = 1 / server.tickRate
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
export const face = (a, b) => {
  a.yaw = Math.atan2(b.x - a.x, b.z - a.z)
}
export const living = (e) => e && e.hp > 0
export function clearLine(a, b) {
  const count = Math.ceil(distance(a, b) / 0.42)
  for (let i = 1; i < count; i++) {
    const f = i / count
    if (blocked(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f, 0.12)) return false
  }
  return true
}
export function place(x, z) {
  for (let ring = 0; ring <= 18; ring++) {
    for (let i = 0; i <= ring * 6; i++) {
      const t = (i * 2 * Math.PI) / (ring * 6 + 1)
      const px = x + Math.sin(t) * ring,
        pz = z + Math.cos(t) * ring
      if (!blocked(px, pz)) return { x: px, y: height(px, pz), z: pz }
    }
  }
  return null
}
export function setLevel(p, level) {
  p.level = level
  p.nextXp = experience.thresholds[level - 1] ?? 0
  p.hp = p.maxHp = classes[p.job].hp + (level - 1) * experience.hpPerLevel
  p.resource = p.maxResource = classes[p.job].maxResource
}
export function act(e, anim, duration, skill = -1) {
  e.anim = anim
  e.action = duration
  e.skill = skill
}
export function resetPlayer(p) {
  Object.assign(p, game.spawn, {
    y: height(game.spawn.x, game.spawn.z),
    vy: 0,
    speed: game.speed,
    input: null,
    auto: null,
    cd: [0, 0, 0],
    cast: 0,
    swing: 0,
    gcd: 0,
    sprint: 0,
    charge: null,
    hp: p.maxHp,
    resource: p.maxResource,
    recovery: 0,
    jump: false,
  })
  act(p, 'idle', 0)
}
