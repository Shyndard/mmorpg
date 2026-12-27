import { element, button } from './ui.js'
import { $ } from './hud.js'
import { maxLevel } from '../shared/rules.js'
import { places } from '../shared/world.js'
import monsters from '../config/monsters.json' with { type: 'json' }
import skills from '../config/skills.json' with { type: 'json' }
import talents from '../config/talents.json' with { type: 'json' }
import quests from '../config/quests.json' with { type: 'json' }
import familiars from '../config/familiars.json' with { type: 'json' }
import fishing from '../config/fishing.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import classes from '../config/classes.json' with { type: 'json' }
import races from '../config/races.json' with { type: 'json' }
import { professions, tradeRank } from '../shared/professions.js'
import { items } from '../shared/items.js'
import { equipment, canWear } from '../shared/equipment.js'

const tabs = { world: 'Monde', players: 'Joueurs', guilds: 'Guildes', stats: 'Stats' }
const playerSheets = {
  sheet: 'Fiche',
  bag: 'Sac',
  gear: 'Équipement',
  quests: 'Quêtes',
  talents: 'Talents',
  trades: 'Métiers',
  pet: 'Familier',
  fish: 'Pêche',
}
const guildSheets = { sheet: 'Fiche', members: 'Membres', contracts: 'Contrats', house: 'Maison' }
const palette = {
  Carmin: '#c02b3f',
  Saphir: '#306ad0',
  Émeraude: '#18a086',
  Améthyste: '#8553c6',
  Ambre: '#e68c2c',
  Ivoire: '#e6dfc7',
  Ardoise: '#42516a',
}
const catalog = Object.entries(items)
  .map(([id, spec]) => ({ id, name: spec.name }))
  .sort((a, b) => a.name.localeCompare(b.name, 'fr'))

let app
let state = { hour: 12, players: [], guilds: [], server: null, instance: null }
let tab = 'world'
let playerId = ''
let guildId = 0
let playerSheet = 'sheet'
let guildSheet = 'sheet'
let query = ''
let dirty = false
let refresh = 0

function talentName(job, node) {
  if (node.skill !== undefined) return skills[job][node.skill].name
  return talents.passives[job][node.passive].name
}

function selectedPlayer() {
  return state.players.find((hero) => hero.id === playerId) || state.players[0] || null
}

function selectedGuild() {
  return state.guilds.find((team) => team.id === guildId) || state.guilds[0] || null
}

function filterList(root) {
  const needle = query.trim().toLowerCase()
  for (const item of root.querySelectorAll('.gmList button'))
    item.hidden = !!needle && !item.textContent.toLowerCase().includes(needle)
}

function markDirty() {
  dirty = true
}

function field(parent, label, value, attrs = {}) {
  const wrap = element(parent, 'label', '', 'gmField')
  element(wrap, 'span', label)
  const input = document.createElement('input')
  Object.assign(input, { type: attrs.type || 'number', value, ...attrs })
  wrap.append(input)
  input.addEventListener('input', markDirty)
  return input
}

function select(parent, label, value, options) {
  const wrap = element(parent, 'label', '', 'gmField')
  element(wrap, 'span', label)
  const input = document.createElement('select')
  for (const [id, name] of options) input.add(new Option(name, String(id)))
  input.value = String(value ?? '')
  wrap.append(input)
  input.addEventListener('change', markDirty)
  return input
}

function check(parent, label, on, attrs = {}) {
  const wrap = element(parent, 'label', '', 'gmCheck')
  const box = document.createElement('input')
  box.type = 'checkbox'
  box.checked = !!on
  Object.assign(box, attrs)
  wrap.append(box, document.createTextNode(label))
  box.addEventListener('change', markDirty)
  return box
}

function card(parent, title) {
  const box = element(parent, 'div', '', 'gmCard')
  element(box, 'h3', title)
  return box
}

function stopRefresh() {
  if (!refresh) return
  clearInterval(refresh)
  refresh = 0
}

function startRefresh() {
  stopRefresh()
  if (tab !== 'stats' || $('gm').hidden) return
  refresh = setInterval(() => {
    if ($('gm').hidden || tab !== 'stats') return stopRefresh()
    app.gmAction({ action: 'inspect' })
  }, 2000)
}

function bytes(value) {
  if (!Number.isFinite(value) || value < 0) return '—'
  const units = ['o', 'Ko', 'Mo', 'Go', 'To']
  let amount = value
  let unit = 0
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024
    unit++
  }
  const digits = unit === 0 ? 0 : amount >= 10 ? 1 : 2
  return amount.toFixed(digits) + ' ' + units[unit]
}

function duration(seconds) {
  const total = Math.max(0, Math.floor(seconds || 0))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (hours) return hours + ' h ' + minutes + ' min'
  if (minutes) return minutes + ' min ' + (total % 60) + ' s'
  return total + ' s'
}

function ratio(used, total) {
  if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return '—'
  return Math.round((used / total) * 1000) / 10 + ' %'
}

function statGrid(parent, rows, wide = false) {
  const grid = element(parent, 'div', '', wide ? 'gmStats gmStatsWide' : 'gmStats')
  for (const [label, value] of rows) {
    const cell = element(grid, 'div', '', 'gmStat')
    element(cell, 'span', label)
    element(cell, 'b', String(value))
  }
  return grid
}

function heroState(hero) {
  const flags = []
  if (hero.dead) flags.push('À terre')
  if (hero.gm) flags.push('Maître du jeu')
  if (hero.god) flags.push('Invincible')
  if (hero.noclip) flags.push('No clip')
  if (hero.dungeon) flags.push('Donjon')
  else if (hero.instance) flags.push('Maison')
  return flags.join(' · ') || 'En jeu'
}

function subnav(parent, sheets, current, pick) {
  const nav = element(parent, 'div', '', 'gmNav')
  for (const [key, name] of Object.entries(sheets)) {
    const item = button(nav, name, () => {
      pick(key)
      dirty = false
      render()
    })
    item.setAttribute('aria-pressed', String(current === key))
  }
  return nav
}

function bagEditor(parent, bag) {
  const list = element(parent, 'div', '', 'gmBag')
  const rows = new Map()
  const draw = () => {
    list.replaceChildren()
    const ids = [...rows.keys()].sort((a, b) => items[a].name.localeCompare(items[b].name, 'fr'))
    if (!ids.length) element(list, 'p', 'Sac vide.', 'guide')
    for (const id of ids) {
      const line = element(list, 'div', '', 'gmBagRow')
      element(line, 'span', items[id].name)
      const qty = document.createElement('input')
      Object.assign(qty, { type: 'number', min: 0, max: 9999, step: 1, value: rows.get(id) })
      qty.addEventListener('input', () => {
        rows.set(id, Number(qty.value) || 0)
        markDirty()
      })
      line.append(qty)
      button(line, 'Retirer', () => {
        rows.delete(id)
        markDirty()
        draw()
      }).type = 'button'
      list.append(line)
    }
  }
  for (const [id, quantity] of Object.entries(bag || {})) if (quantity) rows.set(id, quantity)
  draw()
  const add = element(parent, 'div', '', 'gmTools')
  const pick = document.createElement('select')
  pick.ariaLabel = 'Objet'
  for (const item of catalog) pick.add(new Option(item.name, item.id))
  const amount = document.createElement('input')
  Object.assign(amount, { type: 'number', min: 1, max: 9999, step: 1, value: 1, ariaLabel: 'Quantité' })
  add.append(pick, amount)
  button(add, 'Ajouter', () => {
    rows.set(pick.value, Math.min(9999, (rows.get(pick.value) || 0) + (Number(amount.value) || 1)))
    markDirty()
    draw()
  }).type = 'button'
  return () => Object.fromEntries([...rows].filter(([, quantity]) => quantity > 0))
}

function worldTab(body) {
  const grid = element(body, 'div', '', 'gmWorld')
  const announceCard = card(grid, 'Annonce')
  const announce = element(announceCard, 'form', '', 'gmRow')
  const text = document.createElement('input')
  Object.assign(text, { maxLength: 180, placeholder: 'Annonce à tout le serveur', required: true })
  announce.append(text)
  const send = element(announce, 'button', 'Annoncer')
  send.type = 'submit'
  announce.onsubmit = (event) => {
    event.preventDefault()
    app.gmAction({ action: 'announce', text: text.value })
    text.value = ''
  }
  const hourCard = card(grid, 'Heure')
  const hourRow = element(hourCard, 'div', '', 'gmTools')
  const hour = field(hourRow, 'Heure du monde', Math.floor(state.hour ?? 12), {
    min: 0,
    max: 24,
    step: 1,
    ariaLabel: 'Heure du monde',
  })
  button(hourRow, 'Régler', () => {
    dirty = false
    app.gmAction({ action: 'time', hour: Number(hour.value) })
  })
  const spawnCard = card(grid, 'Créature')
  const spawnRow = element(spawnCard, 'div', '', 'gmTools')
  const spawn = document.createElement('select')
  spawn.ariaLabel = 'Créature'
  monsters.forEach((mob, type) => spawn.add(new Option(mob.name, String(type))))
  spawnRow.append(spawn)
  button(spawnRow, 'Faire apparaître', () => app.gmAction({ action: 'spawn', type: Number(spawn.value) }))
  const destCard = card(grid, 'Téléportation')
  const destRow = element(destCard, 'div', '', 'gmTools')
  const dest = document.createElement('select')
  dest.ariaLabel = 'Destination'
  places.forEach((place, index) => dest.add(new Option(place.short || place.name, String(index))))
  destRow.append(dest)
  button(destRow, 'Téléporter', () => app.gmAction({ action: 'teleport', place: Number(dest.value) }))
  const coord = element(destCard, 'div', '', 'gmTools')
  const x = field(coord, 'X', 0, { step: 0.1, ariaLabel: 'Coordonnée X' })
  const z = field(coord, 'Z', 10, { step: 0.1, ariaLabel: 'Coordonnée Z' })
  button(coord, 'Aller aux coordonnées', () =>
    app.gmAction({ action: 'teleport', x: Number(x.value), z: Number(z.value) }),
  )
  const actions = card(grid, 'Serveur')
  const row = element(actions, 'div', '', 'gmActions')
  button(row, 'Soigner tous', () => app.gmAction({ action: 'healAll' }))
  button(row, 'Niveau max', () => app.gmAction({ action: 'levelAll' }))
  button(row, 'Invincibilité', () => app.gmAction({ action: 'god' }))
  button(row, 'No clip', () => app.gmAction({ action: 'noclip' }))
  button(row, 'Fort-Givre', () => app.gmAction({ action: 'revive' }))
}

function playerSheetForm(form, hero) {
  const identity = element(form, 'div', '', 'gmGrid')
  const race = select(
    identity,
    'Race',
    hero.race,
    races.map((entry, index) => [index, entry.name]),
  )
  const job = select(
    identity,
    'Classe',
    hero.job,
    classes.map((entry, index) => [index, entry.name]),
  )
  const colors = Object.entries(palette)
  if (hero.color && !colors.some(([, value]) => value === hero.color)) colors.push(['Actuelle', hero.color])
  const color = select(
    identity,
    'Couleur',
    hero.color,
    colors.map(([name, value]) => [value, name]),
  )
  const x = field(identity, 'X', hero.x, { step: 0.1 })
  const z = field(identity, 'Z', hero.z, { step: 0.1 })
  const progress = element(form, 'div', '', 'gmGrid')
  const level = field(progress, 'Niveau', hero.level, { min: 1, max: maxLevel, step: 1 })
  const xp = field(progress, 'Expérience', hero.xp, { min: 0, max: Math.max(0, hero.nextXp - 1), step: 1 })
  const gold = field(progress, 'Or', hero.gold, { min: 0, step: 1 })
  const hp = field(progress, 'Vie', hero.hp, { min: 0, max: hero.maxHp, step: 1 })
  const resource = field(progress, hero.resourceName, hero.resource, {
    min: 0,
    max: hero.maxResource,
    step: 1,
  })
  const stats = element(form, 'div', '', 'gmStats')
  const shown = [
    ['Vie max', hero.maxHp],
    ['Dégâts', hero.damage],
    ['Armure', Math.round((hero.armor || 0) * 100) + ' %'],
    ['Critique', Math.round((hero.crit || 0) * 100) + ' %'],
    ['Soins', Math.round((hero.healPower || 0) * 100) / 100],
    ['Position', hero.instance ? 'Maison' : hero.x + ' · ' + hero.z],
  ]
  for (const [label, value] of shown) {
    const cell = element(stats, 'div', '', 'gmStat')
    element(cell, 'span', label)
    element(cell, 'b', String(value))
  }
  element(
    form,
    'p',
    'Les dégâts, l’armure et les maxima suivent la classe, le niveau et l’équipement.',
    'guide',
  )
  return () => ({
    race: Number(race.value),
    job: Number(job.value),
    color: color.value,
    x: Number(x.value),
    z: Number(z.value),
    level: Number(level.value),
    xp: Number(xp.value),
    gold: Number(gold.value),
    hp: Number(hp.value),
    resource: Number(resource.value),
  })
}

function playerBagForm(form, hero) {
  return bagEditor(form, hero.bag)
}

function playerGearForm(form, hero) {
  const grid = element(form, 'div', '', 'gmGrid')
  const gear = {}
  for (const slot of equipment.slots) {
    const options = [['', 'Vide']]
    for (const item of catalog)
      if (items[item.id].slot === slot && canWear(hero.job, item.id)) options.push([item.id, item.name])
    gear[slot] = select(grid, equipment.slotNames[slot], hero.gear?.[slot] || '', options)
  }
  const foods = [['', 'Aucun']]
  for (const item of catalog)
    if (!items[item.id].slot && (items[item.id].heal || items[item.id].energy))
      foods.push([item.id, item.name])
  const consumable = select(grid, 'Consommable', hero.consumable || '', foods)
  return () => ({
    gear: Object.fromEntries(equipment.slots.map((slot) => [slot, gear[slot].value || null])),
    consumable: consumable.value || null,
  })
}

function playerQuestForm(form, hero) {
  const list = element(form, 'div', '', 'gmQuests')
  const rows = quests.map((quest, index) => {
    const line = element(list, 'div', '', 'gmQuest')
    element(line, 'span', quest.name)
    const progress = document.createElement('input')
    const done = hero.quests[index] === -1
    Object.assign(progress, {
      type: 'number',
      min: 0,
      max: quest.count,
      step: 1,
      value: done ? quest.count : hero.quests[index] || 0,
    })
    progress.addEventListener('input', markDirty)
    const claimed = document.createElement('input')
    claimed.type = 'checkbox'
    claimed.checked = done
    claimed.addEventListener('change', markDirty)
    const label = element(line, 'label', '', 'gmCheck')
    label.append(claimed, document.createTextNode('Récompense'))
    line.append(progress, label)
    return { progress, claimed, count: quest.count }
  })
  return () =>
    rows.map((row) =>
      row.claimed.checked ? -1 : Math.max(0, Math.min(row.count, Number(row.progress.value) || 0)),
    )
}

function playerTalentForm(form, hero) {
  const learned = new Set(hero.learned)
  const tree = element(form, 'div', '', 'gmTalents')
  talents.nodes.forEach((node, index) => {
    const box = check(tree, talentName(hero.job, node), learned.has(index))
    box.disabled = hero.level < node.level
    box.dataset.talent = String(index)
  })
  return () => [...tree.querySelectorAll('input:checked')].map((box) => Number(box.dataset.talent))
}

function playerTradeForm(form, hero) {
  const trades = {}
  const skillsByTrade = {}
  for (const [key, trade] of Object.entries(professions.trades)) {
    const block = element(form, 'div', '', 'gmCard')
    element(block, 'h3', trade.name + ' · rang ' + tradeRank(hero.trades[key] || 0))
    trades[key] = field(block, 'Expérience', hero.trades[key] || 0, { min: 0, step: 1 })
    const tree = element(block, 'div', '', 'gmTalents')
    const known = new Set(hero.skills?.[key] || [])
    skillsByTrade[key] = professions.nodes[key].map((node) => {
      const box = check(tree, node.name, known.has(node.id))
      box.dataset.skill = String(node.id)
      return box
    })
  }
  return () => ({
    trades: Object.fromEntries(Object.entries(trades).map(([key, input]) => [key, Number(input.value)])),
    skills: Object.fromEntries(
      Object.entries(skillsByTrade).map(([key, boxes]) => [
        key,
        boxes.filter((box) => box.checked).map((box) => Number(box.dataset.skill)),
      ]),
    ),
  })
}

function playerPetForm(form, hero) {
  const owned = {}
  const grid = element(form, 'div', '', 'gmGrid')
  const name = field(grid, 'Nom', hero.petName || 'Boule', { type: 'text', maxLength: 18 })
  const kinds = Object.entries(familiars.kinds).map(([key, kind]) => [key, kind.name])
  const familiar = select(grid, 'Familier actif', hero.familiar, kinds)
  const out = check(form, 'Familier invoqué', hero.petOut !== false)
  const list = element(form, 'div', '', 'gmTalents')
  for (const [key, kind] of Object.entries(familiars.kinds))
    owned[key] = check(list, kind.name, hero.familiars?.includes(key) || key === familiars.base)
  const tasks = element(form, 'div', '', 'gmTalents')
  const attack = check(tasks, 'Attaque', hero.petTasks?.attack)
  const gather = check(tasks, 'Récolte', hero.petTasks?.gather)
  const guard = check(tasks, 'Garde', hero.petTasks?.guard)
  const learned = new Set(hero.petLearned || [])
  const tree = element(form, 'div', '', 'gmTalents')
  familiars.nodes.forEach((node, index) => {
    const box = check(tree, node.name, learned.has(index))
    box.dataset.pet = String(index)
  })
  return () => ({
    petName: name.value,
    familiar: familiar.value,
    petOut: out.checked,
    familiars: Object.entries(owned)
      .filter(([, box]) => box.checked)
      .map(([key]) => key),
    petTasks: { attack: attack.checked, gather: gather.checked, guard: guard.checked },
    petLearned: [...tree.querySelectorAll('input:checked')].map((box) => Number(box.dataset.pet)),
  })
}

function playerFishForm(form, hero) {
  const block = element(form, 'div', '', 'gmFishBlock')
  const grid = element(block, 'div', '', 'gmGrid')
  const total = field(grid, 'Prises', hero.fishing?.total || 0, { min: 0, step: 1 })
  const bait = check(block, 'Utiliser les appâts', hero.fishing?.useBait)
  const list = element(form, 'div', '', 'gmFish')
  const head = element(list, 'div', '', 'gmFishRow gmFishHead')
  element(head, 'span', 'Espèce')
  element(head, 'span', 'Prises')
  element(head, 'span', 'Record')
  element(head, 'span', 'Trophées')
  const rows = {}
  for (const [id, spec] of Object.entries(fishing.species)) {
    const record = hero.fishing?.records?.[id] || { count: 0, best: 0, trophies: 0 }
    const line = element(list, 'div', '', 'gmFishRow')
    element(line, 'span', spec.name)
    const count = document.createElement('input')
    const best = document.createElement('input')
    const trophies = document.createElement('input')
    for (const input of [count, best, trophies]) {
      Object.assign(input, { type: 'number', min: 0, step: 1 })
      input.addEventListener('input', markDirty)
    }
    count.value = record.count
    best.value = record.best
    trophies.value = record.trophies
    count.ariaLabel = spec.name + ' prises'
    best.ariaLabel = spec.name + ' record'
    trophies.ariaLabel = spec.name + ' trophées'
    line.append(count, best, trophies)
    rows[id] = { count, best, trophies }
  }
  return () => ({
    fishing: {
      total: Number(total.value) || 0,
      useBait: bait.checked,
      records: Object.fromEntries(
        Object.entries(rows).map(([id, row]) => [
          id,
          {
            count: Number(row.count.value) || 0,
            best: Number(row.best.value) || 0,
            trophies: Number(row.trophies.value) || 0,
          },
        ]),
      ),
    },
  })
}

function playersTab(body) {
  const hero = selectedPlayer()
  if (hero) playerId = hero.id
  const split = element(body, 'div', '', 'gmSplit')
  const side = element(split, 'div', '', 'gmSide')
  const search = document.createElement('input')
  search.id = 'gmSearch'
  search.placeholder = 'Rechercher'
  search.value = query
  search.addEventListener('input', () => {
    query = search.value
    if (dirty) filterList(side)
    else {
      render()
      $('gmSearch')?.focus()
    }
  })
  side.append(search)
  const list = element(side, 'div', '', 'gmList')
  for (const peer of state.players) {
    const item = button(list, peer.name + ' · ' + peer.level + (peer.zone ? ' · ' + peer.zone : ''), () => {
      playerId = peer.id
      dirty = false
      render()
    })
    item.setAttribute('aria-pressed', String(peer.id === playerId))
  }
  filterList(side)
  if (!hero) {
    element(split, 'p', 'Aucun joueur connecté.', 'guide')
    return
  }
  const form = element(split, 'form', '', 'gmEdit')
  element(
    form,
    'p',
    hero.name +
      ' · ' +
      classes[hero.job].name +
      (hero.guild ? ' · ' + hero.guild : '') +
      (hero.god ? ' · Invincible' : '') +
      (hero.noclip ? ' · No clip' : ''),
    'gmTitle',
  )
  const actions = element(form, 'div', '', 'gmActions')
  button(actions, 'Soigner', () => app.gmAction({ action: 'heal', target: hero.id }))
  button(actions, 'Invincibilité', () => app.gmAction({ action: 'god', target: hero.id }))
  if (hero.id !== app.self?.id) {
    button(actions, 'Aller', () => app.gmAction({ action: 'goto', target: hero.id }))
    button(actions, 'Amener', () => app.gmAction({ action: 'bring', target: hero.id }))
    button(actions, 'Exclure', () => app.gmAction({ action: 'kick', target: hero.id }))
  }
  subnav(form, playerSheets, playerSheet, (key) => {
    playerSheet = key
  })
  const sheet = element(form, 'div', '', 'gmSheet')
  let collect = () => ({})
  if (playerSheet === 'bag') {
    const read = playerBagForm(sheet, hero)
    collect = () => ({ bag: read() })
  } else if (playerSheet === 'gear') {
    const read = playerGearForm(sheet, hero)
    collect = read
  } else if (playerSheet === 'quests') {
    const read = playerQuestForm(sheet, hero)
    collect = () => ({ quests: read() })
  } else if (playerSheet === 'talents') {
    const read = playerTalentForm(sheet, hero)
    collect = () => ({ learned: read() })
  } else if (playerSheet === 'trades') collect = playerTradeForm(sheet, hero)
  else if (playerSheet === 'pet') collect = playerPetForm(sheet, hero)
  else if (playerSheet === 'fish') collect = playerFishForm(sheet, hero)
  else collect = playerSheetForm(sheet, hero)
  const foot = element(form, 'div', '', 'gmFoot')
  const apply = element(foot, 'button', 'Appliquer')
  apply.type = 'submit'
  button(foot, 'Recharger', () => {
    dirty = false
    app.gmAction({ action: 'inspect' })
  })
  form.onsubmit = (event) => {
    event.preventDefault()
    dirty = false
    app.gmAction({ action: 'editPlayer', target: hero.id, ...collect() })
  }
}

function guildSheetForm(form, team) {
  const grid = element(form, 'div', '', 'gmGrid')
  const name = field(grid, 'Nom', team.name, { type: 'text', maxLength: 24 })
  const gold = field(grid, 'Coffre', team.gold, { min: 0, step: 1 })
  const renown = field(grid, 'Renommée', team.renown, { min: 0, step: 1 })
  const donations = field(grid, 'Dons', team.donations || 0, { min: 0, step: 1 })
  const commissions = field(grid, 'Commissions', team.commissions || 0, { min: 0, step: 1 })
  return () => ({
    name: name.value,
    gold: Number(gold.value),
    renown: Number(renown.value),
    donations: Number(donations.value),
    commissions: Number(commissions.value),
  })
}

function guildMembersForm(form, team) {
  for (const member of team.members) {
    const line = element(form, 'div', '', 'gmMember')
    element(line, 'span', member.name + ' · ' + member.role + (member.online ? '' : ' · Hors ligne'))
    const tools = element(line, 'div', '', 'gmMemberTools')
    if (member.role !== 'Chef') {
      button(tools, 'Chef', () => app.gmAction({ action: 'guildLeader', id: team.id, target: member.key }))
      button(tools, member.role === 'Officier' ? 'Rétrograder' : 'Officier', () =>
        app.gmAction({ action: 'guildOfficer', id: team.id, target: member.key }),
      )
    }
    button(tools, 'Retirer', () => app.gmAction({ action: 'guildKick', id: team.id, target: member.key }))
  }
  button(form, 'Dissoudre', () => app.gmAction({ action: 'guildDissolve', id: team.id }))
  return null
}

function guildContractForm(form, team) {
  const list = element(form, 'div', '', 'gmQuests')
  const rows = social.contracts.map((quest, index) => {
    const line = element(list, 'div', '', 'gmQuest')
    element(line, 'span', quest.name)
    const progress = document.createElement('input')
    const done = team.counts[index] === -1
    Object.assign(progress, {
      type: 'number',
      min: 0,
      max: quest.count,
      step: 1,
      value: done ? quest.count : team.counts[index] || 0,
    })
    progress.addEventListener('input', markDirty)
    const claimed = document.createElement('input')
    claimed.type = 'checkbox'
    claimed.checked = done
    claimed.addEventListener('change', markDirty)
    const label = element(line, 'label', '', 'gmCheck')
    label.append(claimed, document.createTextNode('Payé'))
    line.append(progress, label)
    return { progress, claimed, count: quest.count }
  })
  return () => ({
    counts: rows.map((row) =>
      row.claimed.checked ? -1 : Math.max(0, Math.min(row.count, Number(row.progress.value) || 0)),
    ),
  })
}

function guildHouseForm(form, team) {
  const home = team.homes?.[0]
  const owned = check(form, 'Maison de guilde', !!home)
  if (!home) {
    element(form, 'p', 'Cette guilde n’a pas encore de maison.', 'guide')
    return () => ({ house: owned.checked ? true : false })
  }
  const grid = element(form, 'div', '', 'gmGrid')
  const stashes = field(grid, 'Réserves', home.stashes, { min: 1, max: social.upgrades.stash.max, step: 1 })
  element(form, 'p', 'Coffre commun', 'gmTitle')
  const stash = bagEditor(form, home.stash)
  const rooms = home.rooms.map((room, index) => {
    const block = element(form, 'div', '', 'gmCard')
    element(block, 'h3', 'Chambre ' + (index + 1))
    const owners = [['', 'Libre'], ...team.members.map((member) => [member.key, member.name])]
    const owner = select(block, 'Occupant', room.owner || '', owners)
    const chest = check(block, 'Coffre de chambre', room.chest)
    const bag = room.chest ? bagEditor(block, room.bag) : () => ({})
    return { owner, chest, bag }
  })
  const add = element(form, 'div', '', 'gmActions')
  if (home.rooms.length < social.upgrades.room.max)
    button(add, 'Ajouter une chambre', () => {
      dirty = false
      app.gmAction({
        action: 'guildEdit',
        id: team.id,
        house: {
          stashes: home.stashes,
          stash: home.stash,
          rooms: [...home.rooms, { owner: null, chest: false, bag: {} }],
        },
      })
    })
  if (home.rooms.length)
    button(add, 'Retirer la dernière chambre', () => {
      dirty = false
      app.gmAction({
        action: 'guildEdit',
        id: team.id,
        house: { stashes: home.stashes, stash: home.stash, rooms: home.rooms.slice(0, -1) },
      })
    })
  return () => ({
    house: owned.checked
      ? {
          stashes: Number(stashes.value),
          stash: stash(),
          rooms: rooms.map((room) => ({
            owner: room.owner.value || null,
            chest: room.chest.checked,
            bag: room.chest.checked ? room.bag() : {},
          })),
        }
      : false,
  })
}

function guildsTab(body) {
  const team = selectedGuild()
  if (team) guildId = team.id
  const split = element(body, 'div', '', 'gmSplit')
  const side = element(split, 'div', '', 'gmSide')
  const search = document.createElement('input')
  search.id = 'gmSearch'
  search.placeholder = 'Rechercher'
  search.value = query
  search.addEventListener('input', () => {
    query = search.value
    if (dirty) filterList(side)
    else {
      render()
      $('gmSearch')?.focus()
    }
  })
  side.append(search)
  const list = element(side, 'div', '', 'gmList')
  for (const guild of state.guilds) {
    const item = button(list, guild.name + ' · ' + guild.members.length, () => {
      guildId = guild.id
      dirty = false
      render()
    })
    item.setAttribute('aria-pressed', String(guild.id === guildId))
  }
  filterList(side)
  if (!state.guilds.length) element(list, 'p', 'Aucune guilde.', 'guide')
  if (!team) {
    element(split, 'p', 'Aucune guilde à administrer.', 'guide')
    return
  }
  const form = element(split, 'form', '', 'gmEdit')
  element(form, 'p', team.name, 'gmTitle')
  subnav(form, guildSheets, guildSheet, (key) => {
    guildSheet = key
  })
  const sheet = element(form, 'div', '', 'gmSheet')
  let collect = null
  if (guildSheet === 'members') collect = guildMembersForm(sheet, team)
  else if (guildSheet === 'contracts') collect = guildContractForm(sheet, team)
  else if (guildSheet === 'house') collect = guildHouseForm(sheet, team)
  else collect = guildSheetForm(sheet, team)
  if (collect) {
    const foot = element(form, 'div', '', 'gmFoot')
    const apply = element(foot, 'button', 'Appliquer')
    apply.type = 'submit'
    button(foot, 'Recharger', () => {
      dirty = false
      app.gmAction({ action: 'inspect' })
    })
    form.onsubmit = (event) => {
      event.preventDefault()
      dirty = false
      app.gmAction({ action: 'guildEdit', id: team.id, ...collect() })
    }
  }
}

function statsTab(body) {
  const tools = element(body, 'div', '', 'gmActions')
  button(tools, 'Actualiser', () => app.gmAction({ action: 'inspect' }))
  const server = state.server
  const instance = state.instance
  const world = card(body, 'Serveur')
  if (!server) element(world, 'p', 'En attente des statistiques du serveur.', 'guide')
  else {
    statGrid(
      world,
      [
        ['Connectés', server.online + ' / ' + server.maxPlayers],
        ['Connexions', server.connections],
        ['Simulation', server.paused ? 'En pause' : 'En cours'],
        ['Heure', Math.floor(server.hour ?? state.hour) + ' h'],
        ['Cadence', server.tickRate + ' Hz'],
        ...(server.timings
          ? [
              ['Cycle p95 / p99', server.timings.p95 + ' / ' + server.timings.p99 + ' ms'],
              ['Cycles hors délai', server.timings.late + ' / ' + server.timings.count],
              ['IA p95', server.timings.aiP95 + ' ms'],
              ['Réplication p95', server.timings.replicationP95 + ' ms'],
              ['Sauvegarde max.', server.timings.saveMax + ' ms'],
            ]
          : []),
        ['Créatures', server.mobs],
        ['Créatures ajoutées', server.extraMobs],
        ['Familiers', server.pets],
        ['Gardes', server.guards],
        ['Guildes', server.guilds],
        ['Groupes', server.parties],
        ['Donjons', server.rifts],
        ['Lots du marché', server.lots],
      ],
      true,
    )
  }
  const roster = card(body, 'Héros connectés')
  if (!state.players.length) element(roster, 'p', 'Aucun joueur connecté.', 'guide')
  else {
    const wrap = element(roster, 'div', '', 'gmTableWrap')
    const table = element(wrap, 'table', '', 'gmTable')
    const head = element(table, 'thead')
    const titles = element(head, 'tr')
    for (const label of [
      'Héros',
      'Compte',
      'Classe',
      'Niveau',
      'Zone',
      'Niv. zone',
      'Vie',
      'Position',
      'Guilde',
      'Groupe',
      'État',
    ])
      element(titles, 'th', label)
    const rows = element(table, 'tbody')
    for (const hero of state.players) {
      const line = element(rows, 'tr')
      line.tabIndex = 0
      const open = () => {
        playerId = hero.id
        tab = 'players'
        query = ''
        dirty = false
        stopRefresh()
        render()
      }
      line.onclick = open
      line.onkeydown = (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          open()
        }
      }
      const cells = [
        hero.name,
        hero.account || '—',
        classes[hero.job]?.name || '—',
        hero.level,
        hero.zone || '—',
        hero.areaLevel ?? '—',
        hero.hp + ' / ' + hero.maxHp,
        hero.instance ? hero.zone : hero.x + ' · ' + hero.z,
        hero.guild || '—',
        hero.party ? hero.party + ' héros' : '—',
        heroState(hero),
      ]
      for (const value of cells) element(line, 'td', String(value))
    }
  }
  const host = card(body, 'Instance')
  if (!instance) element(host, 'p', 'En attente des statistiques de l’instance.', 'guide')
  else {
    const ram = instance.ram || {}
    const disk = instance.disk || {}
    const memory = instance.memory || {}
    const saves = instance.saves || {}
    const load = Array.isArray(instance.load) ? instance.load.join(' · ') : '—'
    statGrid(
      host,
      [
        ['RAM processus', bytes(memory.rss)],
        ['Tas utilisé', bytes(memory.heapUsed) + ' / ' + bytes(memory.heapTotal)],
        ['Mémoire externe', bytes(memory.external)],
        [
          'RAM ' + (ram.source === 'cgroup' ? 'conteneur' : 'machine'),
          bytes(ram.used) + ' / ' + bytes(ram.total) + ' · ' + ratio(ram.used, ram.total),
        ],
        ['RAM libre', bytes(ram.free)],
        ['CPU d’un cœur', (instance.cpuPercent ?? '—') + ' %'],
        ['Charge 1 · 5 · 15 min', load],
        [
          'Cœurs',
          instance.cpuCount +
            (instance.cpuLimit !== instance.cpuCount ? ' · limite ' + instance.cpuLimit : ''),
        ],
        ['Disque', bytes(disk.used) + ' / ' + bytes(disk.total)],
        ['Disque occupé', ratio(disk.used, disk.total)],
        ['Disque libre', bytes(disk.free)],
        ['Sauvegardes', bytes(saves.bytes) + ' · ' + (saves.files || 0) + ' fichiers'],
        ['Uptime processus', duration(instance.processUptime)],
        ['Uptime système', duration(instance.osUptime)],
        ['Node', instance.node || '—'],
        ['PID', instance.pid ?? '—'],
        ['Plateforme', (instance.platform || '—') + ' · ' + (instance.arch || '—')],
      ],
      true,
    )
  }
}

function render() {
  const nav = $('gmTabs')
  const body = $('gmBody')
  const search = document.activeElement?.id === 'gmSearch'
  const caret = search ? document.activeElement.selectionStart : 0
  nav.replaceChildren()
  body.replaceChildren()
  for (const [key, name] of Object.entries(tabs)) {
    const item = button(nav, name, () => {
      tab = key
      query = ''
      dirty = false
      render()
      startRefresh()
      if (tab === 'stats') app.gmAction({ action: 'inspect' })
    })
    item.setAttribute('aria-pressed', String(tab === key))
  }
  if (tab === 'players') playersTab(body)
  else if (tab === 'guilds') guildsTab(body)
  else if (tab === 'stats') statsTab(body)
  else worldTab(body)
  if (search) {
    const input = $('gmSearch')
    input?.focus()
    input?.setSelectionRange(caret, caret)
  }
}

export function mountGm(next) {
  app = next
  $('gmOpen').onclick = () => app.open(app.menu === 'gm' ? '' : 'gm')
  $('closeGm').onclick = () => app.open('')
  $('gm').onmousedown = (event) => {
    if (event.target === $('gm')) app.open('')
  }
}

export function showGm(visible) {
  $('gm').hidden = !visible
  $('gmOpen').hidden = !app?.isGm
  if (visible) {
    dirty = false
    render()
    startRefresh()
    app.gmAction({ action: 'inspect' })
  } else stopRefresh()
}

export function syncGm(isGm) {
  $('gmOpen').hidden = !isGm
  if (!isGm && !$('gm').hidden) app.open('')
}

export function receiveGm(msg) {
  state = {
    hour: msg.hour ?? state.hour,
    players: msg.players || [],
    guilds: msg.guilds || [],
    server: msg.server || state.server,
    instance: msg.instance || state.instance,
  }
  if ($('gm').hidden) return
  if (dirty) return
  render()
}
