import { width as span, west, north, depth } from './plelan-bounds.js'
import map from '../config/plelan.json' with { type: 'json' }
import encoded from '../config/plelan-grid.json' with { type: 'json' }

const width = span / map.step + 1
const rows = depth / map.step + 1
const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
if (bytes.length !== width * rows * 2) throw Error('Invalid elevation grid')
const grid = new DataView(bytes.buffer)
const sample = (i) => grid.getInt16(i * 2, true)
const coordinate = (v, count) => Math.max(0, Math.min(count - 1, v / map.step))

// Same NE–SW diagonal as the sector mesh.
export function elevation(x, z) {
  const u = coordinate(x - west, width),
    v = coordinate(z - north, rows)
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
