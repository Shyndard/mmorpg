import { roadDistance, landmarks } from '../shared/geography.js'
import economy from '../config/economy.json' with { type: 'json' }
import world from '../config/world.json' with { type: 'json' }
import bosses from '../config/bosses.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import zones from '../config/zones.json' with { type: 'json' }
import { dangerTier } from '../shared/rules.js'
import { blocked, inTown, limit, random, sites } from '../shared/world.js'
import { spawns, monsters } from './data.js'

// Keep hand-placed encounters, then fill gaps using a seeded, staggered grid.
// Generate once per process. Each simulation owns its own live actors.
const { spacing, separation, bossClearance } = world.population
const rng = random(world.seed + 11)
const points = []
function add(x, z, anchor) {
  const ring = zones[dangerTier(x, z)]
  if (anchor !== undefined && monsters[anchor].aquatic) {
    points.push([anchor, x, z])
    return
  }
  if (
    inTown(x, z, 10) ||
    landmarks.some((p) => Math.hypot(x - p.x, z - p.z) < 28) ||
    (Math.max(Math.abs(x), Math.abs(z)) > 160 && roadDistance(x, z) < 11) ||
    Math.hypot(x - raid.x, z - raid.z) < raid.radius + 9 ||
    bosses.variants.some((b) => Math.hypot(x - b.x, z - b.z) < (anchor === undefined ? bossClearance : 7))
  )
    return
  if (sites.some((s) => economy.fields[s.item].trade === 'fish' && Math.hypot(x - s.x, z - s.z) < 17)) return
  if (
    anchor === undefined &&
    (blocked(x, z, 0.8) ||
      sites.some((s) => Math.hypot(s.x - x, s.z - z) < 11) ||
      points.some(([, a, b]) => (x - a) ** 2 + (z - b) ** 2 < separation ** 2))
  )
    return
  const type =
    anchor === undefined
      ? ring.fauna[Math.floor(rng() * ring.fauna.length)]
      : ring.fauna.includes(anchor)
        ? anchor
        : ring.fauna[0]
  points.push([type, x, z])
}
for (const [type, x, z] of spawns) add(x, z, type)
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
export const population = points
