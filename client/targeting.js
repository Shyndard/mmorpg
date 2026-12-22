import game from '../config/game.json' with { type: 'json' }

export function nearestMob(player, entities) {
  let nearest = null,
    best = game.targetDistance
  for (const e of entities) {
    if (e.kind !== 'mob' || !e.hp || e.returning) continue
    const d = Math.hypot(e.x - player.x, e.z - player.z)
    if (d < best || (d === best && (!nearest || e.id < nearest.id))) {
      nearest = e
      best = d
    }
  }
  return nearest
}
