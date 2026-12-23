// WebSocket delivers frames in order. A full record (kind present) resets the
// baseline on entry, re-entry and whenever an optional property disappears.
export function entityStream(encode = false) {
  const cache = new Map()
  return (message) => {
    if (message.op !== 'state') return message
    for (const id of message.remove) cache.delete(id)
    const entities = message.entities.map((entity) => {
      const previous = cache.get(entity.id)
      if (!encode) {
        const full = entity.kind ? entity : { ...previous, ...entity }
        cache.set(entity.id, full)
        return full
      }
      cache.set(entity.id, entity)
      if (
        !previous ||
        Object.keys(previous).some((k) => previous[k] !== undefined && entity[k] === undefined)
      )
        return entity
      const patch = { id: entity.id }
      for (const key in entity) {
        const value = entity[key]
        if (previous[key] === value) continue
        if (typeof value === 'object' && JSON.stringify(value) === JSON.stringify(previous[key])) continue
        patch[key] = value
      }
      return patch
    })
    return { ...message, entities }
  }
}
