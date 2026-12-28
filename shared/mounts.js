import specs from '../config/mounts.json' with { type: 'json' }
import quests from '../config/quests.json' with { type: 'json' }

// Quest positions are part of the save format. Derive ownership from turn-ins.
export const mounts = specs.map((spec, index) => {
  const chain = []
  let step = quests.findIndex((q) => q.mount === spec.id)
  while (quests[step]) {
    if (chain.includes(step)) throw Error('Circular mount quest chain')
    chain.unshift(step)
    step = quests[step].requires
  }
  return { ...spec, index, chain, level: Math.max(1, ...chain.map((i) => quests[i].level)) }
})

export function hasMount(player, profile, index) {
  const spec = Number.isInteger(index) && mounts[index]
  if (!spec || player.level < spec.level) return false
  if (spec.gm) return player.gm === true
  return spec.chain.length > 0 && spec.chain.every((i) => profile.quests[i] === -1)
}

export function quickMount(player, profile) {
  const available = mounts.filter((m) => hasMount(player, profile, m.index))
  return (
    available.find((m) => m.id === profile.favoriteMount) ??
    available.reduce((best, m) => (!best || m.speed > best.speed ? m : best), null)
  )
}
