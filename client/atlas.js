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
export function atlas(parent, me, party, all, target) {
  const layout = element(parent, 'div', '', 'atlas')
  const canvas = element(layout, 'canvas')
  canvas.ariaLabel = 'Carte du monde · Faites glisser pour explorer et utilisez la molette pour zoomer.'
  const legend = element(layout, 'div', '', 'legend')
  const ctx = canvas.getContext('2d')
  const far = !me().dungeon && Math.hypot(me().x, me().z) > 200
  let center = target || (far ? { x: 0, z: 0 } : { x: me().x, z: me().z }),
    span = target ? 60 : me().dungeon ? 126 : far ? limit * 2 : 220,
    drag
  const clamp = (value) => Math.max(-limit, Math.min(limit, value))
  function focus(point, range) {
    center = { x: point.x, z: point.z }
    span = range
    draw()
  }
  const controls = element(legend, 'div', '', 'zoom')
  button(controls, '−', () => focus(center, Math.min(2 * limit, span * 1.5)))
  button(controls, 'Monde', () => focus({ x: 0, z: 0 }, 2 * limit))
  button(controls, '+', () => focus(center, Math.max(58, span / 1.5)))
  button(legend, 'Ma position', () => focus(me(), 120))
  button(legend, 'Hall des aventuriers', () => focus(hall, 65))
  button(legend, 'Maisons de guilde', () => focus(social.house.door, 60))
  const status = element(legend, 'p')
  const tabs = element(legend, 'div', '', 'atlasTabs')
  const zonesPanel = element(legend, 'div', '', 'atlasList')
  const lairsPanel = element(legend, 'div', '', 'atlasList')
  const details = element(legend, 'div', '', 'atlasDetails')
  let selectedZone
  const switchTab = (lairs) => {
    zonesPanel.hidden = lairs
    lairsPanel.hidden = !lairs
    zonesTab.setAttribute('aria-pressed', String(!lairs))
    lairsTab.setAttribute('aria-pressed', String(lairs))
    selectedZone = null
    details.textContent = ''
  }
  const zonesTab = button(tabs, 'Zones', () => switchTab(false))
  const lairsTab = button(tabs, 'Repaires', () => switchTab(true))
  switchTab(false)
  const lairs = [
    { ...raid, label: raid.name.split(',')[0], lair: raid.arena, mega: true },
    {
      ...raid.dungeon.door,
      label: raid.dungeon.name.split(',')[0],
      lair: raid.dungeon.arena,
      mega: true,
      level: raid.dungeon.level,
    },
    ...bosses.variants.map((b, i) => ({
      ...b,
      label: b.name,
      level: Math.max(monsters[i].level, areaLevel(b)),
    })),
  ]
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
    const radius = (ring.from + (zones[i + 1]?.from ?? limit)) * 0.5
    const line = button(zonesPanel, '', () => {
      const a = Math.hypot(me().x, me().z) > 32 ? Math.atan2(me().z, me().x) : 0.79
      const r = Math.max(50, radius)
      selectedZone = { x: r * Math.cos(a), z: r * Math.sin(a), ring }
      focus(selectedZone, 126)
      details.textContent = ring.fauna.map((id) => monsters[id].name).join(' · ')
    })
    line.className = 'zoneLine'
    line.style.setProperty('--color', ring.color)
    line.title =
      'À partir de ' +
      ring.from +
      ' m de Fort-Givre · ' +
      ring.fauna.map((id) => monsters[id].name).join(' · ')
    return line
  })
  const key = element(legend, 'div', '', 'atlasKey')
  for (const [glyph, name, color] of [
    ['◆', 'Hall', '#e6bdff'],
    ['⌂', 'Maisons', '#ffb4eb'],
    ['☠', 'Méga-boss', '#ff997c'],
    ['★', 'Mini-boss', '#ffbe56'],
    ['▲', 'Récolte', '#ffd674'],
    ['≈', 'Pêche', '#abeaff'],
    ['□', 'Zone gardée', '#91c4ff'],
  ]) {
    const entry = element(key, 'span')
    element(entry, 'b', glyph).style.color = color
    entry.append(name)
  }
  element(legend, 'small', 'Glissez la carte pour explorer. Molette pour zoomer.')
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
        x: clamp(drag.origin.x - (e.clientX - drag.x) * ratio),
        z: clamp(drag.origin.z - (e.clientY - drag.y) * ratio),
      },
      span,
    )
  }
  canvas.onlostpointercapture = () => (drag = null)
  canvas.onwheel = (e) => {
    e.preventDefault()
    focus(center, Math.max(58, Math.min(limit * 2, span * Math.exp(e.deltaY * 0.0015))))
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
    const here = p.dungeon
      ? { name: raid.dungeon.arena, level: raid.dungeon.level }
      : Math.hypot(p.x - raid.x, p.z - raid.z) <= raid.radius
        ? { name: raid.arena, level: raid.level }
        : zones[dangerTier(p.x, p.z)]
    const deadly = areaLevel(p) - p.level >= dangerGap
    status.textContent =
      here.name + ' · ' + Math.round(p.x) + ', ' + Math.round(p.z) + (deadly ? ' · Trop dangereux' : '')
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
    ctx.rect(X(-limit), Z(-limit), 2 * limit * scale, 2 * limit * scale)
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
    ctx.lineWidth = 1
    for (let i = zones.length - 1; i >= 0; i--) {
      dot(0, 0, (zones[i + 1]?.from ?? 2 * limit) * scale, zones[i].color)
      ctx.strokeStyle = '#fff4c488'
      ctx.stroke()
    }
    ctx.fillStyle = '#051a32a0'
    ctx.fillRect(0, 0, w, h)
    ctx.fillStyle = '#347baf'
    ctx.beginPath()
    ctx.ellipse(X(119), Z(-31), 42 * scale, 28 * scale, 0, 0, Math.PI * 2)
    ctx.fill()
    for (let z = -38; z < 90; z++) ctx.fillRect(X(river(z) - 5), Z(z), 10 * scale, scale + 1)
    ctx.fillStyle = '#d9b37c'
    ctx.fillRect(X(-limit), Z(-1), 2 * limit * scale, Math.max(1, 2 * scale))
    ctx.fillRect(X(-1), Z(-limit), Math.max(1, 2 * scale), 2 * limit * scale)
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
    if (selectedZone && span < 200) {
      const { x, z, ring } = selectedZone
      text(ring.name + ' · Niv. ' + ring.level, x, z - 8 / scale)
      text(ring.fauna.map((id) => monsters[id].name).join(' · '), x, z + 10 / scale, '#c7eeff', 11)
    }
    if (!p.dungeon || span >= 250) {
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
    if (span >= 500 && h > 330) {
      for (const [i, ring] of zones.entries()) {
        if (i < 1) continue
        const r = (ring.from + (zones[i + 1]?.from ?? limit)) * 0.5
        const a = i % 2 ? 0.81 : 2.24
        dot(r * Math.cos(a), r * Math.sin(a), 8, '#0b1c2f')
        text(String(ring.level), r * Math.cos(a), r * Math.sin(a) + 4 / scale, ring.color, 11)
      }
    }
    if (p.dungeon && span < 250) {
      dot(raid.x, raid.z, raid.radius * scale, '#6291aa')
      dot(raid.x, raid.z, (raid.radius - 1) * scale, '#162439')
      for (const e of all.values()) if (e.kind === 'mob' && e.hp && !e.mega) dot(e.x, e.z, 3, '#ff746d')
      dot(raid.dungeon.exit.x, raid.dungeon.exit.z, 5, '#58ffd6')
      text('Sortie', raid.dungeon.exit.x, raid.dungeon.exit.z + 16 / scale, '#58ffd6', 12)
    }
    if (p.dungeon && span < 250) text('☠ Poulpocalypse', raid.x, raid.z, '#c7a6ff')
    if (span >= 125 && span < 500)
      for (const loc of places) text(loc.short ?? loc.name, loc.x, loc.z - 11 / scale, '#f8edd5', 12)
    text('⌂', social.house.door.x, social.house.door.z, '#ffb4eb', 21)
    if (span < 95) text('Maisons de guilde', social.house.x, social.house.z + 3, '#ffcfef', 12)
    text('◆', hall.x, hall.z, '#e6bdff', 20)
    if (span < 100) text('Hall', hall.x, hall.z + 12 / scale, '#f2d2ff', 12)
    const pins = [p, hall, { x: p.x + 24 / scale, z: p.z }]
    const labels = span < 250 ? npcs : []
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
    if (pet) {
      dot(pet.x, pet.z, 5, '#3a1840')
      dot(pet.x, pet.z, 3, '#ff9ad5')
      if (span < 250) text(pet.name, pet.x, pet.z + 12 / scale, '#ffd0ee', 12)
    }
    dot(p.x, p.z, 7, '#102038')
    dot(p.x, p.z, 4, '#fff7c0')
    text('Vous', p.x + 22 / scale, p.z + 5 / scale)
    ctx.restore()
    text('↑ N', center.x + (w / 2 - 24) / scale, center.z - (h / 2 - 21) / scale)
  }
  draw()
  if (!canvas.clientWidth || !canvas.clientHeight) requestAnimationFrame(draw)
  return draw
}
