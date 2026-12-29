import { fits, fitsBag } from './balances.js'
import activityRules from '../config/activities.json' with { type: 'json' }
import { activities, canUseProp } from '../shared/world.js'
import { activityState, availableSteps, hunting } from '../shared/activities.js'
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
import { act, face, monsters, setLevel } from './data.js'

export function newProfile() {
  return {
    favoriteMount: null,
    relays: [0],
    activities: {},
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
  if (!fitsBag(profile, item, quantity)) return false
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
  const drop = rollGear(p, mob)
  const loot = { [stats.loot]: quantity }
  if (drop) loot[drop] = (loot[drop] || 0) + 1
  if (mob.boss) loot.crown = (loot.crown || 0) + 1
  const entries = Object.entries(loot)
  const credited = fits(profile.gold, gold) && entries.every(([item, n]) => fitsBag(profile, item, n))
  if (credited) {
    profile.gold += gold
    for (const [item, n] of entries) addItem(profile, item, n)
  } else sim.error(p, 'Capacité atteinte, butin non reçu.')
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
  if (credited && (mob.boss || mob.mega)) {
    sim.clients.get(p.id).send({
      op: 'victory',
      name: mob.name,
      mega: !!mob.mega,
      loot,
      gold,
      xp: p.nextXp ? killXp(p.level, mob) : 0,
      familiars: profile.familiars.slice(previous).map((k) => familiars.kinds[k].name),
    })
  }
  if (credited)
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
  creditHunt(sim, p, mob)
  progress(sim, p, 'kill', mob.type, mob.tier)
  if (mob.mega && mob.dungeon) progress(sim, p, 'raid', 'tides')
  if (mob.boss) progress(sim, p, 'boss', mob.type)
  p.profileDirty = true
}

export function useActivity(sim, p, index, slot) {
  const activity = Number.isInteger(index) && activities[index]
  const prop = activity && Number.isInteger(slot) && activity.steps[slot]
  if (
    !prop ||
    !fits(p.profile.gold, activity.gold) ||
    p.noclip ||
    p.auto ||
    p.cast ||
    p.charge ||
    p.cut ||
    p.gathering ||
    p.vy ||
    !canUseProp(p, prop)
  )
    return sim.error(p, 'Approchez-vous de l’objet et terminez votre action.')
  const now = Date.now()
  const records = p.profile.activities
  const state = activityState(activity, records, now)
  if (!availableSteps(activity, state).includes(prop)) return sim.error(p, 'Étape indisponible.')
  p.profileDirty = true
  if (activity.mode === 'riddle' && slot !== state.done.length) {
    delete records[index]
    return sim.error(p, 'Mauvais ordre, recommencez. ' + activity.clue)
  }
  if (!p.action && p.mount == null) {
    face(p, prop)
    act(p, 'gather', activityRules.gesture)
  }
  if (activity.seconds && !state.done.length) state.until = now + activity.seconds * 1000
  state.done.push(slot)
  if (state.done.length < activity.steps.length) {
    records[index] = state
    return notify(
      sim,
      p,
      activity.title + ' · ' + state.done.length + '/' + activity.steps.length,
      'Activité',
    )
  }
  records[index] = { readyAt: now + activityRules.cooldown * 1000 }
  p.profile.gold += activity.gold
  const xp = p.nextXp ? activity.xp : 0
  if (xp) grantXp(sim, p, xp)
  notify(
    sim,
    p,
    activity.title + ' · +' + activity.gold + ' or' + (xp ? ' · +' + xp + ' XP' : ''),
    'Activité',
  )
}

function creditHunt(sim, p, mob) {
  if (p.instance || mob.instance || mob.summon || p.noclip) return
  for (const [index, state] of Object.entries(p.profile.activities)) {
    const activity = activities[index]
    if (!hunting(activity, state)) continue
    const { x, z } = activity.center
    if ([p, mob].some((e) => Math.hypot(e.x - x, e.z - z) > activityRules.huntRadius)) continue
    state.kills = (state.kills ?? 0) + 1
    notify(sim, p, activity.title + ' · Chasse ' + state.kills + '/' + activityRules.kills, 'Activité')
  }
}
