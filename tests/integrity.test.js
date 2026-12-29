import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { spawn } from 'node:child_process'
import { WebSocket } from 'ws'
import { Simulation } from '../server/sim.js'
import { AccountLimits, AccountSafety, limits, metrics } from '../server/security.js'
import { packetGroup } from '../server/packets.js'
import { restoreRestrictions } from '../server/restrictions.js'
import { harvest } from '../server/economy.js'
import { recordCatch } from '../server/fishing.js'
import { rewardKill } from '../server/progression.js'
import { monsters } from '../server/data.js'

const hero = { op: 'join', name: 'Astrid', race: 0, job: 0, color: '#abcdef', transactions: true }
function enter(sim, params = {}) {
  const messages = []
  const c = sim.connect((m) => messages.push(m), false, undefined, 'one')
  const send = (msg) => sim.receive(c, msg)
  send({ ...hero, ...params })
  const p = sim.players.get(c.id)
  assert(p)
  return { c, p, send, messages, sim }
}

test('Restrictions survive immediate reload and restart and expire offline', async () => {
  const saveDir = mkdtempSync(join(tmpdir(), 'frost-reload-'))
  const sim = new Simulation({ saveDir, asyncSaves: true })
  const { p, c } = enter(sim)
  p.cd[3] = 12
  p.recovery = 7
  p.wantedUntil = sim.time + 15
  p.protectedUntil = sim.time + 7
  p.foodUntil = sim.time + 5
  p.travelAt = sim.time + 5
  p.wellUntil = new Map([[0, sim.time + 100]])
  sim.disconnect(c)
  const again = enter(sim)
  assert(again.p.cd[3] > 0 && again.p.cd[3] <= 12)
  await sim.store.writer.running
  const restarted = new Simulation({ saveDir, asyncSaves: true })
  const back = enter(restarted)
  for (const key of ['wantedUntil', 'protectedUntil', 'foodUntil', 'travelAt'])
    assert(back.p[key] > restarted.time, key)
  assert(back.p.wellUntil.get(0) > restarted.time)
  assert(back.p.recovery > 0)
  const other = enter(new Simulation({ saveDir }), { name: 'Borin' })
  assert.equal(other.p.wantedUntil, 0)
  assert.equal(other.p.cd[3], 0)
  restoreRestrictions(
    other.sim,
    other.p,
    other.c,
    { at: 1000, cd: [999, -1, NaN], recovery: 3, wantedUntil: 1 },
    3000,
  )
  assert(Math.abs(other.p.cd[0] - 0.4) < 1e-6)
  assert.deepEqual(other.p.cd.slice(1), [0, 0, 0])
  assert.equal(other.p.recovery, 1)
  assert.equal(other.p.wantedUntil, 0)
})

test('Numbered listings cannot be reused, downgraded or replayed after a cast or reconnect', () => {
  const sim = new Simulation()
  const { p, c, send, messages } = enter(sim)
  const { x, y, z } = sim.npcs.get('n2')
  Object.assign(p, { x, y, z })
  p.profile.bag.bread = 5
  const list = { op: 'action', action: 'list', item: 'bread', quantity: 1, price: 7, target: 'n2' }
  const tx = { ...list, epoch: messages.find((m) => m.op === 'welcome').epoch, tx: 1 }
  assert.equal(packetGroup(tx), 'market')
  assert.equal(packetGroup({ ...tx, tx: 0 }), null)
  assert.equal(packetGroup({ ...tx, epoch: 'bad' }), null)
  send(tx)
  send(tx)
  send(list)
  assert.equal(p.profile.bag.bread, 4)
  p.cast = 1
  send({ ...tx, tx: 2 })
  p.cast = 0
  send({ ...tx, tx: 2 })
  assert.equal(sim.lots.size, 1)
  send({ ...tx, tx: 3 })
  assert.equal(sim.lots.size, 2)
  sim.disconnect(c)
  const next = enter(sim)
  Object.assign(next.p, { x, y, z })
  next.send(tx)
  assert.equal(sim.lots.size, 0)
  sim.disconnect(next.c)
  const legacy = enter(sim, { transactions: false })
  Object.assign(legacy.p, { x, y, z })
  legacy.send(list)
  assert.equal(sim.lots.size, 1)
})

test('Harvest and loot validate capacity before debiting or consuming a reward', () => {
  const sim = new Simulation()
  const { p } = enter(sim)
  const profile = p.profile
  const node = { item: 'fish', hp: 1 }
  profile.bag.fish = limits.maxBalance
  const reward = { node, quantity: 1, gold: 0 }
  harvest(sim, p, reward)
  assert.equal(node.hp, 1)
  assert.equal(profile.fishing.total, 0)
  profile.bag.fish = 0
  harvest(sim, p, reward)
  harvest(sim, p, reward)
  assert.equal(profile.fishing.total, 1)
  assert.equal(profile.bag.fish, 1)
  profile.fishing.total = limits.maxBalance
  profile.fishing.useBait = true
  profile.bag.bait = 2
  const before = structuredClone(profile.fishing)
  assert.equal(
    recordCatch(sim, p, 'fish', 0, () => 0),
    null,
  )
  assert.equal(profile.bag.bait, 2)
  assert.deepEqual(profile.fishing, before)
  profile.bag[monsters[0].loot] = limits.maxBalance
  const gold = profile.gold
  rewardKill(sim, p, { type: 0, tier: 0, boss: true })
  assert.equal(profile.gold, gold)
  assert(!profile.bag.crown)
})

test('Account penalties survive reconnects and expire independently of movement', () => {
  const table = new AccountLimits()
  const a = table.acquire('a', 0)
  assert(a.take('craft', 0, 1))
  assert(!a.take('craft', 1, 1))
  assert(!table.acquire('a', 2).take('craft', 2))
  assert(a.take('move', 2))
  assert(table.acquire('b', 2).take('craft', 2))
  for (let i = 2; i < limits.maxConnectionsPerWindow; i++) assert.equal(table.acquire('a', 3), a)
  assert.equal(table.acquire('a', 4), null)
  assert.equal(table.acquire('a', limits.reconnectWindowMs), a)
  a.active = true
  table.sweep(limits.accountRetentionMs + limits.reconnectWindowMs)
  assert.equal(table.size, 1)
  a.active = false
  table.sweep(limits.accountRetentionMs + limits.reconnectWindowMs)
  assert.equal(table.size, 0)
})

test('Timing patterns and score decay never deny legitimate actions', () => {
  const safety = new AccountSafety()
  const before = metrics.harvestPatterns
  for (let i = 0; i < limits.harvestSamples - 1; i++) safety.observeHarvest(0, i)
  safety.observeHarvest(1, 100)
  assert.equal(metrics.harvestPatterns, before)
  for (let i = 0; i < limits.harvestSamples; i++) safety.observeHarvest(0, 200 + i)
  assert.equal(metrics.harvestPatterns, before + 1)
  for (let i = 0; i < limits.alertScore; i++) safety.signal('impossible', 500)
  assert(safety.scoreAt(500) >= limits.alertScore)
  assert(safety.take('harvest', 501))
  assert.equal(safety.scoreAt(500 + limits.alertScore * 2 * limits.decayMs), 0)
})

test('WebSocket reconnect quota follows the hero in local mode', { timeout: 15000 }, async (t) => {
  const child = spawn(process.execPath, ['server/index.js'], {
    env: { ...process.env, PORT: '0', HOST: '127.0.0.1', FROSTVALE_SAVE: '0', FROSTVALE_DEV: '0' },
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => {
    if (child.exitCode === null) child.kill('SIGKILL')
  })
  const [line] = await once(child.stdout, 'data')
  const url = line
    .toString()
    .match(/http:\/\/\S+/)[0]
    .replace('http', 'ws')
  async function connect(name) {
    const ws = new WebSocket(url)
    t.after(() => ws.terminate())
    await once(ws, 'open')
    ws.send(JSON.stringify({ ...hero, name }))
    const [data] = await once(ws, 'message')
    ws.close()
    await once(ws, 'close')
    return JSON.parse(data)
  }
  for (let i = 0; i < limits.maxConnectionsPerWindow; i++) assert((await connect('Astrid')).epoch)
  assert.equal((await connect('Astrid')).op, 'error')
  assert.equal((await connect('Borin')).op, 'welcome')
  const closed = once(child, 'exit')
  child.kill('SIGTERM')
  assert.deepEqual(await closed, [0, null])
})

test('Dismissing a pet and reconnecting does not renew its gathering action', () => {
  const sim = new Simulation({ saveDir: mkdtempSync(join(tmpdir(), 'frost-pet-')) })
  const { p, send, c } = enter(sim, { transactions: false })
  sim.pets.get(p.pet).gather = 5
  send({ op: 'action', action: 'dismiss' })
  sim.disconnect(c)
  const next = enter(sim, { transactions: false })
  assert(!next.p.pet)
  next.send({ op: 'action', action: 'summon' })
  assert(sim.pets.get(next.p.pet).gather > 0)
})

test('An inconsistent market reservation cannot pay the buyer or seller', () => {
  const sim = new Simulation()
  const { p, send, c } = enter(sim, { transactions: false })
  const buyer = sim.connect(() => {})
  sim.receive(buyer, { ...hero, name: 'Borin', transactions: false })
  const other = sim.players.get(buyer.id)
  const { x, y, z } = sim.npcs.get('n2')
  for (const player of [p, other]) Object.assign(player, { x, y, z })
  send({ op: 'action', action: 'list', item: 'bread', quantity: 1, price: 7, target: 'n2' })
  const lot = sim.lots.values().next().value
  lot.quantity = 2
  sim.receive(buyer, { op: 'action', action: 'purchase', id: lot.id, target: 'n2' })
  assert.equal(p.profile.gold, 25)
  assert.equal(other.profile.gold, 25)
  assert.equal(other.profile.bag.bread, 1)
  assert.equal(sim.lots.size, 1)
  sim.disconnect(c)
  assert.equal(p.profile.bag.bread, 1)
  assert.equal(sim.lots.size, 0)
})
