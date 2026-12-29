import { createHash, randomUUID } from 'node:crypto'
import { join } from 'node:path'
import rules from '../config/moderation.json' with { type: 'json' }
import menu from '../config/gm-menu.json' with { type: 'json' }
import { AccountSafety, metrics, limits } from './security.js'
import { readJson, writeModeration } from './storage.js'

const ttl = rules.retentionDays * 86400000
const keyFor = (account, hero) =>
  createHash('sha256')
    .update(account ? 'account/' + account.toLowerCase() : 'hero/' + hero)
    .digest('hex')
const signals = ['impossible', 'harvestPatterns', 'replays', 'blockedReconnects', 'throttled']
const decisions = ['warn', 'kick', 'suspend', 'ban', 'lift', 'dismiss', 'observe']
const reasons = ['abuse', 'automation', 'replay', 'conduct', 'review']
const validName = (name) => typeof name === 'string' && /^[\p{L}\p{N} _'’\-]{1,18}$/u.test(name)
const validTime = (n) => Number.isSafeInteger(n) && n >= 0 && n < 8640000000000000
const active = (r, now) => r.block && (r.block.kind === 'ban' || r.block.until > now)
const validDecision = (e) => decisions.includes(e.kind) && validName(e.actor) && reasons.includes(e.reason)
const validEvent = (e) =>
  e &&
  validTime(e.at) &&
  Number.isSafeInteger(e.count) &&
  e.count > 0 &&
  (signals.includes(e.kind) || validDecision(e))
function validRecord(r) {
  return (
    r &&
    typeof r.key === 'string' &&
    /^[a-f0-9]{64}$/.test(r.key) &&
    typeof r.id === 'string' &&
    /^[a-f0-9-]{36}$/.test(r.id) &&
    validName(r.name) &&
    typeof r.verified === 'boolean' &&
    typeof r.staff === 'boolean' &&
    Array.isArray(r.events) &&
    r.events.length <= rules.historySize &&
    r.events.every(validEvent) &&
    (r.block === null ||
      (r.verified &&
        r.block &&
        ['ban', 'suspend'].includes(r.block.kind) &&
        validEvent(r.block) &&
        validTime(r.block.until)))
  )
}

export class Moderation {
  records = new Map()
  ids = new Map()
  staff = new Set()
  saved = new Set()
  evictable = new Set()
  dirty = false
  failed = false
  constructor(dir) {
    this.dir = dir
    if (!dir) return
    const data = readJson(join(dir, '.moderation'), rules.fileBytes)
    if (data === null) return
    if (data?.version !== 1 || !Array.isArray(data.records) || data.records.length > rules.maxCases)
      throw Error('Invalid moderation file')
    for (const saved of data.records) {
      if (!validRecord(saved) || this.records.has(saved.key) || this.ids.has(saved.id))
        throw Error('Invalid moderation record')
      const { key, id, name, verified, staff, events, block } = saved
      const row = { key, id, name, verified, staff, events, block }
      this.add(row)
      this.saved.add(row)
      if (!block) this.evictable.add(row)
    }
    this.sweep()
  }
  add(row) {
    this.records.set(row.key, row)
    this.ids.set(row.id, row)
    this.cache = null
  }
  remove(row) {
    this.saved.delete(row)
    this.evictable.delete(row)
    this.records.delete(row.key)
    this.ids.delete(row.id)
    this.cache = null
  }
  blocked(account, now = Date.now()) {
    const row = account && this.records.get(keyFor(account))
    return !!(row && active(row, now))
  }
  attach(c, p) {
    const key = keyFor(c.account, p.saveKey)
    let row = this.records.get(key)
    if (!row) {
      row = { key, id: randomUUID(), verified: !!c.account, events: [], block: null }
      this.add(row)
    }
    this.evictable.delete(row)
    if (this.saved.has(row) && (row.name !== p.name || row.staff !== p.gm)) this.dirty = true
    row.name = p.name
    row.player = p
    row.staff = p.gm
    row.safety = c.safety ??= new AccountSafety()
    c.moderation = row
    if (p.gm) this.staff.add(c)
    row.safety.onSignal = (kind, crossed) => {
      if (!this.records.has(key)) this.add(row)
      if (this.records.get(key) !== row) return
      this.record(row, kind)
      const now = Date.now()
      if (crossed && now - (row.alertAt || 0) >= rules.alertIntervalMs) {
        row.alertAt = now
        for (const staff of this.staff)
          staff.send({
            op: 'log',
            channel: 'Maître du jeu',
            text: 'Sécurité · ' + row.name + ' à examiner dans le panneau MJ.',
          })
      }
    }
    this.cache = null
  }
  detach(c) {
    const row = c.moderation
    if (!row) return
    this.staff.delete(c)
    row.player = null
    this.cache = null
    if (!row.events.length && !row.block) this.remove(row)
    else if (!row.block) this.evictable.add(row)
  }
  record(row, kind, actor, reason = 'review') {
    if (!this.saved.has(row)) {
      if (this.saved.size >= rules.maxCases) {
        const oldest = this.evictable.values().next().value
        if (!oldest) {
          if (!row.player) this.remove(row)
          return null
        }
        this.remove(oldest)
        oldest.events = []
      }
      this.saved.add(row)
    }
    if (!row.player && !row.block) this.evictable.add(row)
    const at = Date.now()
    const last = row.events.at(-1)
    if (!actor && last?.kind === kind && at - last.at < rules.groupMs) {
      row.events[row.events.length - 1] = { kind, count: last.count + 1, at }
    } else {
      if (row.events.length >= rules.historySize) {
        // Keep staff decisions visible even during a flood of incoming signals.
        const firstSignal = row.events.findIndex((e) => !e.actor)
        if (firstSignal < 0 && !actor) return null
        row.events.splice(Math.max(0, firstSignal), 1)
      }
      row.events.push({ kind, at, count: 1, ...(actor ? { actor: actor.name, reason } : {}) })
    }
    this.cache = null
    this.dirty = true
    return row.events.at(-1)
  }
  sweep(now = Date.now()) {
    this.cache = null
    for (const row of this.records.values()) {
      if (row.block && !active(row, now)) {
        row.block = null
        this.dirty = true
        if (!row.player) this.evictable.add(row)
      }
      while (row.events.length && row.events[0].at <= now - ttl) {
        row.events.shift()
        this.dirty = true
      }
      if (!row.block && !row.events.length) {
        this.saved.delete(row)
        if (!row.player) this.remove(row)
      }
    }
  }
  snapshot() {
    const records = []
    for (const { key, id, name, verified, staff, events, block } of this.records.values()) {
      if (events.length || block)
        records.push({ key, id, name, verified, staff, events: events.slice(), block })
    }
    return { version: 1, records }
  }
  async flush() {
    if (!this.dir) {
      this.dirty = false
      return
    }
    if (this.writing) return this.writing
    this.writing = (async () => {
      await Promise.resolve()
      while (this.dirty) {
        this.dirty = false
        try {
          await writeModeration(this.dir, this.snapshot())
          this.failed = false
        } catch {
          this.failed = this.dirty = true
          metrics.failedSaves++
          break
        }
      }
    })()
    try {
      await this.writing
    } finally {
      this.writing = null
    }
  }
  summary(row, now, clock) {
    const last = row.events.at(-1)
    const score = Math.ceil(row.safety?.scoreAt(clock) || 0)
    return {
      id: row.id,
      name: row.name,
      online: !!row.player,
      score,
      last: last?.kind,
      at: last?.at || 0,
      block: active(row, now) ? row.block : null,
    }
  }
  view(c, { id, page = 1, query = '' }) {
    const now = Date.now(),
      clock = performance.now()
    const info = { failed: this.failed, temporary: !this.dir, threshold: limits.alertScore }
    if (id !== undefined) {
      const row = this.ids.get(id)
      if (!row) return { ...info, detail: null }
      return {
        ...info,
        detail: {
          ...this.summary(row, now, clock),
          verified: row.verified,
          protected: row === c.moderation || !!row.staff,
          playerId: row.player?.id,
          events: row.events.filter((e) => e.at > now - ttl).reverse(),
        },
      }
    }
    if (!this.cache || clock - this.cache.time >= menu.statsRefreshMs) {
      const rows = Array.from(this.records.values(), (r) => this.summary(r, now, clock))
      rows.sort((a, b) => b.score - a.score || b.at - a.at || a.name.localeCompare(b.name, 'fr'))
      this.cache = { time: clock, rows }
    }
    const needle = query.toLowerCase().trim()
    const rows = needle
      ? this.cache.rows.filter((r) => r.name.toLowerCase().includes(needle))
      : this.cache.rows
    const pages = Math.max(1, Math.ceil(rows.length / menu.pageSize))
    page = Math.min(page, pages)
    return {
      ...info,
      total: rows.length,
      pages,
      page,
      rows: rows.slice((page - 1) * menu.pageSize, page * menu.pageSize),
    }
  }
  decide(sim, actor, { id, decision, reason }, observe) {
    const row = this.ids.get(id)
    const c = sim.clients.get(actor.id)
    const target = row?.player
    const error = (text) => sim.error(actor, text)
    if (
      !actor.gm ||
      !c ||
      !this.staff.has(c) ||
      !row ||
      row === c.moderation ||
      row.staff ||
      !decisions.includes(decision) ||
      !reasons.includes(reason)
    )
      return error('Décision indisponible.')
    const now = Date.now()
    if (!this.saved.has(row) && this.saved.size >= rules.maxCases && !this.evictable.size)
      return error('Registre de modération complet.')
    if (['warn', 'kick', 'observe'].includes(decision) && !target) return error('Joueur hors ligne.')
    if (['ban', 'suspend', 'lift'].includes(decision)) {
      if (!row.verified || !this.dir) return error('Compte vérifié et stockage persistant nécessaires.')
      if (this.failed) return error('Stockage de modération indisponible.')
      if (!!active(row, now) !== (decision === 'lift'))
        return error('La sanction a changé. Actualisez la fiche.')
    }
    if (decision === 'observe' && !observe(target)) return
    const event = this.record(row, decision, actor, reason)
    if (decision === 'dismiss' && row.safety) {
      row.safety.score = 0
      row.safety.streak = 0
    }
    if (decision === 'lift') row.block = null
    if (decision === 'ban' || decision === 'suspend')
      row.block = { ...event, until: decision === 'ban' ? 0 : now + rules.suspensionHours * 3600000 }
    if (row.block) this.evictable.delete(row)
    else if (!target) this.evictable.add(row)
    if (target && ['warn', 'kick', 'suspend', 'ban'].includes(decision)) {
      const peer = sim.clients.get(target.id)
      const messages = {
        warn: 'Avertissement du maître du jeu. Respectez les règles du royaume.',
        kick: 'Vous avez été exclu de la session.',
        suspend: 'Votre compte est suspendu pour ' + rules.suspensionHours + ' h.',
        ban: 'Votre compte est banni.',
      }
      peer.send({ op: 'log', channel: 'Maître du jeu', text: messages[decision] })
      if (decision !== 'warn') {
        if (peer.close) peer.close()
        else sim.disconnect(peer)
      }
    }
    void this.flush().then(() => {
      if (sim.clients.get(c.id) === c)
        c.send({
          op: 'log',
          channel: 'Maître du jeu',
          text: this.failed
            ? 'Erreur de sauvegarde. Décision en mémoire uniquement.'
            : 'Décision appliquée · ' + row.name,
        })
    })
    return true
  }
}
