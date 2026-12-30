import * as T from 'three'
import { tint } from './geometry.js'
import { elevation } from '../../shared/plelan.js'

function split(points, side) {
  const result = []
  let prev = points.at(-1)
  for (const p of points) {
    if (prev.d * p.d < 0) {
      const f = prev.d / (prev.d - p.d)
      result.push({ x: prev.x + (p.x - prev.x) * f, z: prev.z + (p.z - prev.z) * f, d: 0 })
    }
    if (side * p.d >= 0) result.push(p)
    prev = p
  }
  return result
}

// Fold each triangle along the same ridge, keeping courtyard holes and concave plans.
export function house(batch, building) {
  const { rings, eaves, base, rise, id, type, wall: wallCode, roof: roofCode, light } = building
  const walls = { 1: 0xd4c6ae, 2: 0xcfc0a4, 3: 0xd0cec8, 4: 0xc4785c, 5: 0xe4dccb, 6: 0xa07850, 9: 0xc8beae }
  const roofs = { 1: 0xb45c3c, 2: 0x3a4554, 3: 0x9aa2a6, 4: 0x8b9498, 9: 0x5c646c }
  const wall =
    type === 'glass' ? 0x9ac4b9 : (walls[wallCode] ?? [0xf2ebe0, 0xece4d6, 0xf4eee4, 0xe6ddd0, 0xefe6d8][id % 5])
  const slate = tint(
    type === 'hall'
      ? 0x7d8c98
      : type === 'glass'
        ? 0xafcfce
        : (roofs[roofCode] ?? [0x343e4c, 0x3d4856, 0x4a5564, 0x364250][id % 4]),
    0.86,
  )
  const wallTint = tint(light ? tint(wall, 0.96) : wall, 0.92)
  // Keep the windows on a common datum, even on sloping streets.
  const { floors } = building
  const ground = base + 0.25
  const spacing = (eaves - ground) / floors
  const sill = Math.min(0.85, spacing * 0.32)
  const windowHeight = Math.min(1.13, spacing * 0.46)
  let longest = 0,
    nx = 0,
    nz = 1
  const outline = rings[0]
  for (const [i, [x, z]] of outline.entries()) {
    const [u, v] = outline[(i + 1) % outline.length]
    const len = Math.hypot(u - x, v - z)
    if (len > longest) {
      longest = len
      nx = (v - z) / len
      nz = (x - u) / len
    }
  }
  const projections = outline.map(([x, z]) => nx * x + nz * z)
  const min = Math.min(...projections),
    max = Math.max(...projections)
  if (max - min < 0.05) return
  const point = ([x, z]) => ({ x, z, d: (2 * (nx * x + nz * z) - min - max) / (max - min) })
  const top = (p) => [p.x, eaves + rise * (1 - Math.abs(p.d)), p.z]
  const vertices = rings.flat().map(point)
  const [outer, ...holes] = rings.map((r) => r.map(([x, z]) => new T.Vector2(x, z)))
  for (const face of T.ShapeUtils.triangulateShape(outer, holes)) {
    for (const side of [-1, 1]) {
      const poly = split(
        face.map((i) => vertices[i]),
        side,
      ).map(top)
      for (let j = 2; j < poly.length; j++) batch.tri(poly[0], poly[j], poly[j - 1], slate)
    }
  }
  for (const ring of rings) {
    for (const [i, coord] of ring.entries()) {
      const a = point(coord),
        b = point(ring[(i + 1) % ring.length])
      const dx = b.x - a.x,
        dz = b.z - a.z,
        length = Math.hypot(dx, dz)
      if (length < 0.02) continue
      const at = (s, y, offset = 0) => [
        a.x + (dx * s + dz * offset) / length,
        y,
        a.z + (dz * s - dx * offset) / length,
      ]
      const middle = a.d * b.d < 0 ? split([a, b], 1).find((p) => p.d === 0) : null
      const edge = middle ? [a, middle, b] : [a, b]
      for (let j = 1; j < edge.length; j++) {
        const p = edge[j - 1],
          q = edge[j]
        batch.quad([p.x, base, p.z], [q.x, base, q.z], top(q), top(p), wallTint)
      }
      if (length < 2.6 || type === 'glass') continue
      const count = Math.floor(length / (type === 'hall' ? 6 : 3.1))
      const outward = T.ShapeUtils.isClockWise(
        ring === outline ? outer : ring.map(([x, z]) => new T.Vector2(x, z)),
      )
        ? -1
        : 1
      function panel(s, y, w, h, depth, color) {
        const off = depth * outward
        batch.quad(
          at(s - w / 2, y, off),
          at(s + w / 2, y, off),
          at(s + w / 2, y + h, off),
          at(s - w / 2, y + h, off),
          color,
        )
      }
      for (let k = 0; k < count; k++) {
        const s = ((k + 0.5) * length) / count
        const [x, , z] = at(s, 0)
        const floor = elevation(x, z)
        if (eaves - floor < 2.25) continue
        const entrance = k === Math.floor(count / 2) && length >= 6
        for (let level = 0; level < floors; level++) {
          const door = level === 0 && entrance
          const y = door ? floor - 0.1 : ground + sill + level * spacing
          if (!door && y < floor + (entrance ? 2.35 : 0.2)) continue
          const w = door && type === 'hall' ? 3.2 : 1.04,
            h = door ? 2.23 : windowHeight
          if (y + h > eaves - 0.1) continue
          panel(s, y - 0.09, w + 0.22, h + 0.19, 0.035, 0xf6ebd9)
          panel(s, y, w, h, 0.065, door ? 0x664a3c : 0x365367)
          if (!door) {
            panel(s, y, 0.065, h, 0.08, 0xe6ddca)
            panel(s, y + h * 0.57, w, 0.055, 0.08, 0xe6ddca)
          }
        }
      }
      batch.beam(at(0, eaves - 0.08), at(length, eaves - 0.08), 0.16, 0.2, tint(slate, 0.78))
    }
  }
  if (type !== 'glass' && type !== 'church' && longest >= 6) {
    const ridge = (min + max) / 2
    const cx = outline.reduce((sum, [x]) => sum + x, 0) / outline.length
    const cz = outline.reduce((sum, [, z]) => sum + z, 0) / outline.length
    const along = nx * cx + nz * cz
    batch.box(cx + nx * (ridge - along), eaves + rise + 0.55, cz + nz * (ridge - along), 0.55, 1.15, 0.55, 0x8a7a6c)
  }
  if (type === 'church') {
    const { x, z } = building
    batch.box(x, eaves + 3.4, z, 5.2, 10, 5.2, wallTint)
    batch.tube(x, eaves + 8.4, z, 4.1, 0, 15, slate, 8)
  }
}
