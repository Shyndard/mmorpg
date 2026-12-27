import * as T from 'three'
import mounts from '../config/mounts.json' with { type: 'json' }
import { Batch } from './world/geometry.js'

const templates = new Map()
const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
const gold = 0xf5bd55,
  dark = 0x291e27,
  white = 0xffeed4
function build(spec) {
  const root = new T.Group()
  const coat = new T.Color(spec.coat),
    mane = new T.Color(spec.mane),
    cloth = new T.Color(spec.cloth)
  const b = new Batch()
  b.tube(0, 0.66, 0, 0.24, 0.41, 0.29, coat, 10, 2.1)
  b.tube(0, 0.95, 0, 0.41, 0.31, 0.32, coat, 10, 2.1)
  b.tube(0, 0.94, 0, 0.43, 0.365, 0.36, cloth, 10, 1.46)
  b.tube(0, 0.94, 0, 0.44, 0.44, 0.044, gold, 10, 1.46)
  b.box(0, 1.31, 0, 0.66, 0.13, 0.65, dark)
  b.beam([0, 1, 0.54], [0, 1.73, 0.91], 0.48, 0.46, coat)
  b.beam([0, 1.25, 0.39], [0, 1.9, 0.78], 0.23, 0.25, mane)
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
      part.position.set(s * 0.23, 0.95, f * 0.52)
      part.name = 'hoof' + s + '/' + f
    }
    b.gem(s * 0.15, 0.1, 0, 0.089, 0.29, coat, 5)
    b.box(s * 0.229, 0.01, 0.095, 0.061, 0.092, 0.094, dark)
    b.box(s * 0.26, 0.03, 0.105, 0.02, 0.031, 0.033, white)
    b.beam([s * 0.22, -0.14, 0.18], [s * 0.27, -0.36, -0.49], 0.032, 0.036, dark)
    if (spec.antlers) {
      b.beam([s * 0.14, 0.13, 0], [s * 0.48, 0.6, -0.14], 0.065, 0.08, gold)
      for (let i = 0; i < 3; i++)
        b.gem(s * (0.29 + i * 0.095), 0.29 + i * 0.116, -0.07 - i * 0.03, 0.044, 0.27, white)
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
    if (!templates.has(e.mount)) templates.set(e.mount, build(mounts[e.mount]))
    rig.steed = templates.get(e.mount).clone()
    rig.mount = e.mount
    rig.steed.scale.set(1 / group.scale.x, 1 / group.scale.y, 1)
    group.add(rig.steed)
  }
  const moving = ['walk', 'run', 'strafe'].includes(e.anim)
  const phase = rig.phase,
    strength = moving ? 0.65 : 0
  const lift = moving ? 0.075 * (1 + Math.cos(phase * 2)) : 0.012 * Math.sin(2 * t)
  const horse = rig.steed
  horse.getObjectByName('saddle').position.y = lift
  horse.getObjectByName('bridle').rotation.x = 0.12 + lift * 0.8
  horse.getObjectByName('tail').rotation.z = 0.22 * Math.sin(4 * t)
  rig.bones.body.position.y = (1.44 + lift) / group.scale.y
  rig.bones.body.rotation.set(moving ? 0.16 : 0, 0, 0.026 * Math.sin(phase))
  for (const s of [-1, 1]) {
    for (const f of [-1, 1]) {
      const foot = horse.getObjectByName('hoof' + s + '/' + f)
      const angle = Math.sin(phase + s * 0.32) * f * strength
      foot.rotation.x = angle
      foot.position.y = 0.95 + lift * 0.52 - 0.19 * Math.abs(angle)
    }
    rig.bones['leg' + s].rotation.set(-0.65, 0, s * 0.55)
    rig.bones['arm' + s].rotation.x = -0.8
  }
}
