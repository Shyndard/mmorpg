import { fits, fitsBag } from './balances.js'
import { dismount } from './mounts.js'
import { movePetToInstance } from './familiars.js'
import rules from '../config/social.json' with { type: 'json' }
import { guildRank } from '../shared/social.js'
import { items } from '../shared/items.js'
import { addItem, notify } from './progression.js'
import { atGuildDoor, houseWorld, nearHallChest, nearHousePoint } from '../shared/world.js'
import { living } from './data.js'
import { guildKey } from './guilds.js'

const manager = (team, p) => team.leader === p.saveKey || team.officers.has(p.saveKey)
const access = (p, room) => !!room.owner && room.owner === p.saveKey
const hallKey = (team, index) => team.id + '/' + index
const roomKey = (team, index, room) => hallKey(team, index) + '/r' + room
const limits = rules.house
const insideHome = (p, team, index) =>
  p.instance === hallKey(team, index) ||
  (Number.isInteger(p.room) && p.instance === roomKey(team, index, p.room))

// Only occupants receive the contents of the chests they can open.
export function houseState(team, p) {
  return {
    donations: team.donations,
    commissions: team.commissions,
    homes: team.homes.map((home, index) => {
      const hall = p.instance === hallKey(team, index)
      return {
        stashes: home.stashes,
        stash: hall ? { ...home.stash } : undefined,
        rooms: home.rooms.map((room, slot) => ({
          mine: access(p, room),
          owner: room.owner,
          chest: room.chest,
          bag:
            p.instance === roomKey(team, index, slot) && room.chest && access(p, room)
              ? { ...room.bag }
              : undefined,
        })),
      }
    }),
  }
}

function transport(sim, p, index, point, room = null) {
  const instance =
    index === null ? null : room === null ? hallKey(p.guild, index) : roomKey(p.guild, index, room)
  dismount(p)
  Object.assign(p, {
    instance,
    homeIndex: index,
    room,
    x: point.x,
    z: point.z,
    y: 0,
    vy: 0,
    jump: false,
    input: null,
    auto: null,
  })
  movePetToInstance(sim, p)
  for (const other of sim.players.values()) if (other.auto === p.id) other.auto = null
  sim.clients.get(p.id)?.send({ op: 'houseChanged' })
}

export function exitHouse(sim, p) {
  transport(sim, p, null, limits.door)
}

function hallPoint(spot) {
  return houseWorld(spot.u, spot.v)
}

function sendHome(sim, team, room) {
  for (const other of sim.players.values()) {
    if (other.guild !== team || other.room !== room) continue
    const slot = team.homes[other.homeIndex]?.rooms[room]
    if (slot && access(other, slot)) continue
    transport(sim, other, other.homeIndex, hallPoint(limits.hallSpawn), null)
  }
}

export function housingAction(sim, p, msg) {
  if (p.dungeon) return sim.error(p, 'Sortez du donjon.')
  const team = p.guild
  const error = (text) => sim.error(p, text)
  if (!living(p) || !team) return error('Rejoignez une guilde.')
  const { action, upgrade, room, item, quantity = 1, target } = msg
  const index = msg.index ?? p.homeIndex ?? 0
  if (action === 'donate') {
    if (
      !Number.isSafeInteger(msg.quantity) ||
      quantity <= 0 ||
      !fits(p.profile.gold, -quantity) ||
      !fits(team.gold, quantity) ||
      !fits(team.donations, quantity)
    )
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
    return transport(sim, p, index, hallPoint(limits.spawn), null)
  }
  const slot = Number.isInteger(room) && home?.rooms[room]
  if (action === 'buy') {
    if (!manager(team, p)) return error('Droits insuffisants.')
    const spec =
      typeof upgrade === 'string' && Object.hasOwn(rules.upgrades, upgrade) && rules.upgrades[upgrade]
    if (!spec || guildRank(team.renown) < spec.rank) return error('Amélioration indisponible.')
    if (!fits(team.gold, -spec.cost)) return error('Le coffre de guilde est insuffisant.')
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
  if (action === 'assign') {
    if (!home) return error('Achetez d’abord la maison de guilde.')
    const owner = target == null ? null : guildKey(sim, team, target)
    if (!manager(team, p) || !slot || (target != null && !owner)) return error('Attribution impossible.')
    if (slot.owner && Object.keys(slot.bag).length)
      return error('Videz le coffre avant de changer son propriétaire.')
    slot.owner = owner
    sendHome(sim, team, room)
    return
  }
  if (!home || !insideHome(p, team, index)) return error('Entrez dans cette maison.')
  if (action === 'visit') {
    if (room != null && p.room != null) return error('Revenez au hall.')
    if (!nearHousePoint(p, limits.stairs)) return error('Approchez-vous de l’escalier.')
    if (room == null) return transport(sim, p, index, hallPoint(limits.hallSpawn), null)
    if (!slot) return error('Chambre inconnue.')
    if (!access(p, slot)) return error('Cette chambre ne vous est pas attribuée.')
    return transport(sim, p, index, hallPoint(limits.hallSpawn), room)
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
  if (shared) {
    if (p.instance !== hallKey(team, index) || !nearHallChest(p)) return error('Approchez-vous du coffre.')
  } else if (
    p.room !== room ||
    p.instance !== roomKey(team, index, room) ||
    !nearHousePoint(p, limits.roomChest)
  )
    return error('Entrez dans cette chambre et approchez-vous du coffre.')
  const store = shared ? home.stash : slot?.chest && access(p, slot) ? slot.bag : null
  if (!store) return error('Stockage indisponible.')
  if (action.startsWith('deposit')) {
    if (!fitsBag(p.profile, item, -quantity) || !fits(store[item] ?? 0, quantity))
      return error('Objet absent du sac.')
    if (
      !store[item] &&
      Object.keys(store).length >= (shared ? home.stashes * limits.slots : limits.roomSlots)
    )
      return error('Coffre plein.')
    addItem(p.profile, item, -quantity)
    store[item] = (store[item] || 0) + quantity
  } else {
    if (!fits(store[item], -quantity) || !fitsBag(p.profile, item, quantity))
      return error('Objet absent du stockage.')
    store[item] -= quantity
    if (!store[item]) delete store[item]
    addItem(p.profile, item, quantity)
  }
  p.profileDirty = true
}
