import * as T from 'three'
import { activities, height, blocked, random } from '../../shared/world.js'
import { activityState, availableSteps } from '../../shared/activities.js'
import { model, animate } from '../models.js'
import { Batch, beam, wood, gold, snow, iron, stone, tint } from './geometry.js'

const sides = [-1, 1]
const canvas = 0xffe6ac,
  brass = 0xc07737,
  teal = 0x318e86,
  red = 0xc13e45
const accents = [teal, red, 0x596cbd, 0x8e5985, 0x338457]
const gems = [0x499af3, 0xb275ed, 0xec4466]

function crate(b, x, y, z, s) {
  b.box(x, y + s / 2, z, s, s, s, wood)
  for (const sign of sides) {
    b.box(x, y + s * (0.5 + 0.42 * sign), z, s * 1.04, s * 0.14, s * 1.04, beam)
    b.box(x + sign * s * 0.33, y + s / 2, z, s * 0.08, s * 1.03, s * 1.06, brass)
    b.beam(
      [x - s * 0.41, y + s * 0.12, z + sign * s * 0.52],
      [x + s * 0.41, y + s * 0.88, z + sign * s * 0.52],
      0.1,
      0.07,
      canvas,
    )
  }
}

function prop(b, l, { type, slot, index }, color) {
  const post = (x, h) => b.box(x, h / 2 - 0.16, 0, 0.15, h + 0.32, 0.16, beam)
  const foot = () => {
    b.tube(0, -0.52, 0, 0.88, 0.79, 0.78, iron)
    b.tube(0, 0.26, 0, 0.79, 0.71, 0.12, brass)
  }
  switch (type) {
    case 'tent':
      for (const s of sides) {
        b.beam([s * 1.55, -0.4, 0], [0, 2.4, 0], 0.12, 2.85, color)
        b.tri([0, 2.38, -1.4], [1.45 * s, -0.3, -1.4], [0, -0.3, -1.4], canvas)
        b.tri([0, 2.4, 1.39], [1.45 * s, -0.3, 1.39], [0.74 * s, -0.3, 1.39], canvas)
        b.beam([s * 1.56, -0.4, 1.47], [-0.17 * s, 2.69, 1.47], 0.11, 0.12, beam)
        b.box(s * 0.73, 1.16, 0, 0.17, 0.12, 2.91, canvas)
      }
      b.box(0, 2.43, 0, 0.16, 0.14, 3.3, wood)
      b.box(0, 0.06, 0, 2.45, 0.12, 2.7, beam)
      l.gem(0, 1.47, 1.52, 0.13, 0.42, 0xffcb5a)
      break
    case 'cart':
      for (const s of sides) {
        b.box(s * 0.62, 0.18, 0, 0.14, 0.3, 2.4, iron)
        b.beam([s * 0.62, 0.18, 1.17], [s * 0.62, 0.49, 1.52], 0.15, 0.16, iron)
        b.box(s * 0.78, 0.69, 0, 0.1, 0.56, 1.97, wood)
        b.box(0, 0.69, s * 0.95, 1.55, 0.56, 0.11, beam)
      }
      b.box(0, 0.41, 0, 1.56, 0.18, 2, wood)
      crate(b, 0.24, 0.48, -0.41, 0.84)
      for (const x of [-0.42, 0.34]) b.gem(x, 0.55, 0.44, 0.44, 0.79, canvas)
      break
    case 'cargo':
      crate(b, -0.29, -0.09, 0, 1.14)
      crate(b, 0.65, -0.08, 0.23, 0.7)
      crate(b, -0.2, 1.05, 0, 0.52)
      break
    case 'fish':
    case 'water':
      b.tube(0, -0.4, 0, 0.55, 0.77, 1.32, wood, 12)
      for (const y of [0.18, 0.8]) b.tube(0, y, 0, 0.78, 0.79, 0.11, iron, 12)
      b.tube(0, 0.92, 0, 0.68, 0.68, 0.02, 0x49b8d7, 12)
      if (type === 'fish') {
        for (let i = -1; i <= 1; i++) {
          b.gem(i * 0.32, 0.8, 0, 0.2, 0.6, i ? teal : stone, 5, 0.65)
          for (const s of sides)
            b.tri([i * 0.32, 1.22, 0], [i * 0.32 + s * 0.18, 1.56, 0], [i * 0.32, 1.45, 0], teal)
        }
      } else b.beam([-0.85, 0.97, 0.15], [0.66, 1.07, 0.15], 0.09, 0.1, beam)
      break
    case 'logs':
      for (let j = 0; j < 3; j++)
        for (let i = 0; i < 3 - j; i++) {
          const x = (i - 1 + j / 2) * 0.52,
            y = 0.17 + j * 0.46
          b.box(x, y, 0, 0.49, 0.45, 1.87, beam)
          for (const s of sides) b.box(x, y, s * 0.95, 0.38, 0.35, 0.04, canvas)
        }
      for (const s of sides) post(s * 0.83, 1)
      break
    case 'tracks':
      b.tube(0, -0.3, 0, 1, 0.95, 0.42, 0x927160, 9)
      for (let i = -1; i <= 1; i++) {
        const x = i * 0.49,
          z = i === 0 ? 0.34 : -0.14
        b.tube(x, 0.12, z, 0.2, 0.2, 0.04, beam)
        for (let j = -1; j <= 1; j++)
          b.tube(x + j * 0.15, 0.12, z - 0.24 + 0.04 * Math.abs(j), 0.067, 0.07, 0.04, beam, 5)
      }
      b.beam([-0.64, 0, -0.45], [-0.8, 1, -0.58], 0.11, 0.1, wood)
      b.box(-0.61, 0.91, -0.57, 0.47, 0.21, 0.08, red)
      break
    case 'target':
      for (const s of sides) b.beam([s * 0.56, -0.3, 0], [0, 1.52, 0], 0.14, 0.18, beam)
      for (let i = 0; i < 5; i++) {
        const r = 0.77 - i * 0.15
        for (let j = 0; j < 16; j++) {
          const point = (a) => [r * Math.sin(a), 1.25 + r * Math.cos(a), 0.18 + i * 0.01]
          b.tri(
            [0, 1.25, 0.18 + i * 0.01],
            point((j * Math.PI) / 8),
            point(((j + 1) * Math.PI) / 8),
            [beam, canvas, red, canvas, red][i],
          )
        }
      }
      break
    case 'banner':
    case 'lamp':
      post(0, 2.6)
      b.tube(0, -0.2, 0, 0.4, 0.27, 0.68, iron)
      b.box(0, 2.48, 0, 1.52, 0.12, 0.12, brass)
      if (type === 'banner') {
        b.box(0, 1.82, 0.11, 1.18, 1.26, 0.08, color)
        b.tri([-0.59, 1.2, 0.15], [0.59, 1.2, 0.15], [0, 0.78, 0.15], color)
        for (const s of sides) b.beam([0, 1.35, 0.17], [s * 0.39, 1.93, 0.17], 0.12, 0.06, gold)
        b.gem(0, 2.57, 0, 0.14, 0.49, gold)
      } else
        for (const s of sides) {
          l.tube(s * 0.62, 1.66, 0, 0.22, 0.21, 0.62, [0x97ff82, 0x76dcff, 0xff9be3][slot % 3], 6)
          b.tube(s * 0.62, 2.27, 0, 0.32, 0.11, 0.21, iron, 6)
          b.tube(s * 0.62, 1.51, 0, 0.1, 0.3, 0.16, brass, 6)
        }
      break
    case 'bell':
      for (const s of sides) post(0.77 * s, 2.52)
      b.box(0, 2.46, 0, 1.96, 0.21, 0.41, wood)
      b.box(0, 2.6, 0, 2.02, 0.08, 0.51, gold)
      b.tube(0, 1.09, 0, 0.58, 0.23, 1.26, brass, 12)
      b.tube(0, 1, 0, 0.66, 0.57, 0.21, gold, 12)
      b.gem(0, 0.79, 0, 0.16, 0.4, iron)
      break
    case 'hive':
      b.box(0, 0.22, 0, 1.48, 0.46, 1.48, beam)
      for (let j = 0; j < 5; j++)
        b.tube(
          0,
          0.43 + j * 0.19,
          0,
          0.73 - j * j * 0.012,
          0.7 - j * j * 0.014,
          0.18,
          j % 2 ? brass : gold,
          12,
        )
      b.tube(0, 1.37, 0, 0.47, 0.16, 0.22, canvas)
      b.box(0, 0.64, 0.69, 0.32, 0.21, 0.1, iron)
      break
    case 'flowers':
    case 'wheat':
      b.box(0, -0.13, 0, 1.79, 0.72, 1.79, wood)
      b.box(0, 0.23, 0, 1.63, 0.1, 1.63, beam)
      for (let i = 0; i < 27; i++) {
        const x = Math.cos(i * 2.4) * Math.sqrt(i) * 0.15,
          z = Math.sin(i * 2.4) * Math.sqrt(i) * 0.15,
          y = 0.65 + 0.23 * Math.cos(i * 13)
        b.beam([x, 0.22, z], [x + 0.09, y, z], 0.05, 0.05, 0x658940)
        if (type === 'wheat') b.gem(x + 0.09, y, z, 0.087, 0.52, i % 3 ? gold : canvas, 5)
        else {
          b.gem(x, 0.29, z, 0.16, y * 0.68, 0x4ab275, 5)
          b.gem(x + 0.09, y, z, 0.16, 0.26, [0xff82aa, 0xffbb39, snow][(slot + (i % 2)) % 3], 5)
        }
      }
      break
    case 'mill':
      foot()
      for (let i = 0; i < 2; i++) b.tube(0, 0.38 + i * 0.36, 0, 0.78, 0.78, 0.33, stone, 14)
      b.tube(0.44, 1.06, 0, 0.09, 0.08, 0.45, beam)
      b.box(0.44, 1.49, 0, 0.43, 0.12, 0.12, wood)
      break
    case 'anvil':
      b.tube(0, -0.3, 0, 0.66, 0.52, 1, wood)
      b.tube(0, 0.65, 0, 0.53, 0.26, 0.44, iron)
      b.box(0, 1.15, 0, 1.58, 0.29, 0.62, iron)
      b.box(0, 1.31, 0, 1.61, 0.06, 0.65, stone)
      b.beam([-0.46, 1.45, 0], [0.57, 1.4, 0], 0.11, 0.12, wood)
      b.box(-0.44, 1.51, 0, 0.31, 0.34, 0.53, iron)
      break
    case 'brazier':
      foot()
      b.tube(0, 0.38, 0, 0.36, 0.78, 0.68, iron)
      b.tube(0, 0.99, 0, 0.81, 0.82, 0.14, brass)
      for (let i = -2; i <= 2; i++)
        l.gem(
          i * 0.23,
          1.11,
          Math.sin(i * 3) * 0.7,
          0.24,
          1.18 - Math.abs(i) * 0.31,
          i % 2 ? 0xff6527 : 0xffce52,
        )
      break
    case 'ore':
    case 'crystal':
      foot()
      for (let i = -2; i <= 2; i++) {
        const h = type === 'ore' ? 0.82 : 2.55
        b.gem(
          i * 0.29,
          0.34,
          0.29 * Math.cos(i * 7 + 2),
          0.34,
          h * (1 - 0.29 * Math.abs(i)),
          type === 'ore' ? [stone, snow, brass][slot % 3] : gems[slot % 3],
        )
      }
      break
    case 'pillar':
    case 'rune':
      foot()
      b.tube(0, 0.36, 0, 0.66, 0.5, 2.25, stone, 6)
      b.tube(0, 2.5, 0, 0.71, 0.73, 0.22, iron, 6)
      b.tube(0, 2.72, 0, 0.74, 0.43, 0.14, snow, 6)
      if (type === 'rune')
        for (const s of sides) {
          l.beam([0, 2.24, 0.56], [s * 0.36, 1.55, 0.56], 0.09, 0.09, 0x73ebff)
          l.beam([0, 0.86, 0.61], [s * 0.36, 1.55, 0.56], 0.09, 0.09, 0x73ebff)
        }
      break
    case 'coil':
      foot()
      b.tube(0, 0.38, 0, 0.22, 0.18, 2, iron)
      for (let j = 0; j < 6; j++) b.tube(0, 0.66 + j * 0.25, 0, 0.54, 0.52, 0.11, brass, 12)
      l.gem(0, 2.07, 0, 0.32, 0.89, 0x91eaff)
      break
    case 'scope':
      for (const s of sides) b.beam([s * 0.72, -0.3, 0.28], [0, 1.71, 0], 0.14, 0.14, beam)
      b.beam([0, -0.3, -0.74], [0, 1.71, 0], 0.14, 0.14, beam)
      b.beam([0, 1.32, 0.81], [0, 2.26, -0.87], 0.46, 0.46, iron)
      for (const j of [0, 1, 3])
        b.beam([0, 1.36 + j * 0.26, 0.74 - j * 0.47], [0, 1.44 + j * 0.26, 0.6 - j * 0.47], 0.56, 0.56, gold)
      l.beam([0, 2.26, -0.87], [0, 2.29, -0.92], 0.35, 0.35, 0x92e4ff)
      break
    default:
      throw Error('Unknown activity prop ' + type)
  }
}

// Keep the low ground cover walkable. Anchor both ends of a garland on existing footprints.
function dressGround(b, obj) {
  const { type, x, z, radius } = obj
  const rng = random(x * 731 + z * 131)
  const plants = ['wheat', 'flowers', 'hive', 'water', 'logs', 'tent', 'tracks'].includes(type)
  const ore = ['ore', 'anvil', 'brazier', 'crystal', 'rune', 'pillar', 'coil'].includes(type)
  for (let i = 0; i < 13; i++) {
    const angle = rng() * Math.PI * 2,
      r = radius + 0.24 + rng() * 1.85
    const u = x + r * Math.sin(angle),
      v = z + r * Math.cos(angle)
    if (blocked(u, v, 0.09)) continue
    const y = height(u, v)
    b.pose(u, y, v, angle)
    if (plants && i % 2) {
      const size = 0.25 + rng() * 0.39
      for (const s of [-1, 0, 1]) {
        const h = size * (1 - Math.abs(s) * 0.3)
        b.tri([-0.08, -0.09, 0], [0.08, -0.09, 0.06], [0.24 * s, h, 0.05], s ? 0x529461 : 0x8db858)
        if (type === 'flowers' || type === 'hive')
          b.gem(0.24 * s, h - 0.05, 0.05, 0.083, 0.15, s ? 0xf08da2 : canvas, 5)
      }
    } else {
      const size = 0.1 + rng() * 0.24
      b.tube(
        0,
        -0.16,
        0,
        size,
        size * 0.84,
        0.22 + size * (ore ? 0.41 : 0.06),
        tint(ore ? stone : 0x9caab5, 0.72 + rng() * 0.45),
        5,
        0.72,
      )
      if (ore && i % 3 === 0) b.gem(0.06, 0.09, 0.04, 0.11, 0.39, type === 'crystal' ? gems[i % 2] : brass, 5)
    }
  }
}

function garland(b, l, first, second, center, color) {
  const anchors = [first, second].map(({ x, y, z, radius }) => {
    const angle = Math.atan2(x - center.x, z - center.z)
    return { x: x + radius * Math.sin(angle), y, z: z + radius * Math.cos(angle) }
  })
  const [from, to] = anchors
  const distance = Math.hypot(to.x - from.x, to.z - from.z)
  if (distance < 3 || distance > 15) return
  const count = Math.ceil(distance / 0.85)
  const point = (i) => {
    const f = i / count
    return [
      from.x + (to.x - from.x) * f,
      from.y + (to.y - from.y) * f + 4.4 - Math.sin(f * Math.PI) * 0.84,
      from.z + (to.z - from.z) * f,
    ]
  }
  b.pose()
  l.pose()
  for (const { x, y, z } of [from, to]) {
    b.box(x, y + 2.2, z, 0.13, 4.7, 0.13, beam)
    b.tube(x, y + 4.41, z, 0.17, 0.17, 0.13, brass)
    l.gem(x, y + 4.54, z, 0.15, 0.4, 0xffd480)
  }
  for (let i = 0; i < count; i++) {
    b.beam(point(i), point(i + 1), 0.05, 0.05, beam)
    const tip = point(i + 0.5)
    tip[1] -= 0.65
    b.tri(point(i + 0.1), point(i + 0.9), tip, [color, canvas, red, gold][i % 4])
  }
}

export function buildActivities(ctx) {
  const markers = new T.Group()
  ctx.scene.add(markers)
  const diamond = new T.OctahedronGeometry(0.27)
  const light = new T.MeshBasicMaterial({ color: 0xffdc62 })
  const figures = []
  const sites = activities.map((a) => {
    const b = new Batch(),
      l = new Batch(),
      color = accents[a.index % accents.length]
    for (const obj of [...a.steps, ...a.scenery]) {
      const { x, y, z, radius } = obj
      const angle = Math.atan2(a.center.x - x, a.center.z - z)
      b.pose(x, y, z, angle)
      l.pose(x, y, z, angle)
      prop(b, l, obj, color)
      ctx.shadow(x, z, radius * 2.2, radius * 2)
      if (a.center.kind || a.grove != null) dressGround(b, obj)
      if (obj.type === 'brazier') {
        ctx.smoke(x, y + 1.6, z)
        for (let i = 0; i < 5; i++)
          ctx.flames(x + 0.31 * Math.cos(i * 2.4), y + 1.21, z + 0.31 * Math.sin(i * 2.4), i)
      }
      if (['brazier', 'coil', 'lamp'].includes(obj.type))
        ctx.glow(x, y + 1.9, z, 3, obj.type === 'brazier' ? 0xff7926 : 0x68ddff)
    }
    if (a.center.kind && !['castle', 'city', 'circle', 'crystals'].includes(a.center.kind)) {
      for (let i = 0; i + 1 < a.scenery.length; i += 2) {
        const from = a.scenery[i],
          to = a.scenery[i + 1]
        if (![from, to].some((obj) => ['brazier', 'scope', 'coil'].includes(obj.type)))
          garland(b, l, from, to, a.center, color)
      }
    }
    b.mesh(ctx.scene, ctx.mat)
    l.mesh(ctx.scene, ctx.lit, false)
    const icons = a.steps.map(() => {
      const mesh = new T.Mesh(diamond, light)
      markers.add(mesh)
      return mesh
    })
    // Workers are scenery. They have no shop, combat or network state.
    if (a.center.kind && a.scenery.length) {
      const obj = a.scenery[0]
      const yaw = Math.atan2(a.center.x - obj.x, a.center.z - obj.z)
      const x = obj.x + Math.sin(yaw) * (obj.radius + 0.82),
        z = obj.z + Math.cos(yaw) * (obj.radius + 0.82)
      if (!blocked(x, z, 0.5)) {
        const actor = { kind: 'npc', race: a.index % 3, job: a.index % 4, color: '#' + color.toString(16) }
        const group = model(actor)
        group.position.set(x, height(x, z), z)
        group.rotation.y = yaw + Math.PI
        ctx.scene.add(group)
        figures.push({ group, actor, x, z })
      }
    }
    return { a, icons }
  })
  return (x, z, t, dt, instance, records) => {
    for (const { a, icons } of sites) {
      const close = !instance && Math.hypot(a.center.x - x, a.center.z - z) < 55
      const active = close && availableSteps(a, activityState(a, records))
      for (const step of a.steps) {
        const icon = icons[step.slot]
        icon.visible = !!active && active.includes(step)
        if (!icon.visible) continue
        icon.position.set(step.x, step.y + step.h + 0.97 + 0.14 * Math.sin(t * 3), step.z)
        icon.rotation.y = t * 1.7
        icon.scale.y = 1.65
      }
    }
    for (const f of figures) {
      f.group.visible = !instance && Math.hypot(f.x - x, f.z - z) < 47
      if (!f.group.visible) continue
      f.actor.anim = Math.sin(t + f.x) > 0 ? 'gather' : 'idle'
      animate(f.group, f.actor, t, dt)
    }
  }
}
