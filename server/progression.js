import raid from '../config/raid.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import familiars from '../config/familiars.json' with { type: 'json' }
import { guildRank } from '../shared/social.js'
import quests from '../config/quests.json' with { type: 'json' }
import bosses from '../config/bosses.json' with { type: 'json' }
import { activeQuest } from '../shared/rules.js'
import { emptyGear } from '../shared/equipment.js'
import { professions } from '../shared/professions.js'
import { items } from '../shared/items.js'
import { monsters, setLevel } from './data.js'

export function newProfile() {
  return {
    gold: 25,
    bag: { bread: 1 },
    learned: [],
    quests: quests.map(() => 0),
    trades: Object.fromEntries(Object.keys(professions.trades).map((key) => [key, 0])),
    skills: Object.fromEntries(
      Object.entries(professions.nodes).map(([key, nodes]) => [key, nodes.filter((node) => !node.xp).map((node) => node.id)]),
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
export function notify(sim, p, text) {
  sim.clients.get(p.id).send({ op: 'log', text })
}
export function addItem(profile, item, quantity) {
  const count = (profile.bag[item] || 0) + quantity
  if (count) profile.bag[item] = count
  else delete profile.bag[item]
}
export function progress(sim, p, event, key) {
  const counts = p.profile.quests
  quests.forEach((q, i) => {
    if (q.event !== event || key !== q.key || !activeQuest(counts, i) || counts[i] >= q.count) return
    if (++counts[i] === q.count) notify(sim, p, q.name + ' · Objectif atteint ! Ouvrez le journal (J).')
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
    notify(sim, p, 'Niveau ' + p.level + ' · Un point de talent à dépenser (T).')
  }
}
function unlockFamiliar(sim, p, key) {
  if (p.profile.familiars.includes(key)) return
  p.profile.familiars.push(key)
  notify(sim, p, 'Familier débloqué · ' + familiars.kinds[key].name)
}
export function rewardKill(sim, p, mob) {
  const stats = mob.mega ? { loot: 'star', gold: raid.gold, bonusChance: 0 } : monsters[mob.type],
    profile = p.profile
  const gold =
    stats.gold * (mob.boss ? bosses.goldMultiplier : 1) +
    (p.guild ? social.ranks[guildRank(p.guild.renown) - 1].gold : 0)
  const quantity = Math.random() < stats.bonusChance ? 2 : 1
  profile.gold += gold
  addItem(profile, stats.loot, quantity)
  if (mob.boss) addItem(profile, 'crown', 1)
  if (mob.boss) unlockFamiliar(sim, p, 'boss' + mob.type)
  if (mob.mega) unlockFamiliar(sim, p, 'vesper')
  notify(
    sim,
    p,
    'Butin · ' +
      quantity +
      ' × ' +
      items[stats.loot].name +
      (mob.boss ? ' · Couronne de givre' : '') +
      ' · +' +
      gold +
      ' or',
  )
  progress(sim, p, 'kill', mob.type)
  if (mob.boss) progress(sim, p, 'boss', mob.type)
  p.profileDirty = true
}
