import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Simulation } from '../server/sim.js'
import { Moderation } from '../server/moderation.js'
import { packetGroup } from '../server/packets.js'
import { limits } from '../server/security.js'
import rules from '../config/moderation.json' with { type: 'json' }

const directory = () => mkdtempSync(join(tmpdir(), 'frost-moderation-'))
function enter(sim, name, account, staff = false) {
  const messages = []
  const c = sim.connect((m) => messages.push(m), false, undefined, account, staff ? ['game-master'] : [])
  const send = (msg) => sim.receive(c, msg)
  send({ op: 'join', name, race: 0, job: 0, color: '#abcdef' })
  const inspect = (id, query = '') => {
    send({ op: 'gm', action: 'inspect', view: 'security', id, query })
    return messages.at(-1)
  }
  const decide = (id, decision, reason = 'review') =>
    send({ op: 'gm', action: 'moderate', id, decision, reason })
  return { c, send, inspect, decide, messages, p: sim.players.get(c.id), id: c.moderation?.id }
}

test('Successful GM inspections stay quiet while refusals and decisions are logged', () => {
  const events = []
  const sim = new Simulation({ onEvent: (event) => events.push(event) })
  const gm = enter(sim, 'Alba', 'staff', true)
  const user = enter(sim, 'Borin', 'guest')
  gm.inspect()
  gm.inspect(user.id)
  user.inspect()
  gm.decide(user.id, 'warn')
  assert.deepEqual(
    events.filter((event) => event.type === 'gm'),
    [
      { type: 'gm', actor: user.c.id, action: 'inspect', accepted: false },
      { type: 'gm', actor: gm.c.id, action: 'moderate', accepted: true },
    ],
  )
})

test('Only authorized staff see alerts, bounded histories and opaque case IDs', () => {
  const sim = new Simulation()
  const gm = enter(sim, 'Alba', 'staff-secret', true)
  const user = enter(sim, 'Borin', 'account-secret')
  const other = enter(sim, 'Luc', 'other-secret')
  assert.equal(user.inspect().op, 'error')
  user.decide(other.id, 'kick')
  assert(sim.players.has(other.p.id))
  gm.decide(gm.id, 'kick')
  assert.equal(gm.messages.at(-1).op, 'error')
  for (let i = 0; i < limits.alertScore * 3; i++) user.c.safety.signal('impossible', performance.now())
  assert.equal(gm.messages.filter((m) => m.text?.startsWith('Sécurité')).length, 1)
  assert.equal(other.messages.length, 1)
  const list = gm.inspect(undefined, 'bor')
  assert.equal(list.total, 1)
  assert.equal(list.rows[0].id, user.id)
  const { detail } = gm.inspect(user.id)
  assert(detail.score >= limits.alertScore)
  assert(!JSON.stringify([list, detail]).includes('secret'))
  assert(!JSON.stringify(detail).includes(user.c.moderation.key))
  assert.equal(detail.events[0].count, 2 + limits.alertScore * 3)
  assert(sim.players.has(user.p.id))
  gm.decide(user.id, 'dismiss')
  assert.equal(gm.inspect(user.id).detail.score, 0)
  assert.equal(gm.inspect(user.id).detail.events[0].actor, 'Alba')
  for (let n = 0; n < rules.historySize + 5; n++)
    user.c.safety.signal(n % 2 ? 'impossible' : 'replays', performance.now())
  assert.equal(gm.inspect(user.id).detail.events.length, rules.historySize)
  sim.disconnect(user.c)
  sim.moderation.sweep(Date.now() + rules.retentionDays * 86400000 + 1)
  assert.equal(gm.inspect(user.id).detail, null)
})

test('Staff can warn, observe invisibly and kick without blocking another session', () => {
  const sim = new Simulation()
  const gm = enter(sim, 'Alba', 'staff', true)
  const user = enter(sim, 'Borin', null)
  gm.decide(user.id, 'observe')
  assert(gm.p.hidden)
  assert.equal(gm.p.x, user.p.x)
  gm.decide(user.id, 'warn', 'conduct')
  assert.match(user.messages.at(-1).text, /Avertissement/)
  gm.decide(user.id, 'ban')
  assert.equal(gm.messages.at(-1).op, 'error')
  gm.decide(user.id, 'kick')
  assert(!sim.players.has(user.p.id))
  const next = enter(sim, 'Borin', null)
  assert(next.p)
  assert.equal(gm.inspect(next.id).detail.events[0].kind, 'kick')
})

test('Manual suspensions and bans follow the account across heroes, restart and appeal', async () => {
  const saveDir = directory()
  const sim = new Simulation({ saveDir })
  const gm = enter(sim, 'Alba', 'staff', true)
  const user = enter(sim, 'Borin', 'private-account')
  gm.decide(user.id, 'suspend', 'abuse')
  await sim.moderation.flush()
  assert(!sim.players.has(user.p.id))
  assert(!sim.moderation.failed)
  const until = gm.inspect(user.id).detail.block.until
  assert(sim.moderation.blocked('private-account', until - 1))
  assert(!sim.moderation.blocked('private-account', until))
  assert(!readFileSync(join(saveDir, '.moderation'), 'utf8').includes('private-account'))
  const restarted = new Simulation({ saveDir })
  const staff = enter(restarted, 'Alba', 'staff', true)
  assert(!enter(restarted, 'Autre', 'private-account').p)
  assert(enter(restarted, 'Liam', 'different').p)
  staff.decide(user.id, 'lift')
  const next = enter(restarted, 'Autre', 'private-account')
  assert(next.p)
  assert.equal(next.id, user.id)
  staff.decide(next.id, 'ban', 'conduct')
  await restarted.moderation.flush()
  const persisted = new Moderation(saveDir)
  persisted.sweep(Date.now() + rules.retentionDays * 86400000 + 1)
  assert(persisted.blocked('private-account'))
  assert.equal(persisted.ids.get(next.id).block.actor, 'Alba')
  staff.decide(next.id, 'lift')
  await restarted.moderation.flush()
  assert(!new Moderation(saveDir).blocked('private-account'))
})

test('Invalid commands and unsafe moderation storage fail closed', () => {
  const msg = { op: 'gm', action: 'moderate', decision: 'ban', id: 'case', reason: 'abuse' }
  assert.equal(packetGroup(msg), 'gm')
  assert.equal(packetGroup({ ...msg, account: 'x' }), null)
  assert.equal(packetGroup({ ...msg, reason: undefined }), null)
  const sim = new Simulation({ saveDir: directory() })
  const gm = enter(sim, 'Alba', 'staff', true)
  const user = enter(sim, 'Borin', 'guest')
  gm.decide(user.id, 'ban', 'unknown')
  gm.decide(user.id, 'invented')
  gm.decide('unknown', 'ban')
  assert(sim.players.has(user.p.id))
  const dir = directory()
  writeFileSync(join(dir, 'bad'), '{}')
  symlinkSync(join(dir, 'bad'), join(dir, '.moderation'))
  assert.throws(() => new Moderation(dir), /Invalid moderation/)
})

test('A failed moderation write preserves pending data for retry', async () => {
  const saveDir = directory()
  const sim = new Simulation({ saveDir })
  const user = enter(sim, 'Borin', 'guest')
  user.c.safety.signal('replays', performance.now())
  sim.moderation.dir = join(saveDir, 'missing')
  await sim.moderation.flush()
  assert(sim.moderation.failed && sim.moderation.dirty)
  sim.moderation.dir = saveDir
  await sim.moderation.flush()
  assert(!sim.moderation.failed)
  assert.equal(new Moderation(saveDir).ids.get(user.id).events[0].kind, 'replays')
})

test('Full case history evicts inactive reports and preserves active bans', async () => {
  const saveDir = directory()
  const sim = new Simulation({ saveDir })
  const staff = enter(sim, 'Alba', 'staff', true)
  const banned = enter(sim, 'Borin', 'guest')
  staff.decide(banned.id, 'ban', 'conduct')
  await sim.moderation.flush()
  const registry = sim.moderation
  for (let n = 0; n < rules.maxCases + 2; n++) {
    const client = { account: 'test-' + n }
    registry.attach(client, { name: 'Hero' + n, gm: false })
    client.safety.signal('impossible', performance.now())
    registry.detach(client)
  }
  assert.equal(registry.saved.size, rules.maxCases)
  await registry.flush()
  const restored = new Moderation(saveDir)
  assert.equal(restored.records.size, rules.maxCases)
  assert(restored.blocked('guest'))
  assert.equal(restored.view({}, { query: 'Hero0' }).total, 0)
})

test('Staff protection survives logout and restart when the case is retained', async () => {
  const saveDir = directory()
  const sim = new Simulation({ saveDir })
  const gm = enter(sim, 'Alba', 'staff', true)
  gm.c.safety.signal('impossible', performance.now())
  sim.disconnect(gm.c)
  await sim.moderation.flush()
  const restarted = new Simulation({ saveDir })
  const second = enter(restarted, 'Sol', 'second', true)
  assert(second.inspect(gm.id).detail.protected)
  second.decide(gm.id, 'ban', 'conduct')
  assert.equal(second.messages.at(-1).op, 'error')
  assert(!restarted.moderation.blocked('staff'))
})
