import zones from '../../config/zones.json' with { type: 'json' }
import { dangerTier } from '../../shared/geography.js'
import { shoal } from './fishing.js'
import * as T from 'three'
import { Batch, beam, gold, wood } from './geometry.js'
import { conifer } from './wilderness.js'
import { random, trees } from '../../shared/world.js'
import cutting from '../../config/woodcutting.json' with { type: 'json' }
import bosses from '../../config/bosses.json' with { type: 'json' }
const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
const localMaterials = zones.map((z) => {
  const m = material.clone()
  m.color.set(z.tint)
  return m
})
const faded = material.clone()
faded.transparent = true
faded.opacity = 0.09
faded.depthWrite = false
faded.forceSinglePass = true
const templates = new Map()
function cedar() {
  const b = new Batch()
  b.tube(0, 0, 0, 0.043, 0.012, 0.94, 0x973b23, 9)
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4,
      y = 0.22 + i * 0.045,
      r = 0.208 - i * 0.009
    const x = r * Math.sin(a),
      z = r * Math.cos(a)
    b.beam([0, y, 0], [x, y + 0.063, z], 0.022, 0.028, 0x803520)
    b.tube(x * 0.82, y + 0.03, z * 0.82, r * 0.86, r * 0.38, 0.126, i % 2 ? 0x226749 : 0x3e8356, 8)
    b.tube(x * 0.82, y + 0.105, z * 0.82, r * 0.63, 0, 0.095, 0xdeeff1, 7)
  }
  b.tube(0, 0.84, 0, 0.109, 0, 0.19, 0x338363, 8)
  b.tube(0, 0.916, 0, 0.074, 0, 0.126, 0xeefaff, 8)
  return b.geometry()
}
function build(item) {
  const root = new T.Group(),
    base = new Batch(),
    crop = new Batch()
  if (item === 'log' || item === 'cedar') {
    const tree = new T.Mesh(item === 'log' ? conifer(true, 0) : cedar(), material)
    tree.scale.setScalar(item === 'log' ? 6.5 : 8)
    const trunk = new T.Group()
    trunk.name = 'trunk'
    trunk.position.y = 0.56
    trunk.add(tree)
    root.add(trunk)
    base.tube(0, -0.2, 0, 0.36, 0.29, 0.74, beam)
    base.tube(0, 0.54, 0, 0.29, 0.29, 0.04, 0xf5c580)
    base.tube(0, 0.58, 0, 0.19, 0.19, 0.01, wood)
    root.userData.height = 1.65
  } else if (item === 'copper' || item === 'ironore' || item === 'shard') {
    const ore = item === 'copper' ? 0xc56a32 : item === 'ironore' ? 0x8b93a4 : 0x7ad7ff
    base.tube(0, -0.08, 0, 0.72, 0.58, 0.42, 0x5a6270, 7)
    crop.gem(0.12, 0.42, 0.04, 0.22, 0.38, ore, 6)
    crop.gem(-0.18, 0.34, -0.1, 0.16, 0.3, ore, 5)
    crop.tube(0, 0.78, 0, 0.22, 0.22, 0.08, gold)
    root.userData.height = 1.15
  } else if (item === 'fish' || item === 'lakefish') {
    return shoal(item)
  } else {
    const rng = random(33)
    const herb = item === 'herb'
    const color = item === 'wheat' ? 0xffc42e : herb ? 0x7dce6a : 0x64bfff
    base.tube(0, -0.1, 0, 1.3, 1.14, 0.24, herb ? 0x3d5a32 : 0x70403a, 10, 0.83)
    for (let i = 0; i < (herb ? 18 : 42); i++) {
      const a = i * 2.4,
        r = Math.sqrt(rng()),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r * 0.8
      const h = (herb ? 0.38 : 0.68) + rng() * 0.45
      base.tube(x, 0.11, z, 0.035, 0.025, 0.16, 0xd78d3e, 4)
      crop.beam([x, 0.18, z], [x * 1.12, h, z], 0.042, 0.042, herb ? 0x4f8a3c : 0xe89d32)
      crop.gem(x * 1.12, h, z, 0.08, 0.32, color, 5)
      crop.gem(x * 1.12, h + 0.18, z, 0.055, 0.29, herb ? 0xd8ffb0 : 0xffe6a3, 4)
      crop.beam([x, 0.38, z], [x * 1.3, 0.72, z + 0.13], 0.07, 0.025, 0x97bb56)
    }
    root.userData.height = herb ? 1.15 : 1.55
  }
  const trunk = root.getObjectByName('trunk')
  if (!trunk) {
    const cropModel = crop.mesh(root, material)
    cropModel.name = 'stalks'
    cropModel.matrixAutoUpdate = false
  }
  base.mesh(root, material).name = 'base'
  return root
}
export function resource(item, fir) {
  if (!templates.has(item)) templates.set(item, build(item))
  const model = templates.get(item).clone()
  if (fir !== undefined) {
    const trunk = model.getObjectByName('trunk')
    const [x, z, size] = trees[fir]
    trunk.userData.tier = dangerTier(x, z)
    trunk.children[0].scale.setScalar(size)
    model.getObjectByName('base').scale.set(size / 7, 1, size / 7)
  }
  return model
}
const crown = new Batch()
crown.tube(0, 0, 0, 0.33, 0.36, 0.12, gold)
for (let i = 0; i < 7; i++) {
  const angle = (i * 2 * Math.PI) / 7
  crown.gem(Math.sin(angle) * 0.32, 0.08, Math.cos(angle) * 0.32, 0.09, 0.24, 0xffd24f)
}
const crownGeometry = crown.geometry()
const danger = new T.RingGeometry(bosses.shockwave.radius - 0.18, bosses.shockwave.radius, 64).rotateX(
  -Math.PI / 2,
)
const red = new T.MeshBasicMaterial({ color: 0xff3420, side: T.DoubleSide })
export function markBoss(obj) {
  obj.scale.multiplyScalar(bosses.scale)
  const badge = new T.Mesh(crownGeometry, material)
  badge.position.y = obj.userData.height + 0.13
  obj.add(badge)
  obj.userData.height = (obj.userData.height + 0.49) * bosses.scale
  const wave = new T.Mesh(danger, red)
  wave.position.y = 0.09
  wave.scale.setScalar(1 / bosses.scale)
  wave.visible = false
  obj.add(wave)
  obj.userData.wave = wave
}

// Fade foreground trees while the camera swings into position.
function behindTree(e, camera, focus) {
  const dx = camera.x - focus.x,
    dz = camera.z - focus.z
  const projection = ((e.x - focus.x) * dx + (e.z - focus.z) * dz) / (dx * dx + dz * dz || 1)
  if (projection <= 0) return false
  const t = Math.min(1, projection)
  const size = trees[e.fir][2]
  const h = focus.y + (camera.y - focus.y) * t - e.y
  if (h > size + 0.6 || h < size * 0.15) return false
  return Math.hypot(focus.x + dx * t - e.x, focus.z + dz * t - e.z) < size * 0.235
}
export function updateResource(e, dt, camera, focus) {
  const trunk = e.obj.getObjectByName('trunk')
  if (e.hp) e.shake = Math.max(0, (e.shake || 0) - dt)
  else e.fall = Math.min(1, (e.fall ?? 1) + dt / cutting.fall)
  if (!trunk) {
    const stalks = e.obj.getObjectByName('stalks')
    stalks.visible = !!e.hp || e.fall < 1
    if (!stalks.visible) return
    const yaw = (e.hp ? e.shakeYaw : e.fallYaw) || 0
    const bend = e.hp ? e.shake * Math.sin(e.shake * 15) : Math.sin(Math.PI * e.fall) * 0.65
    const dx = Math.cos(yaw) * bend,
      dz = -Math.sin(yaw) * bend
    const scale = e.hp ? 1 - Math.abs(bend) * 0.26 : (1 - e.fall) ** 2
    // Shear the entire batch sideways, keeping every stem rooted in its stubble.
    const root = 0.18
    stalks.matrix.set(1, dx, 0, -root * dx, 0, scale, 0, root * (1 - scale), 0, dz, 1, -root * dz, 0, 0, 0, 1)
    stalks.matrixWorldNeedsUpdate = true
    return
  }
  if (e.fir !== undefined) {
    e.faded = !!(e.hp && camera && behindTree(e, camera, focus))
    trunk.children[0].material = e.faded ? faded : localMaterials[trunk.userData.tier]
  }
  if (e.hp) {
    trunk.visible = true
    trunk.rotation.x = 0.14 * e.shake * Math.sin(e.shake * 24)
    trunk.scale.setScalar(1)
  } else {
    trunk.visible = e.fall < 1
    trunk.rotation.x = e.fall * e.fall * 1.52
    trunk.scale.setScalar(Math.min(1, (1 - e.fall) * 5))
  }
  // Fall along the cutting direction around the hinge at the top of the stump.
  e.obj.rotation.y = e.hp ? e.shakeYaw || 0 : e.fallYaw || 0
}

const chip = new T.BoxGeometry(0.06, 0.035, 0.14)
const timber = new T.MeshLambertMaterial({ color: 0xffb255 })
const spark = new T.MeshBasicMaterial({ color: 0xffec84 })
const spray = new T.MeshBasicMaterial({ color: 0xc3f7ff })
const grain = new T.OctahedronGeometry(0.06)
const wheat = new T.MeshLambertMaterial({ color: 0xffc42e })
const rye = new T.MeshLambertMaterial({ color: 0x64bfff })
export function harvestHit(node, msg, scene, effects) {
  if (!node?.obj.visible) return
  const fishing = msg.op === 'fishHit'
  const farm = msg.op === 'cropHit' || fishing
  const color = fishing ? spray : farm ? (node.item === 'wheat' ? wheat : rye) : timber
  node.shake = 0.5
  node.shakeYaw = msg.yaw
  for (let i = 0; i < (msg.perfect ? 13 : 7); i++) {
    const bit = new T.Mesh(farm ? grain : chip, msg.perfect && i % 2 ? spark : color)
    if (farm) bit.scale.set(0.7, 1.8, 0.7)
    scene.add(bit)
    const a = msg.yaw + (farm ? Math.PI / 2 : Math.PI) + (Math.random() - 0.5) * 3.1
    const origin = node.obj.position.clone()
    origin.x -= Math.sin(msg.yaw) * 0.28
    origin.z -= Math.cos(msg.yaw) * 0.28
    origin.y += fishing ? 0.15 : 0.95
    const speed = fishing ? 0.6 + Math.random() : 1 + Math.random() * 2,
      up = 1 + Math.random() * 2
    let age = 0
    effects.add((dt) => {
      age += dt
      bit.position.set(
        origin.x + Math.sin(a) * speed * age,
        origin.y + age * (up - 7 * age),
        origin.z + Math.cos(a) * speed * age,
      )
      bit.rotation.set(9 * age, a, age * 16)
      if (bit.position.y > node.y) return true
      scene.remove(bit)
    })
  }
}
