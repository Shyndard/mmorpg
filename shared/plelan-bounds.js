import map from '../config/plelan.json' with { type: 'json' }

// The original origin stays at rue des 3 Moutons as the map grows north and west.
export const edge = map.size / 2
export const west = -edge - map.westExtension
export const north = -edge - map.northExtension
export const depth = edge - north
export const width = edge - west
export const insideMap = (x, z, margin = 0) =>
  x >= west + margin && x <= edge - margin && z >= north + margin && z <= edge - margin
