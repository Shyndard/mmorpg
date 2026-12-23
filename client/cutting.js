import { grade } from '../shared/harvest.js'
import { $ } from './hud.js'
import { icon } from './icons.js'
import economy from '../config/economy.json' with { type: 'json' }
import rules from '../config/woodcutting.json' with { type: 'json' }

const percent = (f) => 100 * f + '%'
const success = (result) => result === 'hit' || result === 'perfect'
const messages = {
  hit: 'Bien joué !',
  perfect: 'Jaune · Parfait !',
  early: 'Trop tôt…',
  late: 'Trop tard…',
  miss: 'Raté…',
}

export function cutting(send, controls, entities) {
  let cut,
    farming = false,
    fishing = false,
    submitted = false,
    received = 0,
    latency = 0,
    frame = 0
  const panel = $('cutting'),
    button = $('strike'),
    track = $('rhythm')
  for (let i = 0; i < rules.rounds; i++) $('beats').append(document.createElement('i'))
  track.style.setProperty('--perfect', percent(rules.perfect / rules.window))
  function strike() {
    if (!cut || cut.round < 0 || submitted || cut.results[cut.round]) return
    submitted = true
    button.disabled = true
    send({ op: 'chop', id: cut.id, round: cut.round })
  }
  function cancel() {
    if (cut) send({ op: 'cancelCut', id: cut.id })
  }
  button.onclick = strike
  $('stopCut').onclick = cancel
  // Keep the gauge independent of WebGL render throttling. Anchor to every server tick.
  function animate(now) {
    const time = cut.elapsed + Math.max(0, now - received) / 1000 + latency
    const t = Math.min(1, time / rules.sweep)
    track.style.setProperty('--width', percent((2 * rules.window * cut.precision) / rules.sweep))
    const x = cut.round % 2 ? 1 - t : t
    const left = Math.max(0, (rules.rounds - cut.round - t) * rules.sweep)
    const timer = cut.round < 0 ? '' : left.toFixed(1).replace('.', ',') + ' s'
    if ($('cutTime').textContent !== timer) $('cutTime').textContent = timer
    $('needle').style.left = percent(x)
    const delta = Math.abs(time - cut.center)
    track.classList.toggle('onBeat', delta <= rules.window * cut.precision && !button.disabled)
    track.classList.toggle('bullseye', delta <= rules.perfect * cut.precision && !button.disabled)
    frame = requestAnimationFrame(animate)
  }
  function clear() {
    cancelAnimationFrame(frame)
    panel.hidden = true
    $('game').classList.remove('cutting')
    controls.cutView = false
    controls.holdView = 0
    cut = null
  }
  function sync(state, ping, player) {
    if (state === undefined) return
    if (!state) {
      const felled = cut && entities.get(cut.target)?.hp === 0
      clear()
      if (felled) controls.holdView = rules.fall
      return
    }
    const first = cut?.id !== state.id,
      next = first || state.round !== cut.round
    const changed = next || cut.results.length !== state.results.length
    cut = state
    received = performance.now()
    latency = Math.min(0.16, ping / 1000)
    if (first) {
      const node = entities.get(cut.target)
      const yaw = player.yaw
      fishing = economy.fields[node.item].trade === 'fish'
      farming = fishing || economy.fields[node.item].trade === 'farm'
      controls.lineLength = fishing ? Math.hypot(player.x - node.x, player.z - node.z) : 0
      controls.stop()
      controls.cutView = true
      // Start inside the canopy from a clear side angle for unmarked trees.
      if (node.fir !== undefined) controls.viewWeight = 1
      controls.cropYaw = farming ? yaw : null
      const offset = yaw + (farming ? 1.65 : 1.15) - controls.az
      controls.cutOffset = Math.atan2(Math.sin(offset), Math.cos(offset))
      $('game').classList.add('cutting')
      const trade = economy.fields[node.item].trade
      $('toolIcon').innerHTML = icon(trade === 'farm' ? 'wheat' : trade === 'fish' ? 'fish' : 'axe')
      button.textContent =
        trade === 'farm' ? 'Espace · Faucher' : trade === 'fish' ? 'Espace · Ferrer' : 'Espace · Frapper'
      $('cutTitle').textContent = node.name
      panel.hidden = false
      cancelAnimationFrame(frame)
      animate(received)
    }
    if (!changed) return
    if (next) submitted = false
    const result = cut.results[cut.round]
    button.disabled = cut.round < 0 || !!result || submitted
    track.hidden = cut.round < 0
    if (!track.hidden) {
      const center = cut.center / rules.sweep
      track.style.setProperty('--center', percent(cut.round % 2 ? 1 - center : center))
    }
    const { hits, bonus, gold } = grade(cut.results)
    $('cutScore').textContent = bonus ? 'Bonus +' + bonus : hits + ' / ' + rules.rounds
    const hint = $('cutHint')
    hint.textContent =
      cut.round < 0
        ? fishing
          ? 'Lancer de la ligne…'
          : 'En position…'
        : result
          ? messages[result]
          : gold === rules.rounds - 1
            ? 'Jaune pour +' + rules.bonus + ' !'
            : fishing
              ? 'Ferrez · Visez le jaune'
              : farming
                ? 'Fauchez · Visez le jaune'
                : 'Frappez · Visez le jaune'
    hint.className = result === 'perfect' ? 'perfect' : result ? (success(result) ? 'good' : 'bad') : ''
    Array.from($('beats').children).forEach((el, i) => {
      const r = cut.results[i]
      el.className =
        r === 'perfect' ? 'perfect' : r ? (success(r) ? 'good' : 'bad') : i === cut.round ? 'current' : ''
      el.textContent = r ? (success(r) ? '✓' : '×') : i + 1
    })
  }
  return {
    sync,
    clear,
    cancel,
    strike,
    get active() {
      return !!cut
    },
  }
}
