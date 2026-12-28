// Offline design audit. No saves, listener, external data or configuration edits.
import assert from 'node:assert/strict'
import { Simulation } from '../server/sim.js'
import { classes, dt, experience, game, skills } from '../server/data.js'
import { killXp } from '../shared/rules.js'
import { items, equipment, economy } from '../shared/items.js'
import zones from '../config/zones.json' with { type: 'json' }
import quests from '../config/quests.json' with { type: 'json' }
import rewards from '../config/rewards.json' with { type: 'json' }

const sum = (values) => values.reduce((a, b) => a + b, 0)
const world = new Simulation()
const mobs = [...world.mobs.values()].filter((m) => !m.mega && !m.boss)
const byZone = zones.map((zone, tier) => {
  const local = mobs.filter((m) => m.tier === tier)
  const representative = local.find((m) => m.type === zone.fauna[0] && m.level === zone.level)
  assert(representative, 'No representative for ' + zone.name)
  return {
    zone: zone.name,
    level: zone.level,
    ordinary: local.length,
    example: representative.name,
    xp: killXp(zone.level, representative),
    hp: representative.hp,
    threshold: experience.thresholds[tier] ?? 0,
  }
})

let carry = 0
const route = byZone.slice(0, -1).map(({ level, xp, threshold }) => {
  const kills = Math.ceil((threshold - carry) / xp)
  carry += xp * kills - threshold
  return { level, kills, carry }
})
const questsByType = [false, true].map((repeat) => {
  const group = quests.filter((q) => !!q.repeat === repeat)
  return {
    repeat,
    count: group.length,
    nominalXP: sum(group.map((q) => q.xp)),
    gold: sum(group.map((q) => q.gold)),
  }
})
const craft = Object.entries(equipment.recipes).map(([id, r]) => {
  const components = sum(Object.entries(r.cost).map(([key, n]) => n * items[key].value))
  return { id, trade: r.trade, rank: r.rank, components, sale: items[id].value }
})

// Recreate the initial attack sequence on a clear patch by the spawn.
// The opponent and each hero start at full health, two metres apart.
function duel(job, seed) {
  const sim = new Simulation()
  sim.guards.clear()
  sim.mobs.clear()
  const client = sim.connect(() => {})
  sim.receive(client, { op: 'join', job, race: 0, name: 'Témoin', color: '#abcdef', delta: true, stream: 2 })
  const hero = sim.players.get(client.id)
  const mob = sim.spawn(0, hero.x, hero.z + 2)
  assert.equal(mob.level, 1)
  const random = Math.random
  try {
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
    sim.receive(client, { op: 'auto', target: mob.id })
    while (mob.hp && hero.hp && sim.time < 60) {
      if (!hero.cd[0] && !hero.cast && !hero.gcd && hero.resource >= skills[job][0].cost)
        sim.receive(client, { op: 'skill', skill: 0, target: mob.id })
      sim.tick()
    }
    assert.equal(mob.hp, 0)
    return Number((Math.round(sim.time / dt) * dt).toFixed(2))
  } finally {
    Math.random = random
  }
}
const duels = classes.map(({ name }, job) => {
  const seconds = Array.from({ length: 25 }, (_, i) => duel(job, (i + 1) * 7919)).sort((a, b) => a - b)
  return { name, trials: seconds.length, min: seconds[0], median: seconds[12], max: seconds.at(-1) }
})

console.log(
  JSON.stringify(
    {
      xpToCap: sum(experience.thresholds),
      byZone,
      route,
      totalKills: sum(route.map((r) => r.kills)),
      expectedEquipment: +sum(route.map((r) => r.kills * rewards.equipmentChance[r.level - 1])).toFixed(2),
      duels,
      questsByType,
      ordinaryMobs: mobs.length,
      marmots: mobs.filter((m) => m.type === 0 && m.tier === 0).length,
      marmotsNearSpawn: mobs.filter(
        (m) => m.type === 0 && Math.hypot(m.x - game.spawn.x, m.z - game.spawn.z) <= 60,
      ).length,
      sites: Object.fromEntries(
        Object.keys(economy.fields).map((id) => [id, world.fields.filter((f) => f.item === id).length]),
      ),
      recipes: Object.keys(economy.recipes).length,
      gear: {
        count: craft.length,
        belowComponents: craft.filter((c) => c.sale < c.components).length,
        trades: [...new Set(craft.map((c) => c.trade))],
        highestRank: Math.max(...craft.map((c) => c.rank)),
      },
    },
    null,
    2,
  ),
)
