import rules from '../config/activities.json' with { type: 'json' }
import { activities } from './world.js'

export function activityState(activity, records, now = Date.now()) {
  const record = records?.[activity.index]
  if (record?.readyAt > now) return record
  if (record?.done && (!record.until || record.until > now)) return record
  return { done: [] }
}

export function hunting(activity, state) {
  return activity.mode === 'hunt' && state.done?.length === 1 && (state.kills ?? 0) < rules.kills
}

export function availableSteps(activity, state) {
  if (state.readyAt || hunting(activity, state)) return []
  if (activity.mode === 'collect' || activity.mode === 'riddle')
    return activity.steps.filter((step) => !state.done.includes(step.slot))
  return [activity.steps[state.done.length]]
}

export function localActivity(p, records) {
  if (p.world === 'plelan' || p.instance) return
  let nearest,
    best = rules.radius
  for (const activity of activities) {
    const { x, z } = activity.center
    const distance = Math.hypot(x - p.x, z - p.z)
    if (distance < best) {
      nearest = activity
      best = distance
    } else if (
      !nearest &&
      distance <= rules.huntRadius &&
      hunting(activity, activityState(activity, records))
    ) {
      nearest = activity
    }
  }
  return nearest
}
