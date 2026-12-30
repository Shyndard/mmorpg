import { bands, bandAt } from './plelan-bounds.js'
import map from '../config/plelan.json' with { type: 'json' }
import encoded from '../config/plelan-grid.json' with { type: 'json' }

function sampler({ id, left, right, top, bottom }) {
  const width = (right - left) / map.step + 1
  const rows = (bottom - top) / map.step + 1
  const raw = atob(encoded[id])
  const bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  if (bytes.length !== width * rows * 2) throw Error('Invalid elevation grid')
  const grid = new DataView(bytes.buffer)
  const sample = (i) => grid.getInt16(i * 2, true)
  const coordinate = (v, count) => Math.max(0, Math.min(count - 1, v / map.step))

  // Same NE–SW diagonal as the sector mesh.
  return (x, z) => {
    const u = coordinate(x - left, width),
      v = coordinate(z - top, rows)
    const col = Math.min(width - 2, Math.floor(u)),
      row = Math.min(rows - 2, Math.floor(v))
    const a = u - col,
      b = v - row,
      i = row * width + col
    const ne = sample(i + 1),
      sw = sample(i + width)
    return (
      (a + b <= 1
        ? (1 - a - b) * sample(i) + a * ne + b * sw
        : (a + b - 1) * sample(i + width + 1) + (1 - b) * ne + (1 - a) * sw) / 100
    )
  }
}
const samplers = new Map(bands.map((b) => [b, sampler(b)]))
export function elevation(x, z) {
  let band = bandAt(x, z)
  // Shading and partially clipped footprints can sample just beyond the playable limits.
  if (!band) {
    let best = Infinity
    for (const b of bands) {
      const d = Math.max(b.left - x, 0, x - b.right) ** 2 + Math.max(b.top - z, 0, z - b.bottom) ** 2
      if (d < best) {
        best = d
        band = b
      }
    }
  }
  return samplers.get(band ?? bands[0])(x, z)
}
