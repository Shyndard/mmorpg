// Offline CPU and payload probe. Run each population in its own Node process.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const round = (n) => Math.round(n * 100) / 100
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
const percentile = (sorted, p) => sorted[Math.ceil(sorted.length * p) - 1]

async function measure(count, dense) {
  let seed = 42
  Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32
  const { Simulation } = await import('../server/sim.js')
  const { server, game, setLevel } = await import('../server/data.js')
  const { maxLevel } = await import('../shared/rules.js')
  const { movePetToInstance } = await import('../server/familiars.js')
  const { socialState, updateDirectory } = await import('../server/social.js')
  const { limit, height, blocked } = await import('../shared/world.js')
  // Only this disposable child sees a different limit. No file or socket is opened for players.
  server.maxPlayers = count
  const sim = new Simulation()
  const side = Math.ceil(Math.sqrt(count))
  const step = dense ? 20 / side : (2 * limit - 80) / side
  let bytes = 0
  const clients = []
  for (let i = 0; i < count; i++) {
    const c = sim.connect((msg) => {
      bytes += Buffer.byteLength(JSON.stringify(msg))
    })
    sim.receive(c, { op: 'join', name: 'Bot' + i, race: 0, job: 0, color: '#336699', delta: true, stream: 2 })
    const p = sim.players.get(c.id)
    if (!p) throw new Error('Join rejected for bot ' + i)
    setLevel(p, maxLevel)
    for (let attempt = 0; ; attempt++) {
      if (attempt === 500) throw new Error('No walkable position')
      const offset = () => (attempt ? (Math.random() - 0.5) * (dense ? 20 : step) : 0)
      const x = (dense ? game.spawn.x : 0) + ((i % side) + 0.5 - side / 2) * step + offset()
      const z = (dense ? game.spawn.z : 0) + (Math.floor(i / side) + 0.5 - side / 2) * step + offset()
      if (blocked(x, z)) continue
      Object.assign(p, { x, z, y: height(x, z) })
      movePetToInstance(sim, p)
      break
    }
    clients.push(c)
  }
  bytes = 0
  const start = performance.now()
  sim.tick()
  const firstMs = performance.now() - start
  const firstBytes = bytes
  const times = []
  const warmup = count >= 1000 ? 2 : 10
  const samples = count >= 1000 ? 10 : 100
  const budgetMs = 1000 / server.tickRate
  for (let seq = 1; seq <= samples + warmup; seq++) {
    if (seq === warmup + 1) bytes = 0
    const t = performance.now()
    for (const [i, c] of clients.entries()) {
      const yaw = i + seq * 0.15
      sim.receive(c, { op: 'move', x: Math.sin(yaw), z: Math.cos(yaw), yaw, seq })
    }
    sim.tick()
    if (seq > warmup) times.push(performance.now() - t)
  }
  times.sort((a, b) => a - b)
  const peers = clients.map(
    (c) => [...c.seen.keys()].filter((id) => id !== c.id && sim.players.has(id)).length,
  )
  // Separate diagnostic after the main measurement, not a subtraction from the tick.
  const social = []
  for (let i = 0; i < 5; i++) {
    const t = performance.now()
    updateDirectory(sim)
    for (const c of clients) socialState(sim, sim.players.get(c.id), c, {})
    social.push(performance.now() - t)
  }
  return {
    count,
    layout: dense ? 'town' : 'spread',
    warmup,
    samples,
    budgetMs,
    level: maxLevel,
    pets: sim.pets.size,
    mobs: sim.mobs.size,
    alive: [...sim.players.values()].filter((p) => p.hp > 0).length,
    meanVisiblePeersAtEnd: round(mean(peers)),
    firstMs: round(firstMs),
    firstBytes,
    meanMs: round(mean(times)),
    medianMs: round(percentile(times, 0.5)),
    p95Ms: samples >= 100 ? round(percentile(times, 0.95)) : null,
    maxMs: round(times.at(-1)),
    lateTicks: times.filter((t) => t > budgetMs).length,
    bytesPerTick: round(bytes / samples),
    projectedMbps: round(((bytes / samples) * server.tickRate * 8) / 1e6),
    socialOnlyMedianMs: round(
      percentile(
        social.sort((a, b) => a - b),
        0.5,
      ),
    ),
  }
}

async function measureSaves(count) {
  const { Simulation } = await import('../server/sim.js')
  const { player } = await import('../server/actors.js')
  const { nameTaken } = await import('../server/save.js')
  const saveDir = mkdtempSync(join(tmpdir(), 'frostvale-bench-'))
  try {
    const sim = new Simulation({ saveDir })
    for (let i = 0; i < count; i++) {
      const p = player('p' + i, { name: 'Bot' + i, race: 0, job: 0, color: '#336699' })
      p.account = 'account' + i
      sim.players.set(p.id, p)
    }
    sim.saveAll()
    const saveMs = [],
      lookupMs = []
    for (let i = 0; i < 5; i++) {
      const start = performance.now()
      sim.saveAll()
      const saved = performance.now()
      if (nameTaken(saveDir, 'NewHero')) throw new Error('Unexpected name collision')
      saveMs.push(round(saved - start))
      lookupMs.push(round(performance.now() - saved))
    }
    return { count, saveMs, lookupMs }
  } finally {
    rmSync(saveDir, { recursive: true, force: true })
  }
}

if (process.argv[2] === '--saves') {
  const results = []
  for (const count of [10, 100, 1000]) results.push(await measureSaves(count))
  console.log(JSON.stringify({ node: process.version, platform: process.platform, results }, null, 2))
} else if (process.argv[2] === '--case') {
  const count = Number(process.argv[3])
  const dense = process.argv[4] === 'town'
  if (!Number.isInteger(count) || count < 1 || count > (dense ? 200 : 1000)) throw new Error('Invalid size')
  console.log(JSON.stringify(await measure(count, dense)))
} else {
  const results = []
  const started = new Date().toISOString()
  for (const count of [10, 50, 100, 200, 1000]) {
    for (const layout of count === 1000 ? ['spread'] : ['spread', 'town']) {
      const args = [fileURLToPath(import.meta.url), '--case', String(count), layout]
      results.push(JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8' })))
    }
  }
  console.log(
    JSON.stringify(
      {
        started,
        stream: 2,
        node: process.version,
        cpu: cpus()[0].model,
        platform: process.platform,
        arch: process.arch,
        results,
      },
      null,
      2,
    ),
  )
}
