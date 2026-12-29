import moderationRules from '../config/moderation.json' with { type: 'json' }
import { staffSampler } from './metrics.js'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { isIP } from 'node:net'
import { limits, metrics, AccountLimits, AccountSafety, Addresses } from './security.js'
import { packetGroup } from './packets.js'
import { networkInterfaces } from 'node:os'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer, WebSocket } from 'ws'
import { Simulation } from './sim.js'
import { serve } from './http.js'
import { createAuth } from './auth.js'
import { server } from './data.js'
import { characterSummary, listCharacters, heroKey } from './save.js'

const heroName = /^[\p{L}\p{N} _'’\-]{1,18}$/u

function json(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(JSON.stringify(body))
}

function logServer(message) {
  console.log(new Date().toISOString(), '[serveur]', message)
}

const closeReasons = {
  1000: 'fermeture normale',
  1001: 'départ du client',
  1002: 'erreur de protocole',
  1003: 'données non prises en charge',
  1005: 'aucun code reçu',
  1006: 'fermeture anormale',
  1007: 'message illisible',
  1008: 'violation de politique',
  1009: 'message trop volumineux',
  1010: 'extension obligatoire',
  1011: 'erreur interne',
  1012: 'redémarrage du service',
  1013: 'réessayer plus tard',
  1014: 'mauvaise passerelle',
  1015: 'échec TLS',
  4000: 'exclu',
}

function disconnectCause(code, detail) {
  const mapped = closeReasons[code] || 'raison inconnue'
  return `code ${code}, ${mapped}` + (detail ? ' : ' + detail : '')
}

function dropSocket(ws, reason) {
  ws.dropReason = reason
  ws.terminate()
}

function liveCharacters(account, names) {
  const found = []
  const heroes = account ? [sim.accounts.get(account)] : names.map((n) => sim.online.get(heroKey(n)))
  for (const p of heroes) if (p && p.account === account) found.push(characterSummary(p))
  return found
}

function mergeCharacters(saved, live) {
  const characters = saved.map((character) => {
    const online = live.find((entry) => entry.name.toLowerCase() === character.name.toLowerCase())
    return online || character
  })
  for (const online of live)
    if (!characters.some((character) => character.name.toLowerCase() === online.name.toLowerCase()))
      characters.push(online)
  return characters
}

async function serveCharacter(req, res) {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname !== '/character') return false
  if (req.method !== 'GET') {
    res.writeHead(405).end()
    return true
  }
  let account = null
  let names = []
  if (auth.enabled) {
    const token = auth.sessionToken(req)
    account = auth.account(token)
    if (!account) {
      json(res, 401, { error: 'Authentification requise.' })
      return true
    }
  } else {
    const listed = (url.searchParams.get('names') || url.searchParams.get('name') || '')
      .split(',')
      .map((name) => name.normalize('NFC').trim())
      .filter(Boolean)
    if (!listed.length) {
      json(res, 200, { character: null, characters: [] })
      return true
    }
    if (listed.length > 32 || listed.some((name) => !heroName.test(name))) {
      json(res, 400, { error: 'Nom invalide.' })
      return true
    }
    const seen = new Set()
    names = []
    for (const name of listed) {
      const key = name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      names.push(name)
    }
  }
  let saved = []
  if (saveDir) {
    try {
      if (req.dev && sim.store) for (const name of names) await sim.store.refresh(name)
      saved = listCharacters(sim.store, account, names)
    } catch (error) {
      metrics.failedSaves++
      json(res, 500, { error: 'Sauvegarde indisponible.' })
      return true
    }
    if (saved === false) {
      json(res, 200, { character: null, characters: [], error: 'Sauvegarde illisible.' })
      return true
    }
  }
  const characters = mergeCharacters(saved, liveCharacters(account, names))
  const requested = (url.searchParams.get('name') || '').normalize('NFC').trim().toLowerCase()
  const character =
    (requested && characters.find((entry) => entry.name.toLowerCase() === requested)) || characters[0] || null
  json(res, 200, { character, characters })
  return true
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const saveDir =
  process.env.FROSTVALE_SAVE === '0'
    ? null
    : process.env.FROSTVALE_SAVE_DIR || join(root, server.saveDir || 'save')
const production = process.env.FROSTVALE_PRODUCTION === '1'
export const sim = new Simulation({
  saveDir,
  asyncSaves: true,
  onEvent: ({ type, name, actor, action, accepted }) => {
    if (type === 'gm') return logServer(`MJ ${actor} ${action} ${accepted ? 'ok' : 'refus'}`)
    if (localDev) logServer(`Personnage ${type === 'character-created' ? 'créé' : 'chargé'} : ${name}.`)
  },
})
const auth = createAuth()
if (process.env.FROSTVALE_PRODUCTION === '1') {
  const redirect = process.env.IAM_REDIRECT_URI || process.env.AUTHENTIK_REDIRECT_URI || ''
  if (!auth.enabled || !redirect.startsWith('https://')) {
    console.error(
      'Production : définir IAM_ISSUER, IAM_CLIENT_ID, IAM_CLIENT_SECRET et IAM_REDIRECT_URI=https://…/auth/callback.',
    )
    process.exit(1)
  }
}

function serveHealth(req, res) {
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname !== '/healthz') return false
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405).end()
    return true
  }
  res.writeHead(200, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(req.method === 'HEAD' ? undefined : 'ok')
  return true
}

function redirectToLogin(req, res) {
  if (!auth.enabled || (req.method !== 'GET' && req.method !== 'HEAD')) return false
  const path = new URL(req.url, 'http://localhost').pathname
  if (path !== '/' && path !== '/client/index.html') return false
  if (auth.validSession(auth.sessionToken(req))) return false
  res.writeHead(302, {
    Location: auth.canonicalHref(req, '/auth/login') || '/auth/login',
    'Cache-Control': 'no-store',
  })
  res.end()
  return true
}

if (auth.enabled) sim.staffStats = staffSampler(saveDir)
const accounts = new AccountLimits()
const addresses = new Addresses()
const activeAccounts = new Map()
process.on('SIGUSR2', () => {
  const samples = sim.timings.samples
  const avg = samples.length ? samples.reduce((n, s) => n + s.total, 0) / samples.length : 0
  let worstIp = 0,
    worstClient = 0
  for (const entry of addresses.values()) worstIp = Math.max(worstIp, entry.violations)
  for (const client of sim.clients.values()) worstClient = Math.max(worstClient, client.violations || 0)
  const now = performance.now()
  let maxScore = 0
  for (const entry of accounts.values()) maxScore = Math.max(maxScore, entry.scoreAt(now))
  logServer(
    JSON.stringify({
      ...metrics,
      trackedAccounts: accounts.size,
      maxScore: Math.ceil(maxScore),
      worstIp,
      worstClient,
      tickMeanMs: avg,
      tickMaxMs: sim.timings.report()?.max ?? 0,
      pending: sim.store?.writer.pending.size ?? 0,
    }),
  )
})
const trusted = new Set((process.env.FROSTVALE_PROXY_IPS || '').split(',').filter(Boolean))
const loopback = (ip) => ip === '127.0.0.1' || ip === '::1'
const normalize = (ip) => ip?.replace(/^::ffff:(?=\d+\.)/, '')
const localDev =
  process.env.FROSTVALE_DEV === '1' &&
  !auth.enabled &&
  !production &&
  !trusted.size &&
  loopback(normalize(process.env.HOST || '127.0.0.1'))
const secure = auth.origin?.startsWith('https:')
const importMap = readFileSync(join(root, 'client/index.html'), 'utf8').match(
  /<script type="importmap">([\s\S]*?)<\/script>/,
)[1]
const digest = createHash('sha256').update(importMap).digest('base64')
const csp = `default-src 'self'; script-src 'self' 'sha256-${digest}'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' ${auth.origin?.replace(/^http/, 'ws') || ''}; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`
const forwardedHeaders = (h) =>
  Object.keys(h).some((k) => k === 'forwarded' || k === 'x-real-ip' || k.startsWith('x-forwarded-'))
function inspectRequest(req, upgrade) {
  const h = req.headers
  const remote = normalize(req.socket.remoteAddress)
  const forwarded = forwardedHeaders(h)
  const proxy = trusted.has(remote) && !(loopback(remote) && req.url === '/healthz' && !forwarded)
  const ip = proxy ? h['x-forwarded-for'] : remote
  if (!ip || !isIP(ip)) return 403
  const now = performance.now()
  const b = addresses.acquire(normalize(ip), now)
  if (!b || !b.take(upgrade ? 'handshake' : 'http', now)) return 429
  if ((!proxy && forwarded) || h.forwarded !== undefined) return 403
  req.budget = b
  if (
    h['transfer-encoding'] !== undefined ||
    (h['content-length'] !== undefined && h['content-length'] !== '0')
  )
    return 413
  if (
    !/^\/(?!\/)/.test(req.url) ||
    req.url.includes('\\') ||
    !h.host ||
    req.headersDistinct.host?.length !== 1
  )
    return 400
  const path = new URL(req.url, 'http://localhost').pathname
  const port = req.socket.localPort
  const host = h.host.toLowerCase()
  const local =
    loopback(remote) && !proxy && ['localhost', '127.0.0.1', '[::1]'].some((n) => host === n + ':' + port)
  const direct = local || host === normalize(req.socket.localAddress) + ':' + port
  const origin = auth.origin || 'http://' + host
  if (
    proxy &&
    (h['x-forwarded-proto'] !== (secure ? 'https' : 'http') ||
      (h['x-forwarded-host'] !== undefined && h['x-forwarded-host'] !== host))
  )
    return 403
  if (direct && !upgrade && path === '/healthz') return 0
  if (production && !proxy) return 403
  if (auth.enabled) {
    if (upgrade) {
      const token = auth.sessionToken(req)
      if (!auth.validSession(token)) {
        metrics.oauthInvalid++
        return 401
      }
      req.account = auth.account(token)
      if (activeAccounts.has(req.account)) return 409
    }
    if (
      host !== new URL(origin).host &&
      !(
        local &&
        !production &&
        !upgrade &&
        ['/', '/client/index.html', '/auth/login', '/character'].includes(path)
      )
    )
      return 403
  } else if (!direct) return 403
  if (h.origin !== undefined ? h.origin !== origin : upgrade && (auth.enabled || !local)) return 403
  if (upgrade && req.url !== '/') return 404
  if (req.account) {
    req.safety = accounts.acquire(req.account, now)
    if (!req.safety) return 429
  }
  if (!upgrade) {
    if (path.startsWith('/auth/') && !b.take('auth', now)) return 429
    if (path === '/character' && !b.take('character', now)) return 429
    if (!['GET', 'HEAD'].includes(req.method) && !(path === '/auth/logout' && req.method === 'POST'))
      return 405
  }
  req.dev = localDev && local && loopback(normalize(req.socket.localAddress))
  return 0
}
const http = createServer(
  {
    maxHeaderSize: limits.headerBytes,
    headersTimeout: limits.headerMs,
    requestTimeout: limits.requestMs,
    connectionsCheckingInterval: 1000,
  },
  async (req, res) => {
    res.setHeader('Content-Security-Policy', csp)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()')
    res.setHeader('Cache-Control', 'no-store')
    if (secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000')
    try {
      const status = inspectRequest(req, false)
      if (status) {
        metrics.refused++
        return res.writeHead(status, { Connection: 'close' }).end()
      }
      if (serveHealth(req, res)) return
      const logout =
        auth.enabled &&
        req.method === 'POST' &&
        req.url === '/auth/logout' &&
        auth.account(auth.sessionToken(req))
      if (await auth.handle(req, res)) {
        const session = logout && activeAccounts.get(logout)
        if (session && res.statusCode === 204 && !auth.validSession(session.authToken))
          session.close(1008, 'Session expirée')
        return
      }
      if (await serveCharacter(req, res)) return
      if (redirectToLogin(req, res)) return
      await serve(req, res)
    } catch {
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }
  },
)
http.maxConnections = limits.maxConnections
http.setTimeout(limits.requestMs)
http.on('drop', () => metrics.refused++)
const sockets = new WebSocketServer({
  noServer: true,
  autoPong: false,
  maxPayload: limits.maxPayload,
  perMessageDeflate: false,
  maxFragments: limits.maxFragments,
  maxBufferedChunks: limits.maxFragments * 4,
  closeTimeout: limits.closeMs,
})
http.on('upgrade', (req, socket, head) => {
  try {
    const status = inspectRequest(req, true)
    if (status || sockets.clients.size >= limits.maxSockets || req.budget.active >= limits.perIp) {
      metrics.refused++
      socket.end(`HTTP/1.1 ${status || 429} Rejected\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`)
      return
    }
    sockets.handleUpgrade(req, socket, head, (ws) => sockets.emit('connection', ws, req))
  } catch {
    metrics.refused++
    socket.destroy()
  }
})
sockets.on('connection', (ws, req) => {
  const token = auth.sessionToken(req)
  const account = auth.account(token)
  if (account) activeAccounts.set(account, ws)
  const ip = req.budget
  ip.active++
  metrics.sockets++
  const socketBudget = req.safety ?? new AccountSafety()
  let budget = socketBudget
  const client = sim.connect(
    (msg) => {
      if (ws.readyState !== WebSocket.OPEN) return
      if (auth.enabled && !auth.validSession(token)) return ws.close(1008, 'Session expirée')
      if (ws.bufferedAmount > limits.maxBuffered) return dropSocket(ws, 'envoi saturé')
      ws.send(JSON.stringify(msg))
      if (ws.bufferedAmount > limits.maxBuffered) dropSocket(ws, 'envoi saturé')
    },
    req.dev,
    () => ws.close(4000, 'Exclu'),
    account,
    auth.entitlements(token),
  )
  client.safety = budget
  budget.active = true
  if (!account)
    client.bindSafety = (key) => {
      const record = accounts.acquire('hero/' + key, performance.now())
      if (!record) return false
      record.active = true
      client.safety = budget = record
      return true
    }
  ws.authToken = token
  ws.alive = true
  const deadline = setTimeout(() => {
    if (!sim.players.has(client.id)) ws.close(1008, 'Connexion expirée')
  }, limits.joinMs)
  ws.on('error', () => {
    reject()
  })
  ws.on('close', (code) => {
    clearTimeout(deadline)
    budget.active = false
    budget.last = performance.now()
    if (account) activeAccounts.delete(account)
    ip.active--
    ip.last = performance.now()
    metrics.sockets--
    const label = req.dev ? sim.players.get(client.id)?.name || client.id : client.id
    logServer(`Déconnexion de jeu : ${label} (${disconnectCause(code, ws.dropReason)}).`)
    sim.disconnect(client)
    if (!stopping) syncWorld()
  })
  function reject(code, reason) {
    metrics.rejected++
    ip.violations++
    client.violations = (client.violations || 0) + 1
    if (code) ws.close(code, reason)
  }
  function accept(now) {
    if (ws.readyState !== WebSocket.OPEN) return false
    metrics.packets++
    if (!auth.validSession(token)) return reject(1008, 'Session expirée')
    if (!socketBudget.take('all', now, server.maxPacketsPerSecond)) return reject(1008, 'Trop de messages')
    if (ws.bufferedAmount > limits.maxBuffered) {
      dropSocket(ws, 'envoi saturé')
      return false
    }
    return true
  }
  ws.on('pong', () => {
    if (accept(performance.now())) ws.alive = true
  })
  ws.on('ping', (data) => {
    const now = performance.now()
    if (!accept(now)) return
    if (!budget.take('ping', now)) return reject(1008, 'Trop de messages')
    ws.pong(data)
  })
  ws.on('message', (data, binary) => {
    const now = performance.now()
    if (!accept(now)) return
    if (binary) return reject(1008, 'Message binaire refusé')
    let msg
    try {
      msg = JSON.parse(data.toString())
    } catch {
      return reject(1007, 'Message illisible')
    }
    let group = packetGroup(msg)
    if (group === 'skill' && msg.op === 'auto' && sim.nodes.has(msg.target)) group = 'harvest'
    if (
      !group ||
      (group === 'join' && sim.players.has(client.id)) ||
      (group !== 'join' && group !== 'ping' && !sim.players.has(client.id))
    ) {
      budget.signal('impossible', now)
      return reject(budget.take('invalid', now) ? 0 : 1008, 'Message invalide')
    }
    if (!budget.take(group, now)) {
      metrics.throttled++
      if (client.moderation) sim.moderation.record(client.moderation, 'throttled')
      return reject(budget.severe(group) ? 1008 : 0, 'Trop de messages')
    }
    if (group === 'move' && msg.seq !== undefined) {
      if (msg.seq <= client.lastSeq) return reject()
      client.lastSeq = msg.seq
    }
    sim.receive(client, msg)
    if (group === 'join' && sim.players.has(client.id)) {
      clearTimeout(deadline)
      syncWorld()
    }
  })
})
let previous = 0
setInterval(() => {
  metrics.packetsPerSecond = metrics.packets - previous
  previous = metrics.packets
}, 1000).unref()
setInterval(() => {
  sim.sweepRestrictions(Date.now())
  accounts.sweep(performance.now())
  addresses.sweep(performance.now())
  auth.sweep()
}, limits.sweepMs).unref()
setInterval(() => sim.store?.writer.retry(), limits.retryMs).unref()
setInterval(() => {
  for (const ws of sockets.clients) {
    if (ws.readyState !== WebSocket.OPEN) continue
    if (!auth.validSession(ws.authToken)) ws.close(1008, 'Session expirée')
    else if (!ws.alive) dropSocket(ws, 'pas de réponse au heartbeat')
    else {
      ws.alive = false
      ws.ping()
    }
  }
}, server.heartbeatSeconds * 1000)
let worldTimer = null
function syncWorld() {
  if (sim.players.size) {
    if (!worldTimer) worldTimer = setInterval(() => sim.tick(), 1000 / server.tickRate)
  } else if (worldTimer) {
    clearInterval(worldTimer)
    worldTimer = null
  }
}
let stopping = false
setInterval(() => {
  if (stopping) return
  sim.moderation.sweep()
  void sim.moderation.flush()
}, moderationRules.flushMs).unref()
const shutdown = async () => {
  if (stopping) return
  stopping = true
  http.close()
  clearInterval(worldTimer)
  for (const ws of sockets.clients) ws.terminate()
  sim.saveAll()
  const writer = sim.store?.writer
  if (writer) {
    await writer.retry()
    if (writer.failed) await writer.retry()
    while (writer.failed) {
      console.error('Échec de sauvegarde. Nouvelle tentative en cours.')
      await new Promise((resolve) => setTimeout(resolve, limits.retryMs))
      await writer.retry()
    }
  }
  await sim.moderation.flush()
  while (saveDir && sim.moderation.dirty) {
    console.error('Échec de sauvegarde de la modération. Nouvelle tentative en cours.')
    await new Promise((resolve) => setTimeout(resolve, limits.retryMs))
    await sim.moderation.flush()
  }
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
const port = Number(process.env.PORT ?? server.port)
http.listen(port, process.env.HOST || '127.0.0.1', () => {
  const { address, port } = http.address()
  const host = address === '0.0.0.0' ? 'localhost' : address.includes(':') ? '[' + address + ']' : address
  console.log('Frostvale · http://' + host + ':' + port)
  if (address !== '0.0.0.0') return
  let interfaces
  try {
    interfaces = networkInterfaces()
  } catch {
    return
  }
  for (const nic of Object.values(interfaces).flat()) {
    if (
      nic.family === 'IPv4' &&
      !nic.internal &&
      /^(10\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(nic.address)
    )
      console.log('Réseau local · http://' + nic.address + ':' + port)
  }
})
