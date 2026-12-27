import world from '../../config/world.json' with { type: 'json' }
import { Batch, tint, snow, ice, beam, wood, stone, gold, iron } from './geometry.js'
import { river, random, ruins, height } from '../../shared/world.js'
import * as T from 'three'

function crystal({ b, l, glow }, x, y, z, h) {
  b.tube(x, y, z, h * 0.32, h * 0.27, h * 0.17, iron, 6)
  b.gem(x, y + 0.1, z, 0.23 * h, h * 0.96, 0x259cea, 5)
  l.gem(x - 0.034 * h, y + 0.23 * h, z, 0.21 * h, h * 0.69, 0x5bddff, 5)
  l.gem(x - 0.23 * h, y, z + 0.13 * h, 0.125 * h, h * 0.61, 0x858aff, 5)
  l.gem(x + 0.23 * h, y, z + 0.16 * h, 0.09 * h, h * 0.38, 0x78f5fe, 5)
  glow(x, y + h * 0.56, z, h * 1.72, 0x2995ff)
}
// Local seeds keep the original lake and waterfall unchanged when adding a pond.
function pond(waves, ripples, bank, { x, z, radius }) {
  const rng = random(Math.round(x * 7381 + z * 193))
  const steps = 64
  const rim = (i, band) => {
    const a = (2 * Math.PI * i) / steps
    const r = radius * (band === 1 ? 1 : band * (1 + 0.055 * Math.sin(5 * a) + 0.034 * Math.cos(8 * a)))
    return [x + r * Math.sin(a), 0.018, z + r * Math.cos(a)]
  }
  for (let i = 0; i < steps; i++) {
    let inner = 0.46,
      previous = 0x226d9d
    waves.tri([x, 0.018, z], rim(i, inner), rim(i + 1, inner), 0x226d9d)
    for (const [outer, color] of [
      [0.72, 0x2184a8],
      [0.88, 0x249eb8],
      [1, 0x57c6cc],
    ]) {
      const a = rim(i, inner),
        b = rim(i, outer),
        c = rim(i + 1, outer),
        d = rim(i + 1, inner)
      waves.tri(a, b, c, previous, color, color)
      waves.tri(c, d, a, color, previous, previous)
      previous = color
      inner = outer
    }
    const [u, , v] = rim(i, 1)
    if (rng() < 0.43) {
      const size = (0.26 + rng() * 0.68) * Math.min(1, radius / 9)
      bank.tube(u, -0.12, v, size, size * 0.8, size * 0.54, stone, 6)
      bank.tube(u, size * 0.54 - 0.12, v, size * 0.82, size * 0.48, size * 0.25, snow, 6)
    }
  }
  for (let i = 0; i < Math.min(180, radius * 3); i++) {
    const [u, , v] = rim(rng() * steps, Math.sqrt(rng()) * 0.72)
    ripples.box(u, 0, v, Math.min(radius * 0.2, 0.36 + rng() * 1.7), 0.01, 0.04 + rng() * 0.075, 0x9deeff)
  }
}

export function landmarks(ctx) {
  const { b, l, shadow, scene } = ctx,
    rng = random(4444)
  // Ruined dwarf kings and the broken arch of Barbe-Fendue.
  for (const [x, z, h] of ruins) {
    const y = height(x, z)
    shadow(x, z, 2.1, 2.4)
    b.pose(x, y, z)
    b.box(0, 0.33, 0, 2.95, 0.76, 2.91, iron)
    for (let i = 1; i < h; i++)
      b.box(rng() * 0.16, i + 0.12, rng() * 0.22, 2.2, 0.96, 2.21, tint(stone, 0.84 + rng() * 0.3))
    b.box(0, h, 0, 2.43, 0.34, 2.53, iron)
    b.box(0, h + 0.25, 0, 2.49, 0.18, 2.53, snow)
    b.pose()
    if (rng() < 0.5) crystal(ctx, x - 2.5, y, z, 1.8)
  }
  b.box(-98, 8.52, 0, 2.59, 1.43, 13.43, stone)
  b.box(-98, 9.37, 0, 2.75, 0.28, 13.66, snow)
  b.box(-96.68, 8.49, 0, 0.2, 0.17, 13.4, gold)
  for (const s of [-1, 1]) {
    b.beam([-98, 5.67, 4 * s], [-98, 8.22, 1.91 * s], 0.94, 1.95, iron)
    b.pose(-126, 0, 6 * s, Math.PI * 0.5)
    b.box(0, 0.51, 0, 3.8, 1.1, 3.75, iron)
    b.tube(0, 1, 0, 1.71, 1.67, 3, stone)
    b.box(0, 4.71, 0, 2.78, 2.34, 2.51, stone)
    b.box(0, 5.9, 0, 3.12, 0.42, 2.85, iron)
    b.tube(0, 6.09, 0, 1.99, 1.04, 0.78, stone)
    b.tube(0, 6.82, 0, 1.22, 0.55, 0.31, snow)
    b.tube(0, 2.12, 1.45, 0.21, 1.13, 2.29, iron, 6, 0.47)
    b.box(0, 4.72, 1.41, 0.63, 0.94, 0.75, stone)
    for (const k of [-1, 1]) {
      b.box(k * 0.78, 5.06, 1.31, 0.45, 0.17, 0.1, gold)
      b.beam([0.29 * k, 5.29, 1.26], [1.27 * k, 5.57, 1.26], 0.32, 0.46, iron)
      b.beam([0, 4.4, 1.71], [k * 1.31, 4.06, 1.58], 0.41, 0.47, stone)
      b.box(1.59 * k, 2.96, 0, 0.58, 2.67, 1.38, stone)
    }
    b.pose()
    // Timber supports and vein clusters in the mine
    for (let i = 0; i < 6; i++) {
      const z = -199 - i * 10
      b.box(s * 4.4, 8, z, 0.8, 6, 0.84, beam)
      b.box(s * 4.4, 5.4, z, 1.05, 1, 1.07, iron)
      b.box(s * 4.4, 9.61, z, 0.88, 0.29, 0.88, gold)
      b.beam([s * 4.4, 8.3, z], [s * 2.15, 10.72, z], 0.41, 0.57, wood)
      if (s > 0) b.box(0, 10.73, z, 9.91, 0.73, 1.02, wood)
      crystal(ctx, s * 4.62, 5, z - 3 - rng() * 3, 1.45 + rng() * 2.2)
    }
    b.box(s * 17.65, 11.8, -232, 25, 14, 64, iron)
    for (let i = 0; i < 23; i++) {
      const z = -198 - i * 2.7
      b.tube(6.7 * s, 4.75, z, 1.93, 2.11, 7.36, tint(0x394263, 0.64 + rng() * 0.7), 5)
      b.tube(s * (7 + rng() * 18), 18.6, z, 6, 0, 9 + rng() * 8, stone, 6)
      const h = 10 + rng() * 8
      b.tube(
        s * (9 + 0.9 * Math.floor(i / 6) * 6),
        4.4,
        -199 + rng() * 1.8,
        4,
        3.51,
        h,
        tint(stone, 0.6 + rng() * 0.52),
        6,
      )
      b.tube(s * (9 + 0.9 * Math.floor(i / 6) * 6), 4.4 + h, -199, 3.93, 0, 4 + rng() * 3, snow, 6)
    }
  }
  b.box(0, 15, -232, 11.7, 8, 66, iron)
  b.box(0, 15, -262, 12, 20, 4, iron)
  b.box(0, 19, -232, 60, 1, 65, snow)
  b.box(0, 12, -198, 11, 2, 2, stone)
  b.box(0, 11.6, -196.9, 10, 0.88, 0.23, beam)
  b.box(0, 12.12, -196.94, 10.28, 0.19, 0.38, snow)
  crystal(ctx, 0, 11.1, -196.64, 1.59)
  crystal(ctx, 1, 5, -259, 4)
  // Rails and a loaded ore cart
  for (let i = 0; i < 48; i++) {
    const z = -198 - i * 1.25
    b.box(0, 5.016, z, 2.44, 0.084, 0.3, tint(beam, 0.72 + rng() * 0.46))
    for (const s of [-1, 1]) {
      const x = s * (2.85 + rng() * 1.23),
        r = 0.09 + rng() * 0.43
      b.tube(x, 4.91, z, r, r * 0.49, r * 0.77, tint(stone, 0.54 + rng() * 0.32), 5)
    }
  }
  for (const s of [-1, 1]) {
    b.box(0.87 * s, 5.093, -227, 0.107, 0.079, 59.42, iron)
    b.box(0.87 * s, 5.137, -227, 0.15, 0.023, 59.42, stone)
  }
  b.pose(3.21, 5, -227)
  b.box(0, 0.41, 0, 1.96, 0.28, 2.93, iron)
  for (const s of [-1, 1]) {
    b.box(0.81 * s, 1.05, 0, 0.18, 1.11, 2.76, wood)
    b.box(0, 1.05, 1.38 * s, 1.79, 1.11, 0.16, wood)
    b.box(0.81 * s, 1.59, 0, 0.21, 0.17, 2.79, iron)
    b.box(0, 1.59, 1.38 * s, 1.91, 0.17, 0.24, iron)
    for (const k of [-1, 1]) {
      b.box(0.78 * s, 1.05, 1.32 * k, 0.24, 1.1, 0.24, iron)
      b.box(0.96 * s, 0.31, k * 0.98, 0.18, 0.61, 0.58, stone)
    }
  }
  for (let i = 0; i < 12; i++) b.gem(rng() - 0.5, 1.36, rng() * 2 - 1, 0.34, 0.43 + rng() * 0.44, stone, 5)
  b.pose()
  crystal(ctx, 3.1, 6.78, -227.6, 0.89)
  // Water and ice
  const waves = new Batch()
  const ripples = new Batch()
  for (const lake of world.ponds ?? []) pond(waves, ripples, b, lake)
  for (let z = -34; z < 90; z++) {
    const x = river(z),
      k = river(z + 1)
    const w = 5 * Math.min(1, (90 - z) / 14),
      v = 5 * Math.min(1, (89 - z) / 14)
    waves.quad([x - w, 0, z], [k - v, 0, z + 1], [k + v, 0, z + 1], [x + w, 0, z], 0x2698b8)
  }
  waves.tube(119, -0.02, -31, 42, 42, 0.041, 0x2a97bf, 54, 28 / 42)
  for (let i = 0; i < 32; i++) {
    const a = (2 * Math.PI * i) / 32
    const x = 119 + 42 * Math.sin(a),
      z = -31 + 28 * Math.cos(a)
    if (x > 83 && z < -6 && Math.abs(x - 119) > 3.5) {
      const r = 1 + rng() * 2
      b.tube(x, -0.29, z, r, r * 0.75, r * 0.46, stone, 6)
      b.tube(x, r * 0.46 - 0.29, z, r * 0.8, r * 0.33, r * 0.24, snow, 6)
    }
  }
  for (let i = 0; i < 68; i++) {
    const x = 86 + rng() * 67,
      z = -44 - rng() * 14
    if (((x - 119) / 42) ** 2 + ((z + 31) / 28) ** 2 < 1.12)
      b.tube(
        x,
        0,
        z,
        2 + rng() * 4,
        2 + rng() * 4,
        0.08 + rng() * 0.08,
        tint(0xbde9fa, 0.8 + 0.22 * rng()),
        6,
        0.79,
      )
  }
  for (let i = 0; i < 9; i++) {
    const x = 119 + (i - 4) * 3
    const h = 7 + rng() * 10
    b.tube(x, -0.2, i >= 2 && i <= 6 ? -66 : -61, 5, 4, h, stone, 6)
    b.tube(x, h - 0.2, i >= 2 && i <= 6 ? -66 : -61, 4.1, 2, 0.8, snow, 6)
    if (i > 2 && i < 6)
      waves.box(
        x,
        i === 4 ? 8.5 : 5.32,
        -56.4,
        3.2,
        (i === 4 ? 6.6 : 10.67) + rng(),
        1.72,
        tint(0x72d2f3, 0.85 + 0.4 * rng()),
      )
  }
  for (const s of [-1, 1]) {
    b.tube(119 + s * 2.9, -0.15, -59, 1.15, 1, 6, stone, 7)
    for (let i = 0; i < 5; i++)
      waves.box(119 + s * (1.13 + i * 0.15), 1.9, -56 + i * 0.13, 0.09, 4, 0.09, 0xb7faff)
    b.gem(119 + s * 1.95, 1.7, -57.7, 0.32, 1.1, 0xe89bff)
    b.beam([119 + s * 2, 0, -55], [119 + s * 1.9, 0, -59.7], 0.22, 0.22, 0x88faff)
  }
  for (let i = 0; i < 25; i++) {
    const x = 70 + i * 0.5
    b.box(x, 0.082, 0, 0.475, 0.13, 4.13, tint(wood, 0.79 + rng() * 0.43))
    if (i % 4 === 0)
      for (const s of [-1, 1]) {
        b.box(x, 0.61, 2.04 * s, 0.23, 1.36, 0.27, beam)
        b.box(x, 1.34, 2.04 * s, 0.29, 0.17, 0.31, snow)
      }
  }
  for (const s of [-1, 1]) {
    b.box(76, 1.05, 2.04 * s, 12.4, 0.16, 0.17, beam)
    b.box(76, 1.16, 2.04 * s, 12.4, 0.075, 0.19, snow)
  }
  const foam = new Batch()
  for (let i = 0; i < 31; i++) {
    const x = 114.4 + rng() * 9.2,
      z = -55.2 + rng() * 3.5
    foam.tube(
      x,
      Math.abs(x - 119) < 1.9 ? -0.77 : -0.1,
      z,
      0.69 + rng() * 0.63,
      0.34,
      0.37 + rng() * 0.67,
      snow,
      6,
    )
    const h = Math.abs(x - 119) < 1.9 ? 4 + rng() * 4 : rng() * 8
    waves.box(x, h + 1.52, -55.47, 0.12 + rng() * 0.19, 2 + rng(), 0.13, tint(0xbdeaff, 0.79 + rng() * 0.28))
  }
  for (let i = 0; i < 12; i++) {
    const x = 119 + (i % 2 === 0 ? -1 : 1) * (5 + rng() * 6)
    const r = 1 + rng() * 2.2
    b.tube(x, -0.1, -54.4, r, r * 0.81, r * 1.48, stone, 7)
    b.tube(x, r * 1.48 - 0.1, -54.4, r * 0.83, r * 0.65, r * 0.27, snow, 7)
  }
  const spray = foam.mesh(scene, new T.MeshLambertMaterial({ vertexColors: true }), false)
  const water = waves.mesh(scene, new T.MeshLambertMaterial({ vertexColors: true }), false)
  for (let i = 0; i < 127; i++) {
    const x = rng() * 76 + 81,
      z = -39 + 32 * rng()
    if (((x - 119) / 42) ** 2 + ((z + 31) / 28) ** 2 < 0.87)
      ripples.box(x, 0, z, 0.5 + rng() * 2.76, 0.008, 0.057, 0x80eaff)
  }
  const sparkles = ripples.mesh(scene, new T.MeshLambertMaterial({ vertexColors: true }), false)
  return (t) => {
    spray.position.set(0.2 * Math.cos(t * 2), 0.12 * Math.sin(t * 5), 0.29 * Math.sin(t * 3))
    water.position.y = 0.047 + 0.021 * Math.sin(t * 1.8)
    sparkles.position.set(0.49 * Math.sin(t * 0.56), water.position.y + 0.027, 0.21 * Math.cos(t * 1.33))
  }
}
