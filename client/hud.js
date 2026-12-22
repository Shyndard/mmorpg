import { icon, icons } from './icons.js'
import { trees, zone, river } from '../shared/world.js'
import world from '../config/world.json' with { type: 'json' }
import classes from '../config/classes.json' with { type: 'json' }
import skills from '../config/skills.json' with { type: 'json' }
import graphics from '../config/graphics.json' with { type: 'json' }
export const $ = (id) => document.getElementById(id)
export function line(text, name) {
  const item = document.createElement('div')
  if (name) {
    const n = document.createElement('b')
    n.textContent = name + ' › '
    item.append(n)
  } else item.className = 'system'
  item.append(document.createTextNode(text))
  const feed = $('feed')
  feed.append(item)
  if (feed.children.length > 70) feed.firstChild.remove()
  feed.scrollTop = feed.scrollHeight
}
const timers = {}
export function toast(text, id = 'alert', duration = 1700) {
  $(id).textContent = text
  clearTimeout(timers[id])
  timers[id] = setTimeout(() => ($(id).textContent = ''), duration)
}
function bar(el, x, max, text) {
  el.firstElementChild.style.width = (max ? (100 * x) / max : 100) + '%'
  el.lastElementChild.textContent = text || x + ' / ' + max
}
export function initHUD(p, use) {
  $('player').textContent = p.name
  $('feed').replaceChildren()
  line(
    'Bienvenue à Fort-Givre ! Contournez la fontaine puis suivez la route du nord pour trouver les marmottes.',
  )
  line('Tab pour cibler · Clic droit pour attaquer · Échap pour l’aide')
  $('slots').replaceChildren()
  skills[p.job].forEach((s, i) => {
    const button = document.createElement('button')
    button.setAttribute('aria-label', s.name)
    button.style.setProperty(
      '--accent',
      [
        ['#ce572b', '#ee941f', '#388fd7'],
        ['#ed5535', '#4290d0', '#58d6f7'],
        ['#27806d', '#9f4381', '#2abb9e'],
      ][p.job][i],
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
      use(i)
      button.blur()
    }
    $('slots').append(button)
  })
  $('pause').innerHTML = icon('menu')
  $('self').querySelectorAll('.bar')[1].style.setProperty('--bar', ['#d4523f', '#307ac6', '#d7ad31'][p.job])
}
export function updateHUD(p, target) {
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
  $('slots')
    .querySelectorAll('em')
    .forEach((el, i) => (el.textContent = p.cd[i] > 0 ? p.cd[i].toFixed(1) : ''))
  $('target').hidden = !target
  if (target) {
    $('target').querySelector('strong').textContent = target.name + ' · ' + target.level
    bar($('target').querySelector('.bar'), target.hp, target.maxHp)
    $('range').textContent =
      Math.round(Math.hypot(p.x - target.x, p.z - target.z)) +
      ' m' +
      (p.auto === target.id ? ' · Attaque auto' : '')
  }
}
const ctx = $('map').getContext('2d')
function dot(x, z, r, color) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, z, r, 0, Math.PI * 2)
  ctx.fill()
}
export function map(p, entities, angle, hour) {
  $('location').textContent = zone(p.x, p.z)
  $('time').textContent = [Math.floor(hour), Math.floor((hour % 1) * 60)]
    .map((n) => ('0' + n).slice(-2))
    .join(' h ')
  ctx.fillStyle = '#9daeb7'
  ctx.fillRect(0, 0, 320, 320)
  ctx.save()
  ctx.translate(160, 160)
  ctx.scale(3.35, 3.35)
  ctx.translate(-p.x, -p.z)
  ctx.fillStyle = '#b59577'
  ctx.fillRect(-500, -2, 1000, 4)
  ctx.fillRect(-2, -500, 4, 1000)
  dot(0, 0, 6, '#ac9984')
  dot(0, 0, 2.4, '#2b7286')
  ctx.fillStyle = '#42768f'
  for (let z = -38; z < 90; z++) ctx.fillRect(river(z) - 5, z, 10, 1.1)
  ctx.beginPath()
  ctx.ellipse(119, -31, 42, 28, 0, 0, 7)
  ctx.fill()
  ctx.fillStyle = '#775d43'
  ctx.fillRect(70, -2, 12, 4)
  for (const [x, z, r] of trees)
    if (Math.abs(x - p.x) < 49 && Math.abs(z - p.z) < 49) dot(x, z, r * 0.2, '#345e60')
  ctx.fillStyle = '#5e4650'
  for (const [x, z] of world.houses) ctx.fillRect(x - 4, z - 3.5, 8, 7)
  ctx.fillStyle = '#43495a'
  ctx.fillRect(-24, -262, 48, 64)
  ctx.fillStyle = '#84869d'
  ctx.fillRect(-4, -258, 8, 63)
  for (const e of entities.values())
    if (e !== p && e.hp && Math.abs(p.x - e.x) < 48 && Math.abs(p.z - e.z) < 48) {
      dot(e.x, e.z, 1.99, '#1c2c46')
      dot(e.x, e.z, 1.47, e.kind === 'mob' ? '#ff5743' : e.kind === 'npc' ? '#ffe383' : '#33ffda')
    }
  ctx.restore()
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
  el.replaceChildren()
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
    button('Revenir à Fort-Givre', app.revive).className = 'primary'
  } else if (mode === 'lost') {
    add('h2', 'Connexion perdue')
    add('p', 'La session multijoueur est terminée.')
    button('Créer un héros', app.leave)
  } else if (mode === 'help') {
    add('h2', 'Commandes')
    for (const s of [
      'Z Q S D · Se déplacer',
      'Maj · Marcher  /  Espace · Sauter',
      'Verr Num · Course automatique',
      'Glisser à gauche · Tourner la caméra',
      'Glisser à droite · Orienter le héros',
      'Deux boutons · Avancer',
      'Molette · Zoomer',
      'Clic gauche · Sélectionner',
      'Clic droit · Attaquer ou parler',
      'Tab · Ennemi suivant  /  1 2 3 · Compétences',
      'Entrée · Chat  /  F3 · Diagnostic',
      'Échap · Fermer ou désélectionner',
    ])
      add('div', s).style.lineHeight = '1.8'
    button('Retour', back)
  } else if (mode === 'settings') {
    add('h2', 'Graphismes')
    graphics.forEach(
      ({ name }, i) =>
        (button(name, () => {
          app.quality = i
          app.open('settings')
        }).className = app.quality === i ? 'primary' : ''),
    )
    button('Retour', back)
  } else if (mode === 'confirm') {
    add('h2', 'Quitter le monde ?')
    add('p', 'Ce héros et sa progression seront perdus.')
    button('Rester', back)
    button('Quitter la session', app.leave)
  } else {
    add('h2', 'Frostvale')
    button('Reprendre', () => app.open('')).className = 'primary'
    button('Graphismes', () => app.open('settings'))
    button('Commandes', () => app.open('help'))
    button('Changer de héros', () => app.open('confirm'))
    add('p', 'Le monde multijoueur reste actif.')
  }
}
