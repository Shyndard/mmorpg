import { plelanTerrain } from './world/plelan.js'
import { createSaucer } from './world/saucer.js'
import { buildActivities } from './world/activities.js'
import { provinces } from './world/provinces.js'
import { arena } from './world/arena.js'
import * as T from 'three'
import { profileKey } from './graphics.js'
import { height, houseAt, houseLocal, random } from '../shared/world.js'
import { Batch } from './world/geometry.js'
import { landmarks } from './world/landmarks.js'
import { village } from './world/village.js'
import { wilderness } from './world/wilderness.js'

function softSpot() {
  const data = new Uint8Array(64 * 64 * 4)
  for (let i = 0; i < 64; i++)
    for (let j = 0; j < 64; j++) {
      const a = 1 - Math.min(1, Math.hypot(i - 31.5, j - 31.5) / 32)
      data.set([255, 255, 255, Math.round(a * a * (3 - 2 * a) * 255)], (i * 64 + j) * 4)
    }
  const map = new T.DataTexture(data, 64, 64)
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return map
}
export function buildWorld(root) {
  const scene = new T.Group(),
    landscape = new T.Group()
  root.add(scene, landscape)
  landscape.visible = false
  const updatePlelan = plelanTerrain(
    landscape,
    new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }),
  )
  const saucer = createSaucer(landscape)
  const spot = softSpot()
  const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  const lit = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
  const shade = new T.MeshBasicMaterial({
    map: spot,
    color: 0x243c6c,
    transparent: true,
    opacity: 0.61,
    depthWrite: false,
  })
  const smokeMat = new T.SpriteMaterial({
    map: spot,
    color: 0xe9f3ff,
    opacity: 0.31,
    transparent: true,
    depthWrite: false,
  })
  const rng = random(1150),
    mist = [],
    lights = [],
    dots = [],
    flameData = [],
    tmp = new T.Object3D()
  const ctx = {
    scene,
    mat,
    lit,
    b: new Batch(),
    l: new Batch(),
    shadow(x, z, w, d) {
      dots.push([x, z, w, d])
    },
    smoke(x, y, z) {
      for (let i = 0; i < 5; i++) {
        const s = new T.Sprite(smokeMat)
        scene.add(s)
        mist.push([s, x, y, z, (rng() + i) * 0.196])
      }
    },
    flames(x, y, z, i) {
      flameData.push([x, y, z, i])
    },
    glow(x, y, z, size, color = 0xff922c) {
      const o = new T.Sprite(
        new T.SpriteMaterial({
          map: spot,
          color,
          blending: T.AdditiveBlending,
          transparent: true,
          opacity: 0.29,
          depthWrite: false,
        }),
      )
      o.position.set(x, y, z)
      o.scale.setScalar(size)
      lights.push(o)
      scene.add(o)
    },
  }
  const chunks = wilderness(ctx, mat, shade)
  village(ctx)
  const villageMesh = ctx.b.mesh(scene, mat),
    villageLights = ctx.l.mesh(scene, lit, false)
  const water = landmarks(ctx)
  const landmarksMesh = ctx.b.mesh(scene, mat),
    landmarkLights = ctx.l.mesh(scene, lit, false)
  const updateProvinces = provinces(ctx)
  const updateActivities = buildActivities(ctx)
  const shadows = new T.InstancedMesh(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), shade, dots.length)
  dots.forEach(([x, z, w, d], i) => {
    tmp.position.set(x, height(x, z) + 0.036, z)
    tmp.scale.set(w, 1, d)
    tmp.updateMatrix()
    shadows.setMatrixAt(i, tmp.matrix)
  })
  scene.add(shadows)
  const flames = new T.InstancedMesh(
    new T.ConeGeometry(0.31, 1, 5),
    new T.MeshBasicMaterial(),
    flameData.length,
  )
  flames.frustumCulled = false
  flameData.forEach((v, i) => flames.setColorAt(i, new T.Color([0xffce34, 0xff6532, 0xffff96][i % 3])))
  scene.add(flames)
  // Reuse a small fixed number of point lights, even in busy village squares.
  const nearby = Array.from({ length: 3 }, () => {
    const light = new T.PointLight(0xff9b43, 0, 6, 1.9)
    scene.add(light)
    return light
  })
  const updateArena = arena(scene, mat, ctx.lit)
  const pos = new T.Vector3()
  let prevX = Infinity,
    prevZ = Infinity,
    last = '',
    cut = -1
  const cutawayHouse = (group, index, camera, inside) => {
    const parts = group.userData.parts
    if (!parts) return
    const open = inside && camera
    parts.roof.visible = !open
    if (!open) {
      for (const name of ['left', 'right', 'back', 'front']) parts[name].visible = true
      return
    }
    // Same camera-side test as the guild interior: hide a wall once the eye is outside it.
    const { u, v } = houseLocal(camera.x, camera.z, index)
    parts.back.visible = v > -3.35 + 0.48
    parts.front.visible = v < 3.35 - 0.48
    parts.left.visible = u > -3.65 + 0.48
    parts.right.visible = u < 3.65 - 0.48
  }
  return {
    chunks: 0,
    replaceFir: ctx.replaceFir,
    houses: ctx.houses,
    update(x, z, t, dt, daylight, profile, camera, instance, room, records, world, watch) {
      scene.visible = world !== 'plelan'
      landscape.visible = !scene.visible
      if (landscape.visible) {
        this.chunks = updatePlelan(x, z, profile.far, t)
        saucer.update(dt, t, watch)
        return
      }
      const dist = Math.hypot(x, z),
        { far, lights: lightCount } = profile,
        underground = typeof instance === 'string' && instance.startsWith('abyss/'),
        key = profileKey(profile) + (underground ? '/cave' : '')
      ctx.clearCanopy(x, z, camera)
      updateArena(underground, t)
      updateActivities(x, z, t, dt, instance, records)
      updateProvinces(x, z, t, far, underground)
      const inside = houseAt(x, z)
      const visiting = !!instance && inside === ctx.guildRoom.index
      ctx.guildRoom.update(visiting, camera, room)
      ctx.houses?.forEach((group, i) => {
        group.visible = dist < far + 33 && !(visiting && i === inside)
      })
      if (cut >= 0 && (cut !== inside || visiting)) cutawayHouse(ctx.houses[cut], cut, camera, false)
      if (inside >= 0 && !visiting) cutawayHouse(ctx.houses[inside], inside, camera, true)
      cut = visiting ? -1 : inside
      if (Math.abs(x - prevX) + Math.abs(z - prevZ) > 1 || key !== last) {
        this.chunks = chunks(x, z, profile, underground)
        prevX = x
        prevZ = z
        last = key
        villageMesh.visible = villageLights.visible = dist < far + 33
        landmarksMesh.visible = landmarkLights.visible = dist < far + 270
        pos.set(x, height(x, z) + 1.4, z)
        if (lightCount)
          lights.sort((a, b) => a.position.distanceToSquared(pos) - b.position.distanceToSquared(pos))
      }
      water(t)
      for (let i = 0; i < nearby.length; i++) {
        const point = nearby[i]
        point.visible = i < lightCount
        if (!point.visible) continue
        const sprite = lights[i]
        point.position.copy(sprite.position)
        point.color.copy(sprite.material.color)
        const d = point.position.distanceTo(pos)
        point.intensity =
          (6 + 24 * (1 - daylight)) * Math.max(0, 1 - d / 17) * (1 + 0.057 * Math.sin(t * 7 + i))
      }
      for (const o of lights) {
        o.visible = o.position.distanceToSquared(pos) < 6400
        if (o.visible)
          o.material.opacity = 0.28 + (1 - daylight) * 0.49 + 0.03 * Math.sin(t * 5 + o.position.x)
      }
      for (const [s, u, h, v, f] of mist) {
        s.visible = (u - x) ** 2 + (v - z) ** 2 < 2000
        if (!s.visible) continue
        const a = (t * 0.187 + f) % 1
        s.position.set(u + a * a * 2 + a * 0.3 * Math.sin(a * 9 + t), h + a * 5, v + a * 0.48)
        s.scale.setScalar(0.52 + 1.67 * Math.sin(a * 3.13))
      }
      flameData.forEach(([u, h, v, i], index) => {
        const k = 0.74 + 0.28 * Math.sin(t * 6 + i) + 0.26 * Math.sin(t * 8 + i * 12)
        tmp.position.set(u, h + k * 0.45, v)
        tmp.scale.set(0.74, k, 0.88)
        tmp.rotation.z = Math.sin(t * 3 + i) * 0.32
        tmp.updateMatrix()
        flames.setMatrixAt(index, tmp.matrix)
      })
      flames.instanceMatrix.needsUpdate = true
    },
  }
}
