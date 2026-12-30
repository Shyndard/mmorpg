import { hasMount, mounts } from '../shared/mounts.js'
import { swimming, houseAt } from '../shared/world.js'
import { game, living } from './data.js'
import { notify } from './progression.js'

export function dismount(p) {
  if (p.mount == null) return
  p.mount = null
  p.speed = p.swim ? game.swim : game.speed
}

export function ridingAllowed(p, time) {
  return (
    living(p) &&
    !p.instance &&
    !p.noclip &&
    !p.cut &&
    !p.cast &&
    !p.charge &&
    !p.auto &&
    !p.sprint &&
    !p.recovery &&
    p.wantedUntil <= time &&
    (p.world === 'plelan' || houseAt(p.x, p.z) < 0) &&
    !swimming(p.x, p.z, p.world)
  )
}

export function favoriteMount(sim, p, index) {
  if (index !== null && !hasMount(p, p.profile, index)) return sim.error(p, 'Monture indisponible.')
  const id = index === null ? null : mounts[index].id
  if (id === p.profile.favoriteMount) return
  p.profile.favoriteMount = id
  p.profileDirty = true
}

export function ride(sim, p, index) {
  if (index === null) return dismount(p)
  if (!hasMount(p, p.profile, index)) return sim.error(p, 'Monture indisponible.')
  if (p.recovery > 0) return sim.error(p, 'Fin du combat dans ' + Math.ceil(p.recovery) + ' s.')
  if (p.vy || p.jump || p.action || p.gathering || !ridingAllowed(p, sim.time))
    return sim.error(p, 'Invoquez votre monture au sol, en extérieur et hors combat.')
  if (p.mount === index) return
  p.mount = index
  p.speed = mounts[index].speed
  notify(sim, p, mounts[index].name + ' · R pour descendre', 'Monture')
}
