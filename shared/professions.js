import professions from '../config/professions.json' with { type: 'json' }
import economy from '../config/economy.json' with { type: 'json' }

export const tradeRank = (xp) => 1 + professions.ranks.filter((min) => xp >= min).length

export function knownTrade(profile, trade) {
  return profile.skills?.[trade] || [0]
}

export function canLearnTrade(profile, trade, index) {
  if (typeof trade !== 'string' || !Object.hasOwn(professions.nodes, trade) || !Number.isInteger(index))
    return false
  const node = professions.nodes[trade][index]
  if (!node || knownTrade(profile, trade).includes(index)) return false
  if ((profile.trades[trade] || 0) < node.xp) return false
  return !node.requires || node.requires.some((id) => knownTrade(profile, trade).includes(id))
}

export function unlockedGather(profile, item) {
  const field = economy.fields[item]
  if (!field) return true
  const nodes = professions.nodes[field.trade] || []
  const gate = nodes.find((node) => node.unlock === item || node.unlock?.includes?.(item))
  return !gate || knownTrade(profile, field.trade).includes(gate.id)
}

export function unlockedRecipe(profile, recipeId) {
  const recipe = economy.recipes[recipeId]
  if (!recipe) return false
  if (tradeRank(profile.trades[recipe.trade] || 0) < recipe.rank) return false
  const nodes = professions.nodes[recipe.trade] || []
  const gate = nodes.find((node) => node.recipe === recipeId || node.recipes?.includes(recipeId))
  if (!gate) return true
  return knownTrade(profile, recipe.trade).includes(gate.id)
}

export { professions }
