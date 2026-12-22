import data from '../config/world.json' with { type: 'json' }
export const { places, npcs } = data
export const limit = data.size / 2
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
export function zone(x, z) {
  if (abs(x) < 38 && z < -191 && z > -272) return places[4].name
  if (x > 65 && abs(z) < 94) return places[2].name
  if (x < -75 && abs(z) < 73) return places[3].name
  return Math.max(abs(x), abs(z)) < 32 ? places[0].name : places[1].name
}
export function height(x, z) {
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
  const f = smooth(Math.min(lake, ruins, mine, d - 32) / 40)
  const terrain = waves * (6 + smooth((d - 150) / 150) * 13)
  return (
    f * (terrain * (0.2 + 0.8 * smooth(Math.min(abs(x), abs(z)) / 38)) + smooth((-z - 57) / 120) * 5) +
    5 * smooth((40 - mine) / 40)
  )
}
export function river(z) {
  return 76 + sin(z * 0.05) * smooth((z - 8) / 28) * 10
}
export function water(x, z) {
  return (
    (z > -38 && z < 90 && abs(x - river(z)) < 5 * clamp((90 - z) / 14)) ||
    ((x - 119) / 42) ** 2 + ((z + 31) / 28) ** 2 < 1
  )
}
export const obstacles = [],
  trees = [],
  rocks = [],
  ruins = []
const cells = new Map()
function key(x, z) {
  return Math.floor(x / 12) * 2048 + Math.floor(z / 12)
}
function obstacle(x, z, w, d, h, base = height(x, z), round = false) {
  const b = { x, z, w, d, h: h + base, base, round }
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
export function blocked(x, z, r = 0.36) {
  if (abs(x) > limit - r || abs(z) > limit - r || hits(x, z, r, height(x, z) + 0.45)) return true
  if (x > 65 && x < 165 && abs(z) > 1.95 - r && water(x, z) && z > -42) return true
  return false
}
export function cameraBlocked(x, y, z) {
  return height(x, z) > y - 0.16 || hits(x, z, 0.2, y)
}
export function move(e, dx, dz) {
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.24))
  dx /= n
  dz /= n
  for (let i = 0; i < n; i++) {
    const y = height(e.x, e.z)
    if (dx && !blocked(e.x + dx, e.z) && height(e.x + dx, e.z) - y <= abs(dx) * 0.91) e.x += dx
    if (dz && !blocked(e.x, e.z + dz) && height(e.x, e.z + dz) - height(e.x, e.z) <= abs(dz) * 0.91) e.z += dz
  }
}
circle(0, 0, 2.25, 4)
for (const [x, z, q, kind] of data.houses) {
  const c = Math.round(cos((q * Math.PI) / 2)),
    s = Math.round(sin((q * Math.PI) / 2))
  function wall(u, v, w, d, h = 4.8, b = 0) {
    obstacle(x + c * u + s * v, z + c * v - s * u, q % 2 ? d : w, q % 2 ? w : d, h, b)
  }
  wall(0, -3.35, 3.8, 0.22)
  for (const side of [-1, 1]) {
    wall(side * 3.65, 0, 0.2, 3.4)
    if (kind !== 'stable') wall(side * 2.52, 3.35, 1.35, 0.2)
    else wall(side * 3.5, 3.35, 0.22, 0.2)
  }
  wall(0, 0, 4.4, 4.1, 3.9, 4.25)
  wall(0, 3.35, 1.17, 0.23, 1.55, 3.05)
  wall(0, -2.2, 2.8, 0.5, 1.12)
  if (kind === 'forge') wall(2.2, 4.6, 0.68, 0.53, 1.2)
}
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
obstacle(119, -61, 16, 5.25, 15)
for (const edge of [-1, 1]) obstacle(76, edge * 2.08, 6.12, 0.105, 1.4)
for (const [x, z, h] of data.trees) {
  trees.push([x, z, h])
  circle(x, z, h * 0.045, h * 0.85)
}
const rng = random()
for (let i = 0; i < data.forestDensity + data.wildDensity; i++) {
  const dense = i < data.forestDensity
  const x = (rng() - 0.5) * (dense ? 310 : data.size),
    z = (rng() - 0.5) * (dense ? 320 : data.size) - (dense ? 70 : 0)
  if (
    Math.min(abs(x), abs(z)) < 4.6 ||
    Math.max(abs(x), abs(z)) < 28 ||
    water(x, z) ||
    blocked(x, z, 0.85) ||
    (x < -89 && x > -148 && abs(z) < 19) ||
    (abs(x) < 33 && z < -190 && z > -269) ||
    (x > 65 && x < 167 && z > -75 && z < 2)
  )
    continue
  if (rng() < 0.24) {
    const r = 0.42 + 1.6 * rng()
    rocks.push([x, z, r])
    circle(x, z, r * 0.89, r * 1.17)
  } else {
    const h = 4 + 8 * rng()
    trees.push([x, z, h])
    circle(x, z, 0.042 * h, h * 0.83)
  }
}
