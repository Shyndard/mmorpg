import { elevation } from '../../shared/plelan.js'
import { random } from '../../shared/world.js'
import map from '../../config/plelan.json' with { type: 'json' }
import { tint } from './geometry.js'

// Iron-slag arch, recessed altar and painted ironwork at the forest shrine.
export function grotto(batch) {
  const { x, z } = map.grotto
  const rng = random(1884)
  const stone = 0x645d55, moss = 0x51723b, iron = 0xe9e6d9, marble = 0xfff9df
  batch.pose(x, elevation(x, z), z)
  batch.box(0, 1.9, -1.65, 7.6, 4.3, 1.85, 0x29272a)
  batch.box(0, 0.13, 0, 5, 0.32, 2.8, 0x89847e)
  for (let i = -6; i <= 6; i++) {
    const u = i * 0.7
    const roof = 5.2 - 0.13 * u * u + rng() * 0.6
    const arch = Math.abs(u) < 2.4 ? 2.58 + Math.sqrt(5.76 - u * u) * 0.45 : -0.3
    for (let h = arch; h < roof; h += 0.57) {
      const r = 0.65 + rng() * 0.34
      const color = h > roof - 0.7 || rng() < 0.13 ? moss : stone
      batch.gem(u, h, rng() * 0.5 - 0.1, r, 1.33, tint(color, 0.62 + rng() * 0.56), 7, 1.55)
    }
    for (let j = 0; j < 5; j++) {
      batch.gem(u + rng() - 0.5, roof - 0.1 - rng(), rng() * 1.6 - 0.6, 0.55, 1.25, tint(moss, 0.65 + rng() * 0.6))
    }
  }
  // Stone niche with a small robed figure above the entrance.
  batch.gem(2.2, 3.2, 1.31, 0.85, 2.45, 0x242729, 9, 0.4)
  batch.box(2.2, 3.35, 1.6, 1.1, 0.19, 0.68, iron)
  batch.tube(2.2, 3.44, 1.63, 0.34, 0.19, 1.06, marble)
  batch.gem(2.2, 4.46, 1.64, 0.19, 0.41, marble, 8)
  for (const sign of [-1, 1]) {
    batch.beam([2.2 + sign * 0.2, 4.38, 1.65], [2.2, 4.06, 1.94], 0.13, 0.15, marble)
    batch.box(sign * 1.52, 0.75, -0.1, 0.82, 0.92, 0.58, 0x947656)
    for (let j = 0; j < 6; j++) {
      const u = sign * (1.22 + j * 0.12)
      batch.tube(u, 1.21, 0, 0.041, 0.04, 0.23, iron)
      batch.gem(u, 1.44, 0, 0.048, 0.12, 0xffbd51)
    }
  }
  batch.box(0, 0.73, -0.06, 0.8, 0.96, 0.72, 0xaaa092)
  batch.box(0, 1.22, -0.06, 1.6, 0.16, 0.89, marble)
  for (let i = -14; i <= 14; i++) {
    const h = 1.79 + 0.39 * Math.exp(-0.06 * i * i)
    batch.tube(i * 0.16, 0.23, 1.47, 0.022, 0.022, h, iron, 5)
    batch.tube(i * 0.16, h + 0.23, 1.47, 0.056, 0, 0.16, iron, 5)
  }
  for (const h of [0.34, 1.71]) batch.box(0, h, 1.47, 4.65, 0.06, 0.06, iron)
  batch.box(0, 1.55, 1.49, 0.07, 2.67, 0.07, iron)
  batch.box(0, 2.64, 1.49, 0.51, 0.07, 0.07, iron)
  for (const side of [-1, 1]) {
    const u = side * 3.35
    for (const offset of [-0.88, 0.88]) batch.box(u + offset, 0.45, 5.4, 0.12, 1.16, 0.16, iron)
    batch.box(u, 0.47, 5.2, 2.25, 0.1, 0.58, 0x377a67)
    for (let j = 0; j < 3; j++) batch.box(u, 0.71 + j * 0.14, 5.31, 2.25, 0.11, 0.08, 0x377a67)
  }
  batch.pose()
}
