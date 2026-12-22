import rules from '../config/social.json' with { type: 'json' }
import { guildRank } from '../shared/social.js'
import { items } from '../shared/items.js'
import { addItem, notify } from './progression.js'
import { houseAt } from '../shared/world.js'

const manager = (team, id) => team.leader === id || team.officers.has(id)

export function housingAction(sim, p, msg) {
  const team = p.guild
  if (!team) return sim.error(p, 'Rejoignez une guilde.')
  const { action, upgrade, room, item, quantity, target } = msg
  const rank = guildRank(team.renown)
  if (action === 'buy') {
    if (!manager(team, p.id)) return sim.error(p, 'Droits insuffisants.')
    const spec = rules.upgrades[upgrade]
    if (!spec || rank < spec.rank) return sim.error(p, 'Amélioration indisponible.')
    if (upgrade === 'house') {
      if (team.house) return sim.error(p, 'La guilde possède déjà une maison.')
    } else if (!team.house) return sim.error(p, 'Achetez d’abord la maison de guilde.')
    if (upgrade === 'room' && team.rooms.length >= spec.max) return sim.error(p, 'Plus de chambres disponibles.')
    if (upgrade === 'stash' && team.stashes >= spec.max) return sim.error(p, 'Réserves complètes.')
    if (team.gold < spec.cost) return sim.error(p, 'Le coffre de guilde est insuffisant.')
    if (upgrade === 'roomStorage') {
      const slot = team.rooms[room]
      if (!slot) return sim.error(p, 'Chambre introuvable.')
      if (slot.chest) return sim.error(p, 'Cette chambre a déjà un coffre.')
    }
    team.gold -= spec.cost
    if (upgrade === 'house') team.house = true
    if (upgrade === 'room') team.rooms.push({ owner: null, chest: false, bag: {} })
    if (upgrade === 'roomStorage') team.rooms[room].chest = true
    if (upgrade === 'stash') team.stashes++
    notify(sim, p, spec.name + ' · −' + spec.cost + ' or de guilde')
    return
  }
  if (!team.house) return sim.error(p, 'La guilde n’a pas encore de maison.')
  if (houseAt(p.x, p.z) < 0 || Math.hypot(p.x - rules.house.x, p.z - rules.house.z) > 8)
    return sim.error(p, 'Entrez dans la maison de guilde.')
  if (action === 'assign') {
    if (!manager(team, p.id)) return sim.error(p, 'Droits insuffisants.')
    const slot = team.rooms[room]
    if (!slot) return sim.error(p, 'Chambre introuvable.')
    if (target && !team.members.has(target)) return sim.error(p, 'Ce joueur n’est pas dans la guilde.')
    slot.owner = target || null
    return
  }
  const count = Number.isInteger(quantity) ? quantity : 1
  if (count < 1 || !items[item]) return sim.error(p, 'Objet invalide.')
  const store = action.endsWith('Stash')
    ? team.stash
    : team.rooms[room]?.chest && (team.rooms[room].owner === p.id || manager(team, p.id))
      ? team.rooms[room].bag
      : null
  if (!store) return sim.error(p, 'Stockage indisponible.')
  if (store === team.stash && !team.stashes) return sim.error(p, 'Aucune réserve commune.')
  if (action === 'deposit' || action === 'depositStash') {
    if ((p.profile.bag[item] || 0) < count) return sim.error(p, 'Objet absent du sac.')
    addItem(p.profile, item, -count)
    store[item] = (store[item] || 0) + count
  } else if (action === 'withdraw' || action === 'withdrawStash') {
    if ((store[item] || 0) < count) return sim.error(p, 'Objet absent du stockage.')
    store[item] -= count
    if (!store[item]) delete store[item]
    addItem(p.profile, item, count)
  } else return sim.error(p, 'Action inconnue.')
  p.profileDirty = true
}
