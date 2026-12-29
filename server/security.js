import limits from '../config/security.json' with { type: 'json' }
export { limits }
export const metrics = {
  rejected: 0,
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
