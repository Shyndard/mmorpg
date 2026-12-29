import { randomInt } from 'node:crypto'
import { fits, fitsBag, held, reserve, returnEscrow } from './balances.js'
import economy from '../config/economy.json' with { type: 'json' }
import { items } from '../shared/items.js'
import { addItem, notify } from './progression.js'

const valid = (value, max) => Number.isSafeInteger(value) && value >= 1 && value <= max

export function removeListings(sim, owner) {
  const player = sim.players.get(owner)
  if (!player) return
  returnEscrow(player.profile)
  for (const [id, lot] of player.listings) {
    if (sim.lots.get(id) === lot) {
      sim.lots.delete(id)
      sim.marketVersion++
    }
  }
  player.listings.clear()
}

// All checks and the complete transfer run in the same synchronous server turn.
export function trade(sim, p, { action, item, quantity, price, id }) {
  if (sim.players.get(p.id) !== p) return
  const profile = p.profile
  if (action === 'list') {
    if (
      !valid(quantity, economy.maxQuantity) ||
      !valid(price, economy.maxPrice) ||
      typeof item !== 'string' ||
      !Object.hasOwn(items, item) ||
      !fitsBag(profile, item, -quantity)
    )
      return sim.error(p, 'Quantité, objet ou prix incorrect.')
    if (p.listings.size >= economy.maxLots) return sim.error(p, 'Limite de lots atteinte.')
    // Old references must not point at the first new listing after a restart.
    sim.nextListing ??= randomInt(2 ** 46)
    const key = 'l' + sim.nextListing++
    addItem(profile, item, -quantity)
    reserve(profile, item, quantity)
    sim.lots.set(key, { id: key, owner: p.id, name: p.name, item, quantity, price })
    p.listings.set(key, sim.lots.get(key))
    notify(sim, p, 'Lot déposé · ' + items[item].name, 'Marché')
  } else {
    const lot = sim.lots.get(id)
    if (!lot) return sim.error(p, 'Ce lot n’est plus disponible.')
    const seller = sim.players.get(lot.owner)
    if (
      !seller ||
      lot.id !== id ||
      !Object.hasOwn(items, lot.item) ||
      !held(seller.profile, lot.item, lot.quantity) ||
      seller.listings.get(id) !== lot ||
      !valid(lot.quantity, economy.maxQuantity) ||
      !valid(lot.price, economy.maxPrice)
    )
      return sim.error(p, 'Lot invalide.')
    if (action === 'cancel') {
      if (seller !== p) return sim.error(p, 'Ce lot ne vous appartient pas.')
    } else if (action === 'purchase') {
      if (
        seller === p ||
        !fits(profile.gold, -lot.price) ||
        !fits(seller.profile.gold, lot.price) ||
        !fitsBag(profile, lot.item, lot.quantity)
      )
        return sim.error(p, 'Achat impossible.')
      profile.gold -= lot.price
      seller.profile.gold += lot.price
      seller.profileDirty = true
    } else return
    reserve(seller.profile, lot.item, -lot.quantity)
    addItem(profile, lot.item, lot.quantity)
    sim.lots.delete(id)
    seller.listings.delete(id)
    if (action === 'cancel') notify(sim, p, 'Lot récupéré.', 'Marché')
    else {
      const summary = lot.quantity + ' × ' + items[lot.item].name + ' · ' + lot.price + ' or'
      notify(sim, seller, 'Vente · ' + summary, 'Marché')
      notify(sim, p, 'Achat · ' + summary, 'Marché')
    }
  }
  sim.marketVersion++
  p.profileDirty = true
}
