import { teamPage, partyFrames } from './social.js'
import { atlas } from './atlas.js'
import { element, button, row, symbol } from './ui.js'
import socialRules from '../config/social.json' with { type: 'json' }
import { $, toast } from './hud.js'
import { icon, icons } from './icons.js'
import { canInteract, npcs } from '../shared/world.js'
import { canLearn, rank, activeQuest, points } from '../shared/rules.js'
import { items } from '../shared/items.js'
import { equipment, canWear, gearBonus } from '../shared/equipment.js'
import { professions, canLearnTrade, knownTrade, unlockedRecipe } from '../shared/professions.js'
import familiars from '../config/familiars.json' with { type: 'json' }
import economy from '../config/economy.json' with { type: 'json' }
import skills from '../config/skills.json' with { type: 'json' }
import classes from '../config/classes.json' with { type: 'json' }
import talents from '../config/talents.json' with { type: 'json' }
import quests from '../config/quests.json' with { type: 'json' }
import raid from '../config/raid.json' with {type:'json'}
import bosses from '../config/bosses.json' with { type: 'json' }
const { trades, shops, recipes, stations } = economy
const pages = {
  i: 'Inventaire',
  k: 'Équipement',
  j: 'Quêtes',
  t: 'Talents',
  m: 'Métiers',
  f: 'Familier',
  g: 'Groupe',
  u: 'Guilde',
  c: 'Carte',
}
const tools = { i: 'bag', k: 'sword', j: 'book', t: 'talent', m: 'axe', f: 'fur', g: 'group', u: 'guild', c: 'map' }
const npcName = (id) => npcs[Number(id.slice(1))].name
function direction(p, dest) {
  const x = dest.x - p.x,
    z = dest.z - p.z
  const side = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest']
  return (
    Math.round(Math.hypot(x, z)) + ' m · ' + side[(Math.round((Math.atan2(x, -z) * 4) / Math.PI) + 8) % 8]
  )
}

export function journal(app, send, me, all, portrait) {
  const portraits = new Map()
  const readyFor = (npc) => quests.some((q, i) => q.npc === npc && profile.quests[i] === q.count)
  const content = $('content'),
    panel = $('book')
  let social,
    allies = [],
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
    near,
    marketFilter = ''
  const action = (action, data = {}) => send({ op: 'action', action, target: merchant, ...data })
  $('closeBook').onclick = () => app.open('')
  panel.onmousedown = (e) => {
    if (e.target === panel) app.open('')
  }
  const shortcuts = {}
  for (const [key, name] of Object.entries(pages)) {
    if (key === 'c') continue
    const b = button($('tools'), '', () => app.book(key))
    b.title = b.ariaLabel = name + ' · ' + key.toUpperCase()
    b.innerHTML = icon(tools[key])
    element(b, 'small', key.toUpperCase())
    shortcuts[key] = b
  }
  function effect(item) {
    const s = items[item]
    return [
      s.heal ? '+' + s.heal + ' PV' : '',
      s.energy ? '+' + s.energy + ' ' + classes[me().job].resource.toLowerCase() : '',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  function inventory() {
    element(
      content,
      'p',
      'Le butin rejoint votre sac automatiquement. Repas espacés de ' + economy.foodDelay + ' s.',
    )
    if (!Object.keys(profile.bag).length) element(content, 'h3', 'Votre sac est vide')
    for (const [item, count] of Object.entries(profile.bag)) {
      const s = items[item],
        bonus = effect(item)
      const box = row(
        content,
        s.icon,
        s.name + ' × ' + count,
        [bonus, npcName(s.npc) + ' · ' + s.value + ' or / unité'].filter(Boolean).join(' · '),
      )
      if (bonus) button(box, 'Consommer', () => action('eat', { item }))
      if (bonus) button(box, profile.consumable === item ? 'Assigné · 5' : 'Barre · 5', () => action('bind', { item }))
      if (s.slot && canWear(me().job, item)) button(box, 'Équiper', () => action('equip', { item }))
    }
  }
  function gear() {
    const bonus = gearBonus(profile.gear)
    element(
      content,
      'p',
      'Les pièces suivent votre classe. L’arme est obligatoire pour le style de combat. Bonus actuels · ' +
        [
          bonus.hp ? '+' + bonus.hp + ' PV' : '',
          bonus.damage ? '+' + bonus.damage + ' dégâts' : '',
          bonus.armor ? '+' + Math.round(bonus.armor * 100) + ' % armure' : '',
          bonus.resource ? '+' + bonus.resource + ' ressource' : '',
          bonus.heal ? '+' + bonus.heal + ' soins' : '',
          bonus.crit ? '+' + Math.round(bonus.crit * 100) + ' % critique' : '',
        ]
          .filter(Boolean)
          .join(' · ') || 'Aucun bonus d’équipement.',
    )
    const doll = element(content, 'div', '', 'gear')
    for (const slot of equipment.slots) {
      const id = profile.gear[slot]
      const spec = id && items[id]
      const box = row(
        doll,
        spec?.icon || 'bag',
        equipment.slotNames[slot],
        spec ? spec.name : 'Vide',
      )
      if (id) button(box, 'Retirer', () => action('unequip', { slot }))
    }
    element(content, 'h3', 'Dans le sac')
    const wearable = Object.keys(profile.bag).filter((id) => items[id].slot && canWear(me().job, id))
    if (!wearable.length) element(content, 'p', 'Aucun équipement compatible dans le sac.')
    for (const id of wearable) {
      const spec = items[id]
      const box = row(content, spec.icon, spec.name, equipment.slotNames[spec.slot])
      button(box, 'Équiper', () => action('equip', { item: id }))
    }
  }
  function familiar() {
    const pet = [...all.values()].find((e) => e.kind === 'pet' && e.owner === me().id)
    const out = profile.petOut !== false && !!pet
    const tasks = profile.petTasks || { attack: true, gather: false, guard: true }
    element(
      content,
      'p',
      'Invoquez ou révoquez votre compagnon, puis choisissez ses tâches. L’attaque des monstres que vous visez est active par défaut. La récolte reste désactivée tant que vous ne l’activez pas. S’il tombe, Joël le soigne à l’infirmerie.',
    )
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
      out ? 'Présent à vos côtés' : 'Révoqué',
    )
    if (out) button(presence, 'Révoquer', () => action('dismiss'))
    else button(presence, 'Invoquer', () => action('summon', { key: profile.familiar }))
    if (pet?.dead || pet?.hp === 0)
      button(content, 'Ranimer chez Joël', () => action('revivePet'), all.has('n5') && canInteract(me(), all.get('n5')))
    element(content, 'h3', 'Tâches')
    for (const [key, title, hint, node] of [
      ['attack', 'Attaquer', 'Le familier frappe le monstre que vous attaquez.', 0],
      ['gather', 'Récolter', 'Le familier ramasse une ressource proche.', 1],
      ['guard', 'Garder', 'Le familier attire un monstre qui vous vise.', 4],
    ]) {
      const learned = profile.petLearned.includes(node)
      const box = row(content, 'talent', title, hint)
      element(box.querySelector('.copy'), 'small', learned ? (tasks[key] ? 'Activée' : 'Désactivée') : 'Talent requis')
      button(box, tasks[key] ? 'Désactiver' : 'Activer', () => action('petTask', { task: key, on: !tasks[key] }), learned)
    }
    element(content, 'h3', 'Compagnons')
    for (const key of profile.familiars) {
      const spec = familiars.kinds[key]
      const current = out && key === profile.familiar
      const box = row(content, 'fur', spec.name, current ? 'Invoqué' : 'Disponible')
      if (!current) button(box, 'Invoquer', () => action('summon', { key }))
    }
    element(content, 'h3', 'Arbre du familier')
    familiars.nodes.forEach((node, index) => {
      const known = profile.petLearned.includes(index)
      const can = !known && me().level >= node.level && (!node.requires || node.requires.some((id) => profile.petLearned.includes(id)))
      const box = row(content, 'talent', node.name, node.description)
      element(box.querySelector('.copy'), 'small', known ? 'Acquis' : can ? 'Apprendre' : 'Verrouillé · Niv. ' + node.level)
      if (can) button(box, 'Apprendre', () => action('learnPet', { index }))
    })
  }
  function tree() {
    const { learned } = profile,
      job = me().job,
      spells = skills[job]
    element(
      content,
      'p',
      classes[job].name + ' · Niveau ' + level + ' · Points disponibles ' + points(level, learned),
    )
    const graph = element(content, 'div', '', 'tree')
    row(graph, icons[job][0], spells[0].name, spells[0].description+' · Touche 1 · Acquis').classList.add('root')
    talents.nodes.forEach((node, index) => {
      const known = learned.includes(index),
        can = canLearn(level, learned, index)
      const ability = node.skill ? spells[node.skill] : talents.passives[job][node.passive]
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
        type + ' · Niv. ' + node.level + ' · ' + (known ? 'Acquis' : can ? 'Apprendre' : 'Verrouillé'),
      )
    })
    element(
      content,
      'p',
      'Chaque talent coûte un point. Suivez une branche pour accéder à son passif. Un seul passif suffit pour débloquer la compétence finale au niveau 5. Les niveaux 6 à 10 ouvrent cinq talents de plus. Ilwen rend vos points gratuitement.',
    )
  }
  function questList(npc) {
    const relevant = quests
      .map((q, index) => ({ ...q, index, counted: profile.quests[index] }))
      .filter((q) => !npc || q.npc === npc)
    const active = relevant.filter((q) => activeQuest(profile.quests, q.index))
    const done = relevant.filter((q) => q.counted === -1)
    if (npc) {
      element(content, 'p', shops[npc].greeting, 'greeting')
      if (!active.length)
        element(
          content,
          'p',
          done.length === relevant.length
            ? 'Vous avez terminé toutes mes quêtes. Merci pour votre aide !'
            : 'Revenez après avoir progressé dans votre journal.',
        )
    }
    for (const ready of [true, false]) {
      const group = active.filter((q) => (q.counted === q.count) === ready)
      if (!group.length) continue
      element(content, 'h3', ready ? 'Récompenses à récupérer' : 'En cours')
      for (const q of group) {
        const point = npcs[Number(q.npc.slice(1))]
        const box = row(content, ready ? 'crown' : 'book', q.name, q.goal)
        box.classList.add('quest')
        box.classList.toggle('complete', ready)
        const copy = box.querySelector('.copy')
        if (!npc)
          element(
            copy,
            'p',
            point.name + ' · ' + direction(me(), point) + (ready ? ' · ' + shops[q.npc].location : ''),
            'guide',
          )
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
      for (const q of relevant.filter((q) => q.counted === 0 && !activeQuest(profile.quests, q.index)))
        row(content, 'book', q.name, 'Après « ' + quests[q.requires].name + ' »').classList.add('later')
    if (done.length) {
      const history = element(content, 'details')
      element(history, 'summary', 'Terminées · ' + done.length + ' / ' + relevant.length)
      for (const q of done) element(history, 'p', '✓ ' + q.name)
    }
    if (npc) return
    if (!done.length)
      element(
        content,
        'p',
        'Les quêtes sont acceptées automatiquement. Parlez aux habitants pour les valider.',
        'guide',
      )
    element(content,'h3','Méga-boss · Niveau 5 · Groupe conseillé')
    row(content,'sun',raid.name,raid.arena+' · '+direction(me(),raid)+' · Trois phases. Évitez les zones rouges.')
    element(content, 'h3', 'Mini-boss · Sortez du cercle rouge avant l’impact')
    for (const boss of bosses.variants)
      row(content, 'crown', boss.name, direction(me(), boss) + ' depuis votre position')
  }
  function tradePage(station) {
    for (const [key, trade] of Object.entries(professions.trades)) {
      const furniture = Object.values(stations).find((s) => s.trade === key)
      if (station && stations[station].trade !== key) continue
      const xp = profile.trades[key],
        r = rank(xp),
        next = professions.ranks[r - 1]
      element(
        content,
        'h3',
        trade.name + ' · Rang ' + r + (next ? ' · ' + xp + ' / ' + next + ' XP' : ' · Récolte bonifiée'),
      )
      element(content, 'p', trade.hint + ' ' + furniture.name + ' ' + furniture.location + ' · ' + direction(me(), furniture))
      const graph = element(content, 'div', '', 'tree')
      professions.nodes[key].forEach((node, index) => {
        const known = knownTrade(profile, key).includes(index)
        const can = canLearnTrade(profile, key, index)
        const b = button(graph, '', () => action('learnTrade', { trade: key, index }), can)
        b.className = known ? 'known' : can ? 'available' : ''
        const top = element(b, 'div', '', 'branch')
        symbol(top, node.unlock ? 'wheat' : 'axe')
        element(top, 'b', node.name)
        element(b, 'p', node.description)
        element(b, 'small', (known ? 'Acquis' : can ? 'Apprendre' : 'Verrouillé') + ' · ' + node.xp + ' XP')
      })
      for (const [item, recipe] of Object.entries(recipes)) {
        if (recipe.trade !== key) continue
        const s = items[item],
          cost = Object.entries(recipe.cost)
        const locked = !unlockedRecipe(profile, item)
        const box = row(
          content,
          s.icon,
          s.name + ' · Rang ' + recipe.rank,
          locked
            ? 'Recette verrouillée dans l’arbre du métier.'
            : cost.map(([k, n]) => items[k].name + ' ' + (profile.bag[k] || 0) + '/' + n).join(' · '),
        )
        element(
          box.querySelector('.copy'),
          'small',
          [effect(item), 'Revente ' + s.value + ' or'].filter(Boolean).join(' · '),
        )
        if (station)
          button(
            box,
            'Fabriquer',
            () => action('craft', { item }),
            !locked && r >= recipe.rank && cost.every(([k, n]) => profile.bag[k] >= n),
          )
      }
      if (key === 'mine') {
        element(content, 'h3', 'Forge d’équipement')
        for (const [item, recipe] of Object.entries(equipment.recipes)) {
          const s = items[item],
            cost = Object.entries(recipe.cost)
          const box = row(
            content,
            s.icon,
            s.name + ' · Rang ' + recipe.rank,
            cost.map(([k, n]) => items[k].name + ' ' + (profile.bag[k] || 0) + '/' + n).join(' · '),
          )
          if (station === 'forge' || stations[station]?.trade === 'mine')
            button(
              box,
              'Forger',
              () => action('forge', { item }),
              r >= recipe.rank && cost.every(([k, n]) => profile.bag[k] >= n),
            )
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
      const sale = Object.keys(profile.bag).filter((k) => items[k].npc === merchant)
      if (!sale.length) element(content, 'p', 'Aucun objet de cette spécialité dans votre sac.')
      for (const item of sale) {
        const s = items[item]
        const box = row(content, s.icon, s.name + ' × ' + profile.bag[item], effect(item))
        button(box, 'Vendre · ' + s.value + ' or', () => action('sell', { item }))
      }
      return
    }
    for (const item of shops[merchant].stock) {
      const s = items[item],
        price = s.value * economy.shopMarkup
      const box = row(
        content,
        s.icon,
        s.name,
        [
          effect(item),
          items[item].slot ? equipment.slotNames[items[item].slot] : '',
          'En sac · ' + (profile.bag[item] || 0),
        ]
          .filter(Boolean)
          .join('   ·   '),
      )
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
      const box = row(
        content,
        s.icon,
        s.name + ' × ' + lot.quantity,
        lot.name +
          ' · ' +
          (lot.price / lot.quantity).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) +
          ' or / unité · ' +
          lot.price +
          ' or le lot',
      )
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
      const box = row(content, items[l.item].icon, items[l.item].name + ' × ' + l.quantity, l.price + ' or')
      button(box, 'Retirer', () => action('cancel', { id: l.id }))
    }
  }
  function render() {
    const top = content.scrollTop
    $('gold').textContent = profile.gold + ' or'
    const shopInfo = shops[merchant]
    const station=stations[merchant]
    const title = station?station.name:merchant ? npcName(merchant) : 'Carnet de voyage'
    $('bookTitle').textContent = title
    $('bookSection').textContent = station?trades[station.trade].name+' · Fort-Givre': merchant
      ? shopInfo.name + ' · Fort-Givre'
      : classes[me().job].name + ' · Niveau ' + level
    $('resident').hidden = !merchant||!!station
    if (merchant&&!station) {
      if (!portraits.has(merchant)) portraits.set(merchant, portrait(npcs[Number(merchant.slice(1))]))
      $('resident').src = portraits.get(merchant)
    }
    const tabs = station?{craft:'Atelier'}:!merchant
      ? pages
      : {
          quests: 'Quêtes',
          buy: 'Boutique',
          ...(merchant === 'n2' ? { market: 'Hôtel des ventes', reset: 'Talents' } : {}),
          ...(merchant === 'n5' ? { familiar: 'Familier' } : {}),
        }
    const section =
      page === 'contracts' || page === 'home' ? 'u' : page === 'sell' ? 'buy' : page === 'deposit' ? 'market' : page
    panel.dataset.section = section
    $('pages').replaceChildren()
    const symbols = {
      ...tools,
      quests: 'book',
      buy: 'bag',
      market: 'scales',
      craft: station?.trade === 'lumber' ? 'axe' : 'wheat',
      reset: 'talent',
      familiar: 'fur',
    }
    for (const [key, name] of Object.entries(tabs)) {
      const tab = button($('pages'), '', () => show(key, merchant))
      tab.innerHTML = icon(symbols[key])
      element(tab, 'span', name)
      tab.setAttribute('aria-pressed', String(key === section))
      if (key === 'quests') tab.classList.toggle('ready', readyFor(merchant))
      tab.ariaLabel = name
    }
    content.replaceChildren()
    drawMap = null
    const guild = () => teamPage(content, 'guild', social, me(), all, send, show, page, profile)
    const draw = {
      g: () => teamPage(content, 'party', social, me(), all, send, show, page, profile),
      u: guild,
      contracts: guild,
      c: () => {
        drawMap = atlas(content, me, () => allies, all)
      },
      i: inventory,
      k: gear,
      f: familiar,
      familiar,
      home: guild,
      t: tree,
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
  function show(key, npc = null) {
    if (!profile || !me()?.hp || (app.menu && app.menu !== 'book')) return
    app.open('book')
    page = key
    merchant = npc
    content.scrollTop = 0
    $('feedback').textContent = ''
    render()
  }
  function sync(msg) {
    const p = me()
    if (msg.allies) {
      allies = msg.allies
      partyFrames(allies,app.ally)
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
    const changed = level !== p.level
    level = p.level
    if (msg.profile || changed) {
      shortcuts.t.classList.toggle('ready', points(level, profile.learned) > 0)
      shortcuts.j.classList.toggle(
        'ready',
        profile.quests.some((n, i) => n === quests[i].count),
      )
    }
    if (msg.profile || msg.entities.some((e) => e.kind === 'npc')) {
      for (const npc of all.values())
        if (npc.kind === 'npc') {
          npc.label.classList.toggle('questReady', readyFor(npc.id))
        }
    }
    if (!panel.hidden) {
      const teamView = ['u', 'g', 'contracts', 'home'].includes(page)
      if (page === 'c') {
        if (msg.social && msg.allies) render()
      } else if (teamView) {
        if (msg.social || changed || msg.profile) {
          const field = content.querySelector('input')
          const name = field?.value,
            typing = field === document.activeElement
          render()
          const input = content.querySelector('input')
          if (input && field) {
            input.value = name
            if (typing) input.focus()
          }
        }
      } else if (msg.profile || changed || (msg.lots && page === 'market')) render()
    }
    near = null
    let best = Infinity
    for (const e of all.values()) {
      if (e.cutter || !e.hp || !['npc', 'node','station'].includes(e.kind) || !canInteract(p, e)) continue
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
        (near.kind==='station'?'Atelier · '+near.name:near.kind === 'npc'
          ? shops[near.id].name + ' · ' + near.name
          : (({ lumber: 'Couper · ', farm: 'Moissonner · ', fish: 'Pêcher · ', mine: 'Miner · ' }[
              economy.fields[near.item].trade
            ] || 'Récolter · ') + near.name))
      if ($('near').textContent !== text) $('near').textContent = text
    }
  }
  function interact() {
    if (near && $('near').disabled) return
    if (near) {
      app.stopMoving()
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
      if (!panel.hidden) drawMap?.()
    },
    get profile() {
      return profile
    },
    get players() {
      return social?.players || []
    },
    toggle(key) {
      if (!panel.hidden && page === key) app.open('')
      else show(key)
    },
    visit(npc) {
      if(stations[npc])return show('craft',npc)
      if (npc === socialRules.hall) return show(social.guild ? 'contracts' : 'u')
      if (npc === 'n5') return show(readyFor(npc) ? 'quests' : 'familiar', npc)
      show(readyFor(npc) || npc === 'n3' ? 'quests' : npc === 'n2' ? 'market' : 'buy', npc)
    },
    clear() {
      profile = lots = level = near = social = drawMap = null
      allies = []
      partyFrames(allies)
      marketFilter = ''
      content.replaceChildren()
    },
  }
}
