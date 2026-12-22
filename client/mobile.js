const $ = (id) => document.getElementById(id)
const query = (value) => typeof matchMedia === 'function' && matchMedia(value).matches

export function touchLayout({
  fine = query('(any-pointer: fine)') || query('(pointer: fine)'),
  hover = query('(any-hover: hover)') || query('(hover: hover)'),
  coarse = query('(any-pointer: coarse)') || query('(pointer: coarse)'),
  touchPoints = typeof navigator === 'undefined' ? 0 : navigator.maxTouchPoints || 0,
  ua = typeof navigator === 'undefined' ? '' : navigator.userAgent,
  platform = typeof navigator === 'undefined' ? '' : navigator.platform,
} = {}) {
  if (fine || hover) return false
  const touch = coarse || touchPoints > 0
  if (!touch) return false
  const phone = /Android.+Mobile|iPhone|iPod|Windows Phone|Mobile/i.test(ua)
  const tablet =
    /iPad|Android/i.test(ua) || (platform === 'MacIntel' && touchPoints > 1)
  if (phone || tablet) return true
  // Firefox on Windows can call a laptop with a trackpad a coarse pointer.
  if (/Windows NT|Macintosh|Mac OS X|Linux|CrOS|X11/.test(ua)) return false
  return true
}

export let mobile = touchLayout()

function desktopOs() {
  const ua = navigator.userAgent
  const tablet =
    /iPad|Android/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  return /Windows NT|Macintosh|Mac OS X|Linux|CrOS|X11/.test(ua) && !/Mobile|Android|iPhone|iPod/i.test(ua) && !tablet
}

export function mountMobile(app, controls) {
  const root = $('touch')
  const stick = $('stick')
  const knob = stick.querySelector('i')
  let pointer = null
  let mounted = false
  const setStick = (e) => {
    const box = stick.getBoundingClientRect()
    const x = e.clientX - (box.left + box.width / 2)
    const y = e.clientY - (box.top + box.height / 2)
    const max = box.width * 0.38
    const n = Math.hypot(x, y) || 1
    const scale = Math.min(1, max / n)
    knob.style.transform = 'translate(' + x * scale + 'px,' + y * scale + 'px)'
    controls.stick.x = (x * scale) / max
    controls.stick.y = (-y * scale) / max
  }
  const clear = () => {
    pointer = null
    knob.style.transform = ''
    controls.stick.x = controls.stick.y = 0
  }
  const bind = () => {
    if (mounted) return
    mounted = true
    stick.onpointerdown = (e) => {
      pointer = e.pointerId
      stick.setPointerCapture(e.pointerId)
      setStick(e)
    }
    stick.onpointermove = (e) => {
      if (pointer === e.pointerId) setStick(e)
    }
    stick.onpointerup = stick.onpointercancel = clear
    $('touchJump').onclick = () => {
      controls.jump = true
    }
    $('touchUse').onclick = () => app.interact()
    $('touchTarget').onclick = () => app.next()
    for (const button of root.querySelectorAll('[data-skill]'))
      button.onclick = () => app.skill(Number(button.dataset.skill))
    $('touchItem').onclick = () => app.consume?.()
  }
  const show = (on) => {
    mobile = on
    document.body.classList.toggle('mobile', on)
    root.hidden = !on
    if (on) bind()
    else clear()
  }
  show(mobile)
  window.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse' && desktopOs()) show(false)
      else if (
        e.pointerType === 'touch' &&
        (navigator.maxTouchPoints > 0 || query('(any-pointer: coarse)') || query('(pointer: coarse)')) &&
        !query('(any-pointer: fine)') &&
        !query('(any-hover: hover)')
      )
        show(true)
    },
    true,
  )
}
