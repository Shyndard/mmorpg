import { $ } from './hud.js'
import { element, button, row } from './ui.js'
import classes from '../config/classes.json' with { type: 'json' }
import rules from '../config/social.json' with { type: 'json' }
import { guildRank } from '../shared/social.js'
import { npcs, canInteract, houseAt } from '../shared/world.js'
import { items } from '../shared/items.js'

export function partyFrames(allies,select) {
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
    box.onclick=()=>select(a.id)
    box.title='Cibler '+a.name
    box.querySelector('strong').textContent = classes[a.job].name + ' · Niv. ' + a.level + ' · ' + a.name
    box.classList.toggle('fallen', !a.hp)
    const bars = box.querySelectorAll('.bar')
    bars[1].style.setProperty('--bar', ['#d4523f', '#307ac6', '#d7ad31','#307ac6'][a.job])
    for (const [j, label, value, max] of [
      [0, 'PV', a.hp, a.maxHp],
      [1, resource, a.resource, a.maxResource],
    ]) {
      bars[j].firstChild.style.width = (100 * value) / max + '%'
      bars[j].lastChild.textContent = label + ' ' + value + ' / ' + max
    }
  })
}

function housePage(content, team, p, send, manager, rank, info, profile) {
  const house = (action, data = {}) => send({ op: 'house', action, ...data })
  const inside = houseAt(p.x, p.z) >= 0 && Math.hypot(p.x - rules.house.x, p.z - rules.house.z) <= 8
  const named = (id) => info.players.find((m) => m.id === id)?.name || id
  element(
    content,
    'p',
    'La maison de guilde se trouve au nord-est de Fort-Givre. Les améliorations se paient avec le coffre (' +
      (team.gold || 0) +
      ' or). Entrez dans le bâtiment pour utiliser les coffres.',
    'greeting',
  )
  if (!team.house) {
    const spec = rules.upgrades.house
    const box = row(content, 'guild', spec.name, spec.cost + ' or · Rang ' + spec.rank)
    if (manager) button(box, 'Acheter', () => house('buy', { upgrade: 'house' }), rank >= spec.rank && team.gold >= spec.cost)
    return
  }
  if (manager) {
    const room = rules.upgrades.room
    button(content, 'Acheter une chambre · ' + room.cost + ' or', () => house('buy', { upgrade: 'room' }), team.rooms.length < room.max && team.gold >= room.cost)
    const stash = rules.upgrades.stash
    button(content, 'Ajouter une réserve · ' + stash.cost + ' or', () => house('buy', { upgrade: 'stash' }), team.stashes < stash.max && team.gold >= stash.cost)
  }
  element(content, 'h3', 'Chambres · ' + team.rooms.length)
  team.rooms.forEach((slot, index) => {
    const box = row(
      content,
      'group',
      'Chambre ' + (index + 1),
      (slot.owner ? named(slot.owner) : 'Libre') + (slot.chest ? ' · Coffre' : ''),
    )
    if (manager && !slot.chest)
      button(box, 'Coffre · ' + rules.upgrades.roomStorage.cost + ' or', () => house('buy', { upgrade: 'roomStorage', room: index }))
    if (manager) {
      const select = element(box, 'select')
      select.ariaLabel = 'Attribuer la chambre ' + (index + 1)
      select.add(new Option('Libre', ''))
      for (const member of team.members) select.add(new Option(named(member.id), member.id))
      select.value = slot.owner || ''
      select.onchange = () => house('assign', { room: index, target: select.value || null })
    }
    if (slot.chest && inside && (slot.owner === p.id || manager)) storage(content, profile, slot.bag, house, index)
  })
  if (team.stashes) {
    element(content, 'h3', 'Réserves communes · ' + team.stashes)
    if (inside) storage(content, profile, team.stash || {}, house)
    else element(content, 'p', 'Entrez dans la maison pour ouvrir les réserves.')
  }
}
function storage(content, profile, bag, house, room) {
  const stash = room === undefined
  for (const [item, count] of Object.entries(bag || {})) {
    const box = row(content, items[item]?.icon || 'bag', items[item].name + ' × ' + count, 'Stockage')
    button(box, 'Retirer', () => house(stash ? 'withdrawStash' : 'withdraw', { item, quantity: 1, room }))
  }
  const held = Object.keys(profile?.bag || {})
  if (!held.length) return
  const form = element(content, 'form')
  const select = element(form, 'select')
  for (const item of held) select.add(new Option(items[item].name, item))
  element(form, 'button', 'Déposer')
  form.onsubmit = (e) => {
    e.preventDefault()
    house(stash ? 'depositStash' : 'deposit', { item: select.value, quantity: 1, room })
  }
}

export function teamPage(content, kind, info, p, all, send, show, section, profile) {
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
    } else button(content, 'Situer le hall', () => show('c'))
  }
  if (guild && team) {
    const rank = guildRank(team.renown),
      reward = rules.ranks[rank - 1],
      next = rules.ranks[rank]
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
    const switcher = element(content, 'div', '', 'switcher')
    for (const [key, text] of [
      ['u', 'Membres'],
      ['contracts', 'Contrats'],
      ['home', 'Maison'],
    ]) {
      const tab = button(switcher, text, () => show(key))
      tab.setAttribute('aria-pressed', String(section === key))
    }
    if (section === 'home') {
      housePage(content, team, p, send, manager, rank, info, profile)
      return
    }
    if (section === 'contracts') {
      element(
        content,
        'p',
        hint + '. Le chef ou un officier peut y valider les contrats. L’or rejoint le coffre de guilde.',
        'guide',
      )
      rules.contracts.forEach((q, index) => {
        const count = team.counts[index],
          done = count === -1,
          locked = rank < q.rank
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
      return
    }
  }
  if (!team) {
    element(
      content,
      'p',
      'Les invitations apparaissent ici. La déconnexion met fin à votre participation.',
      'guide',
    )
    return
  }
  element(
    content,
    'h3',
    copy + ' · ' + team.members.length + ' / ' + size + ' · Chat ' + (guild ? '/g' : '/p'),
  )
  for (const { id, role } of team.members) {
    const member = info.players.find((m) => m.id === id)
    const box = row(
      content,
      role === 'Chef' ? 'crown' : 'group',
      member.name + (p.id === id ? ' (vous)' : ''),
      role + ' · ' + classes[member.job].name + ' · Niv. ' + member.level,
    )
    if (master && id !== p.id) {
      const actions = element(box, 'div', '', 'memberActions')
      const cmd = (text, key) => button(actions, text, () => act(key, { target: id }))
      if (guild) role === 'Officier' ? cmd('Rétrograder', 'demote') : cmd('Promouvoir', 'promote')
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
      'Un officier peut inviter et valider des contrats. Si le chef part, un officier ou le membre le plus ancien lui succède. Le dernier départ dissout la guilde.',
      'guide',
    )
}
