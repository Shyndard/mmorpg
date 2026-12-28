import { networkInterfaces } from 'node:os'
import { createServer } from 'node:http'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer, WebSocket } from 'ws'
import { Simulation } from './sim.js'
import { serve } from './http.js'
import { createAuth } from './auth.js'
import { server } from './data.js'
import { characterSummary, listCharacters, readSave } from './save.js'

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

function closeDetail(reason) {
  if (reason == null || reason === '') return ''
  const text = Buffer.isBuffer(reason) ? reason.toString('utf8') : String(reason)
  return text
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .trim()
    .slice(0, 80)
}

function disconnectCause(code, reason, local) {
  const mapped = closeReasons[code] || 'raison inconnue'
  const detail = closeDetail(local) || closeDetail(reason)
  if (detail && detail.toLowerCase() !== mapped) return `code ${code}, ${mapped} : ${detail}`
  return `code ${code}, ${mapped}`
}

function dropSocket(ws, reason) {
  ws.dropReason = reason
  ws.terminate()
}

function liveCharacters(account, names) {
  const found = []
  for (const p of sim.players.values()) {
    if (account) {
      if (p.account && p.account.toLowerCase() === account.toLowerCase()) found.push(characterSummary(p))
    } else if (names.some((name) => p.name.toLowerCase() === name.toLowerCase()))
      found.push(characterSummary(p))
  }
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

function serveCharacter(req, res) {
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
    account = auth.username(token)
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
      saved = listCharacters(saveDir, account, names)
    } catch (error) {
      console.error('Character lookup failed:', error)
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
export const sim = new Simulation({
  saveDir,
  onEvent: ({ type, name, account }) => {
    const owner = account || 'sans compte'
    if (type === 'character-created') logServer(`Personnage créé : ${name} (${owner}).`)
    else if (type === 'character-loaded') logServer(`Personnage chargé : ${name} (${owner}).`)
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

const http = createServer(async (req, res) => {
  if (serveHealth(req, res)) return
  if (await auth.handle(req, res)) return
  if (serveCharacter(req, res)) return
  if (redirectToLogin(req, res)) return
  await serve(req, res)
})
const sockets = new WebSocketServer({
  server: http,
  maxPayload: 2048,
  perMessageDeflate: false,
  verifyClient: ({ origin, req }, done) => {
    if (!origin) return done(!auth.enabled && auth.validSession(auth.sessionToken(req)))
    try {
      if (new URL(origin).host !== req.headers.host) return done(false, 403, 'Origine invalide')
    } catch {
      return done(false, 403, 'Origine invalide')
    }
    if (!auth.validSession(auth.sessionToken(req))) return done(false, 401, 'Authentification requise')
    done(true)
  },
})

sockets.on('connection', (ws, req) => {
  const authToken = auth.sessionToken(req)
  const account = auth.username(authToken)
  logServer(`Connexion de jeu : ${account || 'sans compte'}.`)
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)
  const localHost = /^(localhost|127\.0\.0\.1|\[::1\])(:[0-9]+)?$/i.test(req.headers.host)
  const dev =
    process.env.FROSTVALE_DEV !== '0' &&
    local &&
    localHost &&
    !req.headers.forwarded &&
    !req.headers['x-forwarded-for']
  const client = sim.connect(
    (msg) => {
      if (ws.readyState !== WebSocket.OPEN) return
      if (ws.bufferedAmount > 1024 * 1024) return dropSocket(ws, 'envoi saturé')
      ws.send(JSON.stringify(msg))
    },
    dev,
    () => ws.close(4000, 'Exclu'),
    account,
    auth.entitlements(authToken),
  )
  ws.authToken = authToken
  ws.alive = true
  let count = 0,
    start = Date.now()
  ws.on('pong', () => {
    ws.alive = true
  })
  ws.on('error', () => {
    logServer(`Erreur WebSocket : ${account || 'sans compte'}.`)
    dropSocket(ws, 'erreur WebSocket')
  })
  ws.on('close', (code, reason) => {
    const character = sim.players.get(client.id)
    logServer(
      `Déconnexion de jeu : ${character?.name || account || 'connexion sans personnage'} (${disconnectCause(code, reason, ws.dropReason)}).`,
    )
    sim.disconnect(client)
    syncWorld()
  })
  ws.on('message', (data, binary) => {
    if (!auth.validSession(authToken)) return ws.close(1008, 'Session expirée')
    const now = Date.now()
    if (now - start >= 1000) {
      count = 0
      start = now
    }
    if (binary) return ws.close(1008, 'Message binaire refusé')
    if (++count > server.maxPacketsPerSecond) return ws.close(1008, 'Trop de messages')
    let msg
    try {
      msg = JSON.parse(data.toString())
    } catch {
      return ws.close(1007, 'Message illisible')
    }
    sim.receive(client, msg)
    syncWorld()
  })
})

setInterval(() => {
  for (const ws of sockets.clients) {
    if (!auth.validSession(ws.authToken)) dropSocket(ws, 'session expirée')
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
const shutdown = () => {
  sim.saveAll()
  process.exit(0)
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
const port = Number(process.env.PORT ?? server.port)
http.listen(port, process.env.HOST || '0.0.0.0', () => {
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
