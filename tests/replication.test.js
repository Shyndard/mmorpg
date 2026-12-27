import test from 'node:test'
import assert from 'node:assert/strict'
import { Simulation } from '../server/sim.js'
import { replicate, snapshot } from '../server/replication.js'
import { SpatialIndex } from '../server/spatial.js'
import { TickTimings } from '../server/timings.js'
import { server, game, distance } from '../server/data.js'
import { entityStream } from '../shared/stream.js'
import { blocked } from '../shared/world.js'

function join(sim, stream = 2) {
  const decode = entityStream()
  const peer = { entities: new Map() }
  const client = sim.connect((msg) => {
    if (msg.op !== 'state') return
    peer.wire = JSON.parse(JSON.stringify(msg))
    const result = (peer.state = decode(peer.wire))
    for (const id of result.remove) peer.entities.delete(id)
    for (const e of result.entities) {
      assert.ok(e.kind, 'Missing baseline for ' + e.id)
      peer.entities.set(e.id, e)
    }
  })
  sim.receive(client, {
    op: 'join',
    name: 'Hero' + client.id,
    job: 0,
    race: 0,
    color: '#223344',
    delta: stream > 0,
    stream,
  })
  peer.p = sim.players.get(client.id)
  peer.client = client
  return peer
}

test('Spatial coverage includes corners, negative coordinates and only the correct instance', () => {
  const grid = new SpatialIndex(32)
  assert.throws(() => new SpatialIndex(0))
  const points = [
    { x: -32, z: 32 },
    { x: 0, z: 0, instance: null },
    { x: -0.02, z: 31.99, instance: 'room' },
    { x: -0.02, z: 31.99, instance: 'other' },
  ]
  for (const p of points) grid.add(p, 32)
  for (const instance of [null, 'room', 'other'])
    for (const x of [-64, -32, -0.01, 0, 31.98, 32])
      for (const z of [-32, 0, 32, 63.99, 64]) {
        const pos = { x, z, instance }
        const inside = (p) => distance(p, pos) <= 32
        assert.deepEqual(grid.at(pos).filter(inside), points.filter(inside))
      }
})

test('Local replication matches exact visibility across cells, instances and regrowth', () => {
  const sim = new Simulation()
  const { p, entities } = join(sim)
  const other = join(sim).p
  const tree = [...sim.nodes.values()].find((e) => e.fir !== undefined)
  tree.hp = 0
  sim.regrowing.add(tree)
  const all = [sim.players, sim.guards, sim.npcs, sim.mobs, sim.pets, sim.fields, sim.stations]
  const mob = sim.spawn(0, 0, 14)
  for (const point of [
    { x: 0, z: 10 },
    { x: 31.999, z: -32 },
    { x: tree.x, z: tree.z },
    { x: 128, z: -720 },
    { x: -240, z: 108 },
    { x: 0, z: 10, instance: 'dungeon', dungeon: true },
    { x: 0, z: 10, instance: 'room' },
    { x: 0, z: 10 },
  ]) {
    Object.assign(p, { instance: null, dungeon: false }, point)
    Object.assign(other, { x: p.x + server.viewRange, z: p.z })
    Object.assign(mob, { x: p.x + game.mobDistance, z: p.z, instance: p.dungeon ? p.instance : null })
    replicate(sim)
    const expected = new Set()
    for (const group of all)
      for (const e of group.values()) {
        if (e.kind === 'pet' && e.instance) continue
        const range =
          p.dungeon || e.mega
            ? server.viewRange
            : e.kind === 'mob'
              ? game.mobDistance
              : ['npc', 'guard', 'station'].includes(e.kind)
                ? game.npcDistance
                : server.viewRange
        if (distance(p, snapshot(e)) <= range) expected.add(e.id)
      }
    if (!p.instance) {
      for (const t of sim.nearbyTrees(p)) expected.add(t.id)
      expected.add(tree.id)
    }
    assert.deepEqual(new Set(entities.keys()), expected)
  }
})

test('Only peer motion is staggered, urgent changes flush held positions and reentry resets baselines', () => {
  const sim = new Simulation()
  const a = join(sim),
    b = join(sim),
    legacy = join(sim, 1),
    plain = join(sim, 0)
  const id = a.p.id
  replicate(sim)
  assert.equal(b.entities.get(id).seq, undefined)
  assert.equal(b.entities.get(id).cd, undefined)
  assert.equal(a.entities.get(id).seq, 0)
  assert.equal(legacy.entities.get(id).seq, 0)
  const start = b.entities.get(id).x
  sim.frameNumber = Number(id.slice(1)) % 2
  a.p.x += 1
  a.p.seq++
  replicate(sim)
  assert.equal(a.entities.get(id).seq, 1)
  assert.equal(b.entities.get(id).x, start)
  assert.equal(legacy.entities.get(id).x, a.p.x)
  assert.equal(plain.entities.get(id).x, a.p.x)
  a.p.hp--
  a.p.profile.gear.head = 'hidehood'
  replicate(sim)
  assert.equal(b.entities.get(id).x, a.p.x)
  assert.equal(b.entities.get(id).hp, Math.ceil(a.p.hp))
  assert.equal(b.entities.get(id).gear.head, 'hidehood')
  a.p.x++
  for (let i = 0; i < server.peerMotionTicks; i++) replicate(sim)
  assert.equal(b.entities.get(id).x, a.p.x)
  assert.ok(b.wire.entities.some((e) => Array.isArray(e) && e[0] === id))
  a.p.x = 500
  replicate(sim)
  assert(!b.entities.has(id))
  a.p.x = start
  replicate(sim)
  assert.equal(b.wire.entities.find((e) => e.id === id).kind, 'player')
  assert.equal(b.entities.get(id).gear.head, 'hidehood')
})

test('Roster and market changes are incremental with fresh baselines for late arrivals', () => {
  const sim = new Simulation()
  const a = join(sim)
  replicate(sim)
  const b = join(sim)
  sim.lots.set('l1', { id: 'l1', item: 'log', quantity: 1 })
  sim.marketVersion++
  replicate(sim)
  assert.equal(a.wire.social, undefined)
  assert.deepEqual(
    a.wire.roster.upsert.map((e) => e.id),
    [b.p.id],
  )
  assert.equal(b.wire.social.players.length, 2)
  assert.equal(a.state.social.players.length, 2)
  assert.equal(a.wire.market.upsert.length, 1)
  assert.deepEqual(a.state.lots, b.state.lots)
  b.p.level++
  replicate(sim)
  assert.equal(a.state.social.players[1].level, b.p.level)
  assert(!('x' in a.state.social.players[1]))
  sim.disconnect(b.client)
  sim.lots.clear()
  sim.marketVersion++
  replicate(sim)
  assert.deepEqual(a.wire.roster.remove, [b.p.id])
  assert.equal(a.state.social.players.length, 1)
  assert.deepEqual(a.state.lots, [])
  assert.deepEqual(a.wire.market.remove, ['l1'])
})

test('Fifty simultaneous arrivals have distinct walkable starts in the village', () => {
  const limit = server.maxPlayers
  try {
    server.maxPlayers = 50
    const sim = new Simulation()
    const positions = new Set()
    for (let i = 0; i < 50; i++) {
      const { p } = join(sim)
      assert(!blocked(p.x, p.z))
      positions.add(p.x + ',' + p.z)
    }
    assert.equal(positions.size, 50)
  } finally {
    server.maxPlayers = limit
  }
})

test('Cycle statistics use a bounded sliding window and include saves', () => {
  const timing = new TickTimings(2)
  assert.equal(timing.report(), null)
  timing.record(0, 1, 2, 3, 4, 500)
  timing.record(0, 1, 4, 5, 11, 45)
  timing.record(0, 1, 2, 3, 4, 4)
  assert.deepEqual(timing.report(), {
    count: 2,
    p95: 45,
    p99: 45,
    max: 45,
    late: 1,
    aiP95: 3,
    replicationP95: 6,
    saveMax: 34,
  })
})

test('A dormant monster finds an in-range target across a cell boundary and ignores other instances', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  sim.guards.clear()
  const a = join(sim)
  const b = join(sim)
  sim.pets.clear()
  Object.assign(a.p, { x: -1, z: 10 })
  Object.assign(b.p, { x: 0.1, z: 10, instance: 'private' })
  const mob = sim.spawn(0, 0.5, 10)
  sim.tick()
  assert.equal(mob.aggro, a.p.id)
})

test('Roster deltas and private party state coexist without exposing vitals to a bystander', () => {
  const sim = new Simulation()
  const a = join(sim),
    b = join(sim),
    visitor = join(sim)
  const act = (peer, action, target) =>
    sim.receive(peer.client, { op: 'social', kind: 'party', action, target: target?.p.id })
  replicate(sim)
  act(a, 'create')
  act(a, 'invite', b)
  replicate(sim)
  assert.equal(b.state.social.partyInvite.from, a.p.id)
  assert.equal(visitor.state.social.partyInvite, undefined)
  act(b, 'accept', a)
  replicate(sim)
  assert.equal(b.state.social.partyInvite, undefined)
  assert.equal(b.state.social.party.members.length, 2)
  assert.equal(b.state.social.players.filter((p) => p.party).length, 2)
  assert.equal(visitor.state.social.party, undefined)
  assert.equal(visitor.state.allies, undefined)
  act(b, 'leave')
  replicate(sim)
  assert.equal(b.state.social.party, undefined)
  assert.equal(b.state.social.players.length, 3)
})
