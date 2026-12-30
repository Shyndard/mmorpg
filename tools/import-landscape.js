import { bands, edge, east, west, topEdge as north, insideMap } from '../shared/plelan-bounds.js'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import map from '../config/plelan.json' with { type: 'json' }

// Run without arguments to print the public WFS requests, then pass the download directory.
const layers = {
  parcels: 'CADASTRALPARCELS.PARCELLAIRE_EXPRESS:parcelle',
  fields: 'LANDUSE.AGRICULTURE2025:parcelles_graphiques',
  woods: 'zone_de_vegetation',
  hedges: 'haie',
  hedgeAreas: 'IGNF_RPG_SURFACES-NON-AGRICOLES_2025:surfaces_non_agricoles_vegetation_surfacique',
  trees: 'IGNF_RPG_SURFACES-NON-AGRICOLES_2025:surfaces_non_agricoles_vegetation_ponctuelle',
  yards: 'IGNF_RPG_SURFACES-NON-AGRICOLES_2025:surfaces_non_agricoles_element_artificialise',
  waters: 'IGNF_RPG_SURFACES-NON-AGRICOLES_2025:surfaces_non_agricoles_autres_elements',
  ponds: 'surface_hydrographique',
  streams: 'troncon_hydrographique',
  ditches: 'HYDROGRAPHY.BCAE.LATEST:bcae_cours_eau',
  sports: 'terrain_de_sport',
  cemeteries: 'cimetiere',
  roads: 'troncon_de_route',
  buildings: 'batiment',
  parkings: 'PARKING.SUP.500:parkings_sup500m2',
  banks: 'ligne_orographique',
  works: 'construction_lineaire',
  marks: 'construction_ponctuelle',
  springs: 'detail_hydrographique',
  barriers: 'point_du_reseau',
  hamlets: 'zone_d_habitation',
  pois: 'zone_d_activite_ou_d_interet',
  habitats: 'Carhab_habitat:habitats_carhab',
  stands: 'LANDCOVER.FORESTINVENTORY.V2:formation_vegetale',
  forestMask: 'IGNF_MASQUE-FORET.2021-2023:masque_foret',
  ilots: 'LANDUSE.AGRICULTURE2025:ilots_anonymes',
  wetlands: 'IGNF_RPG_ZONES-DENSITE-HOMOGENE_2025:zones_densite_homogene',
  communes: 'BDTOPO_V3:commune',
  nodes: 'BDTOPO_V3:noeud_hydrographique',
  cadastre: 'CADASTRALPARCELS.PARCELLAIRE_EXPRESS:batiment',
  lakes: 'BDTOPO_V3:plan_d_eau',
  forests: 'BDTOPO_V3:foret_publique',
  reserves: 'BDTOPO_V3:parc_ou_reserve',
  toponyms: 'BDTOPO_V3:toponymie',
}
const files = {
  habitats: 'ple-carhab.json',
  stands: 'ple-bdforet.json',
  forestMask: 'ple-masque_foret.json',
  ilots: 'ple-ilots.json',
  wetlands: 'ple-zdh.json',
  communes: 'ple-commune.json',
  nodes: 'ple-noeud_hydrographique.json',
  cadastre: 'ple-cadastre_batiment.json',
  lakes: 'ple-plan_d_eau.json',
  forests: 'ple-foret_publique.json',
  reserves: 'ple-parc_ou_reserve.json',
  toponyms: 'ple-toponymie.json',
}
const dir = process.argv[2]
const data = {}
const round = (v) => Math.round(v * 10) / 10
function convert(line) {
  return line
    .map(([x, y]) => [round(x - map.east), round(map.north - y)])
    .filter(([x, z], i, a) => !i || x !== a[i - 1][0] || z !== a[i - 1][1])
}
function point(coord) {
  return { x: round(coord[0] - map.east), z: round(map.north - coord[1]) }
}
function linesOf(g) {
  if (g.type === 'LineString') return [g.coordinates]
  if (g.type === 'MultiLineString') return g.coordinates
  throw Error('Unsupported line ' + g.type)
}
function polygonsOf(g) {
  if (g.type === 'Polygon') return [g.coordinates]
  if (g.type === 'MultiPolygon') return g.coordinates
  throw Error('Unsupported polygon ' + g.type)
}
function ringsOf(polygon) {
  return polygon.map((line) => convert(line.slice(0, -1))).filter((line) => line.length >= 3)
}
function centroid(ring) {
  const n = ring.length
  return [ring.reduce((s, p) => s + p[0], 0) / n, ring.reduce((s, p) => s + p[1], 0) / n]
}
function inside(x, y, ring) {
  let hit = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i],
      [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit
  }
  return hit
}
function clipRing(ring) {
  const clip = (pts, keep, cut) => {
    const out = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i],
        b = pts[(i + 1) % pts.length],
        ain = keep(a),
        bin = keep(b)
      if (ain && bin) out.push(b)
      else if (ain && !bin) out.push(cut(a, b))
      else if (!ain && bin) out.push(cut(a, b), b)
    }
    return out
  }
  const lerp = (a, b, t) => [round(a[0] + (b[0] - a[0]) * t), round(a[1] + (b[1] - a[1]) * t)]
  let pts = ring
  pts = clip(pts, (p) => p[0] >= west, (a, b) => lerp(a, b, (west - a[0]) / (b[0] - a[0] || 1e-9)))
  pts = clip(pts, (p) => p[0] <= east, (a, b) => lerp(a, b, (east - a[0]) / (b[0] - a[0] || 1e-9)))
  pts = clip(pts, (p) => p[1] >= north, (a, b) => lerp(a, b, (north - a[1]) / (b[1] - a[1] || 1e-9)))
  pts = clip(pts, (p) => p[1] <= edge, (a, b) => lerp(a, b, (edge - a[1]) / (b[1] - a[1] || 1e-9)))
  return pts.filter(([x, z], i, a) => !i || x !== a[i - 1][0] || z !== a[i - 1][1])
}
function clipLine(line) {
  const out = []
  let current = []
  const cut = (a, b) => {
    let [x0, z0] = a,
      [x1, z1] = b,
      t0 = 0,
      t1 = 1
    const dx = x1 - x0,
      dz = z1 - z0
    for (const [p, q] of [
      [-dx, x0 - west],
      [dx, east - x0],
      [-dz, z0 - north],
      [dz, edge - z0],
    ]) {
      if (!p) {
        if (q < 0) return
        continue
      }
      const t = q / p
      if (p < 0) t0 = Math.max(t0, t)
      else t1 = Math.min(t1, t)
      if (t0 > t1) return
    }
    return [
      [round(x0 + t0 * dx), round(z0 + t0 * dz)],
      [round(x0 + t1 * dx), round(z0 + t1 * dz)],
    ]
  }
  for (let i = 1; i < line.length; i++) {
    const piece = cut(line[i - 1], line[i])
    if (!piece) {
      if (current.length >= 2) out.push(current)
      current = []
      continue
    }
    if (!current.length) current.push(piece[0])
    else if (current.at(-1)[0] !== piece[0][0] || current.at(-1)[1] !== piece[0][1]) {
      if (current.length >= 2) out.push(current)
      current = [piece[0]]
    }
    if (current.at(-1)[0] !== piece[1][0] || current.at(-1)[1] !== piece[1][1]) current.push(piece[1])
  }
  if (current.length >= 2) out.push(current)
  return out.filter((part) => part.length >= 2)
}
function clippedPolygons(g) {
  const result = []
  for (const polygon of polygonsOf(g)) {
    const rings = ringsOf(polygon)
      .map((ring, i) => (i ? ring : clipRing(ring)))
      .filter((ring) => ring.length >= 3)
    if (rings.length) result.push(rings)
  }
  return result
}
function material(code) {
  const text = String(code ?? '').trim()
  if (!text || text === '00' || text === '0') return
  const main = text[0] !== '0' ? text[0] : text[1]
  return main && main !== '0' ? main : undefined
}
function attributes(key, p) {
  switch (key) {
    case 'fields':
      return { crop: p.code_cultu }
    case 'woods':
      return { type: p.nature === 'Haie' ? 'hedge' : p.nature.includes('conifères') ? 'pine' : 'wood' }
    case 'hedgeAreas':
      return {
        type:
          p.type === 'Haie'
            ? 'hedge'
            : p.type === 'Arbres alignés'
              ? 'align'
              : p.type === 'Broussailles'
                ? 'brush'
                : p.type === 'Bosquet'
                  ? 'grove'
                  : 'wood',
        width: p.largeur ? round(Number(p.largeur)) : undefined,
      }
    case 'trees':
      return { width: p.largeur ? round(Number(p.largeur)) : 4 }
    case 'yards':
      return {
        type: p.type === 'Surface aménagée' ? 'yard' : p.type === 'Bâtiment' ? 'shed' : 'path',
      }
    case 'waters':
      return { type: p.type === 'Mare' ? 'pond' : 'water' }
    case 'ponds':
      return { name: p.cpx_toponyme_de_plan_d_eau || undefined, kind: p.nature === 'Mare' ? 'pond' : 'lake' }
    case 'roads': {
      const type =
        { Chemin: 'track', Sentier: 'path', 'Route empierrée': 'gravel', 'Type autoroutier': 'highway' }[
          p.nature
        ] ?? 'road'
      return {
        type,
        width: p.largeur_de_chaussee || map.widths[type],
        name: p.nom_voie_ban_gauche || p.nom_voie_ban_droite || undefined,
        urban: p.urbain || undefined,
        bridge: p.position_par_rapport_au_sol === '1' || undefined,
      }
    }
    case 'buildings': {
      const type =
        p.nature === 'Eglise'
          ? 'church'
          : p.nature === 'Serre'
            ? 'glass'
            : p.nature !== 'Indifférenciée'
              ? 'hall'
              : p.usage_1 === 'Résidentiel'
                ? 'home'
                : p.usage_1 === 'Commercial et services'
                  ? 'shop'
                  : 'other'
      const levels = p.nombre_d_etages > 0 ? p.nombre_d_etages : undefined
      const low = p.altitude_minimale_toit
      const high = p.altitude_maximale_toit
      const ground = p.altitude_minimale_sol
      const height = p.hauteur ?? (low != null && ground != null ? low - ground : null)
      return {
        type,
        h: height > 0 ? round(height) : levels ? round(levels * map.storeyHeight) : map.defaultHeight,
        levels,
        rise: low != null && high != null && high >= low ? round(high - low) : undefined,
        wall: material(p.materiaux_des_murs),
        roof: material(p.materiaux_de_la_toiture),
        light: p.construction_legere || undefined,
      }
    }
    case 'sports':
      return {
        type:
          p.nature === 'Bassin de natation' ? 'pool' : p.nature === 'Terrain de tennis' ? 'tennis' : 'pitch',
      }
    case 'streams':
      return {
        seasonal: p.persistance === 'Intermittent' || undefined,
        name: p.cpx_toponyme_de_cours_d_eau || undefined,
        width: p.classe_de_largeur === 'Entre 0 et 5 m' ? 2.4 : 2,
      }
    case 'ditches':
      return { width: 1.5 }
    case 'banks':
      return { type: p.nature === 'Levée' ? 'levee' : 'bank' }
    case 'works':
      return { type: p.nature === 'Pont' ? 'bridge' : 'ruin' }
    case 'marks':
      return { type: p.nature === 'Croix' ? 'cross' : p.nature === 'Clocher' ? 'tower' : 'power' }
    case 'springs':
      return {
        type: p.nature === 'Fontaine' ? 'fountain' : p.nature === 'Source' ? 'spring' : 'well',
        name: p.toponyme || undefined,
      }
    case 'barriers':
      return { type: p.nature === 'Barrière' ? 'gate' : 'block' }
    case 'hamlets':
    case 'pois':
      return { name: p.toponyme, kind: key === 'hamlets' ? 'hamlet' : 'poi' }
    case 'habitats':
      return {
        type:
          p.occupation === 'hydro'
            ? 'water'
            : p.occupation === 'foret'
              ? 'forest'
              : p.occupation === 'agri'
                ? 'crop'
                : (p.humidite_edaphique || '').includes('humide') ||
                    (p.humidite_edaphique || '').includes('aquatique')
                  ? 'wet'
                  : 'open',
      }
    case 'stands':
      return {
        type: /conif|pin|douglas/i.test(p.essence || p.tfv_g11 || '')
          ? 'pine'
          : /mixte/i.test(p.essence || p.tfv_g11 || '')
            ? 'mixed'
            : 'wood',
      }
    case 'forestMask':
      return { type: 'wood' }
    case 'nodes':
      return {
        type: p.categorie === 'Source' ? 'spring' : p.categorie === 'Confluent' ? 'confluence' : 'junction',
      }
    default:
      return {}
  }
}
function fileOf(key) {
  if (files[key]) return files[key]
  return 'ple-' + layers[key].split(':').at(-1) + '.json'
}
function load(key) {
  const source = layers[key]
  const file = fileOf(key)
  const type = source.includes(':') ? source : 'BDTOPO_V3:' + source
  const features = new Map()
  for (const { id, left, right, top, bottom } of bands) {
    const bounds = [map.east + left, map.north - bottom, map.east + right, map.north - top]
      .map((v) => v.toFixed(2)).join(',')
    if (!dir) {
      const url = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=' +
        type + '&SRSNAME=EPSG:2154&BBOX=' + bounds + ',EPSG:2154&COUNT=5000'
      console.log(`curl -fsSL '${url}&OUTPUTFORMAT=application/json' -o ${id}/${file}`)
      if (key === 'parcels' && id === 'base')
        console.log(`curl -fsSL '${url}&STARTINDEX=5000&OUTPUTFORMAT=application/json' -o base/ple-parcelle-5000.json`)
      continue
    }
    const input = JSON.parse(readFileSync(join(dir, id, file)))
    if (key === 'parcels' && input.totalFeatures > input.features.length) {
      const next = JSON.parse(readFileSync(join(dir, id, 'ple-parcelle-5000.json')))
      input.features.push(...next.features)
    }
    if (Number(input.totalFeatures) !== input.features.length ||
        new Set(input.features.map((f) => f.id)).size !== input.features.length)
      throw Error('Incomplete or duplicate layer ' + id + '/' + file)
    for (const f of input.features) features.set(f.id, f)
  }
  return [...features.values()]
}

function loadOsm() {
  const elements = new Map()
  for (const [file, box] of [
    ['base/ple-osm.json', '47.981,-2.193,48.036,-2.09'],
    ['water-osm.json', '48.028,-2.13,48.114,-2.004'],
  ]) {
    if (!dir) {
      const types = ['natural"="water', 'waterway', 'natural"="tree_row', 'barrier"="hedge']
      const query = types.map((type) => `way["${type}"](${box});`).join('')
      console.log(`curl -G -fsSL 'https://overpass-api.de/api/interpreter' --data-urlencode 'data=[out:json][timeout:60];(${query});out geom;' -o ${file}`)
      continue
    }
    const input = JSON.parse(readFileSync(join(dir, file)))
    if (!input.elements?.length || input.remark) throw Error('Incomplete Overpass response')
    for (const element of input.elements) elements.set(element.id, element)
  }
  return [...elements.values()]
}
function l93(lon, lat) {
  const a = 6378137,
    e = Math.sqrt(0.0066943800229),
    n = 0.725607765053267,
    c = 11754255.426096,
    xs = 700000,
    ys = 12655612.049876,
    lam = (lon * Math.PI) / 180,
    phi = (lat * Math.PI) / 180
  const iso = Math.log(
    Math.tan(Math.PI / 4 + phi / 2) * ((1 - e * Math.sin(phi)) / (1 + e * Math.sin(phi))) ** (e / 2),
  )
  const r = c * Math.exp(-n * iso),
    gamma = n * (lam - (3 * Math.PI) / 180)
  return [xs + r * Math.sin(gamma), ys - r * Math.cos(gamma)]
}

const raw = {}
for (const key of Object.keys(layers)) raw[key] = load(key)
const osm = loadOsm()
if (dir) {
  const pondRings = raw.ponds.flatMap(({ geometry }) => polygonsOf(geometry).map((polygon) => polygon[0]))
  const streamLines = raw.streams
    .filter(({ properties: p }) => p.nature === 'Ecoulement naturel' && !p.fictif)
    .map(({ geometry }) => geometry.coordinates)

  function nearStreams(coord, reach = 6) {
    const [x, y] = coord
    for (const line of streamLines)
      for (const [a, b] of line) if (Math.hypot(x - a, y - b) <= reach) return true
    return false
  }
  function nearLocal(lines, x, z, reach) {
    return lines.some(({ line }) =>
      line.some((p, i) => {
        if (!i) return false
        const [ax, az] = line[i - 1],
          [bx, bz] = p
        const dx = bx - ax,
          dz = bz - az
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)))
        return Math.hypot(x - ax - t * dx, z - az - t * dz) <= reach
      }),
    )
  }
  function covers(areas, x, z) {
    return areas.some(({ rings }) => rings && inside(x, z, rings[0]))
  }

  for (const key of Object.keys(layers)) {
    if (
      [
        'habitats',
        'stands',
        'forestMask',
        'ilots',
        'wetlands',
        'communes',
        'nodes',
        'cadastre',
        'lakes',
        'forests',
        'reserves',
        'toponyms',
      ].includes(key)
    )
      continue
    const result = (data[key] = [])
    for (const { properties: p, geometry: g } of raw[key]) {
      if (p.etat_de_l_objet && p.etat_de_l_objet !== 'En service' && key !== 'works') continue
      if (key === 'streams' && (p.fictif || !['Ecoulement naturel', 'Conduit buse'].includes(p.nature)))
        continue
      if (key === 'hedgeAreas' && !['Haie', 'Arbres alignés', 'Bosquet', 'Broussailles', 'Forêt'].includes(p.type))
        continue
      if (key === 'yards' && p.type === 'Bâtiment') continue
      if (key === 'waters') {
        const ring = polygonsOf(g)[0][0]
        const [x, y] = centroid(ring)
        if (pondRings.some((pond) => inside(x, y, pond))) continue
      }
      if (key === 'ditches') {
        for (const line of linesOf(g)) {
          const mid = line[Math.floor(line.length / 2)]
          if (nearStreams(mid)) continue
          const converted = convert(line)
          if (converted.length >= 2) result.push({ ...attributes(key, p), line: converted })
        }
        continue
      }
      if (key === 'streams' && p.nature === 'Conduit buse') {
        const converted = convert(g.coordinates)
        if (converted.length >= 2) (data.culverts ??= []).push({ line: converted })
        continue
      }
      if (key === 'hamlets' || key === 'pois') {
        if (!p.toponyme) continue
        const ring = ringsOf(polygonsOf(g)[0])[0]
        if (!ring) continue
        const [x, z] = centroid(ring).map(round)
        if (!insideMap(x, z) || result.some((item) => item.name === p.toponyme)) continue
        result.push({ ...attributes(key, p), x, z })
        continue
      }
      const attrs = attributes(key, p)
      if (g.type === 'Point') {
        result.push({ ...attrs, ...point(g.coordinates) })
      } else if (g.type === 'LineString' || g.type === 'MultiLineString') {
        for (const line of linesOf(g)) {
          const converted = convert(line)
          if (converted.length >= 2) result.push({ ...attrs, line: converted })
        }
      } else {
        for (const polygon of polygonsOf(g)) {
          const rings = ringsOf(polygon)
          if (rings.length) result.push({ ...attrs, rings })
        }
      }
    }
    console.log(key, result.length)
  }

  data.habitats = []
  for (const { properties: p, geometry: g } of raw.habitats)
    for (const rings of clippedPolygons(g)) data.habitats.push({ ...attributes('habitats', p), rings })
  data.stands = []
  for (const { properties: p, geometry: g } of raw.stands)
    for (const rings of clippedPolygons(g)) data.stands.push({ ...attributes('stands', p), rings })
  data.forestMask = []
  for (const { properties: p, geometry: g } of raw.forestMask) {
    for (const rings of clippedPolygons(g)) {
      const [x, z] = centroid(rings[0])
      if (covers(data.woods, x, z) || covers(data.stands, x, z)) continue
      data.forestMask.push({ ...attributes('forestMask', p), rings })
    }
  }
  data.ilots = []
  for (const { geometry: g } of raw.ilots)
    for (const rings of clippedPolygons(g)) data.ilots.push({ rings })
  data.wetlands = []
  for (const { geometry: g } of raw.wetlands)
    for (const rings of clippedPolygons(g)) data.wetlands.push({ rings })
  const onRim = ([x, z]) => Math.min(Math.abs(x - west), Math.abs(x - east)) < 0.25 || Math.min(Math.abs(z - north), Math.abs(z - edge)) < 0.25
  data.borders = []
  for (const { properties: p, geometry: g } of raw.communes) {
    for (const rings of clippedPolygons(g)) {
      const line = rings[0]
      let current = []
      for (let i = 0; i <= line.length; i++) {
        const a = line[i % line.length],
          b = line[(i + 1) % line.length]
        if (i < line.length && !(onRim(a) && onRim(b))) {
          if (!current.length) current.push(a)
          current.push(b)
        } else if (current.length >= 2) {
          data.borders.push({ name: p.nom_officiel, line: current })
          current = []
        }
      }
    }
  }
  for (const key of ['ponds', 'waters', 'woods']) {
    data[key] = data[key].flatMap((item) => {
      const rings = item.rings.map((ring) => clipRing(ring)).filter((ring) => ring.length >= 3)
      return rings.length ? [{ ...item, rings }] : []
    })
  }
  data.nodes = []
  for (const { properties: p, geometry: g } of raw.nodes) {
    if (!['Source', 'Confluent'].includes(p.categorie)) continue
    const loc = point(g.coordinates)
    if (!insideMap(loc.x, loc.z)) continue
    data.nodes.push({ ...attributes('nodes', p), ...loc })
  }

  const lakeNames = raw.lakes
    .filter(({ properties: p }) => p.toponyme)
    .map(({ properties: p, geometry: g }) => {
      const ring = ringsOf(polygonsOf(g)[0])[0]
      return ring ? { name: p.toponyme, ...Object.fromEntries(['x', 'z'].map((k, i) => [k, round(centroid(ring)[i])])) } : null
    })
    .filter(Boolean)
  for (const pond of data.ponds) {
    const [x, z] = centroid(pond.rings[0])
    const named = lakeNames.find((lake) => Math.hypot(lake.x - x, lake.z - z) < 80)
    if (named) pond.name = named.name
  }

  const occupied = data.buildings.map((b) => b.rings[0])
  for (const { properties: p, geometry: g } of raw.cadastre) {
    for (const rings of clippedPolygons(g)) {
      const [x, z] = centroid(rings[0])
      const xs = rings[0].map((p) => p[0]),
        zs = rings[0].map((p) => p[1])
      if (rings[0].length < 4 || Math.max(...xs) - Math.min(...xs) < 1.4 || Math.max(...zs) - Math.min(...zs) < 1.4)
        continue
      if (occupied.some((ring) => inside(x, z, ring))) continue
      const light = p.type === 'Construction légère'
      data.buildings.push({
        type: 'other',
        h: light ? 2.6 : map.defaultHeight,
        light: light || undefined,
        rings,
      })
      occupied.push(rings[0])
    }
  }

  data.places = [...data.hamlets, ...data.pois]
  const fold = (name) =>
    name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
  const addPlace = (name, x, z, kind) => {
    if (!name || data.places.some((item) => fold(item.name) === fold(name))) return
    if (!insideMap(x, z)) return
    data.places.push({ name, kind, x: round(x), z: round(z) })
  }
  data.roads.push({ type: 'path', width: map.widths.path, line: map.grotto.trail })
  addPlace(map.grotto.name, map.grotto.x, map.grotto.z, 'poi')
  addPlace('Abbaye Notre-Dame de Paimpont', -4658.9, -2932.7, 'poi')
  for (const pond of [...data.ponds].sort((a, b) => b.rings[0].length - a.rings[0].length)) {
    if (!pond.name) continue
    const [x, z] = centroid(pond.rings[0])
    addPlace(pond.name, x, z, 'water')
  }
  for (const { properties: p, geometry: g } of [...raw.forests, ...raw.reserves]) {
    const rings = clippedPolygons(g)[0]
    if (!rings || !p.toponyme) continue
    const [x, z] = centroid(rings[0])
    addPlace(p.toponyme, x, z, 'wood')
  }

  for (const element of osm) {
    const tags = element.tags ?? {}
    const geom = (element.geometry ?? []).map((p) => l93(p.lon, p.lat))
    if (geom.length < 2 || !convert(geom).some(([x,z]) => insideMap(x,z))) continue
    if (tags.natural === 'water' || tags.water) {
      const ring = clipRing(convert(geom[0][0] === geom.at(-1)[0] && geom[0][1] === geom.at(-1)[1] ? geom.slice(0, -1) : geom))
      if (ring.length < 3) continue
      const [x, z] = centroid(ring)
      if (
        covers(data.ponds, x, z) ||
        covers(data.waters, x, z) ||
        ring.some(([u, v]) => covers(data.ponds, u, v) || covers(data.waters, u, v))
      )
        continue
      data.waters.push({ type: 'water', name: tags.name, rings: [ring] })
      continue
    }
    const converted = convert(geom)
    const farRuns = (line, features, reach) => {
      const runs = []
      let current = []
      for (const point of line) {
        if (!nearLocal(features, point[0], point[1], reach)) current.push(point)
        else {
          if (current.length >= 2) runs.push(current)
          current = []
        }
      }
      if (current.length >= 2) runs.push(current)
      return runs
    }
    for (const line of clipLine(converted)) {
      if (tags.waterway === 'drain' || tags.waterway === 'ditch') {
        for (const run of farRuns(line, [...data.streams, ...data.ditches], 8))
          data.ditches.push({ width: 1.4, line: run })
      } else if (tags.waterway === 'stream' || tags.waterway === 'river') {
        for (const run of farRuns(line, data.streams, 10))
          data.streams.push({
            name: tags.name,
            width: 2.2,
            seasonal: tags.intermittent === 'yes' || undefined,
            line: run,
          })
      } else if (tags.natural === 'tree_row' || tags.barrier === 'hedge') {
        for (const run of farRuns(line, data.hedges, 6)) data.hedges.push({ line: run })
      }
    }
  }

  // Keep the existing encounters stable when the WFS feature order or bounds change.
  data.visitors = map.clearings.map(([x, z]) => ({ x, z }))

  delete data.hamlets
  delete data.pois
  data.culverts ??= []
  for (const key of [
    'habitats',
    'stands',
    'forestMask',
    'ilots',
    'wetlands',
    'borders',
    'nodes',
    'places',
    'culverts',
    'buildings',
    'ponds',
    'waters',
    'streams',
    'ditches',
    'hedges',
    'visitors',
  ])
    console.log(key, data[key].length)
  writeFileSync(new URL('../config/plelan-landscape.json', import.meta.url), JSON.stringify(data) + '\n')
}
