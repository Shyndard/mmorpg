import { server } from './data.js'

// Keep samples bounded. Sorting only happens on an explicit GM inspection.
export class TickTimings {
  constructor(capacity = server.timingSamples) {
    this.capacity = capacity
    this.samples = []
    this.index = 0
  }

  record(start, beforeAI, afterAI, beforeSend, afterSend, end) {
    this.samples[this.index] = {
      total: end - start,
      ai: afterAI - beforeAI,
      replication: afterSend - beforeSend,
      save: end - afterSend,
    }
    this.index = (this.index + 1) % this.capacity
  }

  report() {
    const count = this.samples.length
    if (!count) return null
    const sorted = (key) => this.samples.map((s) => s[key]).sort((a, b) => a - b)
    const percentile = (values, p) => Math.round(values[Math.ceil(count * p) - 1] * 100) / 100
    const total = sorted('total')
    return {
      count,
      p95: percentile(total, 0.95),
      p99: percentile(total, 0.99),
      max: percentile(total, 1),
      late: total.filter((value) => value > 1000 / server.tickRate).length,
      aiP95: percentile(sorted('ai'), 0.95),
      replicationP95: percentile(sorted('replication'), 0.95),
      saveMax: percentile(sorted('save'), 1),
    }
  }
}
