import { fits, fitsBag } from './balances.js'
import fishing from '../config/fishing.json' with { type: 'json' }
import rewards from '../config/rewards.json' with { type: 'json' }
import { items } from '../shared/items.js'
import { addItem, notify } from './progression.js'
import { contribute } from './social.js'

// One measured specimen per successful cast. Food yields follow the site’s timing challenge.
export function recordCatch(sim, p, site, perfect, random = Math.random) {
  const profile = p.profile
  const journal = profile.fishing
  const bait = journal.useBait && profile.bag.bait > 0
  const time = sim.hour >= fishing.day[0] && sim.hour < fishing.day[1] ? 'day' : 'night'
  let total = 0
  const pool = []
  for (const [id, s] of Object.entries(fishing.species)) {
    if (s.site !== site || (s.time && s.time !== time)) continue
    const boost = s.tier >= 2 ? (1 + perfect * fishing.perfectBoost) * (bait ? fishing.baitBoost : 1) : 1
    total += s.weight * boost * (journal.records[id] ? 1 : fishing.discoveryBoost)
    pool.push({ id, s, limit: total })
  }
  const roll = random() * total
  const { id, s } = pool.find((entry) => roll < entry.limit)
  const cm = s.min + Math.floor(random() * (s.max - s.min + 1))
  const trophy = cm >= Math.ceil(s.max * fishing.trophyRatio)
  const fresh = !journal.records[id]
  const reward = fresh && fishing.milestones.find((m) => m.count === Object.keys(journal.records).length + 1)
  const changes = { bait: Number(trophy) - Number(bait) }
  if (s.tier) changes['catch_' + id] = 1
  if (reward) changes[reward.item] = (changes[reward.item] || 0) + reward.amount
  if (
    !fits(journal.total, 1) ||
    !fits(journal.records[id]?.count ?? 0, 1) ||
    !fits(journal.records[id]?.trophies ?? 0, Number(trophy)) ||
    Object.entries(changes).some(([item, n]) => !fitsBag(profile, item, n))
  ) {
    sim.error(p, 'Capacité de pêche atteinte.')
    return null
  }
  for (const [item, n] of Object.entries(changes)) if (n) addItem(profile, item, n)
  const entry = (journal.records[id] ??= { count: 0, best: 0, trophies: 0 })
  const record = entry.best < cm
  entry.count++
  entry.best = Math.max(entry.best, cm)
  if (trophy) entry.trophies++
  journal.total++
  journal.last = { id, cm, trophy, fresh, record }
  if (s.tier >= 2) contribute(sim, p.guild, 'rareFish')
  if (reward) notify(sim, p, 'Collection · ' + reward.amount + ' × ' + items[reward.item].name, 'Pêche')
  notify(
    sim,
    p,
    [
      s.name,
      cm + ' cm',
      rewards.tiers[s.tier],
      fresh ? 'Découverte' : record ? 'Record' : '',
      trophy ? 'Trophée · +1 appât' : '',
    ]
      .filter(Boolean)
      .join(' · '),
    'Pêche',
  )
  return id
}
