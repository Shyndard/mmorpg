import rules from '../config/woodcutting.json' with { type: 'json' }
import economy from '../config/economy.json' with { type: 'json' }
export function grade(results) {
  const gold = results.filter((r) => r === 'perfect').length
  const hits = gold + results.filter((r) => r === 'hit').length
  const bonus =
    hits < rules.rounds ? 0 : gold === rules.rounds ? rules.bonus : gold ? rules.mixedBonus : 0
  return {
    hits,
    gold,
    bonus,
    quantity: hits < rules.required ? 0 : hits < rules.rounds ? rules.partialYield : economy.yield + bonus,
  }
}
