import data from '../config/terrain.json' with { type: 'json' }

const cell = Number(data.cell) > 0 ? Number(data.cell) : 4

function sample(ix, iz) {
  const value = data.offset?.[ix + ',' + iz]
  return Number.isFinite(value) ? value : 0
}

export function terrainOffset(x, z) {
  const gx = x / cell
  const gz = z / cell
  const ix = Math.floor(gx)
  const iz = Math.floor(gz)
  const tx = gx - ix
  const tz = gz - iz
  const a = sample(ix, iz)
  const b = sample(ix + 1, iz)
  const c = sample(ix, iz + 1)
  const d = sample(ix + 1, iz + 1)
  return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz
}
