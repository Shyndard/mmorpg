import {
  regions,
  roads,
  structures,
  capital,
  relays,
  dangerTier,
  roadDistance,
  capitalDistance,
} from '../shared/geography.js'
import { limit, height, random } from '../shared/world.js'
import zones from '../config/zones.json' with { type: 'json' }

// Paint once at one pixel per metre. Local maps reuse the same relief and
// draw the precise street plan on top at the current zoom.
let chart
// Local navigation only, never used to move the hero.
export let waypoint
export function mark(point) {
  waypoint = point
}

function relief() {
  const image = document.createElement('canvas')
  image.width = image.height = 2 * limit
  const ctx = image.getContext('2d')
  ctx.translate(limit, limit)
  const trace = (points) => {
    ctx.beginPath()
    for (const [x, z] of points) ctx.lineTo(x, z)
  }
  regions.forEach((points, i) => {
    trace(points)
    ctx.fillStyle = zones[i].color
    ctx.fill()
    ctx.strokeStyle = '#203c47'
    ctx.lineWidth = 5
    ctx.stroke()
  })
  const step = 5
  const tint = document.createElement('canvas')
  tint.width = tint.height = Math.ceil((limit * 2) / step)
  const paint = tint.getContext('2d')
  const pixels = paint.createImageData(tint.width, tint.height)
  let i = 0
  for (let z = -limit; z < limit; z += step)
    for (let x = -limit; x < limit; x += step) {
      const slope = height(x + step, z + step) - height(x, z)
      pixels.data.set([10, 26, 48, Math.min(175, Math.max(28, 94 - 8 * slope))], i)
      i += 4
    }
  paint.putImageData(pixels, 0, 0)
  ctx.drawImage(tint, -limit, -limit, limit * 2, limit * 2)
  const rng = random()
  for (let j = 0; j < 390; j++) {
    const u = (rng() * 2 - 1) * limit,
      v = (rng() * 2 - 1) * limit
    const peak = [3, 4, 7, 8].includes(dangerTier(u, v))
    for (let n = 0; n < 6; n++) {
      const x = u + 80 * rng() - 40,
        z = v + 40 * rng() - 20
      if (roadDistance(x, z) < 25 || capitalDistance(x, z) < 120 || Math.hypot(x, z) < 165) continue
      const h = (peak ? 22 : 14) * (1 + rng()),
        w = h * (peak ? 0.83 : 0.44)
      trace([
        [x - w, z],
        [x, z - h],
        [x + w, z],
      ])
      ctx.fillStyle = '#061d353f'
      ctx.fill()
      trace([
        [x - w, z],
        [x, z - h],
        [x - w * 0.1, z - h * 0.25],
      ])
      ctx.fillStyle = '#effbdc38'
      ctx.fill()
      if (peak) {
        trace([
          [x - w * 0.33, z - h * 0.67],
          [x, z - h],
          [x + w * 0.37, z - h * 0.63],
          [x, z - h * 0.78],
        ])
        ctx.fillStyle = '#fffbec94'
        ctx.fill()
      }
    }
  }
  for (const path of regions) {
    trace(path)
    ctx.closePath()
    ctx.strokeStyle = '#f8e9ba8a'
    ctx.lineWidth = 2
    ctx.stroke()
  }
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const [width, color] of [
    [11, '#211d2799'],
    [6, '#ebc689'],
  ]) {
    ctx.lineWidth = width
    ctx.strokeStyle = color
    for (const path of roads) {
      trace(path)
      ctx.stroke()
    }
    trace([
      [-27, 0],
      [27, 0],
    ])
    ctx.stroke()
    trace([
      [0, -27],
      [0, 27],
    ])
    ctx.stroke()
  }
  return image
}
export function terrain(ctx) {
  chart ??= relief()
  ctx.drawImage(chart, -limit, -limit)
  const { x, z, radius: r } = capital
  ctx.fillStyle = '#988571'
  ctx.fillRect(x - r, z - r, 2 * r, 2 * r)
  ctx.fillStyle = '#e2bc84'
  ctx.fillRect(x - 5, z - r, 10, 2 * r)
  ctx.fillRect(x - r, z - 5, 2 * r, 10)
  ctx.strokeStyle = '#91c4ff'
  ctx.lineWidth = 1
  ctx.strokeRect(x - r, z - r, r * 2, r * 2)
  for (const s of structures) {
    ctx.fillStyle = s.type === 'tower' || s.type === 'keep' ? '#243953' : '#503f46'
    ctx.fillRect(s.x - s.w, s.z - s.d, s.w * 2, s.d * 2)
  }
  for (const s of relays) {
    ctx.fillStyle = '#7effff'
    ctx.fillRect(s.x - 1.6, s.z - 1.6, 3.2, 3.2)
  }
}
