import { west, edge, east, topEdge as north, bandAt } from '../../shared/plelan-bounds.js'
import * as T from 'three'
import { Batch, tint } from './geometry.js'
import { height, random } from '../../shared/world.js'
import { landscape, featuresAt, contains, nearRoad, buildingCollision } from '../../shared/landscape.js'
import map from '../../config/plelan.json' with { type: 'json' }
import { paint } from './landcover.js'
import { grotto } from './grotto.js'
import { house } from './houses-plelan.js'

const { sector, size, step, treeSpacing, hedgeSpacing, textureSize } = map
const ground = (x, z) => height(x, z, 'plelan')
const list = (features, key) => features[key] ?? []
const visitors = landscape.visitors ?? []
const clearing = (u, v) =>
  Math.hypot(u - map.grotto.x, v - map.grotto.z - 3) < 11 ||
  // Keep the third-person camera out of the crowns behind the arrival point.
  Math.hypot(u - map.grotto.x, v - map.grotto.z - map.grotto.approach - 5) < 8 ||
  visitors.some((item) => (item.x - u) ** 2 + (item.z - v) ** 2 < 256)

function shadow(ctx, u, v, kind) {
  ctx.beginPath()
  ctx.fillStyle = '#172f3545'
  ctx.ellipse(u + 0.4, v + 0.5, kind === 'hedge' ? 1.5 : 3, kind === 'hedge' ? 1.25 : 2.4, 0, 0, Math.PI * 2)
  ctx.fill()
}

function plant(batch, u, v, kind, look, width = 0) {
  if (nearRoad(u, v, kind === 'hedge' ? 1.35 : 2.1) || buildingCollision(u, v, 1.2) || clearing(u, v)) return
  const y = ground(u, v)
  const k = 0.76 + look() * 0.49
  if (kind === 'hedge') {
    const w = width ? Math.max(0.85, width * 0.55) : 1.12
    batch.gem(u, y - 0.28, v, w * k, 1.85 * k, tint(0x3f6e38, k), 5)
    return
  }
  batch.tube(u, y - 0.2, v, 0.27 * k, 0.17, 3.8 * k, 0x5a4030, 5)
  if (kind === 'pine') {
    for (let j = 0; j < 3; j++)
      batch.tube(u, y + (2 + j * 2) * k, v, (3 - j * 0.52) * k, 0, 5 * k, tint(0x2a5a42, k + j * 0.1), 6)
  } else {
    const crown = width ? Math.max(2.4, width * 0.55) : 3.35
    batch.gem(u, y + 2 * k, v, crown * k, 6.6 * k, tint(0x4a7c48, k), 7)
    batch.gem(u + 0.6, y + 4.4 * k, v, crown * 0.76 * k, 5.6 * k, tint(0x5c8a50, k), 6)
  }
}

function along(line, spacing, visit) {
  for (let i = 1; i < line.length; i++) {
    const [a, b] = line[i - 1],
      [c, d] = line[i]
    const n = Math.ceil(Math.hypot(c - a, d - b) / spacing)
    for (let j = 0; j < n; j++) visit(a + ((c - a) * j) / n, b + ((d - b) * j) / n)
  }
}

function inSector(u, v, x, z) {
  return u >= x && u < x + sector && v >= z && v < z + sector
}

function visitFoliage(features, x, z, rng, visit) {
  const woods = [
    ...features.woods.filter((area) => area.type !== 'hedge'),
    ...list(features, 'stands'),
    ...list(features, 'forestMask'),
  ]
  if (woods.length) {
    const n = Math.ceil(sector / treeSpacing)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const u = x + ((i + rng()) * sector) / n,
          v = z + ((j + rng()) * sector) / n
        const wood = woods.find((area) => contains(area, u, v))
        if (wood && !features.ponds.some((p) => contains(p, u, v)))
          visit(u, v, wood.type === 'pine' ? 'pine' : 'wood')
      }
  }
  const hedgeWoods = features.woods.filter((area) => area.type === 'hedge')
  if (hedgeWoods.length) {
    const n = Math.ceil(sector / hedgeSpacing)
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const u = x + ((i + rng()) * sector) / n,
          v = z + ((j + rng()) * sector) / n
        if (hedgeWoods.some((area) => contains(area, u, v)) && !features.ponds.some((p) => contains(p, u, v)))
          visit(u, v, 'hedge')
      }
  }
  for (const area of list(features, 'hedgeAreas')) {
    if (area.type === 'align' || area.type === 'hedge') {
      along(area.rings[0], area.type === 'align' ? 4.2 : hedgeSpacing, (u, v) => {
        if (!inSector(u, v, x, z) || !contains(area, u, v)) return
        if (features.ponds.some((p) => contains(p, u, v))) return
        visit(u, v, area.type === 'align' ? 'wood' : 'hedge', area.width)
      })
    } else {
      const n = Math.ceil(sector / (area.type === 'brush' ? treeSpacing * 1.4 : treeSpacing))
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          const u = x + ((i + rng()) * sector) / n,
            v = z + ((j + rng()) * sector) / n
          if (contains(area, u, v) && !features.ponds.some((p) => contains(p, u, v)))
            visit(u, v, area.type === 'brush' ? 'hedge' : 'wood')
        }
    }
  }
  for (const { line } of features.hedges) {
    along(line, hedgeSpacing, (u, v) => {
      if (!inSector(u, v, x, z)) return
      if (features.ponds.some((p) => contains(p, u, v))) return
      visit(u, v, 'hedge')
    })
  }
  for (const tree of list(features, 'trees')) {
    if (!inSector(tree.x, tree.z, x, z)) continue
    visit(tree.x, tree.z, 'wood', tree.width)
  }
}

function details(batch, features, x, z) {
  for (const bank of list(features, 'banks')) {
    along(bank.line, 3.2, (u, v) => {
      if (!inSector(u, v, x, z)) return
      const y = ground(u, v)
      batch.box(u, y + 0.45, v, bank.type === 'levee' ? 2.4 : 1.8, 0.9, bank.type === 'levee' ? 2.4 : 1.8, 0x7a6848)
    })
  }
  for (const work of list(features, 'works')) {
    along(work.line, 2.4, (u, v) => {
      if (!inSector(u, v, x, z)) return
      const y = ground(u, v)
      if (work.type === 'bridge') batch.box(u, y + 0.55, v, 3.4, 0.35, 2.2, 0x8d8474)
      else batch.box(u, y + 0.7, v, 1.6, 1.4, 0.45, 0x7a6a5c)
    })
  }
  for (const item of list(features, 'marks')) {
    if (!inSector(item.x, item.z, x, z)) continue
    const y = ground(item.x, item.z)
    if (item.type === 'cross') {
      batch.box(item.x, y + 1.3, item.z, 0.18, 2.6, 0.18, 0xd8d0c0)
      batch.box(item.x, y + 2.05, item.z, 1.15, 0.16, 0.16, 0xd8d0c0)
    } else if (item.type === 'tower') {
      batch.tube(item.x, y, item.z, 1.3, 0.2, 7.5, 0x6a6258, 6)
    } else batch.box(item.x, y + 1.1, item.z, 1.6, 2.2, 1.2, 0x8a8680)
  }
  for (const item of list(features, 'springs')) {
    if (!inSector(item.x, item.z, x, z)) continue
    const y = ground(item.x, item.z)
    batch.tube(item.x, y, item.z, 1.15, 1.15, 0.45, 0x8d9094, 8)
    batch.tube(item.x, y + 0.2, item.z, 0.85, 0.85, 0.18, 0x4f8ea0, 8)
  }
  for (const item of list(features, 'barriers')) {
    if (!inSector(item.x, item.z, x, z)) continue
    const y = ground(item.x, item.z)
    batch.box(item.x, y + 0.7, item.z, 2.2, 1.4, 0.18, item.type === 'gate' ? 0x6b5a45 : 0x5a5348)
  }
  for (const node of list(features, 'nodes')) {
    if (!inSector(node.x, node.z, x, z)) continue
    const y = ground(node.x, node.z)
    batch.tube(node.x, y, node.z, 0.7, 0.7, 0.22, 0x2c5868, 7)
  }
}

function shadeAt(u, v) {
  const dx = ground(u + step, v) - ground(u - step, v)
  const dz = ground(u, v + step) - ground(u, v - step)
  return Math.max(0.58, Math.min(1.08, 0.8 - dx * 0.045 - dz * 0.03))
}

function build(parent, material, x, z) {
  const group = new T.Group()
  const features = featuresAt(x, z)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = textureSize
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = map.low
  ctx.fillRect(0, 0, textureSize, textureSize)
  ctx.scale(textureSize / sector, textureSize / sector)
  ctx.translate(-x, -z)
  paint(ctx, features, false, x, z)
  const seed = (x + size) * size + z
  const batch = new Batch(),
    rng = random(seed)
  const plants = []
  visitFoliage(features, x, z, random(seed), (u, v, kind, width) => {
    plants.push({ u, v, kind, width })
    if (!clearing(u, v)) shadow(ctx, u, v, kind === 'hedge' ? 'hedge' : 'wood')
  })
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 4
  const point = (u, v) => [u, ground(u, v), v]
  const shade = (u, v) => tint(0xffffff, shadeAt(u, v) * (0.94 + rng() * 0.06))
  for (let u = x; u < x + sector; u += step)
    for (let v = z; v < z + sector; v += step) {
      const nw = point(u, v),
        ne = point(u + step, v),
        sw = point(u, v + step),
        se = point(u + step, v + step)
      batch.tri(nw, sw, ne, shade(u, v))
      batch.tri(se, ne, sw, shade(u + step, v + step))
    }
  const uv = []
  for (let i = 0; i < batch.p.length; i += 3)
    uv.push((batch.p[i] - x) / sector, 1 - (batch.p[i + 2] - z) / sector)
  const surface = new T.MeshLambertMaterial({ vertexColors: true, map: texture })
  const mesh = batch.mesh(group, surface, false)
  mesh.geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  for (const b of features.buildings)
    if (b.x >= x && b.x < x + sector && b.z >= z && b.z < z + sector) house(batch, b)
  const look = random(seed + 17)
  for (const { u, v, kind, width } of plants) plant(batch, u, v, kind, look, width)
  details(batch, features, x, z)
  if (inSector(map.grotto.x, map.grotto.z, x, z)) grotto(batch)
  batch.mesh(group, material)
  parent.add(group)
  return {
    group,
    dispose() {
      parent.remove(group)
      for (const child of group.children) child.geometry.dispose()
      surface.dispose()
      texture.dispose()
    },
  }
}

export function plelanTerrain(group, material) {
  const cache = new Map()
  let last
  const pending = []
  return (x, z, far) => {
    const start = (v, min) => Math.max(min, Math.floor((v - far) / sector) * sector)
    const end = (v, max) => Math.min(max, Math.ceil((v + far) / sector) * sector)
    const key = [start(x, west), start(z, north), end(x, east), end(z, edge)].join(',')
    if (last !== key) {
      last = key
      pending.length = 0
      const active = new Set()
      for (let u = start(x, west); u < end(x, east); u += sector)
        for (let v = start(z, north); v < end(z, edge); v += sector) {
          if (!bandAt(u + sector / 2, v + sector / 2)) continue
          const id = u * size + v
          active.add(id)
          if (!cache.has(id)) {
            const dx = Math.max(0, u - x, x - u - sector)
            const dz = Math.max(0, v - z, z - v - sector)
            pending.push({ id, u, v, distance: Math.hypot(dx, dz) })
          }
        }
      pending.sort((a, b) => b.distance - a.distance)
      for (const [id, entry] of cache)
        if (!active.has(id)) {
          entry.dispose()
          cache.delete(id)
        }
    }
    // Cover the camera immediately, then spread distant mesh and texture creation over frames.
    if (pending.length) {
      const deadline = performance.now() + map.sectorBudgetMs
      do {
        const { id, u, v } = pending.pop()
        cache.set(id, build(group, material, u, v))
      } while (pending.length && (pending.at(-1).distance < 12 || performance.now() < deadline))
    }
    return cache.size
  }
}
