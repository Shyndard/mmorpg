import { securityTab } from './gm-security.js'
import { element, button as makeButton } from './ui.js'
import { mountDirectory, newSearch } from './gm-directory.js'
import menu from '../config/gm-menu.json' with { type: 'json' }
import { icon } from './icons.js'
import serverRules from '../config/server.json' with { type: 'json' }
import { $ } from './hud.js'
import { maxLevel } from '../shared/rules.js'
import plelan from '../config/plelan.json' with { type: 'json' }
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
import powers from '../config/gm-powers.json' with { type: 'json' }

// Administrative commands inside an editor must never submit the whole sheet.
function button(parent, text, click) {
  const control = makeButton(parent, text, click)
  control.type = 'button'
  return control
}

const tabIcons = {
  world: 'map',
  powers: 'ward',
  players: 'group',
  guilds: 'guild',
  stats: 'talent',
  security: 'ward',
}
const tabs = {
  world: 'Monde',
  powers: 'Pouvoirs',
  players: 'Joueurs',
  guilds: 'Guildes',
  stats: 'Stats',
  security: 'Sécurité',
}
const powerToggles = [
  ['god', 'Invincibilité', 'Ignore les dégâts'],
  ['noclip', 'Vol libre · No clip', 'Espace pour monter, Ctrl pour descendre'],
  ['hidden', 'Invisibilité', 'Les autres joueurs ne vous voient plus'],
  ['unseen', 'Invisible aux créatures', 'Les monstres et les méga-boss vous ignorent'],
  ['haste', 'Pas de l’esprit', 'Vitesse de déplacement ×' + powers.haste],
  ['smite', 'Frappe du maître', 'Vos coups terrassent les créatures'],
]
const powerCasts = [
  ['frost', 'Souffle de givre', 'Gèle les créatures proches · 6'],
  ['grace', 'Grâce du veilleur', 'Soigne les héros proches · 7'],
  ['banish', 'Bannissement', 'Bannit la cible ou les créatures proches · 8'],
]
const playerSheets = {
  overview: 'Aperçu',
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
let state
let tab = 'world'
let detailId
let playerSheet = 'overview'
let guildSheet = 'sheet'
let searches = { players: newSearch(), guilds: newSearch() }
let dirty = false
let refresh = 0
let pending = 0
let request = 0
let securitySearch = { page: 1, query: '' }
let showResults

function inspect(delay = 0) {
  clearTimeout(pending)
  const data = { action: 'inspect', view: tab, request: ++request }
  if (detailId !== undefined) data.id = detailId
  else if (tab === 'security') Object.assign(data, securitySearch)
  else if (searches[tab]) Object.assign(data, searches[tab])
  if (delay) pending = setTimeout(() => app.gmAction(data), delay)
  else app.gmAction(data)
}

function navigate(next, id) {
  if (dirty)
    return confirmAction(
      'Abandonner les modifications ?',
      'La fiche contient des changements non enregistrés.',
      'Abandonner',
      () => {
        dirty = false
        navigate(next, id)
      },
    )
  stopRefresh()
  tab = next
  detailId = id
  state = null
  showResults = null
  playerSheet = 'overview'
  guildSheet = 'sheet'
  const body = $('gmBody')
  body.replaceChildren()
  body.scrollTop = 0
  for (const item of $('gmTabs').children) item.ariaPressed = String(item.dataset.tab === tab)
  if (searches[tab] && id === undefined) {
    showResults = mountDirectory(body, tab === 'players', app.self.id, searches[tab], inspect, (id) =>
      navigate(tab, id),
    )
    return
  }
  if (tab === 'world') {
    worldTab(body)
    syncWorld()
  } else if (tab === 'powers') {
    powersTab(body)
    syncPowers()
  } else element(body, 'p', 'Chargement…', 'guide')
  inspect()
  startRefresh()
}

function talentName(job, node) {
  if (node.skill !== undefined) return skills[job][node.skill].name
  return talents.passives[job][node.passive].name
}

function markDirty() {
  if (tab !== 'world') dirty = true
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

function card(parent, title, symbol) {
  const box = element(parent, 'div', '', 'gmCard')
  const heading = element(box, 'h3', title)
  if (symbol) heading.insertAdjacentHTML('afterbegin', icon(symbol))
  return box
}

function stopRefresh() {
  if (!refresh) return
  clearInterval(refresh)
  refresh = 0
}

function startRefresh() {
  stopRefresh()
  if (!['stats', 'security'].includes(tab) || $('gm').hidden) return
  refresh = setInterval(() => {
    if ($('gm').hidden || !['stats', 'security'].includes(tab)) return stopRefresh()
    if (tab === 'security' && $('gm').querySelector('dialog')) return
    inspect()
  }, menu.statsRefreshMs)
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
  if (hero.wanted) flags.push('Recherché')
  if (hero.gm) flags.push('Maître du jeu')
  if (hero.god) flags.push('Invincible')
  if (hero.noclip) flags.push('No clip')
  if (hero.hidden) flags.push('Invisible')
  if (hero.unseen) flags.push('Ignoré des créatures')
  if (hero.haste) flags.push('Pas de l’esprit')
  if (hero.smite) flags.push('Frappe du maître')
  if (hero.dungeon) flags.push('Donjon')
  else if (hero.instance) flags.push('Maison')
  return flags.join(' · ') || 'En jeu'
}

function subnav(parent, sheets, current, pick) {
  const nav = element(parent, 'div', '', 'gmNav')
  const compact = element(nav, 'select')
  compact.ariaLabel = 'Rubrique'
  const choose = (key) => {
    if (key === current) return
    const change = () => {
      pick(key)
      dirty = false
      render()
      $('gmBody').querySelector('.gmNav select').focus()
      $('gmBody').querySelector('.gmNav [aria-pressed=true]').focus()
    }
    if (dirty)
      confirmAction(
        'Abandonner les modifications ?',
        'La fiche contient des changements non enregistrés.',
        'Abandonner',
        change,
      )
    else change()
  }
  for (const [key, name] of Object.entries(sheets)) {
    const item = button(nav, name, () => choose(key))
    item.ariaPressed = String(current === key)
    compact.add(new Option(name, key))
  }
  compact.value = current
  compact.onchange = () => {
    const key = compact.value
    compact.value = current
    choose(key)
  }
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
      })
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
  })
  return () => Object.fromEntries([...rows].filter(([, quantity]) => quantity > 0))
}

function confirmAction(title, message, accept, run) {
  const box = element($('gm'), 'dialog', '', 'gmConfirm')
  box.setAttribute('aria-label', title)
  element(box, 'h3', title)
  element(box, 'p', message)
  const actions = element(box, 'div', '', 'gmActions')
  button(actions, 'Annuler', () => box.close())
  button(actions, accept, () => {
    box.close()
    run()
  }).className = 'gmDanger'
  box.onkeydown = (event) => event.stopPropagation()
  box.onclose = () => box.remove()
  box.showModal()
}

function worldTab(body) {
  const grid = element(body, 'div', '', 'gmWorld')
  const self = app.self
  const looks = card(grid, 'Mon apparence', 'flake')
  const choices = element(looks, 'div', '', 'gmLooks')
  for (const cape of [false, true]) {
    const name = cape ? 'Cape MJ' : 'Personnage'
    const choice = button(choices, '', () => {
      if (app.self.gmCape !== cape) app.gmAction({ action: 'morph', cape })
    })
    choice.id = cape ? 'gmCape' : 'gmClassic'
    choice.ariaLabel = name
    const portrait = element(choice, 'img')
    portrait.alt = ''
    portrait.src = app.portrait({ ...self, gmCape: cape })
    const label = element(choice, 'span')
    element(label, 'b', name)
    element(label, 'small', cape ? 'Esprit de givre' : classes[self.job].name)
  }

  const powers = card(grid, 'Mes pouvoirs', 'ward')
  for (const [action, title, hint] of [
    ['god', 'Invincibilité', 'Ignore les dégâts'],
    ['noclip', 'Vol libre · No clip', 'Espace pour monter, Ctrl pour descendre'],
  ]) {
    const toggle = button(powers, '', () => app.gmAction({ action }))
    toggle.className = 'gmSwitch'
    toggle.id = 'gm-' + action
    toggle.setAttribute('role', 'switch')
    toggle.ariaLabel = title
    const label = element(toggle, 'span')
    element(label, 'b', title)
    element(label, 'small', hint)
    element(toggle, 'i')
  }

  const travel = card(grid, 'Téléportation', 'map')
  const away = self.world === 'plelan'
  const transfer = button(travel.querySelector('h3'), away ? 'Retour à Frostvale' : 'Plélan-le-Grand', () =>
    app.gmAction({ action: 'zone', world: away ? 'frostvale' : 'plelan' }),
  )
  transfer.id = 'gmZone'
  if (away) {
    const shortcuts = element(travel, 'div', '', 'gmActions')
    for (const place of [plelan.forges, plelan.paimpont, plelan.grotto]) {
      const { name, x, z, approach = 0 } = place
      const shortcut = button(shortcuts, approach ? 'La Grotte' : name, () =>
        app.gmAction({ action: 'teleport', x, z: z + approach }),
      )
      shortcut.title = name
    }
    const lakes = element(travel, 'div', '', 'gmActions')
    for (const { name, x, z } of [plelan.tremelin, plelan.wolf])
      button(lakes, name, () => app.gmAction({ action: 'teleport', x, z }))
  } else {
    const destRow = element(travel, 'div', '', 'gmTools')
    const dest = element(destRow, 'select')
    dest.ariaLabel = 'Destination'
    places.forEach((place, index) => dest.add(new Option(place.name, String(index))))
    button(destRow, 'Téléporter', () => app.gmAction({ action: 'teleport', place: Number(dest.value) }))
  }
  const coord = element(travel, 'form', '', 'gmTools')
  const coordinate = (label, value) =>
    field(coord, label, Number(value.toFixed(1)), {
      step: 0.1,
      required: true,
      ariaLabel: 'Coordonnée ' + label,
    })
  const x = coordinate('X', self.x)
  const z = coordinate('Z', self.z)
  element(coord, 'button', 'Aller').type = 'submit'
  coord.onsubmit = (event) => {
    event.preventDefault()
    app.gmAction({ action: 'teleport', x: x.valueAsNumber, z: z.valueAsNumber })
  }
  if (!self.hp)
    button(travel, away ? 'Réanimer à Plélan' : 'Réanimer à Fort-Givre', () =>
      app.gmAction({ action: 'revive' }),
    )

  const environment = card(grid, 'Environnement', 'sun')
  const spawnRow = element(environment, 'div', '', 'gmTools')
  spawnRow.hidden = away
  const spawn = element(spawnRow, 'select')
  spawn.ariaLabel = 'Créature'
  monsters.forEach((mob, type) => {
    if ((mob.world ?? 'frostvale') === 'frostvale') spawn.add(new Option(mob.name, String(type)))
  })
  button(spawnRow, 'Faire apparaître', () => app.gmAction({ action: 'spawn', type: Number(spawn.value) }))
  const hourRow = element(environment, 'form', '', 'gmTools')
  const hour = field(hourRow, 'Heure du monde', Math.floor(app.hour), {
    min: 0,
    max: 24,
    step: 1,
    required: true,
  })
  element(hourRow, 'button', 'Régler').type = 'submit'
  hourRow.onsubmit = (event) => {
    event.preventDefault()
    app.gmAction({ action: 'time', hour: hour.valueAsNumber })
  }

  const announce = element(card(grid, 'Annonce', 'hymn'), 'form', '', 'gmRow')
  const text = element(announce, 'input')
  Object.assign(text, {
    maxLength: serverRules.chatLength,
    placeholder: 'Message à tout le serveur',
    ariaLabel: 'Annonce',
    required: true,
  })
  element(announce, 'button', 'Envoyer').type = 'submit'
  announce.onsubmit = (event) => {
    event.preventDefault()
    if (!text.value.trim()) return text.focus()
    app.gmAction({ action: 'announce', text: text.value.trim() })
    text.value = ''
  }
  const actions = element(card(grid, 'Assistance', 'heal'), 'div', '', 'gmActions')
  button(actions, 'Joueurs à terre', () => {
    searches.players = { ...newSearch(), filter: 'dead' }
    navigate('players')
  })
  button(actions, 'Soigner tous', () =>
    confirmAction(
      'Soigner tous les joueurs ?',
      'Tous les héros connectés seront soignés ou réanimés.',
      'Soigner',
      () => app.gmAction({ action: 'healAll' }),
    ),
  )
}

function powerOn(action) {
  if (action === 'noclip') return !!app.self?.noclip
  if (action === 'god') return !!(state?.god ?? app.self?.god)
  return !!(state?.[action] ?? app.self?.[action])
}

function syncToggles() {
  for (const [action] of powerToggles) {
    const toggle = $('gm-' + action)
    if (!toggle) continue
    toggle.disabled = action === 'god' ? !state && app.self?.god == null : false
    const on = String(powerOn(action))
    if (toggle.ariaChecked !== on) toggle.ariaChecked = on
  }
}

function syncWorld() {
  const hero = app.self
  const gm = state
  const cape = hero.gmCape !== false
  if ($('gmCape').ariaPressed !== String(cape)) {
    $('gmClassic').ariaPressed = String(!cape)
    $('gmCape').ariaPressed = String(cape)
  }
  $('gm-god').disabled = !gm
  if ($('gm-god').ariaChecked !== String(!!gm?.god)) $('gm-god').ariaChecked = String(!!gm?.god)
  if ($('gm-noclip').ariaChecked !== String(hero.noclip)) $('gm-noclip').ariaChecked = String(hero.noclip)
}

function powersTab(body) {
  const grid = element(body, 'div', '', 'gmWorld')
  const states = card(grid, 'États', 'ward')
  for (const [action, title, hint] of powerToggles) {
    const toggle = button(states, '', () => app.gmAction({ action }))
    toggle.className = 'gmSwitch'
    toggle.id = 'gm-' + action
    toggle.setAttribute('role', 'switch')
    toggle.ariaLabel = title
    const label = element(toggle, 'span')
    element(label, 'b', title)
    element(label, 'small', hint)
    element(toggle, 'i')
  }
  const casts = card(grid, 'Sorts', 'flake')
  const actions = element(casts, 'div', '', 'gmActions gmCasts')
  for (const [action, title, hint] of powerCasts) {
    const cast = button(actions, '', () =>
      app.gmAction({ action, target: action === 'banish' ? app.target : undefined }),
    )
    cast.id = 'gm-' + action
    const label = element(cast, 'span')
    element(label, 'b', title)
    element(label, 'small', hint)
  }
  element(
    casts,
    'small',
    'En jeu, 6, 7 et 8 lancent ces sorts. Le bannissement vise la créature sélectionnée, sinon celles qui vous entourent.',
  )
}

function syncPowers() {
  if (tab !== 'powers' || !$('gm-frost')) return
  syncToggles()
  for (const [action] of powerCasts) {
    const left = app.self?.gmCd?.[action] || 0
    $('gm-' + action).disabled = left > 0 || !app.self?.hp
  }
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

function playerOverview(parent, hero) {
  const overview = element(parent, 'div', '', 'gmOverview')
  const info = card(overview, 'Situation', 'map')
  statGrid(
    info,
    [
      ['Zone', hero.zone],
      ['Position', hero.instance ? 'En instance' : hero.x + ' · ' + hero.z],
      ['Niveau de zone', hero.areaLevel],
      ['Groupe', hero.party ? hero.party + ' héros' : 'Solo'],
      ['Guilde', hero.guild || 'Sans guilde'],
      ['Compte', hero.account || '—'],
    ],
    true,
  )
  const support = card(overview, 'Assistance', 'heal')
  const tools = element(support, 'div', '', 'gmActions')
  const run = (action) => app.gmAction({ action, target: hero.id })
  button(tools, hero.dead ? 'Réanimer' : 'Soigner', () => run('heal'))
  button(tools, hero.god ? 'Retirer l’invincibilité' : 'Invincibilité', () => run('god'))
  if (hero.guildId) button(tools, 'Voir la guilde', () => navigate('guilds', hero.guildId))
  if (hero.id === app.self.id) return
  if (!hero.instance && !hero.dungeon) {
    button(tools, 'Rejoindre', () => run('goto'))
    button(tools, 'Faire venir', () =>
      confirmAction(
        'Faire venir ' + hero.name + ' ?',
        'Ce personnage sera téléporté près de vous.',
        'Faire venir',
        () => run('bring'),
      ),
    )
  }
  const message = element(card(overview, 'Message privé', 'hymn'), 'form', '', 'gmRow')
  const input = element(message, 'input')
  input.maxLength = serverRules.chatLength
  input.placeholder = 'Écrire à ' + hero.name
  input.ariaLabel = input.placeholder
  input.required = true
  element(message, 'button', 'Envoyer').type = 'submit'
  message.onsubmit = (event) => {
    event.preventDefault()
    if (!input.value.trim()) return input.focus()
    app.gmAction({ action: 'message', target: hero.id, text: input.value.trim() })
    input.value = ''
  }
  const mod = card(overview, 'Modération', 'ward')
  button(mod, 'Exclure du serveur', () =>
    confirmAction('Exclure ' + hero.name + ' ?', 'Ce joueur sera déconnecté du serveur.', 'Exclure', () => {
      run('kick')
      navigate('players')
    }),
  ).className = 'gmDanger'
}

function playersTab(body, hero) {
  const editor = element(body, 'div', '', 'gmEdit')
  detailHeader(
    editor,
    hero.name,
    [
      classes[hero.job].name + ' · Niv. ' + hero.level,
      hero.hp + ' / ' + hero.maxHp + ' PV',
      heroState(hero),
    ].join('   ·   '),
  )
  subnav(editor, playerSheets, playerSheet, (key) => {
    playerSheet = key
  })
  if (playerSheet === 'overview') return playerOverview(editor, hero)
  const form = element(editor, 'form', '', 'gmEditor')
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
  form.onsubmit = (event) => {
    event.preventDefault()
    dirty = false
    const patch = collect()
    if (playerSheet === 'sheet') {
      // Do not move or heal a player who changed during editing.
      if (patch.x === hero.x && patch.z === hero.z) {
        delete patch.x
        delete patch.z
      }
      for (const key of Object.keys(patch))
        if (key !== 'x' && key !== 'z' && patch[key] === hero[key]) delete patch[key]
      if (!Object.keys(patch).length) return
    }
    app.gmAction({ action: 'editPlayer', target: hero.id, ...patch })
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
    element(line, 'span', member.name + ' · ' + member.role + (member.playerId ? '' : ' · Hors ligne'))
    const tools = element(line, 'div', '', 'gmMemberTools')
    if (member.playerId) button(tools, 'Voir le joueur', () => navigate('players', member.playerId))
    if (member.role !== 'Chef') {
      button(tools, 'Nommer chef', () =>
        confirmAction('Nommer ' + member.name + ' chef ?', 'Le chef actuel perdra son rang.', 'Nommer', () =>
          app.gmAction({ action: 'guildLeader', id: team.id, target: member.key }),
        ),
      )
      button(tools, member.role === 'Officier' ? 'Rétrograder' : 'Officier', () =>
        app.gmAction({ action: 'guildOfficer', id: team.id, target: member.key }),
      )
    }
    button(tools, 'Retirer', () =>
      confirmAction(
        'Retirer ' + member.name + ' ?',
        'Ce personnage quittera la guilde ' + team.name + '.',
        'Retirer',
        () => app.gmAction({ action: 'guildKick', id: team.id, target: member.key }),
      ),
    ).className = 'gmDanger'
  }
  button(form, 'Dissoudre', () =>
    confirmAction(
      'Dissoudre ' + team.name + ' ?',
      'Tous les membres perdront leur guilde. Cette action est irréversible.',
      'Dissoudre',
      () => app.gmAction({ action: 'guildDissolve', id: team.id }),
    ),
  ).className = 'gmDanger'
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

function guildsTab(body, team) {
  const form = element(body, 'form', '', 'gmEdit')
  detailHeader(
    form,
    team.name,
    team.members.length +
      (team.members.length === 1 ? ' membre · ' : ' membres · ') +
      team.renown +
      ' de renommée',
  )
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
    form.onsubmit = (event) => {
      event.preventDefault()
      dirty = false
      app.gmAction({ action: 'guildEdit', id: team.id, ...collect() })
    }
  }
}

function statsTab(body) {
  const { server, instance } = state
  const { ram, disk, memory, saves } = instance
  const timings = server.timings ?? { p95: 0, late: 0, count: 0, aiP95: 0, replicationP95: 0, saveMax: 0 }
  const overview = card(body, 'Activité du royaume', 'map')
  statGrid(
    overview,
    [
      ['Joueurs en ligne', server.online + ' / ' + server.maxPlayers],
      ['Groupes', server.parties],
      ['Donjons', server.rifts],
      ['Guildes', server.guilds],
      ['Créatures', server.mobs],
      ['Familiers', server.pets],
      ['Gardes', server.guards],
      ['Lots du marché', server.lots],
    ],
    true,
  )
  const simulation = card(body, 'Simulation', 'talent')
  statGrid(
    simulation,
    [
      ['Cadence cible', server.tickRate + ' Hz'],
      ['Budget par cycle', (1000 / server.tickRate).toFixed(1) + ' ms'],
      ['Cycle p95', timings.p95 + ' ms'],
      ['Cycles hors délai', timings.late + ' / ' + timings.count],
      ['IA p95', timings.aiP95 + ' ms'],
      ['Réplication p95', timings.replicationP95 + ' ms'],
      ['Sauvegarde max.', timings.saveMax + ' ms'],
      ['En ligne depuis', duration(instance.processUptime)],
    ],
    true,
  )
  const host = card(body, 'Ressources', 'ward')
  statGrid(
    host,
    [
      ['CPU · un cœur', (instance.cpuPercent ?? '—') + ' %'],
      ['RAM du jeu', bytes(memory.rss)],
      ['RAM utilisée', ratio(ram.used, ram.total)],
      ['Disque libre', bytes(disk.free)],
      ['Sauvegardes', bytes(saves.bytes) + ' · ' + saves.files + ' fichiers'],
    ],
    true,
  )
  element(
    body,
    'small',
    'Actualisation toutes les ' +
      menu.statsRefreshMs / 1000 +
      ' s · Taille des sauvegardes actualisée toutes les ' +
      menu.saveStatsCacheMs / 1000 +
      ' s.',
  )
}

function detailHeader(parent, name, subtitle) {
  const row = element(parent, 'div', '', 'gmDetailHead')
  button(row, '‹ Retour', () => navigate(tab))
  const title = element(row, 'div', '', 'gmTitle')
  element(title, 'b', name)
  element(title, 'small', subtitle)
  const refresh = button(row, '', () => {
    if (dirty)
      return confirmAction(
        'Recharger la fiche ?',
        'Les modifications en cours seront perdues.',
        'Recharger',
        () => {
          dirty = false
          inspect()
        },
      )
    inspect()
  })
  refresh.ariaLabel = refresh.title = 'Recharger la fiche'
  refresh.innerHTML = icon('rotate')
}

function render() {
  const body = $('gmBody')
  const scroll = body.scrollTop
  const focus = tab === 'security' && document.activeElement?.id === 'gmSearch'
  const start = focus ? document.activeElement.selectionStart : 0
  const draft = body.querySelector('.gmOverview input')?.value
  body.replaceChildren()
  if (tab === 'security') {
    securityTab(body, state, securitySearch, inspect, navigate, app)
    if (focus && $('gmSearch')) {
      $('gmSearch').focus()
      $('gmSearch').setSelectionRange(start, start)
    }
    body.scrollTop = scroll
  } else if (tab === 'stats') {
    statsTab(body)
    body.scrollTop = scroll
  } else if (!state.detail) {
    button(body, '‹ Retour', () => navigate(tab))
    element(
      body,
      'p',
      tab === 'players' ? 'Ce joueur est déconnecté.' : 'Cette guilde est indisponible.',
      'guide',
    )
  } else if (tab === 'players') {
    playersTab(body, state.detail)
    const input = body.querySelector('.gmOverview input')
    if (input && draft) input.value = draft
  } else guildsTab(body, state.detail)
}

export function mountGm(next) {
  app = next
  $('gmTitle').insertAdjacentHTML('afterbegin', icon('flake'))
  for (const [key, name] of Object.entries(tabs)) {
    const item = button($('gmTabs'), name, () => {
      if (key !== tab || detailId !== undefined) navigate(key)
    })
    item.insertAdjacentHTML('afterbegin', icon(tabIcons[key]))
    item.dataset.tab = key
  }
  $('gmOpen').onclick = () => app.open(app.menu === 'gm' ? '' : 'gm')
  $('closeGm').onclick = () => app.open('')
  $('gm').onkeydown = (event) => {
    if (event.key === '/' && !event.target.matches('input,select,textarea') && $('gmSearch')) {
      event.preventDefault()
      $('gmSearch').select()
    }
    if (event.key !== 'Tab') return
    const focusable = [
      ...$('gm').querySelectorAll('button:enabled, input:enabled, select:enabled, [tabindex="0"]'),
    ].filter((node) => node.getClientRects().length)
    const first = focusable[0]
    const last = focusable.at(-1)
    if (document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault()
      if (event.shiftKey) last.focus()
      else first.focus()
    }
  }
  $('gm').onmousedown = (event) => {
    if (event.target === $('gm')) app.open('')
  }
}

export function showGm(visible) {
  $('gm').hidden = !visible
  $('gmOpen').hidden = !app?.isGm
  if (visible) {
    $('gmFeedback').textContent = ''
    dirty = false
    navigate(tab)
    if (!showResults) $('gmTabs').querySelector('[aria-pressed=true]').focus()
    syncGm(app.isGm)
  } else {
    stopRefresh()
    clearTimeout(pending)
    request++
    $('gm').querySelector('dialog')?.close()
    state = null
    showResults = null
    $('gmBody').replaceChildren()
    if (!app?.isGm) {
      tab = 'world'
      securitySearch = { page: 1, query: '' }
      searches = { players: newSearch(), guilds: newSearch() }
    }
  }
}

export function syncGm(isGm) {
  $('gmOpen').hidden = !isGm
  if ($('gm').hidden) return
  if (!isGm) return app.open('')
  const count = app.onlineCount + ' en ligne'
  if ($('gmCount').textContent !== count) $('gmCount').textContent = count
  const time = Math.floor(app.hour) + ' h ' + String(Math.floor((app.hour % 1) * 60)).padStart(2, '0')
  if ($('gmTime').textContent !== time) $('gmTime').textContent = time
  if (tab === 'world') syncWorld()
  if (tab === 'powers') syncPowers()
}

export function receiveGm(msg) {
  if (!app.isGm || $('gm').hidden || msg.view !== tab || msg.request !== request) return
  if (showResults) return showResults(msg)
  if (dirty && msg.detail) return
  if (!msg.detail) dirty = false
  state = msg
  if (tab === 'world') return syncWorld()
  if (tab === 'powers') return syncPowers()
  render()
}
