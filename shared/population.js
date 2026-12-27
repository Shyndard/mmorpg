import { roadDistance, landmarks } from './geography.js'
import economy from '../config/economy.json' with { type: 'json' }
import world from '../config/world.json' with { type: 'json' }
import bosses from '../config/bosses.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import zones from '../config/zones.json' with { type: 'json' }
import { dangerTier } from './rules.js'
import { blocked, inTown, limit, random, sites } from './world.js'

// Keep hand-placed encounters, then fill gaps using a seeded, staggered grid.
export function buildPopulation(spawns, monsters) {
  const { spacing, separation, bossClearance } = world.population
  const rng = random(world.seed + 11)
  const points = []
  // Only nine neighboring cells can contain another spawn within the minimum distance.
  const cells = new Map()
  function record(type, x, z) {
    points.push([type, x, z])
    const key = Math.floor(x / separation) + ':' + Math.floor(z / separation)
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push([x, z])
  }
  function occupied(x, z) {
    const u = Math.floor(x / separation),
      v = Math.floor(z / separation)
    for (let i = u - 1; i <= u + 1; i++)
      for (let j = v - 1; j <= v + 1; j++) {
        if (cells.get(i + ':' + j)?.some(([a, b]) => (x - a) ** 2 + (z - b) ** 2 < separation ** 2))
          return true
      }
    return false
  }
  function add(x, z, anchor) {
    const ring = zones[dangerTier(x, z)]
    if (anchor !== undefined && monsters[anchor].aquatic) {
      record(anchor, x, z)
      return
    }
    if (
      inTown(x, z, 10) ||
      landmarks.some((p) => Math.hypot(x - p.x, z - p.z) < 28) ||
      (Math.max(Math.abs(x), Math.abs(z)) > 160 && roadDistance(x, z) < 11) ||
      Math.hypot(x - raid.x, z - raid.z) < raid.radius + 9 ||
      bosses.variants.some(
        (b) => !b.disabled && Math.hypot(x - b.x, z - b.z) < (anchor === undefined ? bossClearance : 7),
      )
    )
      return
    if (sites.some((s) => economy.fields[s.item].trade === 'fish' && Math.hypot(x - s.x, z - s.z) < 17))
      return
    if (
      anchor === undefined &&
      (blocked(x, z, 0.8) || sites.some((s) => Math.hypot(s.x - x, s.z - z) < 11) || occupied(x, z))
    )
      return
    const type =
      anchor === undefined
        ? ring.fauna[Math.floor(rng() * ring.fauna.length)]
        : ring.fauna.includes(anchor)
          ? anchor
          : ring.fauna[0]
    record(type, x, z)
  }
  for (const [type, x, z, pinned] of spawns) if (!pinned) add(x, z, type)
  const anchors = points.length
  for (let row = 0; row * spacing < limit * 2; row++) {
    for (let col = 0; col * spacing < limit * 2; col++) {
      for (let trial = 0; trial < 4; trial++) {
        const count = points.length
        const x = Math.round((col + 0.25 + (row % 2) * 0.5 + (rng() - 0.5) * 0.68) * spacing - limit)
        const z = Math.round((row + 0.5 + (rng() - 0.5) * 0.68) * spacing - limit)
        add(x, z)
        if (points.length > count) break
      }
    }
  }
  // Filter after generation so removing one encounter does not reroll the rest of the map.
  const excluded = new Set((world.population.excluded ?? []).map(([x, z]) => x + ':' + z))
  const pinned = spawns.filter((entry) => entry[3])
  for (const [, x, z] of pinned) excluded.add(x + ':' + z)
  return points
    .filter(([, x, z], i) => i < anchors || !excluded.has(x + ':' + z))
    .concat(pinned.map(([type, x, z]) => [type, x, z]))
}
