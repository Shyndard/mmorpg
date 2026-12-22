const drawings = {
  sword:
    '<path d="M22 35 46 7l12-2-2 12-29 23z"/><path d="M54 9 25 37M23 39 10 53m-6 2 6-7 6 6-7 6z"/><path d="M11 27h7l19 19v7l-6-2-2-5-12-12-5-2z"/>',
  staff:
    '<path d="M8 57 37 26l4 4L12 61zM50 32c-14 3-24-9-18-22l2 9 8 8 11 1z"/><path d="M40 20 41 9 56 4l-3 15-8 5zM42 20 54 7M14 16h10m-5-5v10m23 24h12m-6-6v12"/>',
  knives:
    '<path d="m6 7 11 5 28 30-4 5L12 18zM32 51l20-20 1 6-16 16zM43 47l5-4 10 9-5 6zM58 7l-12 6-24 26 5 5 24-25zM11 32l20 20-6 1-15-15zM21 47l-5-5-10 10 5 6z"/>',
  dice: '<path fill="none" stroke-width="4" d="m32 4 25 14v29L32 60 7 47V18zM7 18l25 15 25-15M32 33v27"/><circle cx="32" cy="18" r="3"/><circle cx="16" cy="32" r="2"/><circle cx="24" cy="46" r="2"/><circle cx="44" cy="40" r="2"/>',
  rotate: '<path fill="none" stroke-width="4" d="M39 47C68 44 66 18 32 18S-4 43 23 47m-10-12 11 12-14 7"/>',
  charge: '<path d="M4 13h28l25 19-25 19H4l24-19zM9 29h10l-6 6H2z"/>',
  spin: '<path d="M4 21Q19-1 48 13L46 6l12 20-25-3 8-4Q20 9 4 21ZM60 43Q45 65 16 51L18 58 6 38l25 3-8 4Q44 55 60 43Z"/><circle cx="32" cy="32" r="5"/>',
  fire: '<path d="M18 22 17 34Q8 49 32 58 60 47 47 25l-2 9Q42 16 25 5q9 21 0 25zM31 55q-10-9 4-20-2 9 4 12z" fill-rule="evenodd"/>',
  ice: '<path d="m7 57 12-29L53 5 43 40zM7 57l34-29L53 5M19 28h22l2 12"/>',
  flake:
    '<path stroke-width="4" d="M32 4v56M7 18l50 28M7 46l50-28M22 9l10 9 10-9M22 55l10-9 10 9M9 29l11-4-1-12m26 38-1-12 11-4M9 35l11 4-1 12m26-38-1 12 11 4" fill="none"/>',
  sprint: '<path d="M16 57Q31 39 26 18L60 6 47 20l-8 4 15-1-9 10-8 2 10 1-14 9zM3 19h14M5 31h12M9 43h5"/>',
  slash: '<path d="M5 55Q38 22 56 5L39 35zM19 57l34-32-12 20z"/>',
  menu: '<path stroke-width="5" d="M10 15h44M10 32h44M10 49h44"/>',
}
export const icons = [
  ['sword', 'charge', 'spin'],
  ['fire', 'ice', 'flake'],
  ['slash', 'knives', 'sprint'],
]
export function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 64 64" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" fill="currentColor">' +
    drawings[name] +
    '</svg>'
  )
}
