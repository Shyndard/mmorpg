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
import { west, width, edge, east, topEdge as north, depth, bandAt } from '../shared/plelan-bounds.js'
import { limit, height, random } from '../shared/world.js'
import { paint } from './world/landcover.js'
import { landscape, featuresAt } from '../shared/landscape.js'
import plelan from '../config/plelan.json' with { type: 'json' }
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
let reliefChart
function reliefMap(left, top, w, h, features, density) {
  const image = document.createElement('canvas')
  const step = density < 1 ? plelan.step * 8 : plelan.step
  image.width = w / step
  image.height = h / step
  const ctx = image.getContext('2d')
  const pixels = ctx.createImageData(image.width, image.height)
  let i = 0
  for (let z = top; z < top + h; z += step)
    for (let x = left; x < left + w; x += step) {
      // A pixel covers a full cell. Shade with the mean gradient of its two faces.
      const nw = height(x, z, 'plelan'),
        se = height(x + step, z + step, 'plelan')
      const y = height(x + step / 2, z + step / 2, 'plelan')
      const slope = (se - nw) / step
      const light = Math.max(-65, Math.min(65, slope * 190)) + (y + 15) * 2.5
      pixels.data[i++] = 75 + light
      pixels.data[i++] = 125 + light * 0.8
      pixels.data[i++] = 134 + light * 0.44
      pixels.data[i++] = 255
    }
  ctx.putImageData(pixels, 0, 0)
  const result = document.createElement('canvas')
  result.width = w * density
  result.height = h * density
  const chart = result.getContext('2d')
  chart.scale(density, density)
  chart.translate(-left, -top)
  chart.fillStyle = plelan.low
  chart.fillRect(left, top, w, h)
  paint(chart, features, true, left, top)
  chart.globalAlpha = 0.36
  chart.globalCompositeOperation = 'multiply'
  chart.drawImage(image, left, top, w, h)
  return result
}
// Reuse sector-sized charts between the minimap and close atlas views.
const tiles = new Map()
function detailMap(ctx) {
  const { sector, chartTileLimit, chartPixelsPerMeter } = plelan
  const { a, d, e, f } = ctx.getTransform()
  const left = Math.max(west, Math.floor(-e / a / sector) * sector)
  const top = Math.max(north, Math.floor(-f / d / sector) * sector)
  const right = Math.min(east, (ctx.canvas.width - e) / a)
  const bottom = Math.min(edge, (ctx.canvas.height - f) / d)
  if (Math.max(right - left, bottom - top) > sector * 9) return false
  for (let x = left; x < right; x += sector)
    for (let z = top; z < bottom; z += sector) {
      if (!bandAt(x + sector / 2, z + sector / 2)) continue
      const key = x * depth + z
      const tile = tiles.get(key) ?? reliefMap(x, z, sector, sector, featuresAt(x, z), chartPixelsPerMeter)
      tiles.delete(key)
      tiles.set(key, tile)
      if (tiles.size > chartTileLimit) tiles.delete(tiles.keys().next().value)
      ctx.drawImage(tile, x, z, sector, sector)
    }
  return true
}
export function terrain(ctx, world) {
  if (world === 'plelan') {
    if (detailMap(ctx)) return
    reliefChart ??= reliefMap(west, north, width, depth, landscape, 0.125)
    ctx.drawImage(reliefChart, west, north, width, depth)
    return
  }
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
