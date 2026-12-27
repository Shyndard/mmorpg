import * as T from 'three'
import data from '../../config/world.json' with { type: 'json' }
import social from '../../config/social.json' with { type: 'json' }
import { height, random } from '../../shared/world.js'
import { Batch, tint, snow, ice, beam, wood, gold, iron, stone } from './geometry.js'

const amber = 0xffbf55,
  cream = 0xffdfa0,
  dark = 0x39263a
function lantern(b, l, x, y, z, s = 1) {
  b.box(x, y + 0.51 * s, z, 0.06, 0.37 * s, 0.06, iron)
  b.tube(x, y - 0.36 * s, z, 0.18 * s, 0.3 * s, 0.14 * s, iron, 4)
  l.tube(x, y - 0.22 * s, z, 0.28 * s, 0.3 * s, 0.52 * s, amber, 4)
  b.tube(x, y + 0.3 * s, z, 0.4 * s, 0.085 * s, 0.23 * s, iron, 4)
  b.tube(x, y + 0.35 * s, z, 0.36 * s, 0, 0.24 * s, snow, 4)
  for (const [u, v] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ])
    b.box(x + u * 0.285 * s, y + 0.04 * s, z + v * 0.285 * s, 0.035 * s, 0.52 * s, 0.035 * s, iron)
}
function windowPane(b, l, x, y, z, w = 1.1, h = 1.45) {
  b.box(x, y, z, w + 0.34, h + 0.36, 0.18, beam)
  b.box(x, y, z + 0.08, w + 0.16, h + 0.16, 0.12, wood)
  l.box(x, y, z + 0.155, w, h, 0.05, amber)
  b.box(x, y, z + 0.2, 0.085, h, 0.05, beam)
  b.box(x, y + 0.08, z + 0.2, w, 0.085, 0.05, beam)
  b.box(x, y - h * 0.5 - 0.16, z + 0.13, w + 0.52, 0.16, 0.42, dark)
  b.box(x, y - h * 0.5 - 0.07, z + 0.21, w + 0.5, 0.09, 0.3, snow)
}
function barrel(b, x, z, h = 1) {
  b.tube(x, 0, z, 0.37 * h, 0.46 * h, h * 0.5, wood)
  b.tube(x, 0.5 * h, z, 0.46 * h, 0.37 * h, 0.5 * h, wood)
  for (const y of [0.14, 0.5, 0.86]) {
    const r = (y === 0.5 ? 0.47 : 0.42) * h
    b.tube(x, h * y, z, r, r, 0.075 * h, iron)
  }
  b.tube(x, h, z, 0.375 * h, 0.32 * h, 0.085, snow)
}
function houseParts(x, z, q) {
  const yaw = (q * Math.PI) / 2
  const y = height(x, z)
  const parts = {}
  for (const name of ['shell', 'roof', 'left', 'right', 'back', 'front']) {
    const b = new Batch(),
      l = new Batch()
    b.pose(x, y, z, yaw)
    l.pose(x, y, z, yaw)
    parts[name] = { b, l }
  }
  return parts
}
function house(ctx, [x, z, q, type], index) {
  const { shadow, smoke, glow } = ctx
  const parts = houseParts(x, z, q)
  const { b, l } = parts.shell
  const rng = random(index + 256),
    inn = type === 'inn',
    stable = type === 'stable'
  const w = 3.65,
    d = 3.35,
    h = 4.5,
    top = h + (inn ? 4.5 : 3.35)
  const plaster = [0xf1b56c, 0xcc7650, 0xffd392, 0xb65a41][index % 4]
  const accent = [0xa92637, 0x195671, 0x315e81, 0xa53436][index % 4]
  shadow(x, z, 7, 7)
  // Block foundations, heavy timber sill and upper story
  for (const s of [-1, 1]) {
    const wall = parts[s < 0 ? 'left' : 'right']
    wall.b.box(s * w, 2.7, 0, 0.24, 3.55, d * 2, plaster)
    wall.b.box(s * w, 0.49, 0, 0.29, 1.05, d * 2, stone)
    wall.b.box(s * w, 1.06, 0, 0.34, 0.19, d * 2, beam)
    for (let i = 0; i < 5; i++) {
      const v = -d + i * d * 0.5
      wall.b.box(s * w, 2.24, v, 0.42, 4.52, 0.32, beam)
      wall.b.box(s * w, 0.69, v, 0.46, 0.24, 0.35, gold)
    }
    for (let i = 1; i <= 4; i++) wall.b.box(s * w, 1.2 + i * 0.74, 0, 0.3, 0.06, d * 2, wood)
    wall.b.beam([s * w, 2.9, -d], [s * w, 4.3, d - 1], 0.36, 0.2, beam)
    wall.b.box(s * w, 4.35, 0, 0.51, 0.28, 2 * d + 0.8, beam)
    const face = parts[s < 0 ? 'back' : 'front']
    face.b.box(0, 3.86, s * d, w * 2, 1.34, 0.29, plaster)
    face.b.tri([-w * s, h, s * d], [w * s, h, s * d], [0, top, s * d], plaster)
    face.b.box(0, h, s * d, w * 2 + 0.24, 0.29, 0.45, beam)
    for (let i = -2; i <= 2; i++) {
      const v = top - h - Math.abs(i) * 0.27 * (top - h)
      face.b.box(i, h + v / 2, s * d, 0.2, v, 0.31, beam)
    }
  }
  parts.back.b.box(0, 1.72, -d, 2 * w, 3.42, 0.28, plaster)
  b.box(0, 0.01, 0, 2 * w, 0.05, 2 * d, 0x915038)
  for (let i = -6; i <= 6; i++) b.box(0, 0.042, i * 0.5, 2 * w, 0.012, 0.021, beam)
  parts.roof.b.box(0, 4.32, 0, 2 * w, 0.18, 2 * d, beam)
  for (const s of [-1, 1]) {
    if (!stable) {
      parts.front.b.box(2.42 * s, 1.6, d, 2.48, 3.21, 0.32, plaster)
      for (let j = 0; j < 2; j++)
        for (let i = 0; i < 3; i++)
          parts.front.b.box(
            s * (1.59 + i * 0.82),
            0.25 + j * 0.48,
            d,
            0.8,
            0.455,
            0.46,
            tint(stone, 0.8 + rng() * 0.52),
          )
      parts.front.b.box(2.46 * s, 1.05, d, 2.5, 0.15, 0.46, beam)
      parts.front.b.box(1.21 * s, 1.6, d, 0.34, 3.2, 0.53, dark)
      parts.front.b.box(1.21 * s, 0.31, d, 0.51, 0.61, 0.6, stone)
      parts.front.b.box(1.21 * s, 2.82, d, 0.39, 0.2, 0.55, gold)
      windowPane(parts.front.b, parts.front.l, 2.42 * s, 2.1, d + 0.13)
      parts.front.b.beam([1.13 * s, 2.55, d], [0.45 * s, 3.22, d], 0.29, 0.48, beam)
    }
    parts.front.b.beam([s * w, 3.2, d], [s * 2.35, 4.51, d], 0.22, 0.45, beam)
    parts.roof.b.beam([s * 3, h, d], [s * 1.1, h + 1.9, d], 0.23, 0.36, beam)
    parts.roof.b.beam([0, top + 0.15, 0], [s * 4.85, h - 0.89, 0], 0.65, 8.85, beam)
    parts.roof.b.beam([0, top + 0.61, 0], [s * 4.89, h - 0.43, 0], 0.48, 8.86, snow)
    for (const v of [-4.43, 4.43]) {
      parts.roof.b.beam([0, top + 0.15, v], [s * 4.85, h - 0.89, v], 0.52, 0.17, accent)
      parts.roof.b.beam([0, top + 0.15, v * 1.025], [s * 4.85, h - 0.89, v * 1.025], 0.075, 0.064, gold)
      parts.roof.b.beam([s * 4.3, h - 0.95, v], [s * 5.15, h - 0.26, v], 0.32, 0.27, beam)
      parts.roof.b.box(s * 4.6, h - 0.69, v, 0.18, 0.18, 0.4, gold)
    }
    for (let i = -5; i <= 5; i++) {
      const v = i * 0.8
      parts.roof.b.box(s * 4.81, h - 0.88, v, 0.36, 0.33, 0.31, wood)
      const r = 0.26 + rng() * 0.25
      parts.roof.b.tube(s * 4.8, h - 0.47, v, r * 0.92, r, 0.28, snow, 6, 1.33)
      if (rng() < 0.72) parts.roof.b.tube(s * 5, h - 1.42 + rng() * 0.48, v, 0, 0.12, 0.87, ice, 5)
    }
    barrel(b, s * 3.1, -2, 0.83)
    windowPane(parts.back.b, parts.back.l, s * 2.4, 2.19, -d + 0.15)
    lantern(b, l, s * 2.4, 3.48, 1, 0.85)
    glow(...b.point([s * 2.4, 3.48, 1]), 1.4)
  }
  if (type === 'guildhall') {
    parts.front.b.box(0, 1.52, d, 2.24, 3.04, 0.27, dark)
    for (const s of [-1, 1]) {
      parts.front.b.box(s * 0.52, 1.48, d + 0.16, 0.96, 2.86, 0.09, 0x563265)
      for (const y of [0.46, 2.39]) parts.front.b.box(s * 0.53, y, d + 0.24, 1, 0.095, 0.1, gold)
      parts.front.l.gem(s * 0.18, 1.35, d + 0.26, 0.08, 0.24, amber)
      parts.front.b.box(s * 0.44, 1.26, d + 0.29, 0.07, 0.9, 0.04, gold)
      parts.front.l.beam([s * 0.69, 1.64, d + 0.32], [0, 2.13, d + 0.32], 0.105, 0.105, 0xffb6ef)
    }
  }
  if (type === 'hall' || type === 'guildhall') {
    // Paired pennants with the guild's gold compass.
    for (const side of [-1, 1]) {
      const u = side * 2.52,
        fabric = type === 'guildhall' ? 0x9d316a : 0x35336f
      parts.front.b.box(u, 3.8, d + 0.38, 1.52, 0.12, 0.14, gold)
      parts.front.b.box(u, 2.65, d + 0.4, 1.22, 2.2, 0.06, fabric)
      parts.front.b.tri([u - 0.61, 1.55, d + 0.43], [u + 0.61, 1.55, d + 0.43], [u, 1.04, d + 0.43], fabric)
      for (const sign of [-1, 1]) {
        parts.front.b.tri(
          [u - 0.32, 2.64, d + 0.45],
          [u + 0.32, 2.64, d + 0.45],
          [u, 2.64 + sign * 0.81, d + 0.45],
          gold,
        )
        parts.front.b.tri([u, 2.39, d + 0.46], [u, 2.89, d + 0.46], [u + sign * 0.53, 2.64, d + 0.46], gold)
      }
      parts.front.b.gem(u, 2.64, d + 0.5, 0.15, 0.38, ice)
    }
  }
  parts.front.b.box(0, 3.2, d, 2 * w, 0.28, 0.52, beam)
  parts.front.b.box(0, 3.88, d + 0.36, 3.34, 0.18, 1.56, wood)
  parts.front.b.box(0, 4.02, d + 0.36, 3.39, 0.16, 1.58, snow)
  parts.front.b.box(0, 4.11, d + 0.42, 3.47, 0.05, 1.48, snow)
  windowPane(parts.front.b, parts.front.l, 0, 5.58, d + 0.17, 1.39, 1.29)
  parts.front.b.box(0, 5.9, d + 0.38, 1.39, 0.05, 0.06, beam)
  for (const s of [-1, 1]) {
    parts.front.b.box(s * 1.11, 5.57, d + 0.2, 0.42, 1.5, 0.2, accent)
    parts.front.b.box(s * 1.11, 5.99, d + 0.33, 0.42, 0.089, 0.08, gold)
  }
  b.box(0, 1.02, -2.16, 5.53, 0.2, 0.99, wood)
  b.box(0, 0.51, -2.16, 5.22, 0.92, 0.72, beam)
  for (let i = 0; i < 6; i++)
    b.tube(i * 0.4 - 1.8, 1.11, -2.1, 0.103, 0.08, 0.2 + (i % 2) * 0.21, [0x269889, gold, 0xb84d30][i % 3])
  lantern(parts.front.b, parts.front.l, 0, 3.2, 4.43, 0.88)
  glow(...b.point([0, 3.2, 4.43]), 2)
  if (inn || stable) {
    parts.front.b.box(-2.87, 3.54, 4.38, 0.16, 0.21, 2.25, beam)
    for (const v of [4.1, 5.2]) parts.front.b.box(-2.87, 3.12, v, 0.062, 0.77, 0.062, iron)
    parts.front.b.box(-2.87, 2.66, 4.65, 0.21, 1.17, 1.64, gold)
    parts.front.b.box(-2.87, 2.66, 4.65, 0.23, 1.01, 1.51, accent)
    parts.front.b.box(-2.87, 2.65, 4.59, 0.24, 0.64, 0.59, cream)
    parts.front.b.box(-2.87, 2.67, 4.96, 0.24, 0.35, 0.23, cream)
    parts.front.b.box(-2.87, 2.68, 4.96, 0.25, 0.19, 0.12, accent)
    parts.front.b.box(-2.87, 2.98, 4.59, 0.26, 0.09, 0.63, gold)
    for (const k of [-1, 0, 1]) parts.front.b.box(-2.87, 2.63, 4.59 + k * 0.16, 0.25, 0.41, 0.031, gold)
  }
  if (type === 'forge') {
    b.box(2.2, 0.46, 4.64, 1, 0.95, 0.8, iron)
    b.box(2.2, 1.02, 4.64, 1.5, 0.25, 0.89, stone)
    l.box(2.35, 1.17, 4.64, 0.77, 0.09, 0.19, 0xff6134)
  }
  barrel(b, -3, 4.18)
  barrel(b, -2.36, 4.8, 0.73)
  for (const [u, v] of [
    [-3, 4.18],
    [-2.36, 4.8],
  ]) {
    const [tx, , tz] = b.point([u, 0, v])
    shadow(tx, tz, 0.92, 0.89)
  }
  parts.roof.b.box(2, top - 0.69, -1.7, 1.06, 3.8, 1.04, stone)
  for (let i = 0; i < 4; i++) parts.roof.b.box(2, top - 0.18 + i * 0.47, -1.7, 1.12, 0.045, 1.09, 0x515875)
  parts.roof.b.box(2, top + 1.21, -1.7, 1.36, 0.39, 1.39, beam)
  parts.roof.b.box(2, top + 1.47, -1.7, 1.39, 0.16, 1.41, snow)
  smoke(...b.point([2, top + 1.55, -1.7]))
  return parts
}

function tower({ b, l, shadow }) {
  b.pose(8.7, 0, -24.4)
  l.pose(8.7, 0, -24.4)
  shadow(8.7, -24.4, 4, 4)
  b.tube(0, 0, 0, 2.79, 1.96, 9, stone, 10)
  for (const y of [0.55, 3.75, 7.3, 8.92]) b.tube(0, y, 0, 3 - y * 0.09, 2.99 - y * 0.09, 0.36, beam, 10)
  b.tube(0, 9, 0, 2, 3.3, 0.85, beam)
  l.tube(0, 9.85, 0, 2.31, 2.31, 1.84, amber)
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      u = Math.sin(a),
      v = Math.cos(a)
    b.box(2.35 * u, 10.8, 2.35 * v, 0.31, 2.3, 0.31, beam)
    b.beam([2 * u, 7.3, 2 * v], [3.3 * u, 9.89, 3.3 * v], 0.28, 0.28, wood)
  }
  b.tube(0, 11.76, 0, 3.81, 0.18, 4, 0x324267)
  b.tube(0, 12.12, 0, 3.65, 0, 4.22, snow)
  b.tube(0, 15.46, 0, 0.14, 0.08, 3.48, wood)
  b.tri([0, 18.79, 0], [0, 17.1, 0], [3, 18.21, 0], 0xb62b39)
  b.box(0, 6.53, 2.32, 1.02, 4.01, 0.14, 0xb52a38)
  b.gem(0, 5.76, 2.42, 0.38, 1.35, gold)
  b.pose()
  l.pose()
}
function guildChest(floor, u, v) {
  floor.box(u, 0.51, v, 2.1, 1, 1, beam)
  floor.box(u, 0.65, v, 2, 0.86, 1.03, 0x813546)
  for (const side of [-0.91, 0.91]) floor.box(u + side, 0.62, v, 0.105, 1.03, 1.09, gold)
  floor.box(u, 0.78, v, 2.07, 0.09, 1.08, gold)
  floor.box(u, 0.69, v + 0.56, 0.31, 0.37, 0.1, gold)
  floor.gem(u, 0.69, v + 0.62, 0.085, 0.21, 0x37edff)
}
function guildStairs(floor) {
  const { u, v, w, d } = social.house.stairs
  for (let i = 0; i < 11; i++) {
    const y = 0.25 * (i + 1),
      z = v + d - ((i + 0.5) * 2 * d) / 11
    floor.box(u, y / 2, z, w * 2, y, (2 * d) / 11, i % 2 ? wood : 0x9b5934)
    floor.box(u, y + 0.012, z, 0.79, 0.026, (2 * d) / 11, 0x762447)
    if (i % 2 === 0)
      for (const side of [-1, 1]) {
        const x = u + side * w
        floor.box(x, y + 0.34, z, 0.085, 0.78, 0.085, beam)
        floor.gem(x, y + 0.81, z, 0.1, 0.19, gold)
      }
  }
  for (const s of [-1, 1]) floor.beam([u + s * w, 0.91, v + d], [u + s * w, 3.64, v - d], 0.1, 0.1, gold)
}
function guildWalls(room, mat, lit, withExit = false) {
  const walls = []
  for (let i = 0; i < 4; i++) {
    const wall = new T.Group()
    room.add(wall)
    wall.rotation.y = (i * Math.PI) / 2
    const w = i % 2 ? 3.4 : 3.72,
      d = i % 2 ? 3.65 : 3.35
    const b = new Batch(),
      l = new Batch()
    for (let k = 0; k < 11; k++) b.box(0, 0.2 + 0.4 * k, -d, 2 * w, 0.393, 0.24, k % 2 ? 0x865435 : 0x935e42)
    for (const s of [-1, 1]) {
      for (const u of [1.01, w - 0.18]) b.box(s * u, 2.2, -d + 0.12, 0.24, 4.4, 0.24, beam)
      windowPane(b, l, s * 2.08, 2.2, -d + 0.16, 1.21, 1.56)
      b.box(s * 1.01, 1.12, -d + 0.13, 0.32, 0.12, 0.32, gold)
    }
    for (const y of [0.26, 1.17, 3.54, 4.21]) b.box(0, y, -d + 0.12, 2 * w, 0.2, 0.22, beam)
    if (withExit && i === 2) {
      const face = -d + 0.33
      b.box(0, 1.52, face, 2.38, 3.04, 0.18, 0x362322)
      for (let j = -4; j <= 4; j++)
        b.box(j * 0.21, 1.37, face + 0.12, 0.2, 2.71, 0.14, j % 2 ? 0x84462f : 0x9b5430)
      for (const s of [-1, 1]) {
        b.box(s * 1.04, 1.49, face + 0.17, 0.18, 3, 0.22, gold)
        for (const y of [0.5, 2.25]) {
          b.box(s * 0.66, y, face + 0.21, 0.69, 0.14, 0.12, 0x203347)
          b.gem(s * 0.43, y, face + 0.28, 0.048, 0.12, gold)
        }
        l.gem(s * 1.34, 2, face + 0.15, 0.15, 0.55, 0xffcb70)
      }
      b.box(0, 2.91, face + 0.17, 2.32, 0.19, 0.23, gold)
      b.gem(-0.61, 1.26, face + 0.24, 0.115, 0.22, gold)
      l.box(0, 2.32, face + 0.24, 0.1, 0.62, 0.05, 0x83ffdd)
      for (const s of [-1, 1])
        l.beam([s * 0.26, 2.39, face + 0.24], [0, 2.65, face + 0.24], 0.1, 0.06, 0x83ffdd)
    } else {
      b.box(0, 2.36, -d + 0.19, 1.56, 2.38, 0.09, 0x792651)
      for (const y of [1.32, 3.41]) b.box(0, y, -d + 0.25, 1.65, 0.09, 0.11, gold)
      for (const s of [-1, 1]) {
        b.beam([s * 0.49, 2.42, -d + 0.28], [0, 3.12, -d + 0.28], 0.08, 0.08, gold)
        b.beam([s * 0.49, 2.42, -d + 0.28], [0, 1.7, -d + 0.28], 0.08, 0.08, gold)
      }
      l.gem(0, 2.42, -d + 0.29, 0.21, 0.65, 0xffbb69)
    }
    b.mesh(wall, mat)
    l.mesh(wall, lit, false)
    walls.push({ wall, d })
  }
  return walls
}
function guildShell(scene, [x, z, q]) {
  const room = new T.Group()
  room.position.set(x, height(x, z), z)
  room.rotation.y = (q * Math.PI) / 2
  scene.add(room)
  return room
}
// The near walls open to the camera. The exterior shell remains intact outside.
function guildInterior({ scene, mat, lit }, house) {
  const hall = guildShell(scene, house)
  const bedroom = guildShell(scene, house)
  const hallFloor = new Batch()
  for (let i = -6; i <= 6; i++) hallFloor.box(i * 0.55, 0, 0, 0.546, 0.045, 6.8, i % 2 ? 0xa66642 : 0x975937)
  for (const [w, h, color] of [
    [4.5, 0.034, 0x762447],
    [4.32, 0.048, gold],
    [4.2, 0.062, 0x4e244d],
  ]) {
    hallFloor.box(0, h, 0, w, 0.014, w - 1, color)
  }
  for (const s of [-1, 1]) {
    hallFloor.beam([s * 0.95, 0.08, 0], [0, 0.08, 1.2], 0.07, 0.03, gold)
    hallFloor.beam([s * 0.95, 0.08, 0], [0, 0.08, -1.2], 0.07, 0.03, gold)
  }
  for (const chest of social.house.chests) guildChest(hallFloor, chest.u, chest.v)
  for (let i = 0; i < 3; i++) {
    hallFloor.box(3.21, 0.51 + i * 0.7, 0.22, 0.38, 0.1, 2.2, beam)
    for (let j = 0; j < 9; j++)
      hallFloor.box(
        3.2,
        0.83 + i * 0.7,
        j * 0.23 - 0.72,
        0.32,
        0.54 - (j % 3) * 0.07,
        0.18,
        [0x247282, 0xa43046, 0xca9031][(j + i) % 3],
      )
  }
  for (const s of [-1, 1]) hallFloor.beam([s * 0.51, 0.1, 2.1], [0, 0.1, 2.56], 0.13, 0.05, 0x8df5dc)
  guildStairs(hallFloor)
  hallFloor.mesh(hall, mat)
  const roomFloor = new Batch()
  for (let i = -6; i <= 6; i++) roomFloor.box(i * 0.55, 0, 0, 0.546, 0.045, 6.8, i % 2 ? 0x8d5a3c : 0x7d4d34)
  roomFloor.box(0.7, 0.04, 0.5, 3.76, 0.02, 3.28, gold)
  roomFloor.box(0.7, 0.055, 0.5, 3.62, 0.02, 3.12, 0x17606b)
  roomFloor.box(-0.5, 0.36, -2.36, 2.1, 0.72, 1.02, wood)
  roomFloor.box(-0.5, 0.77, -2.36, 2.07, 0.15, 1, 0xefe2c4)
  roomFloor.box(-0.23, 0.87, -2.36, 1.52, 0.11, 1.02, 0x336493)
  roomFloor.box(-1.25, 0.93, -2.36, 0.41, 0.19, 0.81, 0xffeed9)
  for (const u of [-1.52, 0.52]) roomFloor.box(u, 0.65, -2.36, 0.1, 1.3, 1.05, beam)
  guildChest(roomFloor, social.house.roomChest.u, social.house.roomChest.v)
  guildStairs(roomFloor)
  roomFloor.mesh(bedroom, mat)
  const hallWalls = guildWalls(hall, mat, lit, true)
  const roomWalls = guildWalls(bedroom, mat, lit)
  const eye = new T.Vector3()
  const hide = (walls, camera) => {
    for (const { wall, d } of walls) wall.visible = wall.worldToLocal(eye.copy(camera)).z > -d + 0.48
  }
  return (visible, camera, room) => {
    const inHall = visible && room == null
    const inRoom = visible && room != null
    hall.visible = inHall
    bedroom.visible = inRoom
    if (camera && inHall) hide(hallWalls, camera)
    if (camera && inRoom) hide(roomWalls, camera)
  }
}
export function village(ctx) {
  const { b, l, glow, shadow, smoke, flames, scene, mat, lit } = ctx
  ctx.houses = []
  data.houses.forEach((v, i) => {
    const parts = house(ctx, v, i)
    if (v[3] === 'guildhall') ctx.guildRoom = { index: i, update: guildInterior(ctx, v) }
    const group = new T.Group()
    const material = mat.clone(),
      lightMat = lit.clone()
    group.userData.parts = {}
    for (const [name, part] of Object.entries(parts)) {
      const node = new T.Group()
      part.b.mesh(node, material)
      part.l.mesh(node, lightMat, false)
      group.add(node)
      group.userData.parts[name] = node
    }
    scene.add(group)
    ctx.houses.push(group)
  })
  tower(ctx)
  for (const [x, z] of data.lamps) {
    const y = height(x, z),
      s = x < 0 ? 1 : -1
    b.tube(x, y - 0.23, z, 0.19, 0.11, 3.91, beam)
    b.tube(x, y - 0.04, z, 0.36, 0.26, 0.56, stone)
    for (const v of [0.45, 2.87, 3.5]) b.tube(x, y + v, z, 0.194, 0.194, 0.11, gold)
    b.beam([x, y + 2.86, z], [x + 0.61 * s, y + 3.46, z], 0.119, 0.12, wood)
    b.box(x + 0.36 * s, y + 3.52, z, 1.68, 0.17, 0.19, beam)
    b.box(x + 0.36 * s, y + 3.66, z, 1.7, 0.12, 0.23, snow)
    b.tube(x, y + 3.67, z, 0.24, 0, 0.29, snow)
    lantern(b, l, x + 0.88 * s, y + 2.82, z, 1.1)
    glow(x + 0.88 * s, y + 2.82, z, 2.3)
    shadow(x, z, 0.83, 0.66)
  }
  for (const [x, z] of data.fires) {
    const y = height(x, z)
    shadow(x, z, 2.38, 2.22)
    for (let i = 0; i < 10; i++) {
      const a = i * 0.6283,
        c = Math.cos(a),
        s = Math.sin(a)
      b.tube(x + c * 0.86, y - 0.08, z + s * 0.86, 0.31, 0.215, 0.37, stone, 6)
      b.beam(
        [x + c * 0.68, y + 0.09, z + s * 0.68],
        [x - c * 0.19, y + 0.61, z - s * 0.19],
        0.181,
        0.19,
        beam,
      )
      flames(x + c * 0.33, y + 0.14, z + s * 0.33, i)
    }
    smoke(x, y + 1, z)
    glow(x, y + 0.63, z, 3.45)
  }
  shadow(0, 0, 4.52, 4.27)
  b.tube(0, -0.08, 0, 2.48, 2.28, 0.43, stone, 12)
  b.tube(0, 0.34, 0, 2.16, 2.24, 0.19, iron, 12)
  b.tube(0, 0.53, 0, 2.25, 2.22, 0.09, gold, 12)
  b.tube(0, 0.61, 0, 2.38, 2.37, 0.19, stone, 12)
  l.tube(0, 0.8, 0, 2.03, 2.01, 0.02, 0x59dfea, 12)
  b.tube(0, 0.81, 0, 0.78, 0.42, 1.13, stone)
  b.tube(0, 1.9, 0, 0.54, 1.09, 0.38, iron)
  b.tube(0, 2.26, 0, 1.11, 1.11, 0.1, gold)
  b.tube(0, 2.36, 0, 1.13, 1.06, 0.08, snow)
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4,
      u = Math.sin(a),
      v = Math.cos(a)
    l.beam([u, 2.36, v], [1.24 * u, 0.82, 1.24 * v], 0.078, 0.14, 0x98ecff)
    b.gem(2.27 * u, 0.35, 2.27 * v, 0.125, 0.43, gold)
  }
  l.tube(0, 2.48, 0, 0, 0.56, 0.67, 0x52dffc, 5)
  l.tube(0, 3.15, 0, 0.56, 0, 0.98, 0xbefaff, 5)
  glow(0, 3.15, 0, 2.94, 0x56deff)
  // Bunting over the north road
  const point = (i) => [i * 0.7, 4.4 + i * i * 0.021, -14]
  for (let i = -9; i < 9; i++) {
    const a = point(i),
      c = point(i + 1)
    b.beam(a, c, 0.049, 0.051, beam)
    b.tri(a, [(i + 0.5) * 0.7, a[1] - 0.82, -13.93], c, [0xa52b43, gold, 0x1e6a84][(i + 9) % 3])
  }
}
