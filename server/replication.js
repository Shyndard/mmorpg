import { distance, server } from './data.js'

// Only send the public view of simulation objects. Quantization suppresses
// micro-updates, particularly for regen and floating-point movement.
const round = (n) => Math.round(n * 100) / 100
export function snapshot(e) {
  const view = {
    id: e.id,
    kind: e.kind,
    name: e.name,
    x: round(e.x),
    y: round(e.y),
    z: round(e.z),
    yaw: round(e.yaw),
    level: e.level,
    hp: Math.ceil(e.hp),
    maxHp: e.maxHp,
    anim: e.anim,
    skill: e.skill,
  }
  if (e.kind === 'mob') view.type = e.type
  else Object.assign(view, { race: e.race, job: e.job, color: e.color })
  if (e.kind === 'player')
    Object.assign(view, {
      resource: Math.floor(e.resource),
      maxResource: e.maxResource,
      xp: e.xp,
      nextXp: e.nextXp,
      cd: e.cd.map(round),
      cast: round(e.cast),
      auto: e.auto,
      seq: e.seq,
      speed: e.speed,
      vy: round(e.vy),
    })
  return view
}

export function replicate(sim) {
  if (!sim.players.size) return
  const views = []
  for (const list of [sim.players, sim.npcs, sim.mobs])
    for (const e of list.values()) {
      const current = snapshot(e)
      views.push([current, JSON.stringify(current)])
    }
  for (const [id, p] of sim.players) {
    const c = sim.clients.get(id)
    const entities = [],
      remove = [],
      next = new Map()
    for (const [entity, version] of views) {
      if (distance(p, entity) > server.viewRange) continue
      next.set(entity.id, version)
      if (c.seen.get(entity.id) !== version) entities.push(entity)
    }
    for (const key of c.seen.keys()) if (!next.has(key)) remove.push(key)
    c.send({ op: 'state', hour: sim.hour, players: sim.players.size, total: views.length, entities, remove })
    c.seen = next
  }
}
