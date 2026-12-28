import activityRules from '../config/activities.json' with { type: 'json' }
import { mkdirSync, readdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import raid from '../config/raid.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import { items } from '../shared/items.js'
import { canWear, emptyGear } from '../shared/equipment.js'
import monsters from '../config/monsters.json' with { type: 'json' }
import { relays, lairPoints } from '../shared/geography.js'
import { activities, blocked, height, limit } from '../shared/world.js'
import { mounts } from '../shared/mounts.js'
import { maxLevel } from '../shared/rules.js'
import { classes, races, experience, applyStats, setLevel, resetPlayer } from './data.js'
import { newProfile } from './progression.js'

const fold = (value) =>
  String(value || '')
    .normalize('NFC')
    .trim()
    .toLowerCase()

const fileId = (value) => encodeURIComponent(fold(value)).replace(/%/g, '_')

export function heroKey(name) {
  return 'name-' + fileId(name)
}

export function saveKey(account, name) {
  return account ? 'account-' + fileId(account) : heroKey(name)
}

export function savePath(dir, account, name) {
  return join(dir, saveKey(account, name) + '.json')
}

function count(value) {
  return Number.isSafeInteger(value) && value > 0 ? value : 0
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
    else bag[id] = (bag[id] || 0) + 1
  }
  return gear
}

function restoreProfile(saved, job) {
  const profile = newProfile()
  if (!saved || typeof saved !== 'object') return profile
  for (const { index, seconds, mode, steps } of activities) {
    const entry = saved.activities?.[index]
    if (!entry) continue
    if (count(entry.readyAt)) {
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
    if (seconds && !(count(until) > Date.now())) continue
    const state = { done }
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
  profile.gold = Number.isSafeInteger(saved.gold) && saved.gold >= 0 ? saved.gold : profile.gold
  profile.bag = restoreBag(saved.bag)
  profile.learned = Array.isArray(saved.learned)
    ? saved.learned.filter((id) => Number.isInteger(id) && id >= 0)
    : profile.learned
  if (mounts.some((m) => m.id === saved.favoriteMount)) profile.favoriteMount = saved.favoriteMount
  if (Array.isArray(saved.quests))
    profile.quests = profile.quests.map((n, i) => (Number.isInteger(saved.quests[i]) ? saved.quests[i] : n))
  if (saved.trades && typeof saved.trades === 'object')
    for (const key of Object.keys(profile.trades))
      if (Number.isSafeInteger(saved.trades[key]) && saved.trades[key] >= 0)
        profile.trades[key] = saved.trades[key]
  if (saved.skills && typeof saved.skills === 'object')
    for (const key of Object.keys(profile.skills))
      if (Array.isArray(saved.skills[key]))
        profile.skills[key] = saved.skills[key].filter((id) => Number.isInteger(id) && id >= 0)
  profile.gear = restoreGear(saved.gear, job, profile.bag)
  if (
    saved.consumable === null ||
    (typeof saved.consumable === 'string' && Object.hasOwn(items, saved.consumable))
  )
    profile.consumable = saved.consumable
  if (Array.isArray(saved.familiars))
    profile.familiars = saved.familiars.filter((key) => typeof key === 'string')
  if (typeof saved.familiar === 'string') profile.familiar = saved.familiar
  if (typeof saved.petName === 'string') profile.petName = saved.petName
  if (Array.isArray(saved.petLearned))
    profile.petLearned = saved.petLearned.filter((id) => Number.isInteger(id) && id >= 0)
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
    profile.fishing.last =
      saved.fishing.last && typeof saved.fishing.last === 'object' ? saved.fishing.last : null
    if (saved.fishing.records && typeof saved.fishing.records === 'object')
      for (const [id, entry] of Object.entries(saved.fishing.records)) {
        if (!entry || typeof entry !== 'object') continue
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
  const gold = Number.isSafeInteger(data.profile?.gold) && data.profile.gold >= 0 ? data.profile.gold : 25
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
  if (!Number.isInteger(data.race) || !races[data.race]) return false
  if (!Number.isInteger(data.job) || !classes[data.job]) return false
  if (typeof data.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(data.color)) return false
  if (typeof data.name !== 'string' || !heroName.test(data.name)) return false
  return data
}

function readJson(file) {
  let raw
  try {
    raw = readFileSync(file, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  try {
    const data = JSON.parse(raw)
    return data && typeof data === 'object' ? data : false
  } catch {
    return false
  }
}

function rosterOf(data) {
  if (data == null) return []
  if (data === false) return false
  if (data.version === 2 && Array.isArray(data.characters)) {
    const characters = []
    for (const entry of data.characters) {
      const parsed = parseCharacter(entry)
      if (!parsed) return false
      characters.push(parsed)
    }
    return characters
  }
  const legacy = parseCharacter(data)
  return legacy ? [legacy] : false
}

function writeJson(file, data) {
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(data, null, 2))
  renameSync(tmp, file)
}

export function readRoster(dir, account) {
  if (!account) return []
  return rosterOf(readJson(savePath(dir, account, '')))
}

export function readSave(dir, account, name) {
  if (account) {
    const roster = readRoster(dir, account)
    if (roster === false) return false
    if (!name) return roster[0] || null
    return roster.find((character) => fold(character.name) === fold(name)) || null
  }
  const data = readJson(savePath(dir, account, name))
  if (data == null || data === false) return data
  return parseCharacter(data)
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
  p.profile = restoreProfile(data.profile, data.job)
  const level = Number.isInteger(data.level) ? Math.min(maxLevel, Math.max(1, data.level)) : 1
  setLevel(p, level)
  const next = experience.thresholds[level - 1] ?? 0
  p.xp = next && Number.isFinite(data.xp) ? Math.min(next - 1, Math.max(0, Math.floor(data.xp))) : 0
  applyStats(p, false)
  if (!(data.hp > 0)) {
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
    if (Number.isFinite(data.yaw)) p.yaw = data.yaw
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
    profile: structuredClone(p.profile),
    savedAt: Date.now(),
  }
}

export function writeSave(dir, account, p) {
  mkdirSync(dir, { recursive: true })
  const file = savePath(dir, account, p.name)
  if (!account) {
    writeJson(file, snapshot(p))
    return
  }
  const roster = readRoster(dir, account)
  if (roster === false) throw Error('Sauvegarde illisible.')
  const next = snapshot(p)
  const index = roster.findIndex((character) => fold(character.name) === fold(p.name))
  if (index >= 0) roster[index] = next
  else roster.push(next)
  writeJson(file, { version: 2, characters: roster })
}
