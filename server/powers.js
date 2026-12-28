import powers from '../config/gm-powers.json' with { type: 'json' }

export { powers }

export const ignoredByMobs = (p) => !!(p?.kind === 'player' && p.gm && (p.unseen || p.hidden))

export function hiddenFrom(observer, entity, players) {
  if (observer.id === entity.id || observer.gm) return false
  if (entity.kind === 'player') return !!entity.hidden
  if (entity.kind === 'pet') return !!players.get(entity.owner)?.hidden
  return false
}

export function clearGmPowers(p) {
  p.hidden = false
  p.unseen = false
  p.haste = false
  p.smite = false
  p.gmCd = { frost: 0, grace: 0, banish: 0 }
}

export function dropMobFocus(sim, p) {
  for (const mob of sim.mobs.values()) {
    if (mob.aggro === p.id) mob.aggro = null
    mob.participants?.delete(p.id)
  }
}

export function powerState(p) {
  return {
    god: !!p.god,
    noclip: !!p.noclip,
    hidden: !!p.hidden,
    unseen: !!p.unseen,
    haste: !!p.haste,
    smite: !!p.smite,
  }
}
