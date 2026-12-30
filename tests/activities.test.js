import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Simulation } from '../server/sim.js'
import { hit } from '../server/combat.js'
import { activities, blocked, height, places, canUseProp } from '../shared/world.js'
import { nearWell, nearRelay } from '../shared/geography.js'
import { localActivity } from '../shared/activities.js'
import rules from '../config/activities.json' with { type: 'json' }
import expeditions from '../config/expeditions.json' with { type: 'json' }

function connect(sim, name = 'Alix') {
  const c = sim.connect(() => {})
  sim.receive(c, { op: 'join', job: 0, race: 0, name, color: '#abcdef' })
  const p = sim.players.get(c.id)
  const use = (index, slot) => sim.receive(c, { op: 'action', action: 'activity', index, slot })
  function visit(a, slot) {
    const prop = a.steps[slot]
    for (let i = 0; i < 16; i++) {
      const x = prop.x + 2.25 * Math.sin((i * Math.PI) / 8),
        z = prop.z + 2.25 * Math.cos((i * Math.PI) / 8)
      const point = { x, z, y: height(x, z) }
      if (
        blocked(x, z) ||
        nearWell(point) >= 0 ||
        nearRelay(point) >= 0 ||
        !canUseProp(point, prop) ||
        localActivity(point) !== a
      )
        continue
      Object.assign(p, point)
      return use(a.index, slot)
    }
    assert.fail('No approach to ' + prop.label)
  }
  return { c, p, use, visit }
}

test('Each named place and grove has reachable props and a completable activity with one payout', () => {
  assert.deepEqual(new Set(activities.map((a) => a.center)), new Set([...places, ...expeditions.groves]))
  const sim = new Simulation()
  const { p, visit } = connect(sim)
  for (const a of activities) {
    for (const obj of [...a.steps, ...a.scenery]) assert.ok(blocked(obj.x, obj.z), obj.type)
    const order = a.mode === 'collect' ? [2, 0, 1] : [0, 1, 2]
    visit(a, order[0])
    if (a.mode === 'hunt') {
      const nearby = [...sim.mobs.values()].filter(
        (mob) =>
          mob.hp &&
          !mob.boss &&
          !mob.mega &&
          !mob.instance &&
          (mob.world ?? 'frostvale') === (p.world ?? 'frostvale') &&
          Math.hypot(mob.x - a.center.x, mob.z - a.center.z) < rules.huntRadius,
      )
      assert.ok(nearby.length >= rules.kills)
      visit(a, 1)
      const state = p.profile.activities[a.index]
      assert.deepEqual(state.done, [0])
      const distant = sim.spawn(0, 40, 40)
      Object.assign(p, distant.origin)
      hit(sim, p, distant, 100000)
      assert.equal(state.kills, undefined)
      for (const mob of nearby.slice(0, rules.kills)) {
        Object.assign(p, mob.origin)
        hit(sim, p, mob, 100000)
      }
      assert.equal(state.kills, rules.kills)
    }
    visit(a, order[1])
    const gold = p.profile.gold
    visit(a, order[2])
    assert.ok(p.profile.activities[a.index]?.readyAt > Date.now(), a.title)
    visit(a, order[0])
    visit(a, order[2])
    assert.equal(p.profile.gold, gold + a.gold)
  }
})

test('Activity steps reject remote, forged, out-of-order, expired and occupied attempts', () => {
  const sim = new Simulation()
  const { p, use, visit } = connect(sim)
  const route = activities.find((a) => a.mode === 'route')
  for (const index of [route.index, -1, null, {}, 'constructor']) use(index, 0)
  visit(route, 2)
  for (const key of ['instance', 'noclip', 'charge', 'auto', 'cast', 'gathering', 'vy']) {
    p[key] = 1
    visit(route, 0)
    p[key] = null
  }
  p.hp = 0
  visit(route, 0)
  p.hp = p.maxHp
  use(route.index, '0')
  assert.deepEqual(p.profile.activities, {})
  const puzzle = activities.find((a) => a.mode === 'riddle')
  visit(puzzle, 0)
  visit(puzzle, 2)
  assert.equal(p.profile.activities[puzzle.index], undefined)
  const race = activities.find((a) => a.mode === 'race')
  visit(race, 0)
  visit(race, 1)
  const first = p.profile.activities[race.index]
  first.until = Date.now() - 1
  visit(race, 2)
  assert.equal(first.readyAt, undefined)
  visit(race, 0)
  assert.deepEqual(p.profile.activities[race.index].done, [0])
})

test('Progress and cooldowns persist per hero without reserving the objects', () => {
  const saveDir = mkdtempSync(join(tmpdir(), 'frost-activity-'))
  const sim = new Simulation({ saveDir })
  const a = connect(sim),
    b = connect(sim, 'Borin')
  const route = activities.find((a) => a.mode === 'route')
  const collect = activities.find((a) => a.mode === 'collect')
  a.visit(route, 0)
  b.visit(route, 0)
  a.visit(route, 1)
  a.visit(route, 2)
  assert.equal(a.p.xp, route.xp)
  a.visit(collect, 2)
  assert.deepEqual(b.p.profile.activities[route.index].done, [0])
  sim.disconnect(a.c)
  const restored = connect(new Simulation({ saveDir }))
  assert.deepEqual(restored.p.profile.activities, a.p.profile.activities)
  restored.visit(route, 0)
  assert.equal(restored.p.profile.activities[route.index].done, undefined)
  restored.p.profile.activities[route.index].readyAt = Date.now() - 1
  restored.visit(route, 0)
  assert.deepEqual(restored.p.profile.activities[route.index].done, [0])
})
