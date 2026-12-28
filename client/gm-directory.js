import { element, button } from './ui.js'
import { icon, icons } from './icons.js'
import classes from '../config/classes.json' with { type: 'json' }
import menu from '../config/gm-menu.json' with { type: 'json' }

const playerFilters = {
  all: 'Tous les états',
  dead: 'À terre',
  wanted: 'Recherchés',
  dungeon: 'En donjon',
  party: 'En groupe',
  gm: 'Maîtres du jeu',
}
const guildFilters = { all: 'Toutes les guildes', online: 'Membres en ligne', house: 'Avec maison' }
const playerSorts = {
  name: 'Nom · A à Z',
  level: 'Niveau décroissant',
  health: 'Vie la plus basse',
  zone: 'Zone · A à Z',
}
const guildSorts = {
  name: 'Nom · A à Z',
  online: 'Plus de connectés',
  members: 'Plus de membres',
  renown: 'Renommée',
}

export function newSearch() {
  return { query: '', filter: 'all', sort: 'name', page: 1 }
}

function identity(row, symbol, name, subtitle) {
  const who = element(row, 'span', '', 'gmWho')
  element(who, 'i').innerHTML = icon(symbol)
  const copy = element(who, 'span')
  element(copy, 'b', name)
  element(copy, 'small', subtitle)
}

function playerRow(row, hero, selfId) {
  identity(
    row,
    icons[hero.job][0],
    hero.name + (hero.id === selfId ? ' · Vous' : ''),
    classes[hero.job].name + ' · Niv. ' + hero.level,
  )
  element(row, 'span', hero.zone, 'gmLocation')
  element(row, 'span', hero.guild || '—', 'gmAffiliation')
  const hp = element(row, 'span', '', 'gmLife')
  const percent = Math.ceil((100 * hero.hp) / hero.maxHp)
  element(hp, 'span', percent + ' %')
  element(hp, 'i').style.width = percent + '%'
  const flag = !hero.hp
    ? 'À terre'
    : hero.wanted
      ? 'Recherché'
      : hero.gm
        ? 'MJ'
        : hero.dungeon
          ? 'Donjon'
          : hero.party
            ? 'En groupe'
            : 'En jeu'
  element(row, 'span', flag, 'gmFlag' + (!hero.hp || hero.wanted ? ' gmWarn' : ''))
}

function guildRow(row, team) {
  identity(row, 'guild', team.name, team.members + (team.members > 1 ? ' membres' : ' membre'))
  element(row, 'span', team.leader, 'gmLocation')
  element(row, 'span', team.house ? 'Oui' : 'Non', 'gmAffiliation')
  element(row, 'span', team.renown, 'gmRenown')
  element(row, 'span', team.online + ' en ligne', 'gmFlag')
}

export function mountDirectory(body, players, selfId, options, request, open) {
  const root = element(body, 'div', '', 'gmDirectory')
  const tools = element(root, 'div', '', 'gmFilters')
  const search = element(tools, 'input')
  search.id = 'gmSearch'
  search.type = 'search'
  search.maxLength = menu.queryLength
  search.placeholder = players ? 'Nom, compte, classe, zone ou guilde' : 'Guilde ou membre'
  search.ariaLabel = search.placeholder
  search.value = options.query
  const change = (page, delay = 0) => {
    options.page = page
    list.inert = true
    pager.inert = true
    list.ariaBusy = 'true'
    request(delay)
  }
  search.oninput = () => {
    options.query = search.value
    change(1, menu.searchDelayMs)
  }
  search.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.isComposing) {
      if (list.inert) change(1)
      else list.querySelector('button')?.focus()
    }
  }
  function select(key, title, labels) {
    const field = element(tools, 'select')
    field.ariaLabel = title
    for (const [id, label] of Object.entries(labels)) field.add(new Option(label, id))
    field.value = options[key]
    field.onchange = () => {
      options[key] = field.value
      change(1)
    }
    return field
  }
  const filter = select('filter', 'Filtrer', players ? playerFilters : guildFilters)
  const sort = select('sort', 'Trier', players ? playerSorts : guildSorts)
  const reload = button(tools, '', () => change(options.page))
  reload.ariaLabel = reload.title = 'Actualiser'
  reload.innerHTML = icon('rotate')
  const heads = element(root, 'div', '', 'gmColumns')
  for (const title of players
    ? ['Personnage', 'Zone', 'Guilde', 'Vie', 'État']
    : ['Guilde', 'Chef', 'Maison', 'Renommée', 'Présence'])
    element(heads, 'span', title)
  const list = element(root, 'div', '', 'gmResults')
  const pager = element(root, 'div', '', 'gmPager')
  const count = element(pager, 'span')
  count.setAttribute('role', 'status')
  const prev = button(pager, '‹', () => change(options.page - 1))
  prev.ariaLabel = 'Page précédente'
  const jump = element(pager, 'select')
  jump.ariaLabel = 'Page'
  jump.onchange = () => change(Number(jump.value))
  const next = button(pager, '›', () => change(options.page + 1))
  next.ariaLabel = 'Page suivante'
  change(options.page)
  search.focus()
  return ({ rows, total, page, pages }) => {
    options.page = page
    list.inert = pager.inert = false
    list.ariaBusy = 'false'
    list.replaceChildren()
    const first = (page - 1) * menu.pageSize
    count.textContent = total ? first + 1 + '–' + (first + rows.length) + ' sur ' + total : '0 résultat'
    if (!total) {
      const empty = element(list, 'div', '', 'gmEmpty')
      const filtered = options.query || options.filter !== 'all'
      element(
        empty,
        'p',
        filtered
          ? 'Aucun résultat pour cette recherche.'
          : players
            ? 'Aucun joueur connecté.'
            : 'Aucune guilde à administrer.',
      )
      if (filtered)
        button(empty, 'Effacer les filtres', () => {
          Object.assign(options, newSearch())
          search.value = ''
          filter.value = options.filter
          sort.value = options.sort
          change(1)
          search.focus()
        })
    }
    for (const record of rows) {
      const row = button(list, '', () => open(record.id))
      row.className = 'gmRecord'
      if (players) playerRow(row, record, selfId)
      else guildRow(row, record)
      element(row, 'span', '›', 'gmChevron')
    }
    list.scrollTop = 0
    prev.disabled = page === 1
    next.disabled = page === pages
    jump.replaceChildren()
    for (let i = 1; i <= pages; i++) jump.add(new Option(i + ' / ' + pages, i))
    jump.value = String(page)
    jump.disabled = pages === 1
  }
}
