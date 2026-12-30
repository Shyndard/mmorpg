import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Simulation } from '../server/sim.js'
import { packetGroup } from '../server/packets.js'
import { snapshot, applySave, readSave } from '../server/save.js'
import { distance, game } from '../server/data.js'
import { enemy, hit } from '../server/combat.js'
import { height, flightHeight, move, blocked, water, zone, atDungeonDoor, places } from '../shared/world.js'
import { entityStream } from '../shared/stream.js'
import map from '../config/plelan.json' with { type: 'json' }

function login(sim, name, gm = true) {
  const messages = [],
    decode = entityStream(),
    entities = new Map()
  const client = sim.connect(
    (msg) => {
      const packet = decode(structuredClone(msg))
      messages.push(packet)
      if (packet.op === 'state') {
        for (const id of packet.remove) entities.delete(id)
        for (const e of packet.entities) entities.set(e.id, e)
      }
    },
    false,
    undefined,
    name,
    gm ? ['game-master'] : [],
  )
  const send = (msg) => sim.receive(client, msg)
  send({ op: 'join', name, job: 0, race: 0, color: '#334455', delta: true, stream: 2, transactions: true })
  const chat = (text) => send({ op: 'chat', text })
  let tx = 0
  const action = (action, args = {}) => send({ op: 'gm', action, ...args, epoch: client.epoch, tx: ++tx })
  return { p: sim.players.get(client.id), client, entities, messages, send, chat, action }
}

test('IGN grid preserves its centre, orientation, triangular slopes and boundaries', () => {
  const h = (x, z) => height(x, z, 'plelan')
  assert.equal(h(0, 0) + map.altitude, 134.85)
  assert.deepEqual([h(-960, -960), h(960, -960), h(-960, 960), h(960, 960)], [-15.92, 0.08, 1.42, 5.83])
  assert.equal(h(2, 2), 0.065)
  for (let z = -960 - map.northExtension; z < 960; z += 4)
    for (let x = -960 - map.westExtension; x < 960; x += 4) {
      const ne = h(x + 4, z),
        sw = h(x, z + 4)
      for (const corner of [h(x, z), h(x + 4, z + 4)])
        assert.ok(Math.hypot(ne - corner, sw - corner) <= 4 * game.maxSlope)
    }
  const p = { kind: 'player', world: 'plelan', x: 0, z: 0 }
  move(p, 0, -12)
  assert.ok(Math.abs(p.z + 12) < 1e-8)
  assert.equal(blocked(17, -27, 0.36, true, false, p.world), true)
  assert.equal(blocked(0, 0, 0.36, true, false, p.world), false)
  assert.equal(water(119, -31, p.world), false)
  assert.equal(atDungeonDoor({ ...p, x: 119, z: -59, y: 0 }), false)
  p.x = 959.2
  move(p, 2, 0)
  assert.ok(p.x > 959 && p.x <= 959.64)
})

test('Legacy heroes retain the classic spawn, fountain collision and landmarks', () => {
  const { p } = login(new Simulation(), 'Legacy')
  const old = snapshot(p)
  delete old.world
  delete old.returnPoint
  p.world = 'plelan'
  applySave(p, old)
  assert.deepEqual([p.world, p.x, p.z, p.y], ['frostvale', 0, 10, 0])
  assert.equal(blocked(0, 0), true)
  assert.equal(blocked(0, 0, 0.36, false, false, 'plelan'), false)
  assert.equal(zone(0, 10), 'Fort-Givre')
  assert.equal(zone(119, -31), places[2].name)
  assert.equal(zone(119, -31, 'plelan'), 'Plélan-le-Grand')
  assert.ok(water(119, -31))
})

test('Zone commands require GM rights, self only and an outdoor hero', () => {
  const sim = new Simulation()
  const guest = login(sim, 'Guest', false),
    gm = login(sim, 'Staff')
  guest.chat('/zone plelan')
  assert.match(guest.messages.at(-1).text, /maître du jeu/)
  guest.action('zone', { world: 'plelan' })
  assert.equal(guest.p.world, 'frostvale')
  const packet = { op: 'gm', action: 'zone', world: 'plelan' }
  assert.equal(packetGroup(packet), 'gm')
  assert.equal(packetGroup({ ...packet, target: guest.p.id }), null)
  gm.action('zone', { world: 'plelan', target: guest.p.id })
  assert.equal(gm.p.world, 'frostvale')
  for (const instance of ['1/hall', 'abyss/1']) {
    gm.p.instance = instance
    gm.chat('/zone plelan')
    assert.match(gm.messages.at(-1).text, /maison.*donjon/)
    gm.client.dev = true
    gm.chat('/level 10')
    assert.equal(gm.p.level, 1)
    assert.equal(gm.p.world, 'frostvale')
  }
})

test('GM round trip resets movement, carries the pet and isolates both streams and combat', () => {
  const sim = new Simulation()
  const gm = login(sim, 'Guide'),
    guest = login(sim, 'Explorer', false)
  const p = gm.p,
    other = guest.p
  sim.tick()
  assert.ok(guest.entities.has(p.id) && gm.entities.has(other.id))
  Object.assign(p, {
    x: 7,
    z: 10,
    cast: 1,
    charge: { id: other.id },
    action: 1,
    vy: 1,
    input: { x: 1 },
    noclip: true,
  })
  gm.chat('/zone plelan')
  assert.deepEqual(
    [p.world, p.instance, p.x, p.y, p.z, p.charge, p.cast, p.action, p.input, p.vy, p.noclip],
    ['plelan', null, 0, 0, 0, null, 0, 0, null, 0, false],
  )
  sim.tick()
  assert.deepEqual([...gm.entities.keys()].sort(), [p.id, p.pet].sort())
  assert.equal(sim.pets.get(p.pet).world, p.world)
  assert.ok(!guest.entities.has(p.id) && !guest.entities.has(p.pet))
  assert.deepEqual(
    gm.messages.at(-1).social.players.map((e) => e.id),
    [p.id],
  )
  assert.equal(distance(p, other), Infinity)
  assert.equal(enemy(sim, p, other.id, true), null)
  const hp = other.hp
  hit(sim, p, other, 100)
  assert.equal(other.hp, hp)
  gm.action('bring', { target: other.id })
  assert.equal(other.world, 'frostvale')
  const count = sim.mobs.size
  gm.action('spawn', { type: 0 })
  assert.equal(sim.mobs.size, count)
  gm.chat('/zone frostvale')
  assert.deepEqual([p.world, p.x, p.z, p.y], ['frostvale', 7, 10, height(7, 10)])
  sim.tick()
  assert.ok(guest.entities.has(p.id) && gm.entities.has(other.id))
  gm.action('zone', { world: 'plelan' })
  p.returnPoint = { x: 0, z: 0 }
  gm.action('zone', { world: 'frostvale' })
  assert.deepEqual([p.x, p.z], [game.spawn.x, game.spawn.z])
})

test('Plélan and the return point survive disconnect and restart while the role is checked again', () => {
  const saveDir = mkdtempSync(join(tmpdir(), 'frost-world-'))
  let sim = new Simulation({ saveDir })
  const a = login(sim, 'Keeper')
  a.p.x = 6
  a.chat('/zone plelan')
  a.action('teleport', { x: 119, z: -31 })
  sim.disconnect(a.client)
  assert.equal(readSave(saveDir, 'Keeper', 'Keeper').world, 'plelan')
  sim = new Simulation({ saveDir })
  const b = login(sim, 'Keeper')
  assert.deepEqual([b.p.world, b.p.x, b.p.z, b.p.y], ['plelan', 119, -31, height(119, -31, 'plelan')])
  assert.deepEqual(b.p.returnPoint, { x: 6, z: 10 })
  sim.disconnect(b.client)
  const c = login(sim, 'Keeper', false)
  assert.deepEqual([c.p.world, c.p.x, c.p.z], ['frostvale', 6, 10])
})

test('Party positions disappear between worlds and reappear for two GMs on the same terrain', () => {
  const sim = new Simulation()
  const a = login(sim, 'Nord')
  const b = login(sim, 'Sud')
  function party(peer, action, target, tx) {
    peer.send({ op: 'social', kind: 'party', action, target, tx, epoch: peer.client.epoch })
  }
  party(a, 'create', undefined, 1)
  party(a, 'invite', b.p.id, 2)
  party(b, 'accept', a.p.id, 1)
  sim.tick()
  assert.equal(a.messages.at(-1).allies[0].id, b.p.id)
  a.chat('/zone plelan')
  sim.tick()
  for (const peer of [a, b]) {
    const state = peer.messages.at(-1)
    assert.deepEqual(state.allies, [])
    assert.deepEqual(
      state.social.players.map((e) => e.id),
      [peer.p.id],
    )
  }
  b.chat('/zone plelan')
  sim.tick()
  assert.equal(a.messages.at(-1).allies[0].id, b.p.id)
  assert.ok(a.entities.has(b.p.id) && b.entities.has(a.p.pet))
  a.send({ op: 'move', x: 0, z: -1, yaw: Math.PI, seq: 1 })
  for (let i = 0; i < 8; i++) sim.tick()
  assert.ok(a.p.z < -1)
  assert.equal(a.p.y, height(a.p.x, a.p.z, 'plelan'))
  assert.equal(a.p.swim, false)
})

test('Real road, farm, woodland and building data stay registered to the relief', async () => {
  const { landscape, featuresAt, nearRoad, contains } = await import('../shared/landscape.js')
  const { cameraBlocked, clearLine } = await import('../shared/world.js')
  assert.ok(featuresAt(0, 0).roads.some((r) => r.name === 'Rue des 3 Moutons'))
  assert.ok(nearRoad(4, 0, 1))
  assert.ok(landscape.fields.some((f) => f.crop === 'BTH' && contains(f, -89, 134)))
  assert.ok(landscape.woods.length && landscape.hedges.length && landscape.ponds.length)
  assert.ok(landscape.hedgeAreas.length && landscape.ditches.length && landscape.parkings.length)
  assert.ok(landscape.habitats.length && landscape.wetlands.length && landscape.ilots.length)
  assert.ok(landscape.stands.length && landscape.borders.length && landscape.visitors.length)
  assert.ok(landscape.ponds.some((pond) => pond.name === 'Étang du Perray'))
  assert.ok(landscape.places.some((place) => place.name === 'Église Saint-Pierre'))
  assert.ok(landscape.places.some((place) => place.name === 'Étang du Perray'))
  assert.ok(landscape.springs.some((spring) => spring.name === 'Fontaine Saint-Fiacre'))
  assert.ok(landscape.buildings.some((building) => building.wall === '1' && building.roof === '2'))
  assert.ok(landscape.visitors.every((visitor) => landscape.woods.concat(landscape.stands, landscape.forestMask).some((area) => contains(area, visitor.x, visitor.z))))
  const p = { kind: 'player', world: 'plelan', x: 7, z: -27 }
  assert.equal(clearLine(p, { world: 'plelan', x: 26, z: -27 }), false)
  move(p, 19, 0)
  assert.ok(p.x > 8 && p.x < 17)
  assert.equal(cameraBlocked(17, 2, -27, -1, 'plelan'), true)
  assert.equal(cameraBlocked(17, 50, -27, -1, 'plelan'), false)
  const visitor = landscape.visitors[0]
  assert.equal(cameraBlocked(visitor.x, height(visitor.x, visitor.z, 'plelan') + 2.2, visitor.z, -1, 'plelan'), false)
})

test('Forest visitors on Plélan are hostile aliens isolated from Frostvale', async () => {
  const { landscape } = await import('../shared/landscape.js')
  const { monsters, dt } = await import('../server/data.js')
  const sim = new Simulation()
  const type = monsters.findIndex((spec) => spec.world === 'plelan')
  const aliens = [...sim.mobs.values()].filter((mob) => mob.world === 'plelan')
  assert.equal(monsters[type].name, 'Extraterrestre')
  assert.equal(aliens.length, landscape.visitors.length)
  assert.ok(aliens[0].maxHp >= 1200)
  for (const alien of aliens) {
    assert.equal(alien.type, type)
    assert.equal(alien.level, monsters[type].level)
    assert.equal(alien.y, height(alien.x, alien.z, 'plelan'))
    assert.equal(blocked(alien.x, alien.z, 0.36, false, false, 'plelan'), false)
    assert.ok(landscape.visitors.some((visitor) => Math.hypot(visitor.x - alien.origin.x, visitor.z - alien.origin.z) < 20))
  }
  const gm = login(sim, 'Guide'),
    guest = login(sim, 'Explorer', false)
  gm.p.god = true
  gm.chat('/zone plelan')
  const alien = aliens.slice().sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z))[0]
  gm.action('teleport', { x: alien.x, z: alien.z + 3 })
  assert.ok(Math.hypot(gm.p.x - alien.x, gm.p.z - alien.z) < 8)
  const hp = gm.p.hp
  for (let i = 0; i < Math.ceil(4 / dt); i++) sim.tick()
  assert.ok(gm.entities.has(alien.id))
  assert.equal(gm.entities.get(alien.id).name, 'Extraterrestre')
  assert.ok(!guest.entities.has(alien.id))
  assert.ok(alien.aggro === gm.p.id || alien.hp < alien.maxHp || gm.p.hp < hp)
  const before = gm.p.profile.bag[monsters[type].loot] || 0
  hit(sim, gm.p, alien, 100000)
  assert.equal(alien.hp, 0)
  assert.ok(gm.p.profile.bag[monsters[type].loot] > before)
  alien.respawn = 0
  sim.tick()
  assert.ok(alien.hp > 0)
  assert.equal(alien.world, 'plelan')
  assert.equal(alien.y, height(alien.x, alien.z, 'plelan'))
  gm.chat('/zone frostvale')
  const count = sim.mobs.size
  gm.action('spawn', { type })
  assert.equal(sim.mobs.size, count)
})

test('All mapped buildings produce finite low-poly geometry', async () => {
  const { landscape } = await import('../shared/landscape.js')
  const { Batch } = await import('../client/world/geometry.js')
  const { house } = await import('../client/world/houses-plelan.js')
  assert.ok(landscape.buildings.length > 1700)
  for (const building of landscape.buildings) {
    const batch = new Batch()
    house(batch, building)
    assert.ok(batch.p.length > 0 && batch.p.every(Number.isFinite))
    assert.equal(batch.c.length, batch.p.length)
  }
})

test('Plélan keeps recorded levels and roof heights independent of wall height', async () => {
  const { landscape } = await import('../shared/landscape.js')
  const { buildings } = landscape
  const recorded = buildings.filter((b) => b.levels)
  assert.equal(recorded.length, 1713)
  assert.ok(recorded.every((b) => b.floors === b.levels))
  assert.ok(buildings.some((b) => b.h === 4.9 && b.floors === 4 && b.rise === 4.2))
  assert.equal(buildings.filter((b) => b.rise === 0).length, 21)
  for (const b of buildings) {
    assert.ok(b.rise >= 0 && b.eaves > b.base)
    if (!b.levels) assert.equal(b.floors, Math.max(1, Math.floor((b.h + 0.5) / map.storeyHeight)))
  }
})

test('An idle alien walks to a nearby goal in its own world without turning back and forth', async () => {
  const { stepMob } = await import('../server/actors.js')
  const sim = new Simulation()
  const alien = [...sim.mobs.values()].find((m) => m.world === 'plelan')
  alien.wander = 0
  stepMob(sim, alien, [])
  assert.equal(alien.goal.world, alien.world)
  alien.goal = { world: alien.world, x: alien.x + 0.4, z: alien.z }
  for (let i = 0; i < 20; i++) stepMob(sim, alien, [])
  assert.ok(distance(alien, alien.goal) <= 0.1)
  const { x, z, yaw } = alien
  for (let i = 0; i < 20; i++) stepMob(sim, alien, [])
  assert.deepEqual([alien.x, alien.z, alien.yaw, alien.anim], [x, z, yaw, 'idle'])
})

test('Forges road, complete pond and western edge share the extended Plélan coordinates', async () => {
  const { landscape, contains, nearRoad, featuresAt } = await import('../shared/landscape.js')
  const { west } = await import('../shared/plelan-bounds.js')
  const { x, z } = map.forges
  const lake = landscape.ponds.find((p) => p.name === 'Étang des Forges')
  assert.ok(contains(lake, -2092, -116))
  const xs = lake.rings[0].map(([u]) => u)
  assert.ok(Math.min(...xs) > west && Math.min(...xs) < -2460 && Math.max(...xs) > -1620)
  assert.ok(featuresAt(x, z).roads.some((r) => r.name === 'Les Forges de Paimpont'))
  assert.ok(nearRoad(x, z, 0))
  assert.equal(height(-2688, 0, 'plelan'), -40.33)
  assert.equal(blocked(west - 1, 0, 0.36, true, false, 'plelan'), true)
  assert.equal(blocked(x, z, 0.36, true, false, 'plelan'), false)
  assert.equal(blocked(x, z, 0.36, true, false, 'frostvale'), true)
  const flyer = { world: 'plelan', x: -959, z: 0, noclip: true }
  move(flyer, -7000, 0)
  assert.equal(flyer.x, west + 0.36)
})

test('Forges travel, landing and save restore stay on Plélan and retain the Frostvale return', () => {
  const sim = new Simulation()
  const gm = login(sim, 'Forge')
  const { x, z } = map.forges
  const { p } = gm
  const origin = [p.x, p.z]
  gm.action('teleport', { x, z })
  assert.deepEqual([p.x, p.z], origin)
  gm.chat('/zone plelan')
  gm.action('teleport', { x, z })
  assert.deepEqual([p.x, p.z], [x, z])
  gm.action('noclip')
  assert.ok(p.noclip)
  gm.action('noclip')
  assert.deepEqual([p.x, p.z, p.y], [x, z, height(x, z, 'plelan')])
  const data = snapshot(p)
  p.x = p.z = 0
  applySave(p, data)
  assert.deepEqual([p.world, p.x, p.z], ['plelan', x, z])
  gm.chat('/zone frostvale')
  assert.deepEqual([p.world, p.x, p.z], ['frostvale', ...origin])
})

test('Paimpont, abbey pond, trail and grotto stay inside the north-west extension', async () => {
  const { north, west } = await import('../shared/plelan-bounds.js')
  const { landscape, contains, nearRoad } = await import('../shared/landscape.js')
  const { grotto } = await import('../client/world/grotto.js')
  const { Batch } = await import('../client/world/geometry.js')
  assert.equal(height(west, north, 'plelan'), 33.29)
  assert.ok(flightHeight(west, -1152, 'plelan', 150) > height(west, -1152, 'plelan'))
  assert.equal(flightHeight(0, 0, 'frostvale', 150), game.noclipCeiling)
  assert.ok(landscape.ponds.some((p) => p.name === 'Étang de Paimpont' && contains(p, -4944, -2944)))
  assert.ok(landscape.buildings.some((b) => b.type === 'church' && Math.hypot(b.x + 4659, b.z + 2933) < 3))
  assert.ok(nearRoad(map.paimpont.x, map.paimpont.z, 0))
  assert.ok(nearRoad(-5039.4, -3438.1, 0))
  const batch = new Batch()
  grotto(batch)
  assert.ok(batch.p.length > 0 && batch.p.every(Number.isFinite))
  const { x, z, approach } = map.grotto
  const walker = { kind: 'player', world: 'plelan', x, z: z + approach }
  move(walker, 0, -approach)
  assert.ok(walker.z > z + 1.5 && walker.z < z + 2.3)
  walker.noclip = true
  move(walker, -2000, -2000)
  assert.deepEqual([walker.x, walker.z], [west + 0.36, north + 0.36])
})

test('A GM can visit the village and restore a saved position at the grotto', () => {
  const gm = login(new Simulation(), 'Pilgrim')
  gm.chat('/zone plelan')
  for (const site of [map.paimpont, map.grotto]) {
    const { x, z, approach = 0 } = site
    gm.action('teleport', { x, z: z + approach })
    assert.deepEqual([gm.p.x, gm.p.z], [x, z + approach])
    assert.equal(zone(gm.p.x, gm.p.z, gm.p.world), site.name)
  }
  const save = snapshot(gm.p)
  gm.p.x = gm.p.z = 0
  applySave(gm.p, save)
  assert.equal(zone(gm.p.x, gm.p.z, gm.p.world), map.grotto.name)
  gm.chat('/zone frostvale')
  assert.equal(gm.p.world, 'frostvale')
})
