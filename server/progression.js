import raid from '../config/raid.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import familiars from '../config/familiars.json' with { type: 'json' }
import { guildRank } from '../shared/social.js'
import quests from '../config/quests.json' with { type: 'json' }
import bosses from '../config/bosses.json' with { type: 'json' }
import { activeQuest, killXp } from '../shared/rules.js'
import rewards from '../config/rewards.json' with { type: 'json' }
import { emptyGear, canWear, equipment } from '../shared/equipment.js'
import { professions } from '../shared/professions.js'
import { items, economy } from '../shared/items.js'
import { monsters, setLevel } from './data.js'

export function newProfile() {
  return {
    relays: [0],
    lairs: [],
    hunt: {},
    repeats: {},
    repeatAt: {},
    fishing: { total: 0, records: {}, useBait: false, last: null },
    gold: economy.startingGold,
    bag: { ...economy.startingBag },
    learned: [],
    quests: quests.map(() => 0),
    trades: Object.fromEntries(Object.keys(professions.trades).map((key) => [key, 0])),
    skills: Object.fromEntries(
      Object.entries(professions.nodes).map(([key, nodes]) => [
        key,
        nodes.filter((node) => !node.xp).map((node) => node.id),
      ]),
    ),
    gear: emptyGear(),
    consumable: 'bread',
    familiars: [familiars.base],
    familiar: familiars.base,
    petName: 'Boule',
    petLearned: [0],
    petOut: true,
    petTasks: { attack: true, gather: false, guard: true },
  }
}
export function notify(sim, p, text, channel = 'Système') {
  sim.clients.get(p.id).send({ op: 'log', text, channel })
}
export function addItem(profile, item, quantity) {
  const count = (profile.bag[item] || 0) + quantity
  if (count) profile.bag[item] = count
  else delete profile.bag[item]
}
export function progress(sim, p, event, key, tier) {
  const counts = p.profile.quests
  quests.forEach((q, i) => {
    if (
      q.event !== event ||
      key !== q.key ||
      !activeQuest(counts, i, p.level, p.profile.repeatAt) ||
      counts[i] >= q.count
    )
      return
    if (event === 'kill' && q.level && tier !== q.level - 1) return
    p.profileDirty = true
    if (++counts[i] === q.count)
      notify(sim, p, q.name + ' · Objectif atteint ! Ouvrez le journal (J).', 'Quête')
  })
}
export function grantXp(sim, p, amount) {
  if (!p.nextXp) return
  p.xp += amount
  sim.emit({ op: 'xp', id: p.id, amount }, p)
  while (p.nextXp && p.xp >= p.nextXp) {
    p.xp -= p.nextXp
    setLevel(p, p.level + 1)
    if (!p.nextXp) p.xp = 0
    sim.emit({ op: 'level', id: p.id, level: p.level }, p)
    notify(sim, p, 'Niveau ' + p.level + ' · Un point de talent à dépenser (T).', 'Niveau')
  }
}
export function rollFamiliar(sim, p, mob, random = Math.random) {
  if (mob.summon || mob.dungeon) return
  const source = mob.mega ? 'mega' : mob.boss ? 'boss' : 'normal'
  for (const [key, spec] of Object.entries(familiars.kinds)) {
    if (mob.mega ? !spec.fromMega : spec.fromBoss !== mob.type) continue
    if (p.profile.familiars.includes(key) || !(random() < familiars.dropChance[source])) continue
    p.profile.familiars.push(key)
    notify(sim, p, 'Familier débloqué · ' + spec.name, 'Familier')
  }
}
function rollGear(p, mob) {
  if (!mob.mega && !mob.boss && Math.random() >= rewards.equipmentChance[mob.tier]) return
  const rare = mob.mega || mob.boss || Math.random() < rewards.rareChance[mob.tier]
  const pool = (rare ? rewards.trophies : equipment.basicStock).filter((id) => canWear(p.job, id))
  const missing = pool.filter((id) => !p.profile.gear[items[id].slot] && !p.profile.bag[id])
  if (missing.length) return missing[Math.floor(Math.random() * missing.length)]
  return pool[Math.floor(Math.random() * pool.length)]
}
export function rewardKill(sim, p, mob) {
  const stats =
      mob.dungeon && mob.mega
        ? { loot: 'ink', gold: raid.dungeon.gold, bonusChance: 0 }
        : mob.mega
          ? { loot: 'star', gold: raid.gold, bonusChance: 0 }
          : monsters[mob.type],
    profile = p.profile
  const gold =
    (mob.mega
      ? stats.gold
      : Math.max(1, Math.round(stats.gold * rewards.goldRate * (mob.boss ? bosses.goldMultiplier : 1)))) +
    (p.guild ? social.ranks[guildRank(p.guild.renown) - 1].gold : 0)
  const quantity = Math.random() < stats.bonusChance ? 2 : 1
  profile.gold += gold
  addItem(profile, stats.loot, quantity)
  const drop = rollGear(p, mob)
  if (drop) addItem(profile, drop, 1)
  if (mob.boss) addItem(profile, 'crown', 1)
  const previous = profile.familiars.length
  rollFamiliar(sim, p, mob)
  if (mob.shiny && !mob.boss && !mob.mega) {
    const record = (profile.hunt[mob.type] ??= { count: 0, best: 0 })
    record.count++
    record.best = Math.max(record.best, mob.level)
    notify(
      sim,
      p,
      '✦ ' + mob.name + ' chromatique · ' + record.count + ' victoire(s) · L pour le tableau de chasse',
      'Collection',
    )
  }
  if (mob.boss || mob.mega) {
    const loot = { [stats.loot]: quantity }
    if (drop) loot[drop] = 1
    if (mob.boss) loot.crown = (loot.crown || 0) + 1
    sim.clients
      .get(p.id)
      .send({
        op: 'victory',
        name: mob.name,
        mega: !!mob.mega,
        loot,
        gold,
        xp: p.nextXp ? killXp(p.level, mob) : 0,
        familiars: profile.familiars.slice(previous).map((k) => familiars.kinds[k].name),
      })
  }
  notify(
    sim,
    p,
    'Butin · ' +
      quantity +
      ' × ' +
      items[stats.loot].name +
      (drop ? ' · ' + items[drop].name : '') +
      (mob.boss ? ' · Couronne de givre' : '') +
      ' · +' +
      gold +
      ' or',
    'Butin',
  )
  progress(sim, p, 'kill', mob.type, mob.tier)
  if (mob.boss) progress(sim, p, 'boss', mob.type)
  p.profileDirty = true
}
