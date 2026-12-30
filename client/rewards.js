import { element, button, itemRow } from './ui.js'
import { items } from '../shared/items.js'
import monsters from '../config/monsters.json' with { type: 'json' }
import zones from '../config/zones.json' with { type: 'json' }

export function victory(message) {
  document.getElementById('victory')?.remove()
  const panel = element(document.getElementById('game'), 'section')
  panel.id = 'victory'
  panel.setAttribute('role', 'status')
  element(
    panel,
    'small',
    message.rift ? 'Puits conquis' : message.mega ? 'Méga-boss vaincu' : 'Mini-boss vaincu',
  )
  element(panel, 'h2', '✦ Victoire ✦')
  element(panel, 'strong', message.name)
  const list = element(panel, 'div')
  for (const [id, n] of Object.entries(message.loot)) itemRow(list, id, items[id].name + ' × ' + n)
  for (const pet of message.familiars || []) element(list, 'p', 'Nouveau familier · ' + pet)
  if (message.gold)
    element(panel, 'p', '+' + message.gold + ' or' + (message.xp ? '   ·   +' + message.xp + ' XP' : ''))
  button(panel, 'Continuer', () => panel.remove())
  setTimeout(() => panel.remove(), 16000)
}

export function huntingJournal(parent, profile) {
  const pool = monsters.map((m, i) => ({ ...m, i })).filter((m) => !m.summon)
  const count = pool.filter((m) => profile.hunt[m.i]).length
  element(parent, 'h3', 'Monstres chromatiques · ' + count + ' / ' + pool.length)
  element(
    parent,
    'p',
    'Repérez les étoiles en mouvement. Battez un spécimen pour inscrire votre record.',
    'guide',
  )
  const board = element(parent, 'div', '', 'huntBoard')
  for (const m of pool.sort((a, b) => a.level - b.level)) {
    const record = profile.hunt[m.i]
    const region =
      m.world === 'plelan' ? 'Plélan-le-Grand' : zones.find((z) => z.fauna.includes(m.i))?.name || 'Lac'
    const card = itemRow(
      board,
      m.loot,
      (record ? '✦ ' : '') + m.name,
      region + ' · ' + (record ? record.count + ' victoire(s) · Record niv. ' + record.best : 'À découvrir'),
    )
    card.classList.toggle('found', !!record)
  }
}
