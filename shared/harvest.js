import rules from '../config/woodcutting.json' with { type: 'json' }
import economy from '../config/economy.json' with { type: 'json' }
export function targetTime(cut, time) {
  return cut.center + cut.drift * Math.sin((time - cut.center) * 7)
}
export function grade(results, { rounds = rules.rounds, required = rules.required } = {}) {
  const gold = results.filter((r) => r === 'perfect').length
  const hits = gold + results.filter((r) => r === 'hit').length
  const bonus = hits < rounds ? 0 : gold === rounds ? rules.bonus : gold ? rules.mixedBonus : 0
  return {
    hits,
    gold,
    bonus,
    quantity: hits < required ? 0 : hits < rounds ? rules.partialYield : economy.yield + bonus,
  }
}
