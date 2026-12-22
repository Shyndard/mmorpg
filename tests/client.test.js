import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Vector3 } from 'three'
import { Controls } from '../client/control.js'
import { model, animate } from '../client/models.js'
import { cameraBlocked } from '../shared/world.js'

test('All hero and monster rigs have independent joints and finite transforms', () => {
  const heroes = Array.from({ length: 9 }, (_, i) => ({
    kind: 'player',
    race: Math.floor(i / 3),
    job: i % 3,
    color: '#475da2',
  }))
  const mobs = Array.from({ length: 5 }, (_, type) => ({ kind: 'mob', type }))
  for (const e of [...heroes, ...mobs]) {
    const o = model(e)
    assert.ok(o.userData.height > 0.5)
    assert.notEqual(o.userData.rig.bones.head, model(e).userData.rig.bones.head)
    for (const anim of ['idle', 'walk', 'run', 'strafe', 'jump', 'fall', 'attack', 'cast', 'hurt', 'dead']) {
      for (let frame = 0; frame < 20; frame++) animate(o, { ...e, anim, skill: 2 }, frame / 30, 1 / 30)
      o.updateMatrixWorld()
      o.traverse((child) => assert.ok(child.matrixWorld.elements.every(Number.isFinite)))
    }
  }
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
