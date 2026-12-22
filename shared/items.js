import economy from '../config/economy.json' with { type: 'json' }
import equipment from '../config/equipment.json' with { type: 'json' }

export const items = { ...economy.items }
for (const [id, spec] of Object.entries(equipment.items)) {
  items[id] = { ...spec, npc: spec.npc || 'n6', icon: spec.icon || 'bag' }
}
export { economy, equipment }
export const item = (id) => items[id]
