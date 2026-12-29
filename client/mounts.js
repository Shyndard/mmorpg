import { mounts, hasMount, quickMount } from '../shared/mounts.js'
import { icon } from './icons.js'
import quests from '../config/quests.json' with { type: 'json' }
import game from '../config/game.json' with { type: 'json' }
import { mountModel } from './riding.js'
import { previewRoom } from './preview.js'
import { element, button } from './ui.js'

const portraits = new Map()
function display(view, spec) {
  const height = { dragon: 3.2, wolf: 2.6, stag: 2.65 }[spec.id] ?? 2.32
  view.display(mountModel(spec.index), height, spec.id === 'dragon' ? 0.54 : 2.28 / height)
}

export function mountJournal(parent, renderer, player, profile, state, actions) {
  state.riding = player.mount
  state.gm = player.gm
  const available = mounts.filter((m) => hasMount(player, profile, m.index)).sort((a, b) => a.level - b.level)
  const root = element(parent, 'div', '', 'mountJournal')
  if (!available.length) {
    state.index = null
    root.classList.add('emptyCollection')
    element(root, 'div').innerHTML = icon('mount')
    element(root, 'h3', 'Aucune monture pour le moment')
    const level = Math.min(...mounts.filter((m) => !m.gm).map((m) => m.level))
    if (player.level < level) {
      element(root, 'p', 'Les premières quêtes de monture commencent au niveau ' + level + '.')
    } else {
      element(root, 'p', 'Terminez une suite de quêtes de monture pour obtenir votre première monture.')
      button(root, 'Voir les quêtes', actions.quests)
    }
    return
  }
  const quick = quickMount(player, profile)
  const list = element(root, 'div', '', 'mountList')
  element(list, 'b', 'Collection · ' + available.length)
  const detail = element(root, 'div', '', 'mountDetail')
  const stage = element(detail, 'div', '', 'fittingRoom')
  const canvas = element(stage, 'canvas')
  const view = previewRoom(canvas, renderer, state)
  const turn = element(stage, 'div', '', 'turnHero')
  button(turn, '↶', () => view.rotate(-Math.PI / 4)).ariaLabel = 'Tourner à gauche'
  const speed = element(turn, 'b')
  button(turn, '↷', () => view.rotate(Math.PI / 4)).ariaLabel = 'Tourner à droite'
  const info = element(detail, 'div', '', 'mountInfo')
  const entries = new Map()
  const pending = []
  function summon(spec) {
    actions.summon(player.mount === spec.index ? null : spec.index)
  }
  function select(spec) {
    state.index = spec.index
    for (const [m, entry] of entries) entry.setAttribute('aria-pressed', String(m === spec))
    stage.classList.toggle('winged', spec.id === 'dragon')
    display(view, spec)
    canvas.ariaLabel = spec.name + ' · Faites glisser pour tourner'
    speed.textContent =
      spec.speed.toLocaleString('fr') + ' m/s · +' + Math.round(100 * (spec.speed / game.speed - 1)) + ' %'
    info.replaceChildren()
    element(info, 'h3', spec.name)
    element(
      info,
      'p',
      spec.gm
        ? 'Monture terrestre réservée aux maîtres du jeu.'
        : 'Monture terrestre · Récompense de « ' + quests[spec.chain.at(-1)].name + ' ».',
    )
    const controls = element(info, 'div', '', 'mountActions')
    const pinned = profile.favoriteMount === spec.id
    button(controls, pinned ? '★ Retirer des favorites' : '☆ Définir comme favorite', () =>
      actions.favorite(pinned ? null : spec.index),
    ).setAttribute('aria-pressed', String(pinned))
    button(controls, player.mount === spec.index ? 'Descendre' : 'Invoquer', () => summon(spec)).className =
      'primary'
  }
  for (const spec of available) {
    const entry = button(list, '', () => select(spec))
    entries.set(spec, entry)
    entry.ondblclick = () => summon(spec)
    const img = element(entry, 'img')
    img.alt = ''
    if (portraits.has(spec)) img.src = portraits.get(spec)
    else pending.push([spec, img])
    const text = element(entry, 'div')
    element(text, 'b', spec.name)
    const status =
      profile.favoriteMount === spec.id ? '★ Favorite · R' : quick === spec ? 'Appel rapide · R' : 'Obtenue'
    element(text, 'small', status)
  }
  element(list, 'p', 'R · ' + quick.name + '\nEn extérieur, hors combat.')
  select(available.find((m) => m.index === (state.index ?? player.mount)) ?? quick)
  return () => {
    view.draw()
    if (!pending.length) return
    const thumb = document.createElement('canvas')
    const portrait = previewRoom(thumb, renderer, { angle: 0.91 })
    for (const [spec, img] of pending) {
      display(portrait, spec)
      portrait.draw(108)
      img.src = thumb.toDataURL()
      portraits.set(spec, img.src)
    }
    pending.length = 0
  }
}
