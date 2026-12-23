import { Simulation } from '../server/sim.js'
import { dt, setLevel, distance } from '../server/data.js'
import { threatened } from '../shared/raid.js'
import raid from '../config/raid.json' with { type: 'json' }
import { random } from '../shared/world.js'
import assert from 'node:assert/strict'
import test from 'node:test'

// Isolate the arena and use ordinary player commands for the entire encounter.
for (const dungeon of [false, true]) {
  const spec = dungeon ? raid.dungeon : raid
  test(
    spec.name + ' can be defeated by an equipped mage using only the main attack, area spell and food',
    (t) => {
      t.mock.method(Math, 'random', random(100))
      const sim = new Simulation()
      for (const m of sim.mobs.values()) if (!m.mega) sim.mobs.delete(m.id)
      const client = sim.connect(() => {}),
        send = (msg) => sim.receive(client, msg)
      send({ op: 'join', job: 1, race: 0, name: 'Magicien', color: '#112233' })
      const p = sim.players.get(client.id)
      sim.pets.clear()
      setLevel(p, spec.level)
      p.profile.bag.chowder = 8
      send({ op: 'action', action: 'learn', index: 1 })

      for (const item of ['silkhood', 'silkrobe', 'silkpants', 'silkshoes', 'crystalwand']) {
        p.profile.bag[item] = 1
        send({ op: 'action', action: 'equip', item })
      }
      if (dungeon) {
        Object.assign(p, raid.dungeon.door)
        send({ op: 'dungeon' })
      } else Object.assign(p, { x: raid.x, z: raid.z + 19 })
      const m = [...sim.mobs.values()].find((m) => !!m.dungeon === dungeon)
      let steps = 0,
        cast,
        goal,
        min = p.hp,
        adds = new Set(),
        attacks = new Set()
      while (m.hp > 0 && p.hp > 0 && steps++ < 360 / dt) {
        if (cast !== m.pattern) {
          cast = m.pattern
          if (cast) attacks.add(cast.key)
          goal = null
          if (cast && threatened(p, cast)) {
            // Simulate a player looking for a nearby safe position, still subject to movement speed.
            let d = Infinity
            for (let r = 5; r <= 20; r += 2)
              for (let a = 0; a < 6.28; a += 0.1) {
                const next = {
                  x: raid.x + Math.sin(a) * r,
                  z: raid.z + Math.cos(a) * r,
                  instance: p.instance,
                }
                if (!threatened(next, cast) && distance(p, next) < d) {
                  d = distance(p, next)
                  goal = next
                }
              }
          }
        }
        if (goal) send({ op: 'move', yaw: 0, x: goal.x - p.x, z: goal.z - p.z })
        const target =
          [...sim.mobs.values()]
            .filter((e) => e.hp > 0 && e.summon)
            .sort((a, b) => distance(a, p) - distance(b, p))[0] || m
        for (const mob of sim.mobs.values()) if (mob.summon) adds.add(mob.id)
        if (p.auto !== target.id) send({ op: 'auto', target: target.id })
        if (p.maxHp - p.hp > 85 && !(p.foodUntil > sim.time) && p.profile.bag.chowder)
          send({ op: 'action', action: 'eat', item: 'chowder' })
        if (target.summon && distance(p, target) < 4 && !p.cd[2] && p.resource >= 35)
          send({ op: 'skill', skill: 2 })
        else if (!p.cd[0] && !p.cast && p.resource >= 14) send({ op: 'skill', skill: 0, target: target.id })
        sim.tick()
        min = Math.min(min, p.hp)
      }
      assert.equal(m.hp, 0)
      assert(min > 0)
      assert(steps * dt > 60)
      assert.equal(adds.size, dungeon ? 2 * raid.attacks.brood.count : 0)
      assert.equal(m.phase, spec.phases.length - 1)
      assert(attacks.size >= 7)
      assert.equal(p.profile.bag[dungeon ? 'ink' : 'star'], 1)
      t.diagnostic(Math.round(steps * dt) + ' s, ' + attacks.size + ' patterns, ' + adds.size + ' summons')
    },
  )
}
