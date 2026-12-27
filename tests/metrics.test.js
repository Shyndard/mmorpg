import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { instanceStats } from '../server/metrics.js'

test('Instance stats report memory, processor and disk usage', () => {
  const saveDir = mkdtempSync(join(tmpdir(), 'frostvale-metrics-'))
  writeFileSync(join(saveDir, 'hero.json'), '{"ok":true}')
  const stats = instanceStats(saveDir)
  assert.ok(stats.memory.rss > 0)
  assert.ok(stats.memory.heapUsed > 0)
  assert.ok(stats.ram.total > 0)
  assert.ok(stats.ram.free >= 0)
  assert.ok(['os', 'cgroup'].includes(stats.ram.source))
  assert.ok(stats.disk.total > 0)
  assert.ok(stats.disk.free >= 0)
  assert.equal(stats.saves.files, 1)
  assert.ok(stats.saves.bytes > 0)
  assert.equal(stats.cpuCount >= 1, true)
  assert.equal(stats.load.length, 3)
  assert.equal(Number.isFinite(stats.cpuPercent), true)
  assert.equal(stats.pid, process.pid)
  assert.match(stats.node, /^v\d+/)
})
