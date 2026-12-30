import { mounts, quickMount } from '../shared/mounts.js'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join as joinPath } from 'node:path'
import test from 'node:test'
import gmMenu from '../config/gm-menu.json' with { type: 'json' }
import gmPowers from '../config/gm-powers.json' with { type: 'json' }
import terrain from '../config/terrain.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import { threatened } from '../shared/raid.js'
import { move as walk, atDungeonDoor } from '../shared/world.js'
import bosses from '../config/bosses.json' with { type: 'json' }
import economy from '../config/economy.json' with { type: 'json' }
import quests from '../config/quests.json' with { type: 'json' }
import socialRules from '../config/social.json' with { type: 'json' }
import cutting from '../config/woodcutting.json' with { type: 'json' }
import zones from '../config/zones.json' with { type: 'json' }
import { hit } from '../server/combat.js'
import { dt, game, monsters, server, setLevel } from '../server/data.js'
import { recordCatch } from '../server/fishing.js'
import familiarRules from '../config/familiars.json' with { type: 'json' }
import { stepPet } from '../server/familiars.js'
import { rewardKill, rollFamiliar } from '../server/progression.js'
import { entityStream } from '../shared/stream.js'
import expeditions from '../config/expeditions.json' with { type: 'json' }
import { wells, relays, roads, capital, regions } from '../shared/geography.js'
import { applySave, snapshot, characterSummary, listCharacters, readSave } from '../server/save.js'
import { Simulation } from '../server/sim.js'
import { canWear, gearBonus, equipment } from '../shared/equipment.js'
import { items, rarity } from '../shared/items.js'
import { professions, unlockedGather, unlockedRecipe } from '../shared/professions.js'
import talents from '../config/talents.json' with { type: 'json' }
import { activeQuest, dangerTier, killXp, maxLevel, rank, tooDangerous, zoneGap } from '../shared/rules.js'
import {
  blocked,
  canInteract,
  height,
  houseWorld,
  random,
  trees,
  places,
  zone,
  areaLevel,
} from '../shared/world.js'

function join(sim, job = 0, account = null, entitlements = []) {
  const messages = []
  const client = sim.connect((m) => messages.push(m), false, undefined, account, entitlements)
  const send = (msg) => sim.receive(client, msg)
  send({ op: 'join', job, race: 0, name: client.id, color: '#112233' })
  const p = sim.players.get(client.id)
  const move = ({ x, z }) => Object.assign(p, { x, z, y: height(x, z) })
  const visit = (target) => move(sim.npcs.get(target))
  const action = (action, data = {}) => send({ op: 'action', action, ...data })
  return { client, p, profile: p.profile, messages, send, visit, move, action }
}
function advance(sim, seconds) {
  for (let i = 0; i < Math.ceil(seconds / dt); i++) sim.tick()
}
function slay(sim, user, type, boss = false) {
  const mob = sim.spawn(type, user.p.x, user.p.z + 2.4, boss)
  assert(mob)
  user.move({ x: mob.x, z: mob.z + 1.2 })
  hit(sim, user.p, mob, 100000)
  assert.equal(mob.hp, 0)
  return mob
}
function craftAt(user, sim, station, item, quantity = 1) {
  const spot = sim.stations.get(station)
  user.move({ x: spot.x, z: spot.z + 1.6 })
  user.action('craft', { item, target: station, quantity })
}
function claimQuest(user, index) {
  const quest = quests[index]
  const gold = user.profile.gold
  user.visit(quest.npc)
  user.action('claim', { target: quest.npc, index })
  assert.equal(user.profile.quests[index], -1)
  assert.equal(user.profile.gold, gold + quest.gold)
}
function refuseClaim(user, index, target, text = 'Quête indisponible.') {
  const progress = user.profile.quests.slice()
  const gold = user.profile.gold
  const start = user.messages.length
  user.action('claim', { target, index })
  assert.deepEqual(user.profile.quests, progress)
  assert.equal(user.profile.gold, gold)
  assert.equal(user.messages.slice(start).find((m) => m.op === 'error')?.text, text)
}
function unlockSled(profile) {
  profile.trades.lumber = 18
  for (const id of [3, 5]) if (!profile.skills.lumber.includes(id)) profile.skills.lumber.push(id)
}
function unlockPie(profile) {
  profile.trades.farm = 10
  if (!profile.skills.farm.includes(5)) profile.skills.farm.push(5)
}
const tradeStation = { lumber: 'bench', farm: 'oven', fish: 'dock', mine: 'forge' }
function learnAllTrades(user) {
  for (const trade of Object.keys(professions.nodes)) {
    user.profile.trades[trade] = professions.ranks.at(-1)
    let progressed = true
    while (progressed) {
      progressed = false
      for (const node of professions.nodes[trade]) {
        if (user.profile.skills[trade].includes(node.id)) continue
        user.action('learnTrade', { trade, index: node.id })
        if (user.profile.skills[trade].includes(node.id)) progressed = true
      }
    }
    assert.equal(user.profile.skills[trade].length, professions.nodes[trade].length)
  }
}
function harvestSpot(node) {
  if (economy.fields[node.item]?.trade === 'fish') {
    for (let i = 0; i < 48; i++) {
      const x = node.x + 4 * Math.cos((i * Math.PI) / 12),
        z = node.z + 4 * Math.sin((i * Math.PI) / 12),
        y = height(x, z)
      if (!blocked(x, z) && canInteract({ x, y, z }, node)) return { x, z }
    }
    assert.fail(node.id)
  }
  return { x: node.x + (node.tree ? 1.57 : 1), z: node.z }
}
function harvest(sim, user, node) {
  user.move(harvestSpot(node))
  user.send({ op: 'auto', target: node.id })
  assert(user.p.cut, node.id)
  playCut(sim, user, cutting.rounds)
  advance(sim, economy.gatherDelay + dt)
}

test('Market holds lots, checks funds and ownership, and pays for a single sale only', () => {
  const sim = new Simulation()
  const a = join(sim),
    b = join(sim),
    c = join(sim)
  const lot = { item: 'bread', target: 'n2', quantity: 1, price: 20 }
  a.action('list', lot)
  assert.equal(sim.lots.size, 0)
  for (const u of [a, b, c]) u.visit('n2')
  for (const bad of [0, -5, 2.5, '1', NaN, Infinity, {}, null, 1000000]) {
    a.action('list', { ...lot, price: bad })
    a.action('list', { ...lot, quantity: bad })
  }
  for (const item of ['constructor', '__proto__', null, [], ['bread']]) a.action('list', { ...lot, item })
  assert.equal(sim.lots.size, 0)
  a.action('list', lot)
  assert.equal(a.profile.bag.bread, undefined)
  const ref = { id: [...sim.lots.keys()][0], target: 'n2' }
  b.action('cancel', ref)
  a.action('purchase', ref)
  c.profile.gold = 0
  c.action('purchase', { ...ref, price: 0 })
  assert.equal(sim.lots.size, 1)
  c.profile.gold = 25
  b.action('purchase', { ...ref, price: 1, quantity: 12 })
  c.action('purchase', ref)
  a.action('cancel', ref)
  assert.deepEqual(
    [a, b, c].map((u) => u.profile.gold),
    [45, 5, 25],
  )
  assert.deepEqual(
    [a, b, c].map((u) => u.profile.bag.bread || 0),
    [0, 2, 1],
  )
  b.action('list', { ...lot, quantity: 2 })
  b.action('cancel', { target: 'n2', id: [...sim.lots.keys()][0] })
  assert.equal(b.profile.bag.bread, 2)
  b.action('list', lot)
  sim.tick()
  const state = a.messages.at(-1)
  assert.equal(state.lots.length, 1)
  assert.equal(state.profile.gold, 45)
  assert(state.entities.every((e) => !e.profile && !e.bag))
  sim.disconnect(b.client)
  sim.tick()
  assert.deepEqual(a.messages.at(-1).lots, [])
  assert(!a.messages.at(-1).profile)
  assert.equal(join(sim).profile.gold, economy.startingGold)
})

function playCut(sim, user, hits) {
  const cut = user.p.cut
  if (hits === cutting.rounds) hits = cut.rounds
  for (let i = 0; i < cut.rounds; i++) {
    for (let t = 0; t < 3 / dt && cut.round < i; t++) sim.tick()
    assert.equal(cut.round, i)
    if (i < hits) advance(sim, Math.max(0, cut.center - cut.elapsed - dt / 2))
    const input = { op: 'chop', id: cut.id, round: i, code: cut.code }
    user.send(input)
    user.send(input)
    assert.equal(cut.results.length, i + 1)
    assert.equal(cut.results[i], i < hits ? 'perfect' : 'early')
  }
  advance(sim, cutting.sweep + cutting.swing)
  assert(!user.p.cut)
}

test('All shared gathering sites are reachable, deplete for everyone and regrow', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim),
    b = join(sim)
  for (const node of sim.fields) {
    if (economy.fields[node.item].trade === 'fish') {
      a.move(node)
      assert(!canInteract(a.p, node))
      const bank = Array.from({ length: 36 }, (_, i) => ({
        x: node.x + 4 * Math.cos(i),
        z: node.z + 4 * Math.sin(i),
        y: 0,
      }))
      assert(
        bank.some((p) => !blocked(p.x, p.z) && canInteract(p, node)),
        node.id,
      )
      continue
    }
    const spot = { x: node.x + 1, z: node.z }
    assert(!blocked(spot.x, spot.z, 0.36, true))
    a.move(spot)
    assert(canInteract(a.p, node), node.id)
  }
  const node = sim.nodes.get('r0')
  const request = { op: 'auto', target: node.id }
  b.send(request)
  assert(node.hp)
  for (const user of [a, b]) {
    user.move({ x: node.x + 1, z: node.z })
    user.send(request)
  }
  assert(node.hp)
  assert(!a.profile.bag.log)
  assert(!b.p.cut)
  assert.equal(node.cutter, a.p.id)
  playCut(sim, a, 2)
  assert.equal(b.messages.filter((m) => m.op === 'woodHit').length, 2)
  assert(!node.hp)
  assert.equal(a.profile.bag.log, cutting.partialYield)
  assert(!b.profile.bag.log)
  advance(sim, economy.regrowth + 0.1)
  b.send(request)
  playCut(sim, b, 3)
  assert.equal(b.profile.bag.log, economy.yield + cutting.bonus)
  assert.equal(b.profile.trades.lumber, 1)
})

test('Wheat and rye require a timed harvest and only reward the farmer holding the plot', () => {
  for (const item of ['wheat', 'rye']) {
    const sim = new Simulation()
    sim.mobs.clear()
    const a = join(sim),
      b = join(sim)
    const node = [...sim.nodes.values()].find((n) => n.item === item)
    const request = { op: 'auto', target: node.id }
    a.move(node)
    b.move({ x: node.x, z: node.z + 2 })
    a.send(request)
    b.send(request)
    assert.equal(node.cutter, a.p.id)
    assert(!b.p.cut && !a.profile.bag[item])
    advance(sim, 0.6)
    assert.equal(a.p.anim, 'reap')
    assert(Math.abs(Math.hypot(a.p.x - node.x, a.p.z - node.z) - cutting.cropReach) <= 0.05)
    a.send({ op: 'cancelCut', id: a.p.cut.id })
    assert(node.hp && !node.cutter)
    b.send(request)
    playCut(sim, b, 0)
    assert(node.hp && !node.cutter)
    assert(!b.profile.bag[item])
    assert.equal(b.profile.trades.farm, 0)
    b.messages.length = 0
    a.send(request)
    const hits = item === 'wheat' ? cutting.required : cutting.rounds
    playCut(sim, a, hits)
    assert.equal(b.messages.filter((m) => m.op === 'cropHit' && m.target === node.id).length, hits)
    assert.equal(
      a.profile.bag[item],
      hits < cutting.rounds ? cutting.partialYield : economy.yield + cutting.bonus,
    )
    assert.equal(a.profile.trades.farm, 1)
    assert.equal(a.profile.trades.lumber, 0)
    b.send(request)
    assert(!node.hp && !node.cutter && !b.p.cut)
    advance(sim, economy.regrowth + dt)
    assert(node.hp)
  }
})

test('A missed or interrupted cut never grants wood and releases the reservation', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim),
    b = join(sim)
  const node = sim.nodes.get('r0')
  const request = { op: 'auto', target: node.id }
  const spot = { x: node.x + 1.6, z: node.z }
  a.move(spot)
  a.send(request)
  const stale = a.p.cut.id
  a.send({ op: 'chop', id: stale, round: -1 })
  assert.deepEqual(a.p.cut.results, [])
  playCut(sim, a, 0)
  assert(node.hp && !node.cutter)
  a.send(request)
  sim.tick()
  a.send({ op: 'chop', id: stale, round: 0 })
  a.send({ op: 'chop', id: a.p.cut.id, round: 1 })
  assert.equal(a.p.cut.results.length, 0)
  a.send({ op: 'skill', skill: 0 })
  assert.deepEqual(a.p.cd, [0, 0, 0, 0])
  advance(sim, cutting.rounds * cutting.sweep + 0.2)
  assert(!node.cutter)
  a.send(request)
  a.send({ op: 'cancelCut', id: a.p.cut.id })
  assert(!node.cutter)
  a.send(request)
  a.send({ op: 'move', x: 1, z: 0, yaw: 0, seq: 1 })
  sim.tick()
  assert(!node.cutter)
  a.send(request)
  hit(sim, sim.spawn(0, node.x + 2, node.z), a.p, 1)
  assert(!node.cutter)
  advance(sim, 0.4)
  a.send(request)
  assert(node.cutter)
  sim.disconnect(a.client)
  b.move(spot)
  b.send(request)
  assert.equal(node.cutter, b.p.id)
  assert.equal(a.profile.trades.lumber, 0)
  assert(!a.profile.bag.log && node.hp)
})

test('Recipes, specialist prices, rank gates, quest chain and food cooldown are authoritative', () => {
  const sim = new Simulation()
  const { p, profile, visit, action, move } = join(sim, 1)
  const { bag } = profile
  const use = (actionName, item, target = 'n0') => action(actionName, { item, target, price: 0 })
  const oven = sim.stations.get('oven'),
    bench = sim.stations.get('bench')
  Object.assign(bag, { wheat: 4, rye: 4, log: 4, tusk: 1 })
  use('craft', 'bread', 'oven')
  assert.equal(bag.wheat, 4)
  move({ x: oven.x, z: oven.z + 1.6 })
  use('craft', 'bread', 'oven')
  use('craft', 'plank', 'oven')
  use('craft', 'pie', 'oven')
  assert.equal(bag.log, 4)
  assert(!bag.pie)
  assert.equal(bag.wheat, 2)
  assert.equal(bag.bread, 2)
  visit('n0')
  use('sell', 'log')
  assert(!activeQuest(profile.quests, 5))
  for (let i = 0; i < 2; i++) action('claim', { target: 'n0', index: 2 })
  assert.equal(profile.gold, 35)
  assert.equal(p.xp, 25)
  assert(activeQuest(profile.quests, 5))
  move({ x: oven.x, z: oven.z + 1.6 })
  use('craft', 'tea', 'oven')
  p.hp = p.resource = 1
  use('eat', 'tea')
  use('eat', 'bread')
  assert.equal(p.resource, 56)
  assert.equal(p.hp, 1)
  sim.time += economy.foodDelay
  use('eat', 'bread')
  assert.equal(p.hp, 46)
  visit('n0')
  use('buy', 'bread')
  assert.equal(profile.gold, 21)
  visit('n1')
  move({ x: bench.x, z: bench.z + 1.6 })
  for (let i = 0; i < 2; i++) use('craft', 'plank', 'bench')
  use('craft', 'sled', 'bench')
  assert(!bag.sled)
  profile.trades.lumber = 4
  profile.skills.lumber.push(3, 5)
  assert.equal(rank(profile.trades.lumber), 2)
  use('craft', 'sled', 'bench')
  assert(!bag.plank && !bag.tusk)
  visit('n1')
  use('sell', 'sled', 'n1')
  assert.equal(profile.gold, 57)
  p.hp = 0
  use('buy', 'log', 'n1')
  assert.equal(profile.gold, 57)
})

test('Talent prerequisites, points, passive healing and respecialization', () => {
  const sim = new Simulation()
  const { p, profile, action, visit, send } = join(sim)
  const learn = (index) => action('learn', { index })
  learn(0)
  send({ op: 'skill', skill: 2 })
  assert.equal(p.cd[2], 0)
  setLevel(p, 3)
  learn(2)
  learn(4)
  assert.deepEqual(profile.learned, [])
  for (const id of [0, 0, 2, 1]) learn(id)
  assert.deepEqual(profile.learned, [0, 2])
  const m = sim.spawn(4, 0, 12)
  p.hp = 5
  hit(sim, p, m, 1, 1)
  assert.equal(p.hp, 30)
  setLevel(p, 5)
  learn(4)
  assert(profile.learned.includes(4))
  learn(5)
  assert.equal(profile.learned.includes(5), false)
  visit('n2')
  action('reset', { target: 'n2' })
  assert.equal(profile.learned.length, 3)
  p.recovery = 0
  action('reset', { target: 'n2' })
  assert.deepEqual(profile.learned, [])
  setLevel(p, maxLevel)
  for (const id of [0, 2, 4, 5, 6, 1, 3, 7, 8]) learn(id)
  assert.equal(profile.learned.length, 9)
  learn(9)
  assert.equal(profile.learned.includes(9), false)
})

test('Mini-boss shockwave is avoidable, XP scales, max-level participants still get loot and boss returns', () => {
  const sim = new Simulation()
  assert.equal([...sim.mobs.values()].filter((m) => m.boss).length, 5)
  sim.mobs.clear()
  const a = join(sim),
    b = join(sim),
    spectator = join(sim)
  setLevel(a.p, maxLevel)
  for (const actor of [a, b, spectator]) actor.move({ x: actor.p.x, z: 40 })
  const m = sim.spawn(0, 0, 42, true)
  const normal = { ...m, boss: false }
  assert(killXp(1, m) > killXp(1, normal))
  assert(killXp(1, normal) > killXp(4, normal))
  assert(m.hp > monsters[0].hp)
  hit(sim, a.p, m, 1)
  m.hp = Math.floor(m.maxHp / 2)
  sim.tick()
  assert(m.wave > 0)
  b.move({ x: 0, z: 49 })
  advance(sim, bosses.shockwave.windup)
  assert(a.p.hp < a.p.maxHp)
  assert.equal(b.p.hp, b.p.maxHp)
  hit(sim, b.p, m, 1000)
  for (const user of [a, b]) {
    assert(user.profile.bag.fur >= 1)
    assert.equal(user.profile.bag.crown, 1)
    assert.equal(user.profile.quests[0], 1)
  }
  assert(!spectator.profile.bag.crown)
  assert.equal(a.p.xp, 0)
  assert.equal(b.p.level, 2)
  sim.time += bosses.respawn
  m.respawn = dt
  sim.tick()
  assert(m.boss && !m.spent && m.hp === m.maxHp)
})

function social(user, kind, action, target, extra = {}) {
  user.send({ op: 'social', kind, action, target: target?.p.id, ...extra })
}
function recruit(a, b, kind) {
  social(a, kind, 'invite', b)
  social(b, kind, 'accept', a)
  assert(a.p[kind] && a.p[kind] === b.p[kind])
}

test('Party XP is granted once per living nearby ally, loot and quests only to attackers', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim),
    b = join(sim),
    c = join(sim),
    d = join(sim),
    outsider = join(sim)
  social(a, 'party', 'create')
  for (const u of [b, c, d]) recruit(a, u, 'party')
  social(b, 'party', 'kick', a)
  assert(a.p.party)
  social(a, 'party', 'invite', outsider)
  assert(!outsider.p.invites.party)
  const mob = sim.spawn(0, 0, 12)
  c.move({ x: 0, z: 12 + socialRules.xpRadius })
  d.move({ x: 0, z: 12 + socialRules.xpRadius + 0.1 })
  hit(sim, a.p, mob, 1)
  hit(sim, b.p, mob, 1000)
  for (const u of [a, b, c]) assert.equal(u.p.xp, monsters[0].xp)
  for (const u of [d, outsider]) assert.equal(u.p.xp, 0)
  for (const u of [c, d, outsider]) {
    assert.equal(u.profile.bag.fur, undefined)
    assert.equal(u.profile.quests[0], 0)
  }
  c.p.hp = 0
  hit(sim, a.p, sim.spawn(0, 0, 12), 1000)
  assert.equal(c.p.xp, monsters[0].xp)
  b.move({ x: 0, z: -230 })
  sim.tick()
  const state = a.messages.at(-1)
  assert(!state.entities.some((e) => e.id === b.p.id))
  const remote = state.allies.find((e) => e.id === b.p.id)
  assert.equal(remote.z, -230)
  assert.equal(remote.hp, b.p.hp)
  assert.equal(remote.resource, Math.floor(b.p.resource))
  assert(!outsider.messages.at(-1).allies)
  assert(!outsider.messages.at(-1).social.players.some((e) => 'x' in e))
  a.send({ op: 'chat', text: '/p Rassemblement' })
  assert.equal(b.messages.at(-1).text, 'Rassemblement')
  assert.equal(b.messages.at(-1).channel, 'Groupe')
  assert.notEqual(outsider.messages.at(-1).text, 'Rassemblement')
  sim.disconnect(a.client)
  assert.equal(b.p.party.leader, b.p.id)
  social(b, 'party', 'transfer', d)
  social(d, 'party', 'kick', b)
  sim.tick()
  assert(!b.p.party)
  assert.deepEqual(b.messages.at(-1).allies, [])
})

test('Invitations expire, cannot be forged, and end with the inviter’s authority', () => {
  const sim = new Simulation(),
    a = join(sim),
    b = join(sim),
    c = join(sim)
  social(a, 'party', 'create')
  social(b, 'party', 'accept', a)
  assert(!b.p.party)
  social(a, 'party', 'invite', b)
  social(b, 'party', 'accept', c)
  assert(!b.p.party)
  sim.time += socialRules.inviteSeconds + 1
  social(b, 'party', 'accept', a)
  assert(!b.p.party)
  social(a, 'party', 'invite', b)
  social(b, 'party', 'decline', a)
  assert(!b.p.invites.party)
  recruit(a, c, 'party')
  social(a, 'party', 'invite', b)
  social(a, 'party', 'transfer', c)
  social(b, 'party', 'accept', a)
  assert(!b.p.party)
  social(c, 'party', 'invite', b)
  sim.disconnect(c.client)
  social(b, 'party', 'accept', c)
  assert(!b.p.party)
})

test('Guild rights, hall checks, shared contracts, renown bonuses and succession', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim),
    b = join(sim),
    c = join(sim),
    d = join(sim)
  const found = (user, name) => social(user, 'guild', 'create', null, { name })
  a.move({ x: 0, z: 28 })
  found(a, 'Les Aurores')
  assert(!a.p.guild)
  for (const u of [a, b, c, d]) u.visit(socialRules.hall)
  found(a, '<html>')
  assert(!a.p.guild)
  found(a, 'Les Aurores')
  found(d, 'LES AURORES')
  assert(!d.p.guild)
  recruit(a, b, 'guild')
  social(b, 'guild', 'invite', c)
  assert(!c.p.invites.guild)
  social(a, 'guild', 'promote', b)
  recruit(b, c, 'guild')
  social(b, 'guild', 'kick', c)
  assert(c.p.guild)
  const guild = a.p.guild
  const claim = (user, index) => social(user, 'guild', 'claim', null, { index })
  claim(a, 2)
  assert.equal(guild.renown, 0)
  for (let i = 0; i < 4; i++) {
    const mob = sim.spawn(0, 0, 12)
    hit(sim, a.p, mob, 1)
    hit(sim, b.p, mob, 1000)
    assert.equal(guild.counts[2], i + 1)
  }
  claim(c, 2)
  assert.equal(guild.renown, 0)
  b.move({ x: 0, z: 50 })
  claim(b, 2)
  assert.equal(guild.renown, 0)
  b.visit(socialRules.hall)
  const before = c.profile.gold
  claim(b, 2)
  claim(a, 2)
  assert.equal(c.profile.gold, before)
  assert.equal(guild.gold, socialRules.contracts[2].gold)
  assert.equal(guild.counts[2], -1)
  assert.equal(guild.renown, socialRules.contracts[2].renown)
  for (const [i, u] of [a, c].entries()) {
    const tree = sim.nodes.get('r' + i)
    u.move({ x: tree.x + 1.57, z: tree.z })
    u.send({ op: 'auto', target: tree.id })
    playCut(sim, u, 2)
    assert.equal(guild.counts[0], i + 1)
  }
  const purse = guild.gold
  claim(b, 0)
  assert.equal(guild.gold, purse + socialRules.contracts[0].gold)
  const gold = b.profile.gold
  hit(sim, b.p, sim.spawn(0, 0, 12), 1000)
  assert.equal(b.profile.gold, gold + 1 + socialRules.ranks[1].gold)
  b.send({ op: 'chat', text: '/g Retour au hall' })
  assert.equal(c.messages.at(-1).text, 'Retour au hall')
  assert.equal(c.messages.at(-1).channel, 'Guilde')
  assert.notEqual(d.messages.at(-1).text, 'Retour au hall')
  sim.disconnect(a.client)
  assert.equal(guild.leader, b.p.saveKey)
  social(b, 'guild', 'kick', c)
  assert(!c.p.guild)
  social(b, 'guild', 'leave')
  found(d, 'Les Aurores')
  assert.equal(d.p.guild.renown, 0)
  assert.notEqual(guild, d.p.guild)
})

test('Every forest instance has a reachable tool position and a synchronized stump', () => {
  const sim = new Simulation(),
    a = join(sim),
    b = join(sim)
  sim.mobs.clear()
  for (const [fir, [x, z]] of trees.entries()) {
    const tree = sim.nodes.get('f' + fir)
    assert(tree.tree && tree.x === x && tree.z === z)
    let reachable = false
    for (let i = 0; i < 32 && !reachable; i++) {
      const u = x + cutting.reach * Math.cos(i * 0.2),
        v = z + cutting.reach * Math.sin(i * 0.2)
      reachable = !blocked(u, v) && canInteract({ x: u, z: v, y: height(u, v) }, tree)
    }
    assert(reachable, tree.id)
  }
  const city = sim.nodes.get('f0')
  a.move({ x: city.x + 1.57, z: city.z })
  a.send({ op: 'auto', target: city.id })
  assert(!a.p.cut)
  const tree = [...sim.nodes.values()].find((node) => node.fir !== undefined && !node.city)
  a.move({ x: tree.x + 1.57, z: tree.z })
  b.move({ x: 0, z: 200 })
  sim.tick()
  assert(!b.messages.at(-1).entities.some((e) => e.id === tree.id))
  b.send({ op: 'auto', target: tree.id })
  assert(!b.p.cut)
  a.send({ op: 'auto', target: tree.id })
  playCut(sim, a, 3)
  assert(b.messages.some((m) => m.entities?.some((e) => e.id === tree.id && !e.hp)))
  assert.equal(a.profile.bag.log, economy.yield + cutting.bonus)
  advance(sim, economy.regrowth + dt)
  assert(tree.hp && !sim.regrowing.size)
  assert(b.messages.some((m) => m.remove?.includes(tree.id)))
})

test('Only zones more than five levels above the hero are marked too dangerous', () => {
  assert.equal(zones.at(-1).level, maxLevel)
  for (const z of zones) {
    assert.equal(zoneGap(1, ...z.center), z.level - 1)
    assert.equal(tooDangerous(1, ...z.center), z.level - 1 > 5)
    assert.equal(tooDangerous(z.level, ...z.center), false)
  }
  assert.equal(tooDangerous(1, 0, 0), false)
  assert.notEqual(dangerTier(300, 0), dangerTier(-300, 0))
})

test('Regional stats stay tied to the spawn when lured across a boundary', () => {
  const sim = new Simulation()
  const mobs = zones.map((r) => sim.spawn(0, ...r.center))
  for (const [i, m] of mobs.entries()) {
    assert.equal(m.level, zones[i].level)
    assert.equal(dangerTier(...zones[i].center), i)
    if (i > 0) {
      assert(m.maxHp > mobs[i - 1].maxHp && m.damage > mobs[i - 1].damage)
      assert(killXp(1, m) > killXp(1, mobs[i - 1]))
    }
    const original = killXp(1, m)
    m.z = 12
    assert.equal(killXp(1, m), original)
  }
})

test('Priest heals allies, equipment changes stats, and swimming stays in water', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const priest = join(sim, 3)
  const ally = join(sim, 0)
  priest.p.hp = 20
  priest.send({ op: 'skill', skill: 0, target: priest.p.id })
  advance(sim, 0.6)
  assert(priest.p.hp > 20)
  ally.p.hp = 30
  priest.move(ally.p)
  priest.send({ op: 'skill', skill: 0, target: ally.p.id })
  advance(sim, 0.6)
  assert(ally.p.hp > 30)
  const before = priest.p.maxHp
  priest.profile.bag.clothrobe = 1
  priest.action('equip', { item: 'clothrobe' })
  assert.equal(priest.profile.gear.chest, 'clothrobe')
  assert(priest.p.maxHp > before)
  priest.action('equip', { item: 'mailcuirass' })
  assert.equal(priest.profile.gear.chest, 'clothrobe')
  priest.move({ x: 119, z: -31 })
  priest.send({ op: 'move', x: 0, z: 0, yaw: 0, seq: 1 })
  sim.tick()
  assert(priest.p.swim)
  assert(!blocked(priest.p.x, priest.p.z, 0.36, true))
})

test('Guild treasury buys a house and city trees stay protected', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim)
  a.visit(socialRules.hall)
  social(a, 'guild', 'create', null, { name: 'Les Maisons' })
  a.p.guild.gold = 200
  a.send({ op: 'house', action: 'buy', upgrade: 'house' })
  const home = a.p.guild.homes[0]
  assert(home)
  a.send({ op: 'house', action: 'buy', upgrade: 'house' })
  assert.equal(a.p.guild.homes.length, 1)
  assert.equal(a.p.guild.gold, 155)
  a.send({ op: 'house', action: 'buy', upgrade: 'room' })
  assert.equal(home.rooms.length, 1)
  a.send({ op: 'house', action: 'buy', upgrade: 'roomStorage', room: 0 })
  assert(home.rooms[0].chest)
  a.move(socialRules.house.door)
  const pet = sim.pets.get(a.p.pet)
  pet.hp = 16
  pet.task = { id: 'r0', elapsed: 1 }
  a.send({ op: 'house', action: 'enter', index: 0 })
  sim.tick()
  assert.equal(pet.task, null)
  assert.equal(pet.instance, a.p.instance)
  assert(!a.client.seen.has(pet.id))
  a.action('dismiss')
  assert(a.profile.petOut)
  a.send({ op: 'house', action: 'assign', room: 0, target: a.p.id })
  a.profile.bag.bread = 1
  a.send({ op: 'house', action: 'deposit', room: 0, item: 'bread', quantity: 1 })
  assert.equal(home.rooms[0].bag.bread, undefined)
  a.move(houseWorld(socialRules.house.hallSpawn.u, socialRules.house.hallSpawn.v))
  a.send({ op: 'house', action: 'visit', room: 0 })
  assert.equal(a.p.room, 0)
  a.move(houseWorld(socialRules.house.roomChest.u, socialRules.house.roomChest.v - 0.95))
  a.send({ op: 'house', action: 'deposit', room: 0, item: 'bread', quantity: 1 })
  assert.equal(home.rooms[0].bag.bread, 1)
  a.send({ op: 'house', action: 'exit' })
  sim.tick()
  assert.equal(pet.instance, null)
  assert(a.client.seen.has(pet.id))
  assert.equal(pet.hp, 16)
  assert(Math.hypot(pet.x - a.p.x, pet.z - a.p.z) < 1)
  a.action('dismiss')
  a.send({ op: 'house', action: 'enter' })
  a.send({ op: 'house', action: 'exit' })
  assert(!a.p.pet)
  const city = sim.nodes.get('f0')
  a.move({ x: city.x + 1.5, z: city.z })
  a.send({ op: 'auto', target: city.id })
  assert(!a.p.cut)
})

test('Guild managers buy and assign rooms from the Maison menu outside the house', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim)
  a.visit(socialRules.hall)
  social(a, 'guild', 'create', null, { name: 'Les Chambres' })
  a.p.guild.gold = 200
  a.send({ op: 'house', action: 'buy', upgrade: 'house', index: 0 })
  assert.equal(a.p.homeIndex, null)
  a.send({ op: 'house', action: 'buy', upgrade: 'room', index: null })
  assert.equal(a.p.guild.homes[0].rooms.length, 1)
  a.send({ op: 'house', action: 'assign', room: 0, target: a.p.id, index: null })
  assert.equal(a.p.guild.homes[0].rooms[0].owner, a.p.saveKey)
  a.send({ op: 'house', action: 'buy', upgrade: 'roomStorage', room: 0, index: 0 })
  assert.equal(a.p.guild.homes[0].rooms[0].chest, true)
})

test('Familiars can be summoned, dismissed, retasked and swapped after a boss unlock', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const { p, profile, action, send } = join(sim)
  const pet = () => sim.pets.get(p.pet)
  assert.equal(profile.familiar, 'octopus')
  assert.equal(profile.petOut, true)
  assert.deepEqual(profile.petTasks, { attack: true, gather: false, guard: true })
  assert.equal(pet().type, 'octopus')
  action('dismiss')
  assert.equal(profile.petOut, false)
  assert.equal(p.pet, null)
  assert.equal(sim.pets.size, 0)
  action('summon', { key: 'octopus' })
  assert.equal(profile.petOut, true)
  assert.equal(pet().type, 'octopus')
  action('petTask', { task: 'gather', on: true })
  assert.equal(profile.petTasks.gather, true)
  action('petTask', { task: 'attack', on: false })
  assert.equal(profile.petTasks.attack, false)
  profile.familiars.push('boss0')
  action('summon', { key: 'boss0' })
  assert.equal(profile.familiar, 'boss0')
  assert.equal(profile.petName, 'Ronflette')
  assert.equal(pet().type, 'boss0')
  send({ op: 'action', action: 'summon', key: 'vesper' })
  assert.equal(profile.familiar, 'boss0')
})

test('Only the game-master entitlement grants the game master role', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const named = sim.connect(() => {})
  sim.receive(named, { op: 'join', job: 0, race: 0, name: 'Maître', color: '#112233' })
  assert.equal(sim.players.get(named.id).gm, false)
  const other = sim.connect(() => {}, false, undefined, 'otheruser')
  sim.receive(other, { op: 'join', job: 0, race: 0, name: 'game-master', color: '#112233' })
  assert.equal(sim.players.get(other.id).gm, false)
  const gmMessages = []
  const gmClient = sim.connect((m) => gmMessages.push(m), false, undefined, 'player', ['Game-Master'])
  sim.receive(gmClient, { op: 'join', job: 0, race: 0, name: 'Héros', color: '#112233' })
  const gm = sim.players.get(gmClient.id)
  const guest = join(sim)
  assert.equal(gm.gm, true)
  assert.equal(guest.p.gm, false)
  sim.tick()
  const view = gmMessages.find((m) => m.op === 'state').entities.find((e) => e.id === gm.id)
  assert.equal(view.gm, true)
  guest.p.hp = 12
  guest.send({ op: 'gm', action: 'healAll' })
  assert.equal(guest.messages.at(-1).text, 'Action réservée au maître du jeu.')
  assert.equal(guest.p.hp, 12)
  sim.receive(gmClient, { op: 'gm', action: 'healAll' })
  assert.equal(guest.p.hp, guest.p.maxHp)
  sim.receive(gmClient, { op: 'gm', action: 'time', hour: 21 })
  assert.equal(sim.hour, 21)
  sim.receive(gmClient, { op: 'gm', action: 'announce', text: 'Le banquet commence.' })
  assert.equal(guest.messages.at(-1).text, 'Le banquet commence.')
  assert.equal(guest.messages.at(-1).channel, 'Annonce')
  guest.p.x = 4
  guest.p.z = 14
  sim.receive(gmClient, { op: 'gm', action: 'goto', target: guest.p.id })
  assert.equal(Math.round(gm.x), 4)
  assert.equal(Math.round(gm.z), 14)
  sim.receive(gmClient, { op: 'gm', action: 'bring', target: guest.p.id })
  assert.ok(Math.hypot(guest.p.x - gm.x, guest.p.z - gm.z) < 2)
  sim.receive(gmClient, { op: 'gm', action: 'spawn', type: 0 })
  assert.ok([...sim.mobs.values()].some((m) => m.type === 0))
  const before = guest.p.maxHp
  sim.receive(gmClient, { op: 'gm', action: 'levelAll' })
  assert.equal(guest.messages.find((m) => m.text?.includes('placé au niveau')).channel, 'Maître du jeu')
  assert.equal(gm.level, maxLevel)
  assert.equal(guest.p.level, maxLevel)
  assert.equal(guest.p.nextXp, 0)
  assert.equal(guest.p.xp, 0)
  assert(guest.p.maxHp > before)
  assert.equal(guest.p.hp, guest.p.maxHp)
  sim.receive(gmClient, { op: 'gm', action: 'kick', target: guest.p.id })
  assert.equal(sim.players.has(guest.p.id), false)
})

test('Game masters edit a hero and a guild from the live roster', () => {
  const sim = new Simulation()
  const gmMessages = []
  const gmClient = sim.connect((m) => gmMessages.push(m), false, undefined, 'player', ['game-master'])
  sim.receive(gmClient, { op: 'join', job: 0, race: 0, name: 'Héros', color: '#112233' })
  const gm = sim.players.get(gmClient.id)
  const guest = join(sim)
  const hall = sim.npcs.get(socialRules.hall)
  Object.assign(gm, { x: hall.x, z: hall.z, y: height(hall.x, hall.z) })
  Object.assign(guest.p, { x: hall.x, z: hall.z, y: height(hall.x, hall.z) })
  sim.receive(gmClient, { op: 'social', kind: 'guild', action: 'create', name: 'Les Veilleurs' })
  sim.receive(gmClient, { op: 'social', kind: 'guild', action: 'invite', target: guest.p.id })
  guest.send({ op: 'social', kind: 'guild', action: 'accept', target: gm.id })
  guest.send({ op: 'gm', action: 'editPlayer', target: gm.id, gold: 9 })
  assert.equal(guest.messages.at(-1).text, 'Action réservée au maître du jeu.')
  sim.receive(gmClient, { op: 'gm', action: 'inspect', view: 'players' })
  const roster = gmMessages.at(-1)
  assert.equal(roster.op, 'gm')
  assert.equal(roster.rows.length, 2)
  sim.receive(gmClient, {
    op: 'gm',
    action: 'inspect',
    view: 'guilds',
    query: guest.p.name,
    filter: 'online',
  })
  const team = gmMessages.at(-1).rows[0]
  assert.equal(team.name, 'Les Veilleurs')
  assert.equal(team.online, 2)
  assert.equal(team.homes, undefined)
  sim.receive(gmClient, { op: 'gm', action: 'inspect', view: 'guilds', id: team.id })
  assert.equal(gmMessages.at(-1).detail.donations, 0)
  assert.ok(gmMessages.at(-1).detail.members.some((member) => member.playerId === guest.p.id))
  sim.receive(gmClient, { op: 'gm', action: 'inspect', view: 'players', id: guest.p.id })
  assert.equal(gmMessages.at(-1).detail.bag.bread, 1)
  assert.equal(gmMessages.at(-1).detail.guildId, team.id)
  sim.receive(gmClient, {
    op: 'gm',
    action: 'editPlayer',
    target: guest.p.id,
    level: 4,
    xp: 12,
    gold: 80,
    hp: 40,
    resource: 10,
    learned: [0],
    trades: { lumber: 10, farm: 4, fish: 0, mine: 0 },
    race: 1,
    color: '#306ad0',
    bag: { bread: 3, log: 2 },
    quests: guest.p.profile.quests.map((_, i) => (i === 0 ? 2 : 0)),
    skills: { lumber: [0, 2], farm: [0], fish: [0], mine: [0] },
    petName: 'Flocon',
    fishing: { total: 4, useBait: true, records: { frost: { count: 2, best: 30, trophies: 1 } } },
  })
  assert.equal(guest.p.level, 4)
  assert.equal(guest.p.xp, 12)
  assert.equal(guest.p.profile.gold, 80)
  assert.equal(guest.p.hp, 40)
  assert.equal(guest.p.resource, 10)
  assert.deepEqual(guest.p.profile.learned, [0])
  assert.equal(guest.p.profile.trades.lumber, 10)
  assert.equal(guest.p.race, 1)
  assert.equal(guest.p.color, '#306ad0')
  assert.equal(guest.p.profile.bag.bread, 3)
  assert.equal(guest.p.profile.bag.log, 2)
  assert.equal(guest.p.profile.quests[0], 2)
  assert.deepEqual(guest.p.profile.skills.lumber, [0, 2])
  assert.equal(guest.p.profile.petName, 'Flocon')
  assert.equal(guest.p.profile.fishing.total, 4)
  assert.equal(guest.p.profile.fishing.records.frost.best, 30)
  sim.receive(gmClient, {
    op: 'gm',
    action: 'editPlayer',
    target: guest.p.id,
    gear: { head: null, chest: null, legs: null, feet: null, weapon: 'astral' },
  })
  assert.equal(gmMessages.at(-1).text, 'Équipement invalide.')
  sim.receive(gmClient, { op: 'gm', action: 'editPlayer', target: guest.p.id, level: 99 })
  assert.equal(gmMessages.at(-1).text, 'Niveau invalide.')
  assert.equal(guest.p.level, 4)
  const guild = gm.guild
  sim.receive(gmClient, {
    op: 'gm',
    action: 'guildEdit',
    id: guild.id,
    gold: 55,
    renown: 40,
    donations: 12,
    commissions: 3,
    counts: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    house: {
      stashes: 2,
      stash: { log: 4 },
      rooms: [{ owner: guest.p.saveKey, chest: true, bag: { fur: 1 } }],
    },
  })
  assert.equal(guild.gold, 55)
  assert.equal(guild.renown, 40)
  assert.equal(guild.donations, 12)
  assert.equal(guild.commissions, 3)
  assert.equal(guild.counts[0], 2)
  assert.equal(guild.homes[0].stashes, 2)
  assert.equal(guild.homes[0].stash.log, 4)
  assert.equal(guild.homes[0].rooms[0].owner, guest.p.saveKey)
  assert.equal(guild.homes[0].rooms[0].bag.fur, 1)
  sim.receive(gmClient, { op: 'gm', action: 'guildOfficer', id: guild.id, target: guest.p.saveKey })
  assert.equal(guild.officers.has(guest.p.saveKey), true)
  sim.receive(gmClient, { op: 'gm', action: 'guildLeader', id: guild.id, target: guest.p.saveKey })
  assert.equal(guild.leader, guest.p.saveKey)
  sim.receive(gmClient, { op: 'gm', action: 'guildKick', id: guild.id, target: gm.saveKey })
  assert.equal(gm.guild, null)
  assert.equal(guild.members.size, 1)
  sim.receive(gmClient, { op: 'gm', action: 'guildDissolve', id: guild.id })
  assert.equal(sim.guilds.size, 0)
  assert.equal(guest.p.guild, null)
})

test('GM directories paginate, filter and select a single connected hero at scale', () => {
  const sim = new Simulation()
  const gm = join(sim, 0, 'veille', ['game-master'])
  const inspect = (props) => {
    gm.send({ op: 'gm', action: 'inspect', view: 'players', ...props })
    return gm.messages.at(-1)
  }
  const cap = server.maxPlayers
  const peers = []
  try {
    server.maxPlayers = 500
    for (let i = 1; i < 500; i++) {
      const guest = join(sim, i % 4, 'Hôte' + i)
      peers.push(guest)
      guest.p.x = i % 300
      guest.p.level = 1 + (i % maxLevel)
    }
  } finally {
    server.maxPlayers = cap
  }
  const world = inspect({ view: 'world' })
  assert.deepEqual(Object.keys(world).sort(), ['god', 'op', 'request', 'view'])
  const first = inspect({ request: 42, limit: 500 })
  assert.equal(first.request, 42)
  assert.equal(first.total, 500)
  assert.equal(first.rows.length, gmMenu.pageSize)
  assert.ok(!first.instance && !first.guilds && !first.detail)
  assert.ok(first.rows.every((row) => !row.bag && !row.account && !row.quests))
  assert.ok(Buffer.byteLength(JSON.stringify(first)) < 4096)
  const ids = new Set(first.rows.map((row) => row.id))
  for (let page = 2; page <= first.pages; page++) {
    for (const row of inspect({ page }).rows) ids.add(row.id)
  }
  assert.equal(ids.size, 500)
  assert.equal(inspect({ page: 9999 }).page, first.pages)
  assert.equal(inspect({ query: 'HOTE499 pretre' }).rows[0].id, peers[498].p.id)
  assert.equal(inspect({ query: 'introuvable' }).total, 0)
  assert.equal(inspect({ filter: 'gm' }).total, 1)
  const peer = peers[42]
  peer.p.hp = 0
  peer.p.wantedUntil = sim.time + 10
  assert.equal(inspect({ filter: 'dead' }).rows[0].id, peer.p.id)
  assert.equal(inspect({ filter: 'wanted' }).rows[0].id, peer.p.id)
  assert.equal(inspect({ sort: 'health' }).rows[0].id, peer.p.id)
  assert.equal(inspect({ sort: 'level' }).rows[0].level, maxLevel)
  assert.equal(inspect({ id: peer.p.id }).detail.account, peer.p.account)
  sim.disconnect(peer.client)
  assert.equal(inspect({ id: peer.p.id }).detail, null)
  for (const props of [
    { query: [] },
    { query: 'a'.repeat(gmMenu.queryLength + 1) },
    { sort: 'bag' },
    { page: -1 },
    { page: 1.5 },
    { filter: '__proto__' },
    { view: 'invalid' },
    { id: 7 },
  ])
    assert.equal(inspect(props).op, 'error')
})

test('Staff messages are private, bounded and restricted to a connected target', () => {
  const sim = new Simulation()
  const gm = join(sim, 0, 'veille', ['game-master'])
  const guest = join(sim, 1)
  const peer = join(sim, 2)
  const msg = { op: 'gm', action: 'message', target: guest.p.id, text: 'Bonjour\n' + 'X'.repeat(200) }
  peer.send(msg)
  assert.equal(peer.messages.at(-1).op, 'error')
  gm.send(msg)
  assert.equal(guest.messages.at(-1).channel, 'Maître du jeu')
  assert.equal(guest.messages.at(-1).text, gm.p.name + ' · Bonjour ' + 'X'.repeat(server.chatLength - 8))
  assert.equal(
    peer.messages.some((m) => m.text?.includes('Bonjour')),
    false,
  )
  for (const data of [{ text: ' ' }, { target: null }, { target: gm.p.id }]) {
    gm.send({ ...msg, ...data })
    assert.equal(gm.messages.at(-1).op, 'error')
  }
})

test('GM cape is cosmetic, replicated to peers and saved without granting the role', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-cape-'))
  const sim = new Simulation({ saveDir })
  const connect = (entitlements) => {
    const client = sim.connect(() => {}, false, undefined, 'staff', entitlements)
    sim.receive(client, { op: 'join', name: 'Solstice', race: 2, job: 1, color: '#306ad0', gmCape: false })
    return client
  }
  const gm = connect(['game-master'])
  const hero = sim.players.get(gm.id)
  const appearance = () => [hero.race, hero.job, hero.color, hero.hp, hero.maxHp, { ...hero.profile.gear }]
  const initial = appearance()
  const decode = entityStream()
  let seen
  const observer = sim.connect((msg) => {
    if (msg.op !== 'state') return
    const update = decode(msg).entities.find((entity) => entity.id === gm.id)
    if (update) seen = update
  })
  sim.receive(observer, {
    op: 'join',
    name: 'Givre',
    race: 0,
    job: 0,
    color: '#112233',
    delta: true,
    stream: 2,
  })
  sim.tick()
  assert.equal(seen.gmCape, true)
  sim.receive(observer, { op: 'gm', action: 'morph', cape: true })
  assert.equal(sim.players.get(observer.id).gmCape, false)
  sim.receive(gm, { op: 'gm', action: 'morph', cape: 'false' })
  sim.receive(gm, { op: 'gm', action: 'morph', cape: false, target: observer.id })
  assert.equal(hero.gmCape, true)
  for (const cape of [false, true, false]) {
    sim.receive(gm, { op: 'gm', action: 'morph', cape })
    sim.tick()
    assert.equal(seen.gmCape, cape)
    assert.equal(seen.gm, true)
    assert.deepEqual(appearance(), initial)
  }
  sim.disconnect(gm)
  const again = connect(['game-master'])
  assert.equal(sim.players.get(again.id).gmCape, false)
  sim.receive(again, { op: 'gm', action: 'morph', cape: true })
  sim.disconnect(again)
  assert.equal(readSave(saveDir, 'staff', 'Solstice').gmCape, true)
  const ordinary = sim.players.get(connect([]).id)
  assert.equal(ordinary.gm, false)
  assert.equal(ordinary.gmCape, false)
})

test('Game master no clip flies through obstacles and lands on solid ground', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const gm = join(sim, 0, 'player', ['game-master'])
  gm.p.x = 0
  gm.p.z = 3.2
  gm.p.y = 0
  assert.equal(blocked(0, 0), true)
  for (let i = 1; i <= 12; i++) {
    gm.send({ op: 'move', x: 0, z: -1, yaw: 0, seq: i })
    sim.tick()
  }
  assert.ok(gm.p.z > 2.2)
  gm.send({ op: 'gm', action: 'noclip' })
  assert.equal(gm.p.noclip, true)
  assert.equal(
    gm.messages.find((m) => m.text === 'No clip activé. Espace pour monter, Ctrl pour descendre.')?.channel,
    'Maître du jeu',
  )
  for (let i = 20; i <= 22; i++) {
    gm.send({ op: 'move', x: 0, z: -1, yaw: 0, rise: true, seq: i })
    sim.tick()
  }
  assert.ok(Math.hypot(gm.p.x, gm.p.z) < 1.5)
  assert.ok(gm.p.y > 3)
  assert.equal(gm.p.speed, game.noclipSpeed)
  gm.send({ op: 'gm', action: 'noclip' })
  assert.equal(gm.p.noclip, false)
  assert.equal(gm.messages.find((m) => m.text === 'No clip désactivé.')?.channel, 'Maître du jeu')
  assert.equal(blocked(gm.p.x, gm.p.z), false)
  assert.equal(gm.p.y, height(gm.p.x, gm.p.z))
  gm.p.gm = false
  gm.send({ op: 'gm', action: 'noclip' })
  assert.equal(gm.messages.at(-1).text, 'Action réservée au maître du jeu.')
  assert.equal(gm.p.noclip, false)
})

test('Game master powers hide, haste, execute and cast frost, grace and banish', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const gm = join(sim, 0, 'veille', ['game-master'])
  const guest = join(sim, 1)
  const decode = entityStream()
  let seen
  const observer = sim.connect((msg) => {
    if (msg.op !== 'state') return
    const update = decode(msg).entities.find((entity) => entity.id === gm.p.id)
    if (update) seen = update
  })
  sim.receive(observer, {
    op: 'join',
    name: 'Givre',
    race: 0,
    job: 0,
    color: '#112233',
    delta: true,
    stream: 2,
  })
  guest.send({ op: 'gm', action: 'hidden' })
  assert.equal(guest.messages.at(-1).text, 'Action réservée au maître du jeu.')
  assert.equal(guest.p.hidden, false)
  gm.send({ op: 'gm', action: 'inspect', view: 'powers' })
  assert.equal(gm.messages.at(-1).view, 'powers')
  assert.equal(gm.messages.at(-1).hidden, false)
  const watcher = sim.clients.get(observer.id)
  sim.tick()
  assert.equal(watcher.seen.has(gm.p.id), true)
  gm.send({ op: 'gm', action: 'hidden' })
  assert.equal(gm.p.hidden, true)
  sim.tick()
  assert.equal(watcher.seen.has(gm.p.id), false)
  gm.send({ op: 'gm', action: 'haste' })
  gm.send({ op: 'move', x: 1, z: 0, yaw: 0, seq: 1 })
  sim.tick()
  assert.equal(gm.p.speed, game.speed * gmPowers.haste)
  guest.p.x = 90
  guest.p.z = 90
  sim.players.get(observer.id).x = 90
  sim.players.get(observer.id).z = 90
  const mob = sim.spawn(0, gm.p.x, gm.p.z + 2)
  assert.ok(mob)
  gm.send({ op: 'gm', action: 'unseen' })
  for (let i = 0; i < 8; i++) sim.tick()
  assert.notEqual(mob.aggro, gm.p.id)
  gm.send({ op: 'gm', action: 'smite' })
  hit(sim, gm.p, mob, 1)
  assert.equal(mob.hp, 0)
  const chilled = sim.spawn(0, gm.p.x, gm.p.z + 2)
  gm.send({ op: 'gm', action: 'frost' })
  assert.equal(chilled.slow, gmPowers.frost.slow)
  assert.equal(chilled.slowTime, gmPowers.frost.duration)
  gm.send({ op: 'gm', action: 'frost' })
  assert.equal(gm.messages.at(-1).text, 'Pouvoir en recharge.')
  guest.p.hp = 1
  guest.p.x = gm.p.x
  guest.p.z = gm.p.z
  gm.send({ op: 'gm', action: 'grace' })
  assert.equal(guest.p.hp, guest.p.maxHp)
  gm.send({ op: 'gm', action: 'banish', target: chilled.id })
  assert.equal(chilled.hp, 0)
  sim.players.get(observer.id).x = gm.p.x
  sim.players.get(observer.id).z = gm.p.z
  gm.send({ op: 'gm', action: 'hidden' })
  sim.tick()
  assert.equal(watcher.seen.has(gm.p.id), true)
  assert.equal(seen?.id, gm.p.id)
})

test('Game masters inspect connected heroes and instance usage', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-gm-stats-'))
  const sim = new Simulation({ saveDir })
  const gm = join(sim, 0, 'veille', ['game-master'])
  const guest = join(sim, 1)
  guest.send({ op: 'gm', action: 'inspect' })
  assert.equal(guest.messages.at(-1).text, 'Action réservée au maître du jeu.')
  assert.equal(
    guest.messages.some((message) => message.op === 'gm'),
    false,
  )
  gm.send({ op: 'gm', action: 'inspect', view: 'stats' })
  const roster = gm.messages.at(-1)
  assert.equal(roster.op, 'gm')
  assert.equal(roster.server.online, 2)
  assert.equal(roster.server.maxPlayers, server.maxPlayers)
  assert.equal(roster.server.connections, 2)
  assert.equal(roster.server.paused, false)
  assert.equal(roster.server.guilds, 0)
  assert.ok(roster.server.mobs > 0)
  assert.equal(roster.server.guards, sim.guards.size)
  assert.ok(!roster.players && !roster.rows && !roster.guilds)
  gm.send({ op: 'gm', action: 'inspect', view: 'players', id: guest.p.id })
  const sheet = gm.messages.at(-1).detail
  assert.equal(sheet.level, guest.p.level)
  assert.equal(sheet.zone, zone(guest.p.x, guest.p.z))
  assert.equal(sheet.areaLevel, areaLevel(guest.p))
  assert.equal(sheet.account, '')
  assert.equal(sheet.dead, false)
  gm.send({ op: 'gm', action: 'inspect', view: 'players', id: gm.p.id })
  assert.equal(gm.messages.at(-1).detail.account, 'veille')
  assert.equal(gm.messages.at(-1).detail.gm, true)
  assert.ok(roster.instance.memory.rss > 0)
  assert.ok(roster.instance.memory.heapUsed > 0)
  assert.ok(roster.instance.ram.total > 0)
  assert.ok(roster.instance.ram.used >= 0)
  assert.ok(roster.instance.disk.total > 0)
  assert.equal(roster.instance.cpuCount >= 1, true)
  assert.equal(roster.instance.load.length, 3)
  assert.equal(Number.isFinite(roster.instance.cpuPercent), true)
  assert.equal(roster.instance.pid, process.pid)
})

test('The action-bar consumable eats the assigned inventory item', () => {
  const sim = new Simulation()
  const { p, profile, action, messages } = join(sim)
  p.hp = 10
  action('use')
  assert.equal(profile.bag.bread, undefined)
  assert(p.hp > 10)
  profile.bag.bread = 1
  action('bind', { item: 'bread' })
  assert.equal(profile.consumable, 'bread')
  p.foodUntil = 0
  p.hp = 10
  action('use')
  assert.equal(profile.bag.bread, undefined)
  assert(p.hp > 10)
  assert.equal(messages.find((m) => m.text === 'Pain du refuge consommé.').channel, 'Sac')
})

test('Harvest quality follows yellow and green timing', async () => {
  const { grade } = await import('../shared/harvest.js')
  assert.equal(grade(['miss', 'miss', 'miss']).quantity, 0)
  assert.equal(grade(['hit', 'miss', 'miss']).quantity, cutting.partialYield)
  assert.equal(grade(['hit', 'hit', 'hit']).bonus, 0)
  assert.equal(grade(['perfect', 'hit', 'hit']).bonus, cutting.mixedBonus)
  assert.equal(grade(['perfect', 'perfect', 'perfect']).bonus, cutting.bonus)
})

test('Casting from the riverbank keeps the fisher dry, with synchronized bites and exclusive harvest', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim),
    b = join(sim)
  const node = sim.fields.find((n) => n.item === 'fish')
  const request = { op: 'auto', target: node.id }
  a.send(request)
  assert(!a.p.cut)
  for (const actor of [a, b]) {
    actor.move({ x: 81.7, z: 8 })
    actor.send(request)
  }
  sim.tick()
  assert.equal(node.cutter, a.p.id)
  assert(!b.p.cut)
  assert.equal(a.p.anim, 'fish')
  assert.equal(a.p.cut.round, -1)
  const cast = b.messages.at(-1).entities.find((e) => e.id === a.p.id)
  assert.equal(cast.castLine, dt)
  playCut(sim, a, 3)
  assert.equal(a.p.x, 81.7)
  assert(!a.p.swim)
  assert.equal(node.hp, 0)
  assert.equal(b.messages.filter((e) => e.op === 'fishHit' && e.perfect).length, 3)
  assert.equal(a.profile.bag.fish, economy.yield + cutting.bonus)
  assert.equal(b.profile.bag.fish, undefined)
  assert.equal(a.profile.trades.fish, 1)
})

test('Fish records respect time, bait, water, trophy size and one-time milestones', () => {
  const sim = new Simulation()
  const a = join(sim)
  const { fishing, bag } = a.profile
  const cast = (roll, size = 0, water = 'fish', perfect = 0) => {
    const sequence = [roll, size]
    return recordCatch(sim, a.p, water, perfect, () => sequence.shift())
  }
  sim.hour = 6
  assert.equal(cast(0.93), 'sunfish')
  sim.hour = 18
  assert.equal(cast(0.96), 'eel')
  assert.equal(bag.catch_eel, 1)
  assert.equal(cast(0.999, 0.999, 'lakefish'), 'ancient')
  assert.equal(fishing.records.ancient.best, 255)
  assert.equal(bag.bait, 5)
  a.action('bait', { on: true })
  assert.equal(cast(0.999, 0, 'lakefish'), 'ancient')
  assert.equal(bag.bait, 4)
  assert.deepEqual(fishing.records.ancient, { count: 2, best: 255, trophies: 1 })
  assert.equal(fishing.last.fresh, false)
  assert.equal(fishing.last.record, false)
  assert.equal(fishing.total, 4)
  const b = join(sim)
  assert.equal(
    recordCatch(sim, b.p, 'fish', 0, () => 0.83),
    'fin',
  )
  const c = join(sim)
  c.profile.bag.bait = 1
  c.action('bait', { on: true })
  assert.equal(
    recordCatch(sim, c.p, 'fish', 3, () => 0.83),
    'eel',
  )
  assert.equal(c.profile.bag.bait, undefined)
  assert.equal(join(sim).profile.fishing.total, 0)
})

test('All twelve species can be caught, milestones pay once, and trading preserves personal records', () => {
  const sim = new Simulation()
  const a = join(sim),
    b = join(sim)
  const roll = random(83)
  for (const site of ['fish', 'lakefish']) {
    for (const hour of [12, 22]) {
      sim.hour = hour
      for (let i = 0; i < 100; i++) recordCatch(sim, a.p, site, 3, roll)
    }
  }
  const { fishing, bag } = a.profile
  assert.equal(Object.keys(fishing.records).length, 12)
  assert.equal(fishing.total, 400)
  assert.equal(bag.pearl, 3)
  assert.equal(bag.alloy, 2)
  assert.equal(bag.star, 1)
  assert.equal(a.messages.filter((m) => m.text?.startsWith('Collection ·')).length, 4)
  assert.equal(a.messages.find((m) => m.text?.startsWith('Collection ·')).channel, 'Pêche')
  assert(a.messages.filter((m) => m.op === 'log').every((m) => m.channel === 'Pêche'))
  const count = fishing.records.ancient.count
  assert.equal(bag.catch_ancient, count)
  for (const actor of [a, b]) actor.visit('n2')
  a.action('list', { item: 'catch_ancient', target: 'n2', quantity: 1, price: 8 })
  b.action('purchase', { id: [...sim.lots.keys()][0], target: 'n2' })
  assert.equal(b.profile.bag.catch_ancient, 1)
  assert.equal(b.profile.fishing.total, 0)
  assert.equal(fishing.records.ancient.count, count)
  assert.equal(bag.catch_ancient, count - 1)
})

test('Missing all three bites consumes no bait and creates no catch', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim)
  a.move({ x: 81.7, z: 8 })
  a.profile.bag.bait = 1
  a.action('bait', { on: true })
  a.send({ op: 'auto', target: sim.fields.find((n) => n.item === 'fish').id })
  playCut(sim, a, 0)
  assert.equal(a.profile.fishing.total, 0)
  assert.equal(a.profile.bag.bait, 1)
  assert.equal(a.profile.bag.fish, undefined)
})

test('Guild homes isolate occupants, storage and interactions even at identical coordinates', () => {
  const sim = new Simulation()
  const a = join(sim),
    b = join(sim),
    c = join(sim)
  for (const u of [a, b, c]) u.visit(socialRules.hall)
  const house = (u, action, index = 0, extra = {}) => u.send({ op: 'house', action, index, ...extra })
  for (const [u, name] of [
    [a, 'La neige'],
    [c, 'Le vent'],
  ]) {
    social(u, 'guild', 'create', null, { name })
    u.p.guild.gold = 500
    house(u, 'buy', 0, { upgrade: 'house' })
    house(u, 'buy', 0, { upgrade: 'house' })
    house(u, 'buy', 1, { upgrade: 'house' })
    assert.equal(u.p.guild.homes.length, 1)
    assert.equal(u.p.guild.gold, 455)
    house(u, 'enter')
    assert(!u.p.instance)
  }
  recruit(a, b, 'guild')
  for (const u of [a, b, c]) u.move(socialRules.house.door)
  a.p.wantedUntil = sim.time + 1
  house(a, 'enter')
  assert(!a.p.instance)
  a.p.wantedUntil = 0
  house(a, 'enter', 1)
  assert(!a.p.instance)
  house(a, 'enter')
  house(c, 'enter')
  house(a, 'depositStash', 0, { item: 'bread' })
  assert.equal(a.p.guild.homes[0].stash.bread, undefined)
  const chest = houseWorld(socialRules.house.chests[1].u, socialRules.house.chests[1].v + 0.95)
  a.move(chest)
  house(a, 'depositStash', 0, { item: 'bread' })
  const take = { item: 'bread' }
  house(b, 'withdrawStash', 0, take)
  house(c, 'withdrawStash', 0, take)
  sim.tick()
  assert.equal(a.p.guild.homes[0].stash.bread, 1)
  assert.equal(b.messages.at(-1).social.guild.homes[0].stash, undefined)
  for (const u of [a, c]) {
    assert(u.p.instance)
    assert.deepEqual([...u.client.seen.keys()], [u.p.id])
  }
  house(b, 'enter')
  sim.tick()
  assert(b.client.seen.has(a.p.id))
  assert(a.client.seen.has(b.p.id))
  assert(!a.client.seen.has(c.p.id))
  b.move(chest)
  for (const quantity of [0, -1, '1', null, 1.1, 2]) house(b, 'withdrawStash', 0, { ...take, quantity })
  assert.equal(b.profile.bag.bread, 1)
  house(b, 'withdrawStash', 0, take)
  assert.equal(b.profile.bag.bread, 2)
  social(a, 'guild', 'kick', b)
  assert(!b.p.instance)
  assert.equal(b.p.z, socialRules.house.door.z)
  house(b, 'enter')
  assert(!b.p.instance)
})

test('Guild stairs open assigned rooms and chests stay next to the furniture', () => {
  const sim = new Simulation()
  const a = join(sim),
    b = join(sim)
  a.visit(socialRules.hall)
  social(a, 'guild', 'create', null, { name: 'Les chambres' })
  recruit(a, b, 'guild')
  a.p.guild.gold = 200
  a.send({ op: 'house', action: 'buy', upgrade: 'house' })
  a.send({ op: 'house', action: 'buy', upgrade: 'room' })
  a.send({ op: 'house', action: 'buy', upgrade: 'roomStorage', room: 0 })
  for (const u of [a, b]) {
    u.move(socialRules.house.door)
    u.send({ op: 'house', action: 'enter', index: 0 })
  }
  const stairs = houseWorld(socialRules.house.hallSpawn.u, socialRules.house.hallSpawn.v)
  b.send({ op: 'house', action: 'visit', room: 0 })
  assert.equal(b.p.room, null)
  b.move(stairs)
  b.send({ op: 'house', action: 'visit', room: 0 })
  assert.equal(b.p.room, null)
  a.send({ op: 'house', action: 'assign', room: 0, target: b.p.id })
  b.send({ op: 'house', action: 'visit', room: 0 })
  assert.equal(b.p.room, 0)
  assert.equal(b.p.instance, a.p.guild.id + '/0/r0')
  sim.tick()
  assert(!a.client.seen.has(b.p.id))
  a.move(stairs)
  a.send({ op: 'house', action: 'visit', room: 0 })
  assert.equal(a.p.room, null)
  sim.tick()
  assert(!a.client.seen.has(b.p.id))
  b.profile.bag.bread = 1
  b.send({ op: 'house', action: 'deposit', room: 0, item: 'bread', quantity: 1 })
  assert.equal(a.p.guild.homes[0].rooms[0].bag.bread, undefined)
  b.move(houseWorld(socialRules.house.roomChest.u, socialRules.house.roomChest.v + 0.95))
  b.send({ op: 'house', action: 'deposit', room: 0, item: 'bread', quantity: 1 })
  assert.equal(a.p.guild.homes[0].rooms[0].bag.bread, 1)
  a.send({ op: 'house', action: 'visit', room: null })
  assert.equal(a.p.room, null)
  assert.equal(a.p.instance, a.p.guild.id + '/0')
})

test('Guild donations, merchant commissions and craft contracts use verified amounts', () => {
  const sim = new Simulation()
  const a = join(sim)
  a.visit(socialRules.hall)
  social(a, 'guild', 'create', null, { name: 'Les artisans' })
  const team = a.p.guild
  const donate = (quantity) => a.send({ op: 'house', action: 'donate', quantity })
  for (const bad of [0, null, '1', -1, 1.5, 26, Infinity]) donate(bad)
  assert.equal(team.gold, 0)
  donate(10)
  assert.equal(a.profile.gold, 15)
  assert.equal(team.donations, 10)
  a.visit('n1')
  a.profile.bag.sled = 1
  a.action('sell', { target: 'n1', item: 'sled' })
  const sale = economy.items.sled.value
  assert.equal(a.profile.gold, 15 + sale)
  assert.equal(team.commissions, Math.floor(sale * socialRules.salesShare))
  assert.equal(team.gold, team.commissions + team.donations)
  a.move(sim.stations.get('oven'))
  a.profile.bag.wheat = 10
  const batch = (quantity) => a.action('craft', { item: 'bread', target: 'oven', quantity })
  for (const q of [-1, 0, 1.5, '1', null, 6, 101]) batch(q)
  assert.equal(a.profile.bag.wheat, 10)
  batch(5)
  assert.equal(a.profile.bag.bread, 6)
  assert.equal(a.profile.trades.farm, 5)
  const score = (event) => team.counts[socialRules.contracts.findIndex((q) => q.event === event)]
  assert.equal(score('craft'), 5)
  assert.equal(score('cook'), 0)
  team.renown = 40
  recordCatch(sim, a.p, 'fish', 0, () => 0.999)
  assert.equal(score('rareFish'), 1)
})

test('Boss drops fit every class, sets grant thresholds, and forging consumes only bag items', () => {
  const sim = new Simulation()
  for (let job = 0; job < 4; job++) {
    const u = join(sim, job)
    rewardKill(sim, u.p, { type: 0, tier: 0, boss: true })
    const drops = Object.keys(u.profile.bag).filter((id) => items[id].slot)
    assert.equal(drops.length, 1)
    assert(canWear(job, drops[0]))
    assert.equal(rarity(drops[0]), 2)
  }
  const a = join(sim)
  const bag = a.profile.bag
  const base = a.p.maxHp
  for (const item of ['steelhelm', 'steelcuirass', 'steellegs', 'steelboots']) {
    bag[item] = 1
    a.action('equip', { item })
    if (item === 'steelcuirass') assert.equal(a.p.maxHp, base + 26 + 40 + 18)
  }
  assert.equal(gearBonus(a.profile.gear).damage, 2)
  a.action('unequip', { slot: 'legs' })
  assert.equal(gearBonus(a.profile.gear).damage, 0)
  a.action('salvage', { item: 'steellegs' })
  assert(!bag.scrap)
  a.move(sim.stations.get('forge'))
  a.action('salvage', { item: 'steellegs' })
  a.action('salvage', { item: 'steelhelm' })
  assert.equal(bag.scrap, 3)
  assert.equal(a.profile.gear.head, 'steelhelm')
  Object.assign(bag, { scrap: 4, steelblade: 1, star: 1, wheat: 2 })
  const forge = (item, method = 'forge') => a.action(method, { target: 'forge', item })
  forge('frostbrand')
  assert(!bag.frostbrand)
  a.profile.trades.mine = 18
  forge('bread')
  forge('frostbrand', 'craft')
  assert.equal(bag.wheat, 2)
  assert(!bag.frostbrand)
  forge('frostbrand')
  forge('frostbrand')
  assert.equal(bag.frostbrand, 1)
  for (const id of ['star', 'scrap', 'steelblade']) assert(!bag[id])
  a.action('equip', { item: 'frostbrand' })
  assert.equal(a.profile.gear.weapon, 'frostbrand')
})

test('System chat logs carry their origin', () => {
  const sim = new Simulation()
  const { p, profile, messages, action, visit, move } = join(sim)
  const logs = () => messages.filter((m) => m.op === 'log')
  p.hp = 10
  action('use')
  assert.equal(logs().at(-1).channel, 'Sac')
  setLevel(p, 2)
  action('learn', { index: 0 })
  assert.equal(logs().find((m) => m.text === 'Talent appris.').channel, 'Talent')
  profile.bag.wheat = 2
  const oven = sim.stations.get('oven')
  move({ x: oven.x, z: oven.z + 1.6 })
  action('craft', { item: 'bread', target: 'oven' })
  assert.equal(logs().find((m) => m.text?.startsWith('Fabrication ·')).channel, 'Fabrication')
  assert.equal(logs().find((m) => m.text?.includes('Objectif atteint')).channel, 'Quête')
  visit('n0')
  action('claim', { target: 'n0', index: 2 })
  assert.equal(logs().find((m) => m.text?.includes('Chaud devant')).channel, 'Quête')
  assert(logs().every((m) => typeof m.channel === 'string' && m.channel))
})

test('Player saves reload after disconnect and keep progression', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-save-'))
  const sim = new Simulation({ saveDir, saveSeconds: 60 })
  const a = join(sim)
  setLevel(a.p, 4)
  a.p.xp = 12
  a.profile.gold = 80
  a.profile.bag.wheat = 3
  a.p.hp = 40
  const { x, z } = a.p
  sim.savedAt = 0
  sim.saveSeconds = 0
  sim.tick()
  const file = joinPath(
    saveDir,
    'name-' + encodeURIComponent(a.p.name.toLowerCase()).replace(/%/g, '_') + '.json',
  )
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).profile.gold, 80)
  a.profile.gold = 81
  const hp = a.p.hp
  sim.disconnect(a.client)
  const saved = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(saved.level, 4)
  assert.equal(saved.profile.gold, 81)
  const again = new Simulation({ saveDir })
  const client = again.connect(() => {})
  again.receive(client, { op: 'join', job: 1, race: 1, name: a.p.name, color: '#abcdef' })
  const loaded = again.players.get(client.id)
  assert.equal(loaded.level, 4)
  assert.equal(loaded.xp, 12)
  assert.equal(loaded.profile.gold, 81)
  assert.equal(loaded.profile.bag.wheat, 3)
  assert.equal(loaded.job, 0)
  assert.equal(loaded.race, 0)
  assert.equal(loaded.x, x)
  assert.equal(loaded.z, z)
  assert.equal(loaded.hp, hp)
  writeFileSync(joinPath(saveDir, 'name-casse.json'), '{')
  const broken = again.connect(() => {})
  const errors = []
  again.clients.get(broken.id).send = (msg) => errors.push(msg)
  again.receive(broken, { op: 'join', job: 0, race: 0, name: 'casse', color: '#112233' })
  assert.equal(errors.at(-1).text, 'Sauvegarde illisible.')
})

test('Guilds reload after restart and keep members, gold and house storage', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-guild-'))
  const enter = (sim, name) => {
    const messages = []
    const client = sim.connect((m) => messages.push(m))
    sim.receive(client, { op: 'join', job: 0, race: 0, name, color: '#112233' })
    const p = sim.players.get(client.id)
    return {
      client,
      p,
      messages,
      send: (msg) => sim.receive(client, msg),
      visit: (target) => {
        const npc = sim.npcs.get(target)
        Object.assign(p, { x: npc.x, z: npc.z, y: height(npc.x, npc.z) })
      },
    }
  }
  const sim = new Simulation({ saveDir, saveSeconds: 60 })
  const a = enter(sim, 'Astrid')
  const b = enter(sim, 'Borin')
  a.visit(socialRules.hall)
  b.visit(socialRules.hall)
  a.send({ op: 'social', kind: 'guild', action: 'create', name: 'Les Combles' })
  a.send({ op: 'social', kind: 'guild', action: 'invite', target: b.p.id })
  b.send({ op: 'social', kind: 'guild', action: 'accept', target: a.p.id })
  a.p.profile.gold = 100
  a.send({ op: 'house', action: 'donate', quantity: 90 })
  a.send({ op: 'house', action: 'buy', upgrade: 'house' })
  a.send({ op: 'house', action: 'buy', upgrade: 'room' })
  a.send({ op: 'house', action: 'buy', upgrade: 'roomStorage', room: 0 })
  Object.assign(a.p, socialRules.house.door)
  a.send({ op: 'house', action: 'enter', index: 0 })
  a.send({ op: 'house', action: 'assign', room: 0, target: b.p.id })
  assert.equal(a.p.guild.homes[0].rooms[0].owner, b.p.saveKey)
  const chest = houseWorld(socialRules.house.chests[1].u, socialRules.house.chests[1].v + 0.95)
  Object.assign(a.p, chest, { y: height(chest.x, chest.z) })
  a.send({ op: 'house', action: 'depositStash', index: 0, item: 'bread', quantity: 1 })
  assert.equal(a.p.guild.homes[0].stash.bread, 1)
  const gold = a.p.guild.gold
  const owner = b.p.saveKey
  sim.savedAt = 0
  sim.saveSeconds = 0
  sim.tick()
  const saved = JSON.parse(readFileSync(joinPath(saveDir, 'guilds.json'), 'utf8'))
  assert.equal(saved.guilds[0].name, 'Les Combles')
  assert.equal(saved.guilds[0].gold, gold)
  assert.equal(saved.guilds[0].homes[0].stash.bread, 1)
  sim.disconnect(b.client)
  assert.equal(a.p.guild.members.size, 2)
  sim.tick()
  const roster = a.messages.at(-1).social.guild.members
  assert.equal(roster.find((m) => m.name === 'Borin').online, false)
  sim.disconnect(a.client)
  const again = new Simulation({ saveDir })
  const leader = enter(again, 'Astrid')
  const mate = enter(again, 'Borin')
  assert.equal(leader.p.guild.name, 'Les Combles')
  assert.equal(mate.p.guild, leader.p.guild)
  assert.equal(leader.p.guild.gold, gold)
  assert.equal(leader.p.guild.homes[0].stash.bread, 1)
  assert.equal(leader.p.guild.homes[0].rooms[0].owner, owner)
  assert.equal(leader.p.guild.homes[0].rooms[0].chest, true)
  const rival = enter(again, 'Cadet')
  rival.visit(socialRules.hall)
  rival.send({ op: 'social', kind: 'guild', action: 'create', name: 'Les Combles' })
  assert(!rival.p.guild)
  leader.send({ op: 'social', kind: 'guild', action: 'leave' })
  mate.send({ op: 'social', kind: 'guild', action: 'leave' })
  again.saveAll()
  const empty = new Simulation({ saveDir })
  const founder = enter(empty, 'Dahlia')
  founder.visit(socialRules.hall)
  founder.send({ op: 'social', kind: 'guild', action: 'create', name: 'Les Combles' })
  assert.equal(founder.p.guild.name, 'Les Combles')
  writeFileSync(joinPath(saveDir, 'guilds.json'), '{')
  assert.throws(() => new Simulation({ saveDir }), /guildes illisible/)
})

test('Saved account keeps its hero name, appearance and summary', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-save-'))
  const sim = new Simulation({ saveDir })
  const client = sim.connect(() => {}, false, undefined, 'akadmin')
  sim.receive(client, { op: 'join', job: 2, race: 1, name: 'Givre', color: '#18a086' })
  const hero = sim.players.get(client.id)
  setLevel(hero, 3)
  hero.profile.gold = 44
  sim.disconnect(client)
  const saved = readSave(saveDir, 'akadmin', 'Givre')
  assert.deepEqual(characterSummary(saved), {
    name: 'Givre',
    race: 1,
    job: 2,
    color: '#18a086',
    level: 3,
    gold: 44,
  })
  const again = new Simulation({ saveDir })
  const next = again.connect(() => {}, false, undefined, 'akadmin')
  again.receive(next, { op: 'join', job: 0, race: 0, name: 'Givre', color: '#abcdef' })
  const loaded = again.players.get(next.id)
  assert.equal(loaded.name, 'Givre')
  assert.equal(loaded.race, 1)
  assert.equal(loaded.job, 2)
  assert.equal(loaded.color, '#18a086')
  assert.equal(loaded.level, 3)
  assert.equal(loaded.profile.gold, 44)
})

test('An account can keep several heroes and upgrades a legacy save', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-save-'))
  writeFileSync(
    joinPath(saveDir, 'account-akadmin.json'),
    JSON.stringify({
      version: 1,
      name: 'Givre',
      race: 1,
      job: 2,
      color: '#18a086',
      level: 3,
      xp: 0,
      hp: 40,
      resource: 10,
      x: 0,
      z: 8,
      yaw: 0,
      profile: { gold: 44 },
    }),
  )
  assert.equal(readSave(saveDir, 'akadmin', 'Givre').name, 'Givre')
  assert.deepEqual(
    listCharacters(saveDir, 'akadmin').map((character) => character.name),
    ['Givre'],
  )
  const sim = new Simulation({ saveDir })
  const first = sim.connect(() => {}, false, undefined, 'akadmin')
  sim.receive(first, { op: 'join', job: 0, race: 0, name: 'Givre', color: '#abcdef' })
  assert.equal(sim.players.get(first.id).name, 'Givre')
  assert.equal(sim.players.get(first.id).level, 3)
  sim.disconnect(first)
  const upgraded = JSON.parse(readFileSync(joinPath(saveDir, 'account-akadmin.json'), 'utf8'))
  assert.equal(upgraded.version, 2)
  assert.equal(upgraded.characters.length, 1)
  const second = sim.connect(() => {}, false, undefined, 'akadmin')
  sim.receive(second, { op: 'join', job: 1, race: 2, name: 'AutreNom', color: '#abcdef' })
  assert.equal(sim.players.get(second.id).name, 'AutreNom')
  assert.equal(sim.players.get(second.id).job, 1)
  assert.equal(sim.players.get(second.id).race, 2)
  sim.disconnect(second)
  assert.deepEqual(
    listCharacters(saveDir, 'akadmin').map((character) => character.name),
    ['Givre', 'AutreNom'],
  )
  assert.equal(readSave(saveDir, 'akadmin', 'Givre').level, 3)
  assert.equal(readSave(saveDir, 'akadmin', 'AutreNom').job, 1)
  const taken = []
  const rival = sim.connect((msg) => taken.push(msg), false, undefined, 'otheruser')
  sim.receive(rival, { op: 'join', job: 0, race: 0, name: 'givre', color: '#112233' })
  assert.equal(taken.at(-1).text, 'Ce nom est déjà pris.')
  const local = sim.connect(() => {})
  sim.receive(local, { op: 'join', job: 0, race: 0, name: 'Horace', color: '#112233' })
  sim.disconnect(local)
  const blocked = []
  const named = sim.connect((msg) => blocked.push(msg), false, undefined, 'thirduser')
  sim.receive(named, { op: 'join', job: 0, race: 0, name: 'Horace', color: '#112233' })
  assert.equal(blocked.at(-1).text, 'Ce nom est déjà pris.')
  for (let i = 3; i <= server.maxCharacters; i++) {
    const extra = sim.connect(() => {}, false, undefined, 'akadmin')
    sim.receive(extra, { op: 'join', job: 0, race: 0, name: 'Héros' + i, color: '#112233' })
    assert.equal(sim.players.get(extra.id).name, 'Héros' + i)
    sim.disconnect(extra)
  }
  const overflow = []
  const last = sim.connect((msg) => overflow.push(msg), false, undefined, 'akadmin')
  sim.receive(last, { op: 'join', job: 0, race: 0, name: 'Trop', color: '#112233' })
  assert.equal(overflow.at(-1).text, 'Vous avez déjà le nombre maximal de héros.')
  assert.equal(listCharacters(saveDir, 'akadmin').length, server.maxCharacters)
})

test('Each hero of an account keeps an independent guild seat', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-guild-hero-'))
  const enter = (sim, name) => {
    const client = sim.connect(() => {}, false, undefined, 'akadmin')
    sim.receive(client, { op: 'join', job: 0, race: 0, name, color: '#112233' })
    const p = sim.players.get(client.id)
    return {
      client,
      p,
      send: (msg) => sim.receive(client, msg),
      visit: (target) => {
        const npc = sim.npcs.get(target)
        Object.assign(p, { x: npc.x, z: npc.z, y: height(npc.x, npc.z) })
      },
    }
  }
  const sim = new Simulation({ saveDir })
  const first = enter(sim, 'Shyndard')
  first.visit(socialRules.hall)
  first.send({ op: 'social', kind: 'guild', action: 'create', name: 'Les Combles' })
  assert.equal(first.p.guild.name, 'Les Combles')
  assert.equal(first.p.saveKey, 'name-shyndard')
  assert.equal(first.p.guild.leader, first.p.saveKey)
  sim.disconnect(first.client)
  const second = enter(sim, 'AutreNom')
  assert.equal(second.p.guild, undefined)
  assert.equal(second.p.saveKey, 'name-autrenom')
  sim.disconnect(second.client)
  const again = enter(sim, 'Shyndard')
  assert.equal(again.p.guild.name, 'Les Combles')
  assert.equal(again.p.guild.leader, again.p.saveKey)
  assert.equal(again.p.guild.members.has('name-shyndard'), true)
  assert.equal(again.p.guild.members.has('name-autrenom'), false)
})

test('A legacy account guild seat stays with the named hero', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-guild-legacy-'))
  writeFileSync(
    joinPath(saveDir, 'account-akadmin.json'),
    JSON.stringify({
      version: 2,
      characters: [
        {
          version: 1,
          name: 'Shyndard',
          race: 2,
          job: 0,
          color: '#c02b3f',
          level: 10,
          xp: 0,
          hp: 40,
          resource: 10,
          x: 0,
          z: 8,
          yaw: 0,
          profile: { gold: 44 },
        },
        {
          version: 1,
          name: 'AutreNom',
          race: 1,
          job: 1,
          color: '#18a086',
          level: 1,
          xp: 0,
          hp: 40,
          resource: 10,
          x: 0,
          z: 8,
          yaw: 0,
          profile: { gold: 25 },
        },
      ],
    }),
  )
  writeFileSync(
    joinPath(saveDir, 'guilds.json'),
    JSON.stringify({
      version: 1,
      guilds: [
        {
          id: 65,
          name: 'MJ',
          leader: 'account-akadmin',
          officers: [],
          members: [{ key: 'account-akadmin', name: 'Shyndard', job: 0, level: 10 }],
          renown: 25,
          gold: 936,
          counts: [],
          homes: [
            {
              stashes: 1,
              stash: { fur: 1 },
              rooms: [{ owner: 'account-akadmin', chest: false, bag: {} }],
            },
          ],
          donations: 0,
          commissions: 14,
        },
      ],
    }),
  )
  const sim = new Simulation({ saveDir })
  const enter = (name) => {
    const client = sim.connect(() => {}, false, undefined, 'akadmin')
    sim.receive(client, { op: 'join', job: 0, race: 0, name, color: '#112233' })
    return { client, p: sim.players.get(client.id) }
  }
  const first = enter('Shyndard')
  assert.equal(first.p.guild.name, 'MJ')
  assert.equal(first.p.guild.leader, 'name-shyndard')
  assert.equal(first.p.guild.gold, 936)
  assert.equal(first.p.guild.homes[0].stash.fur, 1)
  assert.equal(first.p.guild.homes[0].rooms[0].owner, 'name-shyndard')
  sim.disconnect(first.client)
  const second = enter('AutreNom')
  assert.equal(second.p.guild, undefined)
  sim.disconnect(second.client)
  sim.saveAll()
  const saved = JSON.parse(readFileSync(joinPath(saveDir, 'guilds.json'), 'utf8'))
  assert.equal(saved.guilds[0].leader, 'name-shyndard')
  assert.equal(saved.guilds[0].members[0].key, 'name-shyndard')
  assert.equal(saved.guilds[0].homes[0].rooms[0].owner, 'name-shyndard')
})

test('The waterfall is walkable and each group owns an isolated, temporary encounter', () => {
  const sim = new Simulation()
  const a = join(sim),
    b = join(sim),
    c = join(sim)
  social(a, 'party', 'create')
  recruit(a, b, 'party')
  const enter = (user) => user.send({ op: 'dungeon' })
  enter(a)
  assert(!a.p.instance)
  for (const u of [a, b, c]) {
    u.p.god = true
    u.move(raid.dungeon.landing)
    walk(u.p, 0, -6)
    assert(atDungeonDoor(u.p))
    enter(u)
    assert(u.p.dungeon)
  }
  assert.equal(a.p.instance, b.p.instance)
  assert.notEqual(a.p.instance, c.p.instance)
  sim.tick()
  const boss = [...sim.mobs.values()].find((m) => m.instance === a.p.instance && m.mega)
  assert.equal(boss.maxHp, Math.round(raid.dungeon.hp * (1 + raid.perPlayer)))
  hit(sim, c.p, boss, 10000)
  assert.equal(boss.hp, boss.maxHp)
  for (const [phase, spec] of raid.dungeon.phases.entries()) {
    if (phase) {
      hit(sim, a.p, boss, 100000)
      assert.equal(boss.hp, Math.floor(boss.maxHp * spec.threshold))
      for (let i = 0; i < 10 / dt && (boss.phase !== phase || !boss.pattern); i++) sim.tick()
    }
    assert.equal(boss.phase, phase)
    assert.equal(boss.pattern.key, spec.opening ?? spec.pattern[0])
    advance(sim, boss.pattern.duration + 0.1)
    if (spec.opening !== 'brood') continue
    const adds = [...sim.mobs.values()].filter((m) => m.summon === boss.id)
    assert.equal(adds.length, raid.attacks.brood.count)
    const hp = boss.hp
    hit(sim, a.p, boss, 400)
    assert.equal(boss.hp, hp)
    const before = structuredClone(a.profile.bag)
    for (const add of adds) hit(sim, a.p, add, 1000)
    sim.tick()
    assert(!boss.shield)
    assert.deepEqual(a.profile.bag, before)
  }
  hit(sim, a.p, boss, 100000)
  assert.equal(a.profile.bag.ink, 1)
  enter(a)
  sim.tick()
  assert(!a.p.instance && sim.mobs.has(boss.id))
  enter(b)
  sim.tick()
  assert(!sim.mobs.has(boss.id))
  assert([...sim.mobs.values()].some((m) => m.instance === c.p.instance))
})

test('Désastroïde preserves each opening and only hits inside marked sectors and rings', () => {
  const cast = { key: 'cleave', marks: [{ x: 0, z: 0, yaw: Math.PI / 2 }] }
  assert(threatened({ x: 10, z: 0 }, cast))
  assert(!threatened({ x: -10, z: 0 }, cast))
  cast.key = 'ring'
  assert(!threatened({ x: 1, z: 0 }, cast))
  assert(threatened({ x: 10, z: 0 }, cast))
  const sim = new Simulation(),
    u = join(sim)
  u.move(raid)
  u.p.god = true
  const boss = [...sim.mobs.values()].find((m) => m.mega)
  for (const [phase, spec] of raid.phases.entries()) {
    for (let i = 0; i < 10 / dt && (boss.phase !== phase || !boss.pattern); i++) sim.tick()
    assert.equal(boss.phase, phase)
    assert.equal(boss.pattern.key, spec.pattern[0])
    advance(sim, boss.pattern.duration + 0.1)
    hit(sim, u.p, boss, 100000)
  }
  assert.equal(u.profile.bag.star, 1)
})

test('Crafted upgrades preserve set bonuses and consume components once, specimens keep their record', () => {
  const sim = new Simulation(),
    a = join(sim),
    bag = a.profile.bag
  a.profile.trades.mine = 18
  Object.assign(bag, { steelhelm: 1, resin: 1, binding: 1, varnish: 1, ember: 1, scrap: 2, catch_ancient: 1 })
  a.move(sim.stations.get('forge'))
  for (let i = 0; i < 2; i++) a.action('forge', { target: 'forge', item: 'deepsteelhelm' })
  assert.equal(bag.deepsteelhelm, 1)
  for (const key of ['steelhelm', 'resin', 'binding', 'varnish', 'ember', 'scrap']) assert(!bag[key])
  a.action('equip', { item: 'deepsteelhelm' })
  assert.equal(a.profile.gear.head, 'deepsteelhelm')
  const outfit = { head: 'steelhelm', chest: 'steelcuirass', legs: 'steellegs', feet: 'steelboots' }
  assert.equal(gearBonus({ ...outfit, head: 'deepsteelhelm' }).damage, gearBonus(outfit).damage + 1)
  const record = { count: 1, best: 255, trophies: 1 }
  a.profile.fishing.records.ancient = { ...record }
  a.action('scale', { item: 'catch_ancient' })
  assert(!bag.scale)
  a.move(sim.stations.get('dock'))
  a.action('scale', { item: 'catch_ancient' })
  assert.equal(bag.scale, rarity('catch_ancient'))
  assert(!bag.catch_ancient)
  assert.deepEqual(a.profile.fishing.records.ancient, record)
})

test('Restart returns only items still listed and restores equipped bonuses exactly once', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-market-'))
  const sim = new Simulation({ saveDir })
  const a = join(sim),
    b = join(sim)
  a.visit('n2')
  b.visit('n2')
  a.profile.bag.deepsteelhelm = 3
  const item = 'deepsteelhelm'
  a.action('equip', { item })
  const max = a.p.maxHp
  a.action('equip', { item })
  assert.equal(a.profile.bag[item], 2)
  for (let i = 0; i < 2; i++) a.action('list', { item, quantity: 1, price: 8, target: 'n2' })
  b.action('purchase', { id: [...sim.lots.keys()][0], target: 'n2' })
  sim.saveAll()
  assert.equal(sim.lots.size, 1)
  assert(!a.profile.bag[item])
  const again = new Simulation({ saveDir })
  const seller = join(again),
    buyer = join(again)
  assert.equal(again.lots.size, 0)
  assert.equal(seller.profile.gear.head, item)
  assert.equal(seller.p.maxHp, max)
  assert.equal(seller.profile.bag[item], 1)
  assert.equal(buyer.profile.bag[item], 1)
  assert.equal(seller.profile.gold, economy.startingGold + 8)
  assert.equal(buyer.profile.gold, economy.startingGold - 8)
})

test('All outer bands supply recipes and every class can forge both legendary branches', () => {
  const sim = new Simulation()
  const recipes = Object.entries(equipment.recipes)
  const stock = new Set(Object.values(economy.shops).flatMap((shop) => shop.stock))
  for (const [tier, zone] of zones.entries()) {
    if (zone.level < 6) continue
    const spawns = [...sim.mobs.values()].filter(
      (m) => m.world !== 'plelan' && m.tier === tier && monsters[m.type].level === zone.level,
    )
    assert(spawns.length > 0, zone.name)
    for (const m of spawns) {
      const id = monsters[m.type].loot
      assert(!stock.has(id))
      assert(recipes.some(([, r]) => r.cost[id]))
    }
  }
  for (const job of [0, 1, 2, 3]) {
    const u = join(sim, job)
    u.profile.trades.mine = 18
    u.move(sim.stations.get('forge'))
    const options = recipes.filter(([id]) => canWear(job, id) && rarity(id) === 4)
    assert(options.some(([, r]) => r.cost.star) && options.some(([, r]) => r.cost.ink))
    for (const [item, recipe] of options) {
      assert(!stock.has(item))
      Object.assign(u.profile.bag, recipe.cost)
      u.action('forge', { item, target: 'forge' })
      u.action('equip', { item })
      assert.equal(u.profile.gear.weapon, item)
    }
    const upgrades = recipes.filter(([id]) => canWear(job, id) && items[id].base)
    assert.equal(upgrades.length, 4)
    for (const [, recipe] of upgrades)
      for (const id of ['resin', 'binding', 'varnish', 'scrap']) assert(recipe.cost[id])
  }
})

test('Familiar rolls are individual, respect each configured threshold and never award duplicates', () => {
  const sim = new Simulation()
  for (const [source, mob, key] of [
    ['normal', { type: 0 }, 'boss0'],
    ['boss', { type: 3, boss: true }, 'boss3'],
    ['mega', { type: 4, mega: true }, 'vesper'],
  ]) {
    const a = join(sim)
    const threshold = familiarRules.dropChance[source]
    rollFamiliar(sim, a.p, mob, () => threshold)
    assert(!a.profile.familiars.includes(key))
    for (let i = 0; i < 2; i++) rollFamiliar(sim, a.p, mob, () => threshold / 2)
    assert.equal(a.profile.familiars.filter((id) => id === key).length, threshold > 0 ? 1 : 0)
  }
  const b = join(sim)
  for (const mob of [{ type: 4, dungeon: true, mega: true }, { type: 1, summon: 'mega' }, { type: 5 }]) {
    rollFamiliar(sim, b.p, mob, () => 0)
  }
  assert.deepEqual(b.profile.familiars, [familiarRules.base])
})

test('Pet runs back over long distances and stays beside a resource for the full harvest', () => {
  const sim = new Simulation()
  const a = join(sim)
  const pet = sim.pets.get(a.p.pet)
  a.move({ x: 0, z: 49 })
  a.p.yaw = 0
  for (let i = 0; i < 110; i++) {
    const x = pet.x,
      z = pet.z
    stepPet(sim, pet)
    const moved = Math.hypot(pet.x - x, pet.z - z)
    if (i === 0) assert(moved > dt * 8)
    assert(moved <= dt * familiarRules.catchUpSpeed + 0.001)
  }
  assert(Math.abs(pet.z - 46.4) < 0.4)
  const node = sim.nodes.get('r0')
  a.move({ x: node.x + 3, z: node.z })
  Object.assign(pet, { x: a.p.x, z: a.p.z })
  a.profile.petLearned.push(1)
  a.profile.petTasks.gather = true
  for (let i = 0; i < 40 && pet.anim !== 'gather'; i++) stepPet(sim, pet)
  assert.equal(pet.anim, 'gather')
  assert.equal(pet.task.id, node.id)
  assert(Math.hypot(pet.x - node.x, pet.z - node.z) < 1)
  a.move({ x: node.x + 8, z: node.z })
  const start = [pet.x, pet.z]
  for (let i = 1; i < Math.floor(familiarRules.gatherTime / dt) - 1; i++) {
    stepPet(sim, pet)
    assert.deepEqual([pet.x, pet.z], start)
    assert(node.hp)
  }
  for (let i = 0; i < 4; i++) stepPet(sim, pet)
  assert.equal(node.hp, 0)
  assert.equal(a.profile.bag.log, 1)
  assert.equal(pet.task, null)
})

test('Pet keeps fighting its prey and does not jump to the next one between strikes', () => {
  const sim = new Simulation(),
    a = join(sim)
  const pet = sim.pets.get(a.p.pet)
  sim.mobs.clear()
  const first = sim.spawn(0, 0, 13),
    second = sim.spawn(0, 0, 15)
  a.p.auto = first.id
  for (let i = 0; i < 12; i++) stepPet(sim, pet)
  assert(first.hp < first.maxHp)
  assert.equal(pet.anim, 'attack')
  first.z = 14
  a.p.auto = second.id
  for (let i = 0; i < 35; i++) stepPet(sim, pet)
  assert.equal(pet.task.id, first.id)
  assert(Math.abs(first.z - pet.z) < 1)
  assert.equal(second.hp, second.maxHp)
  first.hp = 0
  stepPet(sim, pet)
  assert.equal(pet.task.id, second.id)
})

test('Swimming forbids casting and interrupts a shore cast even before the next movement tick', () => {
  const sim = new Simulation(),
    a = join(sim)
  sim.mobs.clear()
  const node = sim.fields.find((n) => n.item === 'fish')
  const cast = () => a.send({ op: 'auto', target: node.id })
  a.move(node)
  cast()
  assert(!a.p.cut)
  sim.tick()
  assert.equal(a.p.anim, 'float')
  a.send({ op: 'move', yaw: 0, x: 0, z: 1 })
  sim.tick()
  assert.equal(a.p.anim, 'swim')
  a.send({ op: 'move', yaw: 0, x: 0, z: 0 })
  a.move({ x: 81.7, z: 8 })
  sim.tick()
  cast()
  assert(a.p.cut)
  hit(sim, sim.spawn(0, 0, 39), sim.pets.get(a.p.pet), 2)
  assert(a.p.cut)
  a.move(node)
  sim.tick()
  assert(!a.p.cut && !node.cutter)
  assert.equal(a.profile.fishing.total, 0)
})

test('Every outdoor zone contains both its species across the map, with no ordinary land spawns in the arena', () => {
  const sim = new Simulation()
  const wild = [...sim.mobs.values()].filter((m) => !m.mega && !m.boss && !m.aquatic && m.world !== 'plelan')
  assert(wild.length > 500)
  for (const [i, z] of zones.entries()) {
    const local = wild.filter((m) => m.tier === i)
    for (const type of z.fauna)
      assert(
        local.some((m) => m.type === type),
        z.name,
      )
    assert(
      local.every((m) => m.level === z.level && z.fauna.includes(m.type)),
      z.name,
    )
    assert(local.every((m) => dangerTier(m.origin.x, m.origin.z) === i))
    assert(new Set(local.map((m) => Math.floor(m.x / 60) + ',' + Math.floor(m.z / 60))).size >= 6)
  }
  assert(wild.every((m) => Math.hypot(m.x - raid.x, m.z - raid.z) > raid.radius))
})

test('High-level sentinels telegraph their projectiles and check range again on impact', () => {
  for (const [type, escape] of [
    [20, false],
    [21, true],
  ]) {
    const sim = new Simulation(),
      a = join(sim)
    sim.mobs.clear()
    sim.pets.clear()
    a.move({ x: 0, z: 365 })
    const m = sim.spawn(type, 0, 375)
    sim.tick()
    assert.equal(m.anim, 'cast')
    advance(sim, monsters[type].windup)
    assert(m.shot)
    assert.equal(a.p.hp, a.p.maxHp)
    if (escape) a.move({ x: 0, z: 350 })
    advance(sim, monsters[type].projectile + 0.1)
    assert.equal(a.p.hp === a.p.maxHp, escape)
  }
})

test('Contiguous provinces share borders and every road and relay landing is walkable', () => {
  for (let z = -959; z < 960; z += 19)
    for (let x = -959; x < 960; x += 19) {
      const hits = regions.flatMap((points, tier) => {
        let inside = false
        for (let i = 0; i < points.length; i++) {
          const [u, v] = points[i],
            [a, b] = points[(i + 1) % points.length]
          if (v > z !== b > z && x < u + ((a - u) * (z - v)) / (b - v)) inside = !inside
        }
        return inside ? [tier] : []
      })
      assert.deepEqual(hits, [dangerTier(x, z)], x + ', ' + z)
    }
  for (const [i, { x, z }] of relays.entries()) {
    assert.equal(dangerTier(x, z), i)
    assert(!blocked(x + 2, z))
  }
  for (const path of roads)
    for (let i = 1; i < path.length; i++) {
      const [x, z] = path[i - 1],
        [u, v] = path[i]
      const count = Math.ceil(Math.hypot(u - x, v - z) * 2)
      for (let n = 0; n <= count; n++) {
        const a = x + ((u - x) * n) / count,
          b = z + ((v - z) * n) / count
        assert(!blocked(a, b), a + ', ' + b)
      }
    }
  for (let z = capital.z + 100; z > capital.z - 49; z--) assert(!blocked(capital.x, z))
})

test('Relays require discovery and proximity, survive saving and preserve old quest progress', () => {
  const sim = new Simulation()
  const a = join(sim)
  const travel = (index) => a.action('travel', { index })
  a.move({ x: relays[0].x + 2, z: relays[0].z })
  travel(9)
  assert.equal(a.p.z, 24)
  a.move({ x: relays[9].x + 2, z: relays[9].z })
  sim.tick()
  assert.deepEqual(a.p.profile.relays, [0, 9])
  const data = snapshot(a.p)
  data.profile.quests = [-1, 2, 1, 0, 0, 0, 0]
  applySave(a.p, data)
  assert.deepEqual(a.p.profile.quests, [-1, 2, 1, ...quests.slice(3).map(() => 0)])
  assert.deepEqual(a.p.profile.relays, [0, 9])
  a.p.wantedUntil = sim.time + 1
  travel(0)
  assert.equal(a.p.z, -732)
  a.p.wantedUntil = 0
  travel(0)
  assert.equal(a.p.z, 24)
  travel(9)
  assert.equal(a.p.z, 24)
  advance(sim, 2.1)
  a.move({ x: 0, z: 10 })
  travel(9)
  assert.equal(a.p.z, 10)
  a.move({ x: relays[0].x + 2, z: relays[0].z })
  travel(9)
  assert.equal(a.p.z, -732)
  a.visit('n7')
  a.action('list', { item: 'bread', target: 'n7', quantity: 1, price: 20 })
  assert.equal(sim.lots.size, 1)
})

test('The nine quests follow their chain, pay once and unlock the next objective', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const user = join(sim)
  const { profile } = user
  assert.equal(profile.quests.length, quests.length)
  assert.deepEqual(
    quests.slice(0, 9).map((_, i) => activeQuest(profile.quests, i)),
    [true, true, true, false, false, false, false, false, false],
  )
  slay(sim, user, 0)
  slay(sim, user, 0)
  assert.equal(profile.quests[0], 2)
  assert(user.messages.some((m) => m.channel === 'Quête' && m.text?.includes('Réveil en fanfare')))
  claimQuest(user, 0)
  assert(activeQuest(profile.quests, 3))
  profile.bag.log = 4
  craftAt(user, sim, 'bench', 'plank', 2)
  assert.equal(profile.bag.plank, 2)
  assert.equal(profile.quests[1], 2)
  claimQuest(user, 1)
  assert(activeQuest(profile.quests, 4))
  profile.bag.wheat = (profile.bag.wheat || 0) + 2
  craftAt(user, sim, 'oven', 'bread')
  assert.equal(profile.quests[2], 1)
  claimQuest(user, 2)
  assert(activeQuest(profile.quests, 5))
  slay(sim, user, 0, true)
  assert.equal(profile.quests[3], 1)
  claimQuest(user, 3)
  assert(activeQuest(profile.quests, 6))
  unlockSled(profile)
  profile.bag.plank = 2
  profile.bag.tusk = 1
  craftAt(user, sim, 'bench', 'sled')
  assert.equal(profile.bag.sled, 1)
  assert.equal(profile.quests[4], 1)
  claimQuest(user, 4)
  unlockPie(profile)
  Object.assign(profile.bag, { wheat: 2, rye: 2, bread: 1 })
  craftAt(user, sim, 'oven', 'pie')
  assert.equal(profile.bag.pie, 1)
  assert.equal(profile.quests[5], 1)
  claimQuest(user, 5)
  slay(sim, user, 4, true)
  assert.equal(profile.quests[6], 1)
  claimQuest(user, 6)
  assert(activeQuest(profile.quests, 7) && activeQuest(profile.quests, 8))
  for (let i = 0; i < 3; i++) slay(sim, user, 22)
  assert.equal(profile.quests[7], 3)
  claimQuest(user, 7)
  for (let i = 0; i < 4; i++) slay(sim, user, 20)
  assert.equal(profile.quests[8], 4)
  claimQuest(user, 8)
  assert.deepEqual(
    profile.quests.slice(0, 9),
    quests.slice(0, 9).map(() => -1),
  )
  const gold = profile.gold
  user.visit('n7')
  user.action('claim', { target: 'n7', index: 8 })
  assert.equal(profile.gold, gold)
  assert.equal(profile.quests[8], -1)
})

test('Quest progress and claims require the right target, NPC, range and prerequisite', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const user = join(sim)
  const { profile, visit, move } = user
  slay(sim, user, 1)
  assert.equal(profile.quests[0], 0)
  slay(sim, user, 0)
  assert.equal(profile.quests[0], 1)
  visit('n3')
  refuseClaim(user, 0, 'n3')
  slay(sim, user, 0)
  slay(sim, user, 0)
  assert.equal(profile.quests[0], 2)
  visit('n0')
  refuseClaim(user, 0, 'n0')
  move({ x: 0, z: 10 })
  refuseClaim(user, 0, 'n3', 'Approchez-vous du marchand.')
  visit('n3')
  refuseClaim(user, 3, 'n3')
  refuseClaim(user, 99, 'n3')
  refuseClaim(user, '0', 'n3')
  claimQuest(user, 0)
  slay(sim, user, 0)
  assert.equal(profile.quests[0], -1)
  assert.equal(profile.quests[3], 0)
  profile.bag.log = 2
  craftAt(user, sim, 'bench', 'plank')
  assert.equal(profile.quests[1], 1)
  unlockSled(profile)
  profile.bag.plank = 2
  profile.bag.tusk = 1
  craftAt(user, sim, 'bench', 'sled')
  assert.equal(profile.bag.sled, 1)
  assert.equal(profile.quests[4], 0)
  profile.bag.wheat = (profile.bag.wheat || 0) + 2
  craftAt(user, sim, 'oven', 'bread')
  claimQuest(user, 2)
  unlockPie(profile)
  Object.assign(profile.bag, { wheat: 2, rye: 2, bread: 1 })
  craftAt(user, sim, 'oven', 'pie')
  assert.equal(profile.quests[5], 1)
  visit('n0')
  refuseClaim(user, 5, 'n0')
  slay(sim, user, 4, true)
  assert.equal(profile.quests[6], 0)
  slay(sim, user, 22)
  slay(sim, user, 20)
  assert.equal(profile.quests[7], 0)
  assert.equal(profile.quests[8], 0)
})

test('Quest progress and claimed rewards survive disconnect and reload', () => {
  const saveDir = mkdtempSync(joinPath(tmpdir(), 'frostvale-quests-'))
  const sim = new Simulation({ saveDir })
  sim.mobs.clear()
  const a = join(sim)
  slay(sim, a, 0)
  a.profile.bag.log = 2
  craftAt(a, sim, 'bench', 'plank')
  a.profile.bag.wheat = 2
  craftAt(a, sim, 'oven', 'bread')
  claimQuest(a, 2)
  const saved = a.profile.quests.slice()
  assert.deepEqual(saved, [1, 1, -1, ...quests.slice(3).map(() => 0)])
  sim.disconnect(a.client)
  const again = new Simulation({ saveDir })
  const client = again.connect(() => {})
  again.receive(client, { op: 'join', job: 1, race: 1, name: a.p.name, color: '#abcdef' })
  assert.deepEqual(again.players.get(client.id).profile.quests, saved)
})

test('Death keeps the bag, gold and quests until the hero respawns in the village', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const user = join(sim)
  const { p, profile, action, visit, send } = user
  slay(sim, user, 0)
  slay(sim, user, 0)
  const bag = { ...profile.bag }
  const gold = profile.gold
  const progress = profile.quests.slice()
  p.hp = 0
  visit('n3')
  action('claim', { target: 'n3', index: 0 })
  action('craft', { item: 'bread', target: 'oven' })
  action('eat', { item: 'bread' })
  send({ op: 'skill', skill: 0 })
  assert.deepEqual(profile.bag, bag)
  assert.equal(profile.gold, gold)
  assert.deepEqual(profile.quests, progress)
  assert.equal(p.hp, 0)
  send({ op: 'respawn' })
  assert.equal(p.hp, p.maxHp)
  assert.equal(p.x, game.spawn.x)
  assert.equal(p.z, game.spawn.z)
  assert.deepEqual(profile.bag, bag)
  assert.equal(profile.gold, gold)
  assert.deepEqual(profile.quests, progress)
  claimQuest(user, 0)
})

test('Kill rewards and quest credit stay with a living attacker inside the reward radius', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const far = join(sim),
    near = join(sim),
    fallen = join(sim)
  const remote = sim.spawn(0, 0, 42)
  far.move({ x: 0, z: 42 + game.rewardRadius + 2 })
  hit(sim, far.p, remote, 100000)
  assert.equal(remote.hp, 0)
  assert.equal(far.profile.quests[0], 0)
  assert.equal(far.profile.gold, economy.startingGold)
  assert.equal(far.profile.bag.fur, undefined)
  const close = sim.spawn(0, 0, 42)
  near.move({ x: 0, z: 43 })
  hit(sim, near.p, close, 100000)
  assert.equal(near.profile.quests[0], 1)
  assert(near.profile.gold > economy.startingGold)
  assert(near.profile.bag.fur >= 1)
  const shared = sim.spawn(0, 0, 42)
  fallen.move({ x: 0, z: 43 })
  near.move({ x: 0, z: 43 })
  hit(sim, fallen.p, shared, 1)
  fallen.p.hp = 0
  hit(sim, near.p, shared, 100000)
  assert.equal(fallen.profile.quests[0], 0)
  assert.equal(fallen.profile.gold, economy.startingGold)
  assert.equal(near.profile.quests[0], 2)
})

test('A basic attack can finish a marmot and advance the opening quest', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const user = join(sim)
  user.move({ x: 0, z: 40 })
  const mob = sim.spawn(0, 0, 42)
  user.move({ x: mob.x, z: mob.z + 1.4 })
  const gold = user.profile.gold
  for (let i = 0; i < 24 && mob.hp > 0; i++) {
    user.send({ op: 'skill', skill: 0, target: mob.id })
    advance(sim, 0.5)
  }
  assert.equal(mob.hp, 0)
  assert.equal(user.profile.quests[0], 1)
  assert(user.profile.gold > gold)
  assert(user.profile.bag.fur >= 1)
  assert(user.p.xp > 0 || user.p.level > 1)
})

test('Harvesting wheat, baking bread and eating it restores health', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const user = join(sim)
  const node = [...sim.nodes.values()].find((n) => n.item === 'wheat' && n.hp)
  user.move(node)
  user.send({ op: 'auto', target: node.id })
  playCut(sim, user, cutting.rounds)
  assert(user.profile.bag.wheat >= 2)
  craftAt(user, sim, 'oven', 'bread')
  assert.equal(user.profile.quests[2], 1)
  assert.equal(user.profile.bag.bread, 2)
  user.p.hp = 10
  user.p.foodUntil = 0
  user.action('eat', { item: 'bread' })
  assert(user.p.hp > 10)
  assert.equal(user.profile.bag.bread, 1)
})

test('Every trade node can be learned and unlocks its gather or recipe', () => {
  const sim = new Simulation()
  const user = join(sim)
  const { profile, action } = user
  action('learnTrade', { trade: 'lumber', index: 1 })
  assert(!profile.skills.lumber.includes(1))
  assert.equal(user.messages.filter((m) => m.op === 'error').at(-1).text, 'Talent de métier indisponible.')
  for (const [trade, nodes] of Object.entries(professions.nodes)) {
    profile.trades[trade] = 18
    for (const node of nodes) {
      if (profile.skills[trade].includes(node.id)) continue
      if (node.requires && !node.requires.some((id) => profile.skills[trade].includes(id))) {
        action('learnTrade', { trade, index: node.id })
        assert(!profile.skills[trade].includes(node.id), trade + ':' + node.id)
      }
    }
  }
  learnAllTrades(user)
  for (const item of Object.keys(economy.fields)) assert(unlockedGather(profile, item), item)
  for (const item of Object.keys(economy.recipes)) assert(unlockedRecipe(profile, item), item)
})

test('Every resource can be harvested after its trade unlock, and locked nodes stay closed', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const locked = join(sim)
  for (const item of ['cedar', 'herb', 'lakefish', 'ironore', 'shard']) {
    const node = sim.fields.find((n) => n.item === item && n.hp)
    locked.move(harvestSpot(node))
    locked.send({ op: 'auto', target: node.id })
    assert(!locked.p.cut, item)
    assert.equal(
      locked.messages.filter((m) => m.op === 'error').at(-1).text,
      'Débloquez cette ressource dans l’arbre du métier (M).',
    )
  }
  const user = join(sim)
  learnAllTrades(user)
  for (const item of Object.keys(economy.fields)) {
    const node = sim.fields.find((n) => n.item === item && n.hp)
    const before = user.profile.bag[item] || 0
    harvest(sim, user, node)
    assert(user.profile.bag[item] > before, item)
    assert.equal(node.hp, 0)
  }
  const tree = [...sim.nodes.values()].find((n) => n.tree && !n.city && n.hp)
  const logs = user.profile.bag.log || 0
  harvest(sim, user, tree)
  assert(user.profile.bag.log > logs)
})

test('Every profession recipe crafts at its station and respects rank, unlock and ingredients', () => {
  const sim = new Simulation()
  const user = join(sim)
  const { profile } = user
  profile.bag.wheat = 1
  craftAt(user, sim, 'dock', 'bait')
  assert.equal(profile.bag.bait, 1)
  profile.trades.farm = 4
  Object.assign(profile.bag, { wheat: 2, rye: 2, bread: 1 })
  craftAt(user, sim, 'oven', 'pie')
  assert(!profile.bag.pie)
  assert.equal(
    user.messages.filter((m) => m.op === 'error').at(-1).text,
    'Recette verrouillée dans le métier.',
  )
  profile.bag.log = 2
  craftAt(user, sim, 'oven', 'plank')
  assert(!profile.bag.plank)
  learnAllTrades(user)
  for (const [item, recipe] of Object.entries(economy.recipes)) {
    const held = Object.fromEntries(Object.keys(recipe.cost).map((key) => [key, profile.bag[key] || 0]))
    for (const [key, n] of Object.entries(recipe.cost)) profile.bag[key] = (profile.bag[key] || 0) + n
    const before = profile.bag[item] || 0
    craftAt(user, sim, tradeStation[recipe.trade], item)
    const produced = item === 'bait' ? 2 : 1
    assert.equal(profile.bag[item], before + produced, item)
    for (const [key, n] of Object.entries(recipe.cost))
      assert.equal(profile.bag[key] || 0, held[key], item + ':' + key)
  }
  const bread = profile.bag.bread || 0
  profile.bag.wheat = 4
  craftAt(user, sim, 'oven', 'bread', 2)
  assert.equal(profile.bag.bread, bread + 2)
  assert(!profile.bag.wheat)
})

test('Every forge recipe can be produced once the miner reaches the required rank', () => {
  const sim = new Simulation()
  const user = join(sim)
  user.profile.trades.mine = 18
  user.move(sim.stations.get('forge'))
  for (const [item, recipe] of Object.entries(equipment.recipes)) {
    Object.assign(user.profile.bag, recipe.cost)
    user.action('forge', { item, target: 'forge' })
    assert.equal(user.profile.bag[item], 1, item)
    for (const key of Object.keys(recipe.cost)) assert(!user.profile.bag[key], item + ':' + key)
  }
})

test('Every shop stock can be bought and every specialist buys back its goods', () => {
  const sim = new Simulation()
  const user = join(sim)
  user.profile.gold = 100000
  for (const [npc, shop] of Object.entries(economy.shops)) {
    if (!shop.stock.length) continue
    user.visit(npc)
    for (const item of shop.stock) {
      const gold = user.profile.gold
      const before = user.profile.bag[item] || 0
      user.action('buy', { target: npc, item })
      assert.equal(user.profile.bag[item], before + 1, npc + ':' + item)
      assert.equal(user.profile.gold, gold - items[item].value * economy.shopMarkup)
    }
  }
  for (const [item, spec] of Object.entries(items)) {
    if (!spec.npc || !economy.shops[spec.npc]) continue
    user.profile.bag[item] = 1
    user.visit(spec.npc)
    const gold = user.profile.gold
    user.action('sell', { target: spec.npc, item })
    assert(!user.profile.bag[item], item)
    assert.equal(user.profile.gold, gold + spec.value)
  }
})

test('Every cooked food restores health or energy', () => {
  const sim = new Simulation()
  const user = join(sim)
  for (const [item, spec] of Object.entries(economy.items)) {
    if (!spec.heal && !spec.energy) continue
    user.profile.bag[item] = 1
    user.p.hp = 1
    user.p.resource = 1
    user.p.foodUntil = 0
    const hp = user.p.hp,
      resource = user.p.resource
    user.action('eat', { item })
    assert(!user.profile.bag[item], item)
    if (spec.heal) assert(user.p.hp > hp, item)
    if (spec.energy) assert(user.p.resource > resource, item)
  }
})

test('Every monster type and mini-boss grants its loot to the attacker', async () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const user = join(sim)
  setLevel(user.p, maxLevel)
  const { landscape } = await import('../shared/landscape.js')
  for (let type = 0; type < monsters.length; type++) {
    const aquatic = !!monsters[type].aquatic
    const world = monsters[type].world ?? 'frostvale'
    user.p.world = world
    const spot = world === 'plelan' ? landscape.visitors[0] : { x: aquatic ? 80 : 0, z: aquatic ? 8 : 42 }
    const mob = sim.spawn(type, spot.x, spot.z)
    assert(mob, monsters[type].name)
    Object.assign(user.p, { x: mob.x, z: mob.z + 1.2, y: height(mob.x, mob.z + 1.2, world) })
    const before = user.profile.bag[monsters[type].loot] || 0
    hit(sim, user.p, mob, 100000)
    assert.equal(mob.hp, 0)
    assert(user.profile.bag[monsters[type].loot] > before, monsters[type].name)
  }
  user.p.world = 'frostvale'
  for (let type = 0; type < bosses.variants.length; type++) {
    const before = user.profile.bag.crown || 0
    slay(sim, user, type, true)
    assert.equal(user.profile.bag.crown, before + 1)
  }
})

test('Every class can learn its full talent tree and every familiar talent', () => {
  for (let job = 0; job < 4; job++) {
    const sim = new Simulation()
    const user = join(sim, job)
    setLevel(user.p, maxLevel)
    let progressed = true
    while (progressed) {
      progressed = false
      for (let index = 0; index < talents.nodes.length; index++) {
        if (user.profile.learned.includes(index)) continue
        user.action('learn', { index })
        if (user.profile.learned.includes(index)) progressed = true
      }
    }
    assert.equal(user.profile.learned.length, maxLevel - 1)
    setLevel(user.p, 3)
    for (let index = 0; index < familiarRules.nodes.length; index++) user.action('learnPet', { index })
    assert.equal(user.profile.petLearned.length, familiarRules.nodes.length)
  }
})

test('Every guild contract can be completed and claimed at the hall', () => {
  const sim = new Simulation()
  for (const mob of [...sim.mobs.values()]) if (!mob.mega) sim.mobs.delete(mob.id)
  const user = join(sim)
  setLevel(user.p, maxLevel)
  user.p.god = true
  user.visit(socialRules.hall)
  user.send({ op: 'social', kind: 'guild', action: 'create', name: 'Les contrats' })
  const guild = user.p.guild
  assert(guild)
  learnAllTrades(user)
  const claim = (index) => {
    user.visit(socialRules.hall)
    user.send({ op: 'social', kind: 'guild', action: 'claim', index })
    assert.equal(guild.counts[index], -1, socialRules.contracts[index].name)
  }
  const finish = (event) => {
    const index = socialRules.contracts.findIndex((q) => q.event === event)
    assert.equal(guild.counts[index], socialRules.contracts[index].count, event)
    claim(index)
  }
  for (let i = 0; i < 2; i++) {
    const tree = [...sim.nodes.values()].find((n) => n.tree && !n.city && n.hp)
    harvest(sim, user, tree)
  }
  finish('lumber')
  for (const item of ['wheat', 'rye'])
    harvest(
      sim,
      user,
      sim.fields.find((n) => n.item === item && n.hp),
    )
  finish('farm')
  for (let i = 0; i < 4; i++) slay(sim, user, 0)
  finish('kill')
  for (let i = 0; i < 3; i++)
    harvest(
      sim,
      user,
      sim.fields.find((n) => n.item === 'fish' && n.hp),
    )
  finish('fish')
  for (let i = 0; i < 3; i++)
    harvest(
      sim,
      user,
      sim.fields.find((n) => n.item === 'copper' && n.hp),
    )
  finish('mine')
  user.profile.bag.wheat = 10
  for (let i = 0; i < 5; i++) craftAt(user, sim, 'oven', 'bread')
  finish('craft')
  finish('cook')
  slay(sim, user, 0, true)
  finish('boss')
  for (let i = 0; i < 2; i++) {
    const mob = sim.spawn(6 + i, 80, 8)
    assert(mob)
    user.move({ x: mob.x, z: mob.z + 1.2 })
    hit(sim, user.p, mob, 100000)
  }
  finish('octopus')
  for (let i = 0; i < 2; i++) recordCatch(sim, user.p, 'fish', 3, () => 0.999)
  finish('rareFish')
  user.profile.trades.mine = 18
  user.move(sim.stations.get('forge'))
  for (const item of ['silkshoes', 'studboots', 'steelboots']) {
    Object.assign(user.profile.bag, equipment.recipes[item].cost)
    user.action('forge', { item, target: 'forge' })
  }
  finish('forge')
  for (let i = 0; i < 3; i++) slay(sim, user, 4)
  finish('elite')
  const mega = [...sim.mobs.values()].find((m) => m.mega && !m.dungeon)
  user.move({ x: mega.x, z: mega.z + 8 })
  for (let i = 0; i < 40 && mega.hp > 0; i++) {
    hit(sim, user.p, mega, 100000)
    advance(sim, 3)
  }
  assert.equal(mega.hp, 0)
  finish('vesper')
  assert.equal(socialRules.contracts.length, guild.counts.length)
  assert(guild.counts.every((n) => n === -1))
})

test('Wells isolate parties, expire, pay once and return to the correct province', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const a = join(sim),
    b = join(sim),
    c = join(sim)
  social(a, 'party', 'create')
  recruit(a, b, 'party')
  const enter = (user) => user.send({ op: 'dungeon' })
  enter(a)
  assert(!a.p.instance)
  for (const [i, w] of wells.entries()) {
    assert.equal(dangerTier(w.x, w.z), i + 1)
    assert(!blocked(w.x, w.z, 0.4))
  }
  for (const user of [a, b, c]) {
    user.move(wells[0])
    enter(user)
    assert(user.p.rift)
  }
  sim.tick()
  assert.equal(a.p.instance, b.p.instance)
  assert.notEqual(a.p.instance, c.p.instance)
  assert.equal(snapshot(a.p).x, wells[0].x)
  const wave = (user) => [...sim.mobs.values()].filter((m) => m.instance === user.p.instance)
  const stranger = wave(c)[0]
  hit(sim, a.p, stranger, 10000)
  assert.equal(stranger.hp, stranger.maxHp)
  for (let n = 1; n <= expeditions.waves; n++) {
    assert.equal(a.p.rift.wave, n)
    assert.equal(wave(a).length, n + 1)
    for (const m of wave(a)) {
      assert(zones[1].fauna.includes(m.type))
      hit(sim, a.p, m, 100000)
    }
    sim.tick()
  }
  assert(a.p.rift.cleared)
  sim.tick()
  assert.equal(b.messages.filter((m) => m.op === 'victory' && m.rift).length, 1)
  assert(!a.profile.bag.ink)
  enter(a)
  assert(!a.p.instance)
  assert.equal(a.p.x, wells[0].x)
  enter(a)
  assert(!a.p.instance)
  sim.time += expeditions.duration
  sim.tick()
  assert(!c.p.instance)
  assert.equal(sim.mobs.size, 0)
  assert.equal(sim.rifts.size, 0)
  enter(c)
  assert(!c.p.instance)
})

test('Lairs and shiny kills persist and the victory panel reflects actual drops', () => {
  const sim = new Simulation(),
    user = join(sim)
  sim.mobs.clear()
  const { p, profile, messages } = user
  sim.tick()
  assert.deepEqual(profile.lairs, [])
  user.move(bosses.variants[0])
  sim.tick()
  const m = sim.spawn(0, p.x, p.z)
  m.shiny = true
  hit(sim, p, m, 1000)
  const before = { ...profile.bag },
    gold = profile.gold
  slay(sim, user, 0, true)
  const result = messages.find((m) => m.op === 'victory')
  assert.equal(result.gold, profile.gold - gold)
  assert.equal(result.loot.crown, 1)
  for (const [id, n] of Object.entries(result.loot)) assert.equal(profile.bag[id] - (before[id] || 0), n)
  applySave(p, snapshot(p))
  assert(p.profile.lairs.includes(0))
  assert(!p.profile.lairs.includes(bosses.variants.length))
  assert.equal(p.profile.hunt[0].count, 1)
  assert.equal(p.profile.hunt[0].best, m.level)
})

test('Repeatable work checks level and requires fresh crafts after collection', () => {
  const sim = new Simulation(),
    user = join(sim)
  const { p, profile } = user
  const i = quests.findIndex((q) => q.repeat && q.event === 'craft')
  const q = quests[i]
  profile.bag.log = 20
  craftAt(user, sim, 'bench', q.key, q.count)
  assert.equal(profile.quests[i], 0)
  setLevel(p, q.level)
  craftAt(user, sim, 'hamlet0', q.key, q.count)
  user.visit(q.npc)
  user.action('claim', { target: q.npc, index: i })
  assert.equal(profile.quests[i], 0)
  assert.equal(profile.repeats[i], 1)
  assert(profile.repeatAt[i] > Date.now())
  refuseClaim(user, i, q.npc)
  craftAt(user, sim, 'hamlet0', q.key, q.count)
  assert.equal(profile.quests[i], 0)
  user.action('claim', { target: q.npc, index: i })
  assert.equal(profile.repeats[i], 1)
  profile.repeatAt[i] = Date.now() - 1
  craftAt(user, sim, 'hamlet0', q.key, q.count)
  user.visit(q.npc)
  user.action('claim', { target: q.npc, index: i })
  assert.equal(profile.quests[i], 0)
  assert.equal(profile.repeats[i], 2)
  refuseClaim(user, i, q.npc)
  const route = quests.findIndex((q) => q.event === 'explore')
  user.move(places[quests[route].key])
  sim.tick()
  assert.equal(profile.quests[route], 1)
  applySave(p, snapshot(p))
  assert.equal(p.profile.repeats[i], 2)
  assert(p.profile.repeatAt[i] > Date.now())
})

test('Guild storage counts distinct stacks and charges each five-slot upgrade', () => {
  const sim = new Simulation(),
    user = join(sim)
  user.visit(socialRules.hall)
  social(user, 'guild', 'create', null, { name: 'Les malles' })
  const guild = user.p.guild
  const house = (action, data = {}) => user.send({ op: 'house', action, ...data })
  guild.gold = socialRules.upgrades.house.cost
  house('buy', { upgrade: 'house' })
  user.move(socialRules.house.door)
  house('enter', { index: 0 })
  user.move(houseWorld(-0.5, -1.4))
  const { stash } = guild.homes[0]
  for (const item of ['log', 'rye', 'wheat', 'fish', 'copper', 'herb']) {
    user.profile.bag[item] = 2
    house('depositStash', { item })
  }
  assert.equal(Object.keys(stash).length, 5)
  assert(!stash.herb)
  house('depositStash', { item: 'log' })
  assert.equal(stash.log, 2)
  house('buy', { upgrade: 'stash' })
  assert.equal(guild.homes[0].stashes, 1)
  guild.gold = socialRules.upgrades.stash.cost
  house('buy', { upgrade: 'stash' })
  assert.equal(guild.gold, 0)
  house('depositStash', { item: 'herb' })
  assert.equal(stash.herb, 1)
})

test('Wire patches cut movement traffic and reset on removal and optional field loss', () => {
  const write = entityStream(true),
    read = entityStream()
  const a = {
    kind: 'player',
    id: 'p1',
    name: 'Skadi',
    gear: { head: 'helmet' },
    cd: [0, 0],
    x: 1,
    castLine: 1,
  }
  const b = { ...a, x: 2, cd: [0, 0] }
  const c = { ...b }
  delete c.castLine
  const state = (entities, remove = []) => ({ op: 'state', entities, remove })
  const roundtrip = (message) => {
    const encoded = JSON.stringify(write(message))
    assert.deepEqual(read(JSON.parse(encoded)), message)
    return encoded.length
  }
  roundtrip(state([a]))
  assert(roundtrip(state([b])) < JSON.stringify(state([b])).length * 0.6)
  roundtrip(state([c]))
  roundtrip(state([], ['p1']))
  roundtrip(state([b]))
})

test('Water cancels jump impulses and level gaps amplify incoming damage', () => {
  const sim = new Simulation(),
    user = join(sim)
  sim.mobs.clear()
  user.move({ x: 147, z: -27 })
  for (let i = 0; i < 8; i++) {
    user.send({ op: 'move', x: 0, z: 0, yaw: 0, jump: true })
    sim.tick()
    assert(user.p.swim)
    assert.equal(user.p.vy, 0)
  }
  const m = sim.spawn(0, 0, 42)
  user.move(m)
  const damage = (level) => {
    m.level = level
    const before = user.p.hp
    hit(sim, m, user.p, 12)
    return before - user.p.hp
  }
  const same = damage(1)
  assert(damage(3) > same * 1.35)
})

test('Legacy heroes retain past quest completions without gaining any mounts by level', () => {
  const sim = new Simulation()
  const u = join(sim)
  const legacy = snapshot(u.p)
  legacy.level = maxLevel
  legacy.profile.quests = Array(36).fill(-1)
  delete legacy.profile.favoriteMount
  applySave(u.p, legacy)
  assert.deepEqual(u.p.profile.quests.slice(0, 36), legacy.profile.quests)
  assert.equal(quickMount(u.p, u.p.profile), null)
  for (const spec of mounts) {
    u.send({ op: 'mount', index: spec.index })
    assert.equal(u.p.mount, null)
    if (spec.gm) continue
    const last = spec.chain.at(-1)
    u.p.profile.quests[last] = quests[last].count
    u.visit(quests[last].npc)
    refuseClaim(u, last, quests[last].npc)
  }
})

test('Mount chains require each objective and turn-in, persist the favorite and recheck access', () => {
  const sim = new Simulation()
  const u = join(sim)
  const { p, profile } = u
  const ride = (index) => u.send({ op: 'mount', index })
  for (const spec of mounts.filter((m) => !m.gm).sort((a, b) => a.level - b.level)) {
    assert(spec.chain.length >= 3 && spec.level > maxLevel / 2)
    setLevel(p, spec.level - 1)
    assert(!activeQuest(profile.quests, spec.chain[0], p.level))
    setLevel(p, spec.level)
    u.send({ op: 'favoriteMount', index: spec.index })
    assert.equal(profile.favoriteMount, null)
    for (const i of spec.chain) {
      const q = quests[i]
      assert(activeQuest(profile.quests, i, p.level))
      assert(!q.repeat)
      if (q.event === 'explore') {
        u.move(places[q.key])
        sim.tick()
      } else if (q.event === 'craft') {
        profile.bag.wheat = 4
        craftAt(u, sim, 'oven', q.key, q.count)
      } else if (q.event === 'raid') {
        u.move(raid.dungeon.door)
        u.send({ op: 'dungeon' })
        const boss = [...sim.mobs.values()].find((m) => m.mega && m.dungeon)
        u.move(boss)
        boss.phase = raid.dungeon.phases.length - 1
        hit(sim, p, boss, 100000)
        u.move(raid.dungeon.exit)
        u.send({ op: 'dungeon' })
      } else {
        const targets = [...sim.mobs.values()].filter(
          (m) => m.type === q.key && (q.event === 'boss' ? m.boss : m.tier === q.level - 1),
        )
        assert(targets.length >= q.count)
        for (const target of targets.slice(0, q.count)) {
          u.move(target)
          hit(sim, p, target, 100000)
        }
      }
      assert.equal(profile.quests[i], q.count, q.name)
      u.move(game.spawn)
      p.recovery = 0
      ride(spec.index)
      assert.equal(p.mount, null)
      claimQuest(u, i)
    }
    assert(u.messages.some((m) => m.channel === 'Monture' && m.text.includes(spec.name)))
    u.move(game.spawn)
    ride(spec.index)
    assert.equal(p.mount, spec.index)
    ride(null)
  }
  u.send({ op: 'favoriteMount', index: 1 })
  const restored = join(sim).p
  applySave(restored, snapshot(p))
  assert.equal(quickMount(restored, restored.profile).id, 'stag')
  assert.equal(restored.mount, null)
  u.send({ op: 'favoriteMount', index: null })
  assert.equal(quickMount(p, profile).id, 'charger')
  ride(1)
  profile.quests[mounts[1].chain[0]] = 0
  sim.tick()
  assert.equal(p.mount, null)
  assert.equal(quickMount(p, profile).id, 'charger')
  setLevel(p, 1)
  assert.equal(quickMount(p, profile), null)
})

test('Only a server-granted GM entitlement permits the dragon, even with a saved preference', () => {
  const sim = new Simulation()
  const gm = join(sim, 0, 'staff', ['game-master'])
  const dragon = mounts.find((m) => m.id === 'dragon')
  gm.send({ op: 'mount', index: dragon.index })
  assert.equal(gm.p.mount, dragon.index)
  gm.send({ op: 'favoriteMount', index: dragon.index })
  const player = join(sim)
  applySave(player.p, snapshot(gm.p))
  setLevel(player.p, maxLevel)
  assert.equal(quickMount(player.p, player.p.profile), null)
  for (const index of [dragon.index, '0', -1, 0.1, {}, 999]) {
    player.send({ op: 'mount', index, gm: true })
    assert.equal(player.p.mount, null)
  }
  gm.p.gm = false
  sim.tick()
  assert.equal(gm.p.mount, null)
})

test('Mounts enforce unlocks and dismount on water, instance entry or combat', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const u = join(sim)
  const ride = (index) => u.send({ op: 'mount', index })
  ride(0)
  assert.equal(u.p.mount, null)
  setLevel(u.p, maxLevel)
  for (const index of [0, 2]) for (const i of mounts[index].chain) u.profile.quests[i] = -1
  ride(1)
  assert.equal(u.p.mount, null)
  ride(0)
  sim.tick()
  assert.equal(u.p.mount, 0)
  assert(u.p.speed > game.speed)
  u.send({ op: 'skill', skill: 1 })
  u.send({ op: 'auto', target: 'r0' })
  assert.equal(u.p.mount, 0)
  const wheat = sim.fields.find((n) => n.item === 'wheat')
  u.move(harvestSpot(wheat))
  u.send({ op: 'auto', target: wheat.id })
  assert(u.p.cut)
  assert.equal(u.p.mount, null)
  u.send({ op: 'cancelCut', id: u.p.cut.id })
  ride(0)
  assert.equal(u.p.mount, 0)
  u.move({ x: 119, z: -31 })
  sim.tick()
  ride(0)
  assert.equal(u.p.mount, null)
  u.move(game.spawn)
  sim.tick()
  ride(2)
  assert.equal(u.p.mount, 2)
  u.p.instance = 'hall'
  sim.tick()
  ride(0)
  assert.equal(u.p.mount, null)
  u.p.instance = null
  ride(0)
  assert.equal(u.p.mount, 0)
  hit(sim, sim.spawn(0, 0, 35), u.p, 1)
  ride(0)
  assert.equal(u.p.mount, null)
})

test('Rare nodes require the announced key and enough hits across six passes', () => {
  const sim = new Simulation()
  sim.mobs.clear()
  const u = join(sim)
  learnAllTrades(u)
  const node = sim.fields.find((n) => n.item === 'shard')
  u.move(harvestSpot(node))
  u.send({ op: 'auto', target: node.id })
  const cut = u.p.cut
  assert.equal(cut.rounds, 6)
  assert.equal(cut.required, 4)
  advance(sim, 2 * dt)
  for (let i = 0; i < 6; i++) {
    for (let n = 0; n < 3 / dt && cut.round < i; n++) sim.tick()
    assert.equal(cut.round, i)
    advance(sim, Math.max(0, cut.center - cut.elapsed - dt / 2))
    u.send({
      op: 'chop',
      id: cut.id,
      round: i,
      code: i < 3 ? cut.code : cut.code === 'Space' ? 'KeyF' : 'Space',
    })
    assert.equal(cut.results[i], i < 3 ? 'perfect' : 'wrong')
  }
  advance(sim, 2)
  assert(!u.profile.bag.shard)
  assert(node.hp)
})

test('Arena and warning margins remain level even on uneven ground', () => {
  const old = terrain.offset
  try {
    terrain.offset = {}
    for (let x = -15; x <= 15; x++)
      for (let z = 40; z <= 75; z++) terrain.offset[x + ',' + z] = x % 2 ? 7 : -5
    for (let a = 0; a < 6.28; a += 0.1)
      for (let r = 0; r <= raid.radius + 8; r += 2)
        assert.equal(height(raid.x + r * Math.sin(a), raid.z + r * Math.cos(a)), 0)
  } finally {
    terrain.offset = old
  }
})

test('Crops and rare nodes follow the level of their actual territory', () => {
  const { fields } = new Simulation()
  for (const [item, min, max] of [
    ['wheat', 1, 3],
    ['rye', 1, 6],
    ['herb', 4, 10],
    ['shard', 7, 10],
  ]) {
    const levels = fields.filter((n) => n.item === item).map(areaLevel)
    assert.equal(Math.min(...levels), min, item)
    assert.equal(Math.max(...levels), max, item)
    if (item === 'wheat')
      for (let level = 1; level <= 3; level++) assert(levels.filter((n) => n === level).length >= 12)
  }
})
