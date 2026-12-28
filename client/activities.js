import rules from '../config/activities.json' with { type: 'json' }
import { activityState, availableSteps, hunting, localActivity } from '../shared/activities.js'

export const modeNames = {
  hunt: 'Chasse',
  race: 'Course',
  collect: 'Collecte',
  route: 'Mission',
  riddle: 'Énigme',
}

export function activityHint(a, state) {
  if (state.readyAt)
    return 'Terminée · retour dans ' + Math.ceil((state.readyAt - Date.now()) / 60000) + ' min'
  if (hunting(a, state))
    return (
      'Vaincre des créatures à moins de ' +
      rules.huntRadius +
      ' m du site · ' +
      (state.kills ?? 0) +
      '/' +
      rules.kills
    )
  if (a.clue) return a.clue
  if (a.mode === 'collect') return 'Inspectez les trois objets dans l’ordre de votre choix.'
  const time = state.until ? Math.ceil((state.until - Date.now()) / 1000) : a.seconds
  return a.steps[state.done.length].label + (time ? ' · ' + time + ' s' : '')
}

export function drawActivity(p, records, ctx) {
  const panel = document.getElementById('activity')
  const a = localActivity(p, records)
  panel.hidden = !a || !p.hp
  if (panel.hidden) return
  const state = activityState(a, records)
  const steps = availableSteps(a, state)
  for (const { x, z } of steps) {
    ctx.fillStyle = '#ffdb69'
    ctx.strokeStyle = '#432841'
    ctx.lineWidth = 0.8
    ctx.beginPath()
    ctx.moveTo(x, z - 3)
    ctx.lineTo(x + 2.3, z)
    ctx.lineTo(x, z + 3)
    ctx.lineTo(x - 2.3, z)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
  }
  const title = a.title + (state.readyAt ? '  ✓' : ' · ' + state.done.length + '/' + a.steps.length)
  const hint = activityHint(a, state)
  if (panel.firstElementChild.textContent !== title) panel.firstElementChild.textContent = title
  if (panel.lastElementChild.textContent !== hint) panel.lastElementChild.textContent = hint
}
