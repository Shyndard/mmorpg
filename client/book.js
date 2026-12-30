import { mountJournal } from './mounts.js'
import { mounts } from '../shared/mounts.js'
import { activityState, availableSteps, localActivity } from '../shared/activities.js'
import { canUseProp } from '../shared/world.js'
import { nearWell, raidLairId, bossLairId } from '../shared/geography.js'
import { huntingJournal } from './rewards.js'
import expeditions from '../config/expeditions.json' with { type: 'json' }
import { itemImage } from './item-art.js'
import { inventory } from './inventory.js'
import { wardrobe } from './wardrobe.js'
import { gearInfo, setsPanel, fishJournal } from './catalog.js'
import rewards from '../config/rewards.json' with { type: 'json' }
import { teamPage, partyFrames, chestPage } from './social.js'
import { mark } from './cartography.js'
import { nearRelay, relays } from '../shared/geography.js'
import { atlas } from './atlas.js'
import { element, button, row, itemRow, symbol } from './ui.js'
import socialRules from '../config/social.json' with { type: 'json' }
import { $, toast } from './hud.js'
import { icon, icons } from './icons.js'
import { places, canInteract, npcs, atGuildDoor, houseSpot, atDungeonDoor } from '../shared/world.js'
import { canLearn, rank, activeQuest, points, repeatWait } from '../shared/rules.js'
import { items, rarity } from '../shared/items.js'
import { equipment, canWear } from '../shared/equipment.js'
import { professions, canLearnTrade, knownTrade, unlockedRecipe } from '../shared/professions.js'
import familiars from '../config/familiars.json' with { type: 'json' }
import economy from '../config/economy.json' with { type: 'json' }
import skills from '../config/skills.json' with { type: 'json' }
import classes from '../config/classes.json' with { type: 'json' }
import talents from '../config/talents.json' with { type: 'json' }
import quests from '../config/quests.json' with { type: 'json' }
import monsters from '../config/monsters.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import bosses from '../config/bosses.json' with { type: 'json' }
const { trades, shops, recipes, stations } = economy
const pages = {
  i: 'Inventaire',
  k: 'Équipement',
  j: 'Quêtes',
  t: 'Talents',
  m: 'Métiers',
  l: 'Collection',
  f: 'Familier',
  h: 'Montures',
  g: 'Groupe',
  u: 'Guilde',
  c: 'Carte',
}
const tools = {
  l: 'fish',
  i: 'bag',
  k: 'sword',
  j: 'book',
  t: 'talent',
  m: 'axe',
  f: 'fur',
  h: 'mount',
  g: 'group',
  u: 'guild',
  c: 'map',
}
const npcName = (id) => npcs[Number(id.slice(1))].name
function direction(p, dest) {
  const x = dest.x - p.x,
    z = dest.z - p.z
  const side = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest']
  return (
    Math.round(Math.hypot(x, z)) + ' m · ' + side[(Math.round((Math.atan2(x, -z) * 4) / Math.PI) + 8) % 8]
  )
}

function questDestination(q, ready, npc) {
  if (!ready) {
    if (q.event === 'explore') return places[q.key]
    if (q.event === 'boss') return bosses.variants[q.key]
    if (q.event === 'raid') return { ...raid.dungeon.door, name: raid.dungeon.arena }
  }
  return npc
}

export function journal(app, send, me, all, portrait, renderer) {
  const fitting = { angle: 0.21, slot: null }
  const mountView = { angle: 1.04 }
  let drawHero
  const portraits = new Map()
  const readyFor = (npc) => quests.some((q, i) => q.npc === npc && profile.quests[i] === q.count)
  const content = $('content'),
    panel = $('book')
  let social,
    allies = [],
    mapTarget,
    drawMap
  $('map').onclick = () => app.book('c')
  $('map').onkeydown = (e) => {
    if (e.key === 'Enter' || e.code === 'Space') {
      e.stopPropagation()
      e.preventDefault()
      app.book('c')
    }
  }
  let page,
    merchant,
    profile,
    lots,
    level,
    currentWorld,
    near,
    marketFilter = ''
  const action = (action, data = {}) => send({ op: 'action', action, target: merchant, ...data })
  $('closeBook').onclick = () => app.open('')
  panel.onmousedown = (e) => {
    if (e.target === panel) app.open('')
  }
  const shortcuts = {}
  for (const [key, name] of Object.entries(pages)) {
    if (key === 'c' || key === 'l' || key === 'h') continue
    const b = button($('tools'), '', () => app.book(key))
    b.title = b.ariaLabel = name + ' · ' + key.toUpperCase()
    b.innerHTML = icon(tools[key])
    element(b, 'small', key.toUpperCase())
    shortcuts[key] = b
  }
  function effect(item) {
    const s = items[item]
    if (s.slot) return ''
    return [
      s.heal ? '+' + s.heal + ' PV' : '',
      s.energy ? '+' + s.energy + ' ' + classes[me().job].resource.toLowerCase() : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  const filters = new Map()
  function choose(group, choices) {
    const key = page + '/' + group
    const active = Object.hasOwn(choices, filters.get(key)) ? filters.get(key) : Object.keys(choices)[0]
    const nav = element(content, 'nav', '', 'subnav')
    for (const [id, title] of Object.entries(choices)) {
      const tab = button(nav, title, () => {
        if (group === 'fish' && id === 'collection') return show('l')
        filters.set(key, id)
        content.scrollTop = 0
        render()
      })
      tab.setAttribute('aria-pressed', String(active === id))
    }
    return active
  }
  let updateInventory
  function equipButton(box, id) {
    const equipped = profile.gear[items[id].slot] === id
    button(box, equipped ? 'Déjà porté' : 'Équiper', () => action('equip', { item: id }), !equipped)
  }
  function gear() {
    const tab = choose('gear', { wear: 'Tenue', sets: 'Panoplies' })
    if (tab === 'sets') return setsPanel(content, profile.gear)
    drawHero = wardrobe(content, renderer, me(), profile, fitting, action)
  }
  function familiar() {
    if (me().instance)
      return row(
        content,
        'fur',
        'Familier en repos',
        'Les familiers restent dehors pendant la visite. Sortez de l’instance pour retrouver votre compagnon.',
      )
    const pet = [...all.values()].find((e) => e.kind === 'pet' && e.owner === me().id)
    const out = profile.petOut !== false
    const tasks = profile.petTasks || { attack: true, gather: false, guard: true }
    const tab = choose('pet', { pet: 'Compagnon', tasks: 'Tâches', talents: 'Talents' })
    if (tab === 'pet') {
      const form = element(content, 'form')
      const input = element(element(form, 'label', 'Nom du familier'), 'input')
      Object.assign(input, { value: profile.petName, maxLength: 18, required: true })
      element(form, 'button', 'Renommer')
      form.onsubmit = (e) => {
        e.preventDefault()
        action('rename', { name: input.value })
      }
      const presence = row(
        content,
        'fur',
        profile.petName || familiars.kinds[profile.familiar].name,
        out ? (pet ? 'Présent à vos côtés' : 'En route') : 'Révoqué',
      )
      if (out) button(presence, 'Révoquer', () => action('dismiss'))
      else button(presence, 'Invoquer', () => action('summon', { key: profile.familiar }))
      if (pet?.dead || pet?.hp === 0)
        button(
          content,
          'Ranimer chez Joël',
          () => action('revivePet'),
          all.has('n5') && canInteract(me(), all.get('n5')),
        )
    } else if (tab === 'tasks') {
      for (const [key, title, hint, node] of [
        ['attack', 'Attaquer', 'Le familier frappe le monstre que vous attaquez.', 0],
        ['gather', 'Récolter', 'Le familier ramasse une ressource proche.', 1],
        ['guard', 'Garder', 'Le familier attire un monstre qui vous vise.', 4],
      ]) {
        const learned = profile.petLearned.includes(node)
        const box = row(content, 'talent', title, hint)
        element(
          box.querySelector('.copy'),
          'small',
          learned ? (tasks[key] ? 'Activée' : 'Désactivée') : 'Talent requis',
        )
        button(
          box,
          tasks[key] ? 'Désactiver' : 'Activer',
          () => action('petTask', { task: key, on: !tasks[key] }),
          learned,
        )
      }
      return
    }
    if (tab === 'pet') {
      element(content, 'h3', 'Compagnons')
      const odds = familiars.dropChance
      element(
        content,
        'p',
        'Chances par victoire · Créature compatible ' +
          Math.round(100 * odds.normal) +
          ' % · Mini-boss ' +
          Math.round(100 * odds.boss) +
          ' % · Désastroïde ' +
          Math.round(100 * odds.mega) +
          ' %',
        'guide',
      )
      for (const key of profile.familiars) {
        const spec = familiars.kinds[key]
        const current = out && key === profile.familiar
        const box = row(content, 'fur', spec.name, current ? 'Invoqué' : 'Disponible')
        if (!current) button(box, 'Invoquer', () => action('summon', { key }))
      }
      for (const [key, spec] of Object.entries(familiars.kinds)) {
        if (profile.familiars.includes(key)) continue
        row(
          content,
          'fur',
          spec.name,
          spec.fromMega
            ? raid.name
            : monsters[spec.fromBoss].name + ' ou ' + bosses.variants[spec.fromBoss].name,
        )
      }
      return
    }
    element(content, 'h3', 'Arbre du familier')
    familiars.nodes.forEach((node, index) => {
      const known = profile.petLearned.includes(index)
      const can =
        !known &&
        me().level >= node.level &&
        (!node.requires || node.requires.some((id) => profile.petLearned.includes(id)))
      const box = row(content, 'talent', node.name, node.description)
      element(
        box.querySelector('.copy'),
        'small',
        known ? 'Acquis' : can ? 'Apprendre' : 'Verrouillé · Niv. ' + node.level,
      )
      if (can) button(box, 'Apprendre', () => action('learnPet', { index }))
    })
  }
  function tree() {
    const view = choose('skills', { spells: 'Compétences', passives: 'Passifs' })
    const { learned } = profile,
      job = me().job,
      spells = skills[job]
    element(
      content,
      'p',
      classes[job].name + ' · Niveau ' + level + ' · Points disponibles ' + points(level, learned),
    )
    const graph = element(content, 'div', '', 'tree')
    if (view === 'spells')
      row(graph, icons[job][0], spells[0].name, spells[0].description + ' · Touche 1 · Acquis').classList.add(
        'root',
      )
    talents.nodes.forEach((node, index) => {
      if ((view === 'spells') !== !!node.skill) return
      const known = learned.includes(index),
        can = canLearn(level, learned, index)
      const abilityFor = (n) => (n.skill ? spells[n.skill] : talents.passives[job][n.passive])
      const ability = abilityFor(node)
      const missing = node.requires && !node.requires.some((id) => learned.includes(id))
      const b = button(graph, '', () => action('learn', { index }), can)
      b.className = known ? 'known' : can ? 'available' : ''
      if (node.skill === 3) b.classList.add('finale')
      if (index === talents.nodes.length - 1) b.classList.add('capstone')
      const top = element(b, 'div', '', 'branch')
      symbol(top, node.skill ? icons[job][node.skill] : 'talent')
      element(top, 'b', ability.name)
      element(b, 'p', ability.description)
      const type = node.skill ? 'Touche ' + (node.skill + 1) : 'Passif'
      element(
        b,
        'small',
        type +
          ' · Niv. ' +
          node.level +
          ' · ' +
          (known ? 'Acquis' : can ? 'Apprendre' : 'Verrouillé') +
          (missing
            ? ' · Requiert ' + node.requires.map((i) => abilityFor(talents.nodes[i]).name).join(' ou ')
            : ''),
      )
    })
    element(
      content,
      'p',
      'Chaque talent coûte un point. Suivez une branche pour accéder à son passif. Un seul passif suffit pour débloquer la compétence finale au niveau 5. Les niveaux 6 à 10 ouvrent cinq talents de plus. Ilwen rend vos points gratuitement.',
    )
  }
  function questList(npc) {
    if (me().world === 'plelan')
      return element(content, 'p', 'Aucune quête à Plélan-le-Grand. Retrouvez votre journal sur Frostvale.')
    const view = npc ? 'active' : choose('quests', { active: 'En cours', boss: 'Boss', history: 'Terminées' })
    if (view === 'boss') return bossList()
    const relevant = quests
      .map((q, index) => ({
        ...q,
        index,
        counted: profile.quests[index],
        reward: mounts.find((m) => m.chain.includes(index)),
      }))
      .filter((q) => !npc || q.npc === npc)
    const filter =
      !npc && view === 'active' && me().level >= 2
        ? choose('mission', {
            all: 'Toutes',
            kill: 'Chasse',
            craft: 'Artisanat',
            explore: 'Exploration',
            repeat: 'Répétables',
            ...(mounts.some((m) => !m.gm && m.level <= me().level) ? { mount: 'Montures' } : {}),
          })
        : 'all'
    const matches = (q) =>
      filter === 'all' ||
      filter === q.event ||
      (filter === 'repeat' && q.repeat) ||
      (filter === 'mount' && q.reward)
    const waiting = relevant.filter((q) => q.repeat && repeatWait(profile.repeatAt, q.index) && matches(q))
    const active = relevant.filter(
      (q) => activeQuest(profile.quests, q.index, me().level, profile.repeatAt) && matches(q),
    )
    const waitLabel = (ms) => {
      const minutes = Math.max(1, Math.ceil(ms / 60000))
      if (minutes < 60) return minutes + ' min'
      const hours = Math.ceil(minutes / 60)
      return hours + ' h'
    }
    active.sort((a, b) => (b.level || 1) - (a.level || 1))
    const done = relevant.filter((q) => q.counted === -1)
    if (view === 'history') {
      for (const q of relevant)
        if (profile.repeats[q.index])
          row(content, 'book', q.name, npcName(q.npc) + ' · ' + profile.repeats[q.index] + ' fois terminée')
      if (!done.length && !Object.keys(profile.repeats).length)
        element(content, 'p', 'Aucune quête terminée.')
      for (const q of done) row(content, 'crown', q.name, npcName(q.npc))
      return
    }
    if (npc) {
      element(content, 'p', shops[npc].greeting, 'greeting')
      if (!active.length)
        element(
          content,
          'p',
          done.length === relevant.length
            ? 'Vous avez terminé toutes mes quêtes. Merci pour votre aide !'
            : waiting.length
              ? 'Revenez demain pour les missions répétables.'
              : 'Revenez après avoir progressé dans votre journal.',
        )
    }
    for (const ready of [true, false]) {
      const group = active.filter((q) => (q.counted === q.count) === ready)
      if (!group.length) continue
      element(content, 'h3', ready ? 'Récompenses à récupérer' : 'En cours')
      for (const q of group) {
        const { reward } = q
        const point = npcs[Number(q.npc.slice(1))]
        const box = row(
          content,
          ready ? 'crown' : 'book',
          q.name + (q.repeat ? ' · ↻ Niv. ' + q.level : ''),
          q.goal + (q.repeat ? ' · Répétable · ' + (profile.repeats[q.index] || 0) + ' fois terminée' : ''),
        )
        box.classList.add('quest')
        box.classList.toggle('complete', ready)
        const copy = box.querySelector('.copy')
        if (reward) {
          const step = reward.chain.indexOf(q.index) + 1
          element(
            copy,
            'small',
            'Quête de monture · Étape ' + step + '/' + reward.chain.length,
            'mountReward',
          )
        }
        if (!npc)
          element(
            copy,
            'p',
            point.name + ' · ' + direction(me(), point) + (ready ? ' · ' + shops[q.npc].location : ''),
            'guide',
          )
        if (!npc && q.level) {
          const goal = questDestination(q, ready, point)
          button(copy, 'Repérer · ' + goal.name, () => {
            mark(goal)
            show('c', null, goal)
          })
        }
        const line = element(copy, 'div', '', 'objective')
        const bar = element(line, 'progress')
        bar.max = q.count
        bar.value = q.counted
        bar.ariaLabel = q.name
        element(line, 'span', q.counted + ' / ' + q.count)
        element(copy, 'small', q.gold + ' or' + (me().nextXp ? '  ·  ' + q.xp + ' XP' : ''))
        if (ready && (npc || (all.has(q.npc) && canInteract(me(), all.get(q.npc)))))
          button(box, 'Valider', () => send({ op: 'action', action: 'claim', target: q.npc, index: q.index }))
      }
    }
    if (npc)
      for (const q of relevant.filter(
        (q) => q.counted === 0 && !activeQuest(profile.quests, q.index, me().level, profile.repeatAt),
      ))
        row(
          content,
          'book',
          q.name,
          repeatWait(profile.repeatAt, q.index)
            ? 'Disponible dans ' + waitLabel(repeatWait(profile.repeatAt, q.index))
            : q.level > me().level
              ? 'Disponible au niveau ' + q.level
              : 'Après « ' + quests[q.requires].name + ' »',
        ).classList.add('later')
    if (npc && done.length) {
      const history = element(content, 'details')
      element(history, 'summary', 'Terminées · ' + done.length + ' / ' + relevant.length)
      for (const q of done) element(history, 'p', '✓ ' + q.name)
    }
    if (npc) return
    if (waiting.length) {
      element(content, 'h3', 'Demain')
      for (const q of waiting) {
        const point = npcs[Number(q.npc.slice(1))]
        row(
          content,
          'book',
          q.name + ' · ↻ Niv. ' + q.level,
          'Disponible dans ' + waitLabel(repeatWait(profile.repeatAt, q.index)) + ' · ' + point.name,
        ).classList.add('later')
      }
    }
    if (!active.length && !waiting.length)
      element(content, 'p', 'Aucune mission en cours dans cette catégorie.')
    if (!done.length)
      element(
        content,
        'p',
        'Les quêtes sont acceptées automatiquement. Parlez aux habitants pour les valider.',
        'guide',
      )
  }
  function bossList() {
    const known = profile.lairs
    if (!known.length) return element(content, 'p', 'Approchez un repaire pour le découvrir.')
    if (known.includes(raidLairId) || known.includes(raidLairId + 1))
      element(content, 'h3', 'Méga-boss · Groupe conseillé')
    if (known.includes(raidLairId))
      row(
        content,
        'sun',
        raid.name,
        'Niveau ' +
          raid.level +
          ' · ' +
          raid.arena +
          ' · ' +
          direction(me(), raid) +
          ' · Quatre phases · Évitez les faisceaux et les cercles.',
      )
    if (known.includes(raidLairId + 1))
      row(
        content,
        'fish',
        raid.dungeon.name,
        'Niveau ' +
          raid.dungeon.level +
          ' conseillé · Derrière la cascade au nord du lac · ' +
          direction(me(), raid.dungeon.door) +
          ' · Entrez avec E en groupe ou seul. Tuez les rejetons pour briser la carapace.',
      )
    element(content, 'h3', 'Mini-boss · Sortez du cercle rouge avant l’impact')
    for (const [i, boss] of bosses.variants.entries())
      if (!boss.disabled && known.includes(bossLairId(i)))
        row(content, 'crown', boss.name, direction(me(), boss) + ' depuis votre position')
  }
  function tradePage(station) {
    const key = station
      ? stations[station].trade
      : choose('job', Object.fromEntries(Object.entries(professions.trades).map(([id, t]) => [id, t.name])))
    const trade = professions.trades[key]
    const distance = (s) => Math.hypot(me().x - s.x, me().z - s.z)
    const furniture = Object.values(stations)
      .filter((s) => s.trade === key)
      .sort((a, b) => distance(a) - distance(b))[0]
    const views = { recipes: 'Recettes', talents: 'Talents' }
    if (key === 'mine')
      Object.assign(views, { forge: 'Équipement', ...(station ? { salvage: 'Recycler' } : {}) })
    if (key === 'fish') views.collection = 'Collection'
    const view = choose(key, views)
    const xp = profile.trades[key],
      r = rank(xp),
      next = professions.ranks[r - 1]
    element(
      content,
      'h3',
      trade.name + ' · Rang ' + r + (next ? ' · ' + xp + ' / ' + next + ' XP' : ' · Récolte bonifiée'),
    )
    if (!station)
      element(
        content,
        'p',
        trade.hint + ' ' + furniture.name + ' ' + furniture.location + ' · ' + direction(me(), furniture),
      )
    if (key === 'fish' && view === 'recipes') {
      element(
        content,
        'p',
        'Au ponton, transformez les spécimens en écailles pour le vernis. Vos records sont conservés.',
        'guide',
      )
      if (station)
        for (const id of Object.keys(profile.bag).filter((id) => id.startsWith('catch_'))) {
          const line = itemRow(
            content,
            id,
            items[id].name + ' × ' + profile.bag[id],
            'Consomme un spécimen · ' + rarity(id) + ' écailles',
          )
          button(line, 'Écailler', () => action('scale', { item: id }))
        }
    }
    if (view === 'salvage') {
      const gear = Object.keys(profile.bag).filter((id) => items[id].slot)
      if (!gear.length) element(content, 'p', 'Le sac ne contient aucune pièce à recycler.')
      for (const id of gear) {
        const box = itemRow(
          content,
          id,
          items[id].name + ' × ' + profile.bag[id],
          rewards.salvage[rarity(id)] + ' fragment(s) · Recyclage définitif',
        )
        gearInfo(box, id, profile.gear)
        button(box, 'Recycler', (ev) => {
          const b = ev.currentTarget
          b.textContent = 'Confirmer'
          b.onclick = () => action('salvage', { item: id })
        })
      }
      return
    }
    if (view === 'talents') {
      const graph = element(content, 'div', '', 'tree tradeTree')
      professions.nodes[key].forEach((node, index) => {
        const known = knownTrade(profile, key).includes(index)
        const can = canLearnTrade(profile, key, index)
        const b = button(graph, '', () => action('learnTrade', { trade: key, index }), can)
        b.className = known ? 'known' : can ? 'available' : ''
        const top = element(b, 'div', '', 'branch')
        symbol(top, key === 'fish' ? 'fish' : node.unlock ? 'wheat' : 'axe')
        element(top, 'b', node.name)
        element(b, 'p', node.description)
        const prereq =
          !known && node.requires && !node.requires.some((i) => knownTrade(profile, key).includes(i))
        element(
          b,
          'small',
          known
            ? 'Acquis'
            : can
              ? 'Apprendre'
              : node.xp +
                ' XP' +
                (prereq ? ' · ' + node.requires.map((i) => professions.nodes[key][i].name).join(' ou ') : ''),
        )
      })
      return
    }
    const forge = view === 'forge'
    const showAll = forge && choose('forgeFilter', { compatible: 'Ma classe', all: 'Tout' }) === 'all'
    const list = Object.entries(forge ? equipment.recipes : recipes).filter(
      ([id, s]) => s.trade === key && (!forge || showAll || canWear(me().job, id)),
    )
    const readyOnly = choose('availability', { all: 'Toutes les recettes', ready: 'Réalisables' }) === 'ready'
    const ready = ([id, recipe]) =>
      (forge ? r >= recipe.rank : unlockedRecipe(profile, id)) &&
      Object.entries(recipe.cost).every(([k, n]) => (profile.bag[k] || 0) >= n)
    const visible = readyOnly ? list.filter(ready) : list
    if (!visible.length) element(content, 'p', 'Aucune recette réalisable avec vos ingrédients et talents.')
    for (const [item, recipe] of visible.sort(
      (a, b) => Number(ready(b)) - Number(ready(a)) || a[1].rank - b[1].rank,
    )) {
      const s = items[item],
        cost = Object.entries(recipe.cost)
      const locked = forge ? r < recipe.rank : !unlockedRecipe(profile, item)
      const max = Math.min(
        economy.maxQuantity,
        ...cost.map(([id, n]) => Math.floor((profile.bag[id] || 0) / n)),
      )
      const double = item === 'bait' && knownTrade(profile, 'fish').includes(4)
      const box = itemRow(content, item, s.name + (double ? ' × 2' : '') + ' · Rang ' + recipe.rank)
      const copy = box.querySelector('.copy')
      box.classList.add('recipe')
      if (!locked && max) box.classList.add('ready')
      const ingredients = element(copy, 'div', '', 'ingredients')
      for (const [id, n] of cost) {
        const have = profile.bag[id] || 0
        const chip = element(ingredients, 'span', '', have < n ? 'missing' : '')
        chip.title = items[id].name
        itemImage(chip, id).alt = items[id].name
        element(chip, 'b', have + '/' + n)
      }
      if (forge) gearInfo(box, item, profile.gear)
      const sources = cost
        .filter(([id, n]) => (profile.bag[id] || 0) < n)
        .map(([id]) => {
          const craft = recipes[id] || equipment.recipes[id]
          const mob = monsters.find((m) => m.loot === id)
          const special = {
            scale: 'Spécimen au ponton',
            scrap: 'Recyclage à la forge',
            ink: 'Poulpocalypse sous la cascade',
            crown: 'Mini-boss',
            star: 'Désastroïde, collection de pêche ou fusion à la forge',
          }
          const source =
            special[id] ||
            (rewards.trophies.includes(id)
              ? 'Butin rare de votre classe · Boss ou enchères'
              : craft
                ? stations[professions.trades[craft.trade].station].name
                : mob?.name || trades[economy.fields[id]?.trade]?.name || 'Enchères')
          return items[id].name + ' · ' + source
        })
      if (sources.length) {
        const help = element(copy, 'details')
        element(help, 'summary', 'Où trouver les composants ?')
        for (const hint of sources) element(help, 'p', hint)
      }
      const skill = professions.nodes[key].find(
        (node) => node.recipe === item || node.recipes?.includes(item),
      )
      if (locked)
        element(copy, 'small', r < recipe.rank ? 'Rang insuffisant' : 'Talent requis · ' + skill?.name)
      else if (!forge)
        element(copy, 'small', [effect(item), 'Revente ' + s.value + ' or'].filter(Boolean).join(' · '))
      if (!station) continue
      const submit = (quantity) => action(forge ? 'forge' : 'craft', { item, quantity })
      button(box, forge ? 'Forger' : 'Fabriquer', () => submit(1), !locked && max > 0)
      if (!locked && max > 1) {
        const batch = element(box, 'form', '', 'batch')
        const count = element(batch, 'input')
        Object.assign(count, {
          type: 'number',
          step: 1,
          min: 1,
          max,
          value: max,
          required: true,
          ariaLabel: 'Quantité de fabrications · ' + s.name,
        })
        element(batch, 'button', 'Créer le lot')
        batch.onsubmit = (event) => {
          event.preventDefault()
          submit(count.valueAsNumber)
        }
      }
    }
  }
  function switcher(views) {
    const nav = element(content, 'div', '', 'switcher')
    for (const [key, text] of Object.entries(views)) {
      const tab = button(nav, text, () => show(key, merchant))
      tab.setAttribute('aria-pressed', String(key === page))
    }
  }
  function shop() {
    switcher({ buy: 'Acheter', sell: 'Vendre' })
    const selling = page === 'sell'
    if (selling) {
      const sale = Object.keys(profile.bag).filter(
        (k) => items[k].npc === (shops[merchant].branch ?? merchant),
      )
      if (!sale.length) element(content, 'p', 'Aucun objet de cette spécialité dans votre sac.')
      for (const item of sale) {
        const s = items[item]
        const box = itemRow(content, item, s.name + ' × ' + profile.bag[item], effect(item))
        if (s.slot) gearInfo(box, item, profile.gear)
        button(box, 'Vendre · ' + s.value + ' or', () => action('sell', { item }))
      }
      return
    }
    const stockView =
      (shops[merchant].branch ?? merchant) === 'n6'
        ? choose('shop', { mine: 'Ma classe', materials: 'Minerais', all: 'Tout' })
        : 'all'
    for (const item of shops[merchant].stock) {
      if (stockView === 'mine' && !canWear(me().job, item)) continue
      if (stockView === 'materials' && items[item].slot) continue
      const s = items[item],
        price = s.value * economy.shopMarkup
      const box = itemRow(
        content,
        item,
        s.name,
        [
          s.slot ? '' : effect(item),
          items[item].slot ? equipment.slotNames[items[item].slot] : '',
          'En sac · ' + (profile.bag[item] || 0),
        ]
          .filter(Boolean)
          .join('   ·   '),
      )
      if (s.slot) gearInfo(box, item, profile.gear)
      button(box, 'Acheter · ' + price + ' or', () => action('buy', { item }), profile.gold >= price)
    }
  }
  function market() {
    switcher({ market: 'Lots en vente', deposit: 'Déposer' })
    const filter = element(content, 'select')
    filter.ariaLabel = 'Filtrer par objet'
    filter.add(new Option('Tous les objets · Prix unitaire croissant', ''))
    for (const [item, s] of Object.entries(items)) filter.add(new Option(s.name, item))
    filter.value = marketFilter
    filter.onchange = () => {
      marketFilter = filter.value
      render()
    }
    const sorted = lots
      .filter((l) => !marketFilter || l.item === marketFilter)
      .sort((a, b) => a.price / a.quantity - b.price / b.quantity)
    if (!sorted.length)
      element(
        content,
        'p',
        'Aucun lot disponible. Utilisez l’onglet Déposer pour proposer vos objets aux autres joueurs.',
      )
    for (const lot of sorted) {
      const s = items[lot.item],
        mine = lot.owner === me().id
      const box = itemRow(
        content,
        lot.item,
        s.name + ' × ' + lot.quantity,
        lot.name +
          ' · ' +
          (lot.price / lot.quantity).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) +
          ' or / unité · ' +
          lot.price +
          ' or le lot',
      )
      if (s.slot) {
        gearInfo(box, lot.item, profile.gear)
        if (!canWear(me().job, lot.item))
          element(box.querySelector('.copy'), 'small', 'Incompatible avec votre classe')
      }
      button(
        box,
        mine ? 'Retirer' : 'Acheter le lot',
        () => action(mine ? 'cancel' : 'purchase', { id: lot.id }),
        mine || profile.gold >= lot.price,
      )
    }
  }
  function deposit() {
    switcher({ market: 'Lots en vente', deposit: 'Déposer' })
    element(
      content,
      'p',
      'Le lot quitte votre sac jusqu’à la vente ou au retrait. Vos annonces disparaissent à la déconnexion.',
    )
    if (!Object.keys(profile.bag).length) return element(content, 'h3', 'Sac vide')
    const form = element(content, 'form')
    const select = element(form, 'select')
    select.ariaLabel = 'Objet à vendre'
    for (const [key, n] of Object.entries(profile.bag))
      select.add(new Option(items[key].name + ' × ' + n, key))
    function field(name, value, max) {
      const label = element(form, 'label', name)
      const input = element(label, 'input')
      Object.assign(input, { type: 'number', value, min: 1, max, step: 1, required: true })
      return input
    }
    const qty = field('Quantité', 1, economy.maxQuantity),
      price = field('Prix du lot en or', 1, economy.maxPrice)
    select.onchange = () => {
      qty.max = Math.min(profile.bag[select.value], economy.maxQuantity)
      qty.value = 1
      price.value = items[select.value].value
    }
    select.onchange()
    element(form, 'button', 'Déposer le lot')
    form.onsubmit = (e) => {
      e.preventDefault()
      action('list', { item: select.value, quantity: qty.valueAsNumber, price: price.valueAsNumber })
    }
    element(
      content,
      'h3',
      'Mes lots · ' + lots.filter((l) => l.owner === me().id).length + ' / ' + economy.maxLots,
    )
    for (const l of lots.filter((l) => l.owner === me().id)) {
      const box = itemRow(content, l.item, items[l.item].name + ' × ' + l.quantity, l.price + ' or')
      button(box, 'Retirer', () => action('cancel', { id: l.id }))
    }
  }
  function render() {
    const top = content.scrollTop
    $('gold').textContent = profile.gold + ' or'
    const shopInfo = shops[merchant]
    const station = stations[merchant]
    const chest = page === 'chest' || page === 'roomChest'
    const title = station
      ? station.name
      : merchant
        ? npcName(merchant)
        : page === 'chest'
          ? 'Coffre de guilde'
          : page === 'roomChest'
            ? 'Coffre de chambre'
            : pages[page] || 'Guilde'
    $('bookTitle').textContent = title
    $('bookSection').textContent = station
      ? trades[station.trade].name + ' · Atelier'
      : merchant
        ? shopInfo.name + ' · ' + (shopInfo.town ?? (shopInfo.branch ? 'Soléclat' : 'Fort-Givre'))
        : chest
          ? 'Maison de guilde'
          : classes[me().job].name + ' · Niveau ' + level
    $('resident').hidden = !merchant || !!station
    if (merchant && !station) {
      if (!portraits.has(merchant)) portraits.set(merchant, portrait(npcs[Number(merchant.slice(1))]))
      $('resident').src = portraits.get(merchant)
    }
    const tabs =
      station || chest
        ? {}
        : !merchant
          ? pages
          : {
              quests: 'Quêtes',
              buy: 'Boutique',
              ...((shopInfo.branch ?? merchant) === 'n2'
                ? { market: 'Hôtel des ventes', reset: 'Talents' }
                : {}),
              ...(merchant === 'n5' ? { familiar: 'Familier' } : {}),
            }
    const section = ['contracts', 'home', 'treasury'].includes(page)
      ? 'u'
      : page === 'sell'
        ? 'buy'
        : page === 'deposit'
          ? 'market'
          : page
    panel.dataset.section = section
    panel.classList.toggle('journal', !merchant && !chest)
    $('pages').replaceChildren()
    const symbols = {
      ...tools,
      quests: 'book',
      buy: 'bag',
      market: 'scales',
      reset: 'talent',
      familiar: 'fur',
    }
    for (const [key, name] of Object.entries(tabs)) {
      const tab = button($('pages'), '', () => show(key, merchant))
      tab.innerHTML = icon(symbols[key])
      element(tab, 'span', name)
      if (!merchant) element(tab, 'kbd', key.toUpperCase())
      tab.setAttribute('aria-pressed', String(key === section))
      if (key === 'quests') tab.classList.toggle('ready', readyFor(merchant))
      tab.ariaLabel = name
    }
    const activeTab = $('pages').querySelector('[aria-pressed=true]')
    activeTab?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    content.replaceChildren()
    drawMap = null
    drawHero = null
    updateInventory = null
    const guild = () => teamPage(content, 'guild', social, me(), all, send, show, page, profile, choose)
    const chestView = () => {
      const team = social?.guild
      const manager =
        team &&
        (team.leader === me().id || team.members.some((m) => m.id === me().id && m.role === 'Officier'))
      if (team) chestPage(content, team, me(), send, manager, profile)
    }
    const draw = {
      g: () => teamPage(content, 'party', social, me(), all, send, show, page, profile),
      u: guild,
      contracts: guild,
      treasury: guild,
      chest: chestView,
      roomChest: chestView,
      l: () =>
        choose('collection', { fish: 'Poissons', hunt: 'Tableau de chasse' }) === 'hunt'
          ? huntingJournal(content, profile)
          : fishJournal(content, profile, choose, action),
      c: () => {
        drawMap = atlas(
          content,
          me,
          () => allies,
          all,
          mapTarget,
          () => profile.relays,
          profile.lairs,
          () => profile.activities,
          (index) => {
            action('travel', { index })
            app.open('')
          },
        )
      },
      i: () => {
        updateInventory = inventory(content, profile, me().job, { action, effect, equipButton, npcName })
      },
      k: gear,
      f: familiar,
      familiar,
      home: guild,
      t: tree,
      h: () => {
        drawHero = mountJournal(content, renderer, me(), profile, mountView, {
          summon(index) {
            app.open('')
            app.ride(index)
          },
          favorite: (index) => send({ op: 'favoriteMount', index }),
          quests() {
            filters.set('j/quests', 'active')
            filters.set('j/mission', 'mount')
            show('j')
          },
        })
      },
      j: questList,
      m: tradePage,
      craft: () => tradePage(merchant),
      market,
      deposit,
      buy: shop,
      sell: shop,
      quests: () => questList(merchant),
      reset: () => {
        const box = row(
          content,
          'talent',
          'Redistribution des points',
          'Récupérez gratuitement vos points de talent hors combat. Les compétences apprises seront oubliées.',
        )
        button(box, 'Réinitialiser mes talents', () => action('reset'), !!profile.learned.length)
      },
    }
    draw[page]()
    content.scrollTop = top
  }
  function show(key, npc = null, point = null) {
    if (!profile || !me()?.hp || (app.menu && app.menu !== 'book')) return
    if (key === 'h' && (page !== key || panel.hidden)) mountView.index = null
    app.open('book')
    page = key
    mapTarget = point
    merchant = npc
    content.scrollTop = 0
    $('feedback').textContent = ''
    render()
  }
  function sync(msg) {
    const p = me()
    if (msg.allies) {
      allies = msg.allies
      partyFrames(allies, app.ally)
    }
    if (msg.social) {
      social = msg.social
      shortcuts.g.classList.toggle('ready', !!social.partyInvite)
      shortcuts.u.classList.toggle(
        'ready',
        !!social.guildInvite || !!social.guild?.counts.some((n, i) => n === socialRules.contracts[i].count),
      )
    }
    profile = msg.profile ?? profile
    lots = msg.lots ?? lots
    const changed = level !== p.level || currentWorld !== p.world
    currentWorld = p.world
    level = p.level
    if (msg.profile || changed) {
      shortcuts.t.classList.toggle('ready', points(level, profile.learned) > 0)
      shortcuts.j.classList.toggle(
        'ready',
        p.world !== 'plelan' && profile.quests.some((n, i) => n === quests[i].count),
      )
    }
    if (msg.profile || msg.entities.some((e) => e.kind === 'npc')) {
      for (const npc of all.values())
        if (npc.kind === 'npc') {
          npc.label.classList.toggle('questReady', readyFor(npc.id))
        }
    }
    if (!panel.hidden) {
      const teamView = ['u', 'g', 'contracts', 'home', 'treasury', 'chest', 'roomChest'].includes(page)
      if (page === 'c') {
        if (msg.social && msg.allies) render()
      } else if (page === 'h') {
        if (msg.profile || changed || p.mount !== mountView.riding || p.gm !== mountView.gm) render()
      } else if (page === 'i' && updateInventory) {
        if (msg.profile || changed) {
          $('gold').textContent = profile.gold + ' or'
          $('bookSection').textContent = classes[p.job].name + ' · Niveau ' + level
          updateInventory(profile, p.job)
        }
      } else if (teamView) {
        if (msg.social || changed || msg.profile) {
          const field = content.querySelector('input')
          const name = field?.value,
            typing = field === document.activeElement
          render()
          const input = content.querySelector('input')
          if (input && field && (typing || page === 'u' || page === 'treasury')) {
            input.value = name
            if (typing) input.focus()
          }
        }
      } else if (msg.profile || changed || (msg.lots && page === 'market')) render()
    }
    if (nearWell(p) >= 0) {
      near = { kind: 'dungeon' }
      $('near').hidden = !!app.menu || !p.hp
      $('near').disabled = false
      $('near').textContent =
        'E · Puits oublié · ' + expeditions.waves + ' vagues · ' + expeditions.duration + ' s'
      return
    }
    if (p.dungeon || atDungeonDoor(p)) {
      near = atDungeonDoor(p) ? { kind: 'dungeon' } : null
      $('near').hidden = !near || !!app.menu || !p.hp
      $('near').disabled = false
      $('near').textContent = p.dungeon
        ? p.rift
          ? 'E · Sortir du puits'
          : 'E · Sortir de la grotte'
        : 'E · Grotte des marées · Niv. ' + raid.dungeon.level
      return
    }
    if (atGuildDoor(p)) {
      near = { kind: 'door' }
      $('near').hidden = !!app.menu || !p.hp
      $('near').disabled = false
      $('near').textContent = 'E · Maison de guilde'
      return
    }
    if (p.instance) {
      let spot = houseSpot(p)
      if (spot === 'roomChest') {
        const slot = social?.guild?.homes[p.homeIndex]?.rooms[p.room]
        if (!slot?.mine) spot = null
      }
      near = spot ? { kind: spot } : null
      $('near').hidden = !near || !!app.menu || !p.hp
      $('near').disabled = false
      if (near)
        $('near').textContent = {
          chest: 'E · Coffre de guilde',
          roomChest: 'E · Coffre de chambre',
          stairs: 'E · Escalier',
          exit: 'E · Sortir',
        }[spot]
      return
    }
    const stop = nearRelay(p)
    if (stop >= 0) {
      near = { kind: 'relay', ...relays[stop] }
      $('near').hidden = !!app.menu || !p.hp
      $('near').disabled = false
      $('near').textContent = 'E · Relais de voyage'
      return
    }
    near = null
    let best = Infinity
    const activity = localActivity(p, profile.activities)
    if (activity) {
      for (const prop of availableSteps(activity, activityState(activity, profile.activities))) {
        if (!canUseProp(p, prop)) continue
        best = Math.hypot(prop.x - p.x, prop.z - p.z)
        near = { ...prop, kind: 'activity' }
      }
    }
    for (const e of all.values()) {
      if (e.cutter || !e.hp || !['npc', 'node', 'station'].includes(e.kind) || !canInteract(p, e)) continue
      const d = Math.hypot(p.x - e.x, p.z - e.z)
      if (d < best) {
        best = d
        near = e
      }
    }
    $('near').hidden = !near || !!app.menu || !p.hp
    if (near) {
      $('near').disabled = near.kind === 'node' && p.gathering > 0
      const text =
        ($('near').disabled ? p.gathering.toFixed(1) + ' s · ' : 'E · ') +
        (near.kind === 'activity'
          ? near.label
          : near.kind === 'station'
            ? 'Atelier · ' + near.name
            : near.kind === 'npc'
              ? shops[near.id].name + ' · ' + near.name
              : ({ lumber: 'Couper · ', farm: 'Moissonner · ', fish: 'Pêcher · ', mine: 'Miner · ' }[
                  economy.fields[near.item].trade
                ] || 'Récolter · ') + near.name)
      if ($('near').textContent !== text) $('near').textContent = text
    }
  }
  function interact() {
    if (near && $('near').disabled) return
    if (near) {
      app.stopMoving()
      if (near.kind === 'activity') return action('activity', { index: near.index, slot: near.slot })
      if (near.kind === 'relay') return show('c', null, near)
      if (near.kind === 'door') return send({ op: 'house', action: 'enter', index: 0 })
      if (near.kind === 'exit') return send({ op: 'house', action: 'exit' })
      if (near.kind === 'dungeon') return send({ op: 'dungeon' })
      if (near.kind === 'chest') return show('chest')
      if (near.kind === 'roomChest') return show('roomChest')
      if (near.kind === 'stairs') return app.open('stairs')
      send({ op: 'auto', target: near.id })
    } else toast('Approchez-vous d’un habitant ou d’une ressource.')
  }
  $('near').onclick = interact
  return {
    sync,
    interact,
    get allies() {
      return allies
    },
    refreshMap() {
      if (!panel.hidden) {
        drawMap?.()
        drawHero?.()
      }
    },
    get profile() {
      return profile
    },
    get social() {
      return social
    },
    get players() {
      return social?.players || []
    },
    toggle(key) {
      if (!panel.hidden && page === key) app.open('')
      else show(key)
    },
    visit(npc) {
      if (stations[npc]) return show('craft', npc)
      if (npc === socialRules.hall) return show(social.guild ? 'contracts' : 'u')
      if (npc === 'n5') return show(readyFor(npc) ? 'quests' : 'familiar', npc)
      show(
        readyFor(npc) || shops[npc]?.town || npc === 'n3'
          ? 'quests'
          : (shops[npc]?.branch ?? npc) === 'n2'
            ? 'market'
            : 'buy',
        npc,
      )
    },
    clear() {
      mountView.index = null
      fitting.slot = null
      mark(null)
      profile = lots = level = near = social = drawHero = drawMap = null
      allies = []
      partyFrames(allies)
      marketFilter = ''
      updateInventory = null
      filters.clear()
      content.replaceChildren()
    },
  }
}
