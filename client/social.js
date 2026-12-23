import { $ } from './hud.js'
import { itemImage } from './item-art.js'
import { element, button, row } from './ui.js'
import classes from '../config/classes.json' with { type: 'json' }
import rules from '../config/social.json' with { type: 'json' }
import { guildRank } from '../shared/social.js'
import { npcs, canInteract, atGuildDoor } from '../shared/world.js'
import { items } from '../shared/items.js'

export function partyFrames(allies, select) {
  const parent = $('allies')
  while (parent.children.length > allies.length) parent.lastChild.remove()
  allies.forEach((a, i) => {
    const resource = classes[a.job].resource
    let box = parent.children[i]
    if (!box) {
      box = element(parent, 'div', '', 'frame')
      element(box, 'b', i + 1)
      const stats = element(box, 'div', '', 'stats')
      element(stats, 'strong')
      for (let j = 0; j < 2; j++) {
        const bar = element(stats, 'div', '', 'bar')
        element(bar, 'i')
        element(bar, 'small')
      }
    }
    box.onclick = () => select(a.id)
    box.title = 'Cibler ' + a.name
    box.querySelector('strong').textContent = classes[a.job].name + ' · Niv. ' + a.level + ' · ' + a.name
    box.classList.toggle('fallen', !a.hp)
    const bars = box.querySelectorAll('.bar')
    bars[1].style.setProperty('--bar', ['#d4523f', '#307ac6', '#d7ad31', '#307ac6'][a.job])
    for (const [j, label, value, max] of [
      [0, 'PV', a.hp, a.maxHp],
      [1, resource, a.resource, a.maxResource],
    ]) {
      bars[j].firstChild.style.width = (100 * value) / max + '%'
      bars[j].lastChild.textContent = label + ' ' + value + ' / ' + max
    }
  })
}

function treasury(content, team, send, profile) {
  row(
    content,
    'scales',
    'Fonds disponibles · ' + team.gold + ' or',
    'Dons reçus ' + team.donations + ' or · Commissions ' + team.commissions + ' or',
  )
  element(
    content,
    'p',
    'Les marchands versent à la guilde ' +
      Math.round(rules.salesShare * 100) +
      ' % de chaque vente, arrondis à l’or inférieur avec un minimum de 1 or. Votre prix de vente reste entier.',
    'guide',
  )
  const form = element(content, 'form')
  const input = element(element(form, 'label', 'Don en or'), 'input')
  Object.assign(input, {
    type: 'number',
    min: 1,
    max: profile.gold,
    step: 1,
    value: Math.min(profile.gold, 5),
    required: true,
  })
  element(form, 'button', 'Verser au coffre').disabled = !profile.gold
  element(content, 'p', 'Don définitif. Les fonds servent à acheter la maison et ses améliorations.')
  form.onsubmit = (e) => {
    e.preventDefault()
    send({ op: 'house', action: 'donate', quantity: input.valueAsNumber })
  }
}

function roomList(content, guild, home, manager, info, house) {
  const named = (id) =>
    guild.members.find((m) => m.key === id || m.id === id)?.name ||
    info.players.find((m) => m.id === id)?.name ||
    id
  if (manager) {
    const room = rules.upgrades.room
    button(
      content,
      'Acheter une chambre · ' + room.cost + ' or',
      () => house('buy', { upgrade: 'room' }),
      home.rooms.length < room.max && guild.gold >= room.cost,
    )
  }
  element(content, 'h3', 'Chambres · ' + home.rooms.length)
  home.rooms.forEach((slot, index) => {
    const box = row(
      content,
      'group',
      'Chambre ' + (index + 1),
      (slot.owner ? named(slot.owner) : 'Libre') + (slot.chest ? ' · Coffre' : ''),
    )
    if (manager && !slot.chest)
      button(box, 'Coffre · ' + rules.upgrades.roomStorage.cost + ' or', () =>
        house('buy', { upgrade: 'roomStorage', room: index }),
      )
    if (manager) {
      const select = element(box, 'select')
      select.ariaLabel = 'Attribuer la chambre ' + (index + 1)
      select.add(new Option('Libre', ''))
      for (const member of guild.members) select.add(new Option(member.name, member.key))
      select.value = slot.owner || ''
      select.onchange = () => house('assign', { room: index, target: select.value || null })
    }
  })
}

function housePage(content, guild, p, send, manager, info, profile, show, choose) {
  const index = p.homeIndex ?? 0
  const house = (action, data = {}) => send({ op: 'house', action, index, ...data })
  if (p.dungeon) return element(content, 'p', 'Sortez de la grotte pour accéder à la maison.')
  if (!p.instance) {
    element(content, 'h3', 'Maison · Coffre ' + guild.gold + ' or')
    const { door } = rules.house
    const here = atGuildDoor(p)
    const box = row(
      content,
      'guild',
      'Portail des guildes · ' + Math.round(Math.hypot(p.x - door.x, p.z - door.z)) + ' m',
      here
        ? 'Appuyez sur E pour entrer dans la maison.'
        : 'Au sud-est de la place, suivez le symbole ⌂ rose. Appuyez sur E sous les bannières.',
    )
    button(box, 'Voir la carte', () => show('c', null, door))
    const home = guild.homes[0]
    if (home) {
      const line = row(
        content,
        'ward',
        'Maison de guilde',
        home.rooms.length + ' chambre(s) · ' + home.stashes * rules.house.slots + ' emplacements communs',
      )
      button(line, 'Entrer', () => house('enter', { index: 0 }), here)
      roomList(content, guild, home, manager, info, house)
    }
    const spec = rules.upgrades.house
    if (!home) {
      const next = row(
        content,
        'guild',
        spec.name + ' · ' + spec.cost + ' or',
        'Maison privée de guilde et réserve commune incluse.',
      )
      if (manager)
        button(next, 'Acheter', () => house('buy', { upgrade: 'house', index: 0 }), guild.gold >= spec.cost)
      if (guild.gold < spec.cost)
        element(
          content,
          'p',
          'Il manque ' + (spec.cost - guild.gold) + ' or. Les membres peuvent contribuer dans Trésorerie.',
        )
    }
    return
  }
  const team = guild.homes[index]
  row(content, 'guild', 'Maison de guilde', 'Seuls les membres de votre guilde peuvent entrer.')
  element(
    content,
    'p',
    'Les coffres s’ouvrent à côté des meubles. L’escalier mène aux chambres. La porte du hall permet de sortir.',
    'guide',
  )
  if (team) roomList(content, guild, team, manager, info, house)
}
export function chestPage(content, guild, p, send, manager, profile) {
  const index = p.homeIndex ?? 0
  const house = (action, data = {}) => send({ op: 'house', action, index, ...data })
  const team = guild.homes[index]
  if (p.room == null) {
    const capacity = team.stashes * rules.house.slots
    element(content, 'h3', 'Réserve commune · ' + Object.keys(team.stash || {}).length + ' / ' + capacity)
    storage(content, profile, team.stash, house, capacity)
    const spec = rules.upgrades.stash
    if (manager && team.stashes < spec.max)
      button(
        content,
        'Agrandir de ' + rules.house.slots + ' places · ' + spec.cost + ' or',
        () => house('buy', { upgrade: 'stash' }),
        guild.gold >= spec.cost,
      )
    return
  }
  const slot = team.rooms[p.room]
  element(content, 'h3', 'Chambre ' + (p.room + 1))
  if (!slot?.mine) return
  if (!slot.chest) {
    const spec = rules.upgrades.roomStorage
    if (manager)
      button(
        content,
        'Installer le coffre · ' + spec.cost + ' or',
        () => house('buy', { upgrade: 'roomStorage', room: p.room }),
        guild.gold >= spec.cost,
      )
    else element(content, 'p', 'Demandez à un responsable de la guilde d’installer le coffre.', 'guide')
    return
  }
  storage(content, profile, slot.bag, house, rules.house.roomSlots, p.room)
}

function storage(content, profile, bag = {}, house, capacity, room) {
  const grid = element(content, 'div', '', 'chestGrid')
  function side(title, source, deposit) {
    const pane = element(grid, 'div')
    element(pane, 'h3', title)
    const slots = element(pane, 'div', '', 'itemSlots')
    const selected = element(pane, 'p')
    const form = element(pane, 'form')
    const count = element(form, 'input')
    const verb = deposit ? 'Déposer' : 'Retirer'
    Object.assign(count, {
      type: 'number',
      min: 1,
      value: 1,
      step: 1,
      required: true,
      ariaLabel: 'Quantité à ' + verb.toLowerCase(),
    })
    const submit = element(form, 'button', verb)
    let item, active
    function transfer(quantity) {
      const action = deposit ? 'deposit' : 'withdraw'
      house(action + (room === undefined ? 'Stash' : ''), { item, quantity, room })
    }
    const all = button(form, deposit ? 'Tout déposer' : 'Tout retirer', () => transfer(source[item]))
    all.type = 'button'
    form.onsubmit = (e) => {
      e.preventDefault()
      transfer(count.valueAsNumber)
    }
    const entries = Object.entries(source)
    for (const [id, n] of entries) {
      const tile = button(slots, '', () => {
        active?.setAttribute('aria-pressed', 'false')
        active = tile
        tile.setAttribute('aria-pressed', 'true')
        item = id
        const full = deposit && !bag[id] && Object.keys(bag).length >= capacity
        selected.textContent = items[id].name + ' × ' + n + (full ? ' · Coffre plein' : '')
        count.value = 1
        count.max = n
        submit.disabled = all.disabled = count.disabled = full
      })
      tile.title = tile.ariaLabel = items[id].name + ' × ' + n
      itemImage(tile, id)
      element(tile, 'b', n)
      if (!active) tile.click()
    }
    if (!deposit) for (let i = entries.length; i < capacity; i++) element(slots, 'span')
    if (!active) {
      form.remove()
      selected.textContent = deposit ? 'Votre sac est vide.' : 'Ce coffre est vide.'
    }
  }
  side('Mon sac', profile.bag, true)
  side('Stockage', bag, false)
}

export function teamPage(content, kind, info, p, all, send, show, section, profile, choose) {
  const guild = kind === 'guild',
    team = info[kind],
    invite = info[kind + 'Invite']
  const act = (action, data = {}) => send({ op: 'social', kind, action, ...data })
  const hall = npcs[Number(rules.hall.slice(1))]
  const here = all.has(rules.hall) && canInteract(p, all.get(rules.hall))
  const hint =
    'Solveig · Hall des aventuriers · Sud-ouest de la place · ' +
    Math.round(Math.hypot(p.x - hall.x, p.z - hall.z)) +
    ' m'
  const copy = guild ? 'Guilde' : 'Groupe'
  const master = team?.leader === p.id
  const manager = master || team?.members.some((m) => m.id === p.id && m.role === 'Officier')
  const size = rules[kind + 'Size']
  if (invite) {
    const box = row(
      content,
      guild ? 'guild' : 'group',
      invite.name + ' vous invite',
      invite.team + ' · Invitation temporaire',
    )
    box.classList.add('invitation')
    button(box, 'Accepter', () => act('accept', { target: invite.from }))
    button(box, 'Refuser', () => act('decline', { target: invite.from }))
  }
  if (!guild) {
    element(
      content,
      'p',
      'Les alliés en vie à ' +
        rules.xpRadius +
        ' m ou moins du monstre gagnent leur XP complète. Seuls les combattants reçoivent le butin.',
      'greeting',
    )
    if (!team) button(content, 'Créer un groupe', () => act('create'))
  } else if (!team) {
    row(content, 'guild', 'Fonder une guilde', hint)
    element(
      content,
      'p',
      'Accomplissez des contrats ensemble pour remplir le coffre de guilde et gagner de la renommée. Vous pouvez accepter une invitation où que vous soyez.',
    )
    if (here) {
      const form = element(content, 'form')
      const input = element(element(form, 'label', 'Nom de la guilde'), 'input')
      Object.assign(input, {
        required: true,
        minLength: 3,
        maxLength: 24,
        placeholder: '3 à 24 caractères',
        autocomplete: 'off',
      })
      element(form, 'button', 'Fonder la guilde')
      form.onsubmit = (e) => {
        e.preventDefault()
        act('create', { name: input.value })
      }
    } else button(content, 'Situer le hall', () => show('c', null, hall))
  }
  if (guild && team) {
    const rank = guildRank(team.renown),
      reward = rules.ranks[rank - 1],
      next = rules.ranks[rank]
    const switcher = element(content, 'div', '', 'switcher')
    if (section === 'u' || section === 'contracts') {
      const banner = row(
        content,
        'guild',
        team.name + ' · ' + reward.name,
        'Rang ' +
          rank +
          ' · ' +
          team.renown +
          (next ? ' / ' + next.renown : '') +
          ' de renommée · ' +
          (reward.gold ? '+' + reward.gold + ' or par victoire' : 'Prochain rang · +1 or par victoire') +
          ' · Coffre ' +
          (team.gold || 0) +
          ' or',
      )
      banner.classList.add('guildBanner')
      if (next) {
        const meter = element(banner.querySelector('.copy'), 'progress')
        meter.max = next.renown
        meter.value = team.renown
      }
    }
    for (const [key, text] of [
      ['u', 'Membres'],
      ['contracts', 'Contrats'],
      ['treasury', 'Trésorerie'],
      ['home', 'Maison'],
    ]) {
      const tab = button(switcher, text, () => show(key))
      tab.setAttribute('aria-pressed', String(section === key))
    }
    if (section === 'treasury') return treasury(content, team, send, profile)
    if (section === 'home') {
      housePage(content, team, p, send, manager, info, profile, show, choose)
      return
    }
    if (section === 'contracts') {
      element(
        content,
        'p',
        hint + '. Le chef ou un officier peut y valider les contrats. L’or rejoint le coffre de guilde.',
        'guide',
      )
      const view = choose('contracts', { open: 'En cours', locked: 'À débloquer', done: 'Terminés' })
      let shown = 0
      rules.contracts.forEach((q, index) => {
        const count = team.counts[index],
          done = count === -1,
          locked = rank < q.rank
        if (view !== (done ? 'done' : locked ? 'locked' : 'open')) return
        shown++
        const box = row(
          content,
          done ? 'crown' : 'book',
          q.name,
          locked
            ? 'Rang ' + q.rank + ' requis'
            : q.goal + ' · ' + (done ? 'Terminé' : count + ' / ' + q.count),
        )
        box.classList.add('quest')
        box.classList.toggle('complete', count === q.count)
        box.classList.toggle('later', done || locked)
        const copy = box.querySelector('.copy')
        if (!locked && !done) {
          const meter = element(copy, 'progress')
          meter.max = q.count
          meter.value = count
          meter.ariaLabel = q.name
        }
        element(copy, 'small', q.gold + ' or · +' + q.renown + ' de renommée')
        if (count === q.count && manager) button(box, 'Valider', () => act('claim', { index }), here)
      })
      if (!shown) element(content, 'p', 'Aucun contrat dans cette rubrique.')
      return
    }
  }
  if (!team) {
    element(
      content,
      'p',
      guild
        ? 'Les invitations apparaissent ici. La guilde est conservée après une déconnexion.'
        : 'Les invitations apparaissent ici. La déconnexion met fin à votre participation.',
      'guide',
    )
    return
  }
  element(
    content,
    'h3',
    copy + ' · ' + team.members.length + ' / ' + size + ' · Chat ' + (guild ? '/g' : '/p'),
  )
  for (const entry of team.members) {
    const member = guild ? entry : info.players.find((m) => m.id === entry.id)
    const id = guild ? entry.key : entry.id
    const box = row(
      content,
      entry.role === 'Chef' ? 'crown' : 'group',
      member.name + ((guild ? entry.id === p.id : id === p.id) ? ' (vous)' : ''),
      entry.role +
        ' · ' +
        classes[member.job].name +
        ' · Niv. ' +
        member.level +
        (guild && !entry.online ? ' · Hors ligne' : ''),
    )
    const self = guild ? entry.id === p.id : id === p.id
    if (master && !self) {
      const actions = element(box, 'div', '', 'memberActions')
      const cmd = (text, key) => button(actions, text, () => act(key, { target: id }))
      if (guild) entry.role === 'Officier' ? cmd('Rétrograder', 'demote') : cmd('Promouvoir', 'promote')
      cmd('Nommer chef', 'transfer')
      cmd('Exclure', 'kick')
    }
  }
  if (manager && team.members.length < size) {
    element(content, 'h3', 'Inviter un aventurier')
    const candidates = info.players.filter((a) => !a[kind])
    if (!candidates.length) element(content, 'p', 'Aucun aventurier disponible.')
    for (const a of candidates) {
      const box = row(content, null, a.name, classes[a.job].name + ' · Niv. ' + a.level)
      button(box, 'Inviter', () => act('invite', { target: a.id }))
    }
  }
  const last = team.members.length === 1
  const leave = button(
    content,
    guild ? (last ? 'Dissoudre la guilde' : 'Quitter la guilde') : 'Quitter le groupe',
    () => {
      if (guild && last) {
        leave.textContent = 'Confirmer la dissolution'
        leave.onclick = () => act('leave')
      } else act('leave')
    },
  )
  leave.className = 'leaveTeam'
  if (guild)
    element(
      content,
      'p',
      'Un officier peut inviter et valider des contrats. Si le chef quitte la guilde, un officier ou le membre le plus ancien lui succède. Le dernier départ dissout la guilde. Une déconnexion conserve la place du membre.',
      'guide',
    )
}
