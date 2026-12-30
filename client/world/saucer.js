import * as T from 'three'
import { height } from '../../shared/world.js'
import { landscape } from '../../shared/landscape.js'
import map from '../../config/plelan.json' with { type: 'json' }

const {
  keepOut,
  warn,
  clearance,
  cruise,
  fleeSpeed,
  hoverTime,
  altitude,
  acceleration,
  escapeAcceleration,
  outerEvery,
} = map.saucer
export { keepOut }
const edge = map.size / 2 - 8
const centerLimit = map.size / 6
const visitors = landscape.visitors ?? []

function inCenter(point) {
  return !!point && Math.max(Math.abs(point.x), Math.abs(point.z)) <= centerLimit
}

function nearestVisitor() {
  let best = 0
  for (let i = 1; i < visitors.length; i++)
    if (Math.hypot(visitors[i].x, visitors[i].z) < Math.hypot(visitors[best].x, visitors[best].z)) best = i
  return visitors.length ? best : 0
}

function actors(watch, kind) {
  const list = []
  if (!watch) return list
  const values = typeof watch.values === 'function' ? watch.values() : watch
  for (const entity of values) {
    if (entity.kind !== kind) continue
    if (entity.world && entity.world !== 'plelan') continue
    if (kind === 'mob' && !(entity.hp > 0)) continue
    list.push(entity)
  }
  return list
}

function nearest(x, z, players) {
  let dist = Infinity,
    who = null
  for (const player of players) {
    const d = Math.hypot(player.x - x, player.z - z)
    if (d < dist) {
      dist = d
      who = player
    }
  }
  return { dist, who }
}

function segmentDistance(ax, az, bx, bz, px, pz) {
  const dx = bx - ax,
    dz = bz - az
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(px - ax - t * dx, pz - az - t * dz)
}

function pathClear(ax, az, bx, bz, players, radius) {
  return players.every((player) => segmentDistance(ax, az, bx, bz, player.x, player.z) >= radius)
}

function clamp(v) {
  return Math.max(-edge, Math.min(edge, v))
}

function livingNear(x, z, mobs, radius = 18) {
  let best = null,
    dist = radius
  for (const mob of mobs) {
    const d = Math.hypot(mob.x - x, mob.z - z)
    if (d < dist) {
      dist = d
      best = mob
    }
  }
  return best
}

export function createSaucer(parent) {
  const group = new T.Group()
  const hullMat = new T.MeshLambertMaterial({ color: 0x8ea0a8 })
  const darkMat = new T.MeshLambertMaterial({ color: 0x3d4c54 })
  const domeMat = new T.MeshLambertMaterial({ color: 0xb7ffe0 })
  const glowMat = new T.MeshBasicMaterial({ color: 0xc8ffe8 })
  const beamMat = new T.MeshBasicMaterial({
    color: 0xb6ffd8,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  })
  const coreMat = new T.MeshBasicMaterial({
    color: 0xf4fff8,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
  })
  const hull = new T.Mesh(new T.CylinderGeometry(6.4, 5.1, 0.82, 12), hullMat)
  const belly = new T.Mesh(new T.CylinderGeometry(3.2, 4.8, 0.48, 12), darkMat)
  belly.position.y = -0.5
  const dome = new T.Mesh(new T.SphereGeometry(2.45, 10, 7, 0, Math.PI * 2, 0, Math.PI / 2), domeMat)
  dome.position.y = 0.36
  const rim = new T.Mesh(new T.TorusGeometry(6.05, 0.22, 5, 18), glowMat)
  rim.rotation.x = Math.PI / 2
  const lamps = new T.Group()
  for (let i = 0; i < 8; i++) {
    const lamp = new T.Mesh(new T.SphereGeometry(0.18, 6, 5), glowMat)
    const a = (i * Math.PI) / 4
    lamp.position.set(Math.sin(a) * 5.7, -0.1, Math.cos(a) * 5.7)
    lamps.add(lamp)
  }
  const craft = new T.Group()
  craft.add(hull, belly, dome, rim, lamps)
  const beam = new T.Mesh(new T.CylinderGeometry(2.1, 16.5, 1, 18, 1, true), beamMat)
  const core = new T.Mesh(new T.CylinderGeometry(0.6, 5.4, 1, 12, 1, true), coreMat)
  const pool = new T.Mesh(
    new T.CircleGeometry(15.5, 20),
    new T.MeshBasicMaterial({
      color: 0xb8ffd4,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
    }),
  )
  pool.rotation.x = -Math.PI / 2
  beam.frustumCulled = core.frustumCulled = pool.frustumCulled = false
  beam.visible = core.visible = pool.visible = false
  group.add(craft, beam, core, pool)
  parent.add(group)

  let slot = nearestVisitor()
  const start = visitors[slot] ?? { x: 0, z: 0 }
  let x = start.x,
    z = start.z,
    hoverLeft = 0,
    vx = 0,
    vz = 0,
    fleeing = false,
    centralHops = 0,
    outerTrips = 0
  const ground = (u, v) => height(u, v, 'plelan')

  let flightHeight = ground(x, z) + altitude

  function safeStop(index, players) {
    const point = visitors[index]
    return point && nearest(point.x, point.z, players).dist >= warn
  }

  function openStops(players, skipCurrent) {
    const list = []
    for (let i = 0; i < visitors.length; i++) {
      if (skipCurrent && i === slot) continue
      const point = visitors[i]
      if (!safeStop(i, players)) continue
      if (!pathClear(x, z, point.x, point.z, players, warn)) continue
      list.push(i)
    }
    return list
  }

  function closest(list) {
    let best = -1,
      dist = Infinity
    for (const i of list) {
      const point = visitors[i]
      const gap = Math.hypot(point.x - x, point.z - z)
      if (gap < dist) {
        dist = gap
        best = i
      }
    }
    return best
  }

  function nextStop(players, skipCurrent, count = false) {
    const list = openStops(players, skipCurrent)
    if (!list.length) return -1
    const central = list.filter((i) => inCenter(visitors[i]))
    const outer = list.filter((i) => !inCenter(visitors[i]))
    if (!inCenter(visitors[slot]) && central.length) return closest(central)
    if (centralHops >= outerEvery && outer.length) {
      if (count) centralHops = 0
      outer.sort(
        (a, b) => Math.hypot(visitors[a].x, visitors[a].z) - Math.hypot(visitors[b].x, visitors[b].z),
      )
      const pick = outerTrips % 3 === 2 ? outer.at(-1) : outer[0]
      if (count) outerTrips++
      return pick
    }
    if (central.length) {
      if (count) centralHops++
      return closest(central)
    }
    return closest(outer)
  }

  function escapeTarget(players) {
    const threat = nearest(x, z, players).who
    if (!threat) return { x, z }
    let pick = { x, z },
      far = nearest(x, z, players).dist
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8
      const nx = clamp(x + Math.sin(a) * 70),
        nz = clamp(z + Math.cos(a) * 70)
      const gap = nearest(nx, nz, players).dist
      if (gap > far) {
        far = gap
        pick = { x: nx, z: nz }
      }
    }
    return pick
  }

  function place(t, dt) {
    const y = ground(x, z)
    const bob = Math.sin(t * 1.7) * 0.55
    flightHeight += (y + altitude - flightHeight) * (1 - Math.exp(-dt * 1.8))
    craft.position.set(x, flightHeight + bob, z)
    craft.rotation.y = t * 0.55
    lamps.children.forEach((lamp, i) => {
      lamp.scale.setScalar(0.85 + 0.25 * Math.sin(t * 7 + i))
    })
    const hover = hoverLeft > 0
    beam.visible = core.visible = pool.visible = hover
    if (!hover) return
    const span = Math.max(8, craft.position.y - y)
    beam.position.set(x, y + span / 2, z)
    core.position.copy(beam.position)
    beam.scale.set(1, span, 1)
    core.scale.set(1, span, 1)
    const pulse = 0.22 + 0.12 * Math.sin(t * 9)
    beam.material.opacity = pulse
    core.material.opacity = 0.34 + 0.16 * Math.sin(t * 11)
    pool.position.set(x, y + 0.08, z)
    pool.material.opacity = 0.28 + 0.12 * Math.sin(t * 8)
    pool.scale.setScalar(0.92 + 0.08 * Math.sin(t * 6))
  }

  return {
    group,
    beam,
    keepOut,
    get x() {
      return x
    },
    get z() {
      return z
    },
    get hovering() {
      return hoverLeft > 0
    },
    get speed() {
      return Math.hypot(vx, vz)
    },
    get fleeing() {
      return fleeing
    },
    update(dt, t, watch) {
      const players = actors(watch, 'player')
      const mobs = actors(watch, 'mob')
      const close = nearest(x, z, players)
      // Leave a margin before resuming the route so the craft does not oscillate at the alert radius.
      fleeing = close.dist < (fleeing ? clearance : warn)
      if (fleeing) hoverLeft = 0
      if (hoverLeft > 0) {
        const point = visitors[slot]
        const mob = point ? livingNear(point.x, point.z, mobs) : null
        const tx = mob ? mob.x : (point?.x ?? x)
        const tz = mob ? mob.z : (point?.z ?? z)
        if (nearest(tx, tz, players).dist < warn) hoverLeft = 0
        else {
          const follow = Math.min(1 - Math.exp(-3 * dt), (cruise * dt) / (Math.hypot(tx - x, tz - z) || 1))
          x += (tx - x) * follow
          z += (tz - z) * follow
          hoverLeft -= dt
          if (hoverLeft <= 0) {
            hoverLeft = 0
            const next = nextStop(players, true, true)
            if (next >= 0) slot = next
          }
        }
      }
      if (hoverLeft <= 0) {
        let target
        if (fleeing) target = escapeTarget(players)
        else {
          if (
            !safeStop(slot, players) ||
            !pathClear(x, z, visitors[slot]?.x ?? x, visitors[slot]?.z ?? z, players, warn)
          ) {
            const next = nextStop(players, true)
            if (next >= 0) slot = next
            else target = escapeTarget(players)
          }
          if (!target) target = visitors[slot] ?? { x, z }
        }
        const dx = target.x - x,
          dz = target.z - z
        const dist = Math.hypot(dx, dz)
        // Brake before the clearing. Never snap to a stop or project away from a teleported player.
        const limit = fleeing ? fleeSpeed : Math.min(cruise, Math.sqrt(2 * acceleration * dist))
        const change = (fleeing || Math.hypot(vx, vz) > cruise ? escapeAcceleration : acceleration) * dt
        const ax = (dx / (dist || 1)) * limit - vx
        const az = (dz / (dist || 1)) * limit - vz
        const fraction = Math.min(1, change / (Math.hypot(ax, az) || 1))
        vx += ax * fraction
        vz += az * fraction
        const step = Math.min(dt, dist / (Math.hypot(vx, vz) || 1))
        x += vx * step
        z += vz * step
        x = clamp(x)
        z = clamp(z)
        if (
          !fleeing &&
          visitors[slot] &&
          Math.hypot(x - visitors[slot].x, z - visitors[slot].z) <= 1e-6 &&
          safeStop(slot, players)
        ) {
          hoverLeft = hoverTime
          vx = vz = 0
        }
      }
      place(t, dt)
    },
    dispose() {
      parent.remove(group)
      group.traverse((node) => {
        node.geometry?.dispose()
        if (node.material && node.material !== glowMat) node.material.dispose?.()
      })
      hullMat.dispose()
      darkMat.dispose()
      domeMat.dispose()
      glowMat.dispose()
      beamMat.dispose()
      coreMat.dispose()
      pool.material.dispose()
    },
  }
}
