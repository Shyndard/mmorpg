import options from '../config/expeditions.json' with { type: 'json' }
import zones from '../config/zones.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import { wells, dangerTier } from '../shared/geography.js'
import { addItem } from './progression.js'
import { game, living, monsters } from './data.js'

const pick = (list) => list[Math.floor(Math.random() * list.length)]

function nextWave(sim, room, heroes) {
  room.wave++
  const zone = zones[room.tier]
  const count = room.wave + Math.min(heroes.length - 1, 2)
  for (let i = 0; i < count; i++) {
    const type = pick(zone.fauna)
    const x = raid.x + (i - (count - 1) / 2) * 3,
      z = raid.z + 4 + Math.random() * 6
    const mob = sim.spawn(type, x, z)
    const hp = Math.round(monsters[type].hp * zone.hp * game.mobHealth)
    const origin = { x, z, y: 0, instance: room.instance }
    Object.assign(mob, origin, {
      origin,
      dungeon: true,
      rift: true,
      tier: room.tier,
      level: room.level,
      hp,
      maxHp: hp,
      damage: monsters[type].damage * zone.damage,
      aggro: pick(heroes).id,
    })
  }
}

export function enterWell(sim, p, index, group) {
  const instance = group + '/well/' + index
  let room = sim.rifts.get(instance)
  if (room?.cleared || room?.until <= sim.time) return sim.error(p, 'Ce puits est épuisé.')
  const key = p.saveKey + '/' + index
  const remaining = sim.wellTimers.get(key) - sim.time
  if (!room?.participants.has(p.saveKey) && remaining > 0)
    return sim.error(p, 'Le puits se régénère · ' + Math.ceil(remaining) + ' s')
  if (!room) {
    const exit = wells[index],
      tier = dangerTier(exit.x, exit.z)
    room = {
      instance,
      group,
      exit,
      tier,
      level: zones[tier].level,
      until: sim.time + options.duration,
      wave: 0,
      cleared: false,
      participants: new Set(),
    }
    sim.rifts.set(instance, room)
  }
  if (!room.participants.has(p.saveKey)) sim.wellTimers.set(key, sim.time + options.cooldown)
  room.participants.add(p.saveKey)
  return instance
}

export function stepWells(sim, occupied) {
  for (const [key, until] of sim.wellTimers) if (until <= sim.time) sim.wellTimers.delete(key)
  for (const [id, room] of sim.rifts) {
    if (!occupied.has(id)) {
      sim.rifts.delete(id)
      continue
    }
    if (room.cleared || [...sim.mobs.values()].some((m) => m.instance === id && living(m))) continue
    const heroes = [...sim.players.values()].filter((p) => p.instance === id && living(p))
    if (!heroes.length) continue
    if (room.wave < options.waves) {
      nextWave(sim, room, heroes)
      continue
    }
    room.cleared = true
    for (const p of heroes) {
      const item = pick(options.treasures),
        quantity = 1 + Math.floor(room.level / 4)
      addItem(p.profile, item, quantity)
      p.profileDirty = true
      sim.clients
        .get(p.id)
        .send({
          op: 'victory',
          name: 'Puits oublié · Niveau ' + room.level,
          loot: { [item]: quantity },
          rift: true,
        })
    }
  }
}
