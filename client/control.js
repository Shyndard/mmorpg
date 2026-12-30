import { Vector3, MathUtils } from 'three'
import { cameraBlocked, flightHeight, move, height, houseAt, swimming } from '../shared/world.js'
import raid from '../config/raid.json' with { type: 'json' }
import server from '../config/server.json' with { type: 'json' }
import game from '../config/game.json' with { type: 'json' }
const { clamp, damp } = MathUtils
export class Controls {
  constructor(canvas, camera, app) {
    this.camera = camera
    this.app = app
    this.keys = new Set()
    this.reset()
    const locked = () => document.pointerLockElement === canvas
    const follow = (active) => {
      this.follow = active
      document.getElementById('crosshair').hidden = !active
      canvas.style.cursor = active ? 'none' : ''
      this.buttons = 0
      this.both = false
    }
    this.release = () => {
      follow(false)
      if (locked()) document.exitPointerLock()
    }
    document.addEventListener('pointerlockchange', () => {
      if (locked() && !this.follow) document.exitPointerLock()
      else follow(locked())
    })
    document.addEventListener('pointerlockerror', () => {
      if (this.follow) app.hint('Rotation limitée aux bords de la fenêtre. V pour libérer la souris.')
    })
    window.addEventListener('blur', () => this.stop())
    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.key.toLowerCase())
      if (e.code === 'ControlLeft' || e.code === 'ControlRight') this.sink = false
    })
    window.addEventListener('keydown', (e) => {
      if (!app.playing) return
      if ((e.code === 'ControlLeft' || e.code === 'ControlRight') && app.self?.noclip && !app.typing) {
        this.sink = true
        return
      }
      if (app.cutter.active && !app.typing && !app.menu) {
        if (e.key === 'Escape') return app.cutter.cancel()
        if (['Space', 'KeyE', 'KeyF'].includes(e.code)) {
          e.preventDefault()
          if (!e.repeat) app.cutter.strike(e.code)
          return
        }
        if (e.key === 'Enter' || e.key.toLowerCase() === 'v') return
      }
      if (e.key === 'Escape') {
        if (this.follow) return this.release()
        app.escape()
        return
      }
      const k = e.key.toLowerCase()
      if (
        !app.typing &&
        !e.repeat &&
        (!app.menu || app.menu === 'book') &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        if (e.target.matches('input,select,textarea,[contenteditable=true]')) return
        if (e.shiftKey && k === 'p') {
          e.preventDefault()
          return app.book('h')
        }
        if (['i', 'j', 't', 'm', 'g', 'u', 'c', 'k', 'f', 'l', 'h'].includes(k)) return app.book(k)
        if (app.menu === 'book' && k === 'r' && document.getElementById('book')?.dataset.section === 'h') {
          app.open('')
          return app.ride()
        }
      }
      if (e.code === 'F4' && app.isGm && !app.typing) {
        e.preventDefault()
        app.open(app.menu === 'gm' ? '' : 'gm')
        return
      }
      if (e.code === 'F3') {
        e.preventDefault()
        if (app.isGm && !app.typing && !e.repeat) app.debug()
        return
      }
      if (app.menu) return
      if (e.key === 'Enter') {
        app.chat()
        e.preventDefault()
        return
      }
      if (app.typing || e.ctrlKey || e.metaKey || e.altKey) return
      // Digit4 types an apostrophe on AZERTY, which opens Firefox Quick Find.
      if (/^(Digit|Numpad)[1-8]$/.test(e.code)) {
        if (e.target.matches('input,select,textarea,[contenteditable=true]')) return
        const slot = Number(e.code.at(-1))
        if (slot > 5 && !app.isGm) return
        e.preventDefault()
        if (!e.repeat) {
          if (slot > 5) app.gmPower?.(['frost', 'grace', 'banish'][slot - 6])
          else if (slot === 5) app.consume?.()
          else app.skill(slot - 1)
        }
        return
      }
      if (['Space', 'Tab', 'F4', 'NumLock'].includes(e.code)) e.preventDefault()
      if (e.repeat) return
      if (k === 'e') app.interact()
      if (k === 'v') {
        if (this.follow) return this.release()
        follow(true)
        canvas.requestPointerLock?.()?.catch(() => {})
      }
      if (e.code === 'Tab') app.next()
      if (k === 'r') app.ride()
      if (k === 'p') app.togglePvp()
      if (e.code === 'Space' && !this.app?.self?.swim) this.jump = true
      if (e.code === 'NumLock') this.auto = !this.auto
      if ('zws'.includes(k)) this.auto = false
      this.keys.add(k)
    })
    canvas.oncontextmenu = (e) => e.preventDefault()
    canvas.onmousedown = (e) => {
      if (e.button !== 0 && e.button !== 2) return
      this.buttons = e.buttons
      this.delta = 0
      if (this.buttons === 3) this.both = true
      this.startX = e.clientX
      this.startY = e.clientY
    }
    window.addEventListener('mousemove', (e) => {
      if ((!this.buttons && !this.follow) || app.menu || app.typing) return
      const x = this.follow ? e.movementX : e.clientX - this.startX,
        y = this.follow ? e.movementY : e.clientY - this.startY
      this.startX = e.clientX
      this.startY = e.clientY
      this.delta += Math.abs(x) + Math.abs(y)
      if (app.playing) {
        this.az -= x * 0.006
        this.pitch = clamp(this.pitch + y * 0.005, -0.4, 1.34)
        if (this.follow || this.buttons & 2) this.yaw = this.az
      } else app.rotate(x * 0.013)
    })
    window.addEventListener('mouseup', (e) => {
      if (this.buttons && app.playing && !app.menu && !this.both && this.delta < 5 && e.target === canvas)
        app.pick(
          this.follow ? innerWidth / 2 : e.clientX,
          this.follow ? innerHeight / 2 : e.clientY,
          e.button === 2,
        )
      this.buttons = e.buttons
      if (!e.buttons) this.both = false
    })
    canvas.onwheel = (e) => {
      if (app.playing) this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.0011), 1.2, 19)
    }
  }
  stop() {
    this.release?.()
    this.keys.clear()
    this.buttons = 0
    this.auto = this.jump = this.both = this.sink = false
  }
  reset() {
    this.stop()
    this.az = this.yaw = game.spawn.yaw
    this.cutView = false
    this.cropYaw = null
    this.lineLength = 0
    this.holdView = 0
    this.viewWeight = 0
    this.pitch = 0.42
    this.zoom = this.arm = 6.9
    this.focus = new Vector3()
    this.seq = 0
    this.history = []
    this.lastPacket = performance.now()
  }
  input() {
    const pressed = (...keys) => (keys.some((k) => this.keys.has(k)) ? 1 : 0)
    const forward = (this.buttons === 3 || this.auto ? 1 : pressed('z', 'w')) - pressed('s')
    const side = pressed('d') - pressed('q', 'a')
    if (forward || side) this.yaw = this.az
    const s = Math.sin(this.az),
      c = Math.cos(this.az),
      n = Math.max(1, Math.hypot(side, forward)) * (pressed('shift') ? 2 : 1)
    const flying = !!this.app?.self?.noclip
    return {
      x: (s * forward - c * side) / n,
      z: (c * forward + s * side) / n,
      yaw: this.yaw,
      jump: !flying && !this.app?.self?.swim && this.jump,
      rise: flying && (this.keys.has(' ') || this.jump),
      sink: flying && !!this.sink,
      strafe: !!side,
    }
  }
  packet() {
    const input = this.input()
    const idle = !input.x && !input.z && !input.jump && !input.rise && !input.sink
    if (idle && this.idleYaw === input.yaw && performance.now() - this.lastPacket < server.idleInputMs)
      return null
    this.idleYaw = idle ? input.yaw : null
    const packet = { op: 'move', ...input, seq: ++this.seq }
    this.lastPacket = performance.now()
    this.jump = false
    this.history.push(packet)
    if (this.history.length > Math.ceil(server.tickRate * 0.2)) this.history.shift()
    return packet
  }
  acknowledge(seq) {
    while (this.history.length && this.history[0].seq <= seq) this.history.shift()
  }
  // Replay a bounded set of unacknowledged directions from the authoritative position.
  predict(e, dt, ping) {
    const pos = { x: e.x, z: e.z, kind: 'player', world: e.world, dungeon: e.dungeon, noclip: !!e.noclip },
      input = this.input()
    const lead = Math.min(0.135, ping / 2000 + 0.032)
    if (e.hp > 0) {
      const step = e.speed / server.tickRate
      for (const cmd of this.history) move(pos, cmd.x * step, cmd.z * step)
      const part = Math.min(step, (e.speed * (performance.now() - this.lastPacket)) / 1000)
      move(pos, input.x * part, input.z * part)
    }
    const p = e.obj.position
    const delta = Math.hypot(p.x - pos.x, p.z - pos.z)
    const a = delta > 4 ? 1 : 1 - Math.exp(-dt * 32)
    p.x += (pos.x - p.x) * a
    p.z += (pos.z - p.z) * a
    if (e.noclip) {
      let y = e.y
      const fly = e.speed / server.tickRate
      for (const cmd of this.history) y += ((cmd.rise ? 1 : 0) - (cmd.sink ? 1 : 0)) * fly
      const part = Math.min(fly, (e.speed * (performance.now() - this.lastPacket)) / 1000)
      y += ((input.rise ? 1 : 0) - (input.sink ? 1 : 0)) * part
      y = flightHeight(pos.x, pos.z, e.world, y)
      p.y = delta > 4 ? y : damp(p.y, y, 32, dt)
      return
    }
    const h = swimming(p.x, p.z, e.world) ? 0.12 : height(p.x, p.z, e.world)
    p.y = Math.max(h, delta > 4 ? e.y : damp(p.y, e.y + e.vy * lead, 32, dt))
  }
  update(p, dt, height, dungeon = false, mounted = false, world) {
    const { camera, focus } = this
    this.holdView = Math.max(0, this.holdView - dt)
    const weight = (this.viewWeight = damp(this.viewWeight, this.cutView || this.holdView ? 1 : 0, 10, dt))
    const az = this.az + (this.cutOffset || 0) * weight
    this.viewAngle = az
    const farm = this.cropYaw !== null
    const pitch = this.pitch + ((farm ? 0.32 : 0.24) - this.pitch) * weight
    const zoom =
      this.zoom + ((this.lineLength ? 4.3 + this.lineLength * 0.46 : farm ? 3.65 : 4.85) - this.zoom) * weight
    const target = new Vector3(p.x, p.y + Math.min(1.62, height * 0.68) + (mounted ? 0.58 : 0), p.z)
    if (farm) {
      const offset = this.lineLength ? Math.max(1, this.lineLength / 2) : 0.6
      target.x += Math.sin(this.cropYaw) * offset * weight
      target.z += Math.cos(this.cropYaw) * offset * weight
      target.y += (p.y + (this.lineLength ? 1.12 : 0.88) - target.y) * weight
    }
    focus.lerp(target, focus.distanceTo(target) > 4 ? 1 : 1 - Math.exp(-dt * 35))
    const back = new Vector3(
      -Math.sin(az) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(az) * Math.cos(pitch),
    )
    let distance = zoom
    const inCaveMouth =
      world !== 'plelan' &&
      Math.abs(p.x - raid.dungeon.door.x) < 2 &&
      p.z < raid.dungeon.landing.z &&
      p.z > raid.dungeon.door.z - 2
    for (let d = 0.2; d < zoom; d += 0.14) {
      const x = focus.x + d * back.x,
        z = focus.z + d * back.z,
        y = focus.y + d * back.y
      if (
        (dungeon && Math.hypot(x - raid.x, z - raid.z) > raid.radius + 5) ||
        (inCaveMouth &&
          Math.abs(z - (raid.dungeon.door.z + 2.6)) < 1 &&
          (Math.abs(x - raid.dungeon.door.x) > 1.1 || y > 4)) ||
        cameraBlocked(x, y, z, houseAt(p.x, p.z), world)
      ) {
        distance = Math.max(0.24, d - 0.17)
        break
      }
    }
    this.arm = Math.min(distance, damp(this.arm, distance, 10, dt))
    camera.position.copy(focus).addScaledVector(back, this.arm)
    // Reserve room above a giant's head and keep the controlled hero in frame.
    const lift =
      world === 'plelan' ? 0 : clamp((raid.radius + 3 - Math.hypot(p.x - raid.x, p.z - raid.z)) / 5, 0, 1)
    camera.lookAt(focus.x, focus.y + lift * Math.min(1.35, this.arm * 0.2) * Math.cos(pitch), focus.z)
    camera.updateMatrixWorld()
    return this.arm > 2.45
  }
}
