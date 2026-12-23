// Original 64-unit inventory illustrations. Each SVG is a separate image, so
// its paint servers are local even when a stack also appears in the inspector.
import { items, rarity } from '../shared/items.js'
import fishing from '../config/fishing.json' with { type: 'json' }

const ink = '#100f1e',
  light = '#fff5ca',
  main = 'url(#enamel)',
  gold = 'url(#gold)',
  steel = 'url(#steel)'
const path = (d, fill = main, stroke = ink, width = 1.6) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}"/>`
const line = (d, color = light, width = 2) => path(d, 'none', color, width)
const facet = (d, color = light) => path(d, color, 'none')
const dot = (cx, cy, r, fill = main, stroke = ink) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`
const group = (transform, art) => `<g transform="${transform}">${art}</g>`
const repeat = (n, draw) => Array.from({ length: n }, (_, i) => draw(i)).join('')
const both = (art) => art + group('translate(64 0) scale(-1 1)', art)
const sparkle = (x, y, r = 7) =>
  group(
    `translate(${x} ${y}) scale(${r / 8})`,
    facet('M0 -9 1.5 -2 7 0 1.5 2 0 9 -1.5 2 -7 0 -1.5 -2Z', '#fff'),
  )
const jewel = (x, y, r, fill = main) =>
  group(
    `translate(${x} ${y}) scale(${r / 10})`,
    path('M0 -12 9 -2 7 6 0 12 -8 6 -10 -3Z', fill) +
      facet('M0 -10 0 1 -8 -3Z', '#fffd') +
      facet('M0 1 8 -2 0 10Z', '#17133988'),
  )
const grain = group(
  'rotate(28 32 32)',
  line('M30 58L32 10', '#e3a244', 4) +
    both(
      facet('M31 55Q10 51 9 31Q25 37 31 55', main) +
        repeat(3, (i) => group('translate(0 ' + 9 * i + ')', path('M31 26Q19 27 19 11Q31 14 31 26Z', gold))),
    ) +
    path('M32 17Q24 10 32 1Q40 10 32 17Z', gold),
)
const log =
  path('M7 39 34 9Q46 1 57 17L58 29 28 56Z') +
  line('M13 38 38 12M21 43 50 14', '#ffdd9888', 3) +
  line('M32 48 53 27M27 44 38 33', '#461b22', 2) +
  dot(19, 45, 13, gold) +
  dot(19, 45, 8, '#cd8147', '#8d451a') +
  line('M19 48q-7 -4 0 -7q5 0 3 6', '#81371c')
const tusk =
  path('M7 49Q32 37 36 7Q48 4 58 16Q49 50 7 53Z') +
  facet('M7 51Q36 41 43 11L51 14Q41 44 7 51', '#ffffff75') +
  path('M33 16Q45 13 54 25L58 15Q48 3 35 6Z', gold) +
  dot(45, 13, 3, main)
const crystal =
  path('M8 54 12 30 39 6 56 9 52 33 26 57Z') +
  facet('M9 53 23 30 54 10 33 37Z', '#fff8') +
  facet('M33 37 54 10 51 31 24 55Z', '#090b4077') +
  line('M12 32 23 30 32 37 25 54M23 30 39 8', '#fffe', 1.6) +
  sparkle(40, 13)
const ingot =
  path('M5 38 38 12 55 17 61 32 24 57 3 48Z') +
  facet('M6 38 39 13 54 18 21 43Z', '#ffffff70') +
  facet('M5 39 21 44 24 55 4 47Z', '#36153566') +
  line('M7 38 21 43 54 18M22 44 24 53') +
  line('M26 30 36 22', '#49204299', 3)
const stone =
  path('M5 38 16 15 36 8 53 21 58 44 39 56 15 53Z') +
  facet('M16 16 36 9 27 29 6 38Z', '#fff8') +
  facet('M28 29 52 21 57 44 38 54Z', '#0a112978') +
  line('M8 39 27 30 36 10M27 30 51 22M27 30 16 52', '#ffecd690') +
  jewel(40, 34, 8) +
  jewel(48, 41, 5)
const flask =
  path('M23 8H41L38 19V23Q57 32 50 49Q46 59 32 59T14 49Q7 32 26 23V19Z', steel) +
  path('M16 35Q23 31 33 35T48 35Q56 55 32 57Q8 55 16 35Z') +
  path('M25 14 23 5 41 5 39 14Z', '#b27940') +
  path('M21 13H43V20H21Z', gold) +
  line('M25 27Q16 32 18 40', '#fff', 3) +
  dot(23, 45, 3, '#fffa', 'none') +
  sparkle(40, 37)
const bowl =
  path('M7 28Q10 57 32 55Q54 57 57 28Z') +
  path('M6 28C6 13 58 13 58 28S6 43 6 28Z', gold) +
  path('M11 28C11 18 53 18 53 28S11 38 11 28Z', '#9b4322') +
  line('M17 42Q32 52 48 42', light, 2.4) +
  line('M23 18Q16 13 24 6M37 16Q43 10 37 4', '#ecffffbb', 2.4)
const leaf = path('M10 55Q2 20 53 5Q57 43 10 55Z') + line('M6 59 48 12M25 40 22 22M34 30 49 25', '#ffeaa3')
const illustrations = {
  ember: ['#ff5525', tusk + line('M25 43 37 30 36 38 47 26', '#fff39b') + sparkle(28, 38)],
  jade: ['#35e593', group('rotate(-27 32 32)', tusk) + jewel(41, 17, 7)],
  crystal: ['#52c3ff', group('translate(62 1) scale(-1 1)', tusk) + sparkle(33, 29)],
  tusk: ['#ecd5af', tusk],
  onyx: ['#9653b7', crystal + facet('M23 31 52 12 32 36 10 52', '#190e34')],
  shard: ['#62e7f0', crystal],
  copper: ['#ec7439', stone],
  ironore: ['#879ab8', stone + line('M16 42 21 36 23 40 33 36', '#d0f0ff')],
  copperbar: ['#df713b', ingot],
  ironbar: ['#92afbf', ingot + sparkle(49, 20)],
  alloy: ['#9f68f2', ingot + line('M30 38 32 44 46 35 44 29', '#78ffff') + sparkle(39, 16)],
  sunstone: [
    '#ff912a',
    repeat(10, (i) => group('rotate(' + 36 * i + ' 32 32)', path('M26 17 32 2 36 18Z', gold))) +
      dot(32, 32, 19) +
      jewel(32, 32, 12, gold),
  ],
  star: [
    '#a093ff',
    path('M32 3 41 21 61 25 45 39 48 59 32 49 13 58 18 38 3 23 23 21Z', gold) +
      jewel(32, 31, 16) +
      sparkle(27, 24),
  ],
  resin: [
    '#fd8829',
    path('M32 4Q55 27 52 42C46 68 12 60 12 40Q12 28 32 4Z') +
      line('M19 36 29 17', '#fff5a8', 4) +
      dot(37, 39, 7, gold) +
      dot(25, 46, 3, light),
  ],
  binding: [
    '#edbe64',
    repeat(4, (i) =>
      group(
        'translate(' + i * 3 + ' ' + -i * 3 + ')',
        path('M7 37Q8 19 29 17T43 40T7 37Z M16 35Q16 24 28 25T34 36T16 35Z'),
      ),
    ) + line('M21 21 30 30M10 34 18 39M38 42 54 53', '#894520', 4),
  ],
  coil: [
    '#60adff',
    path('M5 32 34 6 58 28 28 56Z', steel) +
      repeat(5, (i) => group('translate(' + i * 4 + ' ' + -i * 4 + ')', path('M9 34 16 30 35 48 28 53Z'))) +
      facet('M40 11 20 36 31 34 23 53 45 25 35 28Z', '#fff7a4'),
  ],
  varnish: ['#48d6ca', flask + jewel(32, 44, 7, gold)],
  ink: [
    '#9553ed',
    group('rotate(-16 32 32)', flask) +
      facet('M32 46Q39 5 60 4L58 18 47 19 53 22Z', '#a0bbe9') +
      line('M33 45 55 11', light),
  ],
  oil: ['#ffad17', group('rotate(14 32 32)', flask)],
  scale: [
    '#46dccc',
    repeat(3, (i) =>
      group(
        'rotate(' + (-33 + i * 33) + ' 32 50)',
        path('M31 58Q-2 17 32 6Q66 17 31 58Z') + line('M20 26Q32 14 43 26M22 33Q31 23 42 33'),
      ),
    ) + sparkle(39, 14),
  ],
  bait: [
    '#ff7194',
    line('M44 5V38C44 61 7 60 11 33L20 41', steel, 5) +
      dot(44, 9, 6, gold) +
      path('M23 42Q17 31 31 26T22 19Q11 19 15 10Q51 2 46 24Q44 32 35 33T32 43Z') +
      dot(20, 14, 2, ink),
  ],
  scrap: [
    '#98a4b9',
    path('M4 29 22 12 37 14 26 25 28 30 14 41Z') +
      path('M28 36 44 16 59 24 51 42 39 39 30 56 15 51Z') +
      line('M34 32 45 23 52 25M25 47 32 43'),
  ],
  wheat: ['#c88a25', grain],
  rye: ['#5481cd', grain.replaceAll(gold, main) + line('M33 19 38 5M41 23 50 9M24 13 22 3', '#ceeaff', 1.6)],
  bread: [
    '#e98b30',
    path('M5 36Q10 15 37 11Q56 9 59 30L55 41 20 55Q2 53 5 36Z') +
      facet('M7 44Q31 41 57 26L54 40 20 53 9 50Z', '#853316aa') +
      line('M13 27Q20 26 24 33M22 19Q32 19 35 27M35 14Q43 15 46 22', '#ffedac', 4) +
      line('M15 46 51 32', '#ffbb64'),
  ],
  tea: [
    '#6aceaa',
    line('M44 30Q64 23 55 39L45 44', gold, 5) +
      group('translate(2 2) scale(.86 1)', bowl) +
      group('translate(33 8) scale(.42)', leaf),
  ],
  pie: [
    '#ef9947',
    path('M4 32Q28 4 60 29L53 47Q31 60 11 47Z') +
      path('M4 31C6 8 58 6 60 30C57 47 7 49 4 31Z', gold) +
      path('M10 29C15 12 49 13 54 29C49 42 14 42 10 29Z', '#a73942') +
      both(line('M15 24 33 38M23 18 45 36M34 17 51 29', '#ffce7e', 3)),
  ],
  herb: [
    '#6cca39',
    group('translate(14 1) rotate(25 30 31) scale(.8)', leaf) +
      group('rotate(-36 25 42) scale(.8)', leaf) +
      leaf +
      dot(43, 38, 5, '#fc655f') +
      dot(35, 44, 5, '#ed4348'),
  ],
  chowder: [
    '#e67439',
    bowl + dot(26, 28, 5, light) + dot(40, 26, 4, '#7fcb54') + line('M30 32 38 29', '#ffcc57', 3),
  ],
  log: ['#a25a31', log],
  cedar: ['#bc4333', log + group('translate(27 11) scale(.65)', leaf.replaceAll(main, '#57b66d'))],
  plank: [
    '#d88135',
    path('M3 42 42 7 60 16 59 26 20 58 3 50Z') +
      facet('M3 42 42 8 59 16 20 50Z', '#ffca7c') +
      line('M13 42 44 15M21 45 40 29', '#98552e', 1.4),
  ],
  handle: [
    '#b15a30',
    path('M5 50 45 7 56 14 14 59Z') +
      line('M17 41 44 12', '#ffd59d', 3) +
      path('M35 14 45 4 59 14 49 25Z', steel) +
      line('M13 43 23 52M18 38 28 47', '#fff1ad', 4),
  ],
  frame: [
    '#b7692d',
    group(
      'rotate(-18 32 32)',
      path('M12 8H52V56H12Z M20 16H44V48H20Z') +
        line('M16 12 48 52', gold, 5) +
        dot(16, 12, 3, steel) +
        dot(48, 52, 3, steel),
    ),
  ],
  sled: [
    '#d24939',
    path('M7 32 39 14 57 26 25 46Z') +
      line('M8 31V39L24 51V43M55 27V36L25 52Q10 60 5 48M11 40 45 21', gold, 4) +
      line('M15 33 42 18M24 38 51 23'),
  ],
  totem: [
    '#159492',
    path('M21 8H43V49L52 58H11L21 48Z', '#ad5528') +
      both(path('M32 21 5 11 11 31 32 41Z') + path('M32 28 14 22 18 31 30 32Z', gold)) +
      jewel(32, 15, 10) +
      jewel(32, 36, 7, gold),
  ],
  rune: ['#5c88c2', stone + line('M24 47 33 14 41 28 23 30 43 45', '#88ffff', 3)],
  crown: [
    '#7bceff',
    path('M5 13 21 27 32 6 44 27 59 13 53 50Q32 57 11 50Z', gold) +
      path('M10 39Q32 45 54 39L53 48Q32 55 11 48Z') +
      jewel(32, 36, 9) +
      sparkle(11, 21),
  ],
  fur: [
    '#c39b77',
    path(
      'M15 10 22 14Q32 2 42 14L53 9 56 24 48 29 50 38 60 45 48 56 39 51 32 59 24 51 12 56 4 44 15 35 14 27 6 24Z',
    ) +
      facet('M19 19 29 25 32 11 39 24 48 18 42 36 47 45 37 40 32 50 25 39 17 45 23 33Z', '#fee8c7') +
      line('M23 27 28 32M37 31 41 25', '#a36641'),
  ],
  gear: [
    '#b77738',
    repeat(8, (i) => group('rotate(' + i * 45 + ' 32 32)', path('M26 18V4H38V18Z'))) +
      dot(32, 32, 22) +
      dot(32, 32, 13, gold) +
      dot(32, 32, 8, ink),
  ],
  pearl: [
    '#e8aeee',
    path('M32 55Q3 45 5 18L13 19 18 11 25 14 32 6 40 14 48 11 51 19 59 18Q60 43 32 55Z') +
      both(line('M32 51 17 19M32 52 10 24M31 50 27 17', '#ffebed')) +
      dot(32, 39, 13, steel) +
      sparkle(28, 34),
  ],
}

function fish(id) {
  const species = id === 'fish' ? 'frost' : id === 'lakefish' ? 'char' : id.slice(6)
  const hue = fishing.species[species]?.color || '#f67837'
  const depth = { eel: 0.53, ancient: 0.74, pike: 0.68, sunfish: 1.28, carp: 1.2, moon: 1.1 }[species] || 1
  const fins = path('M18 29 3 19 6 32 3 45 18 35M24 24 31 12 45 23M21 39 33 49 34 39Z', gold)
  const body =
    path('M12 32Q39 5 61 32Q39 57 12 32Z') +
    facet('M13 32Q41 44 59 32Q40 54 13 32', '#ffe6bc') +
    line('M43 23Q36 32 44 40', '#163455') +
    dot(50, 29, 3.8, light) +
    dot(51, 29, 2, ink) +
    path('M36 31 33 40 25 36Z', gold)
  const pattern =
    species === 'king'
      ? group('translate(36 -5) scale(.38)', illustrations.crown[1])
      : repeat(4, (i) =>
          line('M' + (21 + 5 * i) + ' ' + (29 - i) + 'l3 ' + (id === 'grill' ? 9 : 4), '#40214a99', 2.4),
        )
  return [
    hue,
    group(
      'rotate(-36 32 32) translate(0 ' + (32 - depth * 32) + ') scale(1 ' + depth + ')',
      fins + body + pattern,
    ),
  ]
}

const suits = {
  cloth: ['#a7a5df', '#e7e3ff'],
  hide: ['#b16438', '#f8c575'],
  mail: ['#889cae', '#e7f6ff'],
  silk: ['#7365e8', gold],
  stud: ['#a73835', gold],
  steel: ['#3b85bf', gold],
  deepsilk: ['#bc53f8', '#60ffff'],
  deepstud: ['#dd385f', '#ffca54'],
  deepsteel: ['#1576bc', '#77ffed'],
}
function armor(id, s) {
  const set = Object.keys(suits).find((key) => id.startsWith(key))
  const [hue, trim] = suits[set]
  const plate = s.armorClass === 'mail',
    robe = s.armorClass === 'cloth'
  let art
  if (s.slot === 'head') {
    art = plate
      ? path('M11 45V24Q13 7 32 7T53 24V45L41 56 32 49 23 56Z') +
        path('M14 24 32 29 50 24V32L39 35 37 48H27L25 35 14 32Z', ink) +
        path('M26 10 32 4 38 10 34 44 32 51 30 44Z', trim) +
        both(line('M14 21 28 25M18 36 19 47', trim, 2.4))
      : path('M6 48Q13 42 13 24Q14 11 34 4L46 11Q54 15 52 33L59 48 32 57Z') +
        path('M17 38Q21 23 32 19Q43 23 47 38L37 49H27Z', ink, trim, 3) +
        both(line('M11 46 26 52M21 28 32 18', trim, 2))
  } else if (s.slot === 'chest') {
    art =
      path('M9 15 23 8Q32 21 41 8L56 16 48 35 49 52 32 58 15 52 16 35Z') +
      both(
        path('M24 9 12 9 3 22 17 26Z', plate ? steel : main, trim, 2) +
          line('M17 28 32 36M17 45 32 49', trim, 2.5),
      ) +
      path('M20 8 32 22 44 8 32 30Z', trim) +
      jewel(32, 32, 6, trim)
  } else if (s.slot === 'legs') {
    art =
      path('M15 8H49L55 52 37 57 32 31 27 57 9 52Z') +
      both(path('M13 26 28 29 25 43 12 40Z', plate ? steel : main, trim) + line('M12 47 25 51', trim, 3)) +
      path('M14 9H50V18H14Z', trim) +
      jewel(32, 14, 6, main)
  } else {
    const boot =
      path('M21 9H43L38 35 43 46Q39 53 5 51Q2 41 13 38L22 32Z') +
      path('M18 7H45L42 18 20 20Z', trim) +
      line('M22 29 37 25M8 47H40', trim, 3) +
      dot(30, 26, 3, gold)
    art = group('translate(18 0)', boot) + group('translate(0 6)', boot)
  }
  if (set.startsWith('deep'))
    art += both(path('M15 31 3 10 16 18 21 6 22 25Z', gold) + jewel(15, 20, 5, trim))
  else if (robe) art += sparkle(14, 20)
  else if (!plate) art += both(dot(19, 22, 2.5, trim))
  return [hue, art]
}

const weapons = {
  anchor: '#38dcc9',
  siren: '#89e7ff',
  fangs: '#7fffd1',
  abyssbell: '#c67bfd',
  trophy0: '#ff9c32',
  trophy1: '#5ac5c7',
  trophy2: '#c45332',
  trophy3: '#94d893',
  frostbrand: '#46b7ff',
  astral: '#b078ff',
  eclipse: '#cf4edf',
  halo: '#fff06d',
  ironsword: '#a2acb8',
  ironaxe: '#aab9cc',
  oakwand: '#ce8844',
  oakstaff: '#92cb45',
  woodscepter: '#d5b482',
  irondagger: '#b4b8c2',
  ironmace: '#7690ad',
  steelblade: '#65c8ff',
  crystalwand: '#37c6ff',
  nightfang: '#6151e8',
  dawnscepter: '#fb9245',
}
function weapon(id, s) {
  const kind = s.weapon,
    rare = rarity(id) > 1
  const trim = rare ? gold : steel
  const blade = kind === 'sword' || kind === 'dagger'
  let art = path('M29 61V21H35V61Z', '#9b5738') + line('M32 58 32 26', '#f5c074', 1.8) + dot(32, 60, 4, trim)
  if (blade) {
    const edge =
      kind === 'dagger'
        ? 'M28 42 23 28 32 10 41 28 36 42Z'
        : id === 'trophy0'
          ? 'M26 41Q17 16 38 1Q30 19 38 41Z'
          : 'M26 42V12L32 1 38 12V42Z'
    art +=
      path(edge) +
      line('M32 36V13', light) +
      path('M15 33 32 41 49 33 45 44 32 46 19 44Z', trim) +
      jewel(32, 41, 5)
    if (['eclipse', 'fangs'].includes(id)) art = group('rotate(-59 32 32)', art) + art
  } else if (kind === 'axe') {
    art +=
      id === 'anchor'
        ? path(
            'M28 8H36V32L46 26 42 23 56 15 55 31 51 29 32 45 13 29 9 31 8 15 22 23 18 26 28 32Z',
            main,
            gold,
            2,
          ) +
          dot(32, 8, 7, gold) +
          dot(32, 8, 3, ink)
        : both(path('M32 13 15 3Q3 14 8 35L27 27Z')) + path('M27 8H37V29H27Z', gold)
  } else if (kind === 'mace') {
    art +=
      path('M15 31 19 9 32 2 45 9 49 31 32 37Z') +
      both(line('M22 30 25 12', trim, 4)) +
      jewel(32, 16, 8, trim) +
      line('M15 31H49', trim, 4)
  } else {
    art += line('M28 32H36M28 37H36', trim, 3)
    if (kind === 'scepter') art += dot(32, 17, 15, trim) + dot(32, 17, 10, ink)
    else if (kind === 'staff') art += path('M27 36Q5 15 29 3L47 8 46 24 37 24 38 13Q18 14 35 34Z', trim)
    else art += both(path('M32 32 14 13 19 28Z', trim))
    art += jewel(32, 16, kind === 'staff' ? 7 : 11) + sparkle(30, 10)
  }
  if (rare) art += both(path('M32 53 27 47 32 44Z', gold))
  return [weapons[id], group('rotate(41 32 32)', art)]
}

function artisan(spec) {
  const accents = repeat(spec.tier, (i) => sparkle(14 + i * 17, 10, 5))
  const art = {
    lumber:
      path('M9 22 33 12 55 21 55 48 32 58 9 47Z') +
      path('M9 22 32 33 55 21 55 29 32 40 9 29Z', gold) +
      line('M32 39V56', ink) +
      jewel(32, 38, 5, gold),
    mine: group(
      'rotate(28 32 32)',
      path('M17 15H45L58 29 44 53H20L6 29Z') +
        line('M7 29H57M17 15 24 29 30 53M45 15 40 29 34 52') +
        jewel(32, 29, 8, gold),
    ),
    farm:
      path('M7 31Q8 11 32 11T57 31L54 49Q32 61 10 49Z') +
      path('M8 32Q32 46 56 32L55 39Q32 54 9 39Z', gold) +
      line('M18 27 24 18M29 30 36 16M41 29 46 21'),
    fish:
      path('M7 31Q32 13 57 31L46 53H18Z') +
      path('M7 31Q32 43 57 31L56 38Q32 51 8 38Z', gold) +
      line('M22 23Q15 16 22 11M32 21Q26 14 33 8M43 23Q36 18 42 13'),
  }
  return [spec.hue, art[spec.art] + accents]
}

const urls = new Map()
export function itemArt(id) {
  if (urls.has(id)) return urls.get(id)
  const spec = items[id]
  const [color, art] =
    illustrations[id] ||
    (spec.art ? artisan(spec) : spec.weapon ? weapon(id, spec) : spec.slot ? armor(id, spec) : fish(id))
  const shine = rarity(id) >= 3 ? sparkle(12, 13, 5) + sparkle(51, 39, 4) : ''
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" stroke-linejoin="round" stroke-linecap="round" fill-rule="evenodd">
 <defs>
 <linearGradient id="enamel" x2=".28" y2="1"><stop stop-color="#fffadf"/><stop offset=".34" stop-color="${color}"/><stop offset=".65" stop-color="${color}"/><stop offset="1" stop-color="#211434"/></linearGradient>
 <linearGradient id="gold" x2=".35" y2="1"><stop stop-color="#fff8b7"/><stop offset=".48" stop-color="#ffb138"/><stop offset="1" stop-color="#a34214"/></linearGradient>
 <linearGradient id="steel" x2=".26" y2="1"><stop stop-color="white"/><stop offset=".43" stop-color="#aed8ee"/><stop offset="1" stop-color="#314068"/></linearGradient>
 </defs>${art}${shine}</svg>`
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  urls.set(id, url)
  return url
}

export function itemImage(parent, id) {
  const image = document.createElement('img')
  image.alt = ''
  image.draggable = false
  image.className = 'itemImage'
  image.src = itemArt(id)
  parent.append(image)
  return image
}
