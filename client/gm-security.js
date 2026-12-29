import { element, button } from './ui.js'
import rules from '../config/moderation.json' with { type: 'json' }
import menu from '../config/gm-menu.json' with { type: 'json' }

const labels = {
  impossible: 'Action invalide ou interdite',
  harvestPatterns: 'Série de récoltes très précises',
  replays: 'Transaction répétée ou périmée',
  blockedReconnects: 'Reconnexion refusée',
  throttled: 'Quota dépassé',
  warn: 'Avertissement',
  kick: 'Exclusion de session',
  suspend: 'Suspension',
  ban: 'Bannissement',
  lift: 'Sanction levée',
  dismiss: 'Faux positif',
  observe: 'Observation invisible',
}
const reasons = {
  abuse: 'Abus de débit',
  automation: 'Automatisation',
  replay: 'Transactions irrégulières',
  conduct: 'Comportement',
  review: 'Examen du dossier',
}
const date = new Intl.DateTimeFormat('fr-FR', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
})
function score(parent, row, threshold) {
  const level =
    row.score >= rules.criticalScore ? 3 : row.score >= threshold ? 2 : row.score >= rules.watchScore ? 1 : 0
  element(
    parent,
    'b',
    row.score + '/' + threshold * 2 + ' · ' + ['Normal', 'Suivi', 'À examiner', 'Prioritaire'][level],
    'gmRisk risk' + level,
  )
}
function status(row) {
  if (row.block) return row.block.kind === 'ban' ? 'Banni' : 'Suspendu'
  return row.online ? 'En ligne' : 'Hors ligne'
}
function confirm(row, decision, label, send) {
  const box = element(document.getElementById('gm'), 'dialog', '', 'gmConfirm')
  box.setAttribute('aria-label', label)
  element(box, 'h3', label + ' · ' + row.name)
  element(
    box,
    'p',
    {
      ban: 'Tous les héros de ce compte seront bloqués jusqu’à la levée de la sanction.',
      suspend: 'Tous les héros de ce compte seront bloqués pendant ' + rules.suspensionHours + ' h.',
      lift: 'Le compte pourra se reconnecter immédiatement.',
      kick: 'La session sera fermée. Le joueur pourra revenir.',
      warn: 'Le joueur recevra un avertissement privé.',
      dismiss: 'Le score sera remis à zéro. L’historique sera conservé.',
    }[decision],
  )
  const select = element(box, 'select')
  select.ariaLabel = 'Motif'
  select.add(new Option('Choisir un motif…', ''))
  for (const [key, name] of Object.entries(reasons)) select.add(new Option(name, key))
  const actions = element(box, 'div', '', 'gmActions')
  button(actions, 'Annuler', () => box.close())
  const accept = button(
    actions,
    'Confirmer',
    () => {
      if (!select.value) return
      box.close()
      send(decision, select.value)
    },
    false,
  )
  accept.className = 'gmDanger'
  select.onchange = () => {
    accept.disabled = !select.value
  }
  box.onkeydown = (e) => e.stopPropagation()
  box.onclose = () => box.remove()
  box.showModal()
}
export function securityTab(body, state, search, inspect, navigate, app) {
  const wrap = element(body, 'div', '', 'gmSecurity')
  if (state.failed)
    element(wrap, 'p', 'Échec de sauvegarde. Les dernières décisions risquent d’être perdues.', 'risk3')
  else if (state.temporary) element(wrap, 'p', 'Mode sans sauvegarde · historique temporaire.', 'guide')
  if (state.rows) {
    const tools = element(wrap, 'div', '', 'gmTools')
    const input = element(tools, 'input')
    Object.assign(input, {
      type: 'search',
      id: 'gmSearch',
      placeholder: 'Rechercher un personnage',
      ariaLabel: 'Rechercher un personnage',
      value: search.query,
      maxLength: menu.queryLength,
    })
    input.oninput = () => {
      search.query = input.value
      search.page = 1
      inspect(menu.searchDelayMs)
    }
    element(tools, 'span', state.total + ' dossier' + (state.total === 1 ? '' : 's'))
    element(
      wrap,
      'p',
      'Score temporaire · Aucune sanction automatique. Les dossiers les plus urgents apparaissent en premier.',
      'guide',
    )
    if (!state.total) element(wrap, 'p', 'Aucun personnage trouvé.')
    for (const row of state.rows) {
      const line = button(wrap, '', () => navigate('security', row.id))
      line.className = 'gmCase'
      element(line, 'strong', row.name)
      score(line, row, state.threshold)
      element(line, 'span', labels[row.last] || 'Aucun signal')
      element(line, 'small', status(row))
    }
    if (state.pages > 1) {
      const nav = element(wrap, 'div', '', 'gmActions')
      const page = (n) => {
        search.page = n
        inspect()
      }
      button(nav, '‹ Précédent', () => page(state.page - 1), state.page > 1)
      element(nav, 'span', state.page + ' / ' + state.pages)
      button(nav, 'Suivant ›', () => page(state.page + 1), state.page < state.pages)
    }
    return
  }
  const row = state.detail
  const header = element(wrap, 'div', '', 'gmActions')
  button(header, '‹ Retour', () => navigate('security'))
  if (!row) return element(wrap, 'p', 'Ce dossier n’est plus disponible.')
  element(header, 'h3', row.name + ' · ' + status(row))
  score(header, row, state.threshold)
  if (row.block)
    element(
      wrap,
      'p',
      (row.block.until ? 'Suspension jusqu’au ' + date.format(row.block.until) : 'Bannissement actif') +
        ' · ' +
        row.block.actor +
        ' · ' +
        reasons[row.block.reason],
    )
  const send = (decision, reason) => app.gmAction({ action: 'moderate', id: row.id, decision, reason })
  if (!row.protected) {
    const actions = element(wrap, 'div', '', 'gmActions')
    const action = (key, label) => button(actions, label, () => confirm(row, key, label, send))
    if (row.online) {
      button(actions, 'Fiche du joueur', () => navigate('players', row.playerId))
      button(actions, 'Observer en invisible', () => send('observe', 'review'))
      action('warn', 'Avertir')
      action('kick', 'Exclure')
    }
    if (row.events.length) action('dismiss', 'Classer en faux positif')
    if (row.verified && !state.temporary && !state.failed) {
      if (row.block) action('lift', 'Lever la sanction')
      else {
        action('suspend', 'Suspendre ' + rules.suspensionHours + ' h')
        action('ban', 'Bannir').className = 'gmDanger'
      }
    } else if (!row.verified)
      element(wrap, 'p', 'Sans compte vérifié, les sanctions de compte sont indisponibles.', 'guide')
  } else element(wrap, 'p', 'Compte MJ protégé.', 'guide')
  element(wrap, 'h3', 'Historique · ' + rules.retentionDays + ' derniers jours')
  if (!row.events.length) element(wrap, 'p', 'Aucun événement récent.', 'guide')
  for (const e of row.events) {
    const line = element(wrap, 'div', '', 'gmIncident')
    element(line, 'time', date.format(e.at))
    element(line, 'span', labels[e.kind] + (e.count > 1 ? ' × ' + e.count : ''))
    if (e.actor) element(line, 'small', e.actor + ' · ' + reasons[e.reason])
  }
}
