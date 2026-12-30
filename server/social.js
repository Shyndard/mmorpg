import { fits } from './balances.js'
import raid from '../config/raid.json' with { type: 'json' }
import { exitHouse, houseState } from './housing.js'
import rules from '../config/social.json' with { type: 'json' }
import { guildRank, role } from '../shared/social.js'
import { canInteract } from '../shared/world.js'
import { living } from './data.js'
import { displayName } from './gm.js'
import { guildKey, liveGuildId, onlineMember, rememberMember } from './guilds.js'

const label = { party: 'groupe', guild: 'guilde' }
const manager = (team, id) => team.leader === id || team.officers.has(id)
const seat = (kind, p) => (kind === 'guild' ? p.saveKey : p.id)
function tell(sim, id, text, channel = 'Système') {
  sim.clients.get(id)?.send({ op: 'log', text, channel })
}
function announce(sim, team, text, channel = 'Système', guild = false) {
  if (!guild) {
    for (const id of team.members) tell(sim, id, text, channel)
    return
  }
  for (const key of team.members) {
    const live = onlineMember(sim, key)
    if (live) tell(sim, live.id, text, channel)
  }
}
const origin = (kind) => (kind === 'guild' ? 'Guilde' : 'Groupe')
function create(sim, p, kind, name) {
  const id = seat(kind, p)
  p[kind] = { id: ++sim.serial, name, leader: id, members: new Set([id]), officers: new Set() }
  if (kind === 'guild') {
    Object.assign(p.guild, {
      names: new Map(),
      renown: 0,
      gold: 0,
      counts: rules.contracts.map(() => 0),
      homes: [],
      donations: 0,
      commissions: 0,
    })
    rememberMember(p.guild, p)
    sim.guilds.set(p.guild.id, p.guild)
    sim.guildNames.add(name.toLowerCase())
    sim.guildSeats.set(id, p.guild)
  }
  delete p.invites[kind]
}
function successorName(sim, team, guild) {
  if (!guild) return sim.players.get(team.leader).name
  return onlineMember(sim, team.leader)?.name || team.names.get(team.leader)?.name || team.leader
}
function removeGuild(sim, team) {
  sim.guildNames.delete(team.name.toLowerCase())
  sim.guilds.delete(team.id)
}
function leave(sim, p, kind) {
  const team = p[kind]
  if (!team) return
  const guild = kind === 'guild'
  const id = seat(kind, p)
  if (guild) {
    if (p.instance && !p.dungeon) exitHouse(sim, p)
    for (const home of team.homes) for (const room of home.rooms) if (room.owner === id) room.owner = null
  }
  team.members.delete(id)
  team.officers.delete(id)
  if (guild) {
    team.names.delete(id)
    sim.guildSeats.delete(id)
  }
  p[kind] = null
  announce(
    sim,
    team,
    p.name + ' quitte ' + (kind === 'party' ? 'le groupe.' : 'la guilde.'),
    origin(kind),
    guild,
  )
  if (!team.members.size) {
    if (guild) removeGuild(sim, team)
    return
  }
  if (team.leader === id) {
    team.leader = team.officers.values().next().value ?? team.members.values().next().value
    team.officers.delete(team.leader)
    announce(sim, team, successorName(sim, team, guild) + ' prend la direction.', origin(kind), guild)
  }
}
export function dropMember(sim, team, key) {
  const live = onlineMember(sim, key)
  if (live) return leave(sim, live, 'guild')
  for (const home of team.homes) for (const room of home.rooms) if (room.owner === key) room.owner = null
  const name = team.names.get(key)?.name || key
  team.members.delete(key)
  sim.guildSeats.delete(key)
  team.officers.delete(key)
  team.names.delete(key)
  announce(sim, team, name + ' quitte la guilde.', 'Guilde', true)
  if (!team.members.size) return removeGuild(sim, team)
  if (team.leader === key) {
    team.leader = team.officers.values().next().value ?? team.members.values().next().value
    team.officers.delete(team.leader)
    announce(sim, team, successorName(sim, team, true) + ' prend la direction.', 'Guilde', true)
  }
}
export function leaveTeams(sim, p, only) {
  if (!p) return
  for (const kind of ['party', 'guild']) if (!only || kind === only) leave(sim, p, kind)
}
function invitation(sim, p, kind) {
  const invite = p.invites[kind]
  if (!invite) return
  const sender = sim.players.get(invite.from)
  if (
    invite.expires <= sim.time ||
    sender?.[kind]?.id !== invite.team ||
    sender.world !== p.world ||
    !manager(sender[kind], seat(kind, sender))
  ) {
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
    if (++team.counts[i] === q.count)
      announce(sim, team, q.name + ' · Contrat accompli ! Retournez au hall.', 'Guilde', true)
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
      if (sim.guildNames.has(name.toLowerCase())) return error('Ce nom est déjà pris.')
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
    p[kind].members.add(seat(kind, p))
    if (guild) {
      sim.guildSeats.set(p.saveKey, p.guild)
      rememberMember(p.guild, p)
    }
    return announce(
      sim,
      p[kind],
      p.name + ' rejoint ' + (guild ? p.guild.name : 'le groupe') + '.',
      origin(kind),
      guild,
    )
  }
  if (action === 'leave') return leave(sim, p, kind)
  if (!manager(team, seat(kind, p))) return error('Droits insuffisants.')
  if (guild && action === 'claim') {
    const q = Number.isInteger(index) && rules.contracts[index]
    if (!atHall()) return error('Rejoignez le hall des aventuriers.')
    if (!q || !fits(team.gold, q.gold) || !fits(team.renown, q.renown) || team.counts[index] !== q.count)
      return error('Contrat indisponible.')
    team.counts[index] = -1
    team.gold += q.gold
    team.renown += q.renown
    return announce(
      sim,
      team,
      q.name + ' · +' + q.gold + ' or de guilde · +' + q.renown + ' de renommée',
      'Guilde',
      true,
    )
  }
  if (action === 'invite') {
    if (!other || other === p || other.world !== p.world) return error('Aventurier indisponible.')
    if (full(team) || other[kind]) return error('Invitation impossible.')
    if (invitation(sim, other, kind)) return error('Une invitation est déjà en attente.')
    other.invites[kind] = { from: p.id, team: team.id, expires: sim.time + rules.inviteSeconds }
    tell(sim, p.id, 'Invitation envoyée à ' + other.name + '.', origin(kind))
    return tell(
      sim,
      target,
      p.name + ' vous invite · ' + (guild ? team.name + ' (U)' : 'Groupe (G)'),
      origin(kind),
    )
  }
  if (guild) {
    const mate = guildKey(sim, team, target)
    if (!mate || mate === p.saveKey || team.leader !== p.saveKey) return error('Action réservée au chef.')
    const peer = onlineMember(sim, mate)
    if (action === 'kick') {
      dropMember(sim, team, mate)
      if (peer) tell(sim, peer.id, 'Vous avez été exclu · ' + team.name, 'Guilde')
    } else if (action === 'transfer') {
      team.leader = mate
      team.officers.delete(mate)
      announce(
        sim,
        team,
        (peer?.name || team.names.get(mate)?.name || mate) + ' prend la direction.',
        'Guilde',
        true,
      )
    } else if (action === 'promote') team.officers.add(mate)
    else if (action === 'demote') team.officers.delete(mate)
    return
  }
  if (!other || other === p || other.world !== p.world) return error('Aventurier indisponible.')
  if (other[kind] !== team || team.leader !== p.id) return error('Action réservée au chef.')
  if (action === 'kick') {
    leave(sim, other, kind)
    tell(sim, target, 'Vous avez été exclu · ' + team.name, origin(kind))
  } else if (action === 'transfer') {
    team.leader = target
    team.officers.delete(target)
    announce(sim, team, other.name + ' prend la direction.', origin(kind))
  }
}

export function teamChat(sim, p, kind, text) {
  const team = p[kind]
  if (!team) return sim.error(p, 'Aucun canal de ' + label[kind] + '.')
  if (!text) return
  const recipients =
    kind === 'guild'
      ? [...team.members].map((key) => onlineMember(sim, key)?.id).filter(Boolean)
      : team.members
  for (const id of recipients)
    sim.clients.get(id)?.send({
      op: 'chat',
      name: displayName(p),
      text,
      channel: kind === 'guild' ? 'Guilde' : 'Groupe',
    })
}

// Public presence is shared. Invitations, house contents and vitals stay per recipient.
export function updateDirectory(sim) {
  sim.directories ??= new Map()
  for (const world of ['frostvale', 'plelan']) updateWorldDirectory(sim, world)
}

function updateWorldDirectory(sim, world) {
  const previous = sim.directories.get(world)
  const entries = new Map()
  const upsert = [],
    remove = []
  for (const hero of sim.players.values()) {
    if (hero.world !== world) continue
    const { id, name, job, level, party, guild } = hero
    let row = previous?.entries.get(id)
    if (
      !row ||
      row.name !== name ||
      row.job !== job ||
      row.level !== level ||
      row.party !== !!party ||
      row.guild !== !!guild
    ) {
      row = { id, name, job, level, party: !!party, guild: !!guild }
      upsert.push(row)
    }
    entries.set(id, row)
  }
  if (previous) for (const id of previous.entries.keys()) if (!entries.has(id)) remove.push(id)
  if (!previous || upsert.length || remove.length)
    sim.directories.set(world, { world, entries, players: [...entries.values()], delta: { upsert, remove } })
}

export function socialState(sim, p, c, changes) {
  const info = {}
  for (const kind of ['party', 'guild']) {
    const team = p[kind]
    const from = invitation(sim, p, kind)
    if (from) info[kind + 'Invite'] = { from: from.id, name: from.name, team: from[kind].name }
    if (team)
      info[kind] = {
        name: team.name,
        leader: kind === 'guild' ? liveGuildId(sim, team.leader) : team.leader,
        members: Array.from(team.members)
          .filter((id) => kind === 'guild' || sim.players.get(id)?.world === p.world)
          .map((id) => {
            if (kind !== 'guild') return { id, role: role(team, id) }
            const live = onlineMember(sim, id)
            const saved = team.names.get(id) || {}
            return {
              id: live?.id || id,
              key: id,
              name: live?.name || saved.name || id,
              role: role(team, id),
              job: live?.job ?? saved.job ?? 0,
              level: live?.level ?? saved.level ?? 1,
              online: !!live,
            }
          }),
        renown: team.renown,
        counts: team.counts?.slice(),
        gold: team.gold,
        ...(kind === 'guild' ? houseState(team, p) : {}),
      }
  }
  const version = JSON.stringify(info)
  const directory = sim.directories.get(p.world)
  if (!c.compact || c.directory?.world !== p.world) {
    if (c.social !== version || c.directory !== directory)
      changes.social = { ...info, players: directory.players }
  } else {
    if (c.social !== version) changes.social = info
    if (c.directory !== directory) changes.roster = directory.delta
  }
  c.directory = directory
  c.social = version
  if (!p.party && !c.allies) return
  const allies = []
  for (const id of p.party?.members || []) {
    if (id === p.id) continue
    const a = sim.players.get(id)
    if (!a || a.world !== p.world || (a.hidden && !p.gm)) continue
    allies.push({
      id,
      name: a.name,
      job: a.job,
      level: a.level,
      x:
        a.instance && a.instance !== p.instance
          ? (a.rift?.exit ?? (a.dungeon ? raid.dungeon.door : rules.house.door)).x
          : Math.round(a.x),
      z:
        a.instance && a.instance !== p.instance
          ? (a.rift?.exit ?? (a.dungeon ? raid.dungeon.door : rules.house.door)).z
          : Math.round(a.z),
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
