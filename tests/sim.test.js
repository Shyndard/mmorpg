import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join as joinPath } from 'node:path'
import { WebSocket } from 'ws'
import { Simulation } from '../server/sim.js'
import { skills, monsters, game, server, distance, dt } from '../server/data.js'
import { maxLevel } from '../shared/rules.js'
import { blocked, height } from '../shared/world.js'

function join(sim, job = 0, race = 0, dev = false) {
  const events = []
  const client = sim.connect((msg) => events.push(msg), dev)
  const send = (msg) => sim.receive(client, msg)
  send({ op: 'join', job, race, name: 'Barbe ' + client.id, color: '#ABCDEF' })
  return { client, p: sim.players.get(client.id), events, send }
}
function advance(sim, seconds) {
  for (let i = 0; i < Math.ceil(seconds / dt); i++) sim.tick()
}

test('All race and class combinations, ten slots, disconnect and reuse', () => {
  const sim = new Simulation()
  const kept = []
  for (let race = 0; race < 3; race++)
    for (let job = 0; job < 4; job++) {
      if (sim.players.size >= server.maxPlayers) sim.disconnect(kept.shift().client)
      const user = join(sim, job, race)
      kept.push(user)
      assert.equal(user.p.job, job)
      assert.equal(user.p.race, race)
      assert.equal(user.p.level, 1)
      assert(!blocked(user.p.x, user.p.z))
    }
  assert.equal(sim.players.size, server.maxPlayers)
  const extra = join(sim)
  assert.equal(extra.events[0].op, 'error')
  sim.disconnect(kept[0].client)
  assert.equal(sim.players.size, server.maxPlayers - 1)
  const reused = join(sim)
  assert(reused.p)
  assert(!blocked(reused.p.x, reused.p.z))
  assert.equal(sim.players.size, server.maxPlayers)
})

test('Simulation reports character creation and restoration events', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-save-'))
  const events = []
  const sim = new Simulation({ saveDir, onEvent: (event) => events.push(event) })
  const client = sim.connect(() => {}, false, undefined, 'test-account')
  sim.receive(client, { op: 'join', job: 0, race: 0, name: 'Journal', color: '#abcdef' })
  assert.deepEqual(events, [{ type: 'character-created', name: 'Journal', account: 'test-account' }])
  sim.disconnect(client)

  const restoredEvents = []
  const restored = new Simulation({ saveDir, onEvent: (event) => restoredEvents.push(event) })
  const returningClient = restored.connect(() => {}, false, undefined, 'test-account')
  restored.receive(returningClient, {
    op: 'join',
    job: 0,
    race: 0,
    name: 'Journal',
    color: '#abcdef',
  })
  assert.deepEqual(restoredEvents, [{ type: 'character-loaded', name: 'Journal', account: 'test-account' }])
})

test('Untrusted input, malformed data, no implicit PvP, no remote commands', () => {
  const sim = new Simulation()
  const a = join(sim),
    b = join(sim)
  for (const payload of [null, [], Infinity, '__proto__', {}]) {
    a.send({ op: 'skill', skill: payload, target: b.p.id })
    a.send({ op: 'move', x: payload, z: payload, yaw: payload })
    a.send({ op: 'chat', text: payload })
  }
  a.send({ op: 'auto', target: b.p.id })
  a.send({ op: 'skill', skill: 0, target: b.p.id })
  a.send({ op: 'chat', text: '/level 5' })
  a.send({ op: 'chat', text: '/god' })
  advance(sim, 1)
  assert.equal(a.p.level, 1)
  assert(!a.p.god)
  assert.equal(a.p.z, game.spawn.z)
  assert.equal(b.p.hp, b.p.maxHp)
  assert.equal(a.p.auto, null)
})

test('Movement normalization, jump, landing, obstacle and stale inputs', () => {
  const sim = new Simulation()
  const a = join(sim)
  a.send({ op: 'move', x: 0, z: -1000, yaw: 0, jump: true, seq: 1 })
  sim.tick()
  assert(a.p.y > 0)
  assert(Math.abs(a.p.z - game.spawn.z + game.speed * dt) < 1e-6)
  assert.equal(a.p.seq, 1)
  advance(sim, 2)
  assert.equal(a.p.y, 0)
  assert(a.p.z > 2.5 && a.p.z < 3)
  assert.equal(a.p.input, null)
  assert(!blocked(a.p.x, a.p.z))
})

test('Per-observer changes only, culling, removals, global chat and synchronized hour', () => {
  const sim = new Simulation()
  const a = join(sim, 0, 0, true),
    b = join(sim)
  sim.tick()
  const states = a.events.at(-1).entities
  assert(states.some((e) => e.id === b.p.id))
  sim.tick()
  assert(!a.events.at(-1).entities.some((e) => e.id === b.p.id))
  a.send({ op: 'chat', text: '/teleport 4' })
  a.send({ op: 'chat', text: '/time 22' })
  sim.tick()
  assert(a.events.at(-1).remove.includes(b.p.id))
  assert(b.events.at(-1).remove.includes(a.p.id))
  assert(a.events.at(-1).hour > 22 && a.events.at(-1).hour === b.events.at(-1).hour)
  a.send({ op: 'chat', text: 'Salut !' })
  assert.equal(b.events.at(-1).text, 'Salut !')
  assert.equal(b.events.at(-1).channel, undefined)
  a.send({ op: 'chat', text: '/god' })
  assert.equal(a.events.at(-1).name, 'Frostvale')
  assert.equal(a.events.at(-1).channel, 'Système')
})

test('Every skill, resource costs, cooldowns, casts, slow, AoE, dash and sprint', () => {
  for (let job = 0; job < 4; job++)
    for (let skill = 0; skill < skills[job].length; skill++) {
      const sim = new Simulation()
      const { p, send } = join(sim, job, 0, true)
      send({ op: 'chat', text: '/god' })
      send({ op: 'chat', text: '/level 5' })
      for (const index of [0, 1, 2, 4]) send({ op: 'action', action: 'learn', index })
      const casting = skills[job][skill]
      const m = sim.spawn(4, 0, casting.chargeSpeed ? 19 : 12),
        other = sim.spawn(4, 2, 11)
      const healOnly = casting.restore && !casting.damage
      if (healOnly) p.hp = Math.max(1, p.maxHp - 40)
      send({ op: 'skill', skill, target: healOnly ? p.id : m.id })
      assert.equal(p.cd[skill], casting.cd)
      assert.equal(p.cast, casting.cast)
      assert.equal(p.resource, p.maxResource - casting.cost + 2 * (casting.refund || 0))
      send({ op: 'skill', skill, target: healOnly ? p.id : m.id })
      assert.equal(p.resource, p.maxResource - casting.cost + 2 * (casting.refund || 0))
      advance(sim, Math.max(0.8, casting.cast + 0.1))
      if (casting.sprint) assert(p.speed > game.speed)
      else if (healOnly) assert(p.hp > Math.max(1, p.maxHp - 40) || casting.area)
      else assert(m.hp < m.maxHp)
      if (casting.slow) assert(m.slowTime > 0)
      if (casting.chargeSpeed) assert(p.z > 15)
      if (casting.area && !casting.restore) assert(other.hp < other.maxHp)
      else if (!casting.restore) assert.equal(other.hp, other.maxHp)
      assert(p.cd[skill] < casting.cd)
    }
})

test('All active attackers receive XP, nearby spectator does not, level cap reached', () => {
  const sim = new Simulation()
  const a = join(sim, 0, 0, true),
    b = join(sim, 0, 0, true),
    spectator = join(sim)
  a.send({ op: 'chat', text: '/god' })
  b.send({ op: 'chat', text: '/god' })
  for (const { p } of [a, b, spectator]) Object.assign(p, { z: 40, y: height(p.x, 40) })
  const m = sim.spawn(0, 0, 42)
  for (const actor of [a, b]) actor.send({ op: 'skill', skill: 0, target: m.id })
  advance(sim, 1)
  assert.equal(m.hp, 0)
  for (const actor of [a, b]) assert.equal(actor.p.xp, monsters[0].xp)
  assert.equal(spectator.p.xp, 0)
  sim.disconnect(spectator.client)
  advance(sim, game.respawnDelay + 0.5)
  assert.equal(m.hp, m.maxHp)
  const original = a.p.maxHp
  for (let i = 0; i < 160 && (a.p.level < maxLevel || b.p.level < maxLevel); i++) {
    const enemy = sim.spawn(Math.min(4, a.p.level - 1), 0, 42)
    for (const actor of [a, b]) actor.send({ op: 'auto', target: enemy.id })
    for (let n = 0; n < 600 && enemy.hp > 0; n++) sim.tick()
    assert.equal(enemy.hp, 0)
  }
  for (const actor of [a, b]) {
    assert.equal(actor.p.level, maxLevel)
    assert(actor.p.maxHp > original)
    assert.equal(actor.p.nextXp, 0)
    assert(actor.events.some((e) => e.op === 'level' && e.id === actor.p.id))
  }
})

test('Monster pursuit, player death and manual village respawn', () => {
  const sim = new Simulation()
  const a = join(sim, 1)
  Object.assign(a.p, { z: 40, y: height(0, 40) })
  const m = sim.spawn(4, 0, 49)
  advance(sim, 1)
  assert(distance(m, m.origin) > 1)
  advance(sim, 9)
  assert.equal(a.p.hp, 0)
  assert.equal(a.p.anim, 'dead')
  a.send({ op: 'respawn' })
  assert.equal(a.p.hp, a.p.maxHp)
  assert.equal(a.p.z, game.spawn.z)
  assert.equal(a.p.y, height(a.p.x, a.p.z))
})

test('AI stays outside obstacles over 90 seconds', () => {
  const sim = new Simulation()
  for (let i = 0; i < 90 * server.tickRate; i++) {
    sim.tick()
    for (const m of sim.mobs.values())
      assert(!blocked(m.x, m.z, 0.36, false, m.aquatic, m.world), m.name + ' ' + m.x + ' ' + m.z)
  }
})

async function launch(t, saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-save-'))) {
  const proc = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', FROSTVALE_DEV: '1', FROSTVALE_SAVE_DIR: saveDir },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => proc.kill())
  const [line] = await once(proc.stdout, 'data')
  const port = Number(String(line).trim().split(':').at(-1))
  assert(port > 0)
  return { port, proc, saveDir }
}

async function live(t, port, name) {
  const ws = new WebSocket('ws://127.0.0.1:' + port)
  t.after(() => ws.terminate())
  const send = (msg) => ws.send(JSON.stringify(msg))
  const entities = new Map(),
    events = []
  ws.on('message', (data) => {
    const msg = JSON.parse(data)
    if (msg.op === 'state') {
      for (const e of msg.entities) entities.set(e.id, e)
      for (const id of msg.remove) entities.delete(id)
    } else events.push(msg)
  })
  await once(ws, 'open')
  send({ op: 'join', name, race: 0, job: 0, color: '#abcdef' })
  await until(() => events.some((e) => e.op === 'welcome'))
  const id = events.find((e) => e.op === 'welcome').id
  await until(() => entities.has(id))
  return { send, entities, events, id, ws }
}
async function until(condition) {
  for (let i = 0; i < 150; i++) {
    if (condition()) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  assert.fail('Timed out waiting for server')
}

test('Live WebSocket synchronization, combat and saved player restore', { timeout: 15000 }, async (t) => {
  const { port, proc, saveDir } = await launch(t)
  const base = 'http://127.0.0.1:' + port
  assert.equal((await fetch(base + '/healthz')).status, 200)
  assert.equal(await (await fetch(base + '/healthz')).text(), 'ok')
  assert.equal((await fetch(base + '/config/game.json')).status, 200)
  assert.equal((await fetch(base + '/vendor/build/three.module.js')).status, 200)
  assert.equal((await fetch(base + '/server/index.js')).status, 404)
  const a = await live(t, port, 'Horace')
  const b = await live(t, port, 'Gérald')
  a.send({ op: 'chat', text: 'En avant !' })
  await until(() => b.events.some((e) => e.text === 'En avant !'))
  a.send({ op: 'move', x: 0, z: 0.1, yaw: 0, seq: 9 })
  await until(() => b.entities.get(a.id)?.z > game.spawn.z)
  a.send({ op: 'move', x: 0, z: 0, yaw: 0, seq: 10 })
  a.send({ op: 'chat', text: '/spawn 0' })
  await until(() =>
    [...b.entities.values()].some((e) => e.kind === 'mob' && Math.abs(e.x) < 5 && e.z > 10 && e.z < 16),
  )
  const m = [...b.entities.values()].find(
    (e) => e.kind === 'mob' && Math.abs(e.x) < 5 && e.z > 10 && e.z < 16,
  )
  for (const user of [a, b]) user.send({ op: 'skill', skill: 0, target: m.id })
  await until(() => a.entities.get(a.id).xp > 0 && b.entities.get(b.id).xp > 0)
  a.send({ op: 'chat', text: '/level 5' })
  await until(() => b.entities.get(a.id).level === 5)
  a.ws.close()
  await until(() => !b.entities.has(a.id))
  proc.kill()
  await once(proc, 'exit')
  const reset = await launch(t, saveDir)
  const fresh = await live(t, reset.port, 'Horace')
  assert.equal(fresh.entities.get(fresh.id).level, 5)
  assert.equal(fresh.entities.get(fresh.id).xp, 0)
})

test('Disconnect console log includes a text reason', { timeout: 10000 }, async (t) => {
  const proc = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env,
      PORT: '0',
      HOST: '127.0.0.1',
      FROSTVALE_DEV: '1',
      FROSTVALE_SAVE_DIR: mkdtempSync(joinPath(tmpdir(), 'frostvale-save-')),
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => proc.kill())
  let output = ''
  proc.stdout.on('data', (data) => {
    output += data
  })
  await until(() => /http:\/\/127\.0\.0\.1:\d+/.test(output))
  const port = Number(output.match(/http:\/\/127\.0\.0\.1:(\d+)/)[1])
  const closeWith = async (name, finish) => {
    const ws = new WebSocket('ws://127.0.0.1:' + port)
    t.after(() => ws.terminate())
    await once(ws, 'open')
    ws.send(JSON.stringify({ op: 'join', name, race: 0, job: 0, color: '#abcdef' }))
    await until(
      () => output.includes('Personnage créé : ' + name) || output.includes('Personnage chargé : ' + name),
    )
    finish(ws)
    await once(ws, 'close')
    await until(() => output.includes('Déconnexion de jeu : ' + name))
  }
  await closeWith('Journal', (ws) => ws.close(1000))
  assert.match(output, /Déconnexion de jeu : Journal \(code 1000, fermeture normale\)\./)
  await closeWith('SansCode', (ws) => ws.close())
  assert.match(output, /Déconnexion de jeu : SansCode \(code 1005, aucun code reçu\)\./)
  await closeWith('Illisible', (ws) => ws.send('pas-du-json'))
  assert.match(output, /Déconnexion de jeu : Illisible \(code 1007, message illisible\)\./)
  await closeWith('Coupure', (ws) => ws.terminate())
  assert.match(output, /Déconnexion de jeu : Coupure \(code 1006, fermeture anormale\)\./)
})

test('The world pauses while nobody is connected', { timeout: 10000 }, async (t) => {
  const { port } = await launch(t)
  const enter = async (name) => {
    const ws = new WebSocket('ws://127.0.0.1:' + port)
    t.after(() => ws.terminate())
    let hour
    ws.on('message', (data) => {
      const msg = JSON.parse(data)
      if (msg.op === 'state') hour = msg.hour
    })
    await once(ws, 'open')
    ws.send(JSON.stringify({ op: 'join', name, race: 0, job: 0, color: '#abcdef' }))
    await until(() => hour !== undefined)
    return {
      ws,
      get hour() {
        return hour
      },
    }
  }
  const first = await enter('Pause')
  const start = first.hour
  await until(() => first.hour > start)
  const frozen = first.hour
  first.ws.close()
  await once(first.ws, 'close')
  await new Promise((resolve) => setTimeout(resolve, 700))
  const second = await enter('Pause')
  assert.ok(Math.abs(second.hour - frozen) < 0.01)
})

test('Saved character summary is available before joining', { timeout: 10000 }, async (t) => {
  const { port } = await launch(t)
  const base = 'http://127.0.0.1:' + port
  assert.deepEqual(await (await fetch(base + '/character')).json(), { character: null, characters: [] })
  assert.equal((await fetch(base + '/character?name=')).status, 200)
  assert.equal(
    (await fetch(base + '/character?name=' + encodeURIComponent('Nom trop long pour un héros'))).status,
    400,
  )
  assert.equal((await fetch(base + '/save/name-horace.json')).status, 404)
  const hero = await live(t, port, 'Horace')
  const online = await (await fetch(base + '/character?name=Horace')).json()
  assert.equal(online.character.name, 'Horace')
  assert.equal(online.character.race, 0)
  assert.equal(online.character.job, 0)
  assert.equal(online.character.level, 1)
  assert.equal(online.characters.length, 1)
  hero.ws.close()
  let saved
  for (let i = 0; i < 50; i++) {
    saved = await (await fetch(base + '/character?name=Horace')).json()
    if (saved.character?.name === 'Horace') break
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  assert.equal(saved.character.name, 'Horace')
  assert.equal(saved.character.color, '#abcdef')
  assert.equal((await (await fetch(base + '/character?name=Inconnu')).json()).character, null)
  const other = await live(t, port, 'Givre')
  other.ws.close()
  let roster
  for (let i = 0; i < 50; i++) {
    roster = await (await fetch(base + '/character?names=Horace,Givre,Inconnu')).json()
    if (roster.characters?.length === 2) break
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  assert.deepEqual(
    roster.characters.map((character) => character.name),
    ['Horace', 'Givre'],
  )
})

test(
  'Ten concurrent WebSocket peers see the same roster, join limit enforced',
  { timeout: 15000 },
  async (t) => {
    const { port } = await launch(t)
    const peers = await Promise.all(
      Array.from({ length: server.maxPlayers }, (_, i) => live(t, port, 'Barde' + i)),
    )
    await until(() => peers.every((peer) => peers.every((other) => peer.entities.has(other.id))))
    const ws = new WebSocket('ws://127.0.0.1:' + port)
    t.after(() => ws.terminate())
    await once(ws, 'open')
    ws.send(JSON.stringify({ op: 'join', job: 1, race: 0, color: '#ffaa00', name: 'Excédent' }))
    const [data] = await once(ws, 'message')
    assert.equal(JSON.parse(data).op, 'error')
    peers.forEach((peer) => peer.send({ op: 'move', x: 0, z: 1, yaw: 0, seq: 77 }))
    await until(() => peers.every((peer) => peers.every((other) => peer.entities.get(other.id)?.seq === 77)))
    peers[0].send({ op: 'chat', text: 'Pour Fort-Givre !' })
    await until(() => peers.every((peer) => peer.events.some((e) => e.text === 'Pour Fort-Givre !')))
  },
)

test('Stationary simulation blocks attacks across walls and beyond range', () => {
  const sim = new Simulation()
  const user = join(sim, 1)
  const hidden = sim.spawn(4, 0, -6),
    far = sim.spawn(4, 0, 45)
  for (const m of [hidden, far]) {
    user.send({ op: 'skill', skill: 0, target: m.id })
    assert.equal(user.p.cast, 0)
    assert.equal(user.p.resource, user.p.maxResource)
    user.send({ op: 'auto', target: m.id })
    advance(sim, 1)
    assert.equal(m.hp, m.maxHp)
  }
})

test('A fight continues when the first attacker disconnects', () => {
  const sim = new Simulation()
  const a = join(sim),
    b = join(sim)
  const m = sim.spawn(4, 0, 12)
  for (const user of [a, b]) user.send({ op: 'skill', skill: 0, target: m.id })
  assert.equal(m.aggro, a.p.id)
  sim.disconnect(a.client)
  sim.tick()
  assert.equal(m.aggro, b.p.id)
  assert(!m.returning)
  assert.equal(m.anim, 'cast')
  b.send({ op: 'move', x: 0, z: -1, yaw: Math.PI })
  advance(sim, 0.8)
  assert.equal(b.p.hp, b.p.maxHp)
  assert.equal(m.windup, 0)
})

test('Continuous travel through the inn, ruins, bridge, forest and mine', () => {
  const sim = new Simulation()
  const c = sim.connect(() => {}, true)
  sim.receive(c, { op: 'join', name: 'Guide', race: 1, job: 0, color: '#4f9fb7' })
  sim.receive(c, { op: 'chat', text: '/god' })
  const p = sim.players.get(c.id)
  // Ordinary direction inputs only, including the turns around the fountain.
  const path = [
    [0, 4],
    [-3.15, 4],
    [-3.15, -8],
    [-10, -8],
    [-3.15, -8],
    [-3.15, 0],
    [-120, 0],
    [-3.15, 0],
    [-3.15, 3.5],
    [3.1, 3.5],
    [3.1, 0],
    [120, 0],
    [3.1, 0],
    [3.1, -4],
    [0, -4],
    [0, -110],
    [0, -250],
  ]
  for (const [x, z] of path) {
    const target = { x, z }
    const step = game.speed * dt,
      budget = Math.ceil(distance(target, p) / step) + 5
    for (let i = 0; i < budget && distance(target, p) > 0.05; i++) {
      const dx = x - p.x,
        dz = z - p.z
      sim.receive(c, { op: 'move', x: dx / step, z: dz / step, yaw: Math.atan2(dx, dz) })
      sim.tick()
      assert(!blocked(p.x, p.z))
    }
    assert(distance(target, p) <= 0.05, 'Stopped at ' + p.x + ', ' + p.z + ' en route to ' + x + ', ' + z)
  }
})

test('Guards pursue intruders around walls, give no loot and return to their own posts', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim)
  assert.equal([...sim.guards.values()].filter((g) => !g.royal).length, 4)
  assert.equal([...sim.guards.values()].filter((g) => g.royal).length, 6)
  for (const g of sim.guards.values()) assert(!blocked(g.x, g.z))
  const outside = sim.spawn(0, 0, 33)
  outside.wander = 20
  advance(sim, 1)
  assert.equal(outside.hp, outside.maxHp)
  outside.z = 31
  const inside = sim.spawn(0, -10, -8)
  const royalIntruder = sim.spawn(0, 128, -664)
  royalIntruder.wander = 20
  inside.wander = 20
  inside.participants.set(a.p.id, sim.time)
  for (let n = 0; n < 10 / dt; n++) {
    sim.tick()
    for (const g of sim.guards.values()) assert(!blocked(g.x, g.z))
  }
  assert.equal(inside.hp + outside.hp + royalIntruder.hp, 0)
  assert.equal(a.p.xp, 0)
  assert.equal(a.p.profile.bag.fur, undefined)
  for (const g of sim.guards.values()) assert(distance(g, g.home) <= 0.1)
  assert(a.events.some((e) => e.op === 'hit' && e.from.startsWith('guard') && e.target === inside.id))
})

test('PvP in town mobilizes guards against the attacker only, then protects the respawn', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim),
    b = join(sim)
  const attack = { op: 'auto', target: b.p.id, pvp: true }
  a.send(attack)
  sim.tick()
  assert(b.p.hp < b.p.maxHp)
  assert(a.p.wantedUntil > sim.time && !b.p.wantedUntil)
  a.send({ op: 'auto', target: null })
  const hp = b.p.hp
  advance(sim, 6)
  assert.equal(a.p.hp, 0)
  assert(b.p.hp >= hp)
  assert.equal(b.p.xp, 0)
  assert(!b.events.some((e) => e.op === 'hit' && e.from.startsWith('guard') && e.target === b.p.id))
  a.send({ op: 'respawn' })
  b.send({ ...attack, target: a.p.id })
  assert.equal(b.p.auto, null)
  assert.equal(a.p.wantedUntil, 0)
  assert(a.p.protectedUntil > sim.time)
})

test('PvP revalidates casts, team changes and slows, and area attacks spare bystanders', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const mage = join(sim, 1),
    enemy = join(sim),
    other = join(sim)
  const p = mage.p,
    q = enemy.p
  const spell = { op: 'skill', skill: 1, target: q.id, pvp: true }
  p.profile.learned = [0, 1]
  mage.send({ ...spell, target: p.id })
  mage.send({ ...spell, target: 'guard0' })
  assert(!p.cast)
  for (const actor of [mage, enemy, other]) Object.assign(actor.p, { z: 40, y: height(actor.p.x, 40) })
  mage.send(spell)
  assert(p.cast > 0)
  mage.send({ op: 'social', kind: 'party', action: 'create' })
  mage.send({ op: 'social', kind: 'party', action: 'invite', target: q.id })
  enemy.send({ op: 'social', kind: 'party', action: 'accept', target: p.id })
  assert(p.party && p.party === q.party)
  advance(sim, 0.6)
  assert.equal(q.hp, q.maxHp)
  assert.equal(p.auto, null)
  enemy.send({ op: 'social', kind: 'party', action: 'leave' })
  p.guild = q.guild = {}
  mage.send({ op: 'auto', target: q.id, pvp: true })
  assert.equal(p.auto, null)
  p.guild = q.guild = null
  mage.send({ ...spell, skill: 2 })
  advance(sim, 0.7)
  assert(q.hp < q.maxHp && q.speed < game.speed)
  assert.equal(other.p.hp, other.p.maxHp)
  assert.equal(p.wantedUntil, 0)
  advance(sim, 3.2)
  assert.equal(q.speed, game.speed)
  q.hp = 1
  mage.send({ op: 'auto', target: q.id, pvp: true })
  sim.tick()
  assert.equal(q.hp, 0)
  assert.equal(p.auto, null)
  assert.equal(p.xp, 0)
  assert.equal(p.profile.gold, 25)
})

test('Priest spells heal by default and damage an explicitly marked PvP opponent', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim, 3),
    b = join(sim)
  b.p.hp -= 60
  b.p.recovery = 5
  const spell = { op: 'skill', skill: 0, target: b.p.id }
  const before = b.p.hp
  a.send(spell)
  advance(sim, 1.8)
  const healed = b.p.hp
  assert(healed > before && !a.p.wantedUntil)
  a.send({ ...spell, pvp: true })
  advance(sim, 0.6)
  assert(b.p.hp < healed && a.p.wantedUntil > sim.time)
})

test('A charge cannot harm an ally or cross a wall, but reaches an exposed opponent', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim),
    b = join(sim)
  a.p.profile.learned = [0]
  const charge = { op: 'skill', skill: 1, target: b.p.id, pvp: true }
  Object.assign(b.p, { x: 0, z: -5 })
  a.send(charge)
  assert(!a.p.charge)
  b.p.z = 20
  a.p.guild = b.p.guild = {}
  a.send(charge)
  assert(!a.p.charge)
  a.p.guild = b.p.guild = null
  a.send(charge)
  assert(a.p.charge)
  advance(sim, 0.3)
  assert(!a.p.charge && b.p.hp < b.p.maxHp && a.p.z > 17)
})
