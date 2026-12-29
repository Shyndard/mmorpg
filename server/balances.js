import { limits } from './security.js'
import { items } from '../shared/items.js'
const reserved = new WeakMap()

export function fits(balance, delta) {
  return (
    Number.isSafeInteger(balance) &&
    balance >= 0 &&
    balance <= limits.maxBalance &&
    Number.isSafeInteger(delta) &&
    balance + delta >= 0 &&
    balance + delta <= limits.maxBalance
  )
}
export function fitsBag(profile, item, delta) {
  if (typeof item !== 'string' || !Object.hasOwn(items, item)) return false
  const n = profile.bag[item] ?? 0
  return fits(n, delta) && (delta <= 0 || fits(n + delta, reserved.get(profile)?.get(item) ?? 0))
}
// Escrow stays part of the owner's storage capacity until the lot is sold.
export function reserve(profile, item, delta) {
  let map = reserved.get(profile)
  if (!map) reserved.set(profile, (map = new Map()))
  const n = (map.get(item) || 0) + delta
  if (n) map.set(item, n)
  else map.delete(item)
}

export function held(profile, item, quantity) {
  const count = reserved.get(profile)?.get(item)
  return fits(count, -quantity) && fits(profile.bag[item] ?? 0, count)
}

// Snapshots and disconnects use the actual debits, independent of listing metadata.
export function bagWithEscrow(profile) {
  const bag = { ...profile.bag }
  const escrow = reserved.get(profile)
  if (escrow) for (const [item, count] of escrow) bag[item] = (bag[item] ?? 0) + count
  return bag
}

export function returnEscrow(profile) {
  if (!reserved.has(profile)) return
  profile.bag = bagWithEscrow(profile)
  reserved.delete(profile)
}
