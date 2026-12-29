// These commands mutate persistent state or administrative settings.
export function sequenced(op) {
  return op === 'action' || op === 'house' || op === 'social' || op === 'gm'
}
