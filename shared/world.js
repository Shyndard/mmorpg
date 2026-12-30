import { buildingCollision } from './landscape.js'
import { insideMap, bandAt } from './plelan-bounds.js'
import { elevation } from './plelan.js'
import plelan from '../config/plelan.json' with { type: 'json' }

import activityRules from '../config/activities.json' with { type: 'json' }
import expeditions from '../config/expeditions.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import zones from '../config/zones.json' with { type: 'json' }
import { dangerTier, capital, capitalDistance, landmarks, structures, roadDistance } from './geography.js'
import raid from '../config/raid.json' with { type: 'json' }
import data from '../config/world.json' with { type: 'json' }
import economy from '../config/economy.json' with { type: 'json' }
import game from '../config/game.json' with { type: 'json' }
import props from '../config/props.json' with { type: 'json' }
import { terrainOffset } from './terrain.js'
export const sameWorld = (a, b) => (a.world ?? 'frostvale') === (b.world ?? 'frostvale')

export const sites = Object.entries(economy.fields).flatMap(([item, field]) =>
  field.sites.map(([x, z]) => ({ item, x, z, name: field.name, tree: field.trade === 'lumber' })),
)
export const { places, npcs, houses } = data
export const limit = data.size / 2
export const cityRadius = 32
export function random(seed = data.seed) {
  let i = seed
  return () => (i = (Math.imul(i, 1664525) + 1013904223) >>> 0) / 4294967296
}
const abs = Math.abs,
  sin = Math.sin,
  cos = Math.cos
export const clamp = (t) => Math.max(0, Math.min(1, t))
function smooth(t) {
  t = clamp(t)
  return t * t * (3 - 2 * t)
}
const arenaDistance = (x, z) => Math.hypot(x - raid.x, z - raid.z) - raid.radius
export function zone(x, z, world) {
  if (world === 'plelan') {
    for (const place of [plelan.grotto, plelan.paimpont, plelan.tremelin, plelan.wolf])
      if (Math.hypot(x - place.x, z - place.z) < place.radius) return place.name
    return plelan.name
  }
  if (arenaDistance(x, z) <= 0) return raid.arena
  if (abs(x) < 38 && z < -191 && z > -272) return places[4].name
  if (capitalDistance(x, z) < capital.radius)
    return Math.abs(x - capital.x) < 31 && z < capital.z - 26 ? 'Château du Zénith' : 'Soléclat'
  if (inTown(x, z)) return places[0].name
  if (x > 65 && x < 171 && abs(z) < 94) return places[2].name
  if (x < -93 && x > -157 && abs(z) < 37) return places[3].name
  if (abs(x) < 36 && z < -90 && z > -155) return places[1].name
  return (
    landmarks.find((p) => Math.hypot(p.x - x, p.z - z) < 30)?.name ??
    expeditions.groves.find((g) => Math.hypot(x - g.x, z - g.z) < g.radius)?.name ??
    zones[dangerTier(x, z)].name
  )
}
export function areaLevel(p) {
  if (p.dungeon) return p.rift?.level ?? raid.dungeon.level
  if (p.instance || p.world === 'plelan') return 1
  if (arenaDistance(p.x, p.z) <= 0) return raid.level
  return zones[dangerTier(p.x, p.z)].level
}
function topography(x, z) {
  const d = Math.max(abs(x), abs(z))
  if (d <= 32) return 0
  if (x > 65 && x < 165 && z > -73 && z < 97) return 0
  const waves =
    sin(0.028 * x + 0.013 * z) * cos(z * 0.033) +
    0.37 * sin(0.06 * x - 0.051 * z) +
    0.115 * cos(x * 0.133 + z * 0.1)
  const lake = Math.max(65 - x, x - 165, -73 - z, z - 97)
  const ruins = Math.max(abs(x + 120) - 25, abs(z) - 22)
  const mine = Math.max(abs(x) - 37, abs(z + 230) - 46)
  const f = smooth(Math.min(lake, ruins, mine, d - 32, arenaDistance(x, z) - 4) / 40)
  const terrain = waves * (6 + smooth((d - 150) / 180) * 3)
  const base =
    f * (terrain * (0.2 + 0.8 * smooth(Math.min(abs(x), abs(z)) / 38)) + smooth((-z - 57) / 120) * 5) +
    5 * smooth((40 - mine) / 40)
  if (d < 180) return base
  const plateau = smooth((capital.radius + 130 - capitalDistance(x, z)) / 112)
  if (plateau === 1) return capital.height
  const ridge = abs(sin(x * 0.008 + cos(z * 0.01) * 1.6) + 0.4 * sin(z * 0.015))
  const relief = smooth((d - 220) / 210) * (ridge ** 2 * 5 + 5 * sin(z * 0.013) + 6 * cos(x * 0.01))
  return (1 - plateau) * (base + relief) + capital.height * plateau
}
// Build a small level clearing under each monument and feather its edges.
const clearings = [...landmarks, ...expeditions.wells].map(({ x, z, kind }) => ({
  x,
  z,
  y: topography(x, z),
  radius: kind === 'hamlet' ? 32 : kind ? 17 : 4,
}))
function groundHeight(x, z) {
  for (const p of clearings) {
    if (abs(p.x - x) > p.radius + 23 || abs(p.z - z) > p.radius + 23) continue
    const weight = smooth((Math.hypot(p.x - x, p.z - z) - p.radius) / 23)
    return p.y + (topography(x, z) - p.y) * weight
  }
  return topography(x, z)
}
export function height(x, z, world) {
  if (world === 'plelan') return elevation(x, z)
  // A full terrain grid cell beyond the arena keeps interpolated triangles level.
  // Both encounters share the same coordinates and the grotto has a floor at y = 0.
  let margin = arenaDistance(x, z)
  if (data.ponds)
    for (const p of data.ponds) {
      if (abs(p.x - x) < p.radius + 20 && abs(p.z - z) < p.radius + 20)
        margin = Math.min(margin, Math.hypot(p.x - x, p.z - z) - p.radius + 5)
    }
  if (margin <= 9) return 0
  return (groundHeight(x, z) + terrainOffset(x, z)) * smooth((margin - 9) / 16)
}
export function river(z) {
  return 76 + sin(z * 0.05) * smooth((z - 8) / 28) * 10
}
export function water(x, z, world) {
  if (world === 'plelan') return false
  return (
    (z > -38 && z < 90 && abs(x - river(z)) < 5 * clamp((90 - z) / 14)) ||
    ((x - 119) / 42) ** 2 + ((z + 31) / 28) ** 2 < 1 ||
    !!data.ponds?.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < p.radius ** 2)
  )
}
export function onBridge(x, z) {
  return x > 69 && x < 83 && abs(z) < 2.2
}
export function swimming(x, z, world) {
  return water(x, z, world) && !onBridge(x, z)
}
export function inTown(x, z, margin = 0) {
  return Math.max(abs(x), abs(z)) < cityRadius + margin || capitalDistance(x, z) < capital.radius + margin
}
export const cityTree = inTown
export function houseLocal(x, z, i) {
  const [hx, hz, q] = houses[i]
  const a = (q * Math.PI) / 2,
    c = Math.round(cos(a)),
    s = Math.round(sin(a))
  const dx = x - hx,
    dz = z - hz
  return { u: c * dx - s * dz, v: s * dx + c * dz }
}
export function houseAt(x, z) {
  for (let i = 0; i < houses.length; i++) {
    const { u, v } = houseLocal(x, z, i)
    if (abs(u) < 3.35 && abs(v) < 3.05) return i
  }
  return -1
}
export const guildHall = houses.findIndex((house) => house[3] === 'guildhall')
export function houseWorld(u, v, i = guildHall) {
  const [hx, hz, q] = houses[i]
  const a = (q * Math.PI) / 2,
    c = Math.round(cos(a)),
    s = Math.round(sin(a))
  return { x: hx + c * u + s * v, z: hz + c * v - s * u }
}
function spotDistance(u, v, point) {
  return Math.hypot(
    Math.max(0, abs(u - point.u) - (point.w || 0)),
    Math.max(0, abs(v - point.v) - (point.d || 0)),
  )
}
export function nearHousePoint(p, point, reach = social.house.reach) {
  if (!p.instance || !point) return false
  const { u, v } = houseLocal(p.x, p.z, guildHall)
  return spotDistance(u, v, point) <= reach
}
export function nearHallChest(p) {
  return social.house.chests.some((chest) => nearHousePoint(p, chest))
}
export function houseSpot(p) {
  if (!p.instance) return null
  const { reach, chests, stairs, exit, roomChest } = social.house
  const { u, v } = houseLocal(p.x, p.z, guildHall)
  const spots =
    p.room == null
      ? [
          ['chest', chests[0]],
          ['chest', chests[1]],
          ['stairs', stairs],
          ['exit', exit],
        ]
      : [
          ['stairs', stairs],
          ['roomChest', roomChest],
        ]
  let best = null,
    bestD = reach
  for (const [kind, spot] of spots) {
    const d = spotDistance(u, v, spot)
    if (d <= bestD) {
      bestD = d
      best = kind
    }
  }
  return best
}
export const obstacles = [],
  trees = [],
  rocks = [],
  ruins = []
const cells = new Map()
function key(x, z) {
  return Math.floor(x / 12) * 2048 + Math.floor(z / 12)
}
function obstacle(x, z, w, d, h, base = height(x, z), round = false, house = -1) {
  const b = { x, z, w, d, h: h + base, base, round, house }
  obstacles.push(b)
  for (let u = Math.floor((x - w - 1) / 12); u <= Math.floor((x + w + 1) / 12); u++)
    for (let v = Math.floor((z - d - 1) / 12); v <= Math.floor((z + d + 1) / 12); v++) {
      const index = u * 2048 + v
      if (!cells.has(index)) cells.set(index, [])
      cells.get(index).push(b)
    }
}
const circle = (x, z, r, h) => obstacle(x, z, r, r, h, height(x, z), true)
function hits(x, z, r, y) {
  const near = cells.get(key(x, z))
  if (!near) return false
  for (const a of near) {
    if (y != null && (y > a.h || y < a.base - 0.2)) continue
    const dx = abs(a.x - x),
      dz = abs(a.z - z)
    if (a.round ? dx * dx + dz * dz < (r + a.w) ** 2 : dx < r + a.w && dz < r + a.d) return true
  }
  return false
}
export function solid(x, z, r = 0.36, world) {
  if (world === 'plelan') return !insideMap(x, z, r) || buildingCollision(x, z, r)
  return abs(x) > limit - r || abs(z) > limit - r || hits(x, z, r, height(x, z) + 0.45)
}
export function blocked(x, z, r = 0.36, swim = false, aquatic = false, world) {
  if (solid(x, z, r, world)) return true
  if (aquatic) return !swimming(x, z, world)
  if (!swim && swimming(x, z, world)) return true
  return false
}
export function cameraBlocked(x, y, z, ignoreHouse = -1, world) {
  if (height(x, z, world) > y - 0.16) return true
  if (world === 'plelan') return buildingCollision(x, z, 0.2, y)
  const near = cells.get(key(x, z))
  if (!near) return false
  for (const a of near) {
    if (ignoreHouse >= 0 && a.house === ignoreHouse) continue
    if (y > a.h || y < a.base - 0.2) continue
    const dx = abs(a.x - x),
      dz = abs(a.z - z)
    if (a.round ? dx * dx + dz * dz < (0.2 + a.w) ** 2 : dx < 0.2 + a.w && dz < 0.2 + a.d) return true
  }
  return false
}
export function flightHeight(x, z, world, y) {
  const ground = world === 'plelan' ? elevation(x, z) : 0
  return Math.max(ground + game.noclipFloor, Math.min(game.noclipCeiling + Math.max(0, ground), y))
}
export function move(e, dx, dz) {
  if (e.noclip) {
    if (e.dungeon) {
      const x = e.x + dx - raid.x,
        z = e.z + dz - raid.z
      const scale = Math.min(1, (raid.radius - 1) / Math.max(0.01, Math.hypot(x, z)))
      e.x = raid.x + x * scale
      e.z = raid.z + z * scale
      return
    }
    if (e.world === 'plelan') {
      const current = bandAt(e.x, e.z)
      if (!current) return
      const x = e.x + dx, z = e.z + dz
      e.x = insideMap(x, e.z, 0.36) ? x : Math.max(current.left + 0.36, Math.min(current.right - 0.36, x))
      if (insideMap(e.x, z, 0.36)) e.z = z
      else e.z = Math.max(current.top + 0.36, Math.min(current.bottom - 0.36, z))
      return
    }
    const edge = limit - 0.36
    e.x = Math.max(-edge, Math.min(edge, e.x + dx))
    e.z = Math.max(-edge, Math.min(edge, e.z + dz))
    return
  }
  if (e.dungeon) {
    const x = e.x + dx - raid.x,
      z = e.z + dz - raid.z
    const scale = Math.min(1, (raid.radius - 1) / Math.max(0.01, Math.hypot(x, z)))
    e.x = raid.x + x * scale
    e.z = raid.z + z * scale
    return
  }
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.24))
  dx /= n
  dz /= n
  const swim = e.kind === 'player' || e.kind === 'pet'
  const aquatic = !!e.aquatic
  for (let i = 0; i < n; i++) {
    const y = height(e.x, e.z, e.world)
    if (
      dx &&
      !blocked(e.x + dx, e.z, 0.36, swim, aquatic, e.world) &&
      height(e.x + dx, e.z, e.world) - y <= abs(dx) * game.maxSlope
    )
      e.x += dx
    if (
      dz &&
      !blocked(e.x, e.z + dz, 0.36, swim, aquatic, e.world) &&
      height(e.x, e.z + dz, e.world) - height(e.x, e.z, e.world) <= abs(dz) * game.maxSlope
    )
      e.z += dz
  }
}
circle(0, 0, 2.25, 4)
for (const [index, [x, z, q, kind]] of data.houses.entries()) {
  const c = Math.round(cos((q * Math.PI) / 2)),
    s = Math.round(sin((q * Math.PI) / 2))
  function wall(u, v, w, d, h = 4.8, b = 0) {
    obstacle(x + c * u + s * v, z + c * v - s * u, q % 2 ? d : w, q % 2 ? w : d, h, b, false, index)
  }
  wall(0, -3.35, 3.8, 0.22)
  if (kind === 'guildhall') wall(0, 3.35, 1.2, 0.22, 3.05)
  for (const side of [-1, 1]) {
    wall(side * 3.65, 0, 0.2, 3.4)
    if (kind !== 'stable') wall(side * 2.52, 3.35, 1.35, 0.2)
    else wall(side * 3.5, 3.35, 0.22, 0.2)
  }
  wall(0, 0, 4.4, 4.1, 3.9, 4.25)
  // The roof extends past the walls. Keep the camera clear of beams and icicles.
  for (const side of [-1, 1]) wall(side * 4.48, 0, 0.77, 4.59, 2.4, 2.65)
  wall(0, 3.35, 1.17, 0.23, 1.55, 3.05)
  if (kind === 'guildhall') for (const chest of social.house.chests) wall(chest.u, chest.v, 1.05, 0.51, 1.1)
  else wall(0, -2.2, 2.8, 0.5, 1.12)
  if (kind === 'forge') wall(2.2, 4.6, 0.68, 0.53, 1.2)
  if (kind === 'guildhall') {
    const { stairs } = social.house
    wall(stairs.u, stairs.v, stairs.w, stairs.d, stairs.h)
  }
}
for (const { x, z } of Object.values(economy.stations)) obstacle(x, z, 1.05, 0.52, 1.35)
for (const [x, z] of data.lamps) circle(x, z, 0.18, 3.5)
for (const [x, z] of data.fires) circle(x, z, 0.82, 1.2)
circle(8.7, -24.4, 2.65, 14)
for (const s of [-1, 1]) {
  obstacle(s * 17.65, -232, 12.5, 32, 14)
  obstacle(s * 10, -198, 5.65, 2.2, 15)
  for (let z = -199; z > -260; z -= 10) obstacle(s * 4.4, z, 0.45, 0.5, 7)
  for (let i = 0; i < 6; i++) {
    const x = -98 - i * 8,
      z = s * (i === 0 ? 5 : 12),
      h = [8, 4, 6, 9, 7, 3][i] + (s + 1) * 0.4
    ruins.push([x, z, h])
    obstacle(x, z, 1.45, 1.45, h)
  }
  circle(-126, s * 6, 1.85, 7)
}
obstacle(0, -231, 6, 34, 11, 11)
obstacle(0, -262, 6, 2, 14)
obstacle(3.21, -227, 1.1, 1.74, 2)
// A walkable recess under the centre of the waterfall.
for (const s of [-1, 1]) obstacle(119 + s * 9.5, -61, 6.5, 5.25, 15)
obstacle(119, -63, 3, 2.6, 15)
export function atDungeonDoor(p) {
  if (p.world === 'plelan') return false
  const point = p.dungeon ? raid.dungeon.exit : raid.dungeon.door
  return (
    (!p.instance || p.dungeon) &&
    Math.hypot(p.x - point.x, p.z - point.z, p.y - (p.dungeon ? 0 : height(point.x, point.z))) <=
      raid.dungeon.reach &&
    (p.dungeon || point.x !== 119 || point.z !== -59 || p.z < -57.25)
  )
}
for (const edge of [-1, 1]) obstacle(76, edge * 2.08, 6.12, 0.105, 1.4)
for (const [x, z, h] of data.trees) {
  trees.push([x, z, h, true])
  circle(x, z, h * 0.045, h * 0.85)
}
for (const { x, z, w, d, h, type } of structures)
  if (type !== 'gate') obstacle(x, z, w, d, h, height(x, z), type === 'tower' || type === 'relay')
for (const site of sites) if (site.tree) circle(site.x, site.z, 0.28, 0.6)
function plantWild(x, z, h) {
  trees.push([x, z, h, cityTree(x, z)])
  circle(x, z, 0.042 * h, h * 0.83)
}
function plantRock(x, z, r) {
  rocks.push([x, z, r])
  circle(x, z, r * 0.89, r * 1.17)
}
if (Array.isArray(props.trees) || Array.isArray(props.rocks)) {
  for (const [x, z, h] of props.trees || []) plantWild(x, z, h)
  for (const [x, z, r] of props.rocks || []) plantRock(x, z, r)
} else {
  const rng = random()
  for (let i = 0; i < data.forestDensity + data.wildDensity; i++) {
    const dense = i < data.forestDensity
    const x = (rng() - 0.5) * (dense ? 310 : data.size),
      z = (rng() - 0.5) * (dense ? 320 : data.size) - (dense ? 70 : 0)
    if (
      (Math.max(abs(x), abs(z)) < 275 && Math.min(abs(x), abs(z)) < 4.6) ||
      roadDistance(x, z) < 5 ||
      capitalDistance(x, z) < capital.radius + 9 ||
      clearings.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius + 5) ||
      Math.max(abs(x), abs(z)) < 28 ||
      water(x, z) ||
      arenaDistance(x, z) < 4 ||
      (Math.abs(x) < 50 && Math.abs(z) < 110 && sites.some((s) => Math.hypot(s.x - x, s.z - z) < 2.6)) ||
      blocked(x, z, 0.85) ||
      (x < -89 && x > -148 && abs(z) < 19) ||
      (abs(x) < 33 && z < -190 && z > -269) ||
      (x > 65 && x < 167 && z > -75 && z < 2)
    )
      continue
    if (rng() < 0.24) plantRock(x, z, 0.42 + 1.6 * rng())
    else plantWild(x, z, 4 + 8 * rng())
  }
}

function hamletSites() {
  const extra = []
  for (const town of places.filter((p) => p.kind === 'hamlet')) {
    let count = 0
    for (let n = 0; n < 48; n++) {
      const angle = n * 2.4,
        radius = 23 + n * 0.36
      const x = town.x + Math.sin(angle) * radius,
        z = town.z + Math.cos(angle) * radius
      if (
        roadDistance(x, z) < 6 ||
        blocked(x, z, 2.4) ||
        water(x, z) ||
        expeditions.wells.some((w) => Math.hypot(w.x - x, w.z - z) < 6)
      )
        continue
      const level = areaLevel({ x, z })
      const goods = economy.hamletResources.find((row) => level >= row.minLevel)?.items
      if (!goods || count >= goods.length) break
      const item = goods[count++],
        field = economy.fields[item],
        tree = field.trade === 'lumber'
      if (!data.excludedSites?.some(([u, v]) => Math.abs(x - u) < 0.05 && Math.abs(z - v) < 0.05))
        extra.push({ item, x, z, name: field.name, tree })
    }
  }
  return extra
}
// Keep the initial resource IDs stable and plant gathering sites on open ground.
for (const site of hamletSites()) {
  sites.push(site)
  if (site.tree) circle(site.x, site.z, 0.28, 0.6)
}

// Old-growth groves have solid trunks and no harvesting nodes.
export const ancientTrees = []
const forestRandom = random(data.seed + 783)
const groves = [...expeditions.groves]
for (let i = 0; i < expeditions.wildGroves; i++) {
  const x = (forestRandom() - 0.5) * data.size,
    z = (forestRandom() - 0.5) * data.size
  if (Math.max(abs(x), abs(z)) > 300) groves.push({ x, z, radius: 55 + 65 * forestRandom() })
}
if (Array.isArray(props.ancients)) {
  for (const [x, z, h] of props.ancients) {
    ancientTrees.push([x, z, h])
    circle(x, z, h * 0.042, h * 0.85)
  }
} else
  for (const g of groves) {
    const step = expeditions.treeSpacing
    for (let dx = -g.radius; dx < g.radius; dx += step)
      for (let dz = -g.radius; dz < g.radius; dz += step) {
        if (Math.hypot(dx, dz) > g.radius * (0.75 + 0.3 * forestRandom())) continue
        const x = g.x + dx + forestRandom() * step * 0.76,
          z = g.z + dz + forestRandom() * step * 0.76
        if (
          Math.max(abs(x), abs(z)) < 165 ||
          capitalDistance(x, z) < capital.radius + 15 ||
          roadDistance(x, z) < 9 ||
          clearings.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius + 10) ||
          arenaDistance(x, z) < 8 ||
          sites.some((p) => Math.hypot(x - p.x, z - p.z) < 4) ||
          blocked(x, z, 2.4)
        )
          continue
        const h = 14 + forestRandom() * 14
        ancientTrees.push([x, z, h])
        circle(x, z, h * 0.042, h * 0.85)
      }
  }
export function clearLine(a, b, endMargin = 0, radius = 0.12) {
  if (!sameWorld(a, b)) return false
  const length = Math.hypot(a.x - b.x, a.z - b.z)
  const steps = Math.ceil(length / 0.42)
  for (let i = 1; i < steps; i++) {
    const f = i / steps
    if (length * (1 - f) <= endMargin) break
    if (solid(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f, radius, a.world)) return false
  }
  return true
}

export function atGuildDoor(p) {
  const { door, range } = social.house
  return !p.instance && Math.hypot(p.x - door.x, p.z - door.z, p.y) <= range && clearLine(p, door)
}

export function canInteract(p, e) {
  if (!sameWorld(p, e) || p.instance || (economy.fields[e.item]?.trade === 'fish' && swimming(p.x, p.z)))
    return false
  if (e.kind === 'station')
    return Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) <= economy.stationRange && clearLine(p, e, 1.38)
  const range =
    economy.fields[e.item]?.trade === 'fish'
      ? economy.castDistance
      : e.kind === 'node'
        ? economy.gatherDistance
        : game.interactionDistance
  return (
    Math.hypot(p.x - e.x, p.y - e.y, p.z - e.z) <= range &&
    clearLine(p, e, e.fir !== undefined ? 0.68 : e.kind === 'node' ? 0.45 : 0)
  )
}

// Install props after terrain generation so existing trees and resource IDs stay stable.
export const activities = activityRules.activities.map((spec, index) => {
  const center = places[spec.place] ?? expeditions.groves[spec.grove]
  const level = areaLevel(center)
  function prop([type, dx, dz, label], slot) {
    const x = center.x + dx,
      z = center.z + dz
    const radius = type === 'tent' ? 1.35 : type === 'banner' || type === 'lamp' ? 0.32 : 0.88
    const h = ['lamp', 'banner', 'coil', 'pillar', 'bell', 'tent', 'scope', 'rune', 'crystal'].includes(type)
      ? 2.5
      : 1.25
    circle(x, z, radius, h)
    return { type, x, z, y: height(x, z), radius, h, label, slot, index }
  }
  return {
    ...spec,
    index,
    center,
    level,
    gold: level * activityRules.goldPerLevel,
    xp: level * activityRules.xpPerLevel,
    steps: spec.steps.map(prop),
    scenery: spec.scenery.map(prop),
  }
})

export function canUseProp(p, prop) {
  return (
    !p.instance &&
    Math.hypot(p.x - prop.x, p.z - prop.z, p.y - prop.y) <= activityRules.reach &&
    clearLine(p, prop, prop.radius + 0.15)
  )
}
