import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import raid from '../config/raid.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import { items } from '../shared/items.js'
import { canWear, emptyGear } from '../shared/equipment.js'
import { blocked, height, limit } from '../shared/world.js'
import { maxLevel } from '../shared/rules.js'
import { classes, races, experience, applyStats, setLevel, resetPlayer } from './data.js'
import { newProfile } from './progression.js'

const fold = (value) =>
  String(value || '')
    .normalize('NFC')
    .trim()
    .toLowerCase()

const fileId = (value) => encodeURIComponent(fold(value)).replace(/%/g, '_')

export function saveKey(account, name) {
  return account ? 'account-' + fileId(account) : 'name-' + fileId(name)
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
  profile.gold = Number.isSafeInteger(saved.gold) && saved.gold >= 0 ? saved.gold : profile.gold
  profile.bag = restoreBag(saved.bag)
  profile.learned = Array.isArray(saved.learned)
    ? saved.learned.filter((id) => Number.isInteger(id) && id >= 0)
    : profile.learned
  if (Array.isArray(saved.quests) && saved.quests.length === profile.quests.length)
    profile.quests = saved.quests.map((n) => (Number.isInteger(n) ? n : 0))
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

export function readSave(dir, account, name) {
  let raw
  try {
    raw = readFileSync(savePath(dir, account, name), 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
  try {
    const data = JSON.parse(raw)
    if (!data || typeof data !== 'object') return false
    if (!Number.isInteger(data.race) || !races[data.race]) return false
    if (!Number.isInteger(data.job) || !classes[data.job]) return false
    if (typeof data.color !== 'string' || !/^#[0-9a-f]{6}$/i.test(data.color)) return false
    if (typeof data.name !== 'string' || !/^[\p{L}\p{N} _'’\-]{1,18}$/u.test(data.name)) return false
    return data
  } catch {
    return false
  }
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
    level: p.level,
    xp: p.xp,
    hp: p.hp,
    resource: p.resource,
    x: p.dungeon ? raid.dungeon.landing.x : p.x,
    z: p.dungeon ? raid.dungeon.landing.z : p.z,
    yaw: p.yaw,
    insideHouse: !!p.instance && !p.dungeon,
    profile: structuredClone(p.profile),
    savedAt: Date.now(),
  }
}

export function writeSave(dir, account, p) {
  mkdirSync(dir, { recursive: true })
  const file = savePath(dir, account, p.name)
  const tmp = file + '.tmp'
  writeFileSync(tmp, JSON.stringify(snapshot(p), null, 2))
  renameSync(tmp, file)
}
