import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import { Controls } from '../client/control.js'
import { model, animate } from '../client/models.js'
import cutting from '../config/woodcutting.json' with { type: 'json' }
import { resource, updateResource } from '../client/world/resources.js'
import { cameraBlocked } from '../shared/world.js'
import { buildWorld } from '../client/world.js'
import { touchLayout } from '../client/mobile.js'

test('All hero and monster rigs have independent joints and finite transforms', () => {
  const heroes = Array.from({ length: 12 }, (_, i) => ({
    kind: 'player',
    race: Math.floor(i / 4),
    job: i % 4,
    color: '#475da2',
  }))
  const mobs = Array.from({ length: 7 }, (_, type) => ({ kind: 'mob', type }))
  const pets = ['octopus', 'boss0', 'boss1', 'boss2', 'boss3', 'boss4', 'vesper'].map((type) => ({
    kind: 'pet',
    type,
  }))
  for (const e of [...heroes, ...mobs, ...pets]) {
    const o = model(e)
    assert.ok(o.userData.height > 0.5)
    assert.notEqual(o.userData.rig.bones.head, model(e).userData.rig.bones.head)
    for (const anim of ['idle', 'walk', 'run', 'strafe', 'jump', 'fall', 'attack', 'cast', 'hurt', 'dead']) {
      for (let frame = 0; frame < 20; frame++) animate(o, { ...e, anim, skill: 2 }, frame / 30, 1 / 30)
      o.updateMatrixWorld()
      o.traverse((child) => assert.ok(child.matrixWorld.elements.every(Number.isFinite)))
    }
  }
  const mage = model({ kind: 'player', race: 0, job: 1, color: '#475da2' })
  const priest = model({ kind: 'player', race: 0, job: 3, color: '#475da2' })
  assert.ok(priest.userData.height > 1.5)
  assert.ok(mage.userData.height > priest.userData.height)
})

test('Camera zoom, full rotation, fountain collision and recovery', () => {
  const camera = new PerspectiveCamera()
  const ctrl = Object.create(Controls.prototype)
  ctrl.keys = new Set()
  ctrl.camera = camera
  ctrl.reset()
  const p = new Vector3(0, 0, 4)
  ctrl.az = 0
  ctrl.pitch = 0
  ctrl.update(p, 0.1, 2.2)
  assert.ok(ctrl.arm < 2)
  assert.equal(cameraBlocked(camera.position.x, camera.position.y, camera.position.z), false)
  ctrl.az = Math.PI
  ctrl.zoom = 12
  for (let i = 0; i < 60; i++) ctrl.update(p, 1 / 60, 2.2)
  assert.ok(Math.abs(camera.position.z - 16) < 0.01)
  ctrl.keys.add('z')
  assert.ok(ctrl.input().z < -0.99)
  ctrl.az = Math.PI * 2
  assert.ok(ctrl.input().z > 0.99)
  ctrl.keys.add('d')
  assert.ok(Math.hypot(ctrl.input().x, ctrl.input().z) <= 1)
  ctrl.stop()
  assert.equal(Math.hypot(ctrl.input().x, ctrl.input().z), 0)
})

test('All heroes sweep a sickle and restore their weapons after reaping', () => {
  for (let race = 0; race < 3; race++)
    for (let job = 0; job < 4; job++) {
      const hero = { kind: 'player', race, job, color: '#647bea' }
      const rig = model(hero)
      const { bones } = rig.userData.rig
      const reap = (toolSwing) => animate(rig, { ...hero, anim: 'reap', toolSwing }, 0, 0.04)
      for (let i = 0; i < 10; i++) reap(0)
      const start = bones['arm-1'].rotation.z
      reap(cutting.swing - cutting.impact)
      assert(bones['arm-1'].rotation.z > start + 0.9)
      assert(
        bones.sickle.visible && !bones.axe.visible && !bones['weapon-1'].visible && !bones.weapon1?.visible,
      )
      rig.updateMatrixWorld()
      rig.traverse((part) => assert(part.matrixWorld.elements.every(Number.isFinite)))
      animate(rig, hero, 0.5, 0.04)
      assert(!bones.sickle.visible && bones['weapon-1'].visible)
      if (job === 2) assert(bones.weapon1.visible)
    }
})

test('Harvested stalks bend at the base, leave stubble and recover on regrowth', () => {
  for (const item of ['wheat', 'rye']) {
    const e = { obj: resource(item), hp: 1, shake: 0.5, shakeYaw: 0.3 }
    const stalks = e.obj.getObjectByName('stalks')
    updateResource(e, 0.04)
    const base = new Vector3(0, 0.18, 0)
    assert(base.clone().applyMatrix4(stalks.matrix).distanceTo(base) < 1e-6)
    assert(new Vector3(0, 1, 0).applyMatrix4(stalks.matrix).x !== 0)
    Object.assign(e, { hp: 0, fall: 0, fallYaw: 0.3 })
    updateResource(e, cutting.fall / 2)
    assert(stalks.visible && stalks.matrix.elements[5] < 0.5)
    updateResource(e, cutting.fall)
    assert(!stalks.visible && e.obj.getObjectByName('base').visible)
    e.hp = 1
    updateResource(e, 0.5)
    assert(stalks.visible && stalks.matrix.equals(resource(item).getObjectByName('stalks').matrix))
  }
})

test('Desktop Firefox on Windows keeps the keyboard interface', () => {
  assert.equal(
    touchLayout({
      fine: false,
      hover: false,
      coarse: true,
      touchPoints: 10,
      ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0',
      platform: 'Win32',
    }),
    false,
  )
  assert.equal(
    touchLayout({
      fine: true,
      hover: true,
      coarse: true,
      touchPoints: 10,
      ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/146.0.0.0 Safari/537.36',
      platform: 'Win32',
    }),
    false,
  )
  assert.equal(
    touchLayout({
      fine: false,
      hover: false,
      coarse: true,
      touchPoints: 5,
      ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148',
      platform: 'iPhone',
    }),
    true,
  )
  assert.equal(
    touchLayout({
      fine: false,
      hover: false,
      coarse: true,
      touchPoints: 5,
      ua: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile Safari/537.36',
      platform: 'Linux armv8l',
    }),
    true,
  )
})

test('Entering a house fades only that house, then restores it on exit', () => {
  const world = buildWorld(new Scene())
  const materials = (group) => {
    const list = []
    group.traverse((obj) => {
      if (obj.material) list.push(obj.material)
    })
    return list
  }
  world.update(-10, -8, 0, 0.04, 1, 1)
  const inn = world.houses[0],
    forge = world.houses[1]
  assert.equal(inn.visible, true)
  assert.equal(forge.visible, true)
  assert.ok(materials(inn).every((material) => material.transparent && material.opacity === 0.32))
  assert.ok(materials(forge).every((material) => !material.transparent && material.opacity === 1))
  world.update(0, 10, 0, 0.04, 1, 1)
  assert.ok(materials(inn).every((material) => !material.transparent && material.opacity === 1))
  assert.ok(materials(forge).every((material) => !material.transparent && material.opacity === 1))
})

test('A foreground fir fades for the camera, then returns to full visibility', () => {
  const e = { obj: resource('log', 0), hp: 1, fir: 0, x: 0, y: 0, z: 2 }
  const camera = new Vector3(0, 3, 4),
    focus = new Vector3(0, 1.5, 0)
  updateResource(e, 0.04, camera, focus)
  assert(e.faded)
  camera.z = -4
  updateResource(e, 0.04, camera, focus)
  assert(!e.faded)
})

test('Woodcutting animates the axe for all nine heroes and leaves the stump after the fall', () => {
  for (let race = 0; race < 3; race++)
    for (let job = 0; job < 4; job++) {
      const hero = { kind: 'player', race, job, color: '#647bea' }
      const rig = model(hero)
      const { bones } = rig.userData.rig
      const swing = (remaining) => animate(rig, { ...hero, anim: 'chop', toolSwing: remaining }, 0, 0.04)
      for (let i = 0; i < 10; i++) swing(0)
      const raised = bones['arm-1'].rotation.x
      swing(cutting.swing - cutting.impact)
      assert(bones['arm-1'].rotation.x > raised + 1)
      assert(bones.axe.visible && !bones['weapon-1'].visible && !bones.weapon1?.visible)
      animate(rig, hero, 0.5, 0.04)
      assert(!bones.axe.visible && bones['weapon-1'].visible)
      rig.updateMatrixWorld()
      rig.traverse((part) => assert(part.matrixWorld.elements.every(Number.isFinite)))
    }
  for (const item of ['log', 'cedar']) {
    const e = { obj: resource(item), hp: 0, fall: 0, fallYaw: 1 }
    const trunk = e.obj.getObjectByName('trunk')
    updateResource(e, cutting.fall / 2)
    assert(trunk.visible && trunk.rotation.x > 0)
    updateResource(e, cutting.fall)
    assert(!trunk.visible && e.obj.getObjectByName('base').visible)
    e.hp = 1
    updateResource(e, 0.04)
    assert(trunk.visible && trunk.scale.x === 1 && trunk.rotation.x === 0)
  }
})
