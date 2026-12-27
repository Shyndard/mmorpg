// A full record (kind present) resets the baseline when optional fields disappear.
export function entityPatch(previous, entity) {
  if (!previous) return entity
  for (const key in previous) if (previous[key] !== undefined && entity[key] === undefined) return entity
  let patch = null
  for (const key in entity) {
    const value = entity[key]
    if (previous[key] === value) continue
    if (typeof value === 'object' && JSON.stringify(value) === JSON.stringify(previous[key])) continue
    patch ??= { id: entity.id }
    patch[key] = value
  }
  return patch
}

function updateList(map, initial, delta) {
  if (initial) {
    map.clear()
    for (const item of initial) map.set(item.id, item)
  }
  if (delta) {
    for (const id of delta.remove) map.delete(id)
    for (const item of delta.upsert) map.set(item.id, item)
  }
  return [...map.values()]
}

// One decoder per ordered WebSocket connection. UI code receives full records.
export function entityStream(encode = false) {
  const cache = new Map(),
    players = new Map(),
    lots = new Map()
  let social
  return (message) => {
    if (message.op !== 'state') return message
    for (const id of message.remove) cache.delete(id)
    const entities = message.entities.map((entity) => {
      if (Array.isArray(entity)) {
        const [id, x, y, z, yaw] = entity
        entity = { id, x, y, z, yaw }
      }
      const previous = cache.get(entity.id)
      if (encode) {
        cache.set(entity.id, entity)
        return entityPatch(previous, entity) ?? { id: entity.id }
      }
      const full = entity.kind ? entity : { ...previous, ...entity }
      cache.set(entity.id, full)
      return full
    })
    const result = { ...message, entities }
    if (!encode && (message.social || message.roster)) {
      const list = updateList(players, message.social?.players, message.roster)
      social = { ...(message.social ?? social), players: list }
      result.social = social
    }
    if (!encode && (message.lots || message.market)) {
      result.lots = updateList(lots, message.lots, message.market)
    }
    return result
  }
}
