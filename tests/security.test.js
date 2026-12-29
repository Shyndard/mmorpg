import { get } from 'node:http'
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  symlinkSync,
  mkdirSync,
  renameSync,
  existsSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WebSocket } from 'ws'
import { Simulation } from '../server/sim.js'
import { server } from '../server/data.js'
import { packetGroup } from '../server/packets.js'
import { Budget, Addresses, limits, metrics } from '../server/security.js'
import { SaveQueue, recover } from '../server/storage.js'
import { heroKey, readSave, snapshot, applySave, migrateLegacyAccount, SaveIndex, saveKey } from '../server/save.js'
import quests from '../config/quests.json' with { type: 'json' }

const directory = () => mkdtempSync(join(tmpdir(), 'frost-security-'))
const hero = (name) => ({ op: 'join', name, race: 0, job: 0, color: '#abcdef' })
const enter = (sim, name, account = null) => {
  const client = sim.connect(() => {}, false, undefined, account)
  const send = (msg) => sim.receive(client, msg)
  send(hero(name))
  return { client, send, p: sim.players.get(client.id) }
}
const move = { op: 'move', x: 1, z: 0, yaw: 0, seq: 1 }

test('Only bounded client intentions reach the simulation', () => {
  for (const msg of [
    null,
    1,
    'ping',
    [],
    {},
    Object.create(move),
    { op: 42 },
    { op: 'dev' },
    { ...move, x: 1e6 },
    { ...move, x: NaN },
    { ...move, yaw: Infinity },
    { ...move, seq: -1 },
    { ...move, seq: 1.2 },
    { ...move, y: 0 },
    { ...hero('Test'), entitlements: ['game-master'] },
    { op: 'chat', text: 'a'.repeat(server.chatLength + 1) },
    JSON.parse('{"op":"ping","t":1,"__proto__":{}}'),
    { op: 'action', action: 'buy', quantity: 1, item: 'bread' },
    { op: 'gm', action: 'editPlayer', target: 'p1', petTasks: { guard: true, admin: true } },
    { op: 'gm', action: 'editPlayer', target: 'p1', bag: { constructor: 1 } },
  ])
    assert.equal(packetGroup(msg), null)
  for (const quantity of [-1, 0, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1, '1'])
    assert.equal(packetGroup({ op: 'action', action: 'list', item: 'bread', price: 1, quantity }), null)
  assert.equal(packetGroup(move), 'move')
  assert.equal(packetGroup({ ...hero('Héros'), kind: 'player', stream: 2, delta: true }), 'join')
  assert.equal(packetGroup({ op: 'gm', action: 'editPlayer', target: 'p1', bag: { bread: 1 } }), 'gm')
})
test('Penalty grows, recovers and expires independently of movement', () => {
  const addresses = new Addresses()
  const b = addresses.acquire('local', 0)
  for (let i = 0; i < limits.maxStrikes; i++) {
    const at = b.buckets.chat?.until ?? 0
    assert(b.take('chat', at, 1))
    assert(!b.take('chat', at, 1))
    assert.equal(b.buckets.chat.until - at, limits.penaltyMs * 2 ** i)
    assert(b.take('move', at))
  }
  assert(b.severe('chat'))
  assert(b.take('chat', b.buckets.chat.until + limits.recoveryMs))
  assert(!b.severe('chat'))
  addresses.sweep(limits.idleMs)
  assert.equal(addresses.size, 0)
})
test(
  'HTTP policy, socket cap, oversized frames, repeated invalid or excessive packets',
  { timeout: 15000 },
  async (t) => {
    const child = spawn(process.execPath, ['server/index.js'], {
      env: { ...process.env, PORT: '0', HOST: '127.0.0.1', FROSTVALE_SAVE: '0', FROSTVALE_DEV: '0' },
      stdio: ['ignore', 'pipe', 'inherit'],
    })
    t.after(() => child.kill())
    const [line] = await once(child.stdout, 'data')
    const base = line.toString().match(/http:\/\/\S+/)[0]
    const res = await fetch(base)
    assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/)
    assert.equal((await fetch(base, { headers: { 'X-Forwarded-For': '127.0.0.1' } })).status, 403)
    assert.equal((await fetch(base, { method: 'POST', body: 'x' })).status, 413)
    const url = base.replace('http', 'ws')
    const open = async () => {
      const ws = new WebSocket(url)
      t.after(() => ws.terminate())
      await once(ws, 'open')
      return ws
    }
    async function refused(options, status) {
      const ws = new WebSocket(url, options)
      const [, res] = await once(ws, 'unexpected-response')
      res.resume()
      assert.equal(res.statusCode, status)
    }
    await refused({ origin: 'http://example.invalid' }, 403)
    await refused({ headers: { host: 'example.invalid' } }, 403)
    for (const [packet, count, expected] of [
      ['x'.repeat(limits.maxPayload + 1), 1, 1009],
      ['[]', 6, 1008],
      ['{"op":"ping","t":0}', server.maxPacketsPerSecond + 1, 1008],
    ]) {
      const ws = await open()
      const closed = once(ws, 'close')
      for (let i = 0; i < count; i++) ws.send(packet)
      assert.equal((await closed)[0], expected)
    }
    for (let i = 0; i < limits.perIp; i++) await open()
    await refused({}, 429)
  },
)
test('Account and hero exclusivity, stale handles and server-only privileges', async () => {
  const sim = new Simulation({ saveDir: directory(), asyncSaves: true })
  const a = enter(sim, 'Élo', 'one')
  assert(!enter(sim, 'Bis', 'one').p)
  assert(!enter(sim, 'Élo', 'two').p)
  a.send({ op: 'gm', action: 'god' })
  assert(!a.p.god)
  sim.disconnect(a.client)
  assert(!enter(sim, 'E\u0301lo', 'two').p)
  const b = enter(sim, 'Élo', 'one')
  a.send({ op: 'chat', text: '/god' })
  sim.receive({ ...b.client, dev: true }, { op: 'chat', text: '/god' })
  assert(!b.p.god)
  assert.notEqual(heroKey('A B'), heroKey('A_20B'))
  await sim.store.writer.running
})
function approach(sim, p, id) {
  const { x, y, z } = sim.npcs.get(id)
  Object.assign(p, { x, y, z })
}
test('A sale and quest pay once through disconnect, immediate reconnect and restart', async (t) => {
  const saveDir = directory()
  const sim = new Simulation({ saveDir, asyncSaves: true })
  const a = enter(sim, 'Vente', 'one'),
    b = enter(sim, 'Achat', 'two')
  for (const { p } of [a, b]) approach(sim, p, 'n2')
  const list = { op: 'action', action: 'list', item: 'bread', quantity: 1, price: 7, target: 'n2' }
  a.send(list)
  a.send(list)
  assert.equal(sim.lots.size, 1)
  const purchase = { op: 'action', action: 'purchase', id: sim.lots.keys().next().value, target: 'n2' }
  a.p.profile.gold = limits.maxBalance
  b.send(purchase)
  assert.equal(b.p.profile.gold, 25)
  a.p.profile.gold = 25
  b.send(purchase)
  b.send(purchase)
  sim.disconnect(a.client)
  const again = enter(sim, 'Vente', 'one')
  assert.equal(again.p.profile.gold, 32)
  assert(!again.p.profile.bag.bread)
  assert.equal(b.p.profile.bag.bread, 2)
  assert.equal(b.p.profile.gold, 18)
  const q = quests[0]
  const claim = { op: 'action', action: 'claim', index: 0, target: q.npc }
  approach(sim, again.p, q.npc)
  again.p.profile.quests[0] = q.count
  again.send(claim)
  sim.disconnect(again.client)
  const back = enter(sim, 'Vente', 'one')
  approach(sim, back.p, q.npc)
  back.send(claim)
  assert.equal(back.p.profile.gold, 32 + q.gold)
  await sim.store.writer.running
  assert(!sim.store.writer.failed)
  const restart = new Simulation({ saveDir, asyncSaves: true })
  assert.equal(enter(restart, 'Vente', 'one').p.profile.gold, 32 + q.gold)
  assert.equal(enter(restart, 'Achat', 'two').p.profile.bag.bread, 2)
  t.diagnostic('Last save batch ms ' + metrics.saveMs.toFixed(2))
})
test('A verified IAM login adopts the matching legacy account save', async () => {
  const dir = directory()
  const legacy = {
    version: 2,
    characters: [
      {
        version: 1,
        name: 'Givre',
        race: 0,
        job: 0,
        color: '#abcdef',
        level: 3,
        xp: 10,
        hp: 20,
        resource: 10,
        x: 0,
        z: 10,
        yaw: 0,
        profile: { gold: 40, bag: {}, learned: [], gear: {}, quests: [] },
      },
    ],
  }
  writeFileSync(join(dir, 'account-remi.json'), JSON.stringify(legacy))
  const account = 'oidc-' + 'a'.repeat(64)
  const store = new SaveIndex(dir)
  assert.equal(readSave(store, account, 'Givre'), null)
  assert.equal(migrateLegacyAccount(store, 'remi', account), true)
  assert.equal(existsSync(join(dir, 'account-remi.json')), false)
  assert.equal(existsSync(join(dir, saveKey(account, 'Givre') + '.json')), true)
  assert.equal(readSave(store, account, 'Givre').name, 'Givre')
  assert.equal(migrateLegacyAccount(store, 'remi', account), false)
  writeFileSync(join(dir, 'account-xavier.json'), JSON.stringify(legacy))
  assert.equal(migrateLegacyAccount(store, 'xavier', account), false)
  assert.equal(existsSync(join(dir, 'account-xavier.json')), true)
  await store.writer.running
})
test('Unreadable files, links and out-of-range profile fields fail safely', () => {
  const dir = directory(),
    file = join(dir, 'name-broken.json')
  for (const bad of ['{', 'null', '[]', '{"constructor":1}', '{"version":2,"characters":[null]}']) {
    writeFileSync(file, bad)
    assert.equal(readSave(dir, null, 'Broken'), false)
  }
  symlinkSync(file, join(dir, 'name-link.json'))
  assert.equal(readSave(dir, null, 'Link'), false)
  const { p } = enter(new Simulation(), 'Rive')
  const data = snapshot(p)
  Object.assign(data.profile, {
    learned: [9999, 0, 0],
    bag: { bread: -1, fake: 7 },
    gold: Number.MAX_SAFE_INTEGER,
    familiars: ['constructor'],
    quests: [999],
  })
  applySave(p, data)
  assert.deepEqual(p.profile.learned, [])
  assert.deepEqual(p.profile.bag, {})
  assert.equal(p.profile.gold, 25)
  assert.equal(p.profile.quests[0], 0)
})
test('Atomic queue retains failed writes and replays interrupted batches', async () => {
  const dir = directory(),
    name = 'name-test.json',
    path = join(dir, name)
  const writer = new SaveQueue(dir)
  assert.throws(() => writer.put('../bad.json', {}))
  mkdirSync(path)
  writer.put(name, { revision: 1 })
  await writer.running
  assert(writer.failed)
  assert(existsSync(join(dir, '.pending')))
  renameSync(path, join(dir, 'old'))
  recover(dir)
  assert.equal(JSON.parse(readFileSync(path)).revision, 1)
  writer.put(name, { revision: 2 })
  writer.put(name, { revision: 3 })
  assert.equal(writer.pending.size, 1)
  await writer.retry()
  assert(!writer.failed)
  assert.equal(JSON.parse(readFileSync(path)).revision, 3)
  assert(!existsSync(join(dir, '.pending')))
})
test('Bounded load sample across 64 heroes', (t) => {
  const sim = new Simulation(),
    old = server.maxPlayers
  server.maxPlayers = 64
  try {
    const peers = Array.from({ length: 64 }, (_, i) => enter(sim, 'Player' + i))
    assert.equal(sim.players.size, 64)
    const b = new Budget(),
      start = performance.now()
    let rejected = 0
    for (let i = 0; i < 50000; i++) if (!b.take(packetGroup(move), 0)) rejected++
    assert.equal(rejected, 50000 - limits.rates.move)
    const elapsed = performance.now() - start
    for (let i = 0; i < 10; i++) {
      for (const peer of peers) peer.send(move)
      sim.tick()
    }
    const samples = sim.timings.samples.map((s) => s.total)
    t.diagnostic(
      `50000 checks in ${elapsed.toFixed(2)} ms, ${rejected} rejected. 64 heroes tick avg ${(samples.reduce((a, b) => a + b) / samples.length).toFixed(2)} ms max ${Math.max(...samples).toFixed(2)} ms`,
    )
  } finally {
    server.maxPlayers = old
  }
})

test('Production accepts only the configured TLS proxy and canonical host', { timeout: 10000 }, async (t) => {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: {
      ...process.env,
      PORT: '0',
      HOST: '127.0.0.1',
      FROSTVALE_PRODUCTION: '1',
      FROSTVALE_PROXY_IPS: '127.0.0.1',
      FROSTVALE_SAVE: '0',
      IAM_ISSUER: 'https://issuer.invalid/',
      IAM_CLIENT_ID: 'test',
      IAM_CLIENT_SECRET: 'fixture',
      IAM_REDIRECT_URI: 'https://game.invalid/auth/callback',
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => child.kill())
  const [line] = await once(child.stdout, 'data')
  const base = line.toString().match(/http:\/\/\S+/)[0]
  const headers = { host: 'game.invalid', 'x-forwarded-for': '192.0.2.3', 'x-forwarded-proto': 'https' }
  const probe = (extra = {}) =>
    new Promise((resolve, reject) => {
      get(base + '/auth/session', { headers: { ...headers, ...extra } }, (res) => {
        res.resume()
        resolve(res)
      }).on('error', reject)
    })
  const response = await probe()
  assert.equal(response.statusCode, 200)
  assert.match(response.headers['strict-transport-security'], /max-age/)
  for (const bad of [
    { host: 'other.invalid' },
    { 'x-forwarded-proto': 'http' },
    { 'x-forwarded-for': '192.0.2.2, 192.0.2.3' },
    { origin: 'https://other.invalid' },
  ])
    assert.equal((await probe(bad)).statusCode, 403)
  assert.equal((await fetch(base + '/healthz')).status, 200)
  assert.equal((await fetch(base + '/character')).status, 403)
})
