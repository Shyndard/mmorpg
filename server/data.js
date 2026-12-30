import rewards from '../config/rewards.json' with { type: 'json' }
import game from '../config/game.json' with { type: 'json' }
import server from '../config/server.json' with { type: 'json' }
import classes from '../config/classes.json' with { type: 'json' }
import races from '../config/races.json' with { type: 'json' }
import skills from '../config/skills.json' with { type: 'json' }
import monsters from '../config/monsters.json' with { type: 'json' }
import spawns from '../config/spawns.json' with { type: 'json' }
import experience from '../config/experience.json' with { type: 'json' }
import { sameWorld, height, blocked } from '../shared/world.js'
import { gearBonus } from '../shared/equipment.js'
export { game, server, classes, races, skills, monsters, spawns, experience }
export const dt = 1 / server.tickRate
export const distance = (a, b) =>
  !sameWorld(a, b) || ((a.instance || b.instance) && a.instance !== b.instance)
    ? Infinity
    : Math.hypot(a.x - b.x, a.z - b.z)
export const face = (a, b) => {
  a.yaw = Math.atan2(b.x - a.x, b.z - a.z)
}
export function travelDelay(p, time) {
  return Math.ceil(Math.max(0, p.recovery, p.wantedUntil - time, (p.travelAt ?? 0) - time))
}
export const living = (e) => e && e.hp > 0
export { clearLine } from '../shared/world.js'
export function place(x, z, aquatic = false, world) {
  for (let ring = 0; ring <= 18; ring++) {
    for (let i = 0; i <= ring * 6; i++) {
      const t = (i * 2 * Math.PI) / (ring * 6 + 1)
      const px = x + Math.sin(t) * ring,
        pz = z + Math.cos(t) * ring
      if (!blocked(px, pz, 0.36, false, aquatic, world))
        return { x: px, y: height(px, pz, world), z: pz }
    }
  }
  return null
}
export function applyStats(p, fill = false) {
  const cls = classes[p.job]
  const gear = gearBonus(p.profile?.gear)
  const ratio = p.maxHp ? p.hp / p.maxHp : 1
  p.maxHp = cls.hp + (p.level - 1) * experience.hpPerLevel + gear.hp
  p.maxResource = cls.maxResource + (p.level - 1) * experience.resourcePerLevel + gear.resource
  p.damage = cls.damage + gear.damage
  p.armor = (cls.armor || 0) + gear.armor
  p.crit = (cls.crit ?? game.criticalChance) + gear.crit
  p.healPower = (cls.healPower || 1) + gear.heal * rewards.healingPerPoint
  if (fill) {
    p.hp = p.maxHp
    p.resource = p.maxResource
  } else {
    p.hp = Math.min(p.maxHp, Math.max(p.hp > 0 ? 1 : 0, Math.round(p.maxHp * ratio) || p.hp))
    p.resource = Math.min(p.maxResource, p.resource)
  }
}
export function setLevel(p, level) {
  if (level < p.level) {
    p.profile.learned = []
    p.profileDirty = true
  }
  p.level = level
  p.nextXp = experience.thresholds[level - 1] ?? 0
  applyStats(p, true)
}
export function act(e, anim, duration, skill = -1) {
  e.anim = anim
  e.action = duration
  e.skill = skill
}
export function resetPlayer(p) {
  const spawn = p.world === 'plelan' ? { x: 0, z: 0, yaw: game.spawn.yaw } : game.spawn
  Object.assign(p, spawn, {
    y: height(spawn.x, spawn.z, p.world),
    instance: null,
    dungeon: false,
    mount: null,
    rift: null,
    homeIndex: null,
    room: null,
    vy: 0,
    speed: game.speed,
    input: null,
    auto: null,
    cd: skills[p.job].map(() => 0),
    cast: 0,
    swing: 0,
    gcd: 0,
    sprint: 0,
    slowTime: 0,
    wantedUntil: 0,
    protectedUntil: 0,
    ward: 0,
    wardUntil: 0,
    charge: null,
    hp: p.maxHp,
    resource: p.maxResource,
    recovery: 0,
    jump: false,
    swim: false,
    noclip: false,
  })
  act(p, 'idle', 0)
}
