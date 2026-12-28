import * as T from 'three'
import { model, animate, wearsGmCape } from './models.js'
import { icon } from './icons.js'
import races from '../config/races.json' with { type: 'json' }
import classes from '../config/classes.json' with { type: 'json' }
import server from '../config/server.json' with { type: 'json' }
const $ = (id) => document.getElementById(id)
const palette = {
  Carmin: '#c02b3f',
  Saphir: '#306ad0',
  Émeraude: '#18a086',
  Améthyste: '#8553c6',
  Ambre: '#e68c2c',
  Ivoire: '#e6dfc7',
  Ardoise: '#42516a',
}
const names = [
  'Eldric',
  'Lior',
  'Kaél',
  'Solveig',
  'Noria',
  'Ylvan',
  'Runa',
  'Astrid',
  'Thoren',
  'Aldren',
  'Lyra',
  'Varek',
  'Éloi',
  'Fenrik',
  'Hilda',
  'Gwen',
  'Doran',
  'Orrin',
  'Tilda',
]
export function createHero(scene, renderer, join) {
  const group = new T.Group()
  scene.add(group)
  group.position.set(0, 0.01, 10)
  const previewLight = new T.PointLight(0xffdda9, 7, 5)
  previewLight.position.set(-1.6, 2.7, 2.1)
  group.add(previewLight)
  const rim = new T.PointLight(0x82cdff, 9, 5)
  rim.position.set(1, 2.6, -1.6)
  group.add(rim)
  function tier(r, y, h, c) {
    const disk = new T.Mesh(
      new T.CylinderGeometry(r, r + 0.024, h, 48),
      new T.MeshStandardMaterial({ color: c, flatShading: true }),
    )
    disk.position.y = y
    disk.receiveShadow = true
    group.add(disk)
  }
  tier(1.38, 0.025, 0.13, 0x263953)
  tier(1.35, 0.094, 0.035, 0xba8047)
  tier(1.327, 0.13, 0.06, 0x586579)
  function ring(r, w) {
    const disk = new T.Mesh(new T.RingGeometry(r - w, r, 96), new T.MeshBasicMaterial({ color: 0xe9bd76 }))
    disk.rotation.x = -Math.PI / 2
    disk.position.y = 0.163
    group.add(disk)
  }
  ring(1.24, 0.015)
  ring(0.96, 0.012)
  ring(0.89, 0.022)
  const geom = new T.OctahedronGeometry(0.075),
    gold = new T.MeshBasicMaterial({ color: 0xface78 })
  for (let i = 0; i < 32; i++) {
    const m = new T.Mesh(geom, gold),
      a = (i * Math.PI) / 16
    m.scale.set(0.55, 0.14, i % 4 === 0 ? 1.64 : 0.89)
    m.position.set(1.1 * Math.sin(a), 0.166, 1.1 * Math.cos(a))
    m.rotation.y = a
    group.add(m)
  }
  const shade = new T.Mesh(
    new T.CircleGeometry(0.65, 32),
    new T.MeshBasicMaterial({ color: 0x020714, transparent: true, opacity: 0.43 }),
  )
  shade.scale.y = 0.61
  shade.rotation.x = -Math.PI / 2
  shade.position.y = 0.165
  group.add(shade)
  const choice = { kind: 'player', race: 0, job: 0, color: palette.Carmin }
  function portrait(e) {
    const s = new T.Scene(),
      hero = model(e, { showAura: false })
    const light = new T.DirectionalLight(0xffedde, 2.1)
    light.position.set(-2, 3, 3)
    s.add(new T.HemisphereLight(0xe4f6ff, 0xd3c0eb, 2), light, hero)
    hero.rotation.y = 0.27
    const camera = new T.OrthographicCamera(-0.56, 0.56, 0.56, -0.56, 0.1, 8)
    const cape = wearsGmCape(e)
    camera.position.set(0, (cape ? 1.85 : 1.735) * hero.scale.y, 3)
    if (cape) {
      camera.zoom = 0.8
      camera.updateProjectionMatrix()
    }
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 144
    const size = renderer.getSize(new T.Vector2()),
      ratio = renderer.getPixelRatio()
    renderer.setPixelRatio(1)
    renderer.setSize(144, 144, false)
    renderer.render(s, camera)
    canvas.getContext('2d').drawImage(renderer.domElement, 0, 0)
    renderer.setPixelRatio(ratio)
    renderer.setSize(size.x, size.y, false)
    return canvas.toDataURL()
  }
  let hero,
    angle = -0.12
  function refresh() {
    if (hero) group.remove(hero)
    const cls=classes[choice.job]
    $('role').textContent=cls.role+' · '+cls.hp+' PV · '+cls.maxResource+' '+cls.resource
    hero = model(choice)
    group.add(hero)
    hero.position.y = 0.168
    for (const [id, key] of [
      ['races', 'race'],
      ['jobs', 'job'],
      ['colors', 'color'],
    ]) {
      Array.from($(id).children).forEach((b, i) =>
        b.setAttribute(
          'aria-pressed',
          String((id === 'colors' ? Object.values(palette)[i] : i) === choice[key]),
        ),
      )
    }
  }
  function option(id, label, html, apply) {
    const b = document.createElement('button')
    b.type = 'button'
    b.setAttribute('aria-label', label)
    b.title = label
    b.innerHTML = html
    b.onclick = () => {
      apply()
      refresh()
    }
    $(id).append(b)
    return b
  }
  races.forEach(({ name }, i) =>
    option(
      'races',
      name,
      '<img alt="" src="' + portrait({ ...choice, race: i }) + '">' + name,
      () => (choice.race = i),
    ),
  )
  classes.forEach(({ name }, i) =>
    option('jobs', name, icon(['sword', 'staff', 'knives','sun'][i]) + name, () => (choice.job = i)),
  )
  for (const [label, color] of Object.entries(palette))
    option('colors', label, '', () => (choice.color = color)).style.setProperty('--accent', color)
  let roster = []
  const foldName = (value) =>
    String(value || '')
      .normalize('NFC')
      .trim()
      .toLowerCase()
  const takenName = (value) => roster.some((character) => foldName(character.name) === foldName(value))
  $('random').innerHTML = icon('dice')
  $('random').onclick = () => {
    const available = names.filter((n) => n !== $('name').value && !takenName(n))
    if (available.length) $('name').value = available[Math.floor(Math.random() * available.length)]
  }
  $('random').click()
  $('rotate').innerHTML = icon('rotate') + 'Glissez pour faire pivoter le héros'
  $('creator').onsubmit = (event) => {
    event.preventDefault()
    $('name').blur()
    $('invalid').textContent = ''
    const name = $('name').value.trim()
    if (!$('create-fields').hidden && takenName(name)) {
      $('invalid').textContent = 'Ce nom est déjà pris.'
      return
    }
    join({ op: 'join', ...choice, name })
  }
  refresh()
  function showCharacter(character) {
    choice.race = character.race
    choice.job = character.job
    choice.color = character.color
    $('name').value = character.name
    $('hero-name').textContent = character.name
    $('hero-race').textContent = races[character.race].name
    $('hero-job').textContent = classes[character.job].name
    $('hero-level').textContent = String(character.level)
    $('hero-gold').textContent = character.gold + ' or'
    $('hero-role').textContent = classes[character.job].role
    refresh()
  }
  function selectHero(name) {
    const character = roster.find((entry) => foldName(entry.name) === foldName(name)) || roster[0]
    if (!character) return
    for (const button of $('heroes').children)
      button.setAttribute('aria-pressed', String(foldName(button.dataset.name) === foldName(character.name)))
    showCharacter(character)
  }
  function showRoster() {
    $('creator-title').textContent = 'Vos héros'
    $('hero-list').hidden = false
    $('create-fields').hidden = true
    $('hero-info').hidden = false
    $('back-heroes').hidden = true
    $('new-hero').hidden = roster.length >= server.maxCharacters
    $('name').required = false
    $('heroes').replaceChildren()
    for (const character of roster) {
      const button = document.createElement('button')
      button.type = 'button'
      button.dataset.name = character.name
      button.innerHTML =
        '<strong></strong><span></span>'
      button.querySelector('strong').textContent = character.name
      button.querySelector('span').textContent =
        races[character.race].name + ' · ' + classes[character.job].name + ' · niv. ' + character.level
      button.setAttribute('aria-pressed', 'false')
      button.onclick = () => selectHero(character.name)
      $('heroes').append(button)
    }
    selectHero($('name').value)
  }
  function showCreate() {
    $('creator-title').textContent = 'Création du héros'
    $('hero-list').hidden = true
    $('create-fields').hidden = false
    $('hero-info').hidden = true
    $('back-heroes').hidden = !roster.length
    $('name').required = true
    if (takenName($('name').value)) $('random').click()
    refresh()
  }
  function present(characters, selected = '') {
    roster = (Array.isArray(characters) ? characters : characters ? [characters] : []).filter(
      (character) => character && races[character.race] && classes[character.job],
    )
    if (selected) $('name').value = selected
    if (roster.length) showRoster()
    else showCreate()
  }
  $('new-hero').onclick = () => showCreate()
  $('back-heroes').onclick = () => showRoster()
  return {
    group,
    portrait,
    present,
    rotate(dx) {
      angle += dx
    },
    draw(camera, t, dt) {
      animate(hero, choice, t, dt)
      hero.rotation.y = angle
      const tall = innerWidth <= innerHeight
      const y = 1.48 + Math.max(0, hero.userData.height - 2.28) * 0.36
      camera.position.set(
        0,
        1.68,
        10 + Math.max(3.96, (hero.userData.height + 0.35) * 1.5) * (tall ? 1.61 : 1),
      )
      camera.lookAt(0, y, 10)
      camera.fov = 52
      camera.setViewOffset(
        innerWidth,
        innerHeight,
        tall ? 0 : 0.19 * innerWidth,
        tall ? 0.234 * innerHeight : 0,
        innerWidth,
        innerHeight,
      )
    },
  }
}
