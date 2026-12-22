import fishing from '../config/fishing.json' with { type: 'json' }
import rewards from '../config/rewards.json' with { type: 'json' }
import economy from '../config/economy.json' with { type: 'json' }
import equipment from '../config/equipment.json' with { type: 'json' }

export const items = { ...economy.items }
for (const [id, s] of Object.entries(fishing.species)) {
  if (s.tier)
    items['catch_' + id] = {
      name: s.name,
      icon: 'fish',
      tier: s.tier,
      npc: 'n0',
      value: rewards.fishValue[s.tier],
    }
}
export function rarity(id) {
  return (
    items[id]?.tier ??
    (id === 'star' ? 4 : id === 'crown' ? 3 : equipment.recipes[id] ? 2 : items[id]?.slot ? 1 : 0)
  )
}
for (const [id, spec] of Object.entries(equipment.items)) {
  items[id] = { ...spec, npc: spec.npc || 'n6', icon: spec.icon || 'bag' }
}
export { economy, equipment }
export const item = (id) => items[id]
