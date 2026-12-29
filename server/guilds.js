import { readJson, writeJson } from './storage.js'
import { limits } from './security.js'
import { classes } from './data.js'
import { maxLevel } from '../shared/rules.js'
import { join } from 'node:path'
import rules from '../config/social.json' with { type: 'json' }
import { items } from '../shared/items.js'
import { heroKey } from './save.js'

const heroName = /^[\p{L}\p{N} _'’\-]{1,18}$/u
const guildName = /^[\p{L}\p{N}][\p{L}\p{N} ’_-]{1,23}$/u
const memberKey = /^(account|name)-[A-Za-z0-9_\x27-]+$/

export const guildPath = (dir) => join(dir, 'guilds.json')

export function onlineMember(sim, key) {
  return sim.online.get(key) ?? null
}

export function guildKey(sim, team, target) {
  if (typeof target !== 'string' || !team) return null
  if (team.members.has(target)) return target
  const other = sim.players.get(target)
  return other && team.members.has(other.saveKey) ? other.saveKey : null
}

export function liveGuildId(sim, key) {
  return onlineMember(sim, key)?.id || key
}

function count(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= limits.maxBalance ? value : 0
}

function restoreBag(saved) {
  const bag = {}
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return bag
  for (const [id, quantity] of Object.entries(saved)) {
    if (!Object.hasOwn(items, id)) continue
    const n = count(quantity)
    if (n) bag[id] = n
  }
  return bag
}

function whole(value, fallback = 0) {
  return Number.isSafeInteger(value) && value >= 0 && value <= limits.maxBalance ? value : fallback
}

function restoreHome(saved) {
  if (!saved || typeof saved !== 'object') return null
  const stashMax = rules.upgrades.stash.max
  const roomMax = rules.upgrades.room.max
  const stashes = Math.min(stashMax, Math.max(1, whole(saved.stashes, 1)))
  const rooms = []
  if (Array.isArray(saved.rooms))
    for (const room of saved.rooms.slice(0, roomMax)) {
      if (!room || typeof room !== 'object') continue
      rooms.push({
        owner: typeof room.owner === 'string' && memberKey.test(room.owner) ? room.owner : null,
        chest: !!room.chest,
        bag: room.chest ? restoreBag(room.bag) : {},
      })
    }
  return { rooms, stashes, stash: restoreBag(saved.stash) }
}

export function restoreGuild(saved) {
  if (!saved || typeof saved !== 'object') return null
  if (!Number.isSafeInteger(saved.id) || saved.id > limits.maxBalance || saved.id < 1) return null
  if (
    typeof saved.name !== 'string' ||
    saved.name !== saved.name.normalize('NFC').trim() ||
    !guildName.test(saved.name)
  )
    return null
  if (!Array.isArray(saved.members) || !saved.members.length || saved.members.length > rules.guildSize)
    return null
  const members = new Set()
  const names = new Map()
  const seats = new Map()
  for (const entry of saved.members) {
    if (!entry || typeof entry !== 'object') return null
    if (typeof entry.key !== 'string' || !memberKey.test(entry.key) || seats.has(entry.key)) return null
    if (typeof entry.name !== 'string' || !heroName.test(entry.name)) return null
    const key = heroKey(entry.name)
    if (
      !entry.key.startsWith('account-') &&
      entry.key !== key &&
      entry.key !== 'name-' + encodeURIComponent(entry.name.toLowerCase()).replace(/%/g, '_')
    )
      return null
    if (!memberKey.test(key) || members.has(key)) return null
    seats.set(entry.key, key)
    members.add(key)
    names.set(key, {
      name: entry.name,
      job: Number.isInteger(entry.job) && classes[entry.job] ? entry.job : 0,
      level: Number.isInteger(entry.level) && entry.level >= 1 && entry.level <= maxLevel ? entry.level : 1,
    })
  }
  const leader = typeof saved.leader === 'string' ? seats.get(saved.leader) : null
  if (!leader || !members.has(leader)) return null
  const officers = new Set()
  if (Array.isArray(saved.officers))
    for (const key of saved.officers) {
      const officer = typeof key === 'string' ? seats.get(key) : null
      if (officer && members.has(officer) && officer !== leader) officers.add(officer)
    }
  const counts = rules.contracts.map((quest, i) => {
    const value = Array.isArray(saved.counts) ? saved.counts[i] : 0
    if (value === -1) return -1
    return Number.isInteger(value) && value >= 0 ? Math.min(quest.count, value) : 0
  })
  const homes = []
  if (Array.isArray(saved.homes))
    for (const home of saved.homes.slice(0, rules.upgrades.house.max)) {
      const restored = restoreHome(home)
      if (
        !restored ||
        Object.keys(restored.stash).length > restored.stashes * rules.house.slots ||
        restored.rooms.some((r) => Object.keys(r.bag).length > rules.house.roomSlots)
      )
        return null
      for (const room of restored.rooms) {
        const owner = room.owner ? seats.get(room.owner) || room.owner : null
        room.owner = owner && members.has(owner) ? owner : null
      }
      homes.push(restored)
    }
  return {
    id: saved.id,
    name: saved.name,
    leader,
    members,
    officers,
    names,
    renown: whole(saved.renown),
    gold: whole(saved.gold),
    counts,
    homes,
    donations: whole(saved.donations),
    commissions: whole(saved.commissions),
  }
}

export function snapshotGuild(sim, team) {
  for (const key of team.members) {
    const live = onlineMember(sim, key)
    if (!live) continue
    team.names.set(key, { name: live.name, job: live.job, level: live.level })
  }
  return {
    id: team.id,
    name: team.name,
    leader: team.leader,
    officers: [...team.officers],
    members: [...team.members].map((key) => ({ key, ...team.names.get(key) })),
    renown: team.renown,
    gold: team.gold,
    counts: team.counts.slice(),
    homes: team.homes.map((home) => ({
      stashes: home.stashes,
      stash: { ...home.stash },
      rooms: home.rooms.map((room) => ({
        owner: room.owner,
        chest: room.chest,
        bag: { ...room.bag },
      })),
    })),
    donations: team.donations,
    commissions: team.commissions,
  }
}

export function readGuilds(dir) {
  const data = readJson(guildPath(dir), limits.guildBytes)
  if (data === null) return []
  if (!data || typeof data !== 'object' || !Array.isArray(data.guilds))
    throw Error('Sauvegarde des guildes illisible.')
  const guilds = []
  const ids = new Set()
  const keys = new Set()
  const names = new Set()
  for (const entry of data.guilds) {
    const team = restoreGuild(entry)
    if (!team) throw Error('Sauvegarde des guildes illisible.')
    const folded = team.name.toLowerCase()
    if (ids.has(team.id) || names.has(folded)) throw Error('Sauvegarde des guildes illisible.')
    for (const key of team.members) {
      if (keys.has(key)) throw Error('Sauvegarde des guildes illisible.')
      keys.add(key)
    }
    ids.add(team.id)
    names.add(folded)
    guilds.push(team)
  }
  return guilds
}

export function writeGuilds(sim) {
  if (!sim.saveDir) return
  const data = {
    version: 1,
    guilds: [...sim.guilds.values()].map((team) => snapshotGuild(sim, team)),
    savedAt: Date.now(),
  }
  if (sim.store) sim.store.writer.put('guilds.json', data)
  else writeJson(guildPath(sim.saveDir), data)
}

export function rememberMember(team, p) {
  team.names.set(p.saveKey, { name: p.name, job: p.job, level: p.level })
}

export function attachGuild(sim, p) {
  const team = sim.guildSeats.get(p.saveKey)
  if (!team) return null
  p.guild = team
  rememberMember(team, p)
  return team
}
