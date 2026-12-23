import rules from '../config/social.json' with { type: 'json' }
import { guildRank } from '../shared/social.js'
import { items } from '../shared/items.js'
import { addItem, notify } from './progression.js'
import { atGuildDoor } from '../shared/world.js'
import { living } from './data.js'

const manager = (team, id) => team.leader === id || team.officers.has(id)
const access = (p, room) => room.owner === p.id || manager(p.guild, p.id)
const instanceKey = (team, index) => team.id + '/' + index
const limits = rules.house

// Only occupants receive the contents of the chests they can open.
export function houseState(team, p) {
  return {
    donations: team.donations,
    commissions: team.commissions,
    homes: team.homes.map((home, index) => {
      const inside = p.instance === instanceKey(team, index)
      return {
        stashes: home.stashes,
        stash: inside ? { ...home.stash } : undefined,
        rooms: home.rooms.map((room) => ({
          owner: room.owner,
          chest: room.chest,
          bag: inside && room.chest && access(p, room) ? { ...room.bag } : undefined,
        })),
      }
    }),
  }
}

function transport(sim, p, index, point) {
  const instance = index === null ? null : instanceKey(p.guild, index)
  Object.assign(p, {
    instance,
    homeIndex: index,
    x: point.x,
    z: point.z,
    y: 0,
    vy: 0,
    jump: false,
    input: null,
    auto: null,
  })
  const pet = sim.pets.get(p.pet)
  if (pet) Object.assign(pet, { instance, x: p.x, z: p.z, y: 0 })
  for (const other of sim.players.values()) if (other.auto === p.id) other.auto = null
  sim.clients.get(p.id)?.send({ op: 'houseChanged' })
}

export function exitHouse(sim, p) {
  transport(sim, p, null, limits.door)
}

export function housingAction(sim, p, msg) {
  const team = p.guild
  const error = (text) => sim.error(p, text)
  if (!living(p) || !team) return error('Rejoignez une guilde.')
  const { action, upgrade, room, item, quantity = 1, target, index = p.homeIndex ?? 0 } = msg
  if (action === 'donate') {
    if (!Number.isSafeInteger(msg.quantity) || quantity <= 0 || p.profile.gold < quantity)
      return error('Montant du don invalide.')
    p.profile.gold -= quantity
    team.gold += quantity
    team.donations += quantity
    p.profileDirty = true
    return notify(sim, p, 'Don au coffre · ' + quantity + ' or', 'Guilde')
  }
  if (action === 'exit' && p.instance) return exitHouse(sim, p)
  if (!Number.isInteger(index) || index < 0 || index >= rules.upgrades.house.max)
    return error('Maison inconnue.')
  const home = team.homes[index]
  if (action === 'enter') {
    if (!home) return error('Achetez d’abord la maison de guilde.')
    if (!atGuildDoor(p)) return error('Rejoignez le portail des guildes au sud-est.')
    if (p.wantedUntil > sim.time || p.recovery || p.cast || p.charge || p.auto || p.vy)
      return error('Attendez la fin du combat et de toute poursuite.')
    return transport(sim, p, index, limits)
  }
  const slot = Number.isInteger(room) && home?.rooms[room]
  if (action === 'buy') {
    if (!manager(team, p.id)) return error('Droits insuffisants.')
    const spec =
      typeof upgrade === 'string' && Object.hasOwn(rules.upgrades, upgrade) && rules.upgrades[upgrade]
    if (!spec || guildRank(team.renown) < spec.rank) return error('Amélioration indisponible.')
    if (team.gold < spec.cost) return error('Le coffre de guilde est insuffisant.')
    if (upgrade === 'house') {
      if (team.homes.length >= spec.max) return error('La guilde a déjà une maison.')
      if (index !== team.homes.length) return error('Maison déjà achetée ou indisponible.')
      team.homes.push({ rooms: [], stashes: 1, stash: {} })
    } else {
      if (!home) return error('Achetez d’abord la maison de guilde.')
      if (upgrade === 'room') {
        if (home.rooms.length >= spec.max) return error('Plus de chambres disponibles.')
        home.rooms.push({ owner: null, chest: false, bag: {} })
      } else if (upgrade === 'roomStorage') {
        if (!slot || slot.chest) return error('Chambre indisponible.')
        slot.chest = true
      } else if (upgrade === 'stash') {
        if (home.stashes >= spec.max) return error('Réserves complètes.')
        home.stashes++
      }
    }
    team.gold -= spec.cost
    return notify(sim, p, spec.name + ' · −' + spec.cost + ' or de guilde', 'Maison')
  }
  if (!home || p.instance !== instanceKey(team, index)) return error('Entrez dans cette maison.')
  if (action === 'assign') {
    if (!manager(team, p.id) || !slot || (target != null && !team.members.has(target)))
      return error('Attribution impossible.')
    if (Object.keys(slot.bag).length) return error('Videz le coffre avant de changer son propriétaire.')
    slot.owner = target ?? null
    return
  }
  if (
    !['deposit', 'withdraw', 'depositStash', 'withdrawStash'].includes(action) ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1 ||
    typeof item !== 'string' ||
    !Object.hasOwn(items, item)
  )
    return error('Transfert invalide.')
  const shared = action.endsWith('Stash')
  const store = shared ? home.stash : slot?.chest && access(p, slot) ? slot.bag : null
  if (!store) return error('Stockage indisponible.')
  if (action.startsWith('deposit')) {
    if (!(p.profile.bag[item] >= quantity)) return error('Objet absent du sac.')
    if (!store[item] && Object.keys(store).length >= (shared ? home.stashes : 1) * limits.slots)
      return error('Coffre plein.')
    addItem(p.profile, item, -quantity)
    store[item] = (store[item] || 0) + quantity
  } else {
    if (!(store[item] >= quantity)) return error('Objet absent du stockage.')
    store[item] -= quantity
    if (!store[item]) delete store[item]
    addItem(p.profile, item, quantity)
  }
  p.profileDirty = true
}
