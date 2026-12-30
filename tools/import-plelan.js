import { width as span, depth } from '../shared/plelan-bounds.js'
import { readFileSync, writeFileSync } from 'node:fs'
import map from '../config/plelan.json' with { type: 'json' }
import game from '../config/game.json' with { type: 'json' }

// WMS pixel centres coincide with the vertices, including both boundaries.
const { step, size, east, north, altitude } = map
const rows = depth / step + 1
const width = span / step + 1
const r = (size + step) / 2
const query = new URLSearchParams({
  SERVICE: 'WMS',
  VERSION: '1.3.0',
  REQUEST: 'GetMap',
  LAYERS: 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES',
  STYLES: '',
  CRS: 'EPSG:2154',
  BBOX: [east - r - map.westExtension, north - r, east + r, north + r + map.northExtension].map((v) => v.toFixed(2)).join(','),
  WIDTH: width,
  HEIGHT: rows,
  FORMAT: 'image/x-bil;bits=32',
})
if (!process.argv[2]) {
  console.log('https://data.geopf.fr/wms-r/wms?' + query)
  process.exit()
}
const input = readFileSync(process.argv[2])
if (input.length !== width * rows * 4) throw Error('Unexpected BIL dimensions')
const grid = Array.from({ length: width * rows }, (_, i) => {
  const y = Math.round((input.readFloatLE(i * 4) - altitude) * 100)
  if (!Number.isFinite(y) || Math.abs(y) > 32767) throw Error('Missing or invalid elevation')
  return y
})
const origin = size / (2 * step)
console.log('Origin (cm)', grid[(rows - 1 - origin) * width + width - 1 - origin])
// Limit only triangles with an excessive gradient. Relax around their mean.
const maxRise = game.maxSlope * step * 100
let changed = 0
function relax(a, b, c) {
  if (Math.hypot(grid[b] - grid[a], grid[c] - grid[a]) <= maxRise) return
  const mean = (grid[a] + grid[b] + grid[c]) / 3
  for (const i of [a, b, c]) grid[i] = Math.round((grid[i] + mean) / 2)
  changed++
}
let previous
do {
  previous = changed
  for (let z = 0; z < rows - 1; z++)
    for (let x = 0; x < width - 1; x++) {
      const i = z * width + x
      relax(i, i + 1, i + width)
      relax(i + width + 1, i + 1, i + width)
    }
} while (previous !== changed)
console.log('Triangle adjustments', changed)
const bytes = Buffer.alloc(grid.length * 2)
grid.forEach((v, i) => bytes.writeInt16LE(v, i * 2))
writeFileSync(
  new URL('../config/plelan-grid.json', import.meta.url),
  JSON.stringify(bytes.toString('base64')) + '\n',
)
