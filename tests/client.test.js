import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera, Scene, Vector3 } from 'three'
import gmLook from '../config/gm-look.json' with { type: 'json' }
import monsters from '../config/monsters.json' with { type: 'json' }
import { itemArt } from '../client/item-art.js'
import { items } from '../shared/items.js'
import { Controls } from '../client/control.js'
import { nearestMob } from '../client/targeting.js'
import { updateShoal } from '../client/world/fishing.js'
import { model, animate, updateAlienAura } from '../client/models.js'
import { mounts } from '../shared/mounts.js'
import { mountModel, ridingPose } from '../client/riding.js'
import cutting from '../config/woodcutting.json' with { type: 'json' }
import { resource, updateResource } from '../client/world/resources.js'
import { cameraBlocked, houses } from '../shared/world.js'
import { structures } from '../shared/geography.js'
import { Batch } from '../client/world/geometry.js'
import { castlePiece } from '../client/world/provinces.js'
import { buildWorld } from '../client/world.js'
import { createSaucer, keepOut } from '../client/world/saucer.js'
import { landscape } from '../shared/landscape.js'
import { clampProfile, presets } from '../client/graphics.js'

test('City and castle merlons stay within the footprint of each wall', () => {
  const walls = structures.filter((piece) => piece.type === 'wall')
  assert(walls.some(({ w, d }) => w > d) && walls.some(({ w, d }) => d > w))
  for (const wall of walls) {
    const batch = new Batch()
    castlePiece(batch, wall)
    const geometry = batch.geometry()
    const vertices = geometry.getAttribute('position')
    let topVertices = 0
    for (let i = 0; i < vertices.count; i++) {
      if (vertices.getY(i) <= wall.h) continue
      topVertices++
      assert(Math.abs(vertices.getX(i)) <= wall.w + 1e-5, 'Merlon overhang on X')
      assert(Math.abs(vertices.getZ(i)) <= wall.d + 1e-5, 'Merlon overhang on Z')
    }
    assert(topVertices > 0)
    geometry.dispose()
  }
})

test('All hero and monster rigs have independent joints and finite transforms', () => {
  const heroes = Array.from({ length: 12 }, (_, i) => ({
    kind: 'player',
    race: Math.floor(i / 4),
    job: i % 4,
    color: '#475da2',
  }))
  const mobs = monsters.map((_, type) => ({ kind: 'mob', type }))
  const pets = ['octopus', 'boss0', 'boss1', 'boss2', 'boss3', 'boss4', 'vesper'].map((type) => ({
    kind: 'pet',
    type,
  }))
  for (const e of [...heroes, ...mobs, ...pets, { kind: 'mob', type: 7, mega: true, dungeon: true }]) {
    const o = model(e)
    if (e.type === 'octopus') {
      const rig = o.userData.rig.bones
      for (let i = 0; i < 8; i++) assert.ok(rig['limb' + i])
      assert.ok(rig.liquid.children.some((mesh) => mesh.geometry?.type === 'CircleGeometry'))
      assert.ok(rig.bowl.children.some((mesh) => mesh.material?.transparent && mesh.material.opacity < 0.5))
      assert.ok(rig.bubble4)
    }
    assert.ok(o.userData.height > 0.5)
    assert.notEqual(o.userData.rig.bones.head, model(e).userData.rig.bones.head)
    for (const anim of [
      'idle',
      'walk',
      'run',
      'strafe',
      'jump',
      'fall',
      'attack',
      'cast',
      'hurt',
      'dead',
      'gather',
      'swim',
      'float',
    ]) {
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

test('All GM characters share the spirit model and animate independently of other players', () => {
  const other = model({ kind: 'player', gm: true })
  const sharedHead = other.userData.rig.bones.head.children[0].geometry
  for (let race = 0; race < 3; race++) {
    for (let job = 0; job < 4; job++) {
      const player = { kind: 'player', race, job, color: gmLook.cloth }
      const ordinary = model(player)
      const gm = { ...player, gm: true }
      const hero = model(gm)
      const { body, head, gmAura, insignia } = hero.userData.rig.bones
      assert.equal(head.children[0].geometry, sharedHead)
      assert.ok(insignia)
      assert.equal(ordinary.getObjectByName('insignia'), undefined)
      assert.notEqual(gmAura, other.userData.rig.bones.gmAura)
      assert.equal(model(player).getObjectByName('gmAura'), undefined)
      assert.equal(gmAura.children.length, gmLook.aura.count)
      assert.equal(gmAura.parent, hero)
      animate(hero, gm, 0, 0.04)
      const initialHeight = body.position.y
      const spark = gmAura.children[0]
      const start = spark.getWorldPosition(new Vector3())
      animate(hero, { ...gm, anim: 'run' }, 0.5, 0.04)
      const end = spark.getWorldPosition(new Vector3())
      assert.notEqual(body.position.y, initialHeight)
      assert.notEqual(start.x, end.x)
      assert.notEqual(start.y, end.y)
      animate(hero, { ...gm, anim: 'dead' }, 1, 0.04)
      assert.equal(gmAura.visible, false)
      animate(hero, { ...gm, mount: 0 }, 1, 0.04)
      assert.equal(gmAura.visible, true)
      assert.ok(gmAura.position.y > gmLook.aura.height)
    }
  }
})

test('GM form hides gear without changing the saved loadout or breaking tools and mounts', () => {
  const gear = Object.freeze({ head: 'steelhelm', chest: 'steelcuirass', weapon: 'steelblade' })
  const gm = { kind: 'player', race: 0, job: 0, color: '#475da2', gear, gm: true }
  const hero = model(gm)
  assert.equal(hero.getObjectByName('gear-steelblade'), undefined)
  assert.equal(hero.getObjectByName('gear-steelhelm'), undefined)
  assert.equal(hero.getObjectByName('gear-steelcuirass'), undefined)
  const { bones } = hero.userData.rig
  for (const [anim, tool] of [
    ['fish', 'pole'],
    ['chop', 'axe'],
    ['reap', 'sickle'],
  ]) {
    animate(hero, { ...gm, anim, toolSwing: 0.1 }, 1, 0.04)
    assert.ok(bones[tool].visible)
    hero.updateMatrixWorld()
    hero.traverse((child) => assert.ok(child.matrixWorld.elements.every(Number.isFinite)))
  }
  animate(hero, gm, 1, 0.04)
  ridingPose(hero, { ...gm, mount: 0 }, 1)
  assert.ok(hero.userData.rig.steed)
  ridingPose(hero, gm, 2)
  assert.equal(bones.body.position.y, hero.userData.rig.base)
  const preview = model(gm, { showAura: false })
  assert.equal(preview.getObjectByName('gmAura'), undefined)
  assert.equal(preview.userData.height, hero.userData.height)
  const ordinary = model({ ...gm, gmCape: false })
  assert.equal(ordinary.getObjectByName('gmAura'), undefined)
  assert.equal(ordinary.getObjectByName('insignia'), undefined)
  assert.equal(model({ ...gm, gm: false, gmCape: true }).getObjectByName('insignia'), undefined)
  assert.ok(ordinary.getObjectByName('gear-steelblade'))
  assert.ok(ordinary.getObjectByName('gear-steelhelm'))
  assert.ok(ordinary.getObjectByName('gear-steelcuirass'))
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

test('Entering a house hides the camera-side walls, then restores them on exit', () => {
  const world = buildWorld(new Scene())
  const materials = (group) => {
    const list = []
    group.traverse((obj) => {
      if (obj.material) list.push(obj.material)
    })
    return list
  }
  const inn = world.houses[0],
    forge = world.houses[1]
  const [hx, hz, q] = houses[0]
  assert.equal(q, 1)
  // Inn quarter-turn: local +z, the door, faces world +x.
  const frontCam = new Vector3(hx + 6, 3, hz)
  world.update(hx, hz, 0, 0.04, 1, presets[1], frontCam)
  assert.equal(inn.visible, true)
  assert.equal(forge.visible, true)
  assert.equal(inn.userData.parts.roof.visible, false)
  assert.equal(inn.userData.parts.front.visible, false)
  assert.equal(inn.userData.parts.back.visible, true)
  assert.equal(inn.userData.parts.shell.visible, true)
  assert.ok(materials(inn).every((material) => !material.transparent && material.opacity === 1))
  assert.equal(forge.userData.parts.roof.visible, true)
  assert.equal(forge.userData.parts.front.visible, true)
  const backCam = new Vector3(hx - 6, 3, hz)
  world.update(hx, hz, 0, 0.04, 1, presets[1], backCam)
  assert.equal(inn.userData.parts.back.visible, false)
  assert.equal(inn.userData.parts.front.visible, true)
  world.update(0, 10, 0, 0.04, 1, presets[1], backCam)
  assert.equal(inn.userData.parts.roof.visible, true)
  assert.equal(inn.userData.parts.front.visible, true)
  assert.equal(inn.userData.parts.back.visible, true)
  assert.equal(forge.userData.parts.roof.visible, true)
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

test('Custom graphics stay inside the configured bounds', () => {
  const profile = clampProfile({
    ratio: 9,
    far: 12,
    flakes: -4,
    lights: 8,
    treeDetail: 70,
    treeSilhouette: 20,
    shadows: 'yes',
    antialias: false,
  })
  assert.equal(profile.name, 'Personnalisé')
  assert.equal(profile.ratio, 2)
  assert.equal(profile.far, 60)
  assert.equal(profile.flakes, 0)
  assert.equal(profile.lights, 3)
  assert.equal(profile.treeDetail, 70)
  assert.equal(profile.treeSilhouette, 70)
  assert.equal(profile.shadows, presets[1].shadows)
  assert.equal(profile.antialias, false)
  assert.equal(clampProfile({ ratio: 1.126 }).ratio, 1.13)
  for (const preset of presets) {
    const copied = clampProfile(preset)
    for (const key of [
      'ratio',
      'far',
      'flakes',
      'shadows',
      'antialias',
      'lights',
      'treeDetail',
      'treeSilhouette',
    ])
      assert.equal(copied[key], preset[key])
  }
})

test('Tab always resolves to the closest living monster, independent of iteration order', () => {
  const player = { x: 0, z: 0 }
  const mob = { kind: 'mob', x: 2, z: 1, id: 'm2', hp: 30 }
  const list = [
    { ...mob, x: 0, kind: 'player' },
    { ...mob, x: 0, kind: 'guard' },
    { ...mob, x: 0, hp: 0 },
    { ...mob, x: 0, returning: true },
    { ...mob, x: 55 },
  ]
  assert.equal(nearestMob(player, list), null)
  list.push({ ...mob, id: 'm1', z: 9 }, mob)
  assert.equal(nearestMob(player, list), mob)
  assert.equal(nearestMob(player, list.reverse()), mob)
  assert.equal(nearestMob({ x: 0, z: 8 }, list).id, 'm1')
})

test('Fishing rods, flexible tips and line endpoints follow every hero rig', () => {
  for (let job = 0; job < 4; job++)
    for (let race = 0; race < 3; race++) {
      const p = { kind: 'player', job, race, color: '#4488cc', anim: 'fish', x: 0, z: 0 }
      p.obj = model(p)
      const b = p.obj.userData.rig.bones
      const node = { item: 'fish', x: 0, z: 4, hp: 1, cutter: 'a', obj: resource('fish'), shade: {} }
      node.obj.position.z = 4
      animate(p.obj, p, 1, 0.04)
      const before = b.lineTip.getWorldPosition(new Vector3())
      p.toolSwing = cutting.swing - cutting.impact
      animate(p.obj, p, 1.1, 0.04)
      assert(b.pole.visible && !b.sickle.visible && !b.axe.visible && !b['weapon-1'].visible)
      const tip = b.lineTip.getWorldPosition(new Vector3())
      assert(tip.y > before.y)
      updateShoal(node, new Map([['a', p]]), 1.1, 0.04)
      const line = node.obj.getObjectByName('line')
      assert(line.visible && line.localToWorld(new Vector3(0, 0.5, 0)).distanceTo(tip) < 0.001)
      animate(p.obj, { ...p, anim: 'idle' }, 2, 0.04)
      assert(!b.pole.visible && b['weapon-1'].visible)
    }
})

test('Equipping a complete suit changes only the intended player rig', () => {
  const hero = { kind: 'player', race: 0, job: 0, color: '#475da2' }
  const gear = {
    head: 'steelhelm',
    chest: 'steelcuirass',
    legs: 'steellegs',
    feet: 'steelboots',
    weapon: 'steelblade',
  }
  const original = model(hero).userData.rig.bones
  const worn = model({ ...hero, gear }).userData.rig.bones
  const other = model(hero).userData.rig.bones
  for (const [key, n] of Object.entries({ head: 1, body: 1, leg1: 2 })) {
    assert.equal(worn[key].children.length, original[key].children.length + n)
    assert.equal(other[key].children.length, original[key].children.length)
  }
  assert.equal(worn['weapon-1'].children[0].name, 'gear-steelblade')
})

test('Each catalog item has distinct, locally generated inventory art', () => {
  const icons = new Set()
  for (const id of Object.keys(items)) {
    const svg = decodeURIComponent(itemArt(id))
    assert(svg.startsWith('data:image/svg+xml;charset=utf-8,<svg'), id)
    assert(!/undefined|NaN|Infinity|<image|<script/.test(svg), id)
    assert(!icons.has(svg), id)
    icons.add(svg)
  }
})

test('Mount rigs switch independently and animate dragon wings without affecting previews', () => {
  const player = { kind: 'player', race: 0, job: 1, color: '#aa44cc', anim: 'run', gm: true, gmCape: true }
  const hero = model(player)
  animate(hero, player, 1, 0.1)
  for (const spec of mounts) {
    const preview = mountModel(spec.index)
    ridingPose(hero, { ...player, mount: spec.index }, 1)
    const steed = hero.userData.rig.steed
    assert.notEqual(steed, preview)
    assert.equal(steed.getObjectByName('saddle').geometry, preview.getObjectByName('saddle').geometry)
    steed.traverse((part) => {
      if (part.geometry) assert(part.geometry.attributes.position.array.every(Number.isFinite))
    })
    if (spec.gm) {
      const wing = steed.getObjectByName('wing1')
      const angle = wing.rotation.z
      ridingPose(hero, { ...player, anim: 'idle', mount: spec.index }, 2)
      assert.notEqual(wing.rotation.z, angle)
      assert.equal(Math.abs(preview.getObjectByName('wing1').rotation.z), 0)
    }
  }
  ridingPose(hero, player, 3)
  assert.equal(hero.userData.rig.steed, null)
})

test('An alien clearing gains a strange aura as the hero approaches', () => {
  const type = monsters.findIndex((spec) => spec.shape === 'alien')
  const alien = model({ kind: 'mob', type, hp: 10 })
  const aura = alien.userData.rig.bones.alienAura
  assert.ok(aura)
  assert.equal(model({ kind: 'mob', type: 0 }).userData.rig.bones.alienAura, undefined)
  updateAlienAura(aura, { anim: 'idle', hp: 10 }, 1, 40, 2.5)
  assert.equal(aura.visible, false)
  updateAlienAura(aura, { anim: 'idle', hp: 10 }, 1.4, 12, 0.4)
  assert.ok(aura.userData.presence > 0.1 && aura.userData.presence < 0.3)
  updateAlienAura(aura, { anim: 'idle', hp: 10 }, 1.8, 12, 2.5)
  assert.equal(aura.visible, true)
  assert.equal(aura.userData.presence, 1)
  const ring = aura.userData.bits.ring
  const opacity = ring.material.opacity
  const turn = ring.rotation.y
  updateAlienAura(aura, { anim: 'idle', hp: 10 }, 2.1, 12, 0.2)
  assert.ok(ring.material.opacity > 0.1)
  assert.notEqual(ring.rotation.y, turn)
  assert.ok(opacity > 0)
  updateAlienAura(aura, { anim: 'idle', hp: 10 }, 2.3, 40, 0.4)
  assert.ok(aura.userData.presence > 0.7 && aura.userData.presence < 1)
  updateAlienAura(aura, { anim: 'dead', hp: 0 }, 2.4, 8, 2.5)
  assert.equal(aura.visible, false)
})

test('The Plélan saucer hovers over alien clearings and flees nearby players', () => {
  const scene = new Scene()
  const saucer = createSaucer(scene)
  const visitors = landscape.visitors
  let hovered = false
  for (let i = 0; i < 2400 && !hovered; i++) {
    saucer.update(0.05, i * 0.05, [])
    hovered = saucer.hovering
  }
  assert.equal(hovered, true)
  assert.equal(saucer.beam.visible, true)
  const visited = new Set()
  for (let i = 0; i < 3600; i++) {
    saucer.update(0.05, i * 0.05, [])
    if (!saucer.hovering) continue
    const stop = visitors.find((visitor) => Math.hypot(visitor.x - saucer.x, visitor.z - saucer.z) < 8)
    if (stop) visited.add(stop)
  }
  assert.ok(visited.size >= 2)

  const center = new Scene()
  const local = createSaucer(center)
  let inside = 0,
    outsideHover = false
  const limit = 1920 / 6
  for (let i = 0; i < 12000; i++) {
    local.update(0.05, i * 0.05, [])
    if (Math.max(Math.abs(local.x), Math.abs(local.z)) <= limit) inside++
    if (local.hovering && Math.max(Math.abs(local.x), Math.abs(local.z)) > limit) outsideHover = true
  }
  assert.ok(inside / 12000 > 0.62)
  assert.equal(outsideHover, true)
  local.dispose()

  const occupied =
    visitors.find((visitor) => Math.hypot(visitor.x - saucer.x, visitor.z - saucer.z) > keepOut + 20) ?? visitors[0]
  const guard = { kind: 'player', world: 'plelan', x: occupied.x, z: occupied.z }
  let skipped = true
  for (let i = 0; i < 4800; i++) {
    saucer.update(0.05, i * 0.05, [guard])
    assert.ok(Math.hypot(saucer.x - guard.x, saucer.z - guard.z) >= keepOut - 0.01)
    if (saucer.hovering && Math.hypot(saucer.x - occupied.x, saucer.z - occupied.z) < 8) skipped = false
  }
  assert.equal(skipped, true)

  const cruise = saucer.speed
  const hunter = { kind: 'player', world: 'plelan', x: saucer.x + 24, z: saucer.z }
  const before = Math.hypot(saucer.x - hunter.x, saucer.z - hunter.z)
  saucer.update(0.2, 12, [hunter])
  assert.equal(saucer.fleeing, true)
  assert.ok(saucer.speed > cruise)
  assert.ok(Math.hypot(saucer.x - hunter.x, saucer.z - hunter.z) > before)
  saucer.dispose()
})

test('Saucer brakes at clearings and escapes a teleport without jumping a frame', async () => {
  const { default: map } = await import('../config/plelan.json', { with: { type: 'json' } })
  const { cruise, fleeSpeed, clearance } = map.saucer
  for (const rate of [30, 60, 120]) {
    const craft = createSaucer(new Scene())
    const dt = 1 / rate
    let time = 0, arrivals = 0
    function step(players, limit) {
      const { x, z, hovering } = craft
      time += dt
      craft.update(dt, time, players)
      assert.ok(Math.hypot(x - craft.x, z - craft.z) <= limit * dt + 1e-8)
      if (!hovering && craft.hovering) arrivals++
    }
    while (time < 100) step([], cruise)
    assert.ok(arrivals >= 6)
    while (!craft.hovering && time < 130) step([], cruise)
    assert.ok(craft.hovering)
    const hunter = { kind: 'player', world: 'plelan', x: craft.x + 1, z: craft.z }
    step([hunter], fleeSpeed)
    assert.ok(craft.fleeing && !craft.beam.visible)
    for (let i = 0; i < rate * 2; i++) step([hunter], fleeSpeed)
    assert.ok(!craft.fleeing)
    assert.ok(Math.hypot(hunter.x - craft.x, hunter.z - craft.z) >= clearance)
    craft.dispose()
  }
})
