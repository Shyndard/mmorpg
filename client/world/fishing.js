import * as T from 'three'
import { Batch, gold } from './geometry.js'
import rules from '../../config/woodcutting.json' with { type: 'json' }

const paint = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
const foam = new T.MeshBasicMaterial({ color: 0xb9f9ff, transparent: true, opacity: 0.72, depthWrite: false })
const circle = new T.RingGeometry(0.94, 1, 44).rotateX(-Math.PI / 2)
const filament = new T.CylinderGeometry(0.008, 0.008, 1, 5)
const thread = new T.MeshBasicMaterial({ color: 0xfff8cf })
const up = new T.Vector3(0, 1, 0),
  tip = new T.Vector3(),
  delta = new T.Vector3()
const tau = Math.PI * 2

function trout(lake) {
  const b = new Batch()
  const back = lake ? 0x126455 : 0x16568a,
    side = lake ? 0xff9358 : 0x68d6fa
  for (const sign of [-1, 1]) {
    const nose = [0, 0, 0.38],
      tail = [0, 0, -0.36],
      flank = [sign * 0.12, 0, 0.05]
    for (const [end, z] of [
      [nose, 0.12],
      [tail, -0.14],
    ]) {
      b.tri(end, flank, [0, 0.14, 0], side, side, back)
      b.tri(end, flank, [0, -0.12, 0], side, 0xdcf8ff, 0xfff8df)
      b.tri(tail, [0, sign * 0.16, -0.54], [0, 0, -0.47], back)
      b.tri([0, 0.1, z], [0, 0.22, -0.14], [0, 0.12, -0.1], back)
    }
    b.tri(flank, [sign * 0.21, -0.05, -0.1], [sign * 0.08, -0.05, -0.02], gold)
    b.gem(sign * 0.069, 0.024, 0.21, 0.027, 0.048, 0x0d293c, 6)
    for (let i = 0; i < 5; i++) b.gem(sign * (0.092 - i * 0.012), 0.038, -i * 0.044, 0.019, 0.024, gold, 5)
  }
  return new T.Mesh(b.geometry(), paint)
}

export function shoal(item) {
  const group = new T.Group()
  group.userData.height = 0.82
  const fish = trout(item === 'lakefish')
  for (let i = 0; i < 3; i++) {
    const swimmer = fish.clone()
    swimmer.name = 'fish' + i
    swimmer.scale.setScalar(1 - i * 0.14)
    group.add(swimmer)
    const ring = new T.Mesh(circle, foam)
    ring.name = 'foam' + i
    group.add(ring)
  }
  const b = new Batch()
  b.tube(0, -0.13, 0, 0.028, 0.094, 0.13, 0xfff1cc)
  b.tube(0, 0, 0, 0.094, 0.062, 0.096, 0xff371d)
  b.tube(0, 0.096, 0, 0.021, 0.012, 0.15, 0xffed96)
  b.gem(0, 0.23, 0, 0.039, 0.075, 0xff4a21)
  b.mesh(group, paint).name = 'float'
  const line = new T.Mesh(filament, thread)
  line.name = 'line'
  group.add(line)
  return group
}

export function updateShoal(node, all, time, dt) {
  const { obj } = node
  if (node.hp) node.angler = node.cutter
  else node.fall = Math.min(1, (node.fall ?? 1) + dt / rules.fall)
  const fisher = all.get(node.angler)
  const fishing = !!node.hp && fisher?.anim === 'fish'
  const landing = !node.hp && node.fall < 1 && fisher?.anim === 'landFish'
  obj.visible = !!(node.hp || landing)
  node.shade.visible = false
  if (!obj.visible) return
  const float = obj.getObjectByName('float'),
    line = obj.getObjectByName('line')
  float.visible = fishing
  line.visible = fishing || landing
  const bite = fishing && fisher.bite != null ? Math.max(0, 1 - Math.abs(fisher.bite) / rules.window) : 0
  if (landing) {
    const t = node.fall
    float.position.set(
      (fisher.x - node.x) * t,
      0.13 + t + Math.sin(Math.PI * t) * 1.6,
      (fisher.z - node.z) * t,
    )
  }
  if (fishing || landing) {
    const end = fisher.obj.userData.rig.bones.lineTip
    end.getWorldPosition(tip)
    obj.worldToLocal(tip)
    if (fishing) {
      const cast =
        fisher.castLine == null
          ? 1
          : T.MathUtils.clamp((fisher.castLine / rules.castTime - 0.31) / 0.69, 0, 1)
      float.position.set(0, 0.13 + 0.026 * Math.sin(time * 5) - bite * 0.14, 0).lerp(tip, 1 - cast)
      float.position.y += 0.62 * Math.sin(Math.PI * cast)
      float.rotation.z = Math.sin(time * 9) * (0.12 + bite * 0.63)
    }
    delta.subVectors(tip, float.position)
    line.position.lerpVectors(tip, float.position, 0.5)
    line.scale.y = delta.length()
    line.quaternion.setFromUnitVectors(up, delta.normalize())
  }
  for (let i = 0; i < 3; i++) {
    const fish = obj.getObjectByName('fish' + i)
    const a = time * 1.6 + (i * tau) / 3 + node.x
    const radius = (0.63 + i * 0.11) * (1 - 0.64 * bite)
    fish.position.set(Math.cos(a) * radius, 0.085 + Math.sin(a * 3) * 0.064, Math.sin(a) * radius)
    fish.rotation.set(0.16 * Math.sin(a * 3), -a + 0.19 * Math.sin(10 * time + i), 0.13)
    fish.visible = node.hp || i === 0
    if (landing && i === 0) {
      const t = node.fall
      fish.position.copy(float.position)
      fish.rotation.set(t * 9, fisher.yaw + Math.PI, Math.sin(t * 23))
    }
    const ring = obj.getObjectByName('foam' + i)
    const phase = (time * 0.66 + i / 3) % 1
    ring.position.set(0, 0.109 + i * 0.006, 0)
    ring.scale.setScalar(0.18 + phase * (0.9 + 0.39 * bite))
    ring.visible = phase < 0.86
  }
}
