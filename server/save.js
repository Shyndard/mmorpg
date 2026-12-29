import { validFile, readJson, writeJson, readLocalHero, recover, SaveQueue } from './storage.js'
import { limits } from './security.js'
import quests from '../config/quests.json' with { type: 'json' }
import familiars from '../config/familiars.json' with { type: 'json' }
import fishing from '../config/fishing.json' with { type: 'json' }
import { canLearnTrade } from '../shared/professions.js'
import activityRules from '../config/activities.json' with { type: 'json' }
import { mkdirSync, readdirSync, lstatSync, renameSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import raid from '../config/raid.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import { items } from '../shared/items.js'
import { canWear, emptyGear } from '../shared/equipment.js'
import monsters from '../config/monsters.json' with { type: 'json' }
import { relays, lairPoints } from '../shared/geography.js'
import { activities, blocked, height, limit } from '../shared/world.js'
import { mounts } from '../shared/mounts.js'
import { canLearn, maxLevel } from '../shared/rules.js'
import { server, classes, races, experience, applyStats, setLevel, resetPlayer } from './data.js'
import { newProfile } from './progression.js'

const fold = (value) =>
  String(value || '')
    .normalize('NFC')
    .trim()
    .toLowerCase()

const fileId = (value) => encodeURIComponent(fold(value)).replace(/_/g, '_5F').replace(/%/g, '_')

export function heroKey(name) {
  return 'name-' + fileId(name)
}

export function saveKey(account, name) {
  if (/^oidc-[a-f0-9]{64}$/.test(account)) return account
  return account ? 'account-' + fileId(account) : heroKey(name)
}

export function savePath(dir, account, name) {
  return join(dir, saveKey(account, name) + '.json')
}

function oidcSaveFile(account) {
  return /^oidc-[a-f0-9]{64}$/.test(account) ? account + '.json' : null
}

function legacyAccountFile(username) {
  return typeof username === 'string' && username ? 'account-' + fileId(username) + '.json' : null
}

export function migrateLegacyAccount(dir, username, account) {
  const dest = oidcSaveFile(account)
  const src = legacyAccountFile(username)
  if (!dest || !src || src === dest) return false
  if (dir instanceof SaveIndex) return dir.migrateLegacy(src, dest)
  if (!dir) return false
  const from = join(dir, src)
  const to = join(dir, dest)
  if (!existsSync(from) || existsSync(to)) return false
  renameSync(from, to)
  return true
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

function restoreGear(saved, job, bag) {
  const gear = emptyGear()
  if (!saved || typeof saved !== 'object') return gear
  for (const slot of Object.keys(gear)) {
    const id = saved[slot]
    if (typeof id !== 'string' || items[id]?.slot !== slot) continue
    if (canWear(job, id)) gear[slot] = id
    else if ((bag[id] || 0) < limits.maxBalance) bag[id] = (bag[id] || 0) + 1
  }
  return gear
}

function restoreProfile(saved, job, level) {
  const profile = newProfile()
  if (!saved || typeof saved !== 'object') return profile
  for (const { index, seconds, mode, steps } of activities) {
    const entry = saved.activities?.[index]
    if (!entry) continue
    if (Number.isSafeInteger(entry.readyAt) && entry.readyAt > 0) {
      profile.activities[index] = { readyAt: entry.readyAt }
      continue
    }
    const { done, until, kills } = entry
    if (
      !Array.isArray(done) ||
      !done.length ||
      done.length >= steps.length ||
      new Set(done).size !== done.length ||
      !done.every((slot, i) => Number.isInteger(slot) && steps[slot] && (mode === 'collect' || slot === i))
    )
      continue
    if (seconds && !(Number.isSafeInteger(until) && until > Date.now())) continue
    const state = { done: done.slice() }
    if (seconds) state.until = until
    if (mode === 'hunt') state.kills = Math.min(activityRules.kills, count(kills))
    profile.activities[index] = state
  }
  if (Array.isArray(saved.lairs))
    profile.lairs = lairPoints.flatMap((_, i) => (saved.lairs.includes(i) ? [i] : []))
  for (const [i] of monsters.entries()) {
    const entry = saved.hunt?.[i]
    if (count(entry?.count))
      profile.hunt[i] = { count: entry.count, best: Math.min(maxLevel, count(entry.best)) }
  }
  for (const [i] of profile.quests.entries()) {
    if (count(saved.repeats?.[i])) profile.repeats[i] = saved.repeats[i]
    if (Number.isSafeInteger(saved.repeatAt?.[i]) && saved.repeatAt[i] > 0)
      profile.repeatAt[i] = saved.repeatAt[i]
  }
  if (Array.isArray(saved.relays))
    profile.relays = relays.flatMap((_, i) => (!i || saved.relays.includes(i) ? [i] : []))
  profile.gold =
    Number.isSafeInteger(saved.gold) && saved.gold >= 0 && saved.gold <= limits.maxBalance
      ? saved.gold
      : profile.gold
  profile.bag = restoreBag(saved.bag)
  if (Array.isArray(saved.learned))
    for (const id of saved.learned) if (canLearn(level, profile.learned, id)) profile.learned.push(id)
  if (mounts.some((m) => m.id === saved.favoriteMount)) profile.favoriteMount = saved.favoriteMount
  if (Array.isArray(saved.quests))
    profile.quests = profile.quests.map((n, i) =>
      Number.isInteger(saved.quests[i]) && saved.quests[i] >= -1 && saved.quests[i] <= quests[i].count
        ? saved.quests[i]
        : n,
    )
  if (saved.trades && typeof saved.trades === 'object')
    for (const key of Object.keys(profile.trades))
      if (Number.isSafeInteger(saved.trades[key]) && saved.trades[key] >= 0)
        profile.trades[key] = count(saved.trades[key])
  if (saved.skills && typeof saved.skills === 'object')
    for (const key of Object.keys(profile.skills))
      if (Array.isArray(saved.skills[key]))
        for (const id of saved.skills[key]) if (canLearnTrade(profile, key, id)) profile.skills[key].push(id)
  profile.gear = restoreGear(saved.gear, job, profile.bag)
  if (
    saved.consumable === null ||
    (typeof saved.consumable === 'string' &&
      Object.hasOwn(items, saved.consumable) &&
      !items[saved.consumable].slot &&
      (items[saved.consumable].heal || items[saved.consumable].energy))
  )
    profile.consumable = saved.consumable
  if (Array.isArray(saved.familiars))
    for (const key of saved.familiars)
      if (typeof key === 'string' && Object.hasOwn(familiars.kinds, key) && !profile.familiars.includes(key))
        profile.familiars.push(key)
  if (profile.familiars.includes(saved.familiar)) profile.familiar = saved.familiar
  if (typeof saved.petName === 'string' && heroName.test(saved.petName)) profile.petName = saved.petName
  if (Array.isArray(saved.petLearned))
    for (const id of saved.petLearned) {
      const node = Number.isSafeInteger(id) && familiars.nodes[id]
      if (
        node &&
        level >= node.level &&
        !profile.petLearned.includes(id) &&
        (!node.requires || node.requires.some((n) => profile.petLearned.includes(n)))
      )
        profile.petLearned.push(id)
    }
  if (typeof saved.petOut === 'boolean') profile.petOut = saved.petOut
  if (saved.petTasks && typeof saved.petTasks === 'object')
    profile.petTasks = {
      attack: !!saved.petTasks.attack,
      gather: !!saved.petTasks.gather,
      guard: !!saved.petTasks.guard,
    }
  if (saved.fishing && typeof saved.fishing === 'object') {
    profile.fishing.total = count(saved.fishing.total)
    profile.fishing.useBait = !!saved.fishing.useBait
    const last = saved.fishing.last
    if (
      last &&
      typeof last.id === 'string' &&
      Object.hasOwn(fishing.species, last.id) &&
      count(last.cm) &&
      last.cm <= fishing.species[last.id].max
    )
      profile.fishing.last = {
        id: last.id,
        cm: last.cm,
        trophy: last.trophy === true,
        fresh: last.fresh === true,
        record: last.record === true,
      }
    if (saved.fishing.records && typeof saved.fishing.records === 'object')
      for (const [id, entry] of Object.entries(saved.fishing.records)) {
        if (!entry || typeof entry !== 'object' || !Object.hasOwn(fishing.species, id)) continue
        profile.fishing.records[id] = {
          count: count(entry.count),
          best: count(entry.best),
          trophies: count(entry.trophies),
        }
      }
  }
  return profile
}

export function characterSummary(data) {
  if (!data || data === false) return null
  const level = Number.isInteger(data.level) ? Math.min(maxLevel, Math.max(1, data.level)) : 1
  const gold =
    Number.isSafeInteger(data.profile?.gold) &&
    data.profile.gold >= 0 &&
    data.profile.gold <= limits.maxBalance
      ? data.profile.gold
      : 25
  return {
    name: data.name,
    race: data.race,
    job: data.job,
    color: data.color,
    level,
    gold,
  }
}

const heroName = /^[\p{L}\p{N} _'’\-]{1,18}$/u

function parseCharacter(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return false
  if (data.version !== undefined && data.version !== 1) return false
  if (data.version === 1 && !data.profile) return false
  if (
    data.profile !== undefined &&
    (!data.profile || typeof data.profile !== 'object' || Array.isArray(data.profile))
  )
    return false
  if (!Number.isInteger(data.race) || !races[data.race]) return false
  if (!Number.isInteger(data.job) || !classes[data.job]) return false
  if (typeof data.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(data.color)) return false
  if (
    typeof data.name !== 'string' ||
    data.name !== data.name.normalize('NFC').trim() ||
    !heroName.test(data.name)
  )
    return false
  return data
}

function rosterOf(data) {
  if (data == null) return []
  if (data === false) return false
  if (data.version === 2 && Array.isArray(data.characters)) {
    if (!data.characters.length || data.characters.length > server.maxCharacters) return false
    const characters = []
    for (const entry of data.characters) {
      const parsed = parseCharacter(entry)
      if (!parsed || characters.some((c) => heroKey(c.name) === heroKey(parsed.name))) return false
      characters.push(parsed)
    }
    return characters
  }
  const legacy = parseCharacter(data)
  return legacy ? [legacy] : false
}

export class SaveIndex {
  files = new Map()
  names = new Map()
  constructor(dir) {
    this.dir = dir
    recover(dir)
    this.writer = new SaveQueue(dir)
    let bytes = 0
    for (const file of readdirSync(dir)) {
      if (!/^(account|name|oidc)-.*\.json$/.test(file)) continue
      if (this.files.size >= limits.maxProfiles) throw Error('Save capacity exceeded')
      bytes += lstatSync(join(dir, file)).size
      if (bytes > limits.indexBytes) throw Error('Save index capacity exceeded')
      const data = readJson(join(dir, file))
      const roster = validFile(file) && rosterOf(data)
      if (!roster || !roster.length) {
        this.files.set(file, false)
        this.corrupt = true
        continue
      }
      for (const hero of roster) {
        const key = heroKey(hero.name)
        if (this.names.has(key)) throw Error('Duplicate saved hero')
        this.names.set(key, file)
      }
      this.files.set(file, data)
    }
  }
  file(account, name) {
    if (!account) {
      const existing = this.names.get(heroKey(name))
      if (existing?.startsWith('name-')) return existing
    }
    return saveKey(account, name) + '.json'
  }
  get(account, name) {
    return this.files.get(this.file(account, name)) ?? null
  }
  async refresh(name) {
    const file = this.file(null, name)
    const previous = this.files.get(file)
    if (!previous || this.writer.running || this.writer.failed) return
    const data = await readLocalHero(join(this.dir, file))
    if (previous === this.files.get(file) && parseCharacter(data) && fold(data.name) === fold(name))
      this.files.set(file, data)
  }
  reserve(account, name) {
    this.names.set(heroKey(name), this.file(account, name))
  }
  put(account, name, data) {
    const file = this.file(account, name)
    this.names.set(heroKey(name), file)
    this.files.set(file, data)
    this.writer.put(file, data)
  }
  migrateLegacy(src, dest) {
    if (!validFile(src) || !validFile(dest) || this.files.has(dest)) return false
    if (!this.files.has(src) || this.files.get(src) === false) return false
    const data = this.files.get(src)
    const pending = this.writer.pending.get(src)
    renameSync(join(this.dir, src), join(this.dir, dest))
    this.files.delete(src)
    this.files.set(dest, pending ?? data)
    if (pending) {
      this.writer.pending.delete(src)
      this.writer.pending.set(dest, pending)
    }
    for (const [key, file] of this.names) if (file === src) this.names.set(key, dest)
    return true
  }
}
function load(dir, account, name) {
  if (dir instanceof SaveIndex) return dir.get(account, name)
  return readJson(savePath(dir, account, name))
}
export function readRoster(dir, account) {
  if (!account) return []
  return rosterOf(load(dir, account, ''))
}

export function readSave(dir, account, name) {
  if (account) {
    const roster = readRoster(dir, account)
    if (roster === false) return false
    if (!name) return roster[0] || null
    return roster.find((character) => fold(character.name) === fold(name)) || null
  }
  const data = load(dir, account, name)
  if (data == null || data === false) return data
  return parseCharacter(data) && fold(data.name) === fold(name) ? data : false
}

export function listCharacters(dir, account, names = []) {
  if (account) {
    const roster = readRoster(dir, account)
    return roster === false ? false : roster.map(characterSummary)
  }
  const characters = []
  for (const name of names) {
    const saved = readSave(dir, null, name)
    if (saved === false) return false
    if (saved && !characters.some((character) => fold(character.name) === fold(saved.name)))
      characters.push(characterSummary(saved))
  }
  return characters
}

export function nameTaken(dir, name, account = null) {
  if (dir instanceof SaveIndex)
    return dir.corrupt || dir.names.has(heroKey(name)) || dir.names.size >= limits.maxProfiles
  const want = fold(name)
  let files
  try {
    files = readdirSync(dir)
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
  const own = account ? saveKey(account, '') + '.json' : ''
  for (const file of files) {
    if (!file.endsWith('.json') || file === 'guilds.json' || file === own) continue
    const roster = rosterOf(readJson(join(dir, file)))
    if (!roster) continue
    if (roster.some((character) => fold(character.name) === want)) return true
  }
  return false
}

export function applySave(p, data) {
  p.name = data.name
  p.race = data.race
  p.job = data.job
  p.color = data.color
  const level = Number.isInteger(data.level) ? Math.min(maxLevel, Math.max(1, data.level)) : 1
  p.profile = restoreProfile(data.profile, data.job, level)
  setLevel(p, level)
  const next = experience.thresholds[level - 1] ?? 0
  p.xp = next && Number.isSafeInteger(data.xp) ? Math.min(next - 1, Math.max(0, Math.floor(data.xp))) : 0
  applyStats(p, false)
  if (!Number.isFinite(data.hp) || !(data.hp > 0)) {
    resetPlayer(p)
    return
  }
  p.hp = Math.min(p.maxHp, Math.max(1, data.hp))
  p.resource = Math.min(p.maxResource, Math.max(0, Number.isFinite(data.resource) ? data.resource : 0))
  const point = data.insideHouse ? social.house.door : { x: data.x, z: data.z }
  if (
    Number.isFinite(point.x) &&
    Number.isFinite(point.z) &&
    Math.max(Math.abs(point.x), Math.abs(point.z)) < limit &&
    !blocked(point.x, point.z, 0.36, true)
  ) {
    p.x = point.x
    p.z = point.z
    p.y = height(point.x, point.z)
    if (Number.isFinite(data.yaw)) p.yaw = data.yaw % (2 * Math.PI)
  } else resetPlayer(p)
}

export function snapshot(p) {
  return {
    version: 1,
    name: p.name,
    race: p.race,
    job: p.job,
    color: p.color,
    ...(p.gm ? { gmCape: p.gmCape } : {}),
    level: p.level,
    xp: p.xp,
    hp: p.hp,
    resource: p.resource,
    x: p.dungeon ? (p.rift?.exit ?? raid.dungeon.landing).x : p.x,
    z: p.dungeon ? (p.rift?.exit ?? raid.dungeon.landing).z : p.z,
    yaw: p.yaw,
    insideHouse: !!p.instance && !p.dungeon,
    restrictions:p.restrictions,
    profile: structuredClone(p.profile),
    savedAt: Date.now(),
  }
}

export function writeSave(dir, account, p) {
  const indexed = dir instanceof SaveIndex
  if (!indexed) {
    mkdirSync(dir, { recursive: true })
    if (!lstatSync(dir).isDirectory()) throw Error('Invalid save directory')
  }
  const write = (data) =>
    indexed ? dir.put(account, p.name, data) : writeJson(savePath(dir, account, p.name), data)
  if (!account) {
    write(snapshot(p))
    return
  }
  const roster = readRoster(dir, account)
  if (roster === false) throw Error('Sauvegarde illisible.')
  const next = snapshot(p)
  const index = roster.findIndex((character) => fold(character.name) === fold(p.name))
  if (index >= 0) roster[index] = next
  else roster.push(next)
  write({ version: 2, characters: roster })
}
