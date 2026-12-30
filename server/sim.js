import { Moderation } from './moderation.js'
import { bagWithEscrow } from './balances.js'
import { randomUUID } from 'node:crypto'
import { captureRestrictions, restoreRestrictions } from './restrictions.js'
import { sequenced } from '../shared/transactions.js'
import { limits, metrics } from './security.js'
import { dismount, favoriteMount, ride } from './mounts.js'
import { SpatialIndex } from './spatial.js'
import { TickTimings } from './timings.js'
import { leaveTeams, socialAction, teamChat } from './social.js'
import economy from '../config/economy.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import { dungeonAction, maintainDungeons } from './dungeon.js'
import { awaken } from './raid.js'
import bosses from '../config/bosses.json' with { type: 'json' }
import { chop, stepCut, endCut } from './woodcutting.js'
import { action, gather, harvest } from './economy.js'
import { removeListings } from './market.js'
import { exitHouse as housingExit, housingAction } from './housing.js'
import { spawnPet, stepPet, movePetToInstance } from './familiars.js'
import { height, npcs, sites, trees, canInteract, cityTree, blocked, inTown } from '../shared/world.js'
import {
  game,
  server,
  races,
  classes,
  monsters,
  dt,
  distance,
  clearLine,
  living,
  resetPlayer,
} from './data.js'
import { nearRelay, relays, lairPoints } from '../shared/geography.js'
import { places } from '../shared/world.js'
import { notify, progress } from './progression.js'
import { population } from './population.js'
import { landscape } from '../shared/landscape.js'
import { player, creature, stepPlayer, stepMob, landNoclip } from './actors.js'
import { createGuards, stepGuards } from './guards.js'
import defense from '../config/defense.json' with { type: 'json' }
import { useSkill, enemy } from './combat.js'
import { replicate } from './replication.js'
import { command } from './commands.js'
import { displayName, gmAction, isGmEntitlements } from './gm.js'
import { SaveIndex, applySave, heroKey, nameTaken, readRoster, readSave, writeSave } from './save.js'
import { attachGuild, readGuilds, rememberMember, writeGuilds } from './guilds.js'
import { mkdirSync } from 'node:fs'

const blockedDuringCast = new Set([
  'equip',
  'unequip',
  'craft',
  'forge',
  'sell',
  'buy',
  'list',
  'purchase',
  'cancel',
  'summon',
  'dismiss',
  'travel',
  'reset',
  'salvage',
  'scale',
])
const forestKey = (x, z) => Math.floor(x / server.treeRange) + ',' + Math.floor(z / server.treeRange)
const wakeRange = game.mobDistance + 10
const perceptionRange = Math.max(
  wakeRange,
  raid.radius,
  bosses.shockwave.radius,
  ...monsters.map((m) => m.aggro),
)
const offset = (index) => (index % 2 ? 1 : -1) * Math.ceil(index / 2) * server.spawnSpacing

// Keep arrivals in the starter town even when many heroes join simultaneously.
function placeArrival(p, players) {
  for (let i = 0; i < server.spawnColumns ** 2; i++) {
    const x = game.spawn.x + offset(i % server.spawnColumns)
    const z = game.spawn.z + offset(Math.floor(i / server.spawnColumns))
    if (!inTown(x, z) || blocked(x, z)) continue
    let occupied = false
    for (const other of players.values())
      if (other.world === p.world && !other.instance && (other.x - x) ** 2 + (other.z - z) ** 2 < 1) {
        occupied = true
        break
      }
    if (!occupied) {
      Object.assign(p, { x, z, y: height(x, z) })
      return
    }
  }
}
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
    rise: !!(p.noclip && p.gm && msg.rise === true),
    sink: !!(p.noclip && p.gm && msg.sink === true),
  }
  if (msg.jump === true && !p.noclip) p.jump = true
}

// One simulation for both maps. The transport provides the send callback and the
// trusted authorization flag. Commands never accept positions or health as input.
export class Simulation {
  constructor({
    asyncSaves = false,
    saveDir = null,
    saveSeconds = server.saveSeconds,
    onEvent = () => {},
  } = {}) {
    this.time = 0
    this.timings = new TickTimings()
    this.hour = game.startingHour
    this.saveDir = saveDir
    this.saveSeconds = saveSeconds
    this.onEvent = onEvent
    this.savedAt = Date.now()
    if (this.saveDir) mkdirSync(this.saveDir, { recursive: true })
    this.store = asyncSaves && saveDir ? new SaveIndex(saveDir) : null
    this.moderation = new Moderation(saveDir)
    this.accounts = new Map()
    this.clients = new Map()
    this.rifts = new Map()
    this.recentHeroes = new Map()
    this.players = new Map()
    this.online = new Map()
    this.mobs = new Map()
    this.pets = new Map()
    this.guards = createGuards()
    this.npcs = new Map()
    this.stations = new Map(
      Object.entries(economy.stations).map(([id, s]) => [
        id,
        { ...s, id, kind: 'station', hp: 1, maxHp: 1, y: height(s.x, s.z) },
      ]),
    )
    this.lots = new Map()
    this.guilds = new Map()
    this.guildSeats = new Map()
    this.guildNames = new Set()
    this.marketVersion = 0
    this.nodes = new Map(
      sites.map((s, i) => [
        'r' + i,
        { ...s, id: 'r' + i, kind: 'node', y: height(s.x, s.z), yaw: 0, hp: 1, maxHp: 1 },
      ]),
    )
    this.fields = [...this.nodes.values()]
    this.regrowing = new Set()
    this.forest = new Map()
    trees.forEach(([x, z], fir) => {
      const id = 'f' + fir
      const node = {
        id,
        fir,
        x,
        z,
        y: height(x, z),
        kind: 'node',
        item: 'log',
        name: 'Sapin',
        tree: true,
        city: cityTree(x, z),
        yaw: 0,
        hp: 1,
        maxHp: 1,
      }
      this.nodes.set(id, node)
      const cell = forestKey(x, z)
      if (!this.forest.has(cell)) this.forest.set(cell, [])
      this.forest.get(cell).push(node)
    })
    this.serial = 0
    this.extra = 0
    for (const [i, n] of npcs.entries()) {
      const id = 'n' + i
      this.npcs.set(id, {
        ...n,
        id,
        kind: 'npc',
        level: n.level ?? (i >= 7 ? 10 : 1),
        y: height(n.x, n.z),
        maxHp: 100,
        hp: 100,
        anim: 'idle',
        skill: -1,
      })
    }
    for (const [type, x, z] of population) this.spawn(type, x, z)
    const alien = monsters.findIndex((spec) => spec.world === 'plelan')
    if (alien >= 0) for (const visitor of landscape.visitors ?? []) this.spawn(alien, visitor.x, visitor.z)
    const mega = this.spawn(4, raid.x, raid.z)
    if (mega) awaken(mega)
    bosses.variants.forEach(({ x, z, species, name, disabled }, index) => {
      if (disabled) return
      const boss = this.spawn(species ?? index, x, z, true)
      if (boss) boss.name = name
    })
    if (this.saveDir)
      for (const team of readGuilds(this.saveDir)) {
        this.guilds.set(team.id, team)
        this.guildNames.add(team.name.toLowerCase())
        for (const key of team.members) this.guildSeats.set(key, team)
        this.serial = Math.max(this.serial, team.id + 1)
      }
  }

  // Only trees within picking range need to replace their static forest instance.
  nearbyTrees(p) {
    const range = server.treeRange
    const result = []
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const cell = forestKey(p.x + i * range, p.z + j * range)
        for (const tree of this.forest.get(cell) || [])
          if (tree.hp && distance(tree, p) <= range) result.push(tree)
      }
    return result
  }

  spawn(type, x, z, boss = false) {
    const m = creature('m' + this.serial++, type, x, z, boss)
    if (m) this.mobs.set(m.id, m)
    return m
  }

  connect(send, dev = false, close, account = null, entitlements = []) {
    const c = {
      id: 'p' + this.serial++,
      send,
      dev,
      close,
      account: typeof account === 'string' ? account : null,
      entitlements: Array.isArray(entitlements) ? entitlements : [],
      seen: new Map(),
      chatTime: 0,
    }
    this.clients.set(c.id, c)
    return c
  }

  savePlayer(p) {
    if (!this.saveDir || !p) return
    const account = this.clients.get(p.id)?.account ?? p.account ?? null
    // A restart drops the market. Restore unsold escrow in the on-disk snapshot only.
    const bag = bagWithEscrow(p.profile)
    const body = { ...p, restrictions: captureRestrictions(this, p), profile: { ...p.profile, bag } }
    if (p.noclip) {
      const grounded = { ...body }
      landNoclip(grounded)
      body.x = grounded.x
      body.z = grounded.z
      body.y = grounded.y
    }
    writeSave(this.store || this.saveDir, account, body)
  }

  saveAll() {
    if (!this.saveDir) return
    for (const p of this.players.values()) this.savePlayer(p)
    writeGuilds(this)
    this.savedAt = Date.now()
  }

  sweepRestrictions(now) {
    for (const [key, state] of this.recentHeroes)
      if (now - state.at >= limits.accountRetentionMs) this.recentHeroes.delete(key)
  }

  disconnect(c) {
    if (this.clients.get(c.id) !== c) return
    const p = this.players.get(c.id)
    if (!p) {
      this.clients.delete(c.id)
      return
    }
    this.moderation.detach(c)
    removeListings(this, c.id)
    if (p?.noclip) landNoclip(p)
    if (this.store) this.saveAll()
    else if (this.saveDir) this.savePlayer(p)
    else {
      if (this.recentHeroes.size >= limits.maxTrackedAccounts)
        this.recentHeroes.delete(this.recentHeroes.keys().next().value)
      this.recentHeroes.set(JSON.stringify([p.account, p.saveKey]), captureRestrictions(this, p))
    }
    if (this.saveDir && p?.guild) rememberMember(p.guild, p)
    if (this.saveDir) {
      if (p?.party) leaveTeams(this, p, 'party')
      if (p?.instance && !p.dungeon) housingExit(this, p)
    } else leaveTeams(this, p)
    if (this.saveDir && !this.store) writeGuilds(this)
    endCut(this, p)
    this.clients.delete(c.id)
    const pet = p?.pet
    if (pet) this.pets.delete(pet)
    this.players.delete(c.id)
    this.online.delete(p.saveKey)
    if (p.account) this.accounts.delete(p.account.toLowerCase())
    maintainDungeons(this)
    for (const mob of this.mobs.values()) mob.participants.delete(c.id)
  }

  emit(message, origin) {
    for (const p of this.players.values())
      if (!origin || distance(p, origin) <= server.viewRange) this.clients.get(p.id).send(message)
  }

  error(p, text) {
    const client = this.clients.get(p.id)
    if (client?.operation === 'equip' || client?.operation === 'unequip') metrics.equipmentErrors++
    if (client?.economic) metrics.economyErrors++
    if (client) client.errors = (client.errors || 0) + 1
    client?.send({ op: 'error', text })
  }

  join(c, msg) {
    if (this.moderation.blocked(c.account)) return this.error(c, 'Accès suspendu par la modération.')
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
    if (c.account && this.accounts.has(c.account.toLowerCase()))
      return this.error(c, 'Ce compte est déjà en jeu.')
    if (this.store && (this.store.writer.failed || this.store.writer.pending.size >= limits.maxPending))
      return this.error(c, 'Sauvegarde indisponible.')
    const source = this.store || this.saveDir
    let saved = null
    if (this.saveDir) {
      saved = readSave(source, c.account, name)
      if (saved === false) return this.error(c, 'Sauvegarde illisible.')
      if (!saved) {
        if (c.account) {
          const roster = readRoster(source, c.account)
          if (roster === false) return this.error(c, 'Sauvegarde illisible.')
          if (roster.length >= server.maxCharacters)
            return this.error(c, 'Vous avez déjà le nombre maximal de héros.')
        }
        if (nameTaken(source, name, c.account)) return this.error(c, 'Ce nom est déjà pris.')
      }
    }
    if (!saved && this.guilds.size) {
      const key = heroKey(name)
      if (this.guildSeats.has(key)) return this.error(c, 'Ce nom est déjà pris.')
    }
    const hero = saved
      ? { name: saved.name, race: saved.race, job: saved.job, color: saved.color }
      : { name, race, job, color }
    if (this.online.has(heroKey(hero.name))) return this.error(c, 'Ce nom est déjà pris.')
    if (c.bindSafety && !c.bindSafety(heroKey(hero.name)))
      return this.error(c, 'Patientez avant de vous reconnecter.')
    const p = player(c.id, hero)
    p.gm = isGmEntitlements(c.entitlements)
    if (saved) applySave(p, { ...saved, name: hero.name })
    p.account = c.account
    p.listings = new Map()
    if (p.account) this.accounts.set(p.account.toLowerCase(), p)
    p.saveKey = heroKey(p.name)
    p.gmCape = p.gm && saved?.gmCape !== false
    if (!saved) {
      this.store?.reserve(c.account, p.name)
      placeArrival(p, this.players)
    }
    this.players.set(c.id, p)
    this.online.set(p.saveKey, p)
    spawnPet(this, p)
    if (this.saveDir) restoreRestrictions(this, p, c, saved?.restrictions)
    else {
      const key = JSON.stringify([p.account, p.saveKey])
      restoreRestrictions(this, p, c, this.recentHeroes.get(key))
      this.recentHeroes.delete(key)
    }
    attachGuild(this, p)
    this.moderation.attach(c, p)
    this.onEvent({
      type: saved ? 'character-loaded' : 'character-created',
      name: p.name,
      account: c.account,
    })
    c.delta = msg.delta === true
    c.compact = c.delta && msg.stream === 2
    if (msg.transactions === true) {
      c.epoch = randomUUID()
      c.lastTransaction = 0
    }
    c.send({ op: 'welcome', id: c.id, epoch: c.epoch })
  }

  receive(c, msg) {
    if (!msg || this.clients.get(c.id) !== c) return
    c.operation = msg.action
    c.economic = msg.op === 'action' || msg.op === 'house'
    if (msg.op === 'ping' && Number.isFinite(msg.t)) return c.send({ op: 'pong', t: msg.t })
    const p = this.players.get(c.id)
    if (!p) {
      if (msg.op === 'join') this.join(c, msg)
      return
    }
    if (msg.op === 'move') return input(p, msg, this.time)
    if (sequenced(msg.op) && (c.epoch || msg.tx !== undefined || msg.epoch !== undefined)) {
      if (!c.epoch || c.epoch !== msg.epoch || !Number.isSafeInteger(msg.tx) || msg.tx <= c.lastTransaction) {
        if (c.safety) c.safety.signal('replays', performance.now())
        else metrics.replays++
        return
      }
      c.lastTransaction = msg.tx
    }
    if (msg.op === 'chat' && typeof msg.text === 'string' && /^\/zone(?:\s|$)/i.test(msg.text.trim())) {
      const [, world, ...rest] = msg.text.trim().toLowerCase().split(/\s+/)
      msg = { op: 'gm', action: 'zone', world: rest.length ? null : world }
    }
    if (
      (p.cast || p.charge) &&
      (msg.op === 'house' || (msg.op === 'action' && blockedDuringCast.has(msg.action)))
    )
      return this.error(p, 'Terminez votre attaque avant cette action.')
    if (p.instance && !p.dungeon && ['auto', 'skill'].includes(msg.op))
      return this.error(p, 'Sortez de la maison pour faire cela.')
    if (p.cut && ['house', 'auto', 'action', 'skill', 'respawn', 'social'].includes(msg.op))
      return this.error(p, 'Terminez la récolte ou annulez avec Échap.')
    if (p.world === 'plelan' && ['dungeon', 'house'].includes(msg.op))
      return this.error(p, 'Aucune entrée sur cette carte.')
    switch (msg.op) {
      case 'favoriteMount':
        return favoriteMount(this, p, msg.index)
      case 'mount':
        return ride(this, p, msg.index)
      case 'dungeon':
        return dungeonAction(this, p)
      case 'social':
        return socialAction(this, p, msg)
      case 'house':
        return housingAction(this, p, msg)
      case 'chop':
      case 'cancelCut':
        return chop(this, p, msg)
      case 'action':
        return action(this, p, msg)
      case 'gm': {
        const before = c.errors
        const allowed = isGmEntitlements(c.entitlements) && p.gm
        if (!allowed) c.safety?.signal('impossible', performance.now())
        if (allowed) gmAction(this, p, msg)
        else this.error(p, 'Action réservée au maître du jeu.')
        metrics.gm++
        const accepted = allowed && before === c.errors
        if (msg.action !== 'inspect' || !accepted)
          this.onEvent({ type: 'gm', actor: c.id, action: msg.action, accepted })
        return
      }
      case 'auto': {
        if (!living(p)) break
        const node = this.nodes.get(msg.target)
        if (node) return gather(this, p, node)
        const n = this.stations.get(msg.target) || this.npcs.get(msg.target)
        if (n) {
          if (!canInteract(p, n)) return this.error(p, 'Approchez-vous pour interagir.')
          c.send({ op: 'shop', target: n.id })
        }
        const m = enemy(this, p, msg.target, msg.pvp === true)
        if (!m && msg.pvp === true) this.error(p, 'Cible protégée ou alliée.')
        p.auto = living(m) && distance(p, m) <= game.targetDistance && clearLine(p, m) ? m.id : null
        if (p.auto) dismount(p)
        break
      }
      case 'skill':
        useSkill(this, p, msg.skill, msg.target, msg.pvp === true)
        break
      case 'respawn':
        if (!living(p)) {
          resetPlayer(p)
          movePetToInstance(this, p)
          p.protectedUntil = this.time + defense.respawnProtection
        }
        break
      case 'chat': {
        if (typeof msg.text !== 'string') return
        const text = msg.text
          .replace(/[\x00-\x1f\x7f]/g, ' ')
          .trim()
          .slice(0, server.chatLength)
        if (!text) return
        const channel = /^\/([gp])\s+(.+)$/i.exec(text)
        if (!channel && text.startsWith('/') && p.instance) return this.error(p, 'Sortez de l’instance.')
        if (!channel && text.startsWith('/')) return command(this, c, p, text)
        if (this.time < c.chatTime) return this.error(p, 'Patientez avant d’envoyer un autre message.')
        c.chatTime = this.time + server.chatCooldown
        if (channel)
          return teamChat(this, p, channel[1].toLowerCase() === 'g' ? 'guild' : 'party', channel[2])
        this.emit({ op: 'chat', name: displayName(p), text })
        break
      }
    }
  }

  tick() {
    if (!this.players.size) return
    const start = performance.now()
    this.time += dt
    this.hour = (this.hour + (24 * dt) / game.daySeconds) % 24
    maintainDungeons(this)
    for (const p of this.players.values()) {
      stepPlayer(this, p)
      if (p.world === 'plelan') continue
      if (living(p) && !p.instance && !p.noclip) {
        for (const [i, lair] of lairPoints.entries()) {
          if (lair.disabled) continue
          if (!p.profile.lairs.includes(i) && Math.hypot(lair.x - p.x, lair.z - p.z) < game.discoveryRange) {
            p.profile.lairs.push(i)
            p.profileDirty = true
            notify(
              this,
              p,
              'Repaire découvert · ' + (lair.lair || lair.arena || 'Grotte des marées'),
              'Exploration',
            )
          }
        }
        for (const [i, point] of places.entries())
          if (Math.hypot(point.x - p.x, point.z - p.z) < 14) progress(this, p, 'explore', i)
      }
      const stop = nearRelay(p)
      if (stop >= 0 && living(p) && !p.noclip && !p.profile.relays.includes(stop)) {
        p.profile.relays.push(stop)
        p.profileDirty = true
        notify(
          this,
          p,
          'Relais découvert · ' + places[relays[stop].place].name + ' · E pour voyager',
          'Voyage',
        )
      }
    }
    const beforeAI = performance.now()
    for (const pet of this.pets.values()) if (!pet.instance) stepPet(this, pet)
    // Positions are stable during the monster phase, including dungeon summons.
    const targets = new SpatialIndex()
    for (const p of this.players.values()) targets.add(p, perceptionRange)
    for (const pet of this.pets.values()) targets.add(pet, perceptionRange)
    for (const m of this.mobs.values()) {
      const nearby = targets.at(m)
      if (
        m.hp &&
        !m.mega &&
        !m.aggro &&
        !m.returning &&
        !m.summon &&
        !m.intruder &&
        !m.instance &&
        !nearby.some((e) => Math.abs(e.x - m.x) < wakeRange && Math.abs(e.z - m.z) < wakeRange)
      )
        continue
      stepMob(this, m, nearby)
    }
    stepGuards(this)
    const afterAI = performance.now()
    for (const p of this.players.values())
      if (p.cut) {
        const result = stepCut(this, p)
        if (result) harvest(this, p, result)
      }
    for (const node of this.regrowing)
      if (this.time >= node.readyAt) {
        node.hp = 1
        this.regrowing.delete(node)
      }
    const beforeSend = performance.now()
    replicate(this)
    const afterSend = performance.now()
    if (this.saveDir && Date.now() - this.savedAt >= this.saveSeconds * 1000) this.saveAll()
    this.timings.record(start, beforeAI, afterAI, beforeSend, afterSend, performance.now())
  }
}
