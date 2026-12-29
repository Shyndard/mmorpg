import limits from '../config/security.json' with { type: 'json' }
export { limits }
export const metrics = {
  rejected: 0,
  replays: 0,
  impossible: 0,
  alerts: 0,
  harvestPatterns: 0,
  blockedReconnects: 0,
  throttled: 0,
  packets: 0,
  packetsPerSecond: 0,
  sockets: 0,
  refused: 0,
  oauthInvalid: 0,
  gm: 0,
  economyErrors: 0,
  equipmentErrors: 0,
  slowSaves: 0,
  failedSaves: 0,
  saveMs: 0,
  maxSaveMs: 0,
}

// One record per active category, reused across windows. A burst only
// penalizes that category. Persistent overload triggers a policy close.
export class Budget {
  buckets = Object.create(null)
  violations = 0
  take(key, now, max = limits.rates[key]) {
    let b = this.buckets[key]
    if (!b) b = this.buckets[key] = { start: now, count: 0, until: 0, strikes: 0 }
    if (now - b.until >= limits.recoveryMs) b.strikes = 0
    if (now >= b.until) {
      if (now - b.start >= limits.windowMs) {
        b.start = now
        b.count = 0
      }
      if (++b.count <= max) return true
      b.until = now + limits.penaltyMs * 2 ** Math.min(b.strikes++, limits.maxStrikes)
      b.count = 0
      b.start = b.until
    }
    this.violations++
    return false
  }
  severe(key) {
    return this.buckets[key]?.strikes >= limits.maxStrikes
  }
}

export class Addresses extends Map {
  acquire(ip, now) {
    let entry = this.get(ip)
    if (!entry) {
      if (this.size >= limits.maxIps) return null
      entry = new Budget()
      entry.active = 0
      this.set(ip, entry)
    }
    entry.last = now
    return entry
  }
  sweep(now) {
    for (const [key, b] of this) if (!b.active && now - b.last >= limits.idleMs) this.delete(key)
  }
}

// Scores are observational only. Enforcement depends on actual rate limits.
export class AccountSafety extends Budget {
  score = 0
  updated = 0
  streak = 0
  active = false
  last = 0
  scoreAt(now) {
    return Math.max(0, this.score - Math.max(0, now - this.updated) / limits.decayMs)
  }
  signal(kind, now) {
    metrics[kind]++
    const prior = this.scoreAt(now)
    this.updated = now
    this.score = Math.min(limits.alertScore * 2, prior + 1)
    const crossed = prior < limits.alertScore && this.score >= limits.alertScore
    if (crossed) metrics.alerts++
    this.onSignal?.(kind, crossed)
  }
  observeHarvest(delta, now) {
    if (now - this.lastHarvest > limits.harvestPauseMs) this.streak = 0
    this.lastHarvest = now
    this.streak = Math.abs(delta) <= limits.harvestTolerance ? this.streak + 1 : 0
    if (this.streak >= limits.harvestSamples) {
      this.signal('harvestPatterns', now)
      this.streak = 0
    }
  }
}

export class AccountLimits extends Map {
  acquire(key, now) {
    let entry = this.get(key)
    if (!entry) {
      if (this.size >= limits.maxTrackedAccounts) return null
      entry = new AccountSafety()
      this.set(key, entry)
    }
    if (entry.active) return null
    if (!entry.connections || now - entry.start >= limits.reconnectWindowMs) {
      entry.start = now
      entry.connections = 0
    }
    if (++entry.connections > limits.maxConnectionsPerWindow) {
      entry.signal('blockedReconnects', now)
      return null
    }
    entry.last = now
    return entry
  }
  sweep(now) {
    for (const [key, b] of this) if (!b.active && now - b.last >= limits.accountRetentionMs) this.delete(key)
  }
}
