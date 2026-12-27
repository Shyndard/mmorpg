import * as T from 'three'
import { Batch, tint } from './geometry.js'
import { capital, structures, landmarks, wells } from '../../shared/geography.js'
import economy from '../../config/economy.json' with { type: 'json' }
import { height, random } from '../../shared/world.js'

const ivory = 0xe6d7bd,
  sand = 0xc0ad91,
  shadow = 0x5d6072,
  gold = 0xeab456,
  slate = 0x29477d,
  sky = 0x537dbb,
  red = 0x9d293b,
  oak = 0x53352d,
  glow = 0xffdb83,
  ink = 0x172b43
const sides = [-1, 1]
function flag(b, x, y, z, k = 1) {
  b.tube(x, y, z, 0.082 * k, 0.052 * k, 3.8 * k, gold, 6)
  b.gem(x, y + 3.8 * k, z, 0.16 * k, 0.49 * k, gold)
  for (let i = 0; i < 5; i++) {
    const p = (j, top) => [
      x + j * 0.7 * k,
      y + (3.65 - j * 0.14 - (top ? 0 : 1.55 - 0.31 * j)) * k,
      z + Math.sin(j * 1.3) * 0.35 * k,
    ]
    b.quad(p(i, true), p(i + 1, true), p(i + 1, false), p(i, false), i === 1 ? gold : red)
  }
}
function banner(b, x, y, z, s) {
  b.box(x, y, z, s * 1.32, s * 2.7, 0.1, red)
  b.tri([x - 0.66 * s, y - s * 1.35, z], [x + 0.66 * s, y - s * 1.35, z], [x, y - s * 2, z], red)
  b.box(x, y + 1.36 * s, z, 1.72 * s, 0.1, 0.16, gold)
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4
    b.tri(
      [x - Math.sin(a) * 0.24 * s, y + Math.cos(a) * 0.24 * s, z + 0.07],
      [x + Math.sin(a) * 0.24 * s, y - Math.cos(a) * 0.24 * s, z + 0.07],
      [x + Math.cos(a) * 0.57 * s, y + Math.sin(a) * 0.57 * s, z + 0.07],
      gold,
    )
  }
}
function tower(b, r, h) {
  const n = 12
  b.tube(0, -0.2, 0, r, r * 0.94, h + 0.2, ivory, n)
  for (const [y, w, k] of [
    [0, 1.06, shadow],
    [1.3, 1, sand],
    [h * 0.52, 1, sand],
    [h - 1, 1.07, shadow],
    [h - 0.5, 1.1, gold],
  ])
    b.tube(0, y, 0, r * w, r * w, y === 0 ? 1.3 : 0.45, k, n)
  for (let j = 0; j < 8; j++) {
    const a = (j * Math.PI) / 4,
      x = Math.sin(a) * r * 0.95,
      z = Math.cos(a) * r * 0.95
    for (const y of [h * 0.33, h * 0.76]) {
      b.box(x, y, z, 0.68, 2, 0.68, ink)
      b.box(x * 1.035, y, z * 1.035, 0.49, 1.69, 0.49, glow)
      b.gem(x, y + 1, z, 0.48, 0.54, sand)
    }
  }
  for (let j = 0; j < 5; j++) {
    const w = r * 1.24 * (1 - j / 5)
    b.tube(0, h + j * r * 0.46, 0, w, Math.max(0, w - r * 0.29), r * 0.5, j % 2 ? slate : sky, n)
    b.tube(0, h + j * r * 0.46, 0, w, w, 0.09, j ? ink : gold, n)
  }
  b.gem(0, h + r * 2.27, 0, 0.37, 1.32, gold)
  flag(b, 0, h + r * 2.35, 0, r * 0.3)
}
export function castlePiece(b, { type, w, d, h, style }) {
  if (type === 'tower') return tower(b, w, h)
  if (type === 'column') {
    b.tube(0, 0, 0, 1.2, 0.7, h, ivory, 8)
    b.tube(0, h - 0.6, 0, 1, 1.1, 0.6, gold)
    return b.gem(0, h, 0, 0.61, 2.4, sky)
  }
  if (type === 'throne') {
    for (let i = 0; i < 3; i++)
      b.box(0, i * 0.38 + 0.19, 0, 4 - i, 0.38, 3 - i * 0.6, i === 1 ? gold : shadow)
    b.box(0, 2.1, -0.66, 2.1, 3.9, 0.45, red)
    for (let i = -2; i <= 2; i++) b.gem(i * 0.54, 3.6, -0.66, 0.35, 2 - 0.48 * Math.abs(i), gold)
    for (const s of sides) b.box(s, 1.36, 0, 0.29, 0.62, 1.65, gold)
    return
  }
  b.box(0, h / 2, 0, w * 2, h, d * 2, style ? ivory : sand)
  b.box(0, 1, 0, w * 2 + 0.48, 2, d * 2 + 0.48, shadow)
  b.box(0, h - 0.67, 0, w * 2 + 0.56, 1.15, d * 2 + 0.56, shadow)
  b.box(0, h - 0.18, 0, w * 2 + 0.62, 0.25, d * 2 + 0.62, gold)
  // Space merlons along the long axis and span only the wall thickness across it.
  const alongX = w > d
  const count = Math.round((2 * Math.max(w, d)) / 2.6)
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * 2.6
    if (alongX) b.box(offset, h + 0.66, 0, 1.5, 1.4, 2 * d, ivory)
    else b.box(0, h + 0.66, offset, 2 * w, 1.4, 1.5, ivory)
  }
  if (type === 'keep') {
    for (let i = 0; i < 4; i++)
      b.box(0, h + i * 1.52, 0, 2 * w + 2 - i * 3, 1.6, 2 * d + 2 - i * 3, i % 2 ? slate : sky)
    for (const sign of sides) {
      for (let y = 6; y < h - 2; y += 5)
        for (let x = 2; x < w; x += 3.5) {
          b.box(sign * x, y, d, 1.6, 3, 0.32, shadow)
          b.box(sign * x, y, d + 0.18, 0.93, 2.72, 0.23, glow)
          b.gem(sign * x, y + 1.5, d, 0.9, 1, shadow)
        }
    }
    banner(b, 0, h - 6, d + 0.4, 2.65)
    if (h > 30) tower(b, 4.6, h + 12)
  }
}
function gate(b, x, z, a, h) {
  b.pose(x, height(x, z), z, a)
  b.box(0, h, 0, 12, 3, 3.1, ivory)
  b.box(0, h + 1.5, 0, 12, 0.32, 3.5, gold)
  for (const s of sides) {
    b.beam([s * 5.7, h - 5, 0], [s * 2.2, h - 1.42, 0], 0.85, 3.45, shadow)
    b.beam([s * 5.7, h - 4.42, 0], [s * 2.2, h - 0.91, 0], 0.25, 3.54, gold)
    banner(b, s * 5.8, h - 3, 3.42, 1.68)
  }
  for (let i = -3; i <= 3; i++) b.box(i * 1.6, h + 2, 0, 1, 1, 3.15, sand)
  banner(b, 0, h + 0.37, 1.71, 1.24)
}
function home(b, { x, z, h, style, type }) {
  const roof = [0x884237, 0x356464, slate, 0x754866][
    Math.abs(type === 'cottage' ? Math.floor((x + z * 2) / 16) : Math.floor(x + z)) % 4
  ]
  b.pose(x, height(x, z), z, (-style * Math.PI) / 2)
  b.box(0, h * 0.5, 0, 10, h, 10, ivory)
  for (const y of [0.65, h * 0.5, h]) b.box(0, y, 0, 10.43, 0.44, 10.43, oak)
  for (const s of sides) {
    for (const t of sides) b.box(s * 4.93, h / 2, t * 4.93, 0.35, h, 0.35, oak)
    b.tri([-5, h, 5 * s], [5, h, 5 * s], [0, h + 3.6, 5 * s], sand)
    b.beam([s * 5.78, h - 0.3, 0], [0, h + 3.9, 0], 0.48, 11.5, roof)
    for (const y of [h * 0.26, h * 0.74])
      for (const u of [-3, 0, 3]) {
        b.box(u, y, s * 5, 1.47, 1.9, 0.27, oak)
        b.box(u, y, s * 5.16, 1.12, 1.46, 0.11, glow)
        b.box(u, y, s * 5.23, 0.09, 1.52, 0.06, oak)
        b.box(s * 5, y, u, 0.24, 1.88, 1.51, oak)
        b.box(s * 5.15, y, u, 0.15, 1.44, 1.06, glow)
      }
  }
  b.box(0, 1.47, 5.25, 2.1, 2.94, 0.26, oak)
  b.box(0, 3.28, 5.6, 3, 0.29, 1.4, roof)
  b.box(2, h + 2, -2, 0.92, 4, 0.9, shadow)
  b.box(2, h + 4, -2, 1.25, 0.4, 1.2, sand)
}
function monument(b, { type }, turbines) {
  const base = (r, c = shadow) => b.tube(0, -1, 0, r, r, 0.99 + 1, c, 12)
  if (type === 'relay') {
    for (let i = 0; i < 3; i++)
      b.tube(0, i * 0.22 - 0.15, 0, 1.2 - i * 0.19, 1.13 - i * 0.19, 0.28, i === 1 ? gold : slate)
    for (const s of sides) b.beam([s * 0.54, 0.47, 0], [s * 0.86, 2.06, 0], 0.27, 0.34, gold)
    b.gem(0, 0.61, 0, 0.62, 2.87, 0x45e9ea)
    b.gem(0, 3.55, 0, 0.16, 0.52, gold)
  } else if (type === 'mill') {
    b.tube(0, -2, 0, 4.6, 3, 15, ivory)
    b.tube(0, 13, 0, 3.8, 0, 5, red)
    const wheel = new Batch()
    for (const s of sides) {
      wheel.box(s * 4, 0, 0, 9, 0.25, 0.3, oak)
      wheel.box(0, s * 4, 0, 0.25, 9, 0.3, oak)
      for (let i = 0; i < 9; i++) {
        wheel.box(s * (2 + 0.74 * i), s * 0.8, 0, 0.67, 1.56, 0.16, gold)
        wheel.box(-s * 0.8, s * (2 + 0.74 * i), 0, 1.56, 0.67, 0.16, gold)
      }
    }
    const mesh = wheel.mesh(turbines.group, turbines.mat)
    mesh.position.copy(new T.Vector3(b.x, b.y + 10, b.z + 4.4))
    turbines.wheel = mesh
  } else if (type === 'fort') tower(b, 4, 15)
  else if (type === 'kiln') {
    base(4)
    for (const x of [-2, 0, 2]) {
      b.tube(x, 0, 0, 1.51, 0.85, 10 + x, shadow, 8)
      for (let j = 0; j < 4; j++) b.tube(x, 2 + j * 1.8, 0, 1.52 - j * 0.12, 1.52 - j * 0.12, 0.32, 0xff6821)
      b.gem(x, 10 + x, 0, 0.91, 4, 0xffb12c)
    }
  } else if (type === 'garden') {
    base(5)
    for (let i = 0; i < 4; i++) {
      b.tube(0, 1 + 3 * i, 0, 2.9, 2, 3, ivory)
      b.tube(0, 3 + 3 * i, 0, 6 - i, 6 - i, 1, 0x296f53)
      for (let j = 0; j < 9; j++)
        b.gem(
          (5 - i) * Math.sin(j * 0.7),
          4 + 3 * i,
          (5 - i) * Math.cos(j * 0.7),
          1,
          3,
          j % 2 ? 0x75b958 : 0xe499ac,
        )
    }
  } else if (type === 'spire') {
    tower(b, 3.6, 13)
    for (let i = 0; i < 32; i++) {
      const p = (a) => [6 * Math.sin(a), 20 + 5 * Math.cos(a), 3 * Math.cos(a)]
      b.beam(p((i * Math.PI) / 16), p(((i + 1) * Math.PI) / 16), 0.32, 0.32, gold)
    }
  } else if (type === 'crystals') {
    for (let i = -3; i <= 3; i++)
      b.gem(i * 1.6, -1, Math.cos(i) * 2, 1.62, 24 - 4 * Math.abs(i), i % 2 ? 0x5c4688 : 0x9d8aff)
  } else if (type === 'circle') {
    for (let i = 0; i < 8; i++)
      b.box(3.9 * Math.sin(i * 0.785), 3, 3.9 * Math.cos(i * 0.785), 1.25, 8, 1.25, shadow)
    b.tube(0, 7, 0, 5, 4.65, 0.87, sand)
    b.gem(0, 8, 0, 2.7, 5, gold)
  } else {
    b.tube(0, -1, 0, 5, 0, 8, 0xb45835, 6)
    flag(b, 0, 6, 0)
    b.box(0, 1, 3, 2, 3, 1, oak)
  }
}
function avenue(b, ctx) {
  const rng = random(12)
  b.pose(capital.x, capital.height, capital.z)
  // Run a continuous stone causeway from the south gate to the dais.
  for (let row = -50; row < 80; row++)
    for (let col = -5; col < 5; col++) {
      const x = col * 1.25 + (row % 2) * 0.28,
        z = row + 0.02
      const color = tint(col === -5 || col === 4 ? 0x756570 : 0xc9b89d, 0.81 + rng() * 0.25)
      b.quad(
        [x, 0.022, z],
        [x, 0.022, z + 0.953],
        [x + 1.205, 0.022, z + 0.953],
        [x + 1.205, 0.022, z],
        color,
      )
    }
  for (const s of sides) {
    for (const x of [4.93, 5.14]) b.box(x * s, 0.032, 15, 0.063, 0.024, 130, gold)
    for (let z = 8; z < 76; z += 16) {
      b.tube(s * 7, 0, z, 0.51, 0.38, 0.77, shadow)
      b.tube(s * 7, 0.77, z, 0.21, 0.17, 4.6, ink)
      b.tube(s * 7, 5.37, z, 0.5, 0.5, 0.17, gold)
      b.tube(s * 7, 5.54, z, 0.32, 0.49, 1, glow)
      b.tube(s * 7, 6.54, z, 0.63, 0, 0.78, slate)
      ctx.glow(capital.x + s * 7, capital.height + 6, capital.z + z, 4)
      banner(b, s * 7, 3.54, z + 0.27, 1.05)
    }
  }
  for (const z of [0, 32, 64]) {
    b.tube(0, 0.026, z, 3, 3, 0.01, slate, 32)
    b.tube(0, 0.036, z, 2.85, 2.85, 0.01, gold, 32)
    b.tube(0, 0.046, z, 2.7, 2.7, 0.01, slate, 32)
    const point = (i, r) => [Math.cos((i * Math.PI) / 8) * r, 0.062, z + Math.sin((i * Math.PI) / 8) * r]
    for (let i = 0; i < 16; i++) {
      b.tri(point(i - 0.5, 0.82), point(i, i % 2 ? 1.8 : 2.55), point(i + 0.5, 0.82), i % 2 ? sand : gold)
    }
    b.tube(0, 0.056, z, 0.68, 0.68, 0.01, gold, 16)
  }
}
export function provinces(ctx) {
  const { scene, mat, lit } = ctx
  const city = new T.Group()
  scene.add(city)
  const b = new Batch(),
    markers = new Batch()
  const turbines = { group: new T.Group(), mat }
  scene.add(turbines.group)
  for (const piece of structures) {
    const { x, z, type } = piece
    const y = height(x, z)
    if (type === 'relay') {
      ctx.glow(x, y + 2, z, 4, 0x66eeff)
      markers.pose(x, y, z)
      monument(markers, piece)
      continue
    }
    if (type === 'gate') {
      gate(b, x, z, (piece.style * Math.PI) / 2, piece.h)
      continue
    }
    ctx.shadow(x, z, piece.w * 2, piece.d * 2)
    b.pose(x, y, z)
    if (type === 'cottage' || type === 'home') {
      const house = new Batch()
      home(house, piece)
      house.mesh(turbines.group, mat)
    } else if (type === 'stall') {
      const stall = new Batch()
      stall.pose(x, y, z, (-piece.style * Math.PI) / 2)
      stall.box(0, 1, 0, 4, 2, 3, oak)
      for (const s of sides) stall.box(s * 1.9, 2, 0, 0.21, 4, 0.22, oak)
      for (let j = -3; j <= 3; j++) stall.box(j * 0.67, 3.86, 0, 0.68, 0.38, 4.92, j % 2 ? red : ivory)
      for (let j = 0; j < 8; j++)
        stall.gem(Math.cos(j * 2.4) * 1.6, 2, Math.sin(j) * 1.1, 0.35, 0.55, j % 2 ? gold : 0x5b9743)
      stall.mesh(turbines.group, mat)
    } else if (landmarks.some((l) => l.kind === type)) {
      const local = new Batch().pose(x, y, z)
      monument(local, piece, turbines)
      local.mesh(turbines.group, mat)
    } else castlePiece(b, piece)
  }
  for (const { x, z, trade, outpost } of Object.values(economy.stations)) {
    if (!outpost) continue
    const canopy = new Batch().pose(x, height(x, z), z)
    const fabric = { lumber: 0x286251, fish: slate, farm: red, mine: 0x694683 }[trade]
    for (const s of sides) {
      canopy.box(s * 0.96, 1.55, -0.42, 0.16, 3.1, 0.16, oak)
      canopy.tube(s * 0.96, 1.85, 0.02, 0.15, 0.17, 0.4, glow, 6)
      canopy.box(s * 0.96, 2.1, -0.2, 0.1, 0.1, 0.64, oak)
      canopy.gem(s * 0.96, 3.42, -0.42, 0.12, 0.43, gold)
    }
    canopy.box(0, 3, -0.42, 3.6, 0.18, 0.18, oak)
    for (let i = -3; i <= 3; i++) {
      const color = i % 2 ? ivory : fabric,
        u = i * 0.5
      canopy.quad(
        [u - 0.25, 3.32, -1],
        [u + 0.25, 3.32, -1],
        [u + 0.25, 2.8, 1.1],
        [u - 0.25, 2.8, 1.1],
        color,
      )
      canopy.box(u, 2.66, 1.1, 0.5, 0.3, 0.06, color)
      canopy.tri([u - 0.25, 2.52, 1.1], [u + 0.25, 2.52, 1.1], [u, 2.32, 1.1], color)
    }
    canopy.mesh(turbines.group, mat)
  }
  const portals = new Batch()
  for (const { x, z } of wells) {
    const y = height(x, z)
    const rim = new Batch().pose(x, y, z)
    rim.tube(0, 0.01, 0, 1.52, 1.52, 0.055, ink, 16)
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8
      rim.pose(x + 1.6 * Math.sin(a), y, z + 1.6 * Math.cos(a), a)
      rim.box(0, 0.25, 0, 0.61, 0.52, 0.52, shadow)
      rim.box(0, 0.56, 0, 0.64, 0.15, 0.65, i % 2 ? ivory : sand)
    }
    rim.mesh(turbines.group, mat)
    portals.pose(x, y, z)
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4
      portals.gem(Math.sin(a), 0.18 + i * 0.17, Math.cos(a), 0.085, 0.27, i % 2 ? 0x5cedff : 0xc089ff)
    }
    ctx.glow(x, y + 0.9, z, 5, 0x9660ff)
  }
  const lights = portals.mesh(turbines.group, lit, false)
  avenue(b, ctx)
  b.box(0, 0.055, -36, 6, 0.06, 28, red)
  for (const s of sides) b.box(s * 2.8, 0.095, -36, 0.09, 0.04, 28, gold)
  b.mesh(city, mat)
  markers.mesh(turbines.group, lit, false)
  return (x, z, t, far, underground) => {
    turbines.group.visible = !underground
    city.visible = Math.hypot(x - capital.x, z - capital.z) < far + 125
    lights.position.y = 0.12 * Math.sin(t * 2.8)
    turbines.wheel.rotation.z = t * 0.46
  }
}
