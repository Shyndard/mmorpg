import economy from '../config/economy.json' with { type: 'json' }
import { grade } from '../shared/harvest.js'
import rules from '../config/woodcutting.json' with { type: 'json' }
import { canInteract, move, height, swimming } from '../shared/world.js'
import { act, dt, face, distance, living } from './data.js'

// Only the current pass accepts input. The server owns the clock and the score.
export function beginCut(sim, p, node) {
  if (node.cutter)
    return sim.error(
      p,
      node.tree ? 'Un autre bûcheron coupe déjà cet arbre.' : 'Cette ressource est déjà en cours de récolte.',
    )
  if (((p.vy || p.jump) && !p.swim) || p.action)
    return sim.error(p, 'Posez les pieds au sol et attendez la fin de votre geste.')
  node.cutter = p.id
  p.cut = {
    precision: rules.difficulty[node.item] ?? 1,
    id: ++sim.serial,
    target: node.id,
    round: -1,
    elapsed: 0,
    results: [],
    swing: 0,
  }
  p.input = null
  face(p, node)
}

export function endCut(sim, p, reason) {
  if (!p?.cut) return
  const node = sim.nodes.get(p.cut.target)
  node.cutter = null
  p.cut = null
  if (living(p) && ['chop', 'reap', 'walk', 'fish'].includes(p.anim)) act(p, 'idle', 0)
  if (reason) sim.error(p, reason)
}

export function chop(sim, p, msg) {
  const cut = p.cut
  if (!cut || msg.id !== cut.id) return
  if (msg.op === 'cancelCut') return endCut(sim, p, 'Récolte interrompue.')
  if (cut.round < 0 || cut.results.length !== cut.round || msg.round !== cut.round || cut.swing || !living(p))
    return
  const delta = cut.elapsed - cut.center
  const result =
    Math.abs(delta) <= rules.perfect * cut.precision
      ? 'perfect'
      : Math.abs(delta) <= rules.window * cut.precision
        ? 'hit'
        : delta < 0
          ? 'early'
          : 'late'
  cut.results.push(result)
  cut.swing = rules.swing
}

function nextPass(cut) {
  cut.round++
  cut.elapsed = 0
  cut.center = rules.sweep * (rules.centerMin + Math.random() * (rules.centerMax - rules.centerMin))
}

export function stepCut(sim, p) {
  const cut = p.cut
  const node = sim.nodes.get(cut.target)
  if (
    !living(p) ||
    (p.vy && !p.swim) ||
    p.input?.x ||
    p.input?.z ||
    p.anim === 'hurt' ||
    !node.hp ||
    node.cutter !== p.id ||
    !canInteract(p, node)
  ) {
    endCut(sim, p, 'Récolte interrompue.')
    return
  }
  face(p, node)
  cut.elapsed += dt
  const trade = economy.fields[node.item].trade
  const fishing = trade === 'fish'
  const chopping = node.tree || trade === 'mine'
  if (fishing && cut.round < 0) {
    act(p, 'fish', dt * 2)
    if (cut.elapsed < rules.castTime) return
    nextPass(cut)
  }
  if (cut.round < 0) {
    // Step to tool range with the same collision checks as normal movement.
    const delta = distance(p, node) - (node.tree ? rules.reach : rules.cropReach)
    if (Math.abs(delta) > 0.05) {
      if (cut.elapsed > rules.approachTimeout)
        return endCut(
          sim,
          p,
          node.tree
            ? 'Approchez-vous de l’autre côté du tronc.'
            : 'Approchez-vous de l’autre côté de la parcelle.',
        )
      const step = Math.sign(delta) * Math.min(Math.abs(delta), rules.approachSpeed * dt)
      move(p, step * Math.sin(p.yaw), step * Math.cos(p.yaw))
      p.y = swimming(p.x, p.z) ? 0.12 : height(p.x, p.z)
      act(p, 'walk', dt * 2)
      return
    }
    nextPass(cut)
  }
  act(p, fishing ? 'fish' : chopping ? 'chop' : 'reap', dt * 2)
  if (cut.swing) {
    const elapsed = rules.swing - cut.swing
    if (elapsed < rules.impact && elapsed + dt >= rules.impact) {
      const result = cut.results[cut.round]
      if (result === 'hit' || result === 'perfect')
        sim.emit(
          {
            op: fishing ? 'fishHit' : chopping ? 'woodHit' : 'cropHit',
            target: node.id,
            yaw: p.yaw,
            perfect: result === 'perfect',
          },
          node,
        )
    }
    cut.swing = Math.max(0, cut.swing - dt)
  }
  if (cut.elapsed < rules.sweep || cut.swing) return
  if (cut.results.length === cut.round) cut.results.push('miss')
  if (cut.results.length < rules.rounds) return nextPass(cut)
  const score = grade(cut.results)
  endCut(sim, p)
  if (!score.quantity)
    return sim.error(
      p,
      fishing
        ? 'Le poisson s’échappe ! Relancez la ligne avec E.'
        : trade === 'mine'
          ? 'Le filon résiste !'
          : node.tree
            ? 'Le tronc résiste ! Relancez la récolte avec E.'
            : 'Moisson manquée ! Réessayez avec E.',
    )
  if (fishing) act(p, 'landFish', rules.fall)
  node.fallYaw = p.yaw
  return { node, ...score }
}
