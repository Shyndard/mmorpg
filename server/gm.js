import { places, limit, blocked, height } from '../shared/world.js'
import { monsters, server, resetPlayer, game, place as openGround, setLevel, act } from './data.js'
import { notify } from './progression.js'
import { maxLevel } from '../shared/rules.js'
import auth from '../config/auth.json' with { type: 'json' }

const fold = (value) =>
  String(value || '')
    .normalize('NFC')
    .trim()
    .toLowerCase()

export function isGmAccount(account) {
  if (auth.gmEveryone) return true
  const reserved = fold(auth.gmAccount || 'akadmin')
  const next = fold(account)
  return !!next && next === reserved
}

export function displayName(p) {
  return p.gm ? '✦ ' + p.name : p.name
}

function place(p, x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false
  let dest = { x, z }
  if (Math.max(Math.abs(x), Math.abs(z)) >= limit || blocked(x, z, 0.36, true)) {
    dest = openGround(x, z, true)
    if (!dest) return false
  }
  Object.assign(p, {
    x: dest.x,
    z: dest.z,
    y: height(dest.x, dest.z),
    vy: 0,
    charge: null,
    input: null,
    auto: null,
    cast: 0,
    action: 0,
    jump: false,
  })
  return true
}

function findPlayer(sim, id) {
  return typeof id === 'string' ? sim.players.get(id) : null
}

export function gmAction(sim, p, msg) {
  if (!p.gm) return sim.error(p, 'Action réservée au maître du jeu.')
  const action = msg.action
  if (action === 'announce') {
    const text =
      typeof msg.text === 'string'
        ? msg.text
            .replace(/[\x00-\x1f\x7f]/g, ' ')
            .trim()
            .slice(0, server.chatLength)
        : ''
    if (!text) return sim.error(p, 'Annonce vide.')
    sim.emit({ op: 'chat', name: 'Maître du jeu', text, channel: 'Annonce' })
    return
  }
  if (action === 'time') {
    const hour = Number(msg.hour)
    if (!Number.isFinite(hour) || hour < 0 || hour > 24) return sim.error(p, 'Heure invalide.')
    sim.hour = hour % 24
    notify(sim, p, 'Heure du monde réglée.', 'Maître du jeu')
    return
  }
  if (action === 'healAll') {
    for (const other of sim.players.values()) {
      if (!other.hp) resetPlayer(other)
      other.hp = other.maxHp
      other.resource = other.maxResource
    }
    sim.emit({ op: 'chat', name: 'Maître du jeu', text: 'Tous les héros ont été soignés.', channel: 'Annonce' })
    return
  }
  if (action === 'levelAll') {
    for (const other of sim.players.values()) {
      const fallen = !other.hp
      setLevel(other, maxLevel)
      other.xp = 0
      if (fallen) act(other, 'idle', 0)
      sim.emit({ op: 'level', id: other.id, level: other.level }, other)
      notify(sim, other, 'Le maître du jeu vous a placé au niveau ' + maxLevel + '.', 'Maître du jeu')
    }
    sim.emit({
      op: 'chat',
      name: 'Maître du jeu',
      text: 'Tous les héros sont au niveau maximum.',
      channel: 'Annonce',
    })
    return
  }
  if (action === 'god') {
    p.god = !p.god
    notify(sim, p, 'Invincibilité ' + (p.god ? 'activée.' : 'désactivée.'), 'Maître du jeu')
    return
  }
  if (action === 'revive') {
    if (p.hp) return sim.error(p, 'Vous êtes déjà debout.')
    resetPlayer(p)
    notify(sim, p, 'Vous revenez à Fort-Givre.', 'Maître du jeu')
    return
  }
  if (action === 'spawn') {
    const type = Number(msg.type)
    if (!Number.isInteger(type) || !monsters[type]) return sim.error(p, 'Créature inconnue.')
    if (sim.extra >= server.maxExtraMobs) return sim.error(p, 'Limite de créatures supplémentaires atteinte.')
    const mob = sim.spawn(type, p.x + Math.sin(p.yaw) * 2.6, p.z + Math.cos(p.yaw) * 2.6)
    if (!mob) return sim.error(p, 'Impossible de faire apparaître cette créature ici.')
    sim.extra++
    notify(sim, p, mob.name + ' apparaît.', 'Maître du jeu')
    return
  }
  if (action === 'goto' || action === 'bring' || action === 'kick') {
    const other = findPlayer(sim, msg.target)
    if (!other) return sim.error(p, 'Joueur introuvable.')
    if (action === 'kick') {
      if (other === p) return sim.error(p, 'Vous ne pouvez pas vous exclure.')
      const client = sim.clients.get(other.id)
      notify(sim, other, 'Vous avez été exclu par le maître du jeu.', 'Maître du jeu')
      sim.emit({ op: 'chat', name: 'Maître du jeu', text: other.name + ' a été exclu.', channel: 'Annonce' })
      if (client?.close) client.close()
      else sim.disconnect(client)
      return
    }
    if (other.instance) return sim.error(p, 'Ce joueur est dans une maison privée.')
    if (action === 'goto') {
      if (!place(p, other.x, other.z)) return sim.error(p, 'Position inaccessible.')
      notify(sim, p, 'Téléporté auprès de ' + other.name + '.', 'Maître du jeu')
      return
    }
    if (!place(other, p.x + 1.2, p.z)) return sim.error(p, 'Position inaccessible.')
    notify(sim, other, 'Le maître du jeu vous a fait venir.', 'Maître du jeu')
    notify(sim, p, other.name + ' a été amené.', 'Maître du jeu')
    return
  }
  if (action === 'teleport') {
    const point =
      Number.isInteger(msg.place) ? (msg.place === 0 ? game.spawn : places[msg.place]) : { x: Number(msg.x), z: Number(msg.z) }
    if (!point || !place(p, point.x, point.z)) return sim.error(p, 'Position inaccessible.')
    notify(sim, p, 'Téléportation effectuée.', 'Maître du jeu')
    return
  }
  sim.error(p, 'Action de maître du jeu inconnue.')
}
