import { capital, capitalDistance, roadDistance } from '../../shared/geography.js'
import * as T from 'three'
import { Batch, tint, snow, ice, beam, wood, stone } from './geometry.js'
import {
  activities,
  height,
  random,
  limit,
  trees,
  ancientTrees,
  rocks,
  clamp,
  water,
} from '../../shared/world.js'

export function conifer(near, base = -0.12) {
  const b = new Batch()
  b.tube(0, base, 0, 0.043, 0.015, 0.85 - base, beam, near ? 7 : 4)
  const shades = [0x123f4a, 0x19555b, 0x186462, 0x277973, 0x39847b]
  // An irregular scalloped outline on each skirt. Snow overhangs its lower boughs.
  for (let j = 0; j < (near ? 5 : 3); j++) {
    const f = j / (near ? 4 : 2),
      r = 0.223 - 0.14 * f,
      y = 0.155 + 0.608 * f,
      h = 1 - y - (1 - f) * 0.5
    const n = near ? 10 : 6
    const ring = (radius, u, v, tilt) =>
      Array.from({ length: n }, (_, i) => {
        const a = (i * Math.PI * 2) / n + j * 2.15,
          k = i % 2
        const w = radius * r * (1 - k * 0.26 + 0.08 * Math.sin(13 * a))
        return [Math.sin(a) * w + tilt, y + u * h + (k + 0.25 * Math.sin(a * 3.1)) * v * h, Math.cos(a) * w]
      })
    function strip(lo, hi, color) {
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n
        b.tri(lo[i], lo[next], hi[i], color)
        if (hi[0] !== hi[1]) b.tri(hi[i], lo[next], hi[next], color)
      }
    }
    const base = ring(1, 0, 0.13, 0)
    const cap = ring(0.95, 0.12, 0.17, 0.002)
    strip(base, ring(0.73, 0.41, 0.13, 0), shades[j])
    strip(cap, Array(n).fill([0.01, y + h, 0.01]), j === 0 ? 0xc0dbe9 : 0xe6f4fb)
    if (near) {
      const core = [0, y + h * 0.17, 0]
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n
        b.tri(core, base[next], base[i], 0x123546)
        b.tri(core, cap[next], cap[i], ice)
        if (i % 2 === 0) {
          const [x, t, z] = cap[i]
          b.tri(cap[i], [x * 0.75, t + 0.22 * h, z * 0.75], cap[next], snow)
        }
      }
    }
  }
  return b.geometry()
}
function boulder() {
  const g = new Batch()
  g.tube(0, -0.29, 0, 1, 0.97, 0.85, 0x667291, 7, 0.87, 0.09)
  g.tube(0.09, 0.56, 0, 0.97, 0.56, 0.45, 0x7d91ab, 7, 0.87, 0.03)
  g.tube(0.105, 0.69, 0, 0.94, 0.52, 0.45, snow, 7, 0.91, 0.05)
  return g.geometry()
}
const activityProps = activities.flatMap((a) => [...a.steps, ...a.scenery])

function ground(x, z, step) {
  const p = [],
    c = [],
    indices = [],
    n = 64 / step
  const props = activityProps.filter((o) => o.x >= x - 5 && o.x <= x + 69 && o.z >= z - 5 && o.z <= z + 69)
  const soil = new T.Color(0x9d8271),
    grass = new T.Color(0x86a678),
    ash = new T.Color(0x70798f)
  const white = new T.Color(0xe4f0ff),
    blue = new T.Color(0xb7d4ee)
  const dirt = new T.Color(0xb78d75),
    pave = new T.Color(0x9a8b92),
    bank = new T.Color(0x6da2b6)
  for (let i = 0; i <= n; i++)
    for (let j = 0; j <= n; j++) {
      const X = x + i * step,
        Z = z + j * step,
        dist = Math.max(Math.abs(X), Math.abs(Z))
      let y = height(X, Z)
      if (step === 1) {
        if (Math.abs(X) === 64 && Z % 2) y = (height(X, Z + 1) + height(X, Z - 1)) * 0.5
        if (Math.abs(Z) === 64 && X % 2) y = (height(X + 1, Z) + height(X - 1, Z)) * 0.5
      }
      p.push(X, y, Z)
      const rng = random((X * 9173 + Z * 5479) >>> 0)
      const near = dist < 30
      const lane = near ? Math.min(Math.abs(X), Math.abs(Z)) : roadDistance(X, Z)
      const width = near ? 3.5 : 4.7
      const d = Math.min(
        lane + 0.56 * Math.sin(0.52 * dist) + 0.35 * Math.cos(dist * 0.22),
        Math.hypot(X, Z) - 2.5,
        near && Math.abs(X) <= 7 ? Math.abs(Math.abs(Z) - 10) + 0.9 : 500,
      )
      const path = clamp((width - d + rng() * 0.52) / 1.56)
      const col = white
        .clone()
        .lerp(blue, 0.27 + 0.22 * Math.sin(0.34 * X + 0.18 * Z))
        .lerp(near ? pave : dirt, path)
        .multiplyScalar(0.91 + 0.15 * rng())
      for (const obj of props) {
        const d2 = (X - obj.x) ** 2 + (Z - obj.z) ** 2
        if (d2 >= 20) continue
        const base = ['wheat', 'flowers', 'hive'].includes(obj.type)
          ? grass
          : ['ore', 'brazier', 'crystal', 'anvil', 'pillar', 'rune'].includes(obj.type)
            ? ash
            : soil
        col.lerp(base, clamp((18 - d2) / 16) * (0.56 + rng() * 0.38))
      }
      if (capitalDistance(X, Z) <= capital.radius) {
        const u = Math.abs(X - capital.x),
          v = Math.abs(Z - capital.z)
        const street = Math.min(u, v)
        col
          .set(street === 6 ? 0xdfb059 : street < 6 ? 0xc2b098 : 0x92909a)
          .multiplyScalar(0.86 + 0.21 * rng())
      }
      if (water(X, Z)) col.copy(bank)
      if (Z < -197 && Z > -261 && Math.abs(X) < 8) col.set(0x455576).multiplyScalar(0.69 + rng() * 0.38)
      c.push(col.r, col.g, col.b)
      if (i < n && j < n) {
        const a = i * (n + 1) + j,
          b = a + n + 1
        indices.push(a, a + 1, b, b, a + 1, b + 1)
      }
    }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}
function paving(b, x, y, z, r, h, k) {
  const ring = Array.from({ length: 6 }, (_, i) => [
    x + r * Math.sin((i * Math.PI) / 3),
    y + h,
    z + r * 0.88 * Math.cos((i * Math.PI) / 3),
  ])
  for (let i = 1; i < 5; i++) b.tri(ring[0], ring[i], ring[i + 1], k)
  for (let i = 0; i < 6; i++) b.tri(ring[i], ring[(i + 1) % 6], [x, y - h * 0.9, z], k)
}
function street(b, rng) {
  for (let i = -37; i <= 37; i++)
    for (let j = -38; j <= 38; j++) {
      const x = i * 0.75 + (j % 2) * 0.34,
        z = j * 0.69,
        d = Math.min(Math.abs(x), Math.abs(z))
      const r = Math.hypot(x, z)
      if (r < 2.48 || Math.min(d, r - 2.94) > 2.17 + rng() * 0.75 || rng() < 0.35) continue
      paving(b, x, 0, z, 0.31, 0.012 + rng() * 0.015, tint(0xbda8a0, 0.74 + rng() * 0.41))
    }
  for (let i = 0; i < 750; i++) {
    const d = (rng() - 0.5) * 353
    const width = (rng() < 0.5 ? 1 : -1) * (0.78 + rng() * 1.28)
    const [x, z] = i % 2 ? [width, d] : [d, width]
    if (Math.abs(d) < 31 || water(x, z)) continue
    const r = 0.06 + rng() * 0.29
    paving(b, x, height(x, z), z, r, 0.03 + rng() * 0.05, tint(0xc39677, 0.64 + rng() * 0.54))
  }
  for (const [x, z, r] of [...trees, ...rocks]) {
    if (Math.max(Math.abs(x), Math.abs(z)) > 35) continue
    for (let i = 0; i < 5; i++) {
      const u = x + (rng() - 0.5) * 3,
        v = z + (rng() - 0.5) * 2.8,
        w = 0.28 + rng() * 0.89
      b.tube(u, -0.04, v, w, w * 0.46, 0.28 * w, snow, 8, 0.82)
      b.tube(u, -0.04 + w * 0.28, v, w * 0.46, 0, 0.1 * w, snow, 8, 0.82)
    }
  }
}

export function wilderness(ctx, mat, shadowMat) {
  const { scene, b } = ctx
  street(b, random(512))
  const tree = conifer(true),
    farTree = conifer(false),
    rock = boulder()
  const tiny = new Batch()
  tiny.tube(0, -0.1, 0, 0.042, 0.04, 0.45, beam, 3)
  for (let i = 0; i < 3; i++) {
    const r = 0.215 - 0.05 * i
    tiny.tube(0, 0.15 + i * 0.235, 0, r, 0, 0.32, 0x235061, 5)
    tiny.tube(0, 0.21 + i * 0.235, 0, r * 0.91, 0, 0.33, snow, 5)
  }
  const silhouette = tiny.geometry()
  const key = (x, z) => Math.floor(x / 64) * 1000 + Math.floor(z / 64)
  const chunks = new Map(),
    tmp = new T.Object3D()
  const disk = new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
  const origin = Math.floor(-limit / 64) * 64
  for (let x = origin; x < limit; x += 64)
    for (let z = origin; z < limit; z += 64)
      chunks.set(key(x, z), { x, z, group: new T.Group(), trees: [], rocks: [] })
  const replaced = new Set(),
    instances = new Map()
  ctx.replaceFir = (index, active) => {
    if (active) replaced.add(index)
    else replaced.delete(index)
    const entry = instances.get(index)
    if (!entry) return
    const { mesh, i, matrix, dots, shadow } = entry
    mesh.setMatrixAt(i, active ? hidden : matrix)
    mesh.instanceMatrix.needsUpdate = true
    dots.setMatrixAt(i, active ? hidden : shadow)
    dots.instanceMatrix.needsUpdate = true
  }
  const hidden = new T.Matrix4().makeScale(0, 0, 0)
  trees.forEach(([x, z, r], index) => chunks.get(key(x, z)).trees.push([x, z, r, index]))
  for (const v of ancientTrees) chunks.get(key(v[0], v[1])).trees.push(v)
  for (const v of rocks) chunks.get(key(v[0], v[1])).rocks.push(v)
  function setup(ch) {
    const { group, x, z } = ch,
      rng = random(5413 + x * 811 + z)
    const central = x >= -64 && x < 64 && z >= -64 && z < 64
    const terrain = new T.Mesh(ground(x, z, central ? 1 : 2), mat)
    terrain.receiveShadow = true
    group.add(terrain)
    const dots = new T.InstancedMesh(disk, shadowMat, ch.trees.length + ch.rocks.length)
    let id = 0
    for (const [list, geo] of [
      [ch.trees, farTree],
      [ch.rocks, rock],
    ]) {
      if (!list.length) continue
      const mesh = new T.InstancedMesh(geo, mat, list.length)
      mesh.castShadow = mesh.receiveShadow = true
      if (geo === farTree) ch.firs = mesh
      list.forEach(([u, v, r, index], i) => {
        const h = height(u, v),
          small = geo === farTree ? 0.3 : 1.55
        tmp.position.set(u, h, v)
        tmp.rotation.set(0, rng() * Math.PI * 2, 0)
        tmp.scale.set(r, r, r)
        tmp.updateMatrix()
        if (geo === farTree && index === undefined) {
          ch.canopies ??= []
          ch.canopies.push({ mesh, i, x: u, z: v, ground: h, size: r, matrix: tmp.matrix.clone() })
        }
        if (index !== undefined) instances.set(index, { mesh, i, matrix: tmp.matrix.clone(), dots })
        mesh.setMatrixAt(i, replaced.has(index) ? hidden : tmp.matrix)
        tmp.scale.set(r * small * 1.26, 1, r * small * 1.07)
        tmp.position.y += 0.048
        tmp.updateMatrix()
        if (index !== undefined) instances.get(index).shadow = tmp.matrix.clone()
        dots.setMatrixAt(id++, replaced.has(index) ? hidden : tmp.matrix)
      })
      group.add(mesh)
    }
    group.add(dots)
    scene.add(group)
    ch.ready = true
  }
  // Keep the trunk and shadow as collision cues when the crown crosses the camera arm.
  const trunk = new Batch()
  trunk.tube(0, -0.12, 0, 0.043, 0.015, 0.97, beam, 7)
  const trunks = new T.InstancedMesh(trunk.geometry(), mat, 96)
  trunks.frustumCulled = false
  trunks.count = 0
  scene.add(trunks)
  const covered = new Set()
  ctx.clearCanopy = (x, z, camera) => {
    const dx = camera.x - x,
      dz = camera.z - z,
      length2 = Math.max(0.01, dx * dx + dz * dz)
    const eye = height(x, z) + 1.5
    const overlaps = (t) => {
      const along = clamp(((t.x - x) * dx + (t.z - z) * dz) / length2)
      const y = eye + (camera.y - eye) * along - t.ground
      if (y < t.size * 0.11 - 0.85 || y > t.size + 1) return false
      return (x + dx * along - t.x) ** 2 + (z + dz * along - t.z) ** 2 < (t.size * 0.245 + 0.55) ** 2
    }
    let changed = false
    for (const t of covered)
      if (!overlaps(t)) {
        t.mesh.setMatrixAt(t.i, t.matrix)
        t.mesh.instanceMatrix.needsUpdate = true
        covered.delete(t)
        changed = true
      }
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const ch = chunks.get(key(x + i * 64, z + j * 64))
        if (!ch?.canopies) continue
        for (const t of ch.canopies) {
          if (covered.has(t) || !overlaps(t) || covered.size >= trunks.instanceMatrix.count) continue
          covered.add(t)
          t.mesh.setMatrixAt(t.i, hidden)
          t.mesh.instanceMatrix.needsUpdate = true
          changed = true
        }
      }
    if (changed) {
      trunks.count = 0
      for (const t of covered) trunks.setMatrixAt(trunks.count++, t.matrix)
      trunks.instanceMatrix.needsUpdate = true
    }
  }
  return (x, z, profile, underground) => {
    const { far, treeDetail, treeSilhouette } = profile
    let count = 0
    for (const ch of chunks.values()) {
      const dist = Math.hypot(ch.x + 32 - x, ch.z + 32 - z)
      ch.group.visible = !underground && dist < far + 47
      if (!ch.group.visible) continue
      if (!ch.ready) setup(ch)
      count++
      const near = dist < treeDetail
      if (ch.firs) ch.firs.geometry = near ? tree : dist > treeSilhouette ? silhouette : farTree
      ch.group.children[ch.group.children.length - 1].visible = near
    }
    return count
  }
}
