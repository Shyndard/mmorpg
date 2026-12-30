import { edge, east, west, topEdge as north, bandAt } from './plelan-bounds.js'
import data from '../config/plelan-landscape.json' with { type: 'json' }
import map from '../config/plelan.json' with { type: 'json' }
import { elevation } from './plelan.js'

export const landscape = data
const { sector, size } = map
const cells = new Map()
const cellKey = (x, z) => Math.floor(x / sector) * size + Math.floor(z / sector)
const empty = Object.fromEntries(Object.keys(data).map((key) => [key, []]))
export const featuresAt = (x, z) => cells.get(cellKey(x, z)) ?? empty

function segmentDistance(x, z, [ax, az], [bx, bz]) {
  const dx = bx - ax,
    dz = bz - az
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - ax - t * dx, z - az - t * dz)
}
export function contains({ rings }, x, z, r = 0) {
  let inside = false
  for (const ring of rings) {
    let prev = ring.at(-1)
    for (const point of ring) {
      const [a, b] = prev,
        [u, v] = point
      if (r && segmentDistance(x, z, prev, point) <= r) return true
      if (b > z !== v > z && x < a + ((u - a) * (z - b)) / (v - b)) inside = !inside
      prev = point
    }
  }
  return inside
}
export function nearRoad(x, z, r) {
  return featuresAt(x, z).roads.some(({ line, width }) =>
    line.some((p, i) => i && segmentDistance(x, z, line[i - 1], p) < width / 2 + r),
  )
}

// Index by extent for collisions and painting. A building mesh belongs to one sector only.
for (const [key, items] of Object.entries(data)) {
  for (const [id, item] of items.entries()) {
    const points = item.line ?? item.rings?.[0] ?? [[item.x, item.z]]
    const xs = points.map((p) => p[0]),
      zs = points.map((p) => p[1])
    const left = Math.min(...xs),
      right = Math.max(...xs),
      top = Math.min(...zs),
      bottom = Math.max(...zs)
    item.id = id
    item.x = Math.max(west, Math.min(east - 0.01, (left + right) / 2))
    item.z = Math.max(north, Math.min(edge - 0.01, (top + bottom) / 2))
    if (key === 'buildings') {
      const heights = points.map(([x, z]) => elevation(x, z))
      item.base = Math.min(...heights) - 0.25
      item.eaves = Math.max(Math.max(...heights) + 1, item.base + item.h + 0.25)
      item.floors = item.levels ?? Math.max(1, Math.floor((item.h + 0.5) / map.storeyHeight))
      item.rise ??= item.type === 'hall' ? 0.45 : Math.min(3.2, 0.22 * Math.min(right - left, bottom - top))
    }
    const pad = (item.width ?? 0) / 2 + 4
    const start = (v, min) => Math.max(min, Math.floor((v - pad) / sector) * sector)
    for (let x = start(left, west); x <= right + pad && x < east; x += sector)
      for (let z = start(top, north); z <= bottom + pad && z < edge; z += sector) {
        if (!bandAt(x + sector / 2, z + sector / 2)) continue
        const index = cellKey(x, z)
        if (!cells.has(index)) cells.set(index, structuredClone(empty))
        cells.get(index)[key].push(item)
      }
  }
}
export function buildingCollision(x, z, r, y = -Infinity) {
  const dx = Math.abs(x - map.grotto.x)
  const dz = z - map.grotto.z
  if (Math.abs(dx - 3.35) < 1.12 + r && Math.abs(dz - 5.2) < 0.29 + r && y < elevation(x, z) + 1.05)
    return true
  if (dx <= 4.7 + r && dz >= -2.6 - r && dz <= 1.5 + r && y < elevation(map.grotto.x, map.grotto.z) + 5.6)
    return true
  return featuresAt(x, z).buildings.some((b) => y <= b.eaves + b.rise && contains(b, x, z, r))
}
