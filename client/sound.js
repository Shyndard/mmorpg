// Local Sound recordings. Each effect is a slice of a decoded reel.
const cues = {
  chirp: ['foley', 0, 1.35, 0.32],
  growl: ['foley', 1.97, 1.9, 0.55],
  steel: ['foley', 4, 1.39, 0.42],
  blessing: ['foley', 8.55, 2.25, 1.7],
  portal: ['foley', 11.99, 3.25, 0.93],
  hoof: ['foley', 15.97, 0.37, 0.42],
  wood: ['foley', 16.78, 0.39, 0.72],
  thud: ['foley', 19.33, 0.47, 0.52],
  blast: ['magic', 0, 2.6, 0.38],
  ice: ['magic', 4, 3.6, 0.44],
  water: ['magic', 8, 2.7, 0.44],
}
const levels = { music: 32, effects: 48 }
for (const key in levels) {
  const value = localStorage.getItem('frostvale.' + key)
  if (value !== null && Number(value) >= 0 && Number(value) <= 100) levels[key] = Number(value)
}
let ctx,
  music,
  effects,
  current,
  desired,
  previous,
  foot = 0,
  dread = 0
const buffers = new Map(),
  cooldown = new Map(),
  beds = new Map()
function track(name) {
  if (current?.name === name) return
  if (current) {
    const { gain, source } = current
    gain.gain.cancelScheduledValues(ctx.currentTime)
    gain.gain.setTargetAtTime(0, ctx.currentTime, 0.32)
    source.stop(ctx.currentTime + 1.6)
    current = null
  }
  if (!name || !buffers.has(name)) return
  const source = ctx.createBufferSource(),
    gain = ctx.createGain()
  source.buffer = buffers.get(name)
  source.loop = true
  source.connect(gain).connect(music)
  gain.gain.value = 0
  gain.gain.setTargetAtTime(0.8, ctx.currentTime, 0.38)
  source.start()
  current = { source, gain, name }
}
function bed(name) {
  if (!ctx || !buffers.has(name)) return null
  let currentBed = beds.get(name)
  if (currentBed) return currentBed
  const source = ctx.createBufferSource(),
    gain = ctx.createGain()
  source.buffer = buffers.get(name)
  source.loop = true
  source.connect(gain).connect(music)
  gain.gain.value = 0
  source.start()
  currentBed = { source, gain, name }
  beds.set(name, currentBed)
  return currentBed
}
function hushBeds() {
  if (!beds.size) return
  if (ctx)
    for (const item of beds.values()) {
      item.gain.gain.cancelScheduledValues(ctx.currentTime)
      item.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.28)
      item.source.stop(ctx.currentTime + 1.4)
    }
  beds.clear()
}
function mixPlelan(near) {
  if (!ctx) return
  track(null)
  const level = Math.max(0, Math.min(1, near))
  for (const [name, gain] of [
    ['plelan', 0.8 * (1 - level)],
    ['alien', 0.8 * level],
  ]) {
    const item = bed(name)
    if (item && item.target !== gain) {
      item.target = gain
      item.gain.gain.setTargetAtTime(gain, ctx.currentTime, 0.08)
    }
  }
}
function play(name, volume = 1, pitch = 1) {
  if (!ctx || ctx.state !== 'running' || !levels.effects || volume <= 0) return
  const [reel, start, length, level] = cues[name]
  if (!buffers.has(reel) || ctx.currentTime < cooldown.get(name)) return
  cooldown.set(name, ctx.currentTime + 0.13)
  const source = ctx.createBufferSource(),
    gain = ctx.createGain()
  source.buffer = buffers.get(reel)
  source.playbackRate.value = pitch
  source.connect(gain).connect(effects)
  gain.gain.value = level * volume
  gain.gain.setTargetAtTime(0, ctx.currentTime + length / pitch - 0.08, 0.018)
  source.start(0, start, length)
}
function unlock() {
  if (!window.AudioContext) return
  if (!ctx) {
    ctx = new AudioContext()
    music = ctx.createGain()
    effects = ctx.createGain()
    music.connect(ctx.destination)
    effects.connect(ctx.destination)
    music.gain.value = levels.music / 100
    effects.gain.value = levels.effects / 100
    for (const file of ['valley.mp3', 'depths.mp3', 'plelan.mp3', 'alien.mp3', 'foley.wav', 'magic.wav']) {
      const key = file.split('.')[0]
      fetch('/assets/audio/' + file)
        .then((r) => r.arrayBuffer())
        .then((raw) => ctx.decodeAudioData(raw))
        .then((buffer) => {
          buffers.set(key, buffer)
          if (desired === 'plelan' || desired === 'alien') mixPlelan(dread)
          else if (desired === key) track(key)
        })
        .catch(() => console.warn('Son indisponible', file))
    }
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {})
}
document.addEventListener('visibilitychange', () => {
  if (!ctx) return
  if (document.hidden) ctx.suspend()
  else if (desired) unlock()
})
for (const type of ['pointerdown', 'keydown'])
  window.addEventListener(type, () => {
    if (ctx?.state === 'suspended' && !document.hidden) unlock()
  })
export const sound = {
  unlock,
  level: (key) => levels[key],
  set(key, value) {
    levels[key] = value
    localStorage.setItem('frostvale.' + key, String(value))
    if (ctx) (key === 'music' ? music : effects).gain.setTargetAtTime(value / 100, ctx.currentTime, 0.03)
  },
  preview: () => play('ice'),
  stop() {
    desired = null
    previous = null
    dread = 0
    hushBeds()
    track(null)
  },
  update(p, near = 0) {
    dread = Math.max(0, Math.min(1, near))
    if (p.world === 'plelan') {
      desired = 'plelan'
      mixPlelan(dread)
    } else {
      hushBeds()
      desired = p.dungeon ? 'depths' : 'valley'
      track(desired)
    }
    if (previous && p.instance !== previous.instance) play(p.dungeon ? 'portal' : 'wood')
    if (p.swim && !previous?.swim) play('water')
    if (p.mount != null && ['run', 'walk', 'strafe'].includes(p.anim) && performance.now() > foot) {
      foot = performance.now() + (p.anim === 'walk' ? 310 : 185)
      play('hoof', 0.6, 0.9 + Math.random() * 0.3)
    }
    previous = { instance: p.instance, swim: p.swim }
  },
}
export function alienPresence(p, entities) {
  if (!p || p.world !== 'plelan' || !entities) return 0
  let nearest = Infinity
  for (const entity of entities.values()) {
    if (entity.kind !== 'mob' || !(entity.hp > 0)) continue
    nearest = Math.min(nearest, Math.hypot(entity.x - p.x, entity.z - p.z))
  }
  if (!Number.isFinite(nearest)) return 0
  return Math.max(0, Math.min(1, (32 - nearest) / 20))
}
sound.event = (msg, p, entities) => {
    if (!p || msg.op === 'state') return
    const actor = entities.get(msg.id ?? msg.from ?? msg.target)
    const v = actor ? Math.max(0, 1 - Math.hypot(actor.x - p.x, actor.z - p.z) / 36) ** 2 : 1
    if (msg.op === 'hit') {
      if (actor?.kind === 'mob')
        play(actor.level <= 2 ? 'chirp' : 'growl', v, actor.boss || actor.mega ? 0.77 : 1)
      else if (entities.get(msg.target)?.kind === 'mob') play('thud', v)
    } else if (msg.op === 'fx') {
      play(
        msg.healing
          ? 'blessing'
          : actor?.job === 1 || actor?.job === 3
            ? msg.skill === 0 || msg.skill === 3
              ? 'blast'
              : 'ice'
            : 'steel',
        v,
        1 + Math.random() * 0.13,
      )
    } else if (msg.op === 'impact' || msg.op === 'eruption') play('blast', 0.84, 0.76)
    else if (msg.op === 'woodHit' || msg.op === 'cropHit') play('wood', v, msg.perfect ? 1.15 : 1)
    else if (msg.op === 'fishHit') play('water', v)
    else if (msg.op === 'victory' || (msg.op === 'level' && msg.id === p.id)) play('blessing', 1, 0.84)
}
