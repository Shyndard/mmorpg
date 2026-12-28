import * as T from 'three'
import mounts from '../config/mounts.json' with { type: 'json' }
import { Batch } from './world/geometry.js'

const templates = new Map()
const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
const gold = 0xf5bd55,
  dark = 0x291e27,
  white = 0xffeed4
// Sweep faceted rings from rump to tip, with a contrasting underside.
function taper(b, rings, coat, belly = coat) {
  let prev
  for (const [z, y, width, height] of rings) {
    const ring = Array.from({ length: 8 }, (_, i) => {
      const angle = (Math.PI * i) / 4
      return [Math.sin(angle) * width, y + Math.cos(angle) * height, z]
    })
    if (prev)
      for (let i = 0; i < 8; i++) {
        const next = (i + 1) % 8
        b.quad(prev[i], prev[next], ring[next], ring[i], i >= 3 && i <= 4 ? belly : coat)
      }
    prev = ring
  }
}

function dragonWing(body, side, coat, mane, cloth) {
  const b = new Batch()
  const joint = [side * 0.84, 0.96, -0.22]
  const edge = [
    [1.94, 0.44, -1.25],
    [1.52, 0.23, -1.07],
    [1.42, 0.02, -1.56],
    [1.04, -0.01, -1.27],
    [0.83, -0.25, -1.57],
    [0.56, -0.22, -1.1],
    [0.24, -0.37, -1.16],
    [0, 0, -0.46],
    [0, 0, 0],
  ].map(([x, y, z]) => [side * x, y, z])
  for (let i = 0; i < edge.length - 1; i++) {
    b.tri(joint, edge[i], edge[i + 1], cloth, i % 2 ? cloth : mane, i % 2 ? mane : cloth)
    if (i % 2 === 0) b.beam(joint, edge[i], 0.045, 0.06, coat)
  }
  b.beam(edge.at(-1), joint, 0.14, 0.13, coat)
  b.beam(joint, edge[0], 0.09, 0.1, coat)
  b.gem(...joint, 0.098, 0.27, gold)
  const wing = b.mesh(body, mat)
  wing.name = 'wing' + side
  wing.position.set(side * 0.32, 1.12, 0.14)
}

function beast(root, spec, coat, mane, cloth) {
  const dragon = spec.id === 'dragon'
  const b = new Batch()
  taper(
    b,
    [
      [-0.95, 1, 0, 0],
      [-0.64, 0.94, 0.39, 0.37],
      [0, 0.96, 0.38, 0.35],
      [0.57, 1.04, 0.47, 0.51],
      [0.87, 1.22, 0.38, 0.42],
      [1.06, 1.5, 0.22, 0.24],
    ],
    coat,
    mane,
  )
  b.tube(0, 0.79, 0, 0.42, 0.43, 0.36, cloth, 10, 1.1)
  b.tube(0, 0.8, 0, 0.43, 0.44, 0.065, gold, 10, 1.1)
  b.box(0, 1.3, 0, 0.72, 0.15, 0.62, dark)
  b.beam([0, 1.15, 0.62], [0, 1.5, 1.04], 0.55, 0.53, coat)
  const body = b.mesh(root, mat)
  body.name = 'saddle'
  for (const s of [-1, 1]) {
    if (dragon) dragonWing(body, s, coat, mane, cloth)
    for (const f of [-1, 1]) {
      const knee = f === 1 ? -0.05 : 0.13
      const leg = new Batch()
      leg.beam([0, 0, 0], [0, -0.33, knee], 0.29, 0.32, coat)
      leg.beam([0, -0.29, knee], [0, -0.52, -0.12], 0.21, 0.23, coat)
      leg.beam([0, -0.5, -0.12], [0, -0.85, 0], 0.15, 0.17, mane)
      leg.tube(0, -0.72, -0.05, 0.13, 0.13, 0.085, gold, 8)
      leg.tube(0, -0.94, 0.06, 0.16, 0.115, 0.18, coat, 8, 1.42)
      for (const x of [-0.09, 0, 0.09])
        leg.gem(x, -0.94, 0.23 - Math.abs(x) * 0.45, 0.052, 0.1, white, 5, 1.7)
      const foot = leg.mesh(root, mat)
      foot.position.set(s * 0.28, 0.95, f * 0.56)
      foot.name = 'hoof' + s + '/' + f
    }
    for (let i = 0; i < 3; i++) {
      b.gem(
        s * (0.29 + i * 0.055),
        -0.4 + i * 0.1,
        -0.24,
        0.15 - i * 0.02,
        0.39,
        dragon ? coat : mane,
        5,
        1.46,
      )
    }
    if (dragon) {
      b.beam([s * 0.18, 0.15, 0], [s * 0.36, 0.47, -0.32], 0.14, 0.14, gold)
      b.beam([s * 0.36, 0.47, -0.32], [s * 0.44, 0.64, -0.61], 0.075, 0.075, white)
      b.gem(s * 0.29, 0.08, -0.17, 0.079, 0.32, mane)
      b.tube(s * 0.16, -0.26, 0.44, 0, 0.065, 0.19, white)
    } else {
      b.tube(s * 0.21, 0.13, -0.08, 0.18, 0, 0.43, coat, 5, 0.78, s * 0.11)
      b.tri([s * 0.12, 0.22, 0.053], [s * 0.31, 0.21, 0.05], [s * 0.31, 0.5, -0.045], 0xc38894)
    }
    b.box(s * 0.259, 0.047, 0.19, 0.065, 0.103, 0.133, dark)
    b.box(s * 0.284, 0.052, 0.209, 0.04, 0.062, 0.087, dragon ? mane : gold)
    b.beam([s * 0.24, 0.14, 0.09], [s * 0.263, 0.092, 0.29], 0.081, 0.067, coat)
  }
  taper(
    b,
    [
      [-0.38, 0, 0, 0],
      [-0.13, 0, 0.34, 0.315],
      [0.13, 0, 0.31, 0.29],
      [0.32, -0.04, 0.21, 0.17],
      [0.56, -0.062, 0.16, 0.13],
      [0.59, -0.062, 0, 0],
    ],
    coat,
    dragon ? cloth : mane,
  )
  b.box(0, 0, 0.55, 0.25, 0.116, 0.14, dark)
  b.box(0, -0.102, 0.43, 0.36, 0.034, 0.28, dark)
  b.gem(0, 0.17, 0.05, 0.085, dragon ? 0.31 : 0.14, dragon ? mane : white)
  const head = b.mesh(body, mat)
  head.position.set(0, dragon ? 1.69 : 1.51, dragon ? 1.18 : 1.04)
  head.name = 'bridle'
  if (dragon) {
    taper(
      b,
      [
        [0, 0, 0.29, 0.27],
        [-0.51, -0.2, 0.2, 0.19],
        [-1.03, -0.51, 0.13, 0.125],
        [-1.58, -0.61, 0.071, 0.07],
        [-1.98, -0.42, 0, 0],
      ],
      coat,
      cloth,
    )
    for (let i = 0; i < 6; i++)
      b.gem(0, 0.12 - i * 0.137, -0.08 - i * 0.235, 0.094 - i * 0.009, 0.25 - i * 0.022, mane, 5, 1.55)
    b.gem(0, -0.55, -1.78, 0.12, 0.34, mane, 5, 1.86)
  } else {
    taper(
      b,
      [
        [0, 0, 0.12, 0.15],
        [-0.5, -0.22, 0.235, 0.23],
        [-0.84, -0.42, 0.19, 0.2],
        [-1.2, -0.34, 0, 0],
      ],
      coat,
      mane,
    )
  }
  const tail = b.mesh(body, mat)
  tail.position.set(0, 1.09, -0.68)
  tail.name = 'tail'
  return root
}

export function mountModel(index) {
  if (!templates.has(index)) templates.set(index, build(mounts[index]))
  return templates.get(index).clone()
}

function build(spec) {
  const root = new T.Group()
  const coat = new T.Color(spec.coat),
    mane = new T.Color(spec.mane),
    cloth = new T.Color(spec.cloth)
  if (spec.id === 'wolf' || spec.id === 'dragon') return beast(root, spec, coat, mane, cloth)
  const b = new Batch()
  b.tube(0, 0.66, 0, 0.24, 0.41, 0.29, coat, 10, 2.1)
  b.tube(0, 0.95, 0, 0.41, 0.31, 0.32, coat, 10, 2.1)
  b.tube(0, 0.94, 0, 0.43, 0.365, 0.36, cloth, 10, 1.46)
  b.tube(0, 0.94, 0, 0.44, 0.44, 0.044, gold, 10, 1.46)
  b.box(0, 1.31, 0, 0.66, 0.13, 0.65, dark)
  b.beam([0, 1, 0.54], [0, 1.73, 0.91], 0.48, 0.46, coat)
  if (!spec.antlers) b.beam([0, 1.25, 0.39], [0, 1.9, 0.78], 0.23, 0.25, mane)
  if (spec.armor) b.tube(0, 1, 0.61, 0.41, 0.29, 0.36, gold, 8)
  const body = b.mesh(root, mat)
  body.name = 'saddle'
  for (const s of [-1, 1]) {
    for (const f of [-1, 1]) {
      const leg = new Batch()
      leg.tube(0, -0.51, 0, 0.095, 0.16, 0.53, coat, 7)
      leg.tube(0, -0.83, 0, 0.077, 0.105, 0.35, mane, 7)
      leg.tube(0, -0.95, 0.022, 0.111, 0.092, 0.15, dark, 7, 1.3)
      leg.tube(0, -0.76, 0, 0.1, 0.1, 0.046, white, 7)
      const part = leg.mesh(root, mat)
      if (spec.antlers) part.scale.set(0.74, 1, 0.74)
      part.position.set(s * 0.23, 0.95, f * 0.52)
      part.name = 'hoof' + s + '/' + f
    }
    b.gem(s * 0.15, 0.1, 0, 0.089, 0.29, coat, 5)
    b.box(s * 0.229, 0.01, 0.095, 0.061, 0.092, 0.094, dark)
    b.box(s * 0.26, 0.03, 0.105, 0.02, 0.031, 0.033, white)
    b.beam([s * 0.22, -0.14, 0.18], [s * 0.27, -0.36, -0.49], 0.032, 0.036, dark)
    if (spec.antlers) {
      const fork = [s * 0.5, 0.53, -0.18]
      b.beam([s * 0.14, 0.13, 0], fork, 0.07, 0.08, gold)
      b.beam(fork, [s * 0.68, 0.71, -0.52], 0.06, 0.065, gold)
      for (let i = 0; i < 3; i++) {
        const x = s * (0.39 + i * 0.14),
          y = 0.41 + i * 0.14,
          z = -0.12 - i * 0.19
        b.tube(x, y, z, 0.059, 0, 0.37 - i * 0.024, white, 6, 1, -s * 0.11)
      }
      b.beam([s * 0.22, 0.095, 0], [s * 0.46, 0.25, 0.08], 0.1, 0.14, coat)
    }
  }
  b.tube(0, -0.24, 0.12, 0.17, 0.265, 0.36, coat, 8, 1.34)
  b.tube(0, 0.12, 0.12, 0.265, 0.13, 0.105, coat, 8, 1.34)
  b.tube(0, -0.24, 0.29, 0.18, 0.16, 0.19, mane, 8, 1.58)
  b.tube(0, -0.11, 0.29, 0.179, 0.18, 0.045, gold, 8, 1.6)
  b.gem(0, 0.035, 0.32, 0.115, 0.22, spec.armor ? gold : white)
  const head = b.mesh(body, mat)
  head.position.set(0, 1.7, 0.91)
  head.name = 'bridle'
  b.beam([0, 0, 0], [0, -0.72, -0.3], 0.19, 0.24, mane)
  b.beam([0, -0.24, -0.14], [0, -0.85, -0.37], 0.14, 0.18, mane)
  const tail = b.mesh(body, mat)
  tail.name = 'tail'
  if (spec.antlers) tail.scale.set(0.8, 0.32, 0.7)
  tail.position.set(0, 1.13, -0.7)
  return root
}

export function ridingPose(group, e, t) {
  const rig = group.userData.rig
  if (e.mount == null) {
    if (rig.steed) {
      group.remove(rig.steed)
      rig.steed = null
      rig.bones.body.position.y = rig.base
    }
    return
  }
  if (rig.mount !== e.mount || !rig.steed) {
    if (rig.steed) group.remove(rig.steed)
    rig.steed = mountModel(e.mount)
    rig.mount = e.mount
    rig.steed.scale.set(1 / group.scale.x, 1 / group.scale.y, 1)
    group.add(rig.steed)
  }
  const moving = ['walk', 'run', 'strafe'].includes(e.anim)
  const phase = rig.phase,
    strength = moving ? 0.65 : 0
  const lift = moving ? 0.075 * (1 + Math.cos(phase * 2)) : 0.012 * Math.sin(2 * t)
  const steed = rig.steed
  steed.getObjectByName('saddle').position.y = lift
  steed.getObjectByName('bridle').rotation.x = 0.12 + lift * 0.8
  const tail = steed.getObjectByName('tail')
  tail.rotation.y = 0.19 * Math.sin(3 * t)
  tail.rotation.x = lift * 0.54
  if (mounts[e.mount].id === 'dragon') {
    for (const side of [-1, 1])
      steed.getObjectByName('wing' + side).rotation.z =
        side * (0.12 + (moving ? 0.17 * Math.sin(phase) : 0.06 * Math.sin(2 * t)))
  }
  rig.bones.body.position.y = (1.44 + lift) / group.scale.y
  rig.bones.body.rotation.set(moving ? 0.16 : 0, 0, 0.026 * Math.sin(phase))
  for (const s of [-1, 1]) {
    for (const f of [-1, 1]) {
      const foot = steed.getObjectByName('hoof' + s + '/' + f)
      const angle = Math.sin(phase + s * 0.32) * f * strength
      foot.rotation.x = angle
      foot.position.y = 0.95 + lift * 0.52 - 0.19 * Math.abs(angle)
    }
    rig.bones['leg' + s].rotation.set(-0.65, 0, s * 0.55)
    rig.bones['arm' + s].rotation.x = -0.8
  }
}
