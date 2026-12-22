import { socialState } from './social.js'
import { distance, server,game } from './data.js'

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
  if (e.kind === 'mob') Object.assign(view, { type: e.type, tier: e.tier, boss: e.boss, wave: round(e.wave) })
  else if (e.kind === 'node')
    Object.assign(view, { item: e.item, fir: e.fir, cutter: e.cutter ?? null, fallYaw: e.fallYaw })
  else if (e.kind === 'station') Object.assign(view, { trade: e.trade })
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
      gathering: round(e.gathering),
      toolSwing: round(e.cut?.swing || 0),
      vy: round(e.vy),
      swim: !!e.swim,
      guild: e.guild?.name || '',
      gear: e.profile?.gear,
      gm: !!e.gm,
    })
  if (e.kind === 'pet') Object.assign(view, { owner: e.owner, type: e.type, dead: !!e.dead })
  if (e.kind === 'node') Object.assign(view, { city: !!e.city })
  if(e.mega)Object.assign(view,{mega:true,phase:e.phase,pattern:e.pattern?{...e.pattern,left:round(e.pattern.left)}:null})
  return view
}

export function replicate(sim) {
  if (!sim.players.size) return
  const views = []
  for (const list of [sim.players, sim.npcs, sim.mobs, sim.pets, sim.fields, sim.stations])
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
      const range=entity.kind==='mob'?game.mobDistance:['npc','station'].includes(entity.kind)?game.npcDistance:server.viewRange
      if(distance(p,entity)>range)continue
      next.set(entity.id, version)
      if (c.seen.get(entity.id) !== version) entities.push(entity)
    }
    for (const tree of [...sim.nearbyTrees(p), ...sim.regrowing]) {
      if (tree.fir === undefined) continue
      const version = tree.hp ? tree.cutter || true : false
      next.set(tree.id, version)
      if (c.seen.get(tree.id) !== version) entities.push(snapshot(tree))
    }
    for (const key of c.seen.keys()) if (!next.has(key)) remove.push(key)
    const changes = {}
    socialState(sim, p, c, changes)
    if (p.cut || c.cutting) {
      changes.cut = p.cut ? structuredClone(p.cut) : null
      c.cutting = !!p.cut
    }
    if (p.profileDirty) {
      changes.profile = structuredClone(p.profile)
      p.profileDirty = false
    }
    if (c.marketVersion !== sim.marketVersion) {
      changes.lots = [...sim.lots.values()]
      c.marketVersion = sim.marketVersion
    }
    c.send({
      ...changes,
      op: 'state',
      hour: sim.hour,
      players: sim.players.size,
      total: views.length + sim.nodes.size - sim.fields.length,
      entities,
      remove,
    })
    c.seen = next
  }
}
