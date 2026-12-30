import { places, limit, blocked, height, zone, areaLevel } from '../shared/world.js'
import {
  monsters,
  server,
  resetPlayer,
  game,
  place as openGround,
  setLevel,
  act,
  classes,
  races,
  skills,
  applyStats,
  distance,
  living,
} from './data.js'
import { notify } from './progression.js'
import { maxLevel } from '../shared/rules.js'
import { role } from '../shared/social.js'
import { professions } from '../shared/professions.js'
import { items } from '../shared/items.js'
import { emptyGear, canWear, equipment } from '../shared/equipment.js'
import talents from '../config/talents.json' with { type: 'json' }
import quests from '../config/quests.json' with { type: 'json' }
import familiars from '../config/familiars.json' with { type: 'json' }
import fishing from '../config/fishing.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import auth from '../config/auth.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import { onlineMember, writeGuilds } from './guilds.js'
import { dropMember } from './social.js'
import { returnPoint } from './save.js'
import { endCut } from './woodcutting.js'
import { refreshPet, movePetToInstance } from './familiars.js'
import { exitHouse } from './housing.js'
import { landNoclip } from './actors.js'
import menu from '../config/gm-menu.json' with { type: 'json' }
import { instanceStats } from './metrics.js'
import { dropMobFocus, powerState, powers } from './powers.js'
import { hit } from './combat.js'

const fold = (value) =>
  String(value || '')
    .normalize('NFC')
    .trim()
    .toLowerCase()

const guildName = /^[\p{L}\p{N}][\p{L}\p{N} ’_-]{2,23}$/u
const petName = /^[\p{L}\p{N} _'’\-]{1,18}$/u
const hexColor = /^#[0-9a-f]{6}$/i

export function isGmEntitlements(entitlements) {
  const reserved = fold(auth.gmEntitlement || 'game-master')
  return Array.isArray(entitlements) && entitlements.some((name) => fold(name) === reserved)
}

export function displayName(p) {
  return p.gm ? '✦ ' + p.name : p.name
}

function destination(x, z, world) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null
  if (world === 'plelan') return blocked(x, z, 0.36, true, false, world) ? null : { x, z }
  if (Math.max(Math.abs(x), Math.abs(z)) > limit) return null
  if (blocked(x, z, 0.36, true)) return openGround(x, z, true)
  return { x, z }
}

function place(p, x, z) {
  const dest = destination(x, z, p.world)
  if (!dest) return false
  Object.assign(p, {
    x: dest.x,
    z: dest.z,
    y: height(dest.x, dest.z, p.world),
    vy: 0,
    charge: null,
    input: null,
    auto: null,
    cast: 0,
    action: 0,
    jump: false,
  })
  return true
}

function findPlayer(sim, id) {
  return typeof id === 'string' ? sim.players.get(id) : null
}

function whole(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max ? value : null
}

function outdoor(sim, p) {
  if (!p.instance) return true
  sim.error(p, 'Sortez de la maison pour faire cela.')
  return false
}

function learnedOk(level, learned) {
  if (!Array.isArray(learned) || learned.length > talents.nodes.length) return null
  const next = []
  const seen = new Set()
  for (const id of learned) {
    if (!Number.isInteger(id) || !talents.nodes[id] || seen.has(id)) return null
    const node = talents.nodes[id]
    if (level < node.level) return null
    if (node.requires && !node.requires.some((need) => learned.includes(need))) return null
    seen.add(id)
    next.push(id)
  }
  if (next.length > Math.max(0, level - 1)) return null
  return next
}

function tradesOk(trades) {
  if (!trades || typeof trades !== 'object' || Array.isArray(trades)) return null
  const next = {}
  for (const key of Object.keys(professions.trades)) {
    if (!Object.hasOwn(trades, key)) return null
    const xp = whole(trades[key], 0, 100000)
    if (xp === null) return null
    next[key] = xp
  }
  return next
}

function bagOk(bag) {
  if (!bag || typeof bag !== 'object' || Array.isArray(bag)) return null
  const next = {}
  for (const [id, quantity] of Object.entries(bag)) {
    if (!Object.hasOwn(items, id)) return null
    const n = whole(quantity, 0, 9999)
    if (n === null) return null
    if (n) next[id] = n
  }
  return next
}

function gearOk(job, gear) {
  if (!gear || typeof gear !== 'object' || Array.isArray(gear)) return null
  const next = emptyGear()
  for (const slot of equipment.slots) {
    const id = gear[slot]
    if (id == null || id === '') continue
    if (typeof id !== 'string' || items[id]?.slot !== slot || !canWear(job, id)) return null
    next[slot] = id
  }
  return next
}

function questsOk(progress) {
  if (!Array.isArray(progress) || progress.length !== quests.length) return null
  const next = []
  for (let i = 0; i < quests.length; i++) {
    if (progress[i] === -1) next.push(-1)
    else {
      const n = whole(progress[i], 0, quests[i].count)
      if (n === null) return null
      next.push(n)
    }
  }
  return next
}

function skillsOk(skills) {
  if (!skills || typeof skills !== 'object' || Array.isArray(skills)) return null
  const next = {}
  for (const [trade, nodes] of Object.entries(professions.nodes)) {
    const list = skills[trade]
    if (!Array.isArray(list) || list.length > nodes.length) return null
    const seen = new Set()
    const kept = []
    for (const id of list) {
      if (!Number.isInteger(id) || !nodes[id] || seen.has(id)) return null
      seen.add(id)
      kept.push(id)
    }
    next[trade] = kept
  }
  return next
}

function familiarsOk(list) {
  if (!Array.isArray(list) || !list.length || list.length > Object.keys(familiars.kinds).length) return null
  const next = []
  const seen = new Set()
  for (const key of list) {
    if (typeof key !== 'string' || !Object.hasOwn(familiars.kinds, key) || seen.has(key)) return null
    seen.add(key)
    next.push(key)
  }
  if (!next.includes(familiars.base)) next.unshift(familiars.base)
  return next
}

function petLearnedOk(learned) {
  if (!Array.isArray(learned) || learned.length > familiars.nodes.length) return null
  const next = []
  const seen = new Set()
  for (const id of learned) {
    if (!Number.isInteger(id) || !familiars.nodes[id] || seen.has(id)) return null
    const node = familiars.nodes[id]
    if (node.requires && !node.requires.some((need) => learned.includes(need))) return null
    seen.add(id)
    next.push(id)
  }
  return next
}

function petTasksOk(tasks) {
  if (!tasks || typeof tasks !== 'object' || Array.isArray(tasks)) return null
  return { attack: !!tasks.attack, gather: !!tasks.gather, guard: !!tasks.guard }
}

function fishingOk(journal) {
  if (!journal || typeof journal !== 'object' || Array.isArray(journal)) return null
  const total = whole(journal.total, 0, 1000000)
  if (total === null || typeof journal.useBait !== 'boolean') return null
  const records = {}
  if (journal.records !== undefined) {
    if (!journal.records || typeof journal.records !== 'object' || Array.isArray(journal.records)) return null
    for (const [id, entry] of Object.entries(journal.records)) {
      if (!Object.hasOwn(fishing.species, id) || !entry || typeof entry !== 'object') return null
      const count = whole(entry.count, 0, 1000000)
      const best = whole(entry.best, 0, 10000)
      const trophies = whole(entry.trophies, 0, 1000000)
      if (count === null || best === null || trophies === null) return null
      if (count || best || trophies) records[id] = { count, best, trophies }
    }
  }
  return { total, records, useBait: journal.useBait, last: journal.last ?? null }
}

function countsOk(counts) {
  if (!Array.isArray(counts) || counts.length !== social.contracts.length) return null
  const next = []
  for (let i = 0; i < social.contracts.length; i++) {
    if (counts[i] === -1) next.push(-1)
    else {
      const n = whole(counts[i], 0, social.contracts[i].count)
      if (n === null) return null
      next.push(n)
    }
  }
  return next
}

function homeOk(team, home) {
  if (!home || typeof home !== 'object' || Array.isArray(home)) return null
  const stashes = whole(home.stashes, 1, social.upgrades.stash.max)
  if (stashes === null) return null
  const stash = bagOk(home.stash || {})
  if (!stash || Object.keys(stash).length > stashes * social.house.slots) return null
  if (!Array.isArray(home.rooms) || home.rooms.length > social.upgrades.room.max) return null
  const rooms = []
  for (const room of home.rooms) {
    if (!room || typeof room !== 'object') return null
    const owner = room.owner == null || room.owner === '' ? null : room.owner
    if (owner !== null && (typeof owner !== 'string' || !team.members.has(owner))) return null
    const bag = room.chest ? bagOk(room.bag || {}) : {}
    if (room.chest && (!bag || Object.keys(bag).length > social.house.roomSlots)) return null
    rooms.push({ owner, chest: !!room.chest, bag: bag || {} })
  }
  return { rooms, stashes, stash }
}

function heroPlace(hero) {
  if (hero.dungeon) return raid.dungeon.arena
  if (hero.instance) return Number.isInteger(hero.room) ? 'Chambre de guilde' : 'Maison de guilde'
  return zone(hero.x, hero.z, hero.world)
}

function playerSheet(hero, time) {
  const profile = hero.profile
  return {
    id: hero.id,
    name: hero.name,
    account: hero.account?.startsWith('oidc-') ? '' : hero.account || '',
    race: hero.race,
    job: hero.job,
    color: hero.color,
    level: hero.level,
    xp: hero.xp,
    nextXp: hero.nextXp,
    hp: Math.ceil(hero.hp),
    maxHp: hero.maxHp,
    resource: Math.floor(hero.resource),
    maxResource: hero.maxResource,
    resourceName: classes[hero.job].resource,
    damage: hero.damage,
    armor: hero.armor,
    crit: hero.crit,
    healPower: hero.healPower,
    gold: profile.gold,
    learned: profile.learned.slice(),
    trades: { ...profile.trades },
    skills: Object.fromEntries(Object.entries(profile.skills).map(([key, list]) => [key, list.slice()])),
    bag: { ...profile.bag },
    gear: { ...profile.gear },
    consumable: profile.consumable,
    quests: profile.quests.slice(),
    familiars: profile.familiars.slice(),
    familiar: profile.familiar,
    petName: profile.petName,
    petLearned: (profile.petLearned || []).slice(),
    petOut: profile.petOut !== false,
    petTasks: { ...(profile.petTasks || { attack: true, gather: false, guard: true }) },
    fishing: {
      total: profile.fishing.total,
      useBait: !!profile.fishing.useBait,
      records: Object.fromEntries(
        Object.entries(profile.fishing.records || {}).map(([id, entry]) => [id, { ...entry }]),
      ),
    },
    x: Math.round(hero.x * 10) / 10,
    z: Math.round(hero.z * 10) / 10,
    instance: hero.instance || '',
    zone: heroPlace(hero),
    areaLevel: areaLevel(hero),
    party: hero.party ? hero.party.members.size : 0,
    dungeon: !!hero.dungeon,
    dead: !hero.hp,
    wanted: hero.wantedUntil > time,
    guild: hero.guild?.name || '',
    guildId: hero.guild?.id,
    gm: !!hero.gm,
    god: !!hero.god,
    noclip: !!hero.noclip,
    hidden: !!hero.hidden,
    unseen: !!hero.unseen,
    haste: !!hero.haste,
    smite: !!hero.smite,
  }
}

function guildSheet(sim, team) {
  return {
    id: team.id,
    name: team.name,
    gold: team.gold,
    renown: team.renown,
    donations: team.donations,
    commissions: team.commissions,
    counts: team.counts.slice(),
    leader: team.leader,
    homes: team.homes.map((home) => ({
      stashes: home.stashes,
      stash: { ...home.stash },
      rooms: home.rooms.map((room) => ({
        owner: room.owner,
        chest: room.chest,
        bag: { ...room.bag },
      })),
    })),
    members: [...team.members].map((key) => ({
      key,
      name: team.names.get(key)?.name || key,
      role: role(team, key),
      playerId: onlineMember(sim, key)?.id,
    })),
  }
}

function serverStats(sim) {
  const parties = new Set()
  for (const hero of sim.players.values()) if (hero.party) parties.add(hero.party.id)
  return {
    server: {
      online: sim.players.size,
      maxPlayers: server.maxPlayers,
      connections: sim.clients.size,
      paused: sim.players.size === 0,
      hour: sim.hour,
      tickRate: server.tickRate,
      timings: sim.timings.report(),
      mobs: sim.mobs.size,
      extraMobs: sim.extra,
      pets: sim.pets.size,
      guards: sim.guards.size,
      guilds: sim.guilds.size,
      parties: parties.size,
      rifts: sim.rifts.size,
      lots: sim.lots.size,
    },
    instance: sim.staffStats ? sim.staffStats() : instanceStats(sim.saveDir),
  }
}

const byName = new Intl.Collator('fr', { sensitivity: 'base', numeric: true })
const searchKey = (text) => fold(text).normalize('NFD').replace(/\p{M}/gu, '')
const filters = {
  players: ['all', 'dead', 'party', 'dungeon', 'gm', 'wanted'],
  guilds: ['all', 'online', 'house'],
}
const sorts = {
  players: ['name', 'level', 'health', 'zone'],
  guilds: ['name', 'online', 'members', 'renown'],
}

function directory(sim, world, { view, query, filter, sort, page }) {
  const players = view === 'players'
  const words = searchKey(query).split(/\s+/).filter(Boolean)
  const rows = []
  for (const entry of (players ? sim.players : sim.guilds).values()) {
    let row
    if (players) {
      if (entry.world !== world) continue
      const wanted = entry.wantedUntil > sim.time
      if (filter === 'dead' && entry.hp) continue
      if (filter === 'wanted' && !wanted) continue
      if (['party', 'dungeon', 'gm'].includes(filter) && !entry[filter]) continue
      const zone = heroPlace(entry)
      const guild = entry.guild?.name || ''
      const job = classes[entry.job].name
      if (words.length) {
        const key = searchKey(
          [entry.name, entry.account?.startsWith('oidc-') ? '' : entry.account, job, guild, zone].join(' '),
        )
        if (!words.every((word) => key.includes(word))) continue
      }
      row = {
        id: entry.id,
        name: entry.name,
        job: entry.job,
        level: entry.level,
        zone,
        guild,
        hp: Math.ceil(entry.hp),
        maxHp: entry.maxHp,
        gm: !!entry.gm,
        party: !!entry.party,
        dungeon: !!entry.dungeon,
        wanted,
      }
    } else {
      const house = !!entry.homes.length
      if (filter === 'house' && !house) continue
      const leader = entry.names.get(entry.leader)?.name || entry.leader
      if (words.length) {
        const key = searchKey(
          [entry.name, ...Array.from(entry.names.values(), (member) => member.name)].join(' '),
        )
        if (!words.every((word) => key.includes(word))) continue
      }
      let online = 0
      for (const key of entry.members) if (onlineMember(sim, key)) online++
      if (filter === 'online' && !online) continue
      row = {
        id: entry.id,
        name: entry.name,
        leader,
        members: entry.members.size,
        online,
        renown: entry.renown,
        house,
      }
    }
    rows.push(row)
  }
  rows.sort((a, b) => {
    let diff = 0
    if (sort === 'zone') diff = byName.compare(a.zone, b.zone)
    else if (sort === 'health') diff = a.hp / a.maxHp - b.hp / b.maxHp
    else if (sort !== 'name') diff = b[sort] - a[sort]
    return diff || byName.compare(a.name, b.name) || byName.compare(a.id, b.id)
  })
  const size = menu.pageSize
  const pages = Math.max(1, Math.ceil(rows.length / size))
  page = Math.min(page, pages)
  return { page, pages, total: rows.length, rows: rows.slice((page - 1) * size, page * size) }
}

function inspect(sim, p, msg) {
  const { view = 'world', request = 0, id, query = '', filter = 'all', sort = 'name', page = 1 } = msg
  if (
    !Number.isSafeInteger(request) ||
    !['world', 'powers', 'players', 'guilds', 'stats', 'security'].includes(view)
  )
    return sim.error(p, 'Vue MJ inconnue.')
  if (view === 'players' || view === 'guilds') {
    if (id !== undefined) {
      if (view === 'players' ? typeof id !== 'string' || id.length > 64 : !Number.isSafeInteger(id))
        return sim.error(p, 'Fiche invalide.')
    } else if (
      typeof query !== 'string' ||
      query.length > menu.queryLength ||
      !filters[view].includes(filter) ||
      !sorts[view].includes(sort) ||
      !Number.isSafeInteger(page) ||
      page < 1
    )
      return sim.error(p, 'Recherche invalide.')
  }
  const client = sim.clients.get(p.id)
  if (
    view === 'security' &&
    (typeof query !== 'string' ||
      query.length > menu.queryLength ||
      !Number.isSafeInteger(page) ||
      page < 1 ||
      (id !== undefined && typeof id !== 'string'))
  )
    return sim.error(p, 'Recherche invalide.')
  client.gmView = { view, request }
  if (view === 'security') Object.assign(client.gmView, { id, page, query })
  if (view === 'players' || view === 'guilds')
    Object.assign(client.gmView, id !== undefined ? { id } : { query, filter, sort, page })
  publish(sim, p)
}

function publish(sim, p) {
  const client = sim.clients.get(p.id)
  if (!client?.gmView) return
  const { view, request, id } = client.gmView
  const response = { op: 'gm', view, request }
  if (view === 'world') response.god = !!p.god
  else if (view === 'powers') Object.assign(response, powerState(p))
  else if (view === 'security') Object.assign(response, sim.moderation.view(client, client.gmView))
  else if (view === 'stats') Object.assign(response, serverStats(sim))
  else if (id === undefined) Object.assign(response, directory(sim, p.world, client.gmView))
  else if (view === 'players') {
    const hero = findPlayer(sim, id)
    response.detail = hero && hero.world === p.world ? playerSheet(hero, sim.time) : null
  } else {
    const team = findGuild(sim, id)
    response.detail = team ? guildSheet(sim, team) : null
  }
  client.send(response)
}

function persistPlayer(sim, hero) {
  hero.profileDirty = true
  if (sim.store) sim.saveAll()
  else sim.savePlayer(hero)
}

function persistGuilds(sim) {
  if (sim.store) sim.saveAll()
  else writeGuilds(sim)
}

function findGuild(sim, id) {
  return Number.isInteger(id) ? sim.guilds.get(id) : null
}

function wearJob(hero, job) {
  const bag = hero.profile.bag
  for (const slot of equipment.slots) {
    const id = hero.profile.gear[slot]
    if (!id || canWear(job, id)) continue
    hero.profile.gear[slot] = null
    bag[id] = (bag[id] || 0) + 1
  }
}

function evictHouse(sim, team) {
  const prefix = team.id + '/'
  for (const other of sim.players.values()) {
    if (other.guild === team && other.instance && String(other.instance).startsWith(prefix))
      exitHouse(sim, other)
  }
}

function editPlayer(sim, p, msg) {
  const other = findPlayer(sim, msg.target)
  if (!other) return sim.error(p, 'Joueur introuvable.')
  const patch = {}
  if (msg.level !== undefined) {
    const level = whole(msg.level, 1, maxLevel)
    if (level === null) return sim.error(p, 'Niveau invalide.')
    patch.level = level
  }
  if (msg.xp !== undefined) {
    const xp = whole(msg.xp, 0, 100000)
    if (xp === null) return sim.error(p, 'Expérience invalide.')
    patch.xp = xp
  }
  if (msg.gold !== undefined) {
    const gold = whole(msg.gold, 0, 1000000000)
    if (gold === null) return sim.error(p, 'Or invalide.')
    patch.gold = gold
  }
  if (msg.hp !== undefined) {
    const hp = whole(msg.hp, 0, 100000)
    if (hp === null) return sim.error(p, 'Vie invalide.')
    patch.hp = hp
  }
  if (msg.resource !== undefined) {
    const resource = whole(msg.resource, 0, 100000)
    if (resource === null) return sim.error(p, 'Ressource invalide.')
    patch.resource = resource
  }
  if (msg.race !== undefined) {
    const race = whole(msg.race, 0, races.length - 1)
    if (race === null) return sim.error(p, 'Race invalide.')
    patch.race = race
  }
  if (msg.job !== undefined) {
    const job = whole(msg.job, 0, classes.length - 1)
    if (job === null) return sim.error(p, 'Classe invalide.')
    patch.job = job
  }
  if (msg.color !== undefined) {
    if (typeof msg.color !== 'string' || !hexColor.test(msg.color)) return sim.error(p, 'Couleur invalide.')
    patch.color = msg.color.toLowerCase()
  }
  if (msg.x !== undefined || msg.z !== undefined) {
    if (!Number.isFinite(msg.x) || !Number.isFinite(msg.z)) return sim.error(p, 'Position invalide.')
    if (other.instance) return sim.error(p, 'Ce joueur est dans une maison privée.')
    if (!destination(msg.x, msg.z, other.world)) return sim.error(p, 'Position inaccessible.')
    patch.x = msg.x
    patch.z = msg.z
  }
  const job = patch.job ?? other.job
  const level = patch.level ?? other.level
  if (msg.learned !== undefined) {
    const learned = learnedOk(level, msg.learned)
    if (!learned) return sim.error(p, 'Talents invalides.')
    patch.learned = learned
  }
  if (msg.trades !== undefined) {
    const trades = tradesOk(msg.trades)
    if (!trades) return sim.error(p, 'Métiers invalides.')
    patch.trades = trades
  }
  if (msg.skills !== undefined) {
    const next = skillsOk(msg.skills)
    if (!next) return sim.error(p, 'Talents de métier invalides.')
    patch.skills = next
  }
  if (msg.bag !== undefined) {
    const bag = bagOk(msg.bag)
    if (!bag) return sim.error(p, 'Sac invalide.')
    patch.bag = bag
  }
  if (msg.gear !== undefined) {
    const gear = gearOk(job, msg.gear)
    if (!gear) return sim.error(p, 'Équipement invalide.')
    patch.gear = gear
  }
  if (msg.consumable !== undefined) {
    if (msg.consumable !== null) {
      const spec = typeof msg.consumable === 'string' && items[msg.consumable]
      if (!spec || spec.slot || (!spec.heal && !spec.energy)) return sim.error(p, 'Consommable invalide.')
    }
    patch.consumable = msg.consumable
  }
  if (msg.quests !== undefined) {
    const progress = questsOk(msg.quests)
    if (!progress) return sim.error(p, 'Quêtes invalides.')
    patch.quests = progress
  }
  if (msg.familiars !== undefined) {
    const list = familiarsOk(msg.familiars)
    if (!list) return sim.error(p, 'Familiers invalides.')
    patch.familiars = list
  }
  if (msg.familiar !== undefined) {
    if (typeof msg.familiar !== 'string' || !Object.hasOwn(familiars.kinds, msg.familiar))
      return sim.error(p, 'Familier invalide.')
    patch.familiar = msg.familiar
  }
  if (patch.familiar) {
    const owned = patch.familiars || other.profile.familiars
    if (!owned.includes(patch.familiar) && patch.familiar !== familiars.base)
      return sim.error(p, 'Familier indisponible.')
  }
  if (msg.petName !== undefined) {
    const name = typeof msg.petName === 'string' ? msg.petName.normalize('NFC').trim() : ''
    if (!petName.test(name)) return sim.error(p, 'Nom de familier invalide.')
    patch.petName = name
  }
  if (msg.petLearned !== undefined) {
    const learned = petLearnedOk(msg.petLearned)
    if (!learned) return sim.error(p, 'Talents de familier invalides.')
    patch.petLearned = learned
  }
  if (msg.petOut !== undefined) {
    if (typeof msg.petOut !== 'boolean') return sim.error(p, 'Familier invalide.')
    patch.petOut = msg.petOut
  }
  if (msg.petTasks !== undefined) {
    const tasks = petTasksOk(msg.petTasks)
    if (!tasks) return sim.error(p, 'Tâches de familier invalides.')
    patch.petTasks = tasks
  }
  if (msg.fishing !== undefined) {
    const journal = fishingOk({ ...other.profile.fishing, ...msg.fishing, last: other.profile.fishing.last })
    if (!journal) return sim.error(p, 'Carnet de pêche invalide.')
    patch.fishing = journal
  }
  if (patch.race !== undefined) other.race = patch.race
  if (patch.color !== undefined) other.color = patch.color
  if (patch.job !== undefined && patch.job !== other.job) {
    other.job = patch.job
    other.cd = skills[other.job].map(() => 0)
    other.profile.learned = []
    wearJob(other, other.job)
  }
  if (patch.level !== undefined && patch.level !== other.level) {
    const fallen = !other.hp
    setLevel(other, patch.level)
    if (fallen) act(other, 'idle', 0)
    sim.emit({ op: 'level', id: other.id, level: other.level }, other)
  }
  if (patch.xp !== undefined) other.xp = other.nextXp ? Math.min(patch.xp, other.nextXp - 1) : 0
  else if (other.nextXp) other.xp = Math.min(other.xp, other.nextXp - 1)
  else other.xp = 0
  if (patch.learned) other.profile.learned = patch.learned
  else if (
    patch.level !== undefined &&
    other.profile.learned.some((id) => other.level < talents.nodes[id].level)
  )
    other.profile.learned = other.profile.learned.filter((id) => other.level >= talents.nodes[id].level)
  if (patch.trades) other.profile.trades = patch.trades
  if (patch.skills) other.profile.skills = patch.skills
  if (patch.bag) other.profile.bag = patch.bag
  if (patch.gear) other.profile.gear = patch.gear
  else if (patch.job !== undefined) wearJob(other, other.job)
  if (patch.consumable !== undefined) other.profile.consumable = patch.consumable
  if (patch.quests) other.profile.quests = patch.quests
  if (patch.gold !== undefined) other.profile.gold = patch.gold
  if (patch.familiars) other.profile.familiars = patch.familiars
  if (patch.familiar) other.profile.familiar = patch.familiar
  else if (!other.profile.familiars.includes(other.profile.familiar))
    other.profile.familiar = other.profile.familiars[0]
  if (patch.petName) other.profile.petName = patch.petName
  if (patch.petLearned) other.profile.petLearned = patch.petLearned
  if (patch.petOut !== undefined) other.profile.petOut = patch.petOut
  if (patch.petTasks) other.profile.petTasks = patch.petTasks
  if (patch.fishing) other.profile.fishing = patch.fishing
  applyStats(other)
  if (patch.hp !== undefined) {
    other.hp = Math.min(other.maxHp, patch.hp)
    if (!other.hp) {
      act(other, 'dead', 0)
      other.auto = other.charge = other.input = null
      other.cast = 0
      other.vy = 0
      other.y = height(other.x, other.z, other.world)
    } else if (other.anim === 'dead') act(other, 'idle', 0)
  } else other.hp = Math.min(other.maxHp, other.hp)
  if (patch.resource !== undefined) other.resource = Math.min(other.maxResource, patch.resource)
  else other.resource = Math.min(other.maxResource, other.resource)
  if (patch.x !== undefined && !place(other, patch.x, patch.z)) return sim.error(p, 'Position inaccessible.')
  refreshPet(sim, other)
  persistPlayer(sim, other)
  notify(sim, other, 'Le maître du jeu a modifié votre fiche.', 'Maître du jeu')
  if (other !== p) notify(sim, p, other.name + ' a été modifié.', 'Maître du jeu')
  publish(sim, p)
}

function changeWorld(sim, p, { world, target }) {
  if (target !== undefined || !['frostvale', 'plelan'].includes(world))
    return sim.error(p, 'Utilisez /zone plelan ou /zone frostvale pour votre héros.')
  if (p.instance) return sim.error(p, 'Sortez de la maison de guilde ou du donjon avant de changer de carte.')
  if (!living(p)) return sim.error(p, 'Relevez-vous avant de changer de carte.')
  if (world === p.world) return sim.error(p, 'Vous êtes déjà sur cette carte.')
  const away = world === 'plelan'
  const point = away ? { x: 0, z: 0 } : (returnPoint(p.returnPoint) ?? game.spawn)
  endCut(sim, p)
  dropMobFocus(sim, p)
  if (p.pet) dropMobFocus(sim, { id: p.pet })
  for (const other of sim.players.values()) {
    if (other.auto === p.id) other.auto = null
    if (other.charge?.id === p.id) other.charge = null
    if (other.castTarget === p.id) other.cast = 0
  }
  Object.assign(p, {
    world,
    returnPoint: away ? { x: p.x, z: p.z } : null,
    noclip: false,
    castTarget: null,
    swing: 0,
    gathering: 0,
    sprint: 0,
    swim: false,
  })
  place(p, point.x, point.z)
  act(p, 'idle', 0)
  movePetToInstance(sim, p)
  notify(sim, p, away ? 'Arrivée à Plélan-le-Grand.' : 'Retour à Frostvale.', 'Maître du jeu')
}

export function gmAction(sim, p, msg) {
  if (!p.gm) return sim.error(p, 'Action réservée au maître du jeu.')
  const action = msg.action
  if (action === 'zone') return changeWorld(sim, p, msg)
  const target = findPlayer(sim, msg.target)
  if (target && target.world !== p.world) return sim.error(p, 'Ce joueur se trouve sur une autre carte.')
  if (p.world === 'plelan' && (action === 'spawn' || (action === 'teleport' && msg.place !== undefined)))
    return sim.error(p, 'Action indisponible sur cette carte.')
  if (action === 'inspect') return inspect(sim, p, msg)
  if (action === 'moderate') {
    const done = sim.moderation.decide(sim, p, msg, (other) => {
      if (!outdoor(sim, p)) return false
      if (other.world !== p.world || other.instance || !place(p, other.x, other.z))
        return sim.error(p, 'Position inaccessible.')
      p.hidden = true
      dropMobFocus(sim, p)
      notify(sim, p, 'Observation invisible activée. Désactivez-la dans Pouvoirs.', 'Maître du jeu')
      return true
    })
    if (done) publish(sim, p)
    return
  }
  if (action === 'morph') {
    if (typeof msg.cape !== 'boolean' || msg.target !== undefined)
      return sim.error(p, 'Apparence de maître du jeu invalide.')
    if (p.gmCape === msg.cape) return
    p.gmCape = msg.cape
    notify(sim, p, p.gmCape ? 'Cape MJ activée.' : 'Apparence classique rétablie.', 'Maître du jeu')
    return
  }
  if (action === 'announce' || action === 'message') {
    const text =
      typeof msg.text === 'string'
        ? msg.text
            .replace(/[\x00-\x1f\x7f]/g, ' ')
            .trim()
            .slice(0, server.chatLength)
        : ''
    if (!text) return sim.error(p, 'Message vide.')
    if (action === 'message') {
      const other = findPlayer(sim, msg.target)
      if (!other || other === p) return sim.error(p, 'Destinataire indisponible.')
      notify(sim, other, p.name + ' · ' + text, 'Maître du jeu')
      notify(sim, p, 'Message envoyé à ' + other.name + '.', 'Maître du jeu')
      return
    }
    sim.emit({ op: 'chat', name: 'Maître du jeu', text, channel: 'Annonce' })
    return
  }
  if (action === 'time') {
    const hour = Number(msg.hour)
    if (!Number.isFinite(hour) || hour < 0 || hour > 24) return sim.error(p, 'Heure invalide.')
    sim.hour = hour % 24
    notify(sim, p, 'Heure du monde réglée.', 'Maître du jeu')
    publish(sim, p)
    return
  }
  if (action === 'healAll') {
    for (const other of sim.players.values()) {
      if (!other.hp) resetPlayer(other)
      other.hp = other.maxHp
      other.resource = other.maxResource
    }
    sim.emit({
      op: 'chat',
      name: 'Maître du jeu',
      text: 'Tous les héros ont été soignés.',
      channel: 'Annonce',
    })
    publish(sim, p)
    return
  }
  if (action === 'levelAll') {
    for (const other of sim.players.values()) {
      const fallen = !other.hp
      setLevel(other, maxLevel)
      other.xp = 0
      if (fallen) act(other, 'idle', 0)
      other.profileDirty = true
      if (!sim.store) persistPlayer(sim, other)
      sim.emit({ op: 'level', id: other.id, level: other.level }, other)
      notify(sim, other, 'Le maître du jeu vous a placé au niveau ' + maxLevel + '.', 'Maître du jeu')
    }
    if (sim.store) sim.saveAll()
    sim.emit({
      op: 'chat',
      name: 'Maître du jeu',
      text: 'Tous les héros sont au niveau maximum.',
      channel: 'Annonce',
    })
    publish(sim, p)
    return
  }
  if (action === 'god') {
    const other = msg.target ? findPlayer(sim, msg.target) : p
    if (!other) return sim.error(p, 'Joueur introuvable.')
    other.god = !other.god
    notify(sim, other, 'Invincibilité ' + (other.god ? 'activée.' : 'désactivée.'), 'Maître du jeu')
    if (other !== p)
      notify(
        sim,
        p,
        other.name + ' · invincibilité ' + (other.god ? 'activée.' : 'désactivée.'),
        'Maître du jeu',
      )
    publish(sim, p)
    return
  }
  if (['hidden', 'unseen', 'haste', 'smite'].includes(action)) {
    p[action] = !p[action]
    if ((action === 'hidden' || action === 'unseen') && p[action]) dropMobFocus(sim, p)
    const labels = {
      hidden: ['Invisibilité activée. Les autres joueurs ne vous voient plus.', 'Invisibilité désactivée.'],
      unseen: ['Les créatures vous ignorent.', 'Les créatures vous voient à nouveau.'],
      haste: ['Pas de l’esprit activé.', 'Pas de l’esprit désactivé.'],
      smite: ['Frappe du maître activée.', 'Frappe du maître désactivée.'],
    }
    notify(sim, p, labels[action][p[action] ? 0 : 1], 'Maître du jeu')
    publish(sim, p)
    return
  }
  if (action === 'frost' || action === 'grace' || action === 'banish') {
    if (!living(p)) return sim.error(p, 'Vous êtes à terre.')
    if (p.instance && !p.dungeon && action !== 'grace')
      return sim.error(p, 'Sortez de la maison pour faire cela.')
    p.gmCd ??= { frost: 0, grace: 0, banish: 0 }
    if (p.gmCd[action] > 0) return sim.error(p, 'Pouvoir en recharge.')
    const spec = powers[action]
    if (action === 'frost') {
      let count = 0
      for (const mob of sim.mobs.values()) {
        if (!living(mob) || distance(p, mob) > spec.range) continue
        mob.slow = spec.slow
        mob.slowTime = spec.duration
        count++
      }
      if (!count) return sim.error(p, 'Aucune créature à portée.')
      p.gmCd.frost = spec.cd
      sim.emit({ op: 'fx', id: p.id, skill: -1, range: spec.range, color: 0x5de9ff }, p)
      notify(sim, p, count + (count > 1 ? ' créatures gelées.' : ' créature gelée.'), 'Maître du jeu')
      publish(sim, p)
      return
    }
    if (action === 'grace') {
      let count = 0
      for (const other of sim.players.values()) {
        if (!living(other) || distance(p, other) > spec.range) continue
        const amount = other.maxHp - other.hp
        other.hp = other.maxHp
        other.resource = other.maxResource
        if (amount > 0) sim.emit({ op: 'heal', id: other.id, amount: Math.ceil(amount), from: p.id }, other)
        count++
      }
      p.gmCd.grace = spec.cd
      sim.emit({ op: 'fx', id: p.id, skill: -1, range: spec.range, healing: true }, p)
      notify(
        sim,
        p,
        count > 1 ? count + ' héros soignés autour de vous.' : 'Grâce du veilleur.',
        'Maître du jeu',
      )
      publish(sim, p)
      return
    }
    const chosen = typeof msg.target === 'string' ? sim.mobs.get(msg.target) : null
    const victims = []
    if (chosen && living(chosen) && distance(p, chosen) <= spec.range) victims.push(chosen)
    else {
      for (const mob of sim.mobs.values()) {
        if (!living(mob) || mob.mega || distance(p, mob) > spec.radius) continue
        victims.push(mob)
      }
    }
    if (!victims.length) return sim.error(p, 'Aucune créature à bannir.')
    for (const mob of victims) hit(sim, p, mob, 1, -1, true)
    p.gmCd.banish = spec.cd
    sim.emit({ op: 'fx', id: p.id, skill: -1, range: chosen ? spec.range : spec.radius }, p)
    notify(
      sim,
      p,
      victims.length > 1 ? victims.length + ' créatures bannies.' : victims[0].name + ' est banni.',
      'Maître du jeu',
    )
    publish(sim, p)
    return
  }
  if (action === 'noclip') {
    if (p.noclip) landNoclip(p)
    else {
      p.noclip = true
      p.vy = 0
      p.jump = false
    }
    notify(
      sim,
      p,
      p.noclip ? 'No clip activé. Espace pour monter, Ctrl pour descendre.' : 'No clip désactivé.',
      'Maître du jeu',
    )
    publish(sim, p)
    return
  }
  if (action === 'revive') {
    if (!outdoor(sim, p)) return
    if (p.hp) return sim.error(p, 'Vous êtes déjà debout.')
    resetPlayer(p)
    notify(
      sim,
      p,
      p.world === 'plelan' ? 'Vous revenez au centre de Plélan-le-Grand.' : 'Vous revenez à Fort-Givre.',
      'Maître du jeu',
    )
    return
  }
  if (action === 'heal') {
    const other = findPlayer(sim, msg.target)
    if (!other) return sim.error(p, 'Joueur introuvable.')
    if (!other.hp) resetPlayer(other)
    other.hp = other.maxHp
    other.resource = other.maxResource
    notify(sim, other, 'Le maître du jeu vous a soigné.', 'Maître du jeu')
    publish(sim, p)
    return
  }
  if (action === 'editPlayer') return editPlayer(sim, p, msg)
  if (action === 'spawn') {
    if (!outdoor(sim, p)) return
    const type = Number(msg.type)
    if (!Number.isInteger(type) || !monsters[type]) return sim.error(p, 'Créature inconnue.')
    if ((monsters[type].world ?? 'frostvale') !== (p.world ?? 'frostvale'))
      return sim.error(p, 'Cette créature n’appartient pas à cette carte.')
    if (sim.extra >= server.maxExtraMobs) return sim.error(p, 'Limite de créatures supplémentaires atteinte.')
    const mob = sim.spawn(type, p.x + Math.sin(p.yaw) * 2.6, p.z + Math.cos(p.yaw) * 2.6)
    if (!mob) return sim.error(p, 'Impossible de faire apparaître cette créature ici.')
    sim.extra++
    notify(sim, p, mob.name + ' apparaît.', 'Maître du jeu')
    return
  }
  if (action === 'goto' || action === 'bring' || action === 'kick') {
    const other = findPlayer(sim, msg.target)
    if (!other) return sim.error(p, 'Joueur introuvable.')
    if (action === 'kick') {
      if (other === p) return sim.error(p, 'Vous ne pouvez pas vous exclure.')
      if (other.gm) return sim.error(p, 'Ce joueur est protégé.')
      if (!sim.moderation.record(sim.clients.get(other.id).moderation, 'kick', p))
        return sim.error(p, 'Registre de modération complet.')
      void sim.moderation.flush()
      const client = sim.clients.get(other.id)
      notify(sim, other, 'Vous avez été exclu par le maître du jeu.', 'Maître du jeu')
      sim.emit({ op: 'chat', name: 'Maître du jeu', text: other.name + ' a été exclu.', channel: 'Annonce' })
      if (client?.close) client.close()
      else sim.disconnect(client)
      publish(sim, p)
      return
    }
    if (!outdoor(sim, p)) return
    if (other.instance) return sim.error(p, 'Ce joueur est dans une maison privée.')
    if (action === 'goto') {
      if (!place(p, other.x, other.z)) return sim.error(p, 'Position inaccessible.')
      notify(sim, p, 'Téléporté auprès de ' + other.name + '.', 'Maître du jeu')
      return
    }
    if (!place(other, p.x + 1.2, p.z)) return sim.error(p, 'Position inaccessible.')
    publish(sim, p)
    notify(sim, other, 'Le maître du jeu vous a fait venir.', 'Maître du jeu')
    notify(sim, p, other.name + ' a été amené.', 'Maître du jeu')
    return
  }
  if (action === 'teleport') {
    if (!outdoor(sim, p)) return
    const point = Number.isInteger(msg.place)
      ? msg.place === 0
        ? game.spawn
        : places[msg.place]
      : { x: Number(msg.x), z: Number(msg.z) }
    if (!point || !place(p, point.x, point.z)) return sim.error(p, 'Position inaccessible.')
    notify(sim, p, 'Téléportation effectuée.', 'Maître du jeu')
    return
  }
  if (action === 'guildEdit') {
    const current = findGuild(sim, msg.id)
    const team = current && { ...current }
    if (!team) return sim.error(p, 'Guilde introuvable.')
    if (msg.name !== undefined) {
      const name = typeof msg.name === 'string' ? msg.name.normalize('NFC').trim() : ''
      if (!guildName.test(name)) return sim.error(p, 'Nom de guilde invalide.')
      if (fold(current.name) !== fold(name) && sim.guildNames.has(fold(name)))
        return sim.error(p, 'Ce nom de guilde existe déjà.')
      team.name = name
    }
    if (msg.gold !== undefined) {
      const gold = whole(msg.gold, 0, 1000000000)
      if (gold === null) return sim.error(p, 'Or de guilde invalide.')
      team.gold = gold
    }
    if (msg.renown !== undefined) {
      const renown = whole(msg.renown, 0, 100000)
      if (renown === null) return sim.error(p, 'Renommée invalide.')
      team.renown = renown
    }
    if (msg.donations !== undefined) {
      const donations = whole(msg.donations, 0, 1000000000)
      if (donations === null) return sim.error(p, 'Dons invalides.')
      team.donations = donations
    }
    if (msg.commissions !== undefined) {
      const commissions = whole(msg.commissions, 0, 1000000000)
      if (commissions === null) return sim.error(p, 'Commissions invalides.')
      team.commissions = commissions
    }
    if (msg.counts !== undefined) {
      const counts = countsOk(msg.counts)
      if (!counts) return sim.error(p, 'Contrats invalides.')
      team.counts = counts
    }
    if (msg.house !== undefined) {
      if (msg.house === null || msg.house === false) {
        if (team.homes.length) evictHouse(sim, current)
        team.homes = []
      } else {
        const home = homeOk(team, msg.house === true ? { stashes: 1, stash: {}, rooms: [] } : msg.house)
        if (!home) return sim.error(p, 'Maison de guilde invalide.')
        const previous = team.homes[0]
        team.homes = [home]
        if (previous && previous.rooms.some((r, i) => !home.rooms[i] || r.owner !== home.rooms[i].owner))
          evictHouse(sim, current)
      }
    }
    sim.guildNames.delete(fold(current.name))
    sim.guildNames.add(fold(team.name))
    Object.assign(current, team)
    persistGuilds(sim)
    notify(sim, p, team.name + ' a été modifiée.', 'Maître du jeu')
    publish(sim, p)
    return
  }
  if (action === 'guildLeader' || action === 'guildKick' || action === 'guildOfficer') {
    const team = findGuild(sim, msg.id)
    if (!team) return sim.error(p, 'Guilde introuvable.')
    if (typeof msg.target !== 'string' || !team.members.has(msg.target))
      return sim.error(p, 'Membre introuvable.')
    if (action === 'guildKick') {
      dropMember(sim, team, msg.target)
      persistGuilds(sim)
      notify(sim, p, 'Membre retiré de ' + team.name + '.', 'Maître du jeu')
      publish(sim, p)
      return
    }
    if (action === 'guildOfficer') {
      if (team.leader === msg.target) return sim.error(p, 'Le chef n’a pas besoin de ce rang.')
      if (team.officers.has(msg.target)) team.officers.delete(msg.target)
      else team.officers.add(msg.target)
      persistGuilds(sim)
      notify(sim, p, team.name + ' a été modifiée.', 'Maître du jeu')
      publish(sim, p)
      return
    }
    team.leader = msg.target
    team.officers.delete(msg.target)
    persistGuilds(sim)
    notify(
      sim,
      p,
      (team.names.get(msg.target)?.name || msg.target) + ' dirige ' + team.name + '.',
      'Maître du jeu',
    )
    publish(sim, p)
    return
  }
  if (action === 'guildDissolve') {
    const team = findGuild(sim, msg.id)
    if (!team) return sim.error(p, 'Guilde introuvable.')
    const name = team.name
    evictHouse(sim, team)
    for (const key of [...team.members]) dropMember(sim, team, key)
    persistGuilds(sim)
    notify(sim, p, name + ' a été dissoute.', 'Maître du jeu')
    publish(sim, p)
    return
  }
  sim.error(p, 'Action de maître du jeu inconnue.')
}
