const drawings = {
  mount: '<path fill-rule="evenodd" d="M8 6h13v9C9 42 21 49 32 49s23-7 11-34V6h13v10C69 52 47 60 32 60S-5 52 8 16Zm3 22h5v-5h-5zm37 0h5v-5h-5zM13 41h5v-5h-5zm33 0h5v-5h-5zM30 57h4v-5h-4z"/>',
  sun:'<circle cx="32" cy="32" r="13"/><path fill="none" stroke-width="5" d="M32 3v9m0 40v9M3 32h9m40 0h9M11 11l7 7m28 28 7 7M11 53l7-7m28-28 7-7"/>',
  heal:'<path d="M24 7h16v17h17v16H40v17H24V40H7V24h17Z"/>',
  hymn:'<path fill="none" stroke-width="4" d="M32 6v52M7 39q25 29 50 0M3 26q29 34 58 0"/><path d="m32 3 10 13-10 13-10-13z"/>',
  ward:'<path fill="none" stroke-width="4" d="M32 4 7 13v13q0 20 25 34 25-14 25-34V13zM32 15v27M20 28h24"/>',
  group:
    '<circle cx="32" cy="18" r="10"/><circle cx="10" cy="25" r="6"/><circle cx="54" cy="25" r="6"/><path d="M17 56V46a15 15 0 0 1 30 0v10ZM2 49V41q2-9 12-6l-3 14ZM62 49V41q-2-9-12-6l3 14Z"/>',
  guild:
    '<path fill="none" stroke-width="4" d="M8 7h48M13 8v38l19 13 19-13V8Z"/><path d="m32 14 4 12 10 5-10 4-4 12-4-12-10-4 10-5z"/>',
  map: '<path fill="none" stroke-width="4" d="m4 15 18-7 20 7 18-7v41l-18 7-20-7-18 7zM22 8v41m20-34v41"/>',
  scales:
    '<path fill="none" stroke-width="4" d="M32 6v50M8 16h48M16 57h32M15 16 4 38h22L15 16Zm34 0L38 38h22L49 16Z"/><path d="M4 38a11 10 0 0 0 22 0zm34 0a11 10 0 0 0 22 0z"/><circle cx="32" cy="14" r="6"/>',
  bag: '<path fill="none" stroke-width="4" d="M22 14V9q10-8 20 0v5M10 31v21q0 6 6 6h32q6 0 6-6V31M7 30V19q0-5 5-5h40q5 0 5 5v11l-25 9z"/><path d="M27 29h10v15H27z"/>',
  book: '<path fill="none" stroke-width="4" d="M32 17Q18 7 5 11v40q14-4 27 5 13-9 27-5V11q-13-4-27 6v39M12 22l13 3m-13 6 13 3m14-9 13-3m-13 12 13-3"/>',
  talent:
    '<path fill="none" stroke-width="4" d="M32 16v9H12v14m20-14h20v14"/><path d="m32 3 8 8-8 8-8-8zM12 36l9 9-9 9-9-9zm40 0 9 9-9 9-9-9z"/>',
  tree: '<path d="M32 3 14 26h10L9 40h13L6 52h22v9h8v-9h22L42 40h13L40 26h10z"/>',
  wheat:
    '<path fill="none" stroke-width="4" d="M32 60V20"/><path d="M32 3Q19 17 32 23 45 17 32 3ZM12 14q0 16 16 19Q28 19 12 14ZM52 14Q36 19 36 33q16-3 16-19ZM12 33q0 16 16 19Q28 38 12 33ZM52 33Q36 38 36 52q16-3 16-19Z"/>',
  wood: '<path fill="none" stroke-width="4" d="M4 35 40 6l20 12v12L24 59 4 47zm0 0 20 12 36-29M24 47v12M14 41l36-29"/>',
  crown: '<path d="M6 17 21 32 32 7 43 32 58 17 51 46H13zM14 51h36v5H14z"/>',
  potion:
    '<path d="M22 6h20v6H22zM20 33h24q18 23-12 24T20 33Z"/><path fill="none" stroke-width="4" d="M25 14v8C4 36 7 59 32 59S60 36 39 22v-8"/>',
  bread:
    '<path fill="none" stroke-width="5" d="M8 49Q0 26 20 19l17-6q21-5 21 19v4L15 52zM19 20l5 8M31 16l5 8M43 14l5 8"/>',
  fur: '<path d="M13 8 26 16h12L51 8l7 14-9 7v9l8 13-15 6-10-8-10 8-15-6 8-13v-9l-9-7z"/>',
  axe: '<path d="M10 56 41 6l5 4-29 50zM42 20l9-5 10 11-9 15-14-12zM30 16 17 6 6 20l17 6z"/>',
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
  fish: '<path fill-rule="evenodd" d="M17 32Q39 5 61 32Q39 59 17 32L3 46V18Zm26-4a4 4 0 1 0 8 0 4 4 0 1 0-8 0M25 21l4-10 12 6M25 43l4 10 12-6"/>',
  ice: '<path d="m7 57 12-29L53 5 43 40zM7 57l34-29L53 5M19 28h22l2 12"/>',
  flake:
    '<path stroke-width="4" d="M32 4v56M7 18l50 28M7 46l50-28M22 9l10 9 10-9M22 55l10-9 10 9M9 29l11-4-1-12m26 38-1-12 11-4M9 35l11 4-1 12m26-38-1 12 11 4" fill="none"/>',
  sprint: '<path d="M16 57Q31 39 26 18L60 6 47 20l-8 4 15-1-9 10-8 2 10 1-14 9zM3 19h14M5 31h12M9 43h5"/>',
  slash: '<path d="M5 55Q38 22 56 5L39 35zM19 57l34-32-12 20z"/>',
  menu: '<path stroke-width="5" d="M10 15h44M10 32h44M10 49h44"/>',
}
export const icons = [
  ['sword', 'charge', 'spin', 'crown'],
  ['fire', 'ice', 'flake', 'staff'],
  ['slash', 'knives', 'sprint', 'spin'],
  ['sun','heal','hymn','ward'],
]
export function icon(name) {
  return (
    '<svg aria-hidden="true" viewBox="0 0 64 64" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round" fill="currentColor">' +
    drawings[name] +
    '</svg>'
  )
}
