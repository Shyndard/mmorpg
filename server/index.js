import { networkInterfaces } from 'node:os'
import { createServer } from 'node:http'
import { WebSocketServer, WebSocket } from 'ws'
import { Simulation } from './sim.js'
import { serve } from './http.js'
import { createAuth } from './auth.js'
import { server } from './data.js'

const sim = new Simulation()
const auth = createAuth()
const http = createServer(async (req, res) => {
  if (!(await auth.handle(req, res))) await serve(req, res)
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
      if (ws.bufferedAmount > 1024 * 1024) return ws.terminate()
      ws.send(JSON.stringify(msg))
    },
    dev,
    () => ws.close(4000, 'Exclu'),
    auth.username(authToken),
  )
  ws.authToken = authToken
  ws.alive = true
  let count = 0,
    start = Date.now()
  ws.on('pong', () => {
    ws.alive = true
  })
  ws.on('error', () => ws.terminate())
  ws.on('close', () => sim.disconnect(client))
  ws.on('message', (data, binary) => {
    if (!auth.validSession(authToken)) return ws.close(1008, 'Session expirée')
    const now = Date.now()
    if (now - start >= 1000) {
      count = 0
      start = now
    }
    if (binary || ++count > server.maxPacketsPerSecond) return ws.close(1008)
    let msg
    try {
      msg = JSON.parse(data.toString())
    } catch {
      return ws.close(1007)
    }
    sim.receive(client, msg)
  })
})

setInterval(() => {
  for (const ws of sockets.clients) {
    if (!auth.validSession(ws.authToken)) ws.terminate()
    else if (!ws.alive) ws.terminate()
    else {
      ws.alive = false
      ws.ping()
    }
  }
}, server.heartbeatSeconds * 1000)
setInterval(() => sim.tick(), 1000 / server.tickRate)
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
