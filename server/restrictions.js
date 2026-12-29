import { classes, game, skills, server } from './data.js'
import { powers } from './powers.js'
import { wells } from '../shared/geography.js'
import defense from '../config/defense.json' with { type: 'json' }
import economy from '../config/economy.json' with { type: 'json' }
import world from '../config/world.json' with { type: 'json' }
import expeditions from '../config/expeditions.json' with { type: 'json' }
import familiars from '../config/familiars.json' with { type: 'json' }
import { limits } from './security.js'

const deadlines = {
  foodUntil: economy.foodDelay,
  travelAt: world.travelCooldown,
  jumpAt: limits.jumpSeconds,
  protectedUntil: defense.respawnProtection,
  wantedUntil: defense.wantedSeconds,
}
const slowLimit = Math.max(
  ...skills
    .flat()
    .filter((s) => s.slow)
    .map((s) => s.duration),
)
const petPeriod = Math.max(...Object.values(familiars.kinds).map((k) => k.period))

// The realm clock can pause or restart. Store remaining seconds only.
export function captureRestrictions(sim, p) {
  const pet = sim.pets.get(p.pet)
  const state = {
    at: Date.now(),
    cd: p.cd.slice(),
    gcd: p.gcd,
    recovery: p.recovery,
    swing: p.swing,
    gathering: p.gathering,
    slow: p.slow,
    slowTime: p.slowTime,
    chat: Math.max(0, (sim.clients.get(p.id)?.chatTime || 0) - sim.time),
    petGather: pet?.gather ?? Math.max(0, (p.petGatherAt ?? 0) - sim.time),
    petSwing: pet?.swing ?? Math.max(0, (p.petSwingAt ?? 0) - sim.time),
  }
  if (p.gm) state.gmCd = { ...p.gmCd }
  for (const key in deadlines) if (p[key] > sim.time) state[key] = p[key] - sim.time
  if (p.wellUntil)
    for (const [id, until] of p.wellUntil) if (until > sim.time) (state.wells ??= {})[id] = until - sim.time
  return state
}

export function restoreRestrictions(sim, p, c, state, now = Date.now()) {
  if (!Number.isSafeInteger(state?.at) || state.at <= 0) return
  const elapsed = Math.max(0, (now - state.at) / 1000)
  const left = (seconds, cap) =>
    Number.isFinite(seconds) && seconds > elapsed && cap > 0
      ? Math.max(0, Math.min(seconds, cap) - elapsed)
      : 0
  for (const key in deadlines) {
    const value = left(state[key], deadlines[key])
    if (value) p[key] = sim.time + value
  }
  p.gcd = left(state.gcd, game.globalCooldown)
  p.swing = left(state.swing, classes[p.job].period)
  p.recovery = left(state.recovery, game.recoveryDelay)
  p.gathering = left(state.gathering, economy.gatherDelay)
  if (Number.isFinite(state.slow) && state.slow > 0 && state.slow < 1) {
    p.slowTime = left(state.slowTime, slowLimit)
    if (p.slowTime) p.slow = state.slow
  }
  for (let i = 0; i < p.cd.length; i++) p.cd[i] = left(state.cd?.[i], skills[p.job][i].cd)
  if (p.gm && state.gmCd) {
    p.gmCd = {}
    for (const key of ['frost', 'grace', 'banish']) p.gmCd[key] = left(state.gmCd[key], powers[key].cd)
  }
  c.chatTime = sim.time + left(state.chat, server.chatCooldown)
  const pet = sim.pets.get(p.pet)
  const gather = left(state.petGather, familiars.gatherCooldown)
  const swing = left(state.petSwing, petPeriod)
  if (pet) {
    pet.gather = gather
    pet.swing = swing
  } else {
    p.petGatherAt = sim.time + gather
    p.petSwingAt = sim.time + swing
  }
  if (state.wells)
    for (let i = 0; i < wells.length; i++) {
      const remaining = left(state.wells[i], expeditions.cooldown)
      if (remaining) (p.wellUntil ??= new Map()).set(i, sim.time + remaining)
    }
}
