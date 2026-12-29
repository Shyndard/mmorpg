import moderation from '../config/moderation.json' with { type: 'json' }
import { randomUUID } from 'node:crypto'
import { dirname, join } from 'node:path'
import {
  constants,
  openSync,
  closeSync,
  fstatSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  lstatSync,
} from 'node:fs'
import { open, rename, unlink, lstat } from 'node:fs/promises'
import { limits, metrics } from './security.js'

const flags = constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
const journal = '.pending'
const batchLimit = limits.guildBytes + limits.heroBytes * limits.maxPending
const maxBytes = (name) =>
  name === '.moderation'
    ? moderation.fileBytes
    : name === 'guilds.json'
      ? limits.guildBytes
      : name === journal
        ? batchLimit
        : limits.heroBytes
export const validFile = (name) =>
  typeof name === 'string' && /^(?:guilds|(?:account|name|oidc)-[a-zA-Z0-9_'!-]+)\.json$/.test(name)
function parse(info, read, max) {
  if (!info.isFile() || info.nlink !== 1 || info.size > max) return false
  try {
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(read()), (key, value) => {
      if (
        key === '__proto__' ||
        key === 'constructor' ||
        key === 'prototype' ||
        (typeof value === 'number' && !Number.isFinite(value))
      )
        throw Error()
      return value
    })
    return data && Object.getPrototypeOf(data) === Object.prototype ? data : false
  } catch {
    return false
  }
}
export function readJson(file, max = limits.heroBytes) {
  let fd
  try {
    if (!lstatSync(dirname(file)).isDirectory()) return false
    fd = openSync(file, flags)
    return parse(fstatSync(fd), () => readFileSync(fd), max)
  } catch (error) {
    return error.code === 'ENOENT' ? null : false
  } finally {
    if (fd !== undefined) closeSync(fd)
  }
}
export async function readLocalHero(file) {
  let fd
  try {
    if (!(await lstat(dirname(file))).isDirectory()) return false
    fd = await open(file, flags)
    const info = await fd.stat()
    if (!info.isFile() || info.nlink !== 1 || info.size > limits.heroBytes) return false
    const raw = await fd.readFile()
    return parse(info, () => raw, limits.heroBytes)
  } catch {
    return false
  } finally {
    await fd?.close()
  }
}
export function writeJson(file, data) {
  const tmp = join(dirname(file), '.' + randomUUID())
  if (!lstatSync(dirname(file)).isDirectory()) throw Error('Invalid save directory')
  writeFileSync(tmp, JSON.stringify(data), { flag: 'wx', mode: 0o600, flush: true })
  try {
    renameSync(tmp, file)
  } catch (error) {
    unlinkSync(tmp)
    throw error
  }
}
function checkBatch(data) {
  if (!data || !Object.keys(data).length) throw Error('Invalid save batch')
  for (const [name, value] of Object.entries(data)) {
    if (
      !validFile(name) ||
      !value ||
      Object.getPrototypeOf(value) !== Object.prototype ||
      Buffer.byteLength(JSON.stringify(value)) > maxBytes(name)
    )
      throw Error('Invalid save entry')
  }
}
export function recover(dir) {
  if (!lstatSync(dir).isDirectory()) throw Error('Invalid save directory')
  const file = join(dir, journal)
  const data = readJson(file, batchLimit)
  if (data === null) return
  checkBatch(data)
  for (const [name, value] of Object.entries(data)) writeJson(join(dir, name), value)
  unlinkSync(file)
}

async function replace(dir, name, value) {
  const raw = JSON.stringify(value)
  if (Buffer.byteLength(raw) > maxBytes(name)) throw Error('Oversize save')
  const tmp = join(dir, '.' + randomUUID())
  const fd = await open(tmp, 'wx', 0o600)
  try {
    try {
      await fd.writeFile(raw)
      await fd.sync()
    } finally {
      await fd.close()
    }
    await rename(tmp, join(dir, name))
  } catch (error) {
    await unlink(tmp).catch(() => {})
    throw error
  }
}

// One writer per realm. Snapshots are immutable. Publish a redo record before
// replacing any member of a batch so restart can finish interrupted transfers.
export class SaveQueue {
  pending = new Map()
  constructor(dir) {
    this.dir = dir
  }
  put(name, data) {
    if (!validFile(name)) throw Error('Invalid save name')
    this.pending.set(name, data)
    if (!this.running && !this.failed) this.running = Promise.resolve().then(() => this.drain())
  }
  async drain() {
    while (this.pending.size) {
      const batch = this.pending
      this.pending = new Map()
      const start = performance.now()
      try {
        const data = Object.fromEntries(batch)
        checkBatch(data)
        if (!(await lstat(this.dir)).isDirectory()) throw Error()
        await replace(this.dir, journal, data)
        for (const [name, value] of batch) await replace(this.dir, name, value)
        await unlink(join(this.dir, journal))
        this.failed = false
      } catch {
        metrics.failedSaves++
        for (const [name, value] of batch) if (!this.pending.has(name)) this.pending.set(name, value)
        this.failed = true
        break
      } finally {
        metrics.saveMs = performance.now() - start
        metrics.maxSaveMs = Math.max(metrics.maxSaveMs, metrics.saveMs)
        if (metrics.saveMs >= limits.slowMs) metrics.slowSaves++
      }
    }
    this.running = null
  }
  retry() {
    if (!this.running && this.pending.size) this.running = Promise.resolve().then(() => this.drain())
    return this.running
  }
}

// Separate from player batches. The file name never comes from a packet.
export async function writeModeration(dir, data) {
  if (!(await lstat(dir)).isDirectory()) throw Error('Invalid save directory')
  await replace(dir, '.moderation', data)
}
