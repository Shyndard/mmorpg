import map from '../config/plelan.json' with { type: 'json' }

// Adjacent 64 m sector bands follow the route north-east from the original map.
export const edge = map.size / 2
export const west = -edge - map.westExtension
export const north = -edge - map.northExtension
export const bands = [{ id: 'base', left: west, right: edge, top: north, bottom: edge }, ...map.extensions]
export const east = Math.max(...bands.map((b) => b.right))
export const topEdge = Math.min(...bands.map((b) => b.top))
export const width = east - west
export const depth = edge - topEdge

export function bandAt(x, z) {
  return bands.find((b) => x >= b.left && x <= b.right && z >= b.top && z <= b.bottom)
}
export function insideMap(x, z, margin = 0) {
  if (!margin) return !!bandAt(x, z)
  // The footprint may straddle a seam, but must not cross an exposed edge.
  return !!(
    bandAt(x - margin, z - margin) &&
    bandAt(x + margin, z - margin) &&
    bandAt(x - margin, z + margin) &&
    bandAt(x + margin, z + margin)
  )
}
