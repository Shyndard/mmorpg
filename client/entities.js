import { ridingPose } from './riding.js'
import { warnings, impact } from './world/arena.js'
import { updateShoal } from './world/fishing.js'
import * as T from 'three'
import { resource, markBoss, updateResource, harvestHit } from './world/resources.js'
import economy from '../config/economy.json' with { type: 'json' }
import { model, animate, wearsGmCape, updateAlienAura } from './models.js'
import { $, toast } from './hud.js'
import skills from '../config/skills.json' with { type: 'json' }
import { cameraBlocked, height, houseAt } from '../shared/world.js'
import raid from '../config/raid.json' with { type: 'json' }
import game from '../config/game.json' with { type: 'json' }
const V = T.Vector3
const ring = new T.RingGeometry(0.9, 1, 48).rotateX(-Math.PI / 2)
const wake = new T.MeshBasicMaterial({ transparent: true, opacity: 0.54, depthWrite: false, color: 0xbbf6ff })
const starShape = new T.OctahedronGeometry(0.095)
const gleam = new T.MeshBasicMaterial({ color: 0xffe491 })
const glint = new T.MeshBasicMaterial({ color: 0x81ffed })
const sphere = new T.IcosahedronGeometry(0.2, 1)
const slash = new T.TorusGeometry(0.92, 0.065, 5, 28, 2.4)
const shadow = new T.CircleGeometry(0.49, 18).rotateX(-Math.PI / 2)
const dark = new T.MeshBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false, color: 0x162639 })
const appearance = (e) =>
  wearsGmCape(e) ? 'gm' : [e.race, e.job, e.color, ...Object.values(e.gear || {})].join('/')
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
function updateBossWarning(e) {
  e.label.firstChild.nodeValue = e.wave ? '⚠ Sortez du cercle · ' + e.wave.toFixed(1) + ' s' : '♛ ' + e.name
}
function label(text, color) {
  const el = document.createElement('div')
  el.textContent = text
  el.style.setProperty('--ink', color)
  $('labels').append(el)
  return el
}
function resourceLabel(data) {
  if (!data.cutter) return data.name
  const trade = economy.fields[data.item]?.trade
  return (
    data.name +
    (trade === 'farm'
      ? ' · Moisson en cours'
      : trade === 'fish'
        ? ' · Pêche en cours'
        : trade === 'mine'
          ? ' · Extraction en cours'
          : ' · Coupe en cours')
  )
}
function caption(data, party) {
  if (data.kind === 'guard') return '⚔ ' + data.name
  if (data.kind === 'npc') return data.name + ' · ' + (economy.shops[data.id]?.name || '')
  if (data.kind === 'mob')
    return (
      (data.mega ? '☠ ' : data.boss ? '♛ ' : data.shiny ? '✦ ' : '') + data.name + ' · Niv. ' + data.level
    )
  if (data.kind === 'node') return resourceLabel(data)
  if (data.kind === 'station') return data.name
  if (data.kind === 'pet') return data.name
  return (data.gm ? '[MJ] ' : '') + data.name + (data.hidden ? ' · Invisible' : '')
}
export function roster(scene, camera, controls, replaceFir) {
  const all = new Map(),
    tmp = new V(),
    effects = new Set(),
    updateMarks = warnings(scene)
  let party = new Set()
  const select = new T.Mesh(ring, new T.MeshBasicMaterial({ color: 0xffc241, side: T.DoubleSide }))
  scene.add(select)
  select.visible = false
  function remove(id) {
    const e = all.get(id)
    if (e) {
      if (e.fir !== undefined) replaceFir(e.fir, false)
      const aura = e.obj.userData.rig?.bones.alienAura
      if (aura) {
        aura.userData.bits.motes.dispose()
        for (const mesh of aura.children) mesh.material.dispose()
      }
      scene.remove(e.obj, e.shade)
      e.label.remove()
      all.delete(id)
    }
  }
  function state(msg) {
    msg.remove.forEach(remove)
    for (const data of msg.entities) {
      let e = all.get(data.id)
      if (e && e.shiny !== data.shiny) {
        remove(data.id)
        e = null
      }
      if (e) {
        if (e.kind === 'node' && e.hp && !data.hp) e.fall = 0
        if (data.kind === 'node' && e.cutter !== data.cutter)
          e.label.firstChild.nodeValue = resourceLabel(data)
        const previousType = e.type
        const previousLook = e.kind === 'player' ? appearance(e) : ''
        if (e.world !== data.world) e.obj.position.set(data.x, data.y, data.z)
        Object.assign(e, data)
        if (e.kind === 'player') {
          e.label.firstChild.nodeValue = caption(e, party)
          const look = appearance(e)
          if (previousLook !== look) {
            scene.remove(e.obj)
            e.obj = model(e)
            e.obj.position.set(e.x, e.y, e.z)
            e.obj.rotation.y = e.yaw
            scene.add(e.obj)
          }
        }
        if (e.kind === 'pet') {
          e.label.firstChild.nodeValue = e.name
          if (previousType !== e.type) {
            scene.remove(e.obj)
            e.obj = model(e)
            e.obj.position.set(e.x, e.y, e.z)
            e.obj.rotation.y = e.yaw
            scene.add(e.obj)
          }
        }
        continue
      }
      if (data.fir !== undefined) replaceFir(data.fir, true)
      const obj = data.kind === 'node' ? resource(data.item, data.fir) : model(data),
        shade = new T.Mesh(shadow, dark)
      if (data.boss) markBoss(obj)
      if (data.shiny) {
        const halo = new T.Group()
        for (let i = 0; i < 6; i++) {
          const star = new T.Mesh(starShape, i % 2 ? gleam : glint)
          star.position.set(
            Math.sin((i * Math.PI) / 3) * 0.95,
            0.5 + i * 0.18,
            Math.cos((i * Math.PI) / 3) * 0.95,
          )
          halo.add(star)
        }
        obj.userData.halo = halo
        obj.add(halo)
      }
      obj.position.set(data.x, data.y, data.z)
      obj.rotation.y = data.yaw
      const tag = label(
        caption(data, party),
        data.kind === 'node'
          ? '#86ffdb'
          : data.mega || data.boss || data.shiny
            ? '#ffd55b'
            : data.kind === 'mob'
              ? '#ffbf95'
              : ['guard', 'npc', 'station'].includes(data.kind)
                ? '#ffe593'
                : data.kind === 'pet'
                  ? '#ffb0e0'
                  : party.has(data.id)
                    ? '#7dffb0'
                    : '#96ebff',
      )
      tag.hidden = true
      if (data.kind === 'player' && data.guild) {
        const guild = document.createElement('small')
        guild.textContent = data.guild
        tag.append(guild)
      }
      if (data.kind === 'player' || data.kind === 'mob' || data.kind === 'pet')
        tag.append(document.createElement('i'))
      scene.add(obj, shade)
      const entity = { ...data, obj, shade, label: tag }
      all.set(data.id, entity)
    }
  }
  function update(p, target, t, dt, ping) {
    controls.predict(p, dt, ping)
    const show = controls.update(
      p.obj.position,
      dt,
      p.obj.userData.height,
      p.dungeon,
      p.mount != null,
      p.world,
    )
    for (const e of all.values()) {
      const obj = e.obj,
        loc = obj.position,
        d = Math.hypot(e.x - p.x, e.z - p.z)
      if (e !== p) loc.lerp(tmp.set(e.x, e.y, e.z), loc.distanceTo(tmp) > 4 ? 1 : 1 - Math.exp(-dt * 15))
      const a = e.yaw - obj.rotation.y
      obj.rotation.y += Math.atan2(Math.sin(a), Math.cos(a)) * (1 - Math.exp(-dt * 21))
      obj.visible = e === p ? show : d < 68
      if (e.shiny) {
        const halo = obj.userData.halo
        halo.rotation.y = t * 1.65
        halo.position.y = 0.2 * Math.sin(t * 3)
        halo.children.forEach((star, i) => star.scale.set(0.72, 1.3 + 0.75 * Math.sin(t * 5 + i), 0.72))
      }
      e.shade.visible = obj.visible
      if (obj.visible) {
        e.shade.position.set(loc.x, height(loc.x, loc.z, e.world) + 0.053, loc.z)
        if (e.kind === 'player') {
          const swimming = e.swim && e.hp && loc.y < 0.24
          e.shade.material = swimming ? wake : dark
          e.shade.geometry = swimming ? ring : shadow
          if (swimming) {
            const pulse = Math.sin(t * 5) * 0.064
            e.shade.position.y = 0.105
            e.shade.rotation.y = obj.rotation.y
            e.shade.scale.set(0.61 + pulse, 1, (e.anim === 'swim' ? 1.04 : 0.58) + pulse)
          } else e.shade.scale.setScalar(1)
        }
        if (e.kind === 'node') {
          if (economy.fields[e.item]?.trade === 'fish') updateShoal(e, all, t, dt)
          else updateResource(e, dt, camera.position, controls.focus)
        } else if (e.kind !== 'station') animate(obj, e, t, dt)
        if (obj.userData.rig?.bones.alienAura) updateAlienAura(obj.userData.rig.bones.alienAura, e, t, d, dt)
        if (e.kind === 'player') ridingPose(obj, e, t)
        if (e.boss) {
          obj.userData.wave.visible = !!e.wave
          updateBossWarning(e)
        }
        if (e.mega) {
          e.label.firstChild.nodeValue = e.pattern
            ? '⚠ ' + raid.attacks[e.pattern.key].hint + ' · ' + e.pattern.left.toFixed(1) + ' s'
            : '☠ ' + e.name + ' · ' + (e.dungeon ? raid.dungeon : raid).phases[e.phase || 0].name
        }
      }
      if (e.kind === 'player') {
        e.label.style.setProperty(
          '--ink',
          e.wanted ? '#ff7663' : e.gm ? '#72fffb' : party.has(e.id) ? '#7dffb0' : '#96ebff',
        )
        const guild = e.label.querySelector('small')
        if (e.guild && !guild) {
          const tag = document.createElement('small')
          tag.textContent = e.guild
          e.label.insertBefore(tag, e.label.querySelector('i'))
        } else if (guild) guild.textContent = e.guild || ''
        if (guild && !e.guild) guild.remove()
      }
      const el = e.label
      const far =
        e.kind === 'mob'
          ? game.mobDistance
          : ['guard', 'npc', 'station'].includes(e.kind)
            ? game.npcDistance
            : e.fir !== undefined
              ? 4
              : e.kind === 'node'
                ? ['wheat', 'rye'].includes(e.item)
                  ? 2
                  : 13
                : 32
      if (e === p || e.cutter === p.id || d > far || (!e.hp && e.kind !== 'pet' && e.kind !== 'player')) {
        el.hidden = true
        continue
      }
      if (e.kind === 'pet' && e.dead) {
        el.hidden = true
        continue
      }
      const anchor = loc.clone()
      anchor.y += obj.userData.height + (e.mount != null ? 1.06 : 0.22)
      const view = camera.position.clone().sub(anchor),
        len = view.length()
      let covered = false
      for (let j = e.kind === 'node' ? 0.65 : 0.45; j < len; j += 0.42) {
        tmp.copy(anchor).addScaledVector(view, j / len)
        if (cameraBlocked(tmp.x, tmp.y, tmp.z, houseAt(p.x, p.z), p.world)) {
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
      select.position.y = height(target.x, target.z, p.world) + 0.062
      select.material.color.set(target.kind === 'mob' || p.auto === target.id ? 0xff673a : 0x52eeec)
      select.scale.setScalar(0.81 + 0.035 * Math.sin(t * 5))
    }
    for (const fx of effects) if (!fx(dt)) effects.delete(fx)
    updateMarks(all, t)
  }
  function pick(x, y, p) {
    const ray = new T.Raycaster()
    ray.setFromCamera({ x: (x / innerWidth) * 2 - 1, y: 1 - (y / innerHeight) * 2 }, camera)
    const models = [...all.values()].filter((e) => e !== p && e.hp && e.obj.visible && !e.faded)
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
    if (m.op === 'woodHit' || m.op === 'cropHit' || m.op === 'fishHit')
      return harvestHit(all.get(m.target), m, scene, effects)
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
      // Keep damage numbers away from the shockwave countdown.
      if (e.boss) tag.style.marginLeft = '5.5em'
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
    if (m.op === 'heal') {
      const tag = label('+' + m.amount, '#7dffb0')
      tag.className = 'damage'
      tag.hidden = true
      base.y += e.obj.userData.height + 0.2
      effects.add((dt) => {
        age += dt
        tag.style.opacity = String(Math.min(1, (1.1 - age) * 3))
        point.copy(base)
        point.y += age * 1.5
        position(tag, point, camera)
        if (age < 1.1) return true
        tag.remove()
      })
      return
    }
    if (m.op === 'impact' || m.op === 'eruption') return impact(scene, e, m, effects)
    const up = m.op === 'level',
      mage = e.job === 1 || e.job === 3,
      s = skills[e.job]?.[m.skill],
      dest = all.get(m.target)
    if (up && m.id === me) toast('Niveau ' + (m.level ?? e.level + 1) + ' !', 'notice', 2100)
    const projectile = (mage || m.projectile) && dest && !s?.area && !m.healing,
      aoe = up || s?.area || s?.sprint || m.healing || m.range
    const color = m.color
      ? m.color
      : m.projectile
        ? m.color
        : up
          ? 0xffdb46
          : m.healing
            ? 0x7dffb0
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
      const f = Math.min(1, (age += dt) / (up ? 1.1 : aoe ? 0.52 : m.projectile || 0.32))
      mesh.position.copy(e.obj.position)
      if (aoe) {
        mesh.position.y += up ? f * 3 : 0.18
        mesh.scale.setScalar(0.5 + f * (s?.range || m.range || 1.7) * (s?.area || m.range ? 1.15 : 1))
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
    setParty(ids) {
      party = new Set(ids)
    },
    clearEffects() {
      for (const fx of effects) fx(10)
      effects.clear()
    },
    clear() {
      all.forEach((e) => remove(e.id))
      this.clearEffects()
      select.visible = false
    },
  }
}
