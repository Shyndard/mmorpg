import { fitsBag } from './balances.js'
import { equipment, canWear, slotOf } from '../shared/equipment.js'
import { items } from '../shared/items.js'
import { addItem, notify } from './progression.js'
import { applyStats } from './data.js'

export function equip(sim, p, id) {
  if (typeof id !== 'string' || !Object.hasOwn(items, id) || !fitsBag(p.profile, id, -1))
    return sim.error(p, 'Objet absent du sac.')
  if (!canWear(p.job, id)) return sim.error(p, 'Cet équipement ne convient pas à votre classe.')
  const slot = slotOf(id)
  const previous = p.profile.gear[slot]
  if (previous && !fitsBag(p.profile, previous, 1)) return sim.error(p, 'Sac plein.')
  if (previous === id) return sim.error(p, 'Cette pièce est déjà équipée.')
  addItem(p.profile, id, -1)
  if (previous) addItem(p.profile, previous, 1)
  p.profile.gear[slot] = id
  applyStats(p)
  p.profileDirty = true
  notify(sim, p, 'Équipé · ' + items[id].name, 'Équipement')
}

export function unequip(sim, p, slot) {
  if (!equipment.slots.includes(slot)) return sim.error(p, 'Emplacement inconnu.')
  const id = p.profile.gear[slot]
  if (!id) return sim.error(p, 'Emplacement vide.')
  if (!fitsBag(p.profile, id, 1)) return sim.error(p, 'Sac plein.')
  p.profile.gear[slot] = null
  addItem(p.profile, id, 1)
  applyStats(p)
  p.profileDirty = true
  notify(sim, p, 'Retiré · ' + items[id].name, 'Équipement')
}
