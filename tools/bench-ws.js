// Exercise the actual server on loopback with isolated saves and no external IAM.
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, rmSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { entityStream } from '../shared/stream.js'
import { server } from '../server/data.js'

const count = 50
const seconds = 65

if (process.argv[2] === '--local-server' && process.send) {
  server.maxPlayers = count
  const { sim } = await import('../server/index.js')
  process.on('message', () => process.send(sim.timings.report()))
  process.on('disconnect', () => process.exit())
} else {
  const dir = mkdtempSync(join(tmpdir(), 'frostvale-ws-'))
  const child = fork(new URL(import.meta.url), ['--local-server'], {
    env: { HOST: '127.0.0.1', PORT: '0', FROSTVALE_SAVE_DIR: dir, FROSTVALE_DEV: '0' },
    silent: true,
  })
  const peers = []
  let timer
  try {
    child.stderr.pipe(process.stderr)
    const [line] = await once(child.stdout, 'data', { signal: AbortSignal.timeout(15000) })
    const port = String(line).match(/127\.0\.0\.1:(\d+)/)?.[1]
    if (!port) throw new Error('Missing local server address')
    let bytes = 0,
      seq = 0,
      failure
    const latencies = []
    const starts = []
    await Promise.all(
      Array.from({ length: count }, async (_, i) => {
        const ws = new WebSocket('ws://127.0.0.1:' + port)
        const peer = { ws, i, heroes: new Set(), ack: 0 }
        peers.push(peer)
        const decode = entityStream()
        ws.on('error', (error) => {
          failure = error
        })
        ws.on('close', () => {
          failure = new Error('Unexpected disconnect')
        })
        ws.on('message', (data) => {
          bytes += data.length
          const msg = decode(JSON.parse(data))
          if (msg.op === 'welcome') peer.id = msg.id
          if (msg.op === 'error') failure = new Error(msg.text)
          if (msg.op !== 'state') return
          for (const id of msg.remove) peer.heroes.delete(id)
          for (const e of msg.entities) {
            if (e.kind === 'player') peer.heroes.add(e.id)
            if (e.id === peer.id && e.seq > peer.ack) {
              peer.ack = e.seq
              latencies.push(performance.now() - starts[e.seq])
            }
          }
        })
        await once(ws, 'open', { signal: AbortSignal.timeout(10000) })
        ws.send(
          JSON.stringify({
            op: 'join',
            name: 'Bot' + i,
            race: 0,
            job: 0,
            color: '#336699',
            delta: true,
            stream: 2,
          }),
        )
      }),
    )
    const deadline = performance.now() + 10000
    while (peers.some((p) => p.heroes.size !== count)) {
      if (failure) throw failure
      if (performance.now() > deadline) throw new Error('Initial synchronization timed out')
      await sleep(20)
    }
    const start = performance.now()
    bytes = 0
    timer = setInterval(() => {
      starts[++seq] = performance.now()
      for (const { ws, i } of peers) {
        const yaw = i + seq * 0.15
        ws.send(JSON.stringify({ op: 'move', seq, yaw, x: Math.sin(yaw), z: Math.cos(yaw) }))
      }
    }, 1000 / server.tickRate)
    await sleep(seconds * 1000)
    clearInterval(timer)
    const elapsed = performance.now() - start
    const response = once(child, 'message', { signal: AbortSignal.timeout(5000) })
    child.send('report')
    const [timings] = await response
    if (failure) throw failure
    const saved = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'guilds.json').length
    if (saved !== count || !peers.every((p) => p.heroes.size === count && p.ack > 0 && p.ack >= seq - 5))
      throw new Error('Incomplete saves or stale state')
    latencies.sort((a, b) => a - b)
    const ackMs = (fraction) => Math.round(latencies[Math.ceil(latencies.length * fraction) - 1] * 100) / 100
    console.log(
      JSON.stringify(
        {
          node: process.version,
          count,
          seconds,
          saved,
          movesPerClient: seq,
          acknowledgements: latencies.length,
          ackP95Ms: ackMs(0.95),
          ackP99Ms: ackMs(0.99),
          payloadMbps: Math.round((bytes * 8) / elapsed / 10) / 100,
          timings,
        },
        null,
        2,
      ),
    )
  } finally {
    clearInterval(timer)
    for (const { ws } of peers) ws.terminate()
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit')
      child.kill()
      await exited
    }
    rmSync(dir, { recursive: true, force: true })
  }
}
