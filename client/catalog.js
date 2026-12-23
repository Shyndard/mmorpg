import fishing from '../config/fishing.json' with { type: 'json' }
import rewards from '../config/rewards.json' with { type: 'json' }
import { items, rarity } from '../shared/items.js'
import { gearBonus } from '../shared/equipment.js'
import { element, button, row } from './ui.js'

const labels = {
  hp: 'PV',
  resource: 'ressource',
  damage: 'dégâts',
  armor: '% armure',
  crit: '% critique',
  heal: '% soins',
}
export function stats(spec, previous = {}) {
  return Object.entries(labels)
    .flatMap(([key, label]) => {
      const value = (spec[key] || 0) - (previous[key] || 0)
      if (!value) return []
      const number = Math.round(
        value *
          (key === 'crit' || key === 'armor' ? 100 : key === 'heal' ? 100 * rewards.healingPerPoint : 1),
      )
      return [(number > 0 ? '+' : '') + number + ' ' + label]
    })
    .join(' · ')
}

export function gearInfo(box, id, gear) {
  const spec = items[id],
    tier = rarity(id)
  const copy = box.querySelector('.copy')
  box.style.setProperty('--quality', rewards.colors[tier])
  element(copy, 'small', rewards.tiers[tier] + ' · ' + stats(spec), 'quality')
  const current = gear?.[spec.slot]
  if (current && current !== id) {
    const diff = stats(gearBonus({ ...gear, [spec.slot]: id }), gearBonus(gear))
    element(copy, 'p', 'Face à ' + items[current].name + ' · ' + (diff || 'Identique'))
  }
}

export function setsPanel(parent, gear) {
  for (const set of rewards.sets) {
    const count = set.pieces.filter((id) =>
      Object.values(gear).some((piece) => (items[piece]?.base || piece) === id),
    ).length
    const box = row(
      parent,
      'ward',
      set.name + ' · ' + count + '/4',
      set.pieces.map((id) => items[id].name).join(' · '),
    )
    for (const [n, bonus] of [
      [2, set.two],
      [4, set.four],
    ]) {
      const line = element(box.querySelector('.copy'), 'small', n + ' pièces · ' + stats(bonus))
      if (count < n) line.className = 'muted'
    }
  }
}

function fishArt(card, s, id) {
  const el = element(card, 'div', '', 'specimen')
  el.ariaHidden = 'true'
  const hue = s.color
  const depth =
    { eel: 6, bream: 19, carp: 18, moon: 16, minnow: 8, pike: 9, ancient: 11, sunfish: 20 }[id] || 13
  const y = 30 - depth
  const pattern = Array.from({ length: 6 }, (_, i) => {
    const x = 42 + i * 6
    if (['carp', 'pike', 'sunfish'].includes(id))
      return (
        '<path d="M' +
        x +
        ' ' +
        (y + 5 - (i % 2) * 2) +
        'l3 ' +
        (depth - 4) +
        '" stroke="#1b3653" opacity=".55" stroke-width="2.6"/>'
      )
    if (['minnow', 'eel', 'moon'].includes(id))
      return '<path d="M' + x + ' 29h5" stroke="white" opacity=".85" stroke-width="2"/>'
    return '<circle cx="' + x + '" cy="' + (28 - (i % 2) * 4) + '" r="1.5" fill="#172c49"/>'
  }).join('')
  const crest =
    id === 'king'
      ? '<path d="M70 18L65 5L75 11L81 3L85 13L96 9L90 21Z" fill="#ffd071" stroke="#713920"/>'
      : id === 'ancient'
        ? '<path d="M27 27L48 14L52 20L59 13L65 19L73 13L85 23" fill="#ffe2a1"/>'
        : ''
  el.innerHTML = `<svg viewBox="0 0 120 60">
    <path d="M37 29L10 ${y - 4}L16 30L10 ${64 - y}L38 32M46 ${y + 4}l21 -12 -3 13M44 34l9 ${depth} 13 -9" fill="${hue}"/>${crest}
    <path d="M28 30Q68 ${30 - depth * 2} 108 30Q74 ${30 + depth * 2} 28 30" fill="${hue}"/>
    <path d="M30 30Q75 ${30 + depth * 2} 108 30Q78 ${37 + depth * 0.2} 30 30" fill="#ffead0"/>
    <path d="M83 ${y + 3}q-11 ${depth} 0 ${depth * 1.6}M72 31l-13 9 2-9" stroke="#1b3653" fill="none" stroke-width="1.6"/>
    <circle cx="92" cy="28" r="4" fill="white"/><circle cx="93" cy="28" r="2.4" fill="#091a32"/>${pattern}</svg>`
}

export function fishJournal(content, profile, choose, action) {
  const { records, total, last, useBait } = profile.fishing
  const caught = Object.keys(records).length
  const view = choose('water', { fish: 'Rivière', lakefish: 'Lac', goals: 'Récompenses' })
  const banner = row(
    content,
    'fish',
    caught +
      ' / ' +
      Object.keys(fishing.species).length +
      ' espèces · ' +
      total +
      (total > 1 ? ' prises' : ' prise'),
    last
      ? 'Dernière prise · ' +
          fishing.species[last.id].name +
          ' · ' +
          last.cm +
          ' cm' +
          (last.trophy ? ' · Trophée' : '')
      : 'Cherchez les bancs ≈ près du pont à l’est.',
  )
  banner.classList.add('catchBanner')
  button(banner, (useBait ? 'Désactiver' : 'Activer') + ' les appâts · ' + (profile.bag.bait || 0), () =>
    action('bait', { on: !useBait }),
  )
  if (view === 'goals') {
    for (const m of fishing.milestones) {
      const box = row(
        content,
        'crown',
        m.count + ' espèces · ' + items[m.item].name + ' × ' + m.amount,
        caught >= m.count ? 'Reçu' : 'Encore ' + (m.count - caught) + ' à découvrir',
      )
      const progress = element(box.querySelector('.copy'), 'progress')
      progress.value = Math.min(caught, m.count)
      progress.max = m.count
    }
    element(
      content,
      'p',
      'Chaque trophée rapporte un appât. Une prise inhabituelle ou supérieure donne aussi un spécimen à vendre à Alma ou aux enchères.',
    )
    return
  }
  element(
    content,
    'p',
    view === 'lakefish' && !profile.skills.fish.includes(1)
      ? 'Débloquez Pêche au lac dans Métiers → Pêcheur → Talents dès 4 XP.'
      : 'Le jaune et les appâts favorisent les prises rares. Fabriquez les appâts au ponton ou achetez-les chez Alma. Un appât par prise réussie.',
    'guide',
  )
  const grid = element(content, 'div', '', 'collection')
  for (const [id, s] of Object.entries(fishing.species)) {
    if (s.site !== view) continue
    const record = records[id]
    const card = element(grid, 'article', '', record ? 'found' : 'missing')
    card.style.setProperty('--quality', rewards.colors[s.tier])
    const time = s.time === 'day' ? '6 h – 18 h' : s.time === 'night' ? '18 h – 6 h' : 'Toute heure'
    element(card, 'small', rewards.tiers[s.tier] + ' · ' + time, 'quality')
    fishArt(card, s, id)
    element(card, 'b', s.name)
    element(
      card,
      'p',
      record
        ? record.count + (record.count > 1 ? ' prises' : ' prise') + ' · Record ' + record.best + ' cm'
        : 'À découvrir · ' + s.min + '–' + s.max + ' cm',
    )
    element(
      card,
      'small',
      record?.trophies
        ? '★ ' + record.trophies + ' trophée(s)'
        : '☆ Dès ' + Math.ceil(s.max * fishing.trophyRatio) + ' cm',
    )
  }
}
