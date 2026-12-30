import { drawActivity } from './activities.js'
import { raidLairId, bossLairId } from '../shared/geography.js'
import { mounts, quickMount } from '../shared/mounts.js'
import { itemImage } from './item-art.js'
import { icon, icons } from './icons.js'
import powers from '../config/gm-powers.json' with { type: 'json' }
import game from '../config/game.json' with { type: 'json' }
import { terrain, waypoint, mark } from './cartography.js'
import bosses from '../config/bosses.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import economy from '../config/economy.json' with { type: 'json' }
import { items } from '../shared/items.js'
import { unlocked, killXp, dangerGap } from '../shared/rules.js'
import { trees, zone, areaLevel, river, inTown, cityRadius } from '../shared/world.js'
import world from '../config/world.json' with { type: 'json' }
import classes from '../config/classes.json' with { type: 'json' }
import skills from '../config/skills.json' with { type: 'json' }
import limits from '../config/graphics-custom.json' with { type: 'json' }
import { presets } from './graphics.js'
export const $ = (id) => document.getElementById(id)
export function line(text, name, channel) {
  const item = document.createElement('div')
  if (name) {
    const n = document.createElement('b')
    n.textContent = (channel && channel !== 'Chat' ? '[' + channel + '] ' : '') + name + ' › '
    item.append(n)
  } else {
    item.className = 'system'
    const n = document.createElement('b')
    n.textContent = '[' + (channel || 'Système') + '] '
    item.append(n)
  }
  item.append(document.createTextNode(text))
  const feed = $('feed')
  feed.append(item)
  if (feed.children.length > 70) feed.firstChild.remove()
  feed.scrollTop = feed.scrollHeight
}
const timers = {}
export function toast(text, id = 'alert', duration = 1700) {
  if (id === 'notice') $(id).classList.toggle('zoneName', text === $('location').textContent)
  $(id).textContent = text
  clearTimeout(timers[id])
  timers[id] = setTimeout(() => ($(id).textContent = ''), duration)
}
function bar(el, x, max, text) {
  el.firstElementChild.style.width = (max ? (100 * x) / max : 100) + '%'
  el.lastElementChild.textContent = text || x + ' / ' + max
}
let useSkill, slotKey, consumeItem, mountButton
export function initHUD(p, use, consume, app) {
  $('feed').replaceChildren()
  line(
    p.world === 'plelan'
      ? 'Bienvenue à Plélan-le-Grand. Des présences hostiles rôdent dans les bois. /zone frostvale pour revenir.'
      : 'Bienvenue à Fort-Givre ! Contournez la fontaine puis suivez la route du nord pour trouver les marmottes.',
    undefined,
    'Système',
  )
  line('V pour tourner la vue · E pour interagir · J pour les quêtes · Tab pour cibler', undefined, 'Aide')
  line('H pour les montures · R pour monter · M pour les métiers · L pour les collections', undefined, 'Aide')
  if (p.world !== 'plelan')
    line('P pour le JcJ · Dans le périmètre bleu, la garde poursuit les agresseurs.', undefined, 'Aide')
  line(
    'G · Groupe   U · Guilde   C · Carte   K · Équipement   F · Familier   5 · Consommable',
    undefined,
    'Aide',
  )
  useSkill = use
  consumeItem = consume
  slotKey = null
  $('gmPowers').replaceChildren()
  $('gmPowers').hidden = true
  mountButton = document.createElement('button')
  mountButton.id = 'quickMount'
  mountButton.innerHTML = icon('mount') + '<b>R</b><span></span>'
  mountButton.onclick = () => {
    mountButton.blur()
    app.ride()
  }
  mountButton.oncontextmenu = (e) => {
    e.preventDefault()
    app.book('h')
  }
  $('pause').innerHTML = icon('menu')
  $('self')
    .querySelectorAll('.bar')[1]
    .style.setProperty('--bar', ['#d4523f', '#307ac6', '#d7ad31', '#3cb58a'][p.job])
}
function slots(p, learned, consumable) {
  const key = p.job + '|' + learned.join(',') + '|' + (consumable || '')
  if (slotKey === key) return
  slotKey = key
  $('slots').replaceChildren()
  skills[p.job].forEach((s, i) => {
    if (!unlocked(learned, i)) return
    const button = document.createElement('button')
    button.dataset.skill = i
    button.setAttribute('aria-label', s.name)
    button.style.setProperty(
      '--accent',
      [
        ['#ce572b', '#ee941f', '#388fd7'],
        ['#ed5535', '#4290d0', '#58d6f7'],
        ['#27806d', '#9f4381', '#2abb9e'],
        ['#edab44', '#39b58c', '#249ac2', '#d49a3c'],
      ][p.job][i] || '#bb7a22',
    )
    button.innerHTML =
      icon(icons[p.job][i]) +
      '<b>' +
      (i + 1) +
      '</b><em></em><span><strong>' +
      s.name +
      '</strong>' +
      s.description +
      '<br>' +
      s.cost +
      ' ' +
      classes[p.job].resource +
      ' · ' +
      s.range +
      ' m · ' +
      s.cd +
      ' s</span>'
    button.onclick = () => {
      useSkill(i)
      button.blur()
    }
    $('slots').append(button)
  })
  const food = document.createElement('button')
  food.dataset.skill = 'use'
  food.setAttribute('aria-label', 'Consommable')
  food.style.setProperty('--accent', '#c9843a')
  const spec = consumable && items[consumable]
  food.innerHTML =
    (spec ? '' : icon('bread')) +
    '<b>5</b><em></em><span><strong>' +
    (spec ? spec.name : 'Consommable') +
    '</strong>' +
    (spec ? 'Utiliser l’objet assigné depuis le sac.' : 'Assignez un aliment depuis le sac (I).') +
    '</span>'
  if (spec) itemImage(food, consumable)
  food.onclick = () => {
    consumeItem?.()
    food.blur()
  }
  $('slots').append(food, mountButton)
}
const gmCasts = [
  ['frost', 'Souffle de givre', '6', 'flake', '#5de9ff'],
  ['grace', 'Grâce du veilleur', '7', 'heal', '#7dffb0'],
  ['banish', 'Bannissement', '8', 'ice', '#9ad7ff'],
]
function gmPowers(app) {
  const powersBar = $('gmPowers')
  if (powersBar.childElementCount) return
  for (const [action, name, key, symbol, accent] of gmCasts) {
    const button = document.createElement('button')
    button.dataset.power = action
    button.setAttribute('aria-label', name)
    button.style.setProperty('--accent', accent)
    button.innerHTML =
      icon(symbol) +
      '<b>' +
      key +
      '</b><em></em><span><strong>' +
      name +
      '</strong>' +
      (action === 'frost'
        ? 'Gèle les créatures dans un rayon de ' + powers.frost.range + ' m.'
        : action === 'grace'
          ? 'Rend toute la vie et la ressource des héros dans un rayon de ' + powers.grace.range + ' m.'
          : 'Bannit la créature ciblée, ou celles dans un rayon de ' + powers.banish.radius + ' m.') +
      '</span>'
    button.onclick = () => {
      app.gmPower(action)
      button.blur()
    }
    powersBar.append(button)
  }
}
function skillReady(p, target, spec) {
  if (spec.area || spec.sprint) return true
  if (spec.restore && (!spec.damage || target?.kind !== 'mob')) return true
  if (!target?.hp || (target.kind !== 'mob' && p.auto !== target.id)) return false
  return Math.hypot(p.x - target.x, p.z - target.z) <= spec.range + 0.4
}
export function updateHUD(p, target, profile, allies = [], app) {
  if (!profile) return
  const powersBar = $('gmPowers')
  powersBar.hidden = !p.gm
  if (p.gm && app) {
    gmPowers(app)
    for (const button of powersBar.children) {
      const action = button.dataset.power
      const time = p.gmCd?.[action] || 0
      const ready = !!p.hp && !time
      button.classList.toggle('cooling', time > 0)
      button.style.setProperty('--remaining', (100 * time) / (powers[action].cd || 1) + '%')
      button.disabled = !ready
      button.classList.toggle('far', !ready)
      button.querySelector('em').textContent = time > 0 ? time.toFixed(1) : ''
    }
  }
  $('law').hidden = !p.wanted && !p.protected
  $('law').textContent = p.wanted ? 'Garde en alerte · ' + p.wanted + ' s' : 'Protection JcJ'
  $('level').textContent = p.level
  const bars = $('self').querySelectorAll('.bar')
  bar(bars[0], p.hp, p.maxHp)
  bar(bars[1], p.resource, p.maxResource)
  bar($('xp'), p.xp, p.nextXp, p.nextXp ? p.xp + ' / ' + p.nextXp + ' XP' : 'Niveau maximum')
  $('cast').hidden = !p.cast
  if (p.cast) {
    const s = skills[p.job][p.skill]
    if (s) bar($('cast'), s.cast - p.cast, s.cast, s.name)
  }
  slots(p, profile.learned, profile.consumable)
  for (const button of $('slots').children) {
    if (button === mountButton) {
      const choice = mounts[p.mount] ?? quickMount(p, profile)
      const label = p.mount != null ? 'Descendre' : choice ? 'Invoquer · ' + choice.name : 'Montures'
      if (button.ariaLabel !== label) {
        button.ariaLabel = label
        button.setAttribute('aria-pressed', String(p.mount != null))
        button.style.setProperty('--accent', choice?.cloth ?? '#536981')
        button.querySelector('span').textContent = label + ' · Clic droit pour ouvrir les montures (H)'
      }
      continue
    }
    if (button.dataset.skill === 'use') {
      const id = profile.consumable
      button.disabled = !id || !(profile.bag[id] > 0) || p.foodCooldown > 0
      button.classList.toggle('cooling', p.foodCooldown > 0)
      button.style.setProperty('--remaining', (100 * p.foodCooldown) / economy.foodDelay + '%')
      button.classList.toggle('far', button.disabled)
      button.querySelector('em').textContent =
        p.foodCooldown > 0 ? p.foodCooldown.toFixed(1) : id && profile.bag[id] ? profile.bag[id] : ''
      continue
    }
    const spec = skills[p.job][button.dataset.skill]
    const time = p.cd[button.dataset.skill]
    const ready = skillReady(p, target, spec) && p.resource >= spec.cost && !time && !p.cast
    button.classList.toggle('depleted', p.resource < spec.cost)
    button.classList.toggle('cooling', time > 0)
    button.style.setProperty('--remaining', (100 * time) / (spec.cd || 1) + '%')
    button.disabled = !ready
    button.classList.toggle('far', !ready)
    button.querySelector('em').textContent = time > 0 ? time.toFixed(1) : ''
  }
  $('target').hidden = !target
  if (target) {
    const enemy = target.kind === 'mob'
    const duel = target.kind === 'player' && p.auto === target.id
    const ally = (p.guild && p.guild === target.guild) || allies.some((a) => a.id === target.id)
    const guarded = p.world !== 'plelan' && (inTown(p.x, p.z) || inTown(target.x, target.z))
    const button = $('pvp')
    button.hidden = !!p.instance || target.kind !== 'player' || target === p || !target.hp || !!ally
    button.disabled = target.protected || Math.hypot(p.x - target.x, p.z - target.z) > game.targetDistance
    button.textContent = duel
      ? 'P · Cesser le JcJ'
      : target.protected
        ? 'Cible protégée'
        : guarded
          ? 'P · JcJ · Alerte la garde'
          : 'P · Attaquer en JcJ'
    $('target').querySelector('strong').textContent =
      (target.boss ? '♛ ' : '') +
      target.name +
      (enemy || target.kind === 'player' ? ' · ' + target.level : '')
    $('target').querySelector('.bar').hidden = ['node', 'npc', 'station', 'guard'].includes(target.kind)
    bar($('target').querySelector('.bar'), target.hp, target.maxHp)
    $('range').textContent =
      Math.round(Math.hypot(p.x - target.x, p.z - target.z)) +
      ' m' +
      (target.wave
        ? ' · Éloignez-vous !'
        : p.auto === target.id
          ? duel
            ? ' · Combat JcJ'
            : ' · Attaque auto'
          : enemy && p.nextXp
            ? ' · ' + killXp(p.level, target) + ' XP'
            : target.kind === 'node'
              ? ' · Récolter'
              : target.kind === 'station'
                ? ' · Atelier'
                : target.kind === 'npc'
                  ? ' · Parler'
                  : '')
  }
}
const ctx = $('map').getContext('2d')
function dot(x, z, r, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, z, r, 0, Math.PI * 2)
  ctx.fill()
}
function warnDanger(p) {
  const gap = areaLevel(p) - p.level
  const deadly = gap >= dangerGap
  $('danger').hidden = !deadly
  $('location').classList.toggle('deadly', deadly)
  if (deadly)
    $('danger').querySelector('span').textContent =
      'Cette zone a ' + gap + ' niveaux de plus que vous. C’est trop dangereux.'
}
export function map(p, entities, angle, hour, allies, lairs, records) {
  $('location').textContent =
    p.world === 'plelan'
      ? zone(p.x, p.z, p.world)
      : p.dungeon
        ? p.rift
          ? 'Puits oublié · Niv. ' + p.rift.level
          : raid.dungeon.arena + ' · Niv. ' + raid.dungeon.level
        : p.instance
          ? p.guild + (p.room == null ? ' · Maison' : ' · Chambre ' + (p.room + 1))
          : zone(p.x, p.z) + ' · Niv. ' + areaLevel(p)
  warnDanger(p)
  $('time').textContent = [Math.floor(hour), Math.floor((hour % 1) * 60)]
    .map((n) => ('0' + n).slice(-2))
    .join(' h ')
  ctx.fillStyle = '#9daeb7'
  ctx.fillRect(0, 0, 320, 320)
  ctx.save()
  ctx.translate(160, 160)
  ctx.scale(3.35, 3.35)
  ctx.translate(-p.x, -p.z)
  terrain(ctx, p.world)
  if (p.world !== 'plelan') {
    dot(0, 0, 6, '#ac9984')
    dot(0, 0, 2.4, '#2b7286')
    ctx.fillStyle = '#42768f'
    for (let z = -38; z < 90; z++) ctx.fillRect(river(z) - 5, z, 10, 1.1)
    ctx.beginPath()
    ctx.ellipse(119, -31, 42, 28, 0, 0, 7)
    ctx.fill()
    for (const { x, z, radius } of world.ponds ?? []) {
      ctx.beginPath()
      ctx.arc(x, z, radius, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#775d43'
    ctx.fillRect(70, -2, 12, 4)
    trees.forEach(([x, z, r], i) => {
      if (Math.abs(x - p.x) < 49 && Math.abs(z - p.z) < 49 && entities.get('f' + i)?.hp !== 0)
        dot(x, z, r * 0.2, '#345e60')
    })
    ctx.strokeStyle = '#33639e'
    ctx.lineWidth = 0.9
    ctx.strokeRect(-cityRadius, -cityRadius, 2 * cityRadius, 2 * cityRadius)
    ctx.fillStyle = '#5e4650'
    for (const [x, z] of world.houses) ctx.fillRect(x - 4, z - 3.5, 8, 7)
    dot(social.house.door.x, social.house.door.z, 2.4, '#352346')
    dot(social.house.door.x, social.house.door.z, 1.8, '#feb6ed')
    ctx.fillStyle = '#43495a'
    ctx.fillRect(-24, -262, 48, 64)
    ctx.fillStyle = '#84869d'
    ctx.fillRect(-4, -258, 8, 63)
    for (const [i, boss] of [...bosses.variants, raid].entries()) {
      if (boss.disabled || !lairs.includes(boss === raid ? raidLairId : bossLairId(i))) continue
      dot(boss.x, boss.z, 3.8, '#182130')
      dot(boss.x, boss.z, 2.7, boss === raid ? '#ff785f' : '#ffce67')
    }
    if (lairs.includes(raidLairId + 1)) dot(raid.dungeon.door.x, raid.dungeon.door.z, 2.5, '#be7fff')
    if (p.dungeon) {
      ctx.fillStyle = '#19213f'
      ctx.fillRect(p.x - 50, p.z - 50, 100, 100)
      dot(raid.x, raid.z, raid.radius, '#567596')
      dot(raid.x, raid.z, raid.radius - 1, '#243751')
      dot(raid.dungeon.exit.x, raid.dungeon.exit.z, 2.2, '#58ffd6')
    }
  }
  for (const e of entities.values())
    if (e !== p && e.hp && Math.abs(p.x - e.x) < 48 && Math.abs(p.z - e.z) < 48) {
      if (e.fir !== undefined) continue
      if (e.kind === 'node') {
        const trade = economy.fields[e.item].trade
        ctx.fillStyle = trade === 'fish' ? '#abeaff' : trade === 'farm' ? '#ffcd3c' : '#5cffaf'
        ctx.strokeStyle = '#21313a'
        ctx.lineWidth = 0.6
        ctx.beginPath()
        ctx.moveTo(e.x, e.z - 2.5)
        ctx.lineTo(e.x - 1.95, e.z + 1.6)
        ctx.lineTo(e.x + 1.95, e.z + 1.6)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        continue
      }
      if (e.kind === 'station') {
        dot(e.x, e.z, 1.8, '#ff9944')
        continue
      }
      if (e.kind === 'pet') {
        if (e.owner !== p.id) continue
        dot(e.x, e.z, 1.7, '#1c2c46')
        dot(e.x, e.z, 1.2, '#ff9ad5')
        continue
      }
      if (e.boss || e.mega) dot(e.x, e.z, 3.3, '#ffcb36')
      dot(e.x, e.z, 1.99, '#1c2c46')
      dot(
        e.x,
        e.z,
        1.47,
        e.kind === 'guard'
          ? '#82baff'
          : e.kind === 'mob' || e.wanted
            ? '#ff5743'
            : e.kind === 'npc'
              ? '#ffe383'
              : '#33ffda',
      )
    }
  drawActivity(p, records, ctx)
  ctx.restore()
  const pins = []
  if (waypoint && !p.instance) {
    const dx = waypoint.x - p.x,
      dz = waypoint.z - p.z,
      dist = Math.hypot(dx, dz)
    if (dist < 5) mark(null)
    else {
      const k = Math.min(3.35, 128 / dist)
      const x = 160 + dx * k,
        z = 160 + dz * k
      pins.push({ x, z })
      dot(x, z, 17, '#19263e')
      ctx.textAlign = 'center'
      ctx.font = 'bold 24px Lato'
      ctx.fillStyle = '#ffeb84'
      ctx.fillText('⚑', x, z + 8)
      const r = 96 / dist
      ctx.font = 'bold 19px Lato'
      ctx.lineWidth = 4
      ctx.strokeStyle = '#16253a'
      const label = Math.round(dist) + ' m'
      ctx.strokeText(label, 160 + dx * r, 167 + dz * r)
      ctx.fillText(label, 160 + dx * r, 167 + dz * r)
    }
  }
  for (const [i, a] of allies.entries()) {
    const dx = a.x - p.x,
      dz = a.z - p.z,
      dist = Math.hypot(dx, dz)
    const radius = Math.min(131, Math.max(34, dist * 3.35))
    let heading = Math.atan2(dz, dx),
      x,
      z
    for (let j = 0; j < 20; j++) {
      x = 160 + radius * Math.cos(heading)
      z = 160 + radius * Math.sin(heading)
      if (!pins.some((pin) => Math.hypot(x - pin.x, z - pin.z) < 31) && Math.hypot(x - 160, z - 26) > 32)
        break
      heading += 32 / radius
    }
    pins.push({ x, z })
    dot(x, z, 15, '#10233a')
    dot(x, z, 12, a.hp ? '#63f1ff' : '#b7b9cc')
    ctx.font = 'bold 20px Lato'
    ctx.textAlign = 'center'
    ctx.fillStyle = '#132038'
    ctx.fillText(i + 1, x, z + 7)
  }
  ctx.save()
  ctx.translate(160, 160)
  ctx.rotate(-angle + Math.PI)
  ctx.fillStyle = '#fff4bf'
  ctx.strokeStyle = '#142740'
  ctx.lineWidth = 4
  ctx.beginPath()
  ctx.moveTo(0, -21)
  ctx.lineTo(13, 15)
  ctx.lineTo(0, 10)
  ctx.lineTo(-13, 15)
  ctx.closePath()
  ctx.stroke()
  ctx.fill()
  ctx.restore()
  dot(160, 26, 18, '#182539')
  ctx.font = 'bold 22px Lato'
  ctx.textAlign = 'center'
  ctx.fillStyle = '#ffe1a0'
  ctx.fillText('N', 160, 34)
}
export function menu(mode, app) {
  $('overlay').hidden = !mode
  if (!mode) return
  const el = $('menu')
  el.classList.remove('gm')
  el.replaceChildren()
  el.scrollTop = 0
  const add = (tag, text) => {
    const a = document.createElement(tag)
    a.textContent = text
    el.append(a)
    return a
  }
  const button = (label, fn) => {
    const b = add('button', label)
    b.onclick = fn
    return b
  }
  const back = () => app.open('pause')
  if (mode === 'dead') {
    add('h2', 'Vous êtes tombé')
    add('p', 'Votre niveau et votre expérience sont conservés.')
    button(
      app.self.world === 'plelan' ? 'Revenir au centre de Plélan' : 'Revenir à Fort-Givre',
      app.revive,
    ).className = 'primary'
  } else if (mode === 'lost') {
    add('h2', 'Connexion perdue')
    add('p', 'La session multijoueur est terminée.')
    button('Retour', app.leave)
  } else if (mode === 'stairs') {
    const p = app.self
    const guild = app.guild
    const home = guild?.homes[p?.homeIndex ?? 0]
    add('h2', 'Escalier')
    if (p?.room != null) {
      add('p', 'Revenez au hall de la maison de guilde.')
      button('Retour au hall', () => app.visitRoom(null)).className = 'primary'
    } else {
      const rooms = (home?.rooms || [])
        .map((slot, index) => ({ slot, index }))
        .filter(({ slot }) => slot.mine)
      if (!rooms.length)
        add(
          'p',
          home?.rooms.length
            ? 'Aucune chambre ne vous est attribuée. Demandez au chef de guilde.'
            : 'Aucune chambre n’est encore disponible. Demandez au chef de guilde.',
        )
      else {
        add('p', 'Rejoignez votre chambre.')
        for (const { index } of rooms)
          button('Chambre ' + (index + 1), () => app.visitRoom(index)).className = 'primary'
      }
    }
    button('Fermer', () => app.open(''))
  } else if (mode === 'help') {
    add('h2', 'Commandes')
    for (const [title, lines] of [
      [
        'Déplacements et caméra',
        [
          'Z Q S D · Se déplacer',
          'Maj · Marcher  /  Espace · Sauter  /  Verr Num · Course automatique',
          ...(app.isGm ? ['No clip · Espace · Monter  /  Ctrl · Descendre'] : []),
          'V · Suivre la souris ou libérer le curseur',
          'Maintenir le clic gauche · Tourner la caméra',
          'Maintenir le clic droit · Orienter le héros',
          'Deux boutons · Avancer  /  Molette · Zoomer',
        ],
      ],
      [
        'Combat et interactions',
        [
          'Clic gauche · Sélectionner  /  Clic droit · Attaquer ou parler',
          'Tab · Monstre le plus proche  /  1 à 4 · Compétences  /  5 · Consommable',
          'P · Attaquer le joueur sélectionné. En ville, la garde intervient.',
          'E · Parler, ouvrir un atelier ou récolter',
          'Récolte · Touche affichée dans le jaune, Échap pour arrêter',
        ],
      ],
      [
        'Personnage et métiers',
        [
          'I · Inventaire  /  K · Équipement  /  T · Talents',
          'J · Quêtes  /  F · Familier',
          'H ou Maj + P · Montures  /  R · Invoquer ou descendre',
          'M · Métiers  /  L · Collections',
        ],
      ],
      [
        'Groupe, guilde et carte',
        [
          'G · Groupe  /  U · Guilde  /  C · Carte du monde',
          'Maison · E au portail, près d’un coffre, de l’escalier ou de la porte.',
          'Carte · Cliquez pour placer un repère. Suivez le drapeau sur la mini-carte.',
          'Voyage · Approchez un cristal pour le découvrir. E pour rejoindre un relais connu.',
          'Zones · Un bandeau prévient si le secteur dépasse votre niveau de plus de cinq niveaux.',
          'Entrée · Chat  /  /p · Groupe  /  /g · Guilde',
        ],
      ],
      [
        'Système',
        [
          'Plein écran · dès l’entrée dans le monde',
          'Échap · Fermer ou désélectionner',
          ...(app.isGm
            ? [
                'F4 · Maître du jeu  /  Stats du serveur  /  No clip dans l’onglet Monde',
                'F3 · Diagnostic',
                'Pouvoirs · 6 Souffle de givre  /  7 Grâce du veilleur  /  8 Bannissement',
              ]
            : []),
        ],
      ],
    ]) {
      const section = add('details', '')
      section.name = 'help'
      const heading = document.createElement('summary')
      heading.textContent = title
      section.append(heading)
      for (const text of lines) {
        const line = document.createElement('p')
        line.textContent = text
        section.append(line)
      }
    }
    button('Retour', back)
  } else if (mode === 'sound') {
    add('h2', 'Son')
    for (const [key, title] of [
      ['music', 'Musique'],
      ['effects', 'Effets sonores'],
    ]) {
      const label = add('label', '')
      const range = add('input', '')
      Object.assign(range, { type: 'range', min: 0, max: 100, value: app.sound.level(key), ariaLabel: title })
      range.id = 'sound-' + key
      label.htmlFor = range.id
      range.oninput = () => {
        app.sound.set(key, Number(range.value))
        label.textContent = title + ' · ' + range.value + ' %'
      }
      label.textContent = title + ' · ' + range.value + ' %'
      range.onchange = () => {
        if (key === 'effects') app.sound.preview()
      }
    }
    button('Retour', back)
  } else if (mode === 'settings') {
    add('h2', 'Graphismes')
    const group = (name, title, open) => {
      const section = add('details', '')
      section.name = name
      section.className = 'graphics'
      section.open = open
      const heading = document.createElement('summary')
      heading.textContent = title
      section.append(heading)
      return section
    }
    const place = (parent, tag, text) => {
      const node = document.createElement(tag)
      node.textContent = text
      parent.append(node)
      return node
    }
    const choice = (parent, label, fn) => {
      const option = place(parent, 'button', label)
      option.onclick = fn
      return option
    }
    const presetsGroup = group('presets', 'Présélections', true)
    // Keep the original URL indices while listing presets from lightest to heaviest.
    for (const [i, profile] of [...presets.entries()].sort((a, b) => a[1].ratio - b[1].ratio)) {
      const option = choice(presetsGroup, profile.name, () => {
        app.choosePreset(i)
        app.open('settings')
      })
      if (app.preset === i) option.className = 'primary'
    }
    const customGroup = group('custom', 'Personnalisé', app.preset === null)
    customGroup.ontoggle = () => {
      if (customGroup.open && app.preset !== null) {
        app.chooseCustom()
        app.open('settings')
      }
    }
    if (app.preset === null) {
      const profile = app.profile
      const shown = {
        ratio: Math.round(profile.ratio * 100) + ' %',
        far: profile.far + ' m',
        flakes: String(profile.flakes),
        lights: String(profile.lights),
        treeDetail: profile.treeDetail + ' m',
        treeSilhouette: profile.treeSilhouette + ' m',
      }
      for (const [key, label] of [
        ['ratio', 'Résolution'],
        ['far', 'Distance de vue'],
        ['flakes', 'Flocons de neige'],
        ['lights', 'Lumières locales'],
        ['treeDetail', 'Arbres détaillés'],
        ['treeSilhouette', 'Silhouettes d’arbres'],
      ]) {
        const row = place(customGroup, 'label', '')
        row.className = 'setting'
        const caption = document.createElement('span')
        const name = document.createElement('span')
        name.textContent = label
        const value = document.createElement('b')
        value.textContent = shown[key]
        caption.append(name, value)
        const input = document.createElement('input')
        Object.assign(input, {
          type: 'range',
          name: key,
          min: limits[key].min,
          max: limits[key].max,
          step: limits[key].step,
          value: profile[key],
        })
        input.oninput = () => {
          app.updateCustom({ [key]: Number(input.value) })
          const next = app.profile
          input.value = next[key]
          value.textContent =
            key === 'ratio'
              ? Math.round(next.ratio * 100) + ' %'
              : key === 'flakes' || key === 'lights'
                ? String(next[key])
                : next[key] + ' m'
          if (key === 'treeDetail' || key === 'treeSilhouette') {
            const other = key === 'treeDetail' ? 'treeSilhouette' : 'treeDetail'
            const sibling = el.querySelector('input[name="' + other + '"]')
            if (sibling) {
              sibling.value = next[other]
              sibling.parentElement.querySelector('b').textContent = next[other] + ' m'
            }
          }
        }
        row.append(caption, input)
      }
      const toggle = (key, label) => {
        const option = choice(customGroup, label + ' : ' + (profile[key] ? 'oui' : 'non'), () => {
          app.updateCustom({ [key]: !app.profile[key] })
          app.open('settings')
        })
        if (profile[key]) option.className = 'primary'
      }
      toggle('shadows', 'Ombres dynamiques')
      toggle('antialias', 'Anticrénelage')
      place(customGroup, 'p', 'L’anticrénelage s’applique au prochain chargement de la page.')
    }
    button('Retour', back)
  } else if (mode === 'confirm') {
    add('h2', 'Quitter le monde ?')
    add('p', 'Vous reviendrez à l’écran de votre héros.')
    button('Rester', back)
    button('Quitter la session', app.leave)
  } else {
    add('h2', 'Frostvale')
    button('Reprendre', () => app.open('')).className = 'primary'
    button('Son', () => app.open('sound'))
    button('Graphismes', () => app.open('settings'))
    button('Commandes', () => app.open('help'))
    button('Changer de héros', () => app.open('confirm'))
    add('p', 'Le monde multijoueur reste actif.')
  }
}
