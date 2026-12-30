import { entityPatch } from '../shared/stream.js'
import { SpatialIndex } from './spatial.js'
import { socialState, updateDirectory } from './social.js'
import { server, game, travelDelay } from './data.js'
import { hiddenFrom } from './powers.js'

// Only send the public view of simulation objects. Quantization suppresses
// micro-updates, particularly for regen and floating-point movement.
const round = (n) => Math.round(n * 100) / 100
export function snapshot(e, time = 0) {
  const view = {
    id: e.id,
    kind: e.kind,
    instance: e.instance,
    world: e.world,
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
      gmCape: !!(e.gm && e.gmCape),
      ...(e.gm
        ? {
            god: !!e.god,
            hidden: !!e.hidden,
            unseen: !!e.unseen,
            haste: !!e.haste,
            smite: !!e.smite,
            gmCd: {
              frost: round(e.gmCd?.frost || 0),
              grace: round(e.gmCd?.grace || 0),
              banish: round(e.gmCd?.banish || 0),
            },
          }
        : {}),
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

// Peers have no use for input acknowledgements or the owner's ability timers.
function publicPlayer({ seq, cd, auto, foodCooldown, travelDelay, nextXp, gmCd, ...peer }) {
  return peer
}

// Changes are computed once per entity. Keep only the last snapshot, never a
// chain of old frames. Each observer remembers the state it actually received.
function frameFor(sim, e, view) {
  const previous = sim.views.get(e)
  const patch = entityPatch(previous, view)
  if (patch) sim.views.set(e, view)
  else view = previous
  const frame = { view, previous, patch }
  if (e.kind === 'player' || e.kind === 'pet') {
    const peer = e.kind === 'player' && patch ? publicPlayer(patch) : patch
    const keys = peer ? Object.keys(peer) : []
    frame.peer = keys.length > 1 ? peer : null
    frame.motionOnly = keys.every((k) => ['id', 'x', 'y', 'z', 'yaw'].includes(k))
    // Stagger the same actor identically across all observers.
    frame.phase = sim.frameNumber + Number(e.id.slice(e.kind === 'pet' ? 2 : 1))
  }
  return frame
}

function publish(observer, frame, distanceSquared) {
  const { c, p, next, entities } = observer
  const { view, patch, previous } = frame
  const id = view.id
  const seen = c.seen.get(id)
  next.set(id, view)
  if (seen === view) return
  const remote = c.compact && p.id !== id && frame.phase !== undefined
  if (!seen || !c.delta) {
    if (remote && view.kind === 'player') entities.push((frame.publicView ??= publicPlayer(view)))
    else entities.push(view)
    return
  }
  if (!remote) {
    entities.push(seen === previous && patch ? patch : view)
    return
  }
  if (frame.motionOnly) {
    if (!frame.peer && seen === previous) return
    const interval =
      distanceSquared >= server.distantRange ** 2 ? server.distantMotionTicks : server.peerMotionTicks
    if (frame.phase % interval !== 0) {
      next.set(id, seen)
      return
    }
    entities.push((frame.motion ??= [id, view.x, view.y, view.z, view.yaw]))
    return
  }
  // An animation, hit, equipment change etc. must also flush any held position.
  if (seen !== previous && !frame.peer.kind) {
    entities.push((frame.catchUp ??= { ...frame.peer, x: view.x, y: view.y, z: view.z, yaw: view.yaw }))
  } else entities.push(frame.peer)
}

function distribute(sim, e, index, range) {
  let frame
  for (const observer of index.at(e)) {
    const { p } = observer
    if (hiddenFrom(p, e, sim.players)) continue
    const dx = p.x - round(e.x),
      dz = p.z - round(e.z)
    const squared = dx * dx + dz * dz
    if (squared > range * range) continue
    frame ??= frameFor(sim, e, snapshot(e, sim.time))
    publish(observer, frame, squared)
  }
}

function updateMarket(sim) {
  const old = sim.market
  if (old?.version === sim.marketVersion) return
  const lots = [...sim.lots.values()]
  const upsert = lots.filter((lot) => old?.entries.get(lot.id) !== lot)
  const remove = old ? old.lots.filter((lot) => !sim.lots.has(lot.id)).map((lot) => lot.id) : []
  sim.market = { version: sim.marketVersion, lots, entries: new Map(sim.lots), delta: { upsert, remove } }
}

// Trees are also drawn by the static forest beyond the entity radius. Share
// one set of fallen trees and only broadcast transitions, including on login.
function updateStumps(sim) {
  const previous = sim.stumps
  const stumps = new Map()
  for (const tree of sim.regrowing) {
    if (tree.fir === undefined) continue
    stumps.set(tree.id, previous?.get(tree.id) ?? snapshot(tree))
  }
  if (!previous || previous.size !== stumps.size || [...stumps.keys()].some((id) => !previous.has(id)))
    sim.stumps = stumps
}

function syncTrees(sim, observer, remove) {
  const { p, c, next, entities } = observer
  const stumps = p.instance || p.world === 'plelan' ? null : sim.stumps
  if (stumps) {
    for (const tree of sim.nearbyTrees(p)) {
      const version = tree.cutter || true
      next.set(tree.id, version)
      if (c.seen.get(tree.id) !== version) entities.push(snapshot(tree))
    }
  }
  if (c.stumps !== stumps) {
    if (stumps) for (const [id, tree] of stumps) if (!c.stumps?.has(id)) entities.push(tree)
    if (c.stumps) for (const id of c.stumps.keys()) if (!stumps?.has(id) && !next.has(id)) remove.push(id)
    c.stumps = stumps
  }
}

export function replicate(sim) {
  if (!sim.players.size) return
  sim.views ??= new WeakMap()
  sim.frameNumber = (sim.frameNumber ?? 0) + 1
  updateDirectory(sim)
  updateMarket(sim)
  updateStumps(sim)
  const local = new SpatialIndex(),
    regional = new SpatialIndex()
  const observers = []
  for (const p of sim.players.values()) {
    const observer = { p, c: sim.clients.get(p.id), entities: [], next: new Map() }
    observers.push(observer)
    // Include a margin for the rounding of entity positions at cell boundaries.
    local.add(p, Math.max(game.mobDistance, game.npcDistance) + 0.01, observer)
    regional.add(p, server.viewRange + 0.01, observer)
  }
  for (const e of sim.players.values()) distribute(sim, e, regional, server.viewRange)
  for (const list of [sim.guards, sim.npcs, sim.stations])
    for (const e of list.values()) distribute(sim, e, local, game.npcDistance)
  for (const e of sim.mobs.values()) {
    if (e.mega || e.instance) distribute(sim, e, regional, server.viewRange)
    else distribute(sim, e, local, game.mobDistance)
  }
  for (const e of sim.pets.values()) if (!e.instance) distribute(sim, e, regional, server.viewRange)
  for (const e of sim.fields) distribute(sim, e, regional, server.viewRange)
  const total =
    sim.players.size +
    sim.guards.size +
    sim.npcs.size +
    sim.stations.size +
    sim.mobs.size +
    sim.pets.size +
    sim.nodes.size
  for (const observer of observers) {
    const { p, c, entities, next } = observer
    const remove = []
    syncTrees(sim, observer, remove)
    for (const key of c.seen.keys()) if (!next.has(key) && !c.stumps?.has(key)) remove.push(key)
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
      if (c.compact && c.marketVersion !== undefined) changes.market = sim.market.delta
      else changes.lots = sim.market.lots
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
    c.send({ ...changes, op: 'state', hour: sim.hour, players: sim.players.size, total, entities, remove })
  }
}
