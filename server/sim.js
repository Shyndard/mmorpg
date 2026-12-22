import { height, npcs } from '../shared/world.js'
import { game, server, spawns, races, classes, dt, distance, living, resetPlayer, clearLine } from './data.js'
import { player, creature, stepPlayer, stepMob } from './actors.js'
import { useSkill } from './combat.js'
import { replicate } from './replication.js'
import { command } from './commands.js'

function input(p, msg, time) {
  const { x, z, yaw, seq } = msg
  if (
    !living(p) ||
    ![x, z, yaw].every(Number.isFinite) ||
    Math.max(Math.abs(x), Math.abs(z), Math.abs(yaw)) > 1e6
  )
    return
  const n = Math.max(Math.hypot(x, z), 1)
  p.input = {
    x: x / n,
    z: z / n,
    yaw: yaw % (2 * Math.PI),
    strafe: !!msg.strafe,
    seq: Number.isSafeInteger(seq) ? seq : 0,
    time,
  }
  if (msg.jump === true) p.jump = true
}

// One instance per world. The transport provides the send callback and the
// trusted authorization flag. Commands never accept positions or health as input.
export class Simulation {
  constructor() {
    this.time = 0
    this.hour = game.startingHour
    this.clients = new Map()
    this.players = new Map()
    this.mobs = new Map()
    this.npcs = new Map()
    this.serial = 0
    this.extra = 0
    for (const [i, n] of npcs.entries()) {
      const id = 'n' + i
      this.npcs.set(id, {
        ...n,
        id,
        kind: 'npc',
        level: 1,
        y: height(n.x, n.z),
        maxHp: 100,
        hp: 100,
        anim: 'idle',
        skill: -1,
      })
    }
    for (const [type, x, z] of spawns) this.spawn(type, x, z)
  }

  spawn(type, x, z) {
    const m = creature('m' + this.serial++, type, x, z)
    if (m) this.mobs.set(m.id, m)
    return m
  }

  connect(send, dev = false) {
    const c = { id: 'p' + this.serial++, send, dev, seen: new Map(), chatTime: 0 }
    this.clients.set(c.id, c)
    return c
  }

  disconnect(c) {
    this.clients.delete(c.id)
    this.players.delete(c.id)
  }

  emit(message, origin) {
    for (const p of this.players.values())
      if (!origin || distance(p, origin) <= server.viewRange) this.clients.get(p.id).send(message)
  }

  error(p, text) {
    this.clients.get(p.id)?.send({ op: 'error', text })
  }

  join(c, msg) {
    if (this.players.size >= server.maxPlayers) return this.error(c, 'Le royaume est complet.')
    const { race, job, color } = msg
    const name = typeof msg.name === 'string' ? msg.name.normalize('NFC').trim() : ''
    if (!/^[\p{L}\p{N} _'’\-]{1,18}$/u.test(name))
      return this.error(c, 'Choisissez un nom de 1 à 18 caractères.')
    if (
      !Number.isInteger(race) ||
      !races[race] ||
      !Number.isInteger(job) ||
      !classes[job] ||
      typeof color !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(color)
    )
      return this.error(c, 'Apparence invalide.')
    for (const p of this.players.values())
      if (p.name.toLowerCase() === name.toLowerCase()) return this.error(c, 'Ce nom est déjà pris.')
    const p = player(c.id, { name, race, job, color })
    // Stagger new arrivals so that two players can immediately see each other.
    for (let i = 0; i < server.maxPlayers; i++) {
      const x = game.spawn.x + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 1.25
      if (!Array.from(this.players.values()).some((other) => distance({ x, z: p.z }, other) < 1)) {
        p.x = x
        break
      }
    }
    this.players.set(c.id, p)
    c.send({ op: 'welcome', id: c.id })
  }

  receive(c, msg) {
    if (!msg || this.clients.get(c.id) !== c) return
    if (msg.op === 'ping' && Number.isFinite(msg.t)) return c.send({ op: 'pong', t: msg.t })
    const p = this.players.get(c.id)
    if (!p) {
      if (msg.op === 'join') this.join(c, msg)
      return
    }
    switch (msg.op) {
      case 'move':
        input(p, msg, this.time)
        break
      case 'auto': {
        if (!living(p)) break
        const n = this.npcs.get(msg.target)
        if (n) {
          if (distance(p, n) > game.interactionDistance || !clearLine(p, n))
            return this.error(p, 'Approchez-vous pour parler.')
          c.send({
            op: 'chat',
            name: n.name,
            text: 'Les marmottes rôdent au nord. Prenez le pont à l’est pour rejoindre le lac !',
          })
        }
        const m = this.mobs.get(msg.target)
        p.auto = living(m) && distance(p, m) <= game.targetDistance ? m.id : null
        break
      }
      case 'skill':
        useSkill(this, p, msg.skill, msg.target)
        break
      case 'respawn':
        if (!living(p)) resetPlayer(p)
        break
      case 'chat': {
        if (typeof msg.text !== 'string') return
        const text = msg.text
          .replace(/[\x00-\x1f\x7f]/g, ' ')
          .trim()
          .slice(0, server.chatLength)
        if (!text) return
        if (text.startsWith('/')) return command(this, c, p, text)
        if (this.time < c.chatTime) return this.error(p, 'Patientez avant d’envoyer un autre message.')
        c.chatTime = this.time + server.chatCooldown
        this.emit({ op: 'chat', name: p.name, text })
        break
      }
    }
  }

  tick() {
    this.time += dt
    this.hour = (this.hour + (24 * dt) / game.daySeconds) % 24
    for (const p of this.players.values()) stepPlayer(this, p)
    for (const m of this.mobs.values()) stepMob(this, m)
    replicate(this)
  }
}
