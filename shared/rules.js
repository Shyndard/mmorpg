import bosses from '../config/bosses.json' with { type: 'json' }
import experience from '../config/experience.json' with { type: 'json' }
import monsters from '../config/monsters.json' with { type: 'json' }
import quests from '../config/quests.json' with { type: 'json' }
import rewards from '../config/rewards.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import talents from '../config/talents.json' with { type: 'json' }
import zones from '../config/zones.json' with { type: 'json' }
import { dangerTier } from './geography.js'
import { tradeRank } from './professions.js'

export const maxLevel = experience.thresholds.length + 1
export { dangerTier }

export const dangerGap = rewards.dangerGap
export const zoneGap = (level, x, z) => zones[dangerTier(x, z)].level - level
export const tooDangerous = (level, x, z) => zoneGap(level, x, z) >= dangerGap
export function killXp(level, mob) {
  if (mob.summon) return 0
  if (mob.mega) return mob.dungeon ? raid.dungeon.xp : raid.xp
  const scale = 1 + (mob.level - level) * experience.levelAdjustment
  const factor = Math.min(experience.maxMultiplier, Math.max(experience.minMultiplier, scale))
  return Math.round(
    monsters[mob.type].xp * (zones[mob.tier]?.xp ?? 1) * factor * (mob.boss ? bosses.xpMultiplier : 1),
  )
}

export const points = (level, learned) => level - 1 - learned.length
export function canLearn(level, learned, index) {
  const node = Number.isInteger(index) && talents.nodes[index]
  return (
    !!node &&
    !learned.includes(index) &&
    level >= node.level &&
    points(level, learned) > 0 &&
    (!node.requires || node.requires.some((id) => learned.includes(id)))
  )
}
export function unlocked(learned, skill) {
  return skill === 0 || learned.some((id) => talents.nodes[id].skill === skill)
}
export const rank = (xp) => tradeRank(xp)
export const repeatWait = (repeatAt, i, now = Date.now()) => Math.max(0, (repeatAt?.[i] || 0) - now)
export const activeQuest = (progress, i, level = 1, repeatAt, now = Date.now()) => {
  const quest = quests[i]
  const required = quest.requires
  return (
    level >= (quest.level || 1) &&
    progress[i] !== -1 &&
    (required === undefined || progress[required] === -1) &&
    !(quest.repeat && repeatWait(repeatAt, i, now))
  )
}
