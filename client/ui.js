import { itemImage } from './item-art.js'
import { icon } from './icons.js'
export function element(parent, tag, text = '', cls = '') {
  const el = document.createElement(tag)
  el.textContent = text
  el.className = cls
  parent.append(el)
  return el
}
export function button(parent, text, click, enabled = true) {
  const el = element(parent, 'button', text)
  el.disabled = !enabled
  el.onclick = click
  return el
}
export function symbol(el, key) {
  const badge = element(el, 'span', '', 'symbol')
  badge.innerHTML = icon(key)
}
export function row(parent, key, title, hint) {
  const box = element(parent, 'div', '', 'entry')
  if (key) symbol(box, key)
  const copy = element(box, 'div', '', 'copy')
  element(copy, 'b', title)
  if (hint) element(copy, 'p', hint)
  return box
}

export function itemRow(parent, id, title, hint) {
  const box = row(parent, id ? null : 'bag', title, hint)
  if (id) {
    const badge = element(box, 'span', '', 'symbol')
    itemImage(badge, id)
    box.prepend(badge)
  }
  return box
}
