import { dismount } from './mounts.js'
import { movePetToInstance } from './familiars.js'
import raid from '../config/raid.json' with { type: 'json' }
import { nearWell } from '../shared/geography.js'
import { enterWell, stepWells } from './wells.js'
import { notify } from './progression.js'
import { height, atDungeonDoor } from '../shared/world.js'
import { living } from './data.js'
import { awaken } from './raid.js'

const spec = raid.dungeon
const roomFor = (p) => 'abyss/' + (p.party ? 'party' + p.party.id : 'hero' + p.id)

function transfer(sim, p, instance, point) {
  dismount(p)
  Object.assign(p, {
    instance,
    dungeon: !!instance,
    x: point.x,
    z: point.z,
    y: instance ? 0 : height(point.x, point.z),
    rift: sim.rifts.get(instance) ?? null,
    vy: 0,
    jump: false,
    input: null,
    auto: null,
    cast: 0,
    charge: null,
  })
  movePetToInstance(sim, p)
  for (const other of sim.players.values()) if (other.auto === p.id) other.auto = null
  sim.clients.get(p.id)?.send({ op: 'houseChanged' })
}

export function dungeonAction(sim, p) {
  if (!living(p) || p.noclip || p.cut || p.cast || p.charge || p.wantedUntil > sim.time)
    return sim.error(p, 'Impossible d’entrer maintenant.')
  const well = nearWell(p)
  if (well >= 0) {
    const instance = enterWell(sim, p, well, roomFor(p))
    if (instance) transfer(sim, p, instance, spec.exit)
    return
  }
  if (!atDungeonDoor(p)) return sim.error(p, 'Rejoignez une entrée ou la sortie du donjon.')
  if (p.dungeon) return transfer(sim, p, null, p.rift?.exit ?? spec.landing)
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
      if (p.rift && p.rift.until <= sim.time) {
        notify(sim, p, 'Le puits se referme.', 'Exploration')
        transfer(sim, p, null, p.rift.exit)
      } else if (roomFor(p) !== (p.rift?.group ?? p.instance))
        transfer(sim, p, null, p.rift?.exit ?? spec.landing)
      else occupied.add(p.instance)
    }
  stepWells(sim, occupied)
  for (const m of sim.mobs.values()) if (m.dungeon && !occupied.has(m.instance)) sim.mobs.delete(m.id)
}
