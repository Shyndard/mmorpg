import * as T from 'three'
import { model, animate } from './models.js'
import { $, toast } from './hud.js'
import skills from '../config/skills.json' with { type: 'json' }
import { cameraBlocked, height } from '../shared/world.js'
const V = T.Vector3
const ring = new T.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2)
const sphere = new T.IcosahedronGeometry(0.2, 1)
const slash = new T.TorusGeometry(0.92, 0.065, 5, 28, 2.4)
const shadow = new T.CircleGeometry(0.49, 18).rotateX(-Math.PI / 2)
const dark = new T.MeshBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false, color: 0x162639 })
function position(label, point, camera) {
  point.project(camera)
  label.hidden = point.z > 1 || point.z < 0 || Math.abs(point.x) > 1.1 || Math.abs(point.y) > 1.1
  if (!label.hidden)
    label.style.transform =
      'translate(' +
      ((point.x + 1) * innerWidth) / 2 +
      'px,' +
      ((1 - point.y) * innerHeight) / 2 +
      'px) translate(-50%,-100%)'
}
function label(text, color) {
  const el = document.createElement('div')
  el.textContent = text
  el.style.setProperty('--ink', color)
  $('labels').append(el)
  return el
}
export function roster(scene, camera, controls) {
  const all = new Map(),
    tmp = new V(),
    effects = new Set()
  const select = new T.Mesh(ring, new T.MeshBasicMaterial({ color: 0xffc241, side: T.DoubleSide }))
  scene.add(select)
  select.visible = false
  function remove(id) {
    const e = all.get(id)
    if (e) {
      scene.remove(e.obj, e.shade)
      e.label.remove()
      all.delete(id)
    }
  }
  function state(msg) {
    msg.remove.forEach(remove)
    for (const data of msg.entities) {
      let e = all.get(data.id)
      if (e) {
        Object.assign(e, data)
        continue
      }
      const obj = model(data),
        shade = new T.Mesh(shadow, dark)
      obj.position.set(data.x, data.y, data.z)
      obj.rotation.y = data.yaw
      const tag = label(
        data.name,
        data.kind === 'mob' ? '#ffbf95' : data.kind === 'npc' ? '#ffe593' : '#96ebff',
      )
      tag.hidden = true
      if (data.kind !== 'npc') tag.append(document.createElement('i'))
      scene.add(obj, shade)
      all.set(data.id, { ...data, obj, shade, label: tag })
    }
  }
  function update(p, target, t, dt, ping) {
    controls.predict(p, dt, ping)
    const show = controls.update(p.obj.position, dt, p.obj.userData.height)
    for (const e of all.values()) {
      const obj = e.obj,
        loc = obj.position,
        d = Math.hypot(e.x - p.x, e.z - p.z)
      if (e !== p) loc.lerp(tmp.set(e.x, e.y, e.z), loc.distanceTo(tmp) > 4 ? 1 : 1 - Math.exp(-dt * 15))
      const a = e.yaw - obj.rotation.y
      obj.rotation.y += Math.atan2(Math.sin(a), Math.cos(a)) * (1 - Math.exp(-dt * 21))
      obj.visible = e === p ? show : d < 68
      e.shade.visible = obj.visible
      if (obj.visible) {
        e.shade.position.set(loc.x, height(loc.x, loc.z) + 0.053, loc.z)
        animate(obj, e, t, dt)
      }
      const el = e.label
      if (e === p || d > 32 || !e.hp) {
        el.hidden = true
        continue
      }
      const anchor = loc.clone()
      anchor.y += obj.userData.height + 0.22
      const view = camera.position.clone().sub(anchor),
        len = view.length()
      let covered = false
      for (let j = 0.45; j < len; j += 0.42) {
        tmp.copy(anchor).addScaledVector(view, j / len)
        if (cameraBlocked(tmp.x, tmp.y, tmp.z)) {
          covered = true
          break
        }
      }
      if (covered) {
        el.hidden = true
        continue
      }
      position(el, anchor, camera)
      if (el.lastElementChild) el.style.setProperty('--hp', (100 * e.hp) / e.maxHp + '%')
    }
    select.visible = !!target
    if (target) {
      select.position.copy(target.obj.position)
      select.position.y = height(target.x, target.z) + 0.062
      select.material.color.set(target.kind === 'mob' ? 0xff673a : 0x52eeec)
      select.scale.setScalar(0.81 + 0.035 * Math.sin(t * 5))
    }
    for (const fx of effects) if (!fx(dt)) effects.delete(fx)
  }
  function pick(x, y, p) {
    const ray = new T.Raycaster()
    ray.setFromCamera({ x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2 }, camera)
    const models = [...all.values()].filter((e) => e !== p && e.hp && e.obj.visible)
    const hit = ray.intersectObjects(
      models.map((e) => e.obj),
      true,
    )[0]
    if (!hit) return null
    let root = hit.object
    while (root.parent !== scene) root = root.parent
    return models.find((e) => e.obj === root)?.id
  }
  function event(m, me) {
    const e = all.get(m.op === 'hit' ? m.target : m.id)
    if (!e) return
    const base = e.obj.position.clone(),
      point = base.clone()
    let age = 0
    if (m.op === 'hit' || m.op === 'xp') {
      const xp = m.op === 'xp'
      if (xp && e.id !== me) return
      const tag = label(
        xp ? '+' + m.amount + ' XP' : (m.crit ? '✦ ' : '') + '−' + m.amount,
        xp ? '#dca1ff' : e.id === me ? '#ff785f' : m.crit ? '#ffcb41' : '#fff4cf',
      )
      tag.className = 'damage'
      tag.hidden = true
      if (m.crit) tag.style.fontSize = '2em'
      base.y += e.obj.userData.height + (xp ? 1 : 0.2)
      base.x += Math.random() * 0.5 - 0.25
      effects.add((dt) => {
        age += dt
        tag.style.opacity = String(Math.min(1, (1.1 - age) * 3))
        point.copy(base)
        point.y += age * 1.7
        position(tag, point, camera)
        if (age < 1.1) return true
        tag.remove()
      })
      return
    }
    const up = m.op === 'level',
      mage = e.job === 1,
      s = skills[e.job]?.[m.skill],
      dest = all.get(m.target)
    if (up && m.id === me) toast('Niveau ' + (m.level ?? e.level + 1) + ' !', 'notice', 2100)
    const projectile = mage && dest,
      aoe = up || s?.area || s?.sprint
    const color = up
      ? 0xffdb46
      : mage
        ? m.skill === 0
          ? 0xff5d18
          : 0x5de9ff
        : e.job === 0
          ? 0xffb042
          : 0x49ffb4
    const material = new T.MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      color,
      side: T.DoubleSide,
    })
    const mesh = new T.Mesh(aoe ? ring : projectile ? sphere : slash, material)
    scene.add(mesh)
    effects.add((dt) => {
      const f = Math.min(1, (age += dt) / (up ? 1.1 : aoe ? 0.52 : 0.32))
      mesh.position.copy(e.obj.position)
      if (aoe) {
        mesh.position.y += up ? f * 3 : 0.18
        mesh.scale.setScalar(0.5 + f * (s?.range || 1.7))
      } else if (projectile) {
        mesh.position.copy(base).lerp(dest.obj.position, f)
        mesh.position.y += 1 + Math.sin(f * Math.PI) * 0.7
      } else {
        mesh.position.y += 1
        mesh.rotation.set(1.7, e.yaw + 0.4, f * 3, 'YXZ')
        mesh.scale.setScalar(1 + f)
      }
      material.opacity = 1 - f * f
      if (f < 1) return true
      scene.remove(mesh)
      material.dispose()
    })
  }
  return {
    all,
    state,
    pick,
    update,
    event,
    clear() {
      all.forEach((e) => remove(e.id))
      for (const fx of effects) fx(10)
      effects.clear()
      select.visible = false
    },
  }
}
