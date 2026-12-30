import expeditions from '../config/expeditions.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import bosses from '../config/bosses.json' with { type: 'json' }
import world from '../config/world.json' with { type: 'json' }
import zones from '../config/zones.json' with { type: 'json' }

export const { capital, roads, relays } = world
// Preserve both raid discovery IDs when adding encounters.
export const raidLairId = 5
export const bossLairId = (index) => (index < raidLairId ? index : index + 2)
export const lairPoints = [...bosses.variants]
lairPoints.splice(raidLairId, 0, raid, raid.dungeon.door)
export const { wells } = expeditions
export const nearWell = (p) =>
  p.world === 'plelan' || p.instance
    ? -1
    : wells.findIndex((w) => Math.hypot(w.x - p.x, w.z - p.z) < expeditions.reach)
export const landmarks = world.places.filter((p) => p.kind && !['castle', 'city'].includes(p.kind))
export const capitalDistance = (x, z) => Math.max(Math.abs(x - capital.x), Math.abs(z - capital.z))
export const nearRelay = (p) =>
  p.world === 'plelan' || p.instance
    ? -1
    : relays.findIndex((r) => Math.hypot(p.x - r.x, p.z - r.z) < world.relayRange)

// Shared polygon edges are sampled in a canonical direction. The same vertices
// drive the atlas, danger checks and terrain, even along a winding frontier.
function edge(a, b) {
  const reverse = a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])
  if (reverse) return edge(b, a).reverse()
  const [x, z] = a,
    dx = b[0] - x,
    dz = b[1] - z
  const length = Math.hypot(dx, dz),
    count = Math.ceil(length / 20)
  const points = [a]
  for (let i = 1; i < count; i++) {
    const t = i / count
    const noise = Math.sin(i * 12.61 + x) * Math.cos(i * 3.1 + z) * Math.min(14, length * 0.055)
    const offset =
      (Math.abs(x) === world.size / 2 && !dx) || (Math.abs(z) === world.size / 2 && !dz) ? 0 : noise / length
    points.push([x + t * dx - dz * offset, z + t * dz + dx * offset])
  }
  points.push(b)
  return points
}
export const regions = zones.map(({ border }) =>
  border.flatMap((a, i) => edge(a, border[(i + 1) % border.length]).slice(0, -1)),
)
const bands = new Map()
regions.forEach((points, tier) => {
  points.forEach(([x, z], i) => {
    const [u, v] = points[(i + 1) % points.length]
    if (z === v) return
    for (let k = Math.floor(Math.min(z, v) / 32); k <= Math.floor(Math.max(z, v) / 32); k++) {
      if (!bands.has(k)) bands.set(k, [])
      bands.get(k).push({ x, z, v, slope: (u - x) / (v - z), bit: 1 << tier })
    }
  })
})
export function dangerTier(x, z) {
  const edge = world.size / 2 - 0.001
  x = Math.max(-edge, Math.min(edge, x))
  z = Math.max(-edge, Math.min(edge, z))
  let mask = 0
  for (const segment of bands.get(Math.floor(z / 32)) || []) {
    if (segment.z > z !== segment.v > z && x < segment.x + (z - segment.z) * segment.slope)
      mask ^= segment.bit
  }
  return Math.max(0, 31 - Math.clz32(mask))
}

const grid = new Map()
for (const path of roads)
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i - 1],
      [u, v] = path[i],
      dx = u - x,
      dz = v - z
    const line = { x, z, dx, dz, length2: dx * dx + dz * dz }
    for (let a = Math.floor((Math.min(x, u) - 18) / 64); a <= Math.floor((Math.max(x, u) + 18) / 64); a++)
      for (let b = Math.floor((Math.min(z, v) - 18) / 64); b <= Math.floor((Math.max(z, v) + 18) / 64); b++) {
        const key = a * 128 + b
        if (!grid.has(key)) grid.set(key, [])
        grid.get(key).push(line)
      }
  }
export function roadDistance(x, z) {
  let best = Infinity
  for (const s of grid.get(Math.floor(x / 64) * 128 + Math.floor(z / 64)) || []) {
    const u = x - s.x,
      v = z - s.z,
      t = Math.min(1, Math.max(0, (u * s.dx + v * s.dz) / s.length2))
    best = Math.min(best, (u - s.dx * t) ** 2 + (v - s.dz * t) ** 2)
  }
  return Math.sqrt(best)
}

// Ground footprints in metres. Renderer, collision and maps all use this list.
export const structures = []
function castleBuildings() {
  const parts = []
  function build(type, u, v, w, d, h, style = 0) {
    parts.push({ type, x: capital.x + u, z: capital.z + v, w, d, h, style })
  }
  const r = capital.radius
  for (const sign of [-1, 1]) {
    for (const side of [-1, 1]) {
      build('wall', sign * r, (side * (r + 6)) / 2, 1.3, (r - 6) / 2, 8)
      build('wall', (side * (r + 6)) / 2, sign * r, (r - 6) / 2, 1.3, 8)
      build('tower', sign * r, side * r, 5, 5, 18)
      build('tower', sign * r, side * 8, 3.8, 3.8, 13)
      build('tower', side * 8, sign * r, 3.8, 3.8, 13)
      build('tower', sign * 26, -45 + side * 17, 4.7, 4.7, side === 1 ? 22 : 30)
    }
    build('wall', sign * 26, -45, 1.4, 17, 12, 1)
    build('wall', sign * 16, -28, 10, 1.5, 12, 1)
    build('keep', sign * 16, -56, 8, 7, 23, 1)
    build('tower', sign * 9, -28, 3.6, 3.6, 18)
    for (const v of [-37, -45]) build('column', sign * 9, v, 1.3, 1.3, 9)
  }
  build('keep', 0, -61, 11, 8, 35)
  build('throne', 0, -51, 2, 1.4, 5)
  build('gate', 0, r, 6, 1.5, 9)
  build('gate', r, 0, 1.5, 6, 9, 1)
  build('gate', 0, -r, 6, 1.5, 9, 2)
  build('gate', -r, 0, 1.5, 6, 9, 3)
  build('gate', 0, -28, 6, 1.5, 13)
  return parts
}
function generatedBuildings() {
  const list = []
  const add = (type, u, v, w, d, h, style = 0) =>
    list.push({ type, x: capital.x + u, z: capital.z + v, w, d, h, style })
  for (const sign of [-1, 1]) {
    for (const v of [-58, -34, -13, 15, 37, 60]) {
      add('home', sign * 60, v, 6.6, 6, 7 + ((v + 60) % 4), sign)
      add('home', sign * 42, v, 5.4, 5, 6 + ((v + 60) % 3), sign)
    }
    for (const v of [15, 37, 60]) add('home', sign * 21, v, 6, 5.6, 7, sign)
    for (const v of [-8, 8, 24]) add('stall', sign * 12, v, 2.1, 2.3, 3, sign)
  }
  for (const place of landmarks) {
    if (place.kind !== 'hamlet') continue
    for (const dx of [-16, 0, 16])
      for (const dz of [-16, 0, 16]) {
        const x = place.x + dx,
          z = place.z + dz
        if (roadDistance(x, z) < 12 || (!dx && !dz)) continue
        list.push({
          type: 'cottage',
          x,
          z,
          w: 5.5,
          d: 5.5,
          h: 6 + (Math.abs(x + z) % 4),
          style: dx === 0 ? (dz < 0 ? 0 : 2) : Math.sign(dx),
        })
      }
  }
  return list
}
if (!world.customCastle) structures.push(...castleBuildings())
const buildings = Array.isArray(world.buildings) ? world.buildings : generatedBuildings()
structures.push(...buildings)
for (const place of landmarks) {
  if (place.kind === 'hamlet') continue
  structures.push({ type: place.kind, x: place.x, z: place.z - 10, w: 4, d: 3.5, h: 12 })
}
for (const { x, z } of relays) structures.push({ type: 'relay', x, z, w: 0.75, d: 0.75, h: 3.4 })
