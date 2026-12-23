import raid from '../config/raid.json' with { type: 'json' }
import { atDungeonDoor } from '../shared/world.js'
import { living } from './data.js'
import { awaken } from './raid.js'

const spec = raid.dungeon
const roomFor = (p) => 'abyss/' + (p.party ? 'party' + p.party.id : 'hero' + p.id)

function transfer(sim, p, instance, point) {
  Object.assign(p, {
    instance,
    dungeon: !!instance,
    x: point.x,
    z: point.z,
    y: 0,
    vy: 0,
    jump: false,
    input: null,
    auto: null,
    cast: 0,
    charge: null,
  })
  const pet = sim.pets.get(p.pet)
  if (pet) Object.assign(pet, { instance, x: p.x, z: p.z, y: 0 })
  for (const other of sim.players.values()) if (other.auto === p.id) other.auto = null
  sim.clients.get(p.id)?.send({ op: 'houseChanged' })
}

export function dungeonAction(sim, p) {
  if (!living(p) || p.cut || p.cast || p.charge || p.wantedUntil > sim.time || !atDungeonDoor(p))
    return sim.error(p, 'Rejoignez le passage sous la cascade ou la sortie du donjon.')
  if (p.dungeon) return transfer(sim, p, null, spec.landing)
  const instance = roomFor(p)
  if (![...sim.mobs.values()].some((m) => m.instance === instance && m.mega)) {
    const boss = sim.spawn(4, raid.x, raid.z)
    Object.assign(boss, { instance, dungeon: true, type: 7 })
    awaken(boss)
  }
  transfer(sim, p, instance, spec.exit)
}

// Membership follows the current group, including kicks and disbands.
export function maintainDungeons(sim) {
  const occupied = new Set()
  for (const p of sim.players.values())
    if (p.dungeon) {
      if (roomFor(p) !== p.instance) transfer(sim, p, null, spec.landing)
      else occupied.add(p.instance)
    }
  for (const m of sim.mobs.values()) if (m.dungeon && !occupied.has(m.instance)) sim.mobs.delete(m.id)
}
