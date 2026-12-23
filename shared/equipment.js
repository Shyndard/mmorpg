import rewards from '../config/rewards.json' with { type: 'json' }
import classes from '../config/classes.json' with { type: 'json' }
import { equipment, items } from './items.js'

export const emptyGear = () => ({ head: null, chest: null, legs: null, feet: null, weapon: null })

export function canWear(job, id) {
  const spec = items[id]
  if (!spec?.slot) return false
  if (spec.jobs && !spec.jobs.includes(job)) return false
  if (spec.slot === 'weapon') return classes[job].weapons.includes(spec.weapon)
  return !spec.armorClass || spec.armorClass === classes[job].armorClass
}

export function gearBonus(gear = emptyGear()) {
  const bonus = { hp: 0, damage: 0, armor: 0, resource: 0, heal: 0, crit: 0 }
  for (const id of Object.values(gear)) {
    const spec = id && items[id]
    if (!spec) continue
    for (const key of Object.keys(bonus)) bonus[key] += spec[key] || 0
  }
  for (const set of rewards.sets) {
    const count = Object.values(gear).filter((id) => set.pieces.includes(items[id]?.base || id)).length
    for (const [n, stats] of [
      [2, set.two],
      [4, set.four],
    ])
      if (count >= n) for (const [key, value] of Object.entries(stats)) bonus[key] += value
  }
  return bonus
}

export function slotOf(id) {
  return items[id]?.slot
}

export { equipment }
