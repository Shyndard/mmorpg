import * as T from 'three'
import { buildWorld } from './world.js'
import { createHero } from './creation.js'
import { sky } from './sky.js'
import { Controls } from './control.js'
import { connect } from './network.js'
import { roster } from './entities.js'
import { $, line, toast, menu, initHUD, updateHUD, map } from './hud.js'
import graphics from '../config/graphics.json' with { type: 'json' }
import game from '../config/game.json' with { type: 'json' }
import skills from '../config/skills.json' with { type: 'json' }

const canvas = $('view')
const preset = new URLSearchParams(location.search).get('quality')
const gl = canvas.getContext('webgl2', {
  alpha: true,
  antialias: preset !== '0',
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
let quality = /^[012]$/.test(preset) ? Number(preset) : software ? 0 : 1,
  playing = false,
  hour = 16.95
function resize() {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, graphics[quality].ratio))
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
window.onresize = resize
resize()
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
  if (right || !key || (me()?.auto && me().auto !== target))
    send({ op: 'auto', target: right ? target : null })
}
function next() {
  const p = me()
  const dist = (e) => Math.hypot(p.x - e.x, p.z - e.z)
  const list = [...entities.all.values()]
    .filter((e) => e.kind === 'mob' && e.hp && dist(e) < game.targetDistance)
    .sort((a, b) => dist(a) - dist(b))
  if (!list.length) {
    toast('Aucun ennemi à proximité.')
    return
  }
  select(list[(list.findIndex((e) => e.id === target) + 1) % list.length].id)
}
function skill(skill) {
  const p = me()
  if (!p || !p.hp || dialog) return
  const spec = skills[p.job][skill]
  if (!spec.area && !spec.sprint && (!selected()?.hp || selected().kind !== 'mob')) next()
  send({ op: 'skill', skill, target })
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
  get quality() {
    return quality
  },
  set quality(i) {
    quality = i
    resize()
  },
  skill,
  next,
  rotate: creator.rotate,
  debug() {
    $('debug').hidden = !$('debug').hidden
  },
  chat() {
    if (!this.typing) return say.focus()
    if (say.value.trim()) send({ op: 'chat', text: say.value.trim() })
    say.value = ''
    say.blur()
  },
  pick(x, y, right) {
    select(entities.pick(x, y, me()), right)
  },
  escape() {
    if (this.typing) {
      say.blur()
      return
    }
    if (dialog === 'dead' || dialog === 'lost') return
    if (dialog) this.open(['settings', 'help', 'confirm'].includes(dialog) ? 'pause' : '')
    else if (target) select(null)
    else this.open('pause')
  },
  open(mode) {
    controls.stop()
    say.blur()
    dialog = mode
    menu(mode, app)
  },
  revive() {
    send({ op: 'respawn' })
    controls.reset()
    target = null
  },
  leave() {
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
    say.value = ''
    app.open('')
    entities.clear()
    controls.reset()
  },
}
const controls = new Controls(canvas, camera, app)
const entities = roster(scene, camera, controls)
say.onfocus = () => controls.stop()
$('pause').onclick = () => app.open('pause')
function join(data) {
  if (socket) return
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
function receive(msg) {
  switch (msg.op) {
    case 'welcome':
      id = msg.id
      break
    case 'pong':
      ping = Math.round(performance.now() - msg.t)
      break
    case 'state': {
      hour = msg.hour
      players = msg.players
      total = msg.total
      entities.state(msg)
      const p = me()
      if (!p) return
      controls.acknowledge(p.seq)
      if (!playing) {
        playing = true
        creator.group.visible = false
        $('game').hidden = false
        $('creation').hidden = true
        camera.clearViewOffset()
        camera.fov = 55
        resize()
        initHUD(p, skill)
      }
      if (!p.hp && dialog !== 'dead') app.open('dead')
      if (p.hp && dialog === 'dead') app.open('')
      if (target && !selected()?.hp) target = null
      updateHUD(p, selected())
      break
    }
    case 'chat':
      line(msg.text, msg.name)
      break
    case 'error':
      if (!id) failed(msg.text)
      else toast(msg.text)
      break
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
  previousMap = 0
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
      map(p, entities.all, controls.az, hour)
      const area = $('location').textContent
      if (area !== lastZone) {
        toast(area, 'notice', 2400)
        lastZone = area
      }
      previousMap = now
    }
  }
  const day = illuminate(t, hour, camera, quality)
  world.update(camera.position.x, camera.position.z, t, dt, day, quality)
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
