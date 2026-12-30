import { quickMount } from '../shared/mounts.js'
import { sound, alienPresence } from './sound.js'
import { victory } from './rewards.js'
import expeditions from '../config/expeditions.json' with { type: 'json' }
import * as T from 'three'
import { cutting } from './cutting.js'
import { journal } from './book.js'
import { unlocked } from '../shared/rules.js'
import { mark } from './cartography.js'
import { buildWorld } from './world.js'
import { createHero } from './creation.js'
import { sky } from './sky.js'
import { Controls } from './control.js'
import { connect } from './network.js'
import { roster } from './entities.js'
import { $, line, toast, menu, initHUD, updateHUD, map } from './hud.js'
import { mountGm, showGm, syncGm, receiveGm } from './gm.js'
import raid from '../config/raid.json' with { type: 'json' }
import { bootAntialias, clampProfile, presetProfile, resolveStartup, saveChoice } from './graphics.js'
import { nearestMob } from './targeting.js'
import skills from '../config/skills.json' with { type: 'json' }

const canvas = $('view')
const requested = new URLSearchParams(location.search).get('quality')
const gl = canvas.getContext('webgl2', {
  alpha: true,
  antialias: bootAntialias(requested),
  powerPreference: 'high-performance',
})
if (!gl) {
  $('loading').querySelector('p').textContent =
    'WebGL 2 est nécessaire. Activez l’accélération graphique de votre navigateur.'
  throw Error('WebGL 2 unavailable')
}
const hardware = gl.getExtension('WEBGL_debug_renderer_info')
const software = hardware && /SwiftShader|llvmpipe/.test(gl.getParameter(hardware.UNMASKED_RENDERER_WEBGL))
const renderer = new T.WebGLRenderer({ canvas, context: gl, alpha: true })
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(54, innerWidth / innerHeight, 0.055, 1100)
const startup = resolveStartup({ requested, software })
let mode = startup.mode,
  preset = startup.preset,
  custom = startup.custom,
  profile = startup.profile,
  playing = false,
  hour = 16.95
function applyProfile() {
  resize()
}
function rememberGraphics() {
  saveChoice({ mode, preset, custom })
}
function resize() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, profile.ratio))
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
window.onresize = resize
document.addEventListener('fullscreenchange', resize)
document.addEventListener('webkitfullscreenchange', resize)
resize()
function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement
}
function enterFullscreen() {
  const root = document.documentElement
  if (fullscreenElement()) return
  const request = root.requestFullscreen || root.webkitRequestFullscreen
  if (!request) return
  Promise.resolve(request.call(root)).catch(() => {})
}
function leaveFullscreen() {
  if (!fullscreenElement()) return
  const exit = document.exitFullscreen || document.webkitExitFullscreen
  if (!exit) return
  Promise.resolve(exit.call(document)).catch(() => {})
}
const illuminate = sky(scene, renderer),
  world = buildWorld(scene)
const creator = createHero(scene, renderer, join)
let socket,
  id,
  target,
  players,
  total,
  ping = 0,
  dialog = '',
  lastZone = ''
const me = () => entities.all.get(id)
const selected = () => entities.all.get(target)
function send(data) {
  socket?.send(data)
}
function select(key, right = false) {
  target = key || null
  if (right && selected()?.kind === 'node') controls.stop()
  if (right || !key || (me()?.auto && me().auto !== target))
    send({ op: 'auto', target: right ? target : null })
}
function next() {
  const nearest = nearestMob(me(), entities.all.values())
  if (nearest) select(nearest.id)
  else toast('Aucun monstre à proximité.')
}
function togglePvp() {
  if ($('pvp').hidden || $('pvp').disabled) return
  if (dialog || cutter.active || selected()?.kind !== 'player') return
  const engage = me().auto !== target
  send({ op: 'auto', target: engage ? target : null, pvp: engage })
}
$('pvp').onclick = togglePvp
function skill(skill) {
  const p = me()
  if (!p || !p.hp || dialog || cutter.active) return
  if (!unlocked(book.profile.learned, skill)) return
  const spec = skills[p.job][skill]
  const pvp = selected()?.kind === 'player' && p.auto === target
  if (spec.restore) {
    const damaging = spec.damage && (selected()?.kind === 'mob' || pvp)
    const ally = !pvp && selected()?.kind === 'player' ? target : null
    send({ op: 'skill', skill, target: damaging ? target : ally, pvp: !!damaging && pvp })
    return
  }
  if (!spec.area && !spec.sprint) {
    if (!selected()?.hp || (!pvp && selected().kind !== 'mob')) {
      toast('Sélectionnez un ennemi à portée.')
      return
    }
    if (Math.hypot(p.x - selected().x, p.z - selected().z) > spec.range + 0.4) {
      toast('Cible trop loin.')
      return
    }
  }
  send({ op: 'skill', skill, target, pvp })
}
const say = $('say')
const app = {
  get playing() {
    return playing
  },
  get typing() {
    return document.activeElement === say
  },
  get menu() {
    return dialog
  },
  get preset() {
    return mode === 'custom' ? null : preset
  },
  get profile() {
    return profile
  },
  choosePreset(i) {
    mode = 'preset'
    preset = i
    profile = presetProfile(i)
    rememberGraphics()
    applyProfile()
  },
  chooseCustom() {
    if (mode !== 'custom') custom = clampProfile(profile)
    mode = 'custom'
    profile = custom
    rememberGraphics()
    applyProfile()
  },
  updateCustom(patch) {
    custom = clampProfile({ ...custom, ...patch })
    if (mode === 'custom') {
      profile = custom
      applyProfile()
    }
    rememberGraphics()
  },
  hint: toast,
  sound,
  ride(index) {
    const player = me()
    if (!player) return
    if (index === undefined) {
      if (player.mount != null) index = null
      else {
        const choice = quickMount(player, book.profile)
        if (!choice) return app.book('h')
        index = choice.index
      }
    }
    send({ op: 'mount', index })
  },
  get cutter() {
    return cutter
  },
  book: (key) => book.toggle(key),
  interact: () => book.interact(),
  ally: (key) => {
    if (entities.all.has(key)) select(key)
    else toast('Allié hors de portée.')
  },
  stopMoving: () => controls.stop(),
  skill,
  consume: () => send({ op: 'action', action: 'use' }),
  get isGm() {
    return !!me()?.gm
  },
  portrait: creator.portrait,
  get onlineCount() {
    return players
  },
  get hour() {
    return hour
  },
  gmAction: (data) => send({ op: 'gm', ...data }),
  get roster() {
    return book.players
  },
  get self() {
    return me()
  },
  get target() {
    return target
  },
  gmPower(action) {
    const p = me()
    if (!p?.gm || !p.hp || dialog || cutter.active) return
    send({ op: 'gm', action, target: action === 'banish' ? target : undefined })
  },
  get guild() {
    return book.social?.guild
  },
  visitRoom(room) {
    send({ op: 'house', action: 'visit', room })
  },
  next,
  togglePvp,
  rotate: creator.rotate,
  debug() {
    if (!this.isGm) {
      $('debug').hidden = true
      return
    }
    $('debug').hidden = !$('debug').hidden
  },
  chat() {
    if (!this.typing) return say.focus()
    if (say.value.trim()) send({ op: 'chat', text: say.value.trim() })
    say.value = ''
    say.blur()
  },
  pick(x, y, right) {
    if (cutter.active) return
    select(entities.pick(x, y, me()), right)
  },
  escape() {
    if (this.typing) {
      say.blur()
      return
    }
    if (dialog === 'dead' || dialog === 'lost') return
    if (dialog) this.open(['settings', 'help', 'confirm', 'sound'].includes(dialog) ? 'pause' : '')
    else if (target) select(null)
    else this.open('pause')
  },
  open(mode) {
    if (mode === 'gm' && !this.isGm) mode = ''
    if (mode && cutter.active) cutter.cancel()
    controls.stop()
    say.blur()
    dialog = mode
    $('book').hidden = mode !== 'book'
    showGm(mode === 'gm')
    menu(mode === 'book' || mode === 'gm' ? '' : mode, app)
  },
  revive() {
    send({ op: 'respawn' })
    controls.reset()
    target = null
  },
  leave() {
    sound.stop()
    $('victory')?.remove()
    socket?.close()
    socket = null
    id = null
    target = null
    playing = false
    hour = 16.95
    lastZone = ''
    $('enter').disabled = false
    $('invalid').textContent = ''
    $('game').hidden = true
    $('creation').hidden = false
    $('debug').hidden = true
    creator.group.visible = true
    refreshCreator()
    say.value = ''
    app.open('')
    cutter.clear()
    book.clear()
    entities.clear()
    controls.reset()
    leaveFullscreen()
  },
}
const controls = new Controls(canvas, camera, app)
const entities = roster(scene, camera, controls, world.replaceFir)
const cutter = cutting(send, controls, entities.all)
const book = journal(app, send, me, entities.all, creator.portrait, renderer)
let sessionState = null
let pendingName = ''
const heroName = /^[\p{L}\p{N} _'’\-]{1,18}$/u
const rememberedHero = () => {
  try {
    return localStorage.getItem('frostvale-hero') || ''
  } catch {
    return ''
  }
}
const rememberedHeroes = () => {
  const names = []
  const add = (name) => {
    if (typeof name !== 'string') return
    const trimmed = name.normalize('NFC').trim()
    if (!heroName.test(trimmed) || names.some((entry) => entry.toLowerCase() === trimmed.toLowerCase()))
      return
    names.push(trimmed)
  }
  try {
    const saved = JSON.parse(localStorage.getItem('frostvale-heroes') || '[]')
    if (Array.isArray(saved)) for (const name of saved) add(name)
  } catch {}
  add(rememberedHero())
  return names
}
const rememberHero = (name) => {
  try {
    if (!name) return
    const names = rememberedHeroes().filter((entry) => entry.toLowerCase() !== name.toLowerCase())
    names.unshift(name)
    localStorage.setItem('frostvale-hero', name)
    localStorage.setItem('frostvale-heroes', JSON.stringify(names))
  } catch {}
}
async function loadCharacters(session) {
  if (session.enabled && !session.authenticated) return []
  let url = '/character'
  if (!session.enabled) {
    const names = rememberedHeroes()
    if (!names.length) return []
    url += '?names=' + names.map(encodeURIComponent).join(',')
  }
  const response = await fetch(url, { cache: 'no-store' })
  if (response.status === 401) return []
  if (!response.ok) throw Error('Personnage indisponible.')
  const body = await response.json()
  if (body.error) $('invalid').textContent = body.error
  if (body.error && !body.characters?.length) $('enter').disabled = true
  return Array.isArray(body.characters) ? body.characters : []
}
async function refreshCreator() {
  if (!sessionState) return
  try {
    creator.present(await loadCharacters(sessionState), rememberedHero())
  } catch (error) {
    console.error(error)
    creator.present([])
    $('invalid').textContent = 'Impossible de lire le personnage sauvegardé.'
  }
}
async function initializeAuthentication() {
  const panel = $('auth-required')
  const creatorForm = $('creator')
  const logout = $('logout')
  try {
    const response = await fetch('/auth/session', { cache: 'no-store' })
    if (!response.ok) throw Error('État de connexion indisponible.')
    const session = await response.json()
    if (
      typeof session.enabled !== 'boolean' ||
      typeof session.authenticated !== 'boolean' ||
      (session.username !== null && typeof session.username !== 'string')
    )
      throw Error('Réponse d’authentification invalide.')
    sessionState = session
    if (session.enabled && !session.authenticated) {
      location.replace('/auth/login')
      return
    }
    if (session.enabled && session.authenticated && session.username) $('name').value = session.username
    else if (!session.enabled && rememberedHero()) $('name').value = rememberedHero()
    await refreshCreator()
    creatorForm.hidden = false
    panel.hidden = true
    logout.hidden = !session.enabled || !session.authenticated
    logout.onclick = async () => {
      try {
        const result = await fetch('/auth/logout', { method: 'POST' })
        if (!result.ok) throw Error('Déconnexion impossible.')
        location.reload()
      } catch (error) {
        console.error(error)
        toast('Déconnexion impossible. Réessayez.')
      }
    }
  } catch (error) {
    console.error(error)
    creatorForm.hidden = true
    panel.hidden = false
    $('auth-description').textContent = 'Impossible de vérifier la connexion au serveur.'
  }
}
initializeAuthentication()
say.onfocus = () => controls.stop()
$('pause').onclick = () => app.open('pause')
mountGm(app)
function join(data) {
  sound.unlock()
  if (socket) return
  pendingName = data.name
  enterFullscreen()
  $('enter').disabled = true
  const input = () => {
    const move = controls.packet()
    return move
  }
  socket = connect(data, input, receive, () => {
    if (playing) app.open('lost')
    else failed('Connexion impossible. Vérifiez le serveur.')
  })
}
function failed(reason) {
  app.leave()
  $('invalid').textContent = reason
}
function raidHud(p) {
  const mega = [...entities.all.values()].find((e) => e.mega && e.hp)
  const panel = $('raid')
  if (p.rift) {
    panel.hidden = false
    const { seconds, wave, cleared } = p.rift
    panel.querySelector('strong').textContent = 'Puits oublié · Vague ' + wave + ' / ' + expeditions.waves
    const bar = panel.querySelector('.bar')
    bar.firstElementChild.style.width = (100 * seconds) / expeditions.duration + '%'
    bar.lastElementChild.textContent = seconds + ' s'
    panel.querySelector('b').textContent = cleared
      ? 'Puits conquis · Retournez à l’entrée pour sortir.'
      : 'Éliminez les vagues avant la fermeture du puits.'
    return
  }
  if (!mega || Math.hypot(p.x - mega.x, p.z - mega.z) > raid.radius + 8) {
    panel.hidden = true
    return
  }
  panel.hidden = false
  panel.querySelector('strong').textContent =
    mega.name + ' · ' + (mega.dungeon ? raid.dungeon : raid).phases[mega.phase || 0].name
  const bar = panel.querySelector('.bar')
  bar.firstElementChild.style.width = (100 * mega.hp) / mega.maxHp + '%'
  bar.lastElementChild.textContent = mega.hp + ' / ' + mega.maxHp
  panel.querySelector('b').textContent = mega.shield
    ? 'Carapace active · Tuez les rejetons !'
    : mega.pattern
      ? raid.attacks[mega.pattern.key].name +
        ' · ' +
        raid.attacks[mega.pattern.key].hint +
        ' · ' +
        mega.pattern.left.toFixed(1) +
        ' s'
      : 'Évitez les zones rouges.'
}
function receive(msg) {
  if (playing) sound.event(msg, me(), entities.all)
  switch (msg.op) {
    case 'victory':
      return victory(msg)
    case 'welcome':
      id = msg.id
      rememberHero(pendingName)
      break
    case 'pong':
      ping = Math.round(performance.now() - msg.t)
      break
    case 'state': {
      hour = msg.hour
      players = msg.players
      total = msg.total
      const previousWorld = me()?.world
      const wasInDungeon = me()?.dungeon
      const wasGm = me()?.gm
      const hadCape = me()?.gmCape
      entities.state(msg)
      const p = me()
      if (!p) return
      if (previousWorld && previousWorld !== p.world) {
        target = null
        controls.history.length = 0
        cutter.clear()
        entities.clearEffects()
        mark(null)
        app.open('')
        previousMap = -Infinity
      }
      if (p.dungeon && !wasInDungeon) {
        controls.az = controls.yaw = Math.atan2(raid.x - p.x, raid.z - p.z)
        controls.pitch = 0.27
      }
      controls.acknowledge(p.seq)
      sound.update(p, dread)
      if (!playing || p.gm !== wasGm || p.gmCape !== hadCape) {
        const { kind, race, job, color, gm, gmCape } = p
        $('face').src = creator.portrait({ kind, race, job, color, gm, gmCape })
        $('player').textContent = (gm ? '[MJ] ' : '') + p.name
      }
      if (!playing) {
        playing = true
        creator.group.visible = false
        $('game').hidden = false
        $('creation').hidden = true
        camera.clearViewOffset()
        camera.fov = 55
        resize()
        initHUD(p, skill, app.consume, app)
      } else if (previousWorld && previousWorld !== p.world) initHUD(p, skill, app.consume, app)
      syncGm(!!p.gm)
      if (!p.gm) $('debug').hidden = true
      if (!p.hp && dialog !== 'dead') app.open('dead')
      if (p.hp && dialog === 'dead') app.open('')
      if (target && (!selected() || (!selected().hp && selected().kind !== 'player'))) target = null
      cutter.sync(msg.cut, ping, p)
      book.sync(msg)
      if (msg.allies) entities.setParty([id, ...msg.allies.map((ally) => ally.id)])
      else if (!book.allies.length) entities.setParty([id])
      updateHUD(p, selected(), book.profile, book.allies, app)
      raidHud(p)
      break
    }
    case 'houseChanged':
      target = null
      controls.stop()
      if (dialog === 'book' || dialog === 'stairs') app.open('')
      break
    case 'shop':
      book.visit(msg.target)
      break
    case 'log':
      line(msg.text, undefined, msg.channel)
      toast(msg.text, dialog === 'gm' ? 'gmFeedback' : dialog === 'book' ? 'feedback' : 'alert', 2500)
      break
    case 'chat':
      line(msg.text, msg.name, msg.channel)
      if (dialog === 'gm' && msg.channel === 'Annonce') toast(msg.text, 'gmFeedback', 3000)
      break
    case 'gm':
      receiveGm(msg)
      break
    case 'error':
      if (!id) failed(msg.text)
      else toast(msg.text, dialog === 'gm' ? 'gmFeedback' : dialog === 'book' ? 'feedback' : 'alert')
      break
    case 'impact':
    case 'eruption':
    case 'heal':
    case 'fishHit':
    case 'cropHit':
    case 'woodHit':
    case 'fx':
    case 'level':
    case 'xp':
    case 'hit':
      entities.event(msg, id)
      break
  }
}
// Avoid queueing more work than a software rasterizer can display.
// Input and the WebSocket remain independent from the display clock.
let fence = null
let last = performance.now(),
  frames = 0,
  fps = 0,
  lastSample = last,
  previousMap = 0,
  dread = 0
function frame(now) {
  if (fence) {
    if (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED) {
      requestAnimationFrame(frame)
      return
    }
    gl.deleteSync(fence)
    fence = null
  }
  const t = now / 1000,
    dt = Math.min(0.1, (now - last) / 1000)
  last = now
  const p = me()
  if (!playing) creator.draw(camera, t, dt)
  else {
    entities.update(p, selected(), t, dt, ping)
    if (now - previousMap > 85) {
      map(
        p,
        entities.all,
        controls.viewAngle,
        hour,
        book.allies,
        book.profile?.lairs ?? [],
        book.profile?.activities,
      )
      book.refreshMap()
      const area = $('location').textContent
      if (area !== lastZone) {
        toast(area, 'notice', 2400)
        lastZone = area
      }
      previousMap = now
    }
  }
  const want = playing && p ? alienPresence(p, entities.all) : 0
  const step = dt / 2.5
  dread = playing ? dread + Math.max(-step, Math.min(step, want - dread)) : 0
  if (playing && p) sound.update(p, dread)
  const day = illuminate(t, hour, camera, profile, p?.world, dread)
  world.update(
    playing && p ? p.x : camera.position.x,
    playing && p ? p.z : camera.position.z,
    t,
    dt,
    day,
    profile,
    camera.position,
    playing && p?.instance,
    p?.room,
    book.profile?.activities,
    p?.world,
    playing ? entities.all : null,
  )
  renderer.render(scene, camera)
  if (software) {
    fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
  }
  frames++
  if (now - lastSample > 650) {
    fps = Math.round((frames * 1000) / (now - lastSample))
    lastSample = now
    frames = 0
    if (playing && !$('debug').hidden) {
      const { calls, triangles } = renderer.info.render
      $('debug').textContent = [
        fps + ' FPS   ' + ping + ' ms',
        'XYZ  ' + [p.x, p.y, p.z].map((n) => n.toFixed(1)).join('  '),
        players + ' joueur(s)   ' + total + ' entités',
        calls + ' appels de dessin',
        triangles + ' triangles',
        world.chunks + ' secteurs actifs',
      ].join('\n')
    }
  }
  $('loading').hidden = true
  requestAnimationFrame(frame)
}
requestAnimationFrame(frame)
