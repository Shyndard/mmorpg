import map from '../../config/plelan.json' with { type: 'json' }

function polygon(ctx, { rings }, fill, stroke, width = 0.25) {
  ctx.beginPath()
  for (const ring of rings) {
    ctx.moveTo(...ring[0])
    for (const point of ring) ctx.lineTo(...point)
    ctx.closePath()
  }
  ctx.fillStyle = fill
  ctx.fill('evenodd')
  if (stroke) {
    ctx.strokeStyle = stroke
    ctx.lineWidth = width
    ctx.stroke()
  }
}
function line(ctx, item, color, width) {
  ctx.beginPath()
  ctx.moveTo(...item.line[0])
  for (const p of item.line) ctx.lineTo(...p)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}
function mark(ctx, item, fill, radius) {
  ctx.beginPath()
  ctx.arc(item.x, item.z, radius, 0, Math.PI * 2)
  ctx.fillStyle = fill
  ctx.fill()
}
const list = (features, key) => features[key] ?? []

// Identical vector layers for the world surface and both maps.
export function paint(ctx, features, atlas = false, x = 0, z = 0) {
  ctx.lineJoin = ctx.lineCap = 'round'
  for (const habitat of list(features, 'habitats')) {
    const fill =
      habitat.type === 'water'
        ? '#3d6e74'
        : habitat.type === 'forest'
          ? '#345640'
          : habitat.type === 'wet'
            ? '#4a6244'
            : habitat.type === 'crop'
              ? '#8a7844'
              : '#6a8048'
    polygon(ctx, habitat, fill)
  }
  for (const parcel of list(features, 'parcels'))
    polygon(
      ctx,
      parcel,
      ['#738a54', '#6c8450', '#7a9058', '#708652'][parcel.id % 4],
      '#5a6c44',
      atlas ? 0.55 : 0.12,
    )
  for (const field of list(features, 'fields')) {
    polygon(ctx, field, map.crops[field.crop] ?? '#7a7a4c', '#4a5a30', atlas ? 0.8 : 0.45)
    if (!atlas && ['MIS', 'CZH', 'BTH', 'ORH', 'TTH', 'MLG'].includes(field.crop)) {
      // Anchor furrows to the field across texture boundaries.
      ctx.save()
      ctx.clip('evenodd')
      const angle = (field.id % 9) * 0.35
      const start = x * Math.cos(angle) + z * Math.sin(angle)
      const cross = z * Math.cos(angle) - x * Math.sin(angle)
      ctx.rotate(angle)
      ctx.fillStyle = '#3a2a1840'
      const first = Math.floor((start - 2 * map.sector) / map.cropSpacing)
      for (let i = first; i * map.cropSpacing < start + 2 * map.sector; i++)
        ctx.fillRect(i * map.cropSpacing, cross - 2 * map.sector, 0.42, 4 * map.sector)
      ctx.restore()
    }
  }
  for (const ilot of list(features, 'ilots')) polygon(ctx, ilot, '#0000', '#3a4a2c', atlas ? 0.7 : 0.55)
  for (const wet of list(features, 'wetlands')) polygon(ctx, wet, '#3a564699', '#2c4436', 0.4)
  for (const yard of list(features, 'yards'))
    polygon(ctx, yard, yard.type === 'path' ? '#8a8474' : '#918878', '#5a5648', 0.45)
  for (const parking of list(features, 'parkings')) polygon(ctx, parking, '#5c6166', '#9a958c', 0.55)
  for (const area of list(features, 'cemeteries')) polygon(ctx, area, '#7a7568', '#4a4c42')
  for (const sport of list(features, 'sports'))
    polygon(
      ctx,
      sport,
      sport.type === 'pool' ? '#3a7a84' : sport.type === 'tennis' ? '#8a5340' : '#3f6a4c',
      '#9aa486',
      0.5,
    )
  for (const stand of list(features, 'stands'))
    polygon(ctx, stand, stand.type === 'pine' ? '#27483a' : stand.type === 'mixed' ? '#315240' : '#3a5a40')
  for (const wood of list(features, 'forestMask')) polygon(ctx, wood, '#2f4e3a')
  for (const wood of list(features, 'woods'))
    polygon(ctx, wood, wood.type === 'pine' ? '#2a4c3c' : wood.type === 'hedge' ? '#3a5c3c' : '#456848')
  for (const area of list(features, 'hedgeAreas')) {
    const fill =
      area.type === 'align'
        ? '#315238'
        : area.type === 'brush'
          ? '#4e5e36'
          : area.type === 'grove'
            ? '#345640'
            : area.type === 'wood'
              ? '#2e4c38'
              : '#2c4a32'
    polygon(ctx, area, fill, '#24382a', 0.28)
  }
  for (const h of list(features, 'hedges')) line(ctx, h, '#2f5234', 2.3)
  for (const stream of list(features, 'streams')) line(ctx, stream, '#5a7848', (stream.width ?? 2) + 5.2)
  for (const ditch of list(features, 'ditches')) line(ctx, ditch, '#547044', 5.4)
  for (const stream of list(features, 'streams'))
    line(ctx, stream, stream.seasonal ? '#4a7470' : '#2a6274', stream.seasonal ? 1.15 : stream.width ?? 2)
  for (const ditch of list(features, 'ditches')) line(ctx, ditch, '#2c5460', ditch.width ?? 1.5)
  for (const ditch of list(features, 'ditches')) line(ctx, ditch, '#1a3034', 0.45)
  for (const culvert of list(features, 'culverts')) line(ctx, culvert, '#4a504a', 1.1)
  // Keep the municipal boundary visible on the atlas without drawing a causeway over the lake.
  if (!atlas) for (const border of list(features, 'borders')) line(ctx, border, '#9a8a64', 0.7)
  for (const area of list(features, 'ponds')) polygon(ctx, area, '#2c6470', '#5a8a7c', 1)
  for (const area of list(features, 'waters')) polygon(ctx, area, '#2f6874', '#548678', 0.8)
  for (const bank of list(features, 'banks'))
    line(ctx, bank, bank.type === 'levee' ? '#6a5a3c' : '#5a4a32', bank.type === 'levee' ? 3.4 : 2.6)
  for (const b of list(features, 'buildings')) polygon(ctx, b, '#c4b8a6', '#6a6258', 0.7)
  for (const road of list(features, 'roads')) {
    const shoulder = road.urban ? road.width + 1.8 : road.width + 2.2
    line(ctx, road, road.urban ? '#6e8248' : '#738650', shoulder)
  }
  for (const road of list(features, 'roads')) {
    const asphalt = road.type === 'road' || road.type === 'highway'
    line(
      ctx,
      road,
      asphalt ? (atlas ? '#c8b898' : '#6a6e70') : road.type === 'gravel' ? '#9a8e78' : '#8d7a52',
      road.width,
    )
    if (road.urban && (road.type === 'road' || road.type === 'highway')) {
      line(ctx, road, '#7d8184', road.width + 0.35)
      line(ctx, road, atlas ? '#c8b898' : '#6a6e70', road.width)
    }
  }
  const shrine = map.grotto
  if (atlas || (Math.abs(shrine.x - x) <= map.sector + 12 && Math.abs(shrine.z - z) <= map.sector + 12)) {
    ctx.beginPath()
    ctx.ellipse(shrine.x + 2, shrine.z + 3, 10, 7.5, 0, 0, 2 * Math.PI)
    ctx.fillStyle = '#957961'
    ctx.fill()
    if (atlas) mark(ctx, shrine, '#393d38', 4.5)
  }
  for (const work of list(features, 'works'))
    line(ctx, work, work.type === 'bridge' ? '#6a6458' : '#5a5046', work.type === 'bridge' ? 3.2 : 1.8)
  if (atlas) for (const border of list(features, 'borders')) line(ctx, border, '#9a8a64', 1.1)
  if (!atlas) {
    ctx.setLineDash([3, 5])
    for (const road of list(features, 'roads')) if (road.width >= 6) line(ctx, road, '#c4c0a8', 0.19)
    ctx.setLineDash([])
    ctx.save()
    ctx.translate(1.3, 1.6)
    for (const b of list(features, 'buildings')) polygon(ctx, b, '#0c121866', '#0c121844', 1.6)
    ctx.restore()
    for (const tree of list(features, 'trees')) mark(ctx, tree, '#2a4a30', Math.max(1.1, (tree.width ?? 4) * 0.28))
    for (const spring of list(features, 'springs'))
      mark(ctx, spring, spring.type === 'fountain' ? '#4a7884' : '#356470', 1.3)
    for (const node of list(features, 'nodes'))
      mark(ctx, node, node.type === 'spring' ? '#356470' : '#456870', 1.15)
    for (const item of list(features, 'marks'))
      mark(ctx, item, item.type === 'cross' ? '#c8c0b0' : item.type === 'tower' ? '#4a463e' : '#5a5852', 1.1)
    for (const item of list(features, 'barriers')) mark(ctx, item, '#4a4034', 0.9)
  } else {
    for (const b of list(features, 'buildings')) polygon(ctx, b, b.type === 'church' ? '#6a3834' : '#4a464c')
    for (const spring of list(features, 'springs')) mark(ctx, spring, '#4a8a98', 2.2)
    for (const item of list(features, 'marks')) if (item.type === 'cross') mark(ctx, item, '#c8c0b0', 2)
  }
}
