import { west, width, topEdge as north, east, insideMap, bands } from '../shared/plelan-bounds.js'
import { elevation } from '../shared/plelan.js'
import plelan from '../config/plelan.json' with { type: 'json' }
import { landscape } from '../shared/landscape.js'
import { zone, activities } from '../shared/world.js'
import { activityState, availableSteps } from '../shared/activities.js'
import { activityHint, modeNames } from './activities.js'
import expeditions from '../config/expeditions.json' with { type: 'json' }
import { terrain, mark, waypoint } from './cartography.js'
import { raidLairId, bossLairId, capital, relays, nearRelay } from '../shared/geography.js'
import { element, button } from './ui.js'
import { trees, sites, places, limit, river, areaLevel, npcs, cityRadius } from '../shared/world.js'
import zones from '../config/zones.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import bosses from '../config/bosses.json' with { type: 'json' }
import monsters from '../config/monsters.json' with { type: 'json' }
import world from '../config/world.json' with { type: 'json' }
import { dangerTier, dangerGap } from '../shared/rules.js'

const hall = npcs[Number(social.hall.slice(1))]
export function atlas(parent, me, party, all, target, discovered, knownLairs, records, travel) {
  const away = me().world === 'plelan'
  if (away) target = null
  const right = away ? east : limit
  const left = away ? west : -limit
  const top = away ? north : -limit
  const extent = away ? width : 2 * limit
  const overview = { x: (left + right) / 2, z: (top + limit) / 2 }
  const layout = element(parent, 'div', '', 'atlas')
  const canvas = element(layout, 'canvas')
  canvas.ariaLabel = 'Carte du monde · Faites glisser pour explorer et utilisez la molette pour zoomer.'
  const legend = element(layout, 'div', '', 'legend')
  const ctx = canvas.getContext('2d')
  const atRelay = target?.kind === 'relay'
  let center = atRelay
      ? { x: 0, z: 0 }
      : target || (me().dungeon ? { x: me().x, z: me().z } : overview),
    span = atRelay ? limit * 2 : target ? 60 : me().dungeon ? 126 : extent,
    drag
  const clamp = (value, min, max = limit) => Math.max(min, Math.min(max, value))
  function focus(point, range) {
    center = { x: point.x, z: point.z }
    span = range
    draw()
  }
  const controls = element(legend, 'div', '', 'zoom')
  button(controls, '−', () => focus(center, Math.min(extent, span * 1.5)))
  button(controls, 'Monde', () => focus(overview, extent))
  button(controls, '+', () => focus(center, Math.max(58, span / 1.5)))
  button(legend, 'Ma position', () => focus(me(), 120))
  if (!away) button(legend, 'Hall des aventuriers', () => focus(hall, 65))
  if (!away) button(legend, 'Maisons de guilde', () => focus(social.house.door, 60))
  const status = element(legend, 'p')
  const pinControl = button(legend, '', () => {
    if (waypoint) mark(null)
    else mark({ x: clamp(center.x), z: clamp(center.z) })
    draw()
  })
  pinControl.hidden = !!me().instance
  const tabs = element(legend, 'div', '', 'atlasTabs')
  const zonesPanel = element(legend, 'div', '', 'atlasList')
  const lairsPanel = element(legend, 'div', '', 'atlasList')
  const travelPanel = element(legend, 'div', '', 'atlasList')
  const activityPanel = element(legend, 'div', '', 'atlasList')
  const details = element(legend, 'div', '', 'atlasDetails')
  const activityLines = []
  let selectedZone, destination, mode
  const views = [zonesPanel, lairsPanel, travelPanel, activityPanel]
  const controlsByView = ['Zones', 'Repaires', 'Relais', 'Activités'].map((name, i) =>
    button(tabs, name, () => switchTab(i)),
  )
  function switchTab(index) {
    mode = index
    views.forEach((panel, i) => {
      panel.hidden = i !== index
      controlsByView[i].setAttribute('aria-pressed', String(i === index))
    })
    selectedZone = destination = null
    details.textContent = ''
    activityPanel.after(details)
    if (mode === 3 && !activityLines.length) activities.forEach(addActivity)
  }
  switchTab(atRelay ? 2 : 0)
  function addActivity(a) {
    const line = button(activityPanel, '', () => {
      const state = activityState(a, records())
      const steps = availableSteps(a, state)
      const point = steps.length === 1 ? steps[0] : a.center
      if (!me().instance) mark(point)
      line.append(details)
      details.textContent =
        modeNames[a.mode] +
        ' · ' +
        a.gold +
        ' or' +
        (me().nextXp ? ' · ' + a.xp + ' XP' : '') +
        ' · ' +
        activityHint(a, state)
      focus(a.center, 85)
      line.scrollIntoView({ block: 'nearest' })
    })
    element(line, 'b', a.center.name)
    activityLines.push(element(line, 'small', a.title))
  }
  const depart = button(travelPanel, 'Voyager', () => travel(destination), false)
  depart.className = 'depart'
  const stops = relays.map((stop, i) => {
    const line = button(travelPanel, '', () => {
      destination = i
      focus(stop, 155)
    })
    element(line, 'b', places[stop.place].name)
    return element(line, 'small')
  })
  const lairs = [
    { id: raidLairId, ...raid, label: raid.name.split(',')[0], lair: raid.arena, mega: true },
    {
      id: raidLairId + 1,
      ...raid.dungeon.door,
      label: raid.dungeon.name.split(',')[0],
      lair: raid.dungeon.arena,
      mega: true,
      level: raid.dungeon.level,
    },
    ...bosses.variants.map((b, i) => ({
      id: bossLairId(i),
      ...b,
      label: b.name,
      level: Math.max(monsters[b.species ?? i].level, areaLevel(b)),
    })),
  ].filter((point) => !point.disabled && knownLairs.includes(point.id))
  if (!lairs.length) element(lairsPanel, 'p', 'Explorez les environs des boss pour révéler leurs repaires.')
  for (const point of lairs) {
    const b = button(lairsPanel, '', () => {
      details.textContent = point.lair + ' · ' + point.x + ', ' + point.z
      focus(point, point.mega ? 105 : 78)
    })
    element(b, 'b', (point.mega ? '☠ ' : '★ ') + point.label)
    element(b, 'small', 'Niv. ' + point.level + ' · ' + point.lair)
    b.className = point.mega ? 'mapMega' : 'mapMini'
  }
  const zoneLines = zones.map((ring, i) => {
    const line = button(zonesPanel, '', () => {
      const [x, z] = ring.center
      selectedZone = { x, z, ring }
      focus(selectedZone, i === 0 ? 270 : 465)
      details.textContent = ring.fauna.map((id) => monsters[id].name).join(' · ')
    })
    line.className = 'zoneLine'
    line.style.setProperty('--color', ring.color)
    line.title = ring.fauna.map((id) => monsters[id].name).join(' · ')
    return line
  })
  const key = element(legend, 'div', '', 'atlasKey')
  for (const [glyph, name, color] of [
    ['✦', 'Relais', '#79ffff'],
    ['◆', 'Hall', '#e6bdff'],
    ['⌂', 'Maisons', '#ffb4eb'],
    ['☠', 'Méga-boss', '#ff997c'],
    ['★', 'Mini-boss', '#ffbe56'],
    ['◆', 'Activité', '#ffdb69'],
    ['▲', 'Récolte', '#ffd674'],
    ['≈', 'Pêche', '#abeaff'],
    ['□', 'Zone gardée', '#91c4ff'],
  ]) {
    const entry = element(key, 'span')
    element(entry, 'b', glyph).style.color = color
    entry.append(name)
  }
  if (away) {
    for (const node of [tabs, ...views, details]) node.remove()
    key.replaceChildren()
    for (const [name, color] of [
      ['Bâtiments', '#c3b4be'],
      ['Routes', '#fff0cf'],
      ['Chemins', '#cfa770'],
      ['Cultures', '#e7bf6b'],
      ['Prairies', '#91c47a'],
      ['Bois et haies', '#578258'],
      ['Eau', '#5797ad'],
    ]) {
      const entry = element(key, 'span')
      element(entry, 'b', '■').style.color = color
      entry.append(name)
    }
  }
  element(legend, 'small', 'Cliquez pour poser un repère. Glissez pour explorer. Molette pour zoomer.')
  for (const [i, ally] of party().entries())
    button(legend, i + 1 + ' · ' + ally.name, () => focus(party().find((a) => a.id === ally.id) || me(), 120))
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, origin: center }
  }
  canvas.onpointermove = (e) => {
    if (!drag) return
    const ratio = span / Math.min(canvas.clientWidth, canvas.clientHeight)
    focus(
      {
        x: clamp(drag.origin.x - (e.clientX - drag.x) * ratio, left, right),
        z: clamp(drag.origin.z - (e.clientY - drag.y) * ratio, top),
      },
      span,
    )
  }
  canvas.onpointerup = (e) => {
    if (!drag || me().instance || Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) return
    const box = canvas.getBoundingClientRect()
    const ratio = span / Math.min(canvas.clientWidth, canvas.clientHeight)
    const x = center.x + (e.clientX - box.left - box.width / 2) * ratio
    const z = center.z + (e.clientY - box.top - box.height / 2) * ratio
    if (away ? !insideMap(x, z) : Math.max(Math.abs(x), Math.abs(z)) > limit) return
    const d = (p) => Math.hypot(x - p.x, z - p.z) / ratio
    const closest = away
      ? null
      : [...relays, ...lairs, ...places].filter((p) => d(p) < 12).sort((a, b) => d(a) - d(b))[0]
    mark(waypoint && d(waypoint) < 10 ? null : (closest ?? { x, z }))
    draw()
  }
  canvas.onlostpointercapture = () => (drag = null)
  canvas.onwheel = (e) => {
    e.preventDefault()
    focus(center, Math.max(58, Math.min(extent, span * Math.exp(e.deltaY * 0.0015))))
  }
  function draw() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight
    if (!w || !h) return
    if (canvas.width !== 2 * w || canvas.height !== 2 * h) {
      canvas.width = w * 2
      canvas.height = h * 2
    }
    const p = me(),
      scale = Math.min(w, h) / span
    const X = (x) => w / 2 + (x - center.x) * scale,
      Z = (z) => h / 2 + (z - center.z) * scale
    const pinLabel = waypoint
      ? 'Effacer le repère · ' + Math.round(Math.hypot(p.x - waypoint.x, p.z - waypoint.z)) + ' m'
      : 'Marquer le centre'
    if (pinControl.textContent !== pinLabel) pinControl.textContent = pinLabel
    if (mode === 2) {
      const from = nearRelay(p)
      const known = discovered()
      for (const [i, node] of stops.entries()) {
        const hint = from === i ? 'Vous êtes ici' : known.includes(i) ? 'Découvert' : 'À découvrir'
        if (node.textContent !== hint) node.textContent = hint
      }
      depart.disabled =
        destination == null || from < 0 || destination === from || !known.includes(destination)
      const label =
        from < 0
          ? 'Rejoignez un relais'
          : destination == null
            ? 'Choisir une destination'
            : from === destination
              ? 'Déjà sur place'
              : depart.disabled
                ? 'À découvrir sur place'
                : 'Voyager · ' + places[relays[destination].place].name
      const caption = !depart.disabled && p.travelDelay ? 'Voyage dans ' + p.travelDelay + ' s' : label
      if (p.travelDelay) depart.disabled = true
      if (depart.textContent !== caption) depart.textContent = caption
    }
    const here = away
      ? { name: zone(p.x, p.z, p.world) }
      : p.dungeon
        ? { name: p.rift ? 'Puits oublié' : raid.dungeon.arena, level: p.rift?.level ?? raid.dungeon.level }
        : Math.hypot(p.x - raid.x, p.z - raid.z) <= raid.radius
          ? { name: raid.arena, level: raid.level }
          : zones[dangerTier(p.x, p.z)]
    const deadly = !away && areaLevel(p) - p.level >= dangerGap
    status.textContent =
      here.name + ' · ' + Math.round(p.x) + ', ' + Math.round(p.z) + (deadly ? ' · Trop dangereux' : '')
    if (away) {
      const altitude = Math.round(plelan.altitude + elevation(p.x, p.z))
      status.append(document.createElement('br'), 'Altitude du sol · ' + altitude + '\u00a0m')
    }
    status.classList.toggle('deadly', deadly)
    for (const [i, ring] of zones.entries()) {
      const risky = ring.level - p.level >= dangerGap
      const label = ring.level + ' · ' + ring.name + (risky ? ' ⚠' : '')
      if (zoneLines[i].textContent !== label) zoneLines[i].textContent = label
      zoneLines[i].classList.toggle('deadly', risky)
    }
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    ctx.fillStyle = '#081526'
    ctx.fillRect(0, 0, w, h)
    ctx.save()
    ctx.beginPath()
    if (away) {
      for (const b of bands) ctx.rect(X(b.left), Z(b.top), (b.right - b.left) * scale, (b.bottom - b.top) * scale)
    } else ctx.rect(X(left), Z(top), extent * scale, extent * scale)
    ctx.clip()
    function dot(x, z, r, color) {
      ctx.beginPath()
      ctx.arc(X(x), Z(z), r, 0, 2 * Math.PI)
      ctx.fillStyle = color
      ctx.fill()
    }
    function text(label, x, z, color = '#fff0c7', size = 13) {
      ctx.font = 'bold ' + size + 'px Lato'
      ctx.textAlign = 'center'
      ctx.lineWidth = 3
      ctx.lineJoin = 'round'
      ctx.strokeStyle = '#0b1c2f'
      ctx.strokeText(label, X(x), Z(z))
      ctx.fillStyle = color
      ctx.fillText(label, X(x), Z(z))
    }
    ctx.save()
    ctx.translate(X(0), Z(0))
    ctx.scale(scale, scale)
    terrain(ctx, p.world)
    ctx.restore()
    if (away) {
      for (const site of [plelan.grotto, plelan.paimpont, plelan.tremelin, plelan.wolf]) {
        const { x, z } = site
        if (span < 450 && site !== plelan.grotto) continue
        dot(x, z, 3, '#ffe3a2')
        const label = site === plelan.grotto ? 'La Grotte' : site.name
        const shift = site === plelan.grotto || site === plelan.tremelin ? -10 : 18
        text(label, x, z + shift / scale, '#ffe3a2', 12)
      }
    }
    if (away && span >= 450) {
      const { name, x, z } = plelan.forges
      dot(x, z, 3, '#ffe3a2')
      text(name, x, z + 18 / scale, '#ffe3a2', 12)
      const lake = landscape.places.find((place) => place.name === 'Étang des Forges')
      if (lake) text(lake.name, lake.x, lake.z, '#b8efff', 11)
      if (span < 2800) text('Étang de Paimpont', -4944, -2944, '#b8efff', 11)
    }
    if (away && span < 450) {
      const labels = [p, plelan.grotto],
        seen = new Set()
      for (const road of landscape.roads) {
        if (!road.name || seen.has(road.name)) continue
        const { x, z } = road
        if (X(x) < 70 || X(x) > w - 70 || Z(z) < 20 || Z(z) > h - 20) continue
        if (labels.some((a) => Math.abs(a.x - x) * scale < 155 && Math.abs(a.z - z) * scale < 32)) continue
        seen.add(road.name)
        labels.push(road)
        text(road.name, x, z, '#fff6df', 11)
      }
      for (const place of landscape.places ?? []) {
        if (!place.name || seen.has(place.name)) continue
        const { x, z } = place
        if (X(x) < 70 || X(x) > w - 70 || Z(z) < 20 || Z(z) > h - 20) continue
        if (labels.some((a) => Math.abs(a.x - x) * scale < 155 && Math.abs(a.z - z) * scale < 32)) continue
        seen.add(place.name)
        labels.push(place)
        text(
          place.name,
          x,
          z,
          place.kind === 'hamlet' ? '#c5d0b0' : place.kind === 'water' ? '#8eb8c4' : '#d0c0a4',
          11,
        )
      }
    }
    if (!away) {
      ctx.fillStyle = '#347baf'
      ctx.beginPath()
      ctx.ellipse(X(119), Z(-31), 42 * scale, 28 * scale, 0, 0, Math.PI * 2)
      ctx.fill()
      for (const { x, z, radius } of world.ponds ?? []) {
        ctx.beginPath()
        ctx.arc(X(x), Z(z), radius * scale, 0, Math.PI * 2)
        ctx.fill()
      }
      for (let z = -38; z < 90; z++) ctx.fillRect(X(river(z) - 5), Z(z), 10 * scale, scale + 1)
      if (span < 375)
        trees.forEach(([x, z, r], i) => {
          if (X(x) < 0 || X(x) > w || Z(z) < 0 || Z(z) > h || all.get('f' + i)?.hp === 0) return
          dot(x, z, Math.max(0.9, r * 0.16 * scale), '#6abaa476')
        })
      ctx.strokeStyle = '#91c4ff'
      ctx.lineWidth = 1.5
      ctx.strokeRect(X(-cityRadius), Z(-cityRadius), 2 * cityRadius * scale, 2 * cityRadius * scale)
      ctx.fillStyle = '#c9996c'
      for (const [x, z] of world.houses) ctx.fillRect(X(x - 3.5), Z(z - 3.5), 7 * scale, 7 * scale)
      if (span >= 250 && span < 650) {
        for (const item of ['wheat', 'rye']) {
          const field = sites.find((s) => s.item === item)
          if (field) text('▲', field.x, field.z, '#ffd674', 11)
        }
      }
      if (span < 250) {
        for (const [i, s] of sites.entries())
          if (all.get('r' + i)?.hp !== 0) {
            const fish = s.item === 'fish' || s.item === 'lakefish'
            text(
              fish ? '≈' : s.tree ? '●' : '▲',
              s.x,
              s.z,
              fish ? '#abeaff' : s.tree ? '#69ffc5' : '#ffd674',
              fish ? 17 : 11,
            )
          }
        for (const e of all.values()) if (e.kind === 'guard') dot(e.x, e.z, 4, '#91c4ff')
        for (const npc of npcs)
          if (npc !== hall)
            text(npc.name.startsWith('Le ') ? npc.name : npc.name.split(' ')[0], npc.x, npc.z, '#ffecbe', 11)
        for (const e of all.values()) if (e.kind === 'mob' && e.hp && !e.boss) dot(e.x, e.z, 3, '#ff746d')
      }
      if (selectedZone && span < 500 && span >= 250 && selectedZone.ring.level !== 10) {
        const { x, z, ring } = selectedZone
        text(ring.name + ' · Niv. ' + ring.level, x, z + 25 / scale)
        text(ring.fauna.map((id) => monsters[id].name).join(' · '), x, z + 39 / scale, '#c7eeff', 11)
      }
      if ((!p.dungeon || span >= 250) && (span < 500 || mode === 1)) {
        for (const point of lairs) {
          const color = point.mega ? '#ff9878' : '#ffce67'
          const radius = point.mega && point.x === raid.x ? raid.radius : 7
          dot(point.x, point.z, Math.max(7, radius * scale), color + '28')
          ctx.strokeStyle = color
          ctx.stroke()
          text(point.mega ? '☠' : '★', point.x, point.z + 5 / scale, color, point.mega ? 20 : 16)
          if (span <= 120) {
            text(point.label, point.x, point.z - 16 / scale, color)
            text(point.lair, point.x, point.z + 25 / scale, '#fff0c7', 11)
          }
        }
      }
      if (span >= 500 && mode === 0) {
        for (const [i, ring] of zones.entries()) {
          const [x, z] = ring.center
          const title = i === 0 ? 'Fort-Givre' : i === 9 ? 'Soléclat' : ring.name
          const dy = i === 0 ? 10 : i === 9 ? -25 : 0
          if (h > 350 || span < 1000) text(title, x, z + (dy + 4) / scale, '#fff2cd', i === 9 ? 15 : 11)
          else {
            dot(x, z, 8, '#0b1c2f')
            text(ring.level, x, z + 4 / scale, '#fff2cd', 11)
            continue
          }
          text('Niv. ' + ring.level, x, z + (dy + 18) / scale, '#c6ebff', 10)
        }
      }
      if (!p.instance && (mode === 2 || span < 500))
        for (const [i, r] of relays.entries()) {
          const color = discovered().includes(i) ? '#79ffff' : '#eec577'
          text('✦', r.x, r.z + 5 / scale, color, 19)
          if (mode === 2 && span >= 500)
            text(places[r.place].short ?? places[r.place].name, r.x, r.z + 19 / scale, color, 11)
        }
      if (!p.instance && (mode === 3 || span < 125)) {
        for (const a of activities) {
          const state = activityState(a, records())
          if (mode === 3) {
            const label =
              (state.readyAt
                ? '✓ '
                : state.done.length
                  ? state.done.length + '/' + a.steps.length + ' · '
                  : '') + a.title
            const line = activityLines[a.index]
            if (line.textContent !== label) line.textContent = label
          }
          if (span >= 125) text(state.readyAt ? '✓' : '◆', a.center.x, a.center.z + 6 / scale, '#ffdb69', 16)
          else
            for (const step of availableSteps(a, state)) text('◆', step.x, step.z + 5 / scale, '#ffdb69', 17)
        }
      }
      if (span < 500) text('Soléclat', capital.x, capital.z + 45, '#ffe9ae', 14)
      if (p.dungeon && span < 250) {
        dot(raid.x, raid.z, raid.radius * scale, '#6291aa')
        dot(raid.x, raid.z, (raid.radius - 1) * scale, '#162439')
        for (const e of all.values()) if (e.kind === 'mob' && e.hp && !e.mega) dot(e.x, e.z, 3, '#ff746d')
        dot(raid.dungeon.exit.x, raid.dungeon.exit.z, 5, '#58ffd6')
        text('Sortie', raid.dungeon.exit.x, raid.dungeon.exit.z + 16 / scale, '#58ffd6', 12)
      }
      if (p.dungeon && !p.rift && span < 250) text('☠ Poulpocalypse', raid.x, raid.z, '#c7a6ff')
      if (!p.dungeon && span >= 175 && span < 650)
        for (const grove of expeditions.groves) text('♠ ' + grove.name, grove.x, grove.z, '#a8e8cf', 11)
      if (span >= 125 && span < 500)
        for (const loc of places)
          if (loc.kind !== 'city') text(loc.short ?? loc.name, loc.x, loc.z - 11 / scale, '#f8edd5', 12)
      if (span < 250) text('⌂', social.house.door.x, social.house.door.z, '#ffb4eb', 21)
      if (span < 95) text('Maisons de guilde', social.house.x, social.house.z + 3, '#ffcfef', 12)
      if (span < 250) text('◆', hall.x, hall.z, '#e6bdff', 20)
      if (span < 100) text('Hall', hall.x, hall.z + 12 / scale, '#f2d2ff', 12)
    }
    const pins = [p, ...(away ? [] : [hall]), { x: p.x + 24 / scale, z: p.z }]
    const labels = !away && span < 250 ? npcs : []
    party().forEach((a, i) => {
      let x = a.x,
        z = a.z
      // Prefer the true position. Offset crowded labels, retaining a leader line.
      for (let j = 0; j < 20; j++) {
        const crowded = pins.some((pin) => Math.hypot(pin.x - x, pin.z - z) * scale < 20)
        const onName = labels.some(
          (npc) => Math.abs(npc.x - x) * scale < 26 && Math.abs(npc.z - z) * scale < 16,
        )
        const onPlace =
          !away &&
          span >= 125 &&
          places.some((loc) => Math.abs(loc.x - x) * scale < 38 && Math.abs((loc.z - z) * scale - 15) < 16)
        if (!crowded && !onName && !onPlace) break
        const radius = (24 + Math.floor(j / 6) * 10) / scale
        const angle = j * 2.4 + Math.PI / 2
        x = a.x + Math.cos(angle) * radius
        z = a.z + Math.sin(angle) * radius
      }
      pins.push({ x, z })
      ctx.beginPath()
      ctx.moveTo(X(a.x), Z(a.z))
      ctx.lineTo(X(x), Z(z))
      ctx.strokeStyle = '#62f2ff'
      ctx.lineWidth = 1.5
      ctx.stroke()
      dot(x, z, 10, '#052133')
      text(i + 1, x, z + 5 / scale, '#62f2ff', 14)
    })
    const pet = [...all.values()].find((e) => e.kind === 'pet' && e.owner === p.id && e.hp)
    if (pet && span < 500) {
      dot(pet.x, pet.z, 5, '#3a1840')
      dot(pet.x, pet.z, 3, '#ff9ad5')
      if (span < 250) text(pet.name, pet.x, pet.z + 12 / scale, '#ffd0ee', 12)
    }
    if (waypoint && !p.instance) {
      ctx.beginPath()
      ctx.moveTo(X(p.x), Z(p.z))
      ctx.lineTo(X(waypoint.x), Z(waypoint.z))
      ctx.setLineDash([4, 5])
      ctx.strokeStyle = '#ffec87'
      ctx.lineWidth = 1.6
      ctx.stroke()
      ctx.setLineDash([])
      text('⚑', waypoint.x, waypoint.z, '#ffec87', 23)
    }
    dot(p.x, p.z, 7, '#102038')
    dot(p.x, p.z, 4, '#fff7c0')
    if (span < 500) text('Vous', p.x + 22 / scale, p.z + 5 / scale)
    ctx.restore()
    text('↑ N', center.x + (w / 2 - 24) / scale, center.z - (h / 2 - 21) / scale)
  }
  draw()
  if (!canvas.clientWidth || !canvas.clientHeight) requestAnimationFrame(draw)
  return draw
}
