import { socialState } from './social.js'
import { distance, server, game, travelDelay } from './data.js'

// Only send the public view of simulation objects. Quantization suppresses
// micro-updates, particularly for regen and floating-point movement.
const round = (n) => Math.round(n * 100) / 100
export function snapshot(e, time = 0) {
  const view = {
    id: e.id,
    kind: e.kind,
    instance: e.instance,
    dungeon: !!e.dungeon,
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
  if (e.kind === 'mob')
    Object.assign(view, {
      type: e.type,
      tier: e.tier,
      boss: e.boss,
      shiny: !!e.shiny && !e.mega && !e.summon,
      summon: e.summon,
      shield: e.shield,
      returning: e.returning,
      wave: round(e.wave),
    })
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
      foodCooldown: round(Math.max(0, (e.foodUntil || 0) - time)),
      cast: round(e.cast),
      auto: e.auto,
      homeIndex: e.homeIndex,
      room: e.room,
      rift: e.rift
        ? {
            level: e.rift.level,
            wave: e.rift.wave,
            seconds: Math.max(0, Math.ceil(e.rift.until - time)),
            cleared: e.rift.cleared,
          }
        : null,
      travelDelay: travelDelay(e, time),
      wanted: Math.max(0, Math.ceil(e.wantedUntil - time)),
      protected: e.protectedUntil > time,
      seq: e.seq,
      speed: e.speed,
      gathering: round(e.gathering),
      ...(e.anim === 'fish' && e.cut
        ? {
            castLine: e.cut.round < 0 ? round(e.cut.elapsed) : null,
            bite: e.cut.round >= 0 ? round(e.cut.center - e.cut.elapsed) : null,
          }
        : {}),
      toolSwing: round(e.cut?.swing || 0),
      vy: round(e.vy),
      swim: !!e.swim,
      mount: e.mount ?? null,
      noclip: !!e.noclip,
      guild: e.guild?.name || '',
      gear: { ...e.profile?.gear },
      gm: !!e.gm,
    })
  if (e.kind === 'pet') Object.assign(view, { owner: e.owner, type: e.type, dead: !!e.dead })
  if (e.kind === 'node') Object.assign(view, { city: !!e.city })
  if (e.mega)
    Object.assign(view, {
      mega: true,
      phase: e.phase,
      pattern: e.pattern ? { ...e.pattern, left: round(e.pattern.left) } : null,
    })
  return view
}

export function replicate(sim) {
  if (!sim.players.size) return
  const views = []
  const viewers = [...sim.players.values()]
  for (const list of [sim.players, sim.guards, sim.npcs, sim.mobs, sim.pets, sim.fields, sim.stations])
    for (const e of list.values()) {
      if (e.kind === 'pet' && e.instance) continue
      // Cull before quantizing and serializing the expanded wilderness population.
      if (
        e.kind === 'mob' &&
        !e.instance &&
        !e.mega &&
        !viewers.some(
          (p) =>
            !p.instance &&
            Math.abs(e.x - p.x) <= game.mobDistance + 0.01 &&
            Math.abs(e.z - p.z) <= game.mobDistance + 0.01,
        )
      )
        continue
      const current = snapshot(e, sim.time)
      views.push([current, JSON.stringify(current)])
    }
  for (const [id, p] of sim.players) {
    const c = sim.clients.get(id)
    const entities = [],
      remove = [],
      next = new Map()
    for (const [entity, version] of views) {
      const range =
        entity.kind === 'mob'
          ? game.mobDistance
          : ['npc', 'station', 'guard'].includes(entity.kind)
            ? game.npcDistance
            : server.viewRange
      if (distance(p, entity) > (p.dungeon || entity.mega ? server.viewRange : range)) continue
      next.set(entity.id, version)
      if (c.seen.get(entity.id) !== version) entities.push(entity)
    }
    for (const tree of p.instance ? [] : [...sim.nearbyTrees(p), ...sim.regrowing]) {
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
    c.seen = next
    if (
      c.delta &&
      !entities.length &&
      !remove.length &&
      !Object.keys(changes).length &&
      (sim.time - c.lastState) * 1000 < server.idleUpdateMs
    )
      continue
    c.lastState = sim.time
    c.send({
      ...changes,
      op: 'state',
      hour: sim.hour,
      players: sim.players.size,
      total: views.length + sim.nodes.size - sim.fields.length,
      entities,
      remove,
    })
  }
}
