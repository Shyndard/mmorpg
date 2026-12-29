import { Worker } from 'node:worker_threads'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, lstatSync, statfsSync } from 'node:fs'
import { cpus, freemem, loadavg, totalmem, uptime } from 'node:os'
import menu from '../config/gm-menu.json' with { type: 'json' }
import { join } from 'node:path'

let cpuSample = { usage: process.cpuUsage(), at: process.hrtime.bigint() }

function readText(path) {
  try {
    return readFileSync(path, 'utf8').trim()
  } catch {
    return null
  }
}

function finite(value) {
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function cgroupMemory() {
  const current = finite(readText('/sys/fs/cgroup/memory.current'))
  const max = readText('/sys/fs/cgroup/memory.max')
  if (current !== null && max && max !== 'max') {
    const total = finite(max)
    if (total !== null && total > 0)
      return { total, used: current, free: Math.max(0, total - current), source: 'cgroup' }
  }
  const used = finite(readText('/sys/fs/cgroup/memory/memory.usage_in_bytes'))
  const limit = finite(readText('/sys/fs/cgroup/memory/memory.limit_in_bytes'))
  if (used !== null && limit !== null && limit > 0 && limit < 1e15)
    return { total: limit, used, free: Math.max(0, limit - used), source: 'cgroup' }
  return null
}

function linuxMemory() {
  const text = readText('/proc/meminfo')
  if (!text) return null
  const totalKb = finite(/MemTotal:\s+(\d+)/.exec(text)?.[1])
  const availableKb = finite(/MemAvailable:\s+(\d+)/.exec(text)?.[1])
  if (totalKb === null || availableKb === null || totalKb <= 0) return null
  const total = totalKb * 1024
  const free = availableKb * 1024
  return { total, used: Math.max(0, total - free), free, source: 'os' }
}

let darwinMemory = { at: 0, value: null }

function macMemory() {
  if (process.platform !== 'darwin') return null
  if (darwinMemory.value && Date.now() - darwinMemory.at < 2000) return darwinMemory.value
  try {
    const text = execFileSync('vm_stat', { encoding: 'utf8', timeout: 500 })
    const page = finite(/page size of (\d+) bytes/.exec(text)?.[1]) || 4096
    const pages = (label) => finite(new RegExp(label + ':\\s+(\\d+)').exec(text)?.[1]) || 0
    const free = (pages('Pages free') + pages('Pages inactive') + pages('Pages speculative')) * page
    const total = totalmem()
    const value = { total, used: Math.max(0, total - free), free, source: 'os' }
    darwinMemory = { at: Date.now(), value }
    return value
  } catch {
    return null
  }
}

function hostMemory() {
  return (
    cgroupMemory() ||
    linuxMemory() ||
    macMemory() || {
      total: totalmem(),
      used: Math.max(0, totalmem() - freemem()),
      free: freemem(),
      source: 'os',
    }
  )
}

function cpuLimit() {
  const cores = Math.max(1, cpus().length)
  const cpuMax = readText('/sys/fs/cgroup/cpu.max')
  if (cpuMax) {
    const [quota, period] = cpuMax.split(/\s+/)
    if (quota && quota !== 'max') {
      const q = finite(quota)
      const p = finite(period)
      if (q !== null && p !== null && q > 0 && p > 0) return Math.round((q / p) * 100) / 100
    }
  }
  const quota = finite(readText('/sys/fs/cgroup/cpu/cpu.cfs_quota_us'))
  const period = finite(readText('/sys/fs/cgroup/cpu/cpu.cfs_period_us'))
  if (quota !== null && period !== null && quota > 0 && period > 0)
    return Math.round((quota / period) * 100) / 100
  return cores
}

function cpuPercent() {
  const usage = process.cpuUsage()
  const at = process.hrtime.bigint()
  const elapsedUs = Number(at - cpuSample.at) / 1000
  const usedUs = usage.user - cpuSample.usage.user + (usage.system - cpuSample.usage.system)
  cpuSample = { usage, at }
  if (elapsedUs <= 0) return 0
  return Math.round((usedUs / elapsedUs) * 1000) / 10
}

function diskUsage(path) {
  try {
    const stats = statfsSync(path)
    const block = stats.frsize || stats.bsize
    const total = stats.blocks * block
    const free = stats.bavail * block
    return { path, total, free, used: Math.max(0, total - free) }
  } catch {
    return { path, total: 0, free: 0, used: 0 }
  }
}

function folderSize(dir, limit = 5000) {
  if (!dir || !existsSync(dir)) return { bytes: 0, files: 0 }
  let bytes = 0
  let files = 0
  const walk = (path) => {
    if (files >= limit) return
    let entries
    try {
      entries = readdirSync(path, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      if (files >= limit) return
      const next = join(path, entry.name)
      if (entry.isDirectory()) walk(next)
      else if (entry.isFile()) {
        try {
          bytes += lstatSync(next).size
          files++
        } catch {}
      }
    }
  }
  walk(dir)
  return { bytes, files }
}

// Share the directory scan across staff viewing the same server.
let saveSample
export function instanceStats(saveDir) {
  const now = Date.now()
  if (!saveSample || saveSample.dir !== saveDir || now - saveSample.at >= menu.saveStatsCacheMs)
    saveSample = { dir: saveDir, at: now, value: folderSize(saveDir) }
  const memory = process.memoryUsage()
  const ram = hostMemory()
  const diskPath = saveDir || process.cwd()
  return {
    node: process.version,
    pid: process.pid,
    platform: process.platform,
    arch: process.arch,
    processUptime: Math.round(process.uptime()),
    osUptime: Math.round(uptime()),
    cpuCount: Math.max(1, cpus().length),
    cpuLimit: cpuLimit(),
    load: loadavg().map((n) => Math.round(n * 100) / 100),
    cpuPercent: cpuPercent(),
    memory: {
      rss: memory.rss,
      heapUsed: memory.heapUsed,
      heapTotal: memory.heapTotal,
      external: memory.external,
    },
    ram,
    disk: diskUsage(diskPath),
    saves: saveSample.value,
  }
}

// A single bounded request serves all staff. The game loop never waits for a probe.
export function staffSampler(dir) {
  const worker = new Worker(new URL('./stats-worker.js', import.meta.url), { workerData: dir, env: {} })
  let last = -Infinity
  let pending = false
  let sample = { ram: {}, disk: {}, saves: {} }
  worker.on('message', (value) => {
    sample = value
    pending = false
  })
  worker.on('error', () => {
    console.error('Relevé système indisponible.')
  })
  worker.unref()
  function read() {
    const now = performance.now()
    if (!pending && now - last >= menu.statsRefreshMs) {
      last = now
      pending = true
      worker.postMessage(null)
    }
    return {
      ...sample,
      processUptime: Math.round(process.uptime()),
      memory: { rss: process.memoryUsage.rss() },
    }
  }
  read()
  return read
}
