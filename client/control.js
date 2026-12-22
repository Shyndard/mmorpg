import { Vector3, MathUtils } from 'three'
import { cameraBlocked, move, height } from '../shared/world.js'
import server from '../config/server.json' with { type: 'json' }
import game from '../config/game.json' with { type: 'json' }
const { clamp, damp } = MathUtils
export class Controls {
  constructor(canvas, camera, app) {
    this.camera = camera
    this.keys = new Set()
    this.reset()
    window.addEventListener('blur', () => this.stop())
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()))
    window.addEventListener('keydown', (e) => {
      if (!app.playing) return
      if (e.key === 'Escape') {
        app.escape()
        return
      }
      if (app.menu) return
      if (e.key === 'Enter') {
        app.chat()
        e.preventDefault()
        return
      }
      if (app.typing) return
      if (['Space', 'Tab', 'F3', 'NumLock'].includes(e.code)) e.preventDefault()
      if (e.repeat) return
      if (e.code === 'Tab') app.next()
      if (e.code === 'F3') app.debug()
      if (e.code === 'Space') this.jump = true
      if (e.code === 'NumLock') this.auto = !this.auto
      if (/^(Digit|Numpad)[1-3]$/.test(e.code)) app.skill(Number(e.code.at(-1)) - 1)
      const k = e.key.toLowerCase()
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
      if (!this.buttons) return
      const x = e.clientX - this.startX,
        y = e.clientY - this.startY
      this.startX = e.clientX
      this.startY = e.clientY
      this.delta += Math.abs(x) + Math.abs(y)
      if (app.playing) {
        this.az -= x * 0.006
        this.pitch = clamp(this.pitch + y * 0.005, -0.4, 1.34)
        if (this.buttons & 2) this.yaw = this.az
      } else app.rotate(x * 0.013)
    })
    window.addEventListener('mouseup', (e) => {
      if (this.buttons && app.playing && !app.menu && !this.both && this.delta < 5 && e.target === canvas)
        app.pick(e.clientX, e.clientY, e.button === 2)
      this.buttons = e.buttons
      if (!e.buttons) this.both = false
    })
    canvas.onwheel = (e) => {
      if (app.playing) this.zoom = clamp(this.zoom * Math.exp(e.deltaY * 0.0011), 1.2, 19)
    }
  }
  stop() {
    this.keys.clear()
    this.buttons = 0
    this.auto = this.jump = this.both = false
  }
  reset() {
    this.stop()
    this.az = this.yaw = game.spawn.yaw
    this.pitch = 0.33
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
    return {
      x: (s * forward - c * side) / n,
      z: (c * forward + s * side) / n,
      yaw: this.yaw,
      jump: this.jump,
      strafe: !!side,
    }
  }
  packet() {
    const packet = { op: 'move', ...this.input(), seq: ++this.seq }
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
    const pos = { x: e.x, z: e.z },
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
    const h = height(p.x, p.z)
    p.y = Math.max(h, delta > 4 ? e.y : damp(p.y, e.y + e.vy * lead, 32, dt))
  }
  update(p, dt, height) {
    const { camera, az, pitch, focus } = this
    const target = new Vector3(p.x, p.y + Math.min(1.62, height * 0.68), p.z)
    focus.lerp(target, focus.distanceTo(target) > 4 ? 1 : 1 - Math.exp(-dt * 35))
    const back = new Vector3(
      -Math.sin(az) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(az) * Math.cos(pitch),
    )
    let distance = this.zoom
    for (let d = 0.2; d < this.zoom; d += 0.14) {
      if (cameraBlocked(focus.x + d * back.x, focus.y + d * back.y, focus.z + d * back.z)) {
        distance = Math.max(0.24, d - 0.17)
        break
      }
    }
    this.arm = Math.min(distance, damp(this.arm, distance, 10, dt))
    camera.position.copy(focus).addScaledVector(back, this.arm)
    camera.lookAt(focus)
    camera.updateMatrixWorld()
    return this.arm > 0.92
  }
}
