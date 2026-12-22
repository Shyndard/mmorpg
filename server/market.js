import economy from '../config/economy.json' with { type: 'json' }
import { items } from '../shared/items.js'
import { addItem, notify } from './progression.js'

const valid = (value, max) => Number.isSafeInteger(value) && value >= 1 && value <= max

export function removeListings(sim, owner) {
  const player = sim.players.get(owner)
  for (const [id, lot] of sim.lots)
    if (lot.owner === owner) {
      if (player) addItem(player.profile, lot.item, lot.quantity)
      sim.lots.delete(id)
      sim.marketVersion++
    }
}

// All checks and the complete transfer run in the same synchronous server turn.
export function trade(sim, p, { action, item, quantity, price, id }) {
  const profile = p.profile
  if (action === 'list') {
    if (
      !valid(quantity, economy.maxQuantity) ||
      !valid(price, economy.maxPrice) ||
      typeof item !== 'string' ||
      !Object.hasOwn(items, item) ||
      !(profile.bag[item] >= quantity)
    )
      return sim.error(p, 'Quantité, objet ou prix incorrect.')
    if ([...sim.lots.values()].filter((lot) => lot.owner === p.id).length >= economy.maxLots)
      return sim.error(p, 'Limite de lots atteinte.')
    const key = 'l' + sim.serial++
    addItem(profile, item, -quantity)
    sim.lots.set(key, { id: key, owner: p.id, name: p.name, item, quantity, price })
    notify(sim, p, 'Lot déposé · ' + items[item].name, 'Marché')
  } else {
    const lot = sim.lots.get(id)
    if (!lot) return sim.error(p, 'Ce lot n’est plus disponible.')
    const seller = sim.players.get(lot.owner)
    if (action === 'cancel') {
      if (seller !== p) return sim.error(p, 'Ce lot ne vous appartient pas.')
      notify(sim, p, 'Lot récupéré.', 'Marché')
    } else if (action === 'purchase') {
      if (!seller || seller === p || profile.gold < lot.price) return sim.error(p, 'Achat impossible.')
      profile.gold -= lot.price
      seller.profile.gold += lot.price
      seller.profileDirty = true
      const summary = lot.quantity + ' × ' + items[lot.item].name + ' · ' + lot.price + ' or'
      notify(sim, seller, 'Vente · ' + summary, 'Marché')
      notify(sim, p, 'Achat · ' + summary, 'Marché')
    } else return
    addItem(profile, lot.item, lot.quantity)
    sim.lots.delete(id)
  }
  sim.marketVersion++
  p.profileDirty = true
}
