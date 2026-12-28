import { previewRoom } from './preview.js'
import { model, animate, wearsGmCape } from './models.js'
import { button, element } from './ui.js'
import { itemImage } from './item-art.js'
import { stats } from './catalog.js'
import { items, rarity } from '../shared/items.js'
import { equipment, canWear, gearBonus } from '../shared/equipment.js'
import rewards from '../config/rewards.json' with { type: 'json' }

const outlines = {
  head: 'M9 35V24Q10 7 32 6Q54 7 55 24V35L43 51H37V29L49 25L32 20L15 25L27 29V51H21Z',
  chest: 'M20 6Q32 22 44 6L58 17L51 31L45 28V54H19V28L13 31L6 17Z',
  legs: 'M16 8H48L53 54H37L32 26L27 54H11ZM16 16H48',
  feet: 'M17 7H40V33L55 43V53H15L12 42L18 31ZM17 16H40M15 46H55',
  weapon: 'M15 41L45 9L56 7L54 19L23 49M10 34L31 55M17 48L8 57',
}
export function wardrobe(parent, renderer, player, profile, state, action) {
  const root = element(parent, 'div', '', 'wardrobe')
  const left = element(root, 'div', '', 'mannequin')
  const stage = element(left, 'div', '', 'fittingRoom')
  const canvas = element(stage, 'canvas')
  canvas.ariaLabel = 'Aperçu de ' + player.name + ' · Faites glisser pour tourner'
  const view = previewRoom(canvas, renderer, state)
  const rotate = element(stage, 'div', '', 'turnHero')
  button(rotate, '↶', () => view.rotate(-Math.PI / 4)).ariaLabel = 'Tourner à gauche'
  element(rotate, 'b', player.name)
  button(rotate, '↷', () => view.rotate(Math.PI / 4)).ariaLabel = 'Tourner à droite'
  const slots = [element(stage, 'div', '', 'worn'), element(stage, 'div', '', 'worn')]
  const total = element(left, 'div', '', 'outfitBonus')
  const right = element(root, 'div', '', 'wardrobeBag')
  const bar = element(right, 'div', '', 'gearFilter')
  const title = element(bar, 'b')
  const reset = button(bar, 'Tout', () => filter(null))
  const scroll = element(right, 'div', '', 'bagScroll')
  const cells = element(scroll, 'div', '', 'bagCells')
  const info = element(right, 'div', '', 'tryItem')
  const { gear, bag } = profile
  const wearable = Object.keys(bag)
    .filter((id) => items[id].slot && canWear(player.job, id) && gear[items[id].slot] !== id)
    .sort((a, b) => rarity(b) - rarity(a) || items[a].name.localeCompare(items[b].name, 'fr'))
  const buttons = new Map()
  function inspect(id, preview) {
    const slot = items[id]?.slot || state.slot
    const outfit = preview ? { ...gear, [slot]: id } : gear
    for (const [k, b] of buttons) b.setAttribute('aria-pressed', String(k === slot || k === id))
    // Inspect armour underneath the uniform when selecting a slot or trying a piece.
    const showCape = wearsGmCape(player) && !slot
    const data = {
      kind: 'player',
      race: player.race,
      job: player.job,
      color: player.color,
      gear: outfit,
      gm: player.gm,
      gmCape: showCape,
    }
    const hero = model(data, { showAura: false })
    animate(hero, data, 0.48, 1)
    view.display(hero, Math.max(2.1, hero.userData.height))
    total.replaceChildren()
    element(total, 'small', preview ? 'Bonus après échange' : 'Bonus de la tenue')
    element(total, 'b', stats(gearBonus(outfit)) || 'Aucun bonus équipé')
    info.replaceChildren()
    if (!id) {
      element(
        info,
        'b',
        slot ? equipment.slotNames[slot] + ' · Vide' : showCape ? 'Esprit du maître du jeu' : 'Votre tenue',
      )
      element(
        info,
        'p',
        wearable.length
          ? 'Choisissez une pièce à essayer ou un emplacement à modifier.'
          : 'Trouvez des pièces en combat ou rendez visite à Haldor.',
      )
      return
    }
    const spec = items[id]
    const line = element(info, 'div', '', 'itemHeading')
    itemImage(line, id)
    const text = element(line, 'div')
    element(text, 'b', spec.name)
    element(
      text,
      'small',
      (preview ? 'Essayage' : 'Équipé') + ' · ' + rewards.tiers[rarity(id)],
    ).style.color = rewards.colors[rarity(id)]
    element(info, 'p', stats(spec))
    if (preview) {
      if (gear[slot])
        element(
          info,
          'p',
          'Face à ' +
            items[gear[slot]].name +
            ' · ' +
            (stats(gearBonus(outfit), gearBonus(gear)) || 'Identique'),
          'changeStats',
        )
      const actions = element(info, 'div', '', 'gearActions')
      button(actions, 'Équiper', () => action('equip', { item: id }))
      button(actions, 'Annuler', () => inspect(gear[state.slot], false))
    } else button(info, 'Retirer', () => action('unequip', { slot }))
  }
  function filter(slot) {
    state.slot = slot
    reset.hidden = !slot
    const ids = wearable.filter((id) => !slot || items[id].slot === slot)
    title.textContent = (slot ? equipment.slotNames[slot] : 'Pièces compatibles') + ' · ' + ids.length
    for (const id of wearable) buttons.delete(id)
    cells.replaceChildren()
    scroll.scrollTop = 0
    cells.hidden = !ids.length
    scroll.querySelector('p')?.remove()
    if (!ids.length)
      element(
        scroll,
        'p',
        slot ? 'Aucune autre pièce pour cet emplacement.' : 'Aucune autre pièce compatible dans le sac.',
      )
    for (const id of ids) {
      const b = button(cells, '', () => inspect(id, true))
      b.className = 'bagSlot'
      b.dataset.item = id
      b.dataset.tier = rarity(id)
      b.style.setProperty('--quality', rewards.colors[rarity(id)])
      b.title = b.ariaLabel = 'Essayer · ' + items[id].name
      itemImage(b, id)
      if (bag[id] > 1) element(b, 'b', bag[id])
      b.ondblclick = () => action('equip', { item: id })
      buttons.set(id, b)
    }
    inspect(gear[slot], false)
  }
  for (const [index, slot] of equipment.slots.entries()) {
    const id = gear[slot]
    const b = button(slots[index < 2 ? 0 : 1], '', () => filter(state.slot === slot ? null : slot))
    b.dataset.slot = slot
    b.title = b.ariaLabel = equipment.slotNames[slot] + ' · ' + (id ? items[id].name : 'Vide')
    b.style.setProperty('--quality', id ? rewards.colors[rarity(id)] : '#506b81')
    const badge = element(b, 'span')
    if (id) itemImage(badge, id)
    else
      badge.innerHTML =
        '<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3" stroke-linejoin="round"><path d="' +
        outlines[slot] +
        '"/></svg>'
    element(b, 'small', equipment.slotNames[slot])
    buttons.set(slot, b)
  }
  filter(state.slot)
  return view.draw
}
