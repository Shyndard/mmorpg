import { exitHouse, houseState } from './housing.js'
import rules from '../config/social.json' with { type: 'json' }
import { guildRank, role } from '../shared/social.js'
import { canInteract } from '../shared/world.js'
import { living } from './data.js'
import { displayName } from './gm.js'

const label = { party: 'groupe', guild: 'guilde' }
const manager = (team, id) => team.leader === id || team.officers.has(id)
function tell(sim, id, text, channel = 'Système') {
  sim.clients.get(id)?.send({ op: 'log', text, channel })
}
function announce(sim, team, text, channel = 'Système') {
  for (const id of team.members) tell(sim, id, text, channel)
}
const origin = (kind) => (kind === 'guild' ? 'Guilde' : 'Groupe')
function create(sim, p, kind, name) {
  p[kind] = { id: ++sim.serial, name, leader: p.id, members: new Set([p.id]), officers: new Set() }
  if (kind === 'guild')
    Object.assign(p.guild, {
      renown: 0,
      gold: 0,
      counts: rules.contracts.map(() => 0),
      homes: [],
      donations: 0,
      commissions: 0,
    })
  delete p.invites[kind]
}
function leave(sim, p, kind) {
  const team = p[kind]
  if (!team) return
  if (kind === 'guild') {
    if (p.instance) exitHouse(sim, p)
    for (const home of team.homes) for (const room of home.rooms) if (room.owner === p.id) room.owner = null
  }
  team.members.delete(p.id)
  team.officers.delete(p.id)
  p[kind] = null
  announce(sim, team, p.name + ' quitte ' + (kind === 'party' ? 'le groupe.' : 'la guilde.'), origin(kind))
  if (team.members.size && team.leader === p.id) {
    team.leader = team.officers.values().next().value ?? team.members.values().next().value
    team.officers.delete(team.leader)
    announce(sim, team, sim.players.get(team.leader).name + ' prend la direction.', origin(kind))
  }
}
export function leaveTeams(sim, p) {
  if (!p) return
  for (const kind of ['party', 'guild']) leave(sim, p, kind)
}
function invitation(sim, p, kind) {
  const invite = p.invites[kind]
  if (!invite) return
  const sender = sim.players.get(invite.from)
  if (invite.expires <= sim.time || sender?.[kind]?.id !== invite.team || !manager(sender[kind], sender.id)) {
    delete p.invites[kind]
    return
  }
  return sender
}
export function contribute(sim, team, event) {
  if (!team) return
  const rank = guildRank(team.renown)
  rules.contracts.forEach((q, i) => {
    if (q.event !== event || q.rank > rank || team.counts[i] < 0 || team.counts[i] >= q.count) return
    if (++team.counts[i] === q.count) announce(sim, team, q.name + ' · Contrat accompli ! Retournez au hall.', 'Guilde')
  })
}
export function socialAction(sim, p, { kind, action, target, name, index }) {
  if (!living(p) || !['party', 'guild'].includes(kind)) return
  const guild = kind === 'guild',
    team = p[kind],
    other = sim.players.get(target)
  const error = (text) => sim.error(p, text)
  const atHall = () => canInteract(p, sim.npcs.get(rules.hall))
  const full = (t) => t.members.size >= rules[kind + 'Size']
  if (action === 'create' && !team) {
    if (guild) {
      if (!atHall()) return error('Rejoignez le hall des aventuriers.')
      name = typeof name === 'string' ? name.normalize('NFC').trim() : ''
      if (!/^[\p{L}\p{N}][\p{L}\p{N} ’_-]{2,23}$/u.test(name))
        return error('Nom de guilde invalide · 3 à 24 caractères.')
      for (const player of sim.players.values())
        if (player.guild?.name.toLowerCase() === name.toLowerCase()) return error('Ce nom est déjà pris.')
    }
    create(sim, p, kind, guild ? name : 'Groupe')
    return
  }
  if (!team) {
    const from = invitation(sim, p, kind)
    if (!from || from.id !== target || !['accept', 'decline'].includes(action))
      return error('Invitation indisponible.')
    delete p.invites[kind]
    if (action === 'decline') return tell(sim, from.id, p.name + ' a décliné votre invitation.', origin(kind))
    if (full(from[kind])) return error('Effectif complet.')
    p[kind] = from[kind]
    p[kind].members.add(p.id)
    return announce(sim, p[kind], p.name + ' rejoint ' + (guild ? p.guild.name : 'le groupe') + '.', origin(kind))
  }
  if (action === 'leave') return leave(sim, p, kind)
  if (!manager(team, p.id)) return error('Droits insuffisants.')
  if (guild && action === 'claim') {
    const q = Number.isInteger(index) && rules.contracts[index]
    if (!atHall()) return error('Rejoignez le hall des aventuriers.')
    if (!q || team.counts[index] !== q.count) return error('Contrat indisponible.')
    team.counts[index] = -1
    team.gold += q.gold
    team.renown += q.renown
    return announce(sim, team, q.name + ' · +' + q.gold + ' or de guilde · +' + q.renown + ' de renommée', 'Guilde')
  }
  if (!other || other === p) return error('Aventurier indisponible.')
  if (action === 'invite') {
    if (full(team) || other[kind]) return error('Invitation impossible.')
    if (invitation(sim, other, kind)) return error('Une invitation est déjà en attente.')
    other.invites[kind] = { from: p.id, team: team.id, expires: sim.time + rules.inviteSeconds }
    tell(sim, p.id, 'Invitation envoyée à ' + other.name + '.', origin(kind))
    return tell(sim, target, p.name + ' vous invite · ' + (guild ? team.name + ' (U)' : 'Groupe (G)'), origin(kind))
  }
  if (other[kind] !== team || team.leader !== p.id) return error('Action réservée au chef.')
  if (action === 'kick') {
    leave(sim, other, kind)
    tell(sim, target, 'Vous avez été exclu · ' + team.name, origin(kind))
  } else if (action === 'transfer') {
    team.leader = target
    team.officers.delete(target)
    announce(sim, team, other.name + ' prend la direction.', origin(kind))
  } else if (guild && action === 'promote') team.officers.add(target)
  else if (guild && action === 'demote') team.officers.delete(target)
}

export function teamChat(sim, p, kind, text) {
  const team = p[kind]
  if (!team) return sim.error(p, 'Aucun canal de ' + label[kind] + '.')
  if (!text) return
  for (const id of team.members)
    sim.clients.get(id).send({
      op: 'chat',
      name: displayName(p),
      text,
      channel: kind === 'guild' ? 'Guilde' : 'Groupe',
    })
}

// The directory contains no positions. Only party members receive remote vitals.
export function socialState(sim, p, c, changes) {
  const info = {
    players: Array.from(sim.players.values(), (a) => ({
      id: a.id,
      name: a.name,
      job: a.job,
      level: a.level,
      party: !!a.party,
      guild: !!a.guild,
    })),
  }
  for (const kind of ['party', 'guild']) {
    const team = p[kind]
    const from = invitation(sim, p, kind)
    if (from) info[kind + 'Invite'] = { from: from.id, name: from.name, team: from[kind].name }
    if (team)
      info[kind] = {
        name: team.name,
        leader: team.leader,
        members: Array.from(team.members, (id) => ({ id, role: role(team, id) })),
        renown: team.renown,
        counts: team.counts?.slice(),
        gold: team.gold,
        ...(kind === 'guild' ? houseState(team, p) : {}),
      }
  }
  const version = JSON.stringify(info)
  if (c.social !== version) {
    c.social = version
    changes.social = info
  }
  if (!p.party && !c.allies) return
  const allies = []
  for (const id of p.party?.members || []) {
    if (id === p.id) continue
    const a = sim.players.get(id)
    allies.push({
      id,
      name: a.name,
      job: a.job,
      level: a.level,
      x: a.instance && a.instance !== p.instance ? rules.house.door.x : Math.round(a.x),
      z: a.instance && a.instance !== p.instance ? rules.house.door.z : Math.round(a.z),
      hp: Math.ceil(a.hp),
      maxHp: a.maxHp,
      resource: Math.floor(a.resource),
      maxResource: a.maxResource,
    })
  }
  const state = JSON.stringify(allies)
  if (c.allies !== state) changes.allies = allies
  c.allies = p.party ? state : null
}
