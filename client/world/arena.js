import * as T from 'three'
import { Batch } from './geometry.js'
import raid from '../../config/raid.json' with { type: 'json' }

// Both encounters use the same level ground. Only dungeon occupants see the grotto.
export function arena(scene, mat, lit) {
  const cave = new T.Group()
  cave.position.set(raid.x, 0, raid.z)
  scene.add(cave)
  const rock = new Batch(),
    light = new Batch()
  const r = raid.radius
  const dais = new T.Group()
  dais.position.copy(cave.position)
  scene.add(dais)
  const floor = new Batch()
  for (let n = 0; n < 72; n++) {
    const a = (n * Math.PI) / 36
    const point = (angle, d) => [Math.sin(angle) * d, 0.046, Math.cos(angle) * d]
    for (const d of [9, r - 1, r]) floor.beam(point(a, d), point(a + 0.084, d), 0.13, 0.03, 0x53789c)
    if (n % 6) continue
    const [x, , z] = point(a + 0.26, r + 1)
    floor.gem(x, 4, z, 0.86, 5, 0x466395)
    floor.gem(x, 7.65, z, 0.34, 1.64, 0x73ecff)
    floor.beam(point(a, 9), point(a + Math.PI / 6, 9), 0.26, 0.03, 0xffcb69)
  }
  floor.mesh(dais, lit, false)
  const wall = r + 8
  rock.tube(0, -0.8, 0, wall + 3, wall + 3, 0.83, 0x243b59, 80)
  for (let i = 0; i < 48; i++) {
    const a = (i * Math.PI) / 24,
      x = Math.sin(a),
      z = Math.cos(a)
    const h = 14 + 5 * Math.sin(i * 3.7)
    rock.tube(x * (wall + 4), 0, z * (wall + 4), 4.3, 4.8, h, i % 2 ? 0x2d3054 : 0x393d68, 7)
    rock.tube(x * (wall + 3), h - 2, z * (wall + 3), 5, 7, 17, 0x242749, 6, 1, -x * 6)
    if (i % 2 === 0) {
      light.gem(x * wall, 2, z * wall, 0.81, 4 + Math.sin(i), i % 4 ? 0x38bcca : 0x936ffc)
      light.gem(x * 28, 0.05, z * 28, 0.34, 0.02, 0x6799ba)
    }
    for (const rad of [7, 12, 30]) {
      const next = a + Math.PI / 24
      light.beam(
        [x * rad, 0.046, z * rad],
        [Math.sin(next) * rad, 0.046, Math.cos(next) * rad],
        0.075,
        0.012,
        0x45889b,
      )
    }
  }
  rock.tube(0, 22, 0, wall + 7, wall + 6, 3, 0x141d3d, 48)
  rock.mesh(cave, mat)
  light.mesh(cave, lit, false)
  const exit = new T.Mesh(
    new T.RingGeometry(1.75, 2, 48).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: 0x59ffcd }),
  )
  exit.position.set(raid.dungeon.exit.x - raid.x, 0.09, raid.dungeon.exit.z - raid.z)
  cave.add(exit)
  const portal = new T.Mesh(
    new T.TorusGeometry(1.43, 0.095, 6, 36),
    new T.MeshBasicMaterial({ color: 0x68f9ff }),
  )
  portal.position.set(raid.dungeon.door.x, 1.58, raid.dungeon.door.z)
  scene.add(portal)
  return (inside, t) => {
    cave.visible = inside
    dais.visible = !inside
    portal.visible = !inside
    portal.scale.setScalar(1 + 0.045 * Math.sin(t * 3))
    exit.scale.setScalar(1 + 0.05 * Math.sin(t * 4))
  }
}

const shapes = new Map()
function warningShape(key) {
  if (!shapes.has(key)) {
    const spec = raid.attacks[key],
      arc = spec.arc || 2 * Math.PI
    shapes.set(
      key,
      new T.RingGeometry(spec.inner || 0, spec.radius, 64, 1, -Math.PI / 2 - arc / 2, arc).rotateX(
        -Math.PI / 2,
      ),
    )
  }
  return shapes.get(key)
}

// Reuse the marks during the whole fight, including multi-target showers.
export function warnings(scene) {
  const pool = []
  return (all, t) => {
    let used = 0
    for (const e of all.values()) {
      if (!e.mega || !e.pattern) continue
      const { key, marks, left, duration } = e.pattern
      for (const mark of marks) {
        const shape = warningShape(key)
        if (!pool[used]) {
          const mesh = new T.Mesh(
            shape,
            new T.MeshBasicMaterial({ transparent: true, side: T.DoubleSide, depthWrite: false }),
          )
          scene.add(mesh)
          pool.push(mesh)
        }
        const mesh = pool[used++]
        mesh.visible = true
        mesh.geometry = shape
        mesh.position.set(mark.x, e.y + 0.108, mark.z)
        mesh.rotation.y = mark.yaw || 0
        mesh.material.color.set(key === 'brood' ? 0xc142ff : 0xff3120)
        mesh.material.opacity = 0.28 + 0.38 * (1 - left / duration) + 0.08 * Math.sin(t * 10)
      }
    }
    for (; used < pool.length; used++) pool[used].visible = false
  }
}

export function impact(scene, e, m, effects) {
  const burst = new T.Group()
  scene.add(burst)
  const material = new T.MeshBasicMaterial({
    color: e.dungeon ? 0x8bfbff : 0xffb032,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const arc = raid.attacks[m.key]?.arc || Math.PI * 2
  const wave = new T.RingGeometry(0.87, 1, 48, 1, -Math.PI / 2 - arc / 2, arc).rotateX(-Math.PI / 2)
  const spike = new T.OctahedronGeometry(1)
  const radius = raid.attacks[m.key]?.radius || 15
  const rings = []
  for (const point of m.marks || [e]) {
    const crown = new T.Group()
    crown.position.set(point.x, e.y + 0.14, point.z)
    crown.rotation.y = point.yaw || 0
    burst.add(crown)
    const circle = new T.Mesh(wave, material)
    crown.add(circle)
    rings.push(circle)
    for (let i = 0; i < 7; i++) {
      const a = arc * ((i + 0.5) / 7 - 0.5)
      const plume = new T.Mesh(spike, material)
      plume.position.set(Math.sin(a) * radius * 0.76, 0, Math.cos(a) * radius * 0.76)
      plume.scale.set(0.18, 1.2 + (i % 3), 0.18)
      plume.rotation.x = 0.24
      crown.add(plume)
    }
  }
  let elapsed = 0
  effects.add((dt) => {
    const f = Math.min(1, (elapsed += dt) / 0.74)
    const start = (raid.attacks[m.key]?.inner || 0) / 0.87
    for (const ring of rings) ring.scale.setScalar(start + (radius - start) * f)
    for (const crown of burst.children) crown.scale.y = Math.sin(Math.PI * f)
    material.opacity = 0.95 * (1 - f)
    if (f < 1) return true
    scene.remove(burst)
    wave.dispose()
    spike.dispose()
    material.dispose()
  })
}
