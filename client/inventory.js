import rewards from '../config/rewards.json' with { type: 'json' }
import { items, rarity, economy, equipment } from '../shared/items.js'
import { canWear } from '../shared/equipment.js'
import { professions } from '../shared/professions.js'
import { element, button } from './ui.js'
import { itemImage } from './item-art.js'
import { gearInfo } from './catalog.js'

const categories = {
  all: 'Tout',
  food: 'Provisions',
  gear: 'Équipement',
  supplies: 'Matériaux',
  fish: 'Poissons',
}
const normalize = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const recipes = Object.entries({ ...economy.recipes, ...equipment.recipes })
const number = new Intl.NumberFormat('fr-FR')
function kind(id) {
  const s = items[id]
  if (s.slot) return 'gear'
  if (s.heal || s.energy) return 'food'
  if (id === 'fish' || id === 'lakefish' || id.startsWith('catch_')) return 'fish'
  return 'supplies'
}

function details(panel, id, profile, job, { effect, action, npcName, equipButton }) {
  panel.replaceChildren()
  panel.scrollTop = 0
  if (!id) {
    element(panel, 'p', 'Sélectionnez un objet pour voir ses propriétés.', 'noItem')
    return
  }
  const s = items[id],
    count = profile.bag[id],
    tier = rarity(id)
  panel.style.setProperty('--quality', rewards.colors[tier])
  const header = element(panel, 'div', '', 'itemHeading')
  itemImage(header, id)
  const info = element(header, 'div')
  element(info, 'b', s.name)
  const type = s.slot
    ? equipment.slotNames[s.slot]
    : { food: 'Provision', supplies: 'Matériau', fish: 'Poisson' }[kind(id)]
  element(info, 'small', type + ' · ' + number.format(count) + ' en sac')
  const body = element(panel, 'div', '', 'itemBody')
  const copy = element(body, 'div', '', 'copy')
  if (s.slot) {
    gearInfo(body, id, profile.gear)
    if (!canWear(job, id)) element(copy, 'p', 'Autre classe · Échangeable ou recyclable')
  } else {
    element(copy, 'small', rewards.tiers[tier], 'quality')
    if (effect(id)) element(copy, 'b', effect(id), 'foodEffect')
    if (id.startsWith('catch_'))
      element(copy, 'p', 'Au ponton · ' + tier + ' écaille' + (tier > 1 ? 's' : '') + ' par spécimen')
  }
  const actions = element(body, 'div', '', 'itemActions')
  if (s.slot && canWear(job, id)) equipButton(actions, id)
  if (kind(id) === 'food') {
    button(actions, 'Consommer', () => action('eat', { item: id }))
    const bound = profile.consumable === id
    button(actions, bound ? 'Retirer de la barre' : 'Barre · 5', () =>
      action('bind', { item: bound ? null : id }),
    )
  }
  const sale = element(body, 'div', '', 'itemSale')
  element(sale, 'span', npcName(s.npc))
  const price = element(sale, 'b', number.format(s.value) + ' or / unité')
  price.title = 'Revente du lot · ' + number.format(count * s.value) + ' or'
  const uses = recipes.filter(([, recipe]) => recipe.cost[id])
  if (uses.length) {
    const list = element(body, 'details')
    element(list, 'summary', uses.length + ' recette' + (uses.length > 1 ? 's' : ''))
    for (const [result, recipe] of uses) {
      const line = element(list, 'div', '', 'recipePreview')
      itemImage(line, result)
      const label = element(line, 'div')
      element(label, 'b', items[result].name)
      element(
        label,
        'small',
        economy.stations[professions.trades[recipe.trade].station].name + ' · × ' + recipe.cost[id],
      )
    }
  }
}

// Keep the controls mounted during profile updates, including incoming loot and trades.
export function inventory(content, initial, initialJob, callbacks) {
  let profile = initial,
    job = initialJob,
    active,
    category = 'all'
  const tabs = element(content, 'nav', '', 'subnav bagTabs')
  tabs.ariaLabel = 'Catégories du sac'
  for (const [key, title] of Object.entries(categories)) {
    const tab = button(tabs, title, () => {
      category = key
      draw(true)
    })
    tab.dataset.category = key
  }
  const layout = element(content, 'div', '', 'bagLayout')
  const bag = element(layout, 'div', '', 'bagStorage')
  const toolbar = element(bag, 'div', '', 'bagToolbar')
  const search = element(toolbar, 'input')
  search.type = 'search'
  search.placeholder = 'Rechercher…'
  search.ariaLabel = 'Rechercher dans le sac'
  const sort = element(toolbar, 'select')
  sort.ariaLabel = 'Trier les objets'
  for (const [key, title] of Object.entries({
    default: 'Par défaut',
    quality: 'Rareté',
    name: 'Nom',
    amount: 'Quantité',
    price: 'Prix unitaire',
  }))
    sort.add(new Option(title, key))
  const total = element(toolbar, 'span')
  const scroll = element(bag, 'div', '', 'bagScroll')
  const grid = element(scroll, 'div', '', 'bagCells')
  grid.setAttribute('role', 'group')
  grid.ariaLabel = 'Objets du sac'
  const panel = element(layout, 'div', '', 'itemPanel')
  panel.setAttribute('aria-live', 'polite')
  const empty = element(scroll, 'p', '', 'emptyBag')
  const cells = new Map()
  function select(id) {
    const previous = cells.get(active)
    if (previous) {
      previous.setAttribute('aria-pressed', 'false')
      previous.tabIndex = -1
    }
    active = id
    const current = cells.get(id)
    if (current) {
      current.setAttribute('aria-pressed', 'true')
      current.tabIndex = 0
    }
    details(panel, id, profile, job, callbacks)
  }
  function draw(reset = false) {
    const top = scroll.scrollTop
    const focused = grid.contains(document.activeElement)
    const previousIndex = Array.from(cells.keys()).indexOf(active)
    const expanded = panel.querySelector('details')?.open
    const position = panel.scrollTop
    for (const tab of tabs.children)
      tab.setAttribute('aria-pressed', String(category === tab.dataset.category))
    const query = normalize(search.value)
    const ids = Object.keys(profile.bag).filter(
      (id) => (category === 'all' || category === kind(id)) && normalize(items[id].name).includes(query),
    )
    const byName = (a, b) => items[a].name.localeCompare(items[b].name, 'fr')
    const compare = {
      quality: (a, b) => rarity(b) - rarity(a) || byName(a, b),
      name: byName,
      amount: (a, b) => profile.bag[b] - profile.bag[a] || byName(a, b),
      price: (a, b) => items[b].value - items[a].value || byName(a, b),
    }[sort.value]
    if (compare) ids.sort(compare)
    total.textContent = ids.length + ' type' + (ids.length > 1 ? 's' : '')
    total.title = number.format(ids.reduce((n, id) => n + profile.bag[id], 0)) + ' objets au total'
    empty.hidden = !!ids.length
    empty.textContent = query
      ? 'Aucun résultat.'
      : category === 'all'
        ? 'Votre sac est vide.'
        : 'Aucun objet dans cette catégorie.'
    grid.replaceChildren()
    cells.clear()
    for (const id of ids) {
      const count = profile.bag[id],
        s = items[id],
        quality = rarity(id)
      const cell = button(grid, '', () => select(id))
      cells.set(id, cell)
      cell.className = 'bagSlot'
      cell.dataset.item = id
      cell.dataset.tier = quality
      cell.tabIndex = -1
      cell.setAttribute('aria-pressed', 'false')
      cell.ariaLabel = s.name + ' × ' + count
      cell.title = cell.ariaLabel + ' · ' + rewards.tiers[quality]
      cell.style.setProperty('--quality', rewards.colors[quality])
      itemImage(cell, id)
      if (count > 1) {
        const qty = element(cell, 'b', String(count))
        if (count > 9999) qty.className = 'largeStack'
      }
      if (id === profile.consumable) element(cell, 'kbd', '5')
    }
    if (reset) select(ids[0])
    else if (cells.has(active)) {
      select(active)
      const list = panel.querySelector('details')
      if (expanded && list) list.open = true
      panel.scrollTop = position
    } else select(ids[Math.min(Math.max(0, previousIndex), ids.length - 1)])
    scroll.scrollTop = reset ? 0 : top
    if (focused) cells.get(active)?.focus()
  }
  grid.onkeydown = (e) => {
    const columns = Number(getComputedStyle(grid).getPropertyValue('--columns'))
    const ids = Array.from(cells.keys())
    const index = ids.indexOf(active)
    const next = {
      ArrowLeft: index - 1,
      ArrowRight: index + 1,
      ArrowUp: index - columns,
      ArrowDown: index + columns,
      Home: 0,
      End: cells.size - 1,
    }[e.key]
    if (next === undefined) return
    e.preventDefault()
    const id = ids[next]
    if (id) {
      select(id)
      cells.get(id).focus()
    }
  }
  search.oninput = sort.onchange = () => draw(true)
  draw()
  return (updated, newJob) => {
    profile = updated
    job = newJob
    draw()
  }
}
