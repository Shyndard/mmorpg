import { sequenced } from '../shared/transactions.js'
import { server, races, classes } from './data.js'
import { items, economy } from '../shared/items.js'
import { equipment } from '../shared/equipment.js'
import { professions } from '../shared/professions.js'
import { west, topEdge as north, east } from '../shared/plelan-bounds.js'
import { limit } from '../shared/world.js'
import { maxLevel } from '../shared/rules.js'
import fishing from '../config/fishing.json' with { type: 'json' }
import { limits } from './security.js'

const plain = (v) => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype
const bool = (v) => typeof v === 'boolean'
const str = (max) => (v) => typeof v === 'string' && v.length <= max && v.isWellFormed()
const int =
  (max, min = 0) =>
  (v) =>
    Number.isSafeInteger(v) && v >= min && v <= max
const number = (max) => (v) => Number.isFinite(v) && Math.abs(v) <= max
const nullable = (test) => (v) => v === null || test(v)
const index = int(65535),
  serial = int(Number.MAX_SAFE_INTEGER),
  key = str(64),
  target = nullable(str(240))
const positive = int(limits.maxBalance, 1),
  price = int(economy.maxPrice, 1),
  quantity = int(economy.maxQuantity, 1)
const text = str(server.chatLength),
  name = str(48),
  color = (v) => typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)
const list = (test) => (v) =>
  Array.isArray(v) && v.length <= 256 && Object.keys(v).length === v.length && v.every(test)
const fields =
  (shape, ...required) =>
  (v) => {
    if (!plain(v)) return false
    for (const k in v) if (!Object.hasOwn(shape, k) || !Object.hasOwn(v, k) || !shape[k](v[k])) return false
    for (const k of required) if (!Object.hasOwn(v, k)) return false
    return true
  }
const dict = (model, test) => fields(Object.fromEntries(Object.keys(model).map((k) => [k, test])))
const bag = dict(items, int(9999)),
  gold = int(1e9),
  outdoorZ = (v) => Number.isFinite(v) && v >= north && v <= limit,
  outdoorX = (v) => Number.isFinite(v) && v >= west && v <= east
const room = fields({ owner: target, chest: bool, bag })
const house = fields({ rooms: list(room), stash: bag, stashes: index })
const records = dict(fishing.species, fields({ count: serial, best: serial, trophies: serial }))
const edit = {
  target: key,
  level: int(maxLevel, 1),
  gold,
  hp: gold,
  resource: gold,
  xp: gold,
  job: int(classes.length - 1),
  race: int(races.length - 1),
  color,
  x: outdoorX,
  z: outdoorZ,
  learned: list(index),
  trades: dict(professions.trades, gold),
  skills: dict(professions.nodes, list(index)),
  bag,
  gear: dict(Object.fromEntries(equipment.slots.map((k) => [k, true])), nullable(key)),
  consumable: nullable(key),
  quests: list(int(1e6, -1)),
  familiars: list(key),
  familiar: key,
  petName: name,
  petOut: bool,
  petLearned: list(index),
  petTasks: fields({ attack: bool, gather: bool, guard: bool }),
  fishing: fields({ total: gold, useBait: bool, records }),
}

// Compile once. Only JSON.parse output reaches this boundary. No recursive
// traversal of unknown data, including nested administrative patches.
const schemas = new Map()
function register(op, actions, group, shape = {}, required = []) {
  let table = schemas.get(op)
  if (!table) schemas.set(op, (table = new Map()))
  for (const action of actions.split(' ')) {
    const check = fields(
      {
        op: key,
        ...(sequenced(op)
          ? {
              tx: int(Number.MAX_SAFE_INTEGER, 1),
              epoch: (v) =>
                typeof v === 'string' &&
                /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v),
            }
          : {}),
        ...(action ? { action: key } : {}),
        ...(op === 'action' ? { target } : {}),
        ...(op === 'social' ? { kind: (k) => k === 'party' || k === 'guild' } : {}),
        ...shape,
      },
      ...required,
    )
    table.set(action, { group, check })
  }
}
const axis = number(1.000001)
register(
  'move',
  '',
  'move',
  { x: axis, z: axis, yaw: number(1e6), seq: serial, jump: bool, rise: bool, sink: bool, strafe: bool },
  ['x', 'z', 'yaw'],
)
register(
  'join',
  '',
  'join',
  {
    name,
    race: int(races.length - 1),
    job: int(classes.length - 1),
    color,
    kind: (v) => v === 'player',
    transactions: bool,
    delta: bool,
    stream: int(2, 1),
  },
  ['name', 'race', 'job', 'color'],
)
register('ping', '', 'ping', { t: (v) => Number.isFinite(v) && v >= 0 && v <= Number.MAX_SAFE_INTEGER }, [
  't',
])
register('chat', '', 'chat', { text }, ['text'])
register('auto', '', 'skill', { target, pvp: bool })
register('skill', '', 'skill', { skill: index, target, pvp: bool }, ['skill'])
register('respawn', '', 'action')
register('dungeon', '', 'action')
for (const op of ['mount', 'favoriteMount']) register(op, '', 'action', { index: nullable(index) }, ['index'])
register('chop', '', 'harvest', { id: serial, round: index, code: key }, ['id', 'round'])
register('cancelCut', '', 'harvest', { id: serial }, ['id'])
register('action', 'activity', 'harvest', { index, slot: index }, ['index', 'slot'])
register('action', 'list', 'market', { item: key, quantity, price }, ['item', 'quantity', 'price'])
register(
  'action',
  'cancel purchase',
  'market',
  { id: (v) => typeof v === 'string' && /^l[0-9]{1,16}$/.test(v) && serial(Number(v.slice(1))) },
  ['id'],
)
register('action', 'buy sell', 'market', { item: key }, ['item'])
register('action', 'craft forge', 'craft', { item: key, quantity }, ['item'])
register('action', 'equip eat scale salvage', 'action', { item: key }, ['item'])
register('action', 'bind', 'action', { item: nullable(key) }, ['item'])
register('action', 'unequip', 'action', { slot: key }, ['slot'])
register('action', 'learnPet learn claim travel', 'action', { index }, ['index'])
register('action', 'learnTrade', 'action', { index, trade: key }, ['index', 'trade'])
register('action', 'rename', 'action', { name }, ['name'])
register('action', 'summon', 'action', { key })
register('action', 'petTask', 'action', { task: key, on: bool }, ['task', 'on'])
register('action', 'bait', 'action', { on: bool }, ['on'])
register('action', 'dismiss revivePet reset use', 'action')
register('social', 'create', 'social', { name }, ['kind'])
register('social', 'claim', 'social', { index }, ['kind', 'index'])
register('social', 'leave', 'social', {}, ['kind'])
register('social', 'invite accept decline transfer promote demote kick', 'social', { target }, [
  'kind',
  'target',
])
register('house', 'buy', 'social', { index, upgrade: key, room: index }, ['upgrade'])
register('house', 'assign', 'social', { index, room: index, target }, ['room', 'target'])
register('house', 'donate', 'social', { quantity: positive }, ['quantity'])
register('house', 'enter exit', 'social', { index })
register('house', 'visit', 'social', { index, room: nullable(index) })
register(
  'house',
  'deposit withdraw depositStash withdrawStash',
  'social',
  { index, room: nullable(index), item: key, quantity: positive },
  ['item'],
)
register('gm', 'inspect', 'gm', {
  view: key,
  request: serial,
  id: (v) => key(v) || serial(v),
  query: key,
  filter: key,
  sort: key,
  page: positive,
})
register('gm', 'moderate', 'gm', { id: key, decision: key, reason: key }, ['id', 'decision', 'reason'])
register('gm', 'editPlayer', 'gm', edit, ['target'])
register(
  'gm',
  'guildEdit',
  'gm',
  {
    id: serial,
    name,
    gold,
    renown: gold,
    donations: gold,
    commissions: gold,
    counts: list(int(1e6, -1)),
    house: (v) => v === null || bool(v) || house(v),
  },
  ['id'],
)
register('gm', 'guildLeader guildOfficer guildKick', 'gm', { id: serial, target }, ['id', 'target'])
register('gm', 'guildDissolve', 'gm', { id: serial }, ['id'])
register('gm', 'healAll levelAll', 'mass')
register('gm', 'zone', 'gm', { world: key }, ['world'])
register('gm', 'morph', 'gm', { cape: bool }, ['cape'])
register('gm', 'time', 'gm', { hour: number(24) }, ['hour'])
register('gm', 'message', 'gm', { text, target }, ['text', 'target'])
register('gm', 'announce', 'gm', { text }, ['text'])
register('gm', 'teleport', 'gm', { place: index, x: outdoorX, z: outdoorZ })
register('gm', 'spawn', 'gm', { type: index }, ['type'])
register('gm', 'god banish', 'gm', { target })
register('gm', 'kick heal bring goto', 'gm', { target }, ['target'])
register('gm', 'hidden unseen haste smite frost grace noclip revive', 'gm')

export function packetGroup(msg) {
  if (!plain(msg) || typeof msg.op !== 'string') return null
  const schema = schemas.get(msg.op)?.get(msg.action === undefined ? '' : msg.action)
  return schema?.check(msg) ? schema.group : null
}
