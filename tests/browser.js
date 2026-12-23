import { inspectBag } from './inventory.js'
import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { blocked, clearLine, houseWorld } from '../shared/world.js'
import socialRules from '../config/social.json' with { type: 'json' }
import bosses from '../config/bosses.json' with { type: 'json' }
const server = spawn(process.execPath, ['server/index.js'], {
  env: {
    ...process.env,
    PORT: '0',
    HOST: '127.0.0.1',
    FROSTVALE_DEV: '1',
    FROSTVALE_SAVE_DIR: mkdtempSync(join(tmpdir(), 'frostvale-save-')),
  },
  stdio: ['ignore', 'pipe', 'inherit'],
})
let browser
try {
  const [output] = await once(server.stdout, 'data')
  const url = output
    .toString()
    .match(/http:\S+/)[0]
    .replace('localhost', '127.0.0.1')
  const errors = []
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
  })
  const open = async (name, race, job) => {
    const context = await browser.newContext({ viewport: { width: 720, height: 420 } })
    const page = await context.newPage()
    console.log('Opening', name, url)
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error(msg.text())
    })
    if (process.env.STEP_FRAMES === '1')
      await page.addInitScript(() => {
        const real = window.requestAnimationFrame.bind(window)
        let pending
        window.requestAnimationFrame = (fn) => {
          if (fn.name !== 'frame') return real(fn)
          const n = ++window.nFrames
          if (n === 1) return real(fn)
          pending = fn
        }
        window.nFrames = 0
        window.stepFrame = () => {
          pending?.(performance.now())
        }
      })
    page.setDefaultTimeout(30000)

    page.on('pageerror', (error) => {
      console.error(error)
      errors.push(error)
    })
    const mobs = new Map()
    const seen = new Map(),
      events = []
    page.on('websocket', (socket) =>
      socket.on('framereceived', ({ payload }) => {
        const m = JSON.parse(payload)
        if (m.op === 'state') {
          for (const e of m.entities) {
            seen.set(e.name, e)
            if (e.kind === 'mob') mobs.set(e.id, e)
          }
          for (const id of m.remove) mobs.delete(id)
          page.hour = m.hour
        } else {
          events.push(m)
          if (m.op === 'log' || m.op === 'error') console.log(name, m.op, m.text)
        }
      }),
    )
    await page.goto(url + '/?quality=0')
    console.log('Loaded', name)
    await page.waitForSelector('#loading', { state: 'hidden' })
    console.log('Creating hero', name)
    await page.locator('#name').fill(name)
    for (const [id, index] of [
      ['races', race],
      ['jobs', job],
      ['colors', job],
    ])
      await page
        .locator('#' + id + ' button')
        .nth(index)
        .dispatchEvent('click')
    await page.locator('#enter').dispatchEvent('click')
    console.log('Joining', name)
    await page.waitForSelector('#game')
    await page.evaluate(() => window.stepFrame?.())
    assert.match(await page.locator('#player').textContent(), new RegExp(name + '$'))
    assert.match(await page.locator('#feed').textContent(), /\[Système\] Bienvenue à Fort-Givre/)
    assert.match(await page.locator('#feed').textContent(), /\[Aide\] V pour tourner la vue/)
    assert.equal(await page.locator('#danger').isHidden(), true)
    console.log('Connected', name)
    return { page, seen, events, mobs }
  }
  const a = await open('Astrid', 0, 0)
  const b = await open('Borin', 1, 1)
  const wait = async (test) => {
    for (let i = 0; i < 600; i++) {
      if (test()) return
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
    throw Error('Timeout ' + test.toString())
  }
  await wait(() => a.seen.has('Borin') && b.seen.has('Astrid'))
  assert.equal(a.seen.get('Borin').job, 1)
  assert.equal(b.seen.get('Astrid').race, 0)
  await a.page.keyboard.down('z')
  await wait(() => b.seen.get('Astrid').z < 9)
  await a.page.keyboard.up('z')
  console.log('Replicated movement')
  const say = async (p, text) => {
    await p.keyboard.press('Enter')
    await p.keyboard.insertText(text)
    await p.keyboard.press('Enter')
  }
  await say(b.page, 'Salut Astrid')
  await wait(() => a.events.some((e) => e.text === 'Salut Astrid'))
  assert.match(await a.page.locator('#feed').textContent(), /Salut Astrid/)
  await a.page.mouse.move(260, 200)
  await a.page.mouse.down()
  await a.page.mouse.move(325, 230)
  await a.page.mouse.up()
  await a.page.mouse.wheel(0, -100)
  const previousYaw = a.seen.get('Astrid').yaw
  await a.page.mouse.down({ button: 'right' })
  await a.page.mouse.move(364, 210)
  await a.page.mouse.up({ button: 'right' })
  await wait(() => Math.abs(b.seen.get('Astrid').yaw - previousYaw) > 0.1)
  await a.page.mouse.down({ button: 'right' })
  await a.page.mouse.move(325, 230)
  await a.page.mouse.up({ button: 'right' })
  await a.page.keyboard.press('F3')
  await a.page.evaluate(() => window.stepFrame?.())
  await a.page.waitForSelector('#debug')
  if (!process.env.STEP_FRAMES) console.log(await a.page.locator('#debug').textContent())
  await say(a.page, '/teleport 0')
  await wait(() => a.seen.get('Astrid').z === 10)
  await say(a.page, '/spawn 0')
  await wait(() => a.seen.get('Astrid').z === 10 && a.events.some((e) => e.text?.includes('apparaît')))
  const nearMarmot = (peer) =>
    [...peer.mobs.values()].find((m) => m.type === 0 && Math.hypot(m.x, m.z - 10) < 4)
  await wait(() => nearMarmot(a) && nearMarmot(a).id === nearMarmot(b)?.id)
  console.log('Both clients received the new marmot')
  await Promise.all([a.page.keyboard.press('Tab'), b.page.keyboard.press('Tab')])
  for (const peer of [a, b])
    await peer.page.waitForFunction(() =>
      document.querySelector('#target strong').textContent.includes('Marmotte'),
    )
  await Promise.all([a.page.keyboard.press('1'), b.page.keyboard.press('1')])
  await wait(() => a.events.filter((e) => e.op === 'xp').length >= 2)
  await wait(() => a.seen.get('Borin').xp === 30 && b.seen.get('Astrid').xp === 30)
  assert.equal(b.seen.get('Astrid').xp, 30)
  console.log('Cooperation and XP')
  if (process.env.SHOTS) await a.page.screenshot({ path: process.env.SHOTS + '/duo.jpg' })
  await a.page.keyboard.press('Escape')
  if (await a.page.locator('#overlay').isHidden()) await a.page.keyboard.press('Escape')
  await a.page.waitForSelector('#menu button')
  assert.equal(await a.page.locator('#menu').getByText('Maître du jeu', { exact: true }).count(), 0)
  await a.page.keyboard.press('Escape')
  await a.page.locator('#gmOpen').click()
  await a.page.locator('#gm').waitFor()
  await a.page.locator('#gmTabs').getByText('Joueurs', { exact: true }).click()
  await a.page.locator('#gm .gmList button').first().waitFor()
  await a.page.locator('#gm .gmList').getByText('Astrid', { exact: false }).click()
  const goldInput = () =>
    a.page
      .locator('#gm .gmField')
      .filter({ has: a.page.locator('span', { hasText: /^Or$/ }) })
      .locator('input')
  const goldBefore = await goldInput().inputValue()
  const edits = a.page.locator('#feed').getByText('Le maître du jeu a modifié votre fiche.')
  await goldInput().fill('77')
  await a.page.locator('#gm').getByRole('button', { name: 'Appliquer', exact: true }).click()
  await edits.nth(0).waitFor()
  await a.page.waitForFunction(() => {
    const field = [...document.querySelectorAll('#gm .gmField')].find(
      (el) => el.querySelector('span')?.textContent === 'Or',
    )
    return field?.querySelector('input')?.value === '77'
  })
  await goldInput().fill(goldBefore)
  await a.page.locator('#gm').getByRole('button', { name: 'Appliquer', exact: true }).click()
  await edits.nth(1).waitFor()
  await a.page.waitForFunction((gold) => {
    const field = [...document.querySelectorAll('#gm .gmField')].find(
      (el) => el.querySelector('span')?.textContent === 'Or',
    )
    return field?.querySelector('input')?.value === gold
  }, goldBefore)
  await a.page.locator('#closeGm').click()
  await a.page.locator('#gmOpen').click()
  await a.page.locator('#gmTabs').getByText('Monde', { exact: true }).click()
  await a.page.locator('#gm').getByRole('button', { name: 'No clip', exact: true }).click()
  await a.page
    .locator('#feed')
    .getByText('No clip activé. Espace pour monter, Ctrl pour descendre.')
    .waitFor()
  await a.page.locator('#gm').getByRole('button', { name: 'No clip', exact: true }).click()
  await a.page.locator('#feed').getByText('No clip désactivé.').waitFor()
  await a.page.locator('#closeGm').click()
  await a.page.keyboard.press('Escape')
  if (await a.page.locator('#overlay').isHidden()) await a.page.keyboard.press('Escape')
  await a.page.waitForSelector('#menu button')
  const panelSize = (el) => [el.offsetWidth, el.offsetHeight]
  const menuSize = await a.page.locator('#menu').evaluate(panelSize)
  await a.page.getByText('Graphismes', { exact: true }).dispatchEvent('click')
  assert.equal(await a.page.locator('#menu details[name="presets"]').evaluate((el) => el.open), true)
  assert.equal(await a.page.locator('#menu details[name="custom"]').evaluate((el) => el.open), false)
  for (const name of ['Poulpovort', 'Faible', 'Moyen', 'Élevé', 'Présélections', 'Personnalisé'])
    assert.equal(await a.page.getByText(name, { exact: true }).count(), 1)
  await a.page.getByText('Personnalisé', { exact: true }).click()
  await a.page.locator('#menu details[name="custom"][open]').waitFor()
  const far = a.page.locator('#menu input[name="far"]')
  await far.waitFor()
  await far.evaluate((input) => {
    input.value = '90'
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  assert.equal(await far.inputValue(), '90')
  const savedGraphics = await a.page.evaluate(() => JSON.parse(localStorage.getItem('frostvale-graphics')))
  assert.equal(savedGraphics.mode, 'custom')
  assert.equal(savedGraphics.custom.far, 90)
  assert.deepEqual(await a.page.locator('#menu').evaluate(panelSize), menuSize)
  assert.equal(await a.page.locator('#menu').evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true)
  if (process.env.SHOTS) await a.page.screenshot({ path: process.env.SHOTS + '/graphics.jpg' })
  await a.page.getByText('Faible', { exact: true }).dispatchEvent('click')
  await a.page.getByText('Retour', { exact: true }).dispatchEvent('click')
  await a.page.getByText('Commandes', { exact: true }).dispatchEvent('click')
  await a.page.getByText('Personnage et métiers', { exact: true }).click()
  assert.deepEqual(await a.page.locator('#menu').evaluate(panelSize), menuSize)
  if (process.env.SHOTS) await a.page.screenshot({ path: process.env.SHOTS + '/help.jpg' })
  await a.page.keyboard.press('Escape')
  await a.page.keyboard.press('Escape')
  const shot = async (page, file) => {
    if (!process.env.SHOTS) return
    await page.evaluate(() => window.stepFrame?.())
    await page.screenshot({ path: process.env.SHOTS + '/' + file + '.jpg' })
  }
  const go = async (peer, x, z) => {
    await say(peer.page, '/teleport ' + x + ' ' + z)
    await peer.page.waitForSelector('#near')
  }
  const walkTo = async (peer, x, z) => {
    const name = 'Astrid'
    const opposite = { z: 's', s: 'z', q: 'd', d: 'q' }
    const arrive = 0.7
    const here = () => peer.seen.get(name)
    const step = async (key, hold) => {
      const before = here()
      await peer.page.keyboard.down(key)
      await peer.page.waitForTimeout(hold)
      await peer.page.keyboard.up(key)
      for (let i = 0; i < 12; i++) {
        await peer.page.waitForTimeout(40)
        const next = here()
        if (Math.hypot(next.x - before.x, next.z - before.z) > 0.02) return next
      }
      return here()
    }
    for (let n = 0; n < 48; n++) {
      const start = here()
      const dist = Math.hypot(start.x - x, start.z - z)
      if (dist < arrive) return
      const hold = dist < 2.2 ? 90 : 160
      let moved = false
      for (const key of ['z', 's', 'q', 'd']) {
        const next = await step(key, hold)
        const closer = Math.hypot(next.x - x, next.z - z)
        if (closer < dist - 0.04 || closer < arrive) {
          moved = true
          break
        }
        if (Math.hypot(next.x - start.x, next.z - start.z) > 0.02) await step(opposite[key], hold)
      }
      if (!moved) throw Error('Cannot walk to ' + x + ' ' + z + ' from ' + start.x + ' ' + start.z)
    }
    throw Error('Walk timeout ' + x + ' ' + z)
  }
  const click = async (page, text) =>
    page.locator('#book').getByRole('button', { name: text, exact: true }).click()
  const key = (page, k) => page.keyboard.press(k)
  const { page } = a
  async function playHarvest(item, anim, event, pose, impact, end) {
    const start = b.events.length,
      local = a.events.length
    await page.waitForSelector('#near:enabled')
    await key(page, 'e')
    await page.waitForSelector('#cutting')
    await wait(() => b.seen.get('Astrid')?.anim === anim)
    assert.match(
      await page.locator('#strike').textContent(),
      anim === 'fish' ? /Ferrer/ : anim === 'reap' ? /Faucher/ : /Frapper/,
    )
    if (anim === 'fish') await page.waitForTimeout(420)
    // Watch every beat while Playwright encodes the screenshots.
    await page.evaluate(() => {
      const panel = document.querySelector('#cutting')
      const strike = () => {
        if (panel.hidden) return
        if (
          document.querySelector('#beats .current') &&
          document.querySelector('#rhythm').classList.contains('bullseye')
        )
          document.querySelector('#strike').click()
        requestAnimationFrame(strike)
      }
      strike()
    })
    await shot(page, pose)
    for (let i = 0; i < 3; i++) {
      await page.waitForFunction(
        (i) => /^(perfect|good)$/.test(document.querySelectorAll('#beats i')[i].className),
        i,
      )
      if (i === 0 && process.env.SHOTS) {
        await page.waitForTimeout(140)
        await shot(page, impact)
      }
    }
    await wait(() => a.events.slice(local).some((m) => m.text?.includes(item) && m.text?.includes('Récolte')))
    await wait(() => b.events.slice(start).filter((m) => m.op === event).length === 3)
    if (process.env.SHOTS) await page.waitForTimeout(520)
    await shot(page, end)
  }
  assert.equal(await page.locator('#slots button').count(), 2)
  assert.equal(
    await page.evaluate(
      () =>
        !document.body.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'Digit4', key: "'", bubbles: true, cancelable: true }),
        ),
    ),
    true,
  )
  await key(page, 't')
  assert.equal(await page.locator('.tree').getByText('Charge', { exact: true }).count(), 1)
  await page.locator('.tree').getByText('Charge un ennemi', { exact: false }).waitFor()
  await key(page, 'Escape')
  await key(page, 'F3')
  await page.bringToFront()
  await key(page, 'v')
  await page.waitForSelector('#crosshair')
  const yaw = a.seen.get('Astrid').yaw
  await page.mouse.move(430, 220)
  await page.mouse.move(550, 210)
  await wait(() => Math.abs(b.seen.get('Astrid').yaw - yaw) > 0.1)
  await key(page, 'v')
  await page.waitForSelector('#crosshair', { state: 'hidden' })
  await key(page, 'i')
  await page.getByRole('button', { name: /Duvet de marmotte ×/ }).click()
  await page.locator('.itemPanel').getByText('Duvet de marmotte').waitFor()
  await shot(page, 'bag')
  await key(page, 'Escape')
  await go(a, -3.43, -36)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Sapin'))
  await shot(page, 'forest')
  await playHarvest('Bois de sapin', 'chop', 'woodHit', 'chopping', 'impact', 'timber')
  const wood = a.events.filter((m) => m.text?.includes('Bois de sapin')).at(-1)?.text || ''
  if (!/[2-9] × Bois de sapin/.test(wood)) {
    await go(a, 7.57, -36)
    await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Sapin'))
    await playHarvest('Bois de sapin', 'chop', 'woodHit', 'chopping2', 'impact2', 'timber2')
  }
  await go(a, 5, -5)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Borin'))
  await key(page, 'e')
  await click(page, 'Quêtes')
  await page.locator('#content').getByText('Luge de secours', { exact: true }).waitFor()
  assert.equal(await page.locator('#content .switcher').count(), 0)
  await shot(page, 'borin')
  await key(page, 'Escape')
  await go(a, 7.6, -1.6)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Établi'))
  await key(page, 'e')
  await page.getByRole('button', { name: 'Fabriquer' }).first().click()
  await wait(() => a.events.some((m) => m.text?.includes('Fabrication · Planche polie')))
  await page
    .locator('#content')
    .getByText(/^Bois de sapin \d+\/2$/)
    .waitFor()
  await shot(page, 'workshop')
  await key(page, 'Escape')
  await go(a, 14, -4)
  await page.locator('#near').filter({ hasText: 'Enclume' }).waitFor()
  await key(page, 'e')
  await click(page, 'Équipement')
  await page
    .locator('#content')
    .getByText(/Brise-banquise/)
    .waitFor()
  assert.equal(
    await page
      .locator('#content')
      .getByText(/Étoile des glaces/)
      .count(),
    0,
  )
  await shot(page, 'forge')
  await click(page, 'Tout')
  await page
    .locator('#content')
    .getByText(/Étoile des glaces/)
    .waitFor()
  await click(page, 'Recycler')
  await key(page, 'Escape')
  await go(a, 81.7, 8)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('truites'))
  await playHarvest('Truite givrée', 'fish', 'fishHit', 'cast', 'reel', 'catch')
  assert.equal(a.seen.get('Astrid').x, 81.7)
  await key(page, 'l')
  await page.waitForSelector('.collection .found')
  const windowSize = () => page.locator('#book .panel').evaluate((el) => [el.offsetWidth, el.offsetHeight])
  const dimensions = await windowSize()
  assert.deepEqual(dimensions, menuSize)
  await shot(page, 'fish-book')
  for (const [width, height, file] of [
    [1152, 760, 'album-large'],
    [720, 420, 'album-small'],
  ]) {
    await page.setViewportSize({ width, height })
    for (const selector of ['#pages', '#content'])
      assert.ok(
        await page.locator(selector).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        file + selector,
      )
    await shot(page, file)
  }
  await page.getByRole('button', { name: /Activer les appâts/ }).click()
  await page.getByRole('button', { name: /Désactiver les appâts/ }).waitFor()
  await click(page, 'Lac')
  assert.equal(await page.locator('.collection article').count(), 6)
  await click(page, 'Récompenses')
  await key(page, 'm')
  await click(page, 'Pêcheur')
  await page.locator('#content').getByRole('button', { name: 'Talents', exact: true }).click()
  assert.deepEqual(await windowSize(), dimensions)
  await shot(page, 'trades')
  await key(page, 'f')
  await click(page, 'Tâches')
  await shot(page, 'tasks')
  await key(page, 'k')
  await click(page, 'Panoplies')
  await shot(page, 'sets')
  await key(page, 'Escape')
  await go(a, 34, 8)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Blé'))
  await page.waitForSelector('#near:enabled')
  await shot(page, 'field')
  await playHarvest('Blé solaire', 'reap', 'cropHit', 'reaping', 'sickle', 'stubble')
  const wheat = a.events.filter((m) => m.text?.includes('Blé solaire')).at(-1)?.text || ''
  if (!/[2-9] × Blé solaire/.test(wheat)) {
    await go(a, 38, 8)
    await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Blé'))
    await playHarvest('Blé solaire', 'reap', 'cropHit', 'reaping2', 'sickle2', 'stubble2')
  }
  await go(a, -34, -8)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Seigle'))
  await page.waitForSelector('#near:enabled')
  await playHarvest('Seigle bleu', 'reap', 'cropHit', 'rye', 'rye-impact', 'rye-stubble')
  await go(a, -8.5, -1.6)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Four'))
  await key(page, 'e')
  await page.getByRole('button', { name: 'Fabriquer' }).first().click()
  await wait(() => a.events.some((m) => m.text?.includes('Fabrication · Pain du refuge')))
  await page
    .locator('#content')
    .getByText(/Blé solaire \d\/2/)
    .first()
    .waitFor()
  await key(page, 'Escape')
  await go(a, -10, -8)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Alma'))
  await key(page, 'e')
  await click(page, 'Boutique')
  await page.locator('#content .switcher').waitFor()
  assert.equal(await page.locator('#content .quest').count(), 0)
  await shot(page, 'store')
  await click(page, 'Quêtes')
  assert.equal(await page.locator('#content .switcher').count(), 0)
  await shot(page, 'alma')
  await click(page, 'Valider')
  await page.locator('#gold').filter({ hasText: '38 or' }).waitFor()
  await key(page, 'Escape')
  for (const peer of [a, b]) {
    await go(peer, -4, -2)
    await peer.page.waitForFunction(() => document.querySelector('#near').textContent.includes('Ilwen'))
    await key(peer.page, 'e')
    await peer.page.locator('#bookTitle').filter({ hasText: 'Ilwen' }).waitFor()
  }
  await click(page, 'Déposer')
  await page.locator('#book select').selectOption('plank')
  await page.getByLabel('Prix du lot en or').fill('13')
  await click(page, 'Déposer le lot')
  await b.page.getByRole('button', { name: 'Acheter le lot' }).waitFor()
  await shot(b.page, 'market')
  await click(b.page, 'Acheter le lot')
  await page.locator('#gold').filter({ hasText: '51 or' }).waitFor()
  await click(page, 'Boutique')
  await click(page, 'Acheter · 18 or')
  await page.locator('#gold').filter({ hasText: '33 or' }).waitFor()
  await click(page, 'Vendre')
  await click(page, 'Vendre · 9 or')
  await page.locator('#gold').filter({ hasText: '42 or' }).waitFor()
  await key(b.page, 'Escape')
  await key(b.page, 'i')
  await b.page.getByRole('button', { name: 'Planche polie × 1' }).waitFor()
  await key(page, 'Escape')
  await key(page, 'j')
  await shot(page, 'quests')
  await key(page, 'Escape')
  console.log('Loot, gathering, crafting, quest and multiplayer auction OK')
  await key(b.page, 'Escape')
  await key(page, 'g')
  await click(page, 'Créer un groupe')
  await click(page, 'Inviter')
  await key(b.page, 'g')
  await click(b.page, 'Accepter')
  await page.locator('#allies').getByText(/Mage/).waitFor()
  await shot(page, 'party')
  await key(page, 'Escape')
  await key(b.page, 'Escape')
  await go(a, -5, 11)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Solveig'))
  await shot(page, 'hall')
  await key(page, 'e')
  await page.getByLabel('Nom de la guilde').fill('Les Aurores')
  await click(page, 'Fonder la guilde')
  await click(page, 'Inviter')
  await key(b.page, 'u')
  await click(b.page, 'Accepter')
  await click(page, 'Promouvoir')
  await page
    .locator('#content')
    .getByText(/Officier · Mage/)
    .waitFor()
  await page.locator('#content').evaluate((el) => (el.scrollTop = 0))
  await shot(page, 'guild')
  await key(page, 'Escape')
  await page.locator('#map').click()
  await page.locator('.atlas canvas').waitFor()
  await shot(page, 'atlas-small')
  if (process.env.SHOTS) await page.setViewportSize({ width: 1152, height: 760 })
  await click(page, 'Monde')
  await shot(page, 'atlas')
  await click(page, 'Hall des aventuriers')
  await shot(page, 'atlas-hall')
  await page.locator('.zoneLine').nth(7).click()
  await page.locator('.atlasDetails').filter({ hasText: 'Arbalétrière' }).waitFor()
  await shot(page, 'atlas-zone')
  await page.locator('.atlas canvas').click()
  await page.getByRole('button', { name: /Effacer le repère/ }).waitFor()
  await shot(page, 'waypoint')
  await page.getByRole('button', { name: /Effacer le repère/ }).click()
  await click(page, 'Repaires')
  await page.locator('.mapMini').first().click()
  await shot(page, 'atlas-boss')
  await page.locator('.mapMega').last().click()
  await page.locator('.atlasDetails').filter({ hasText: 'Grotte' }).waitFor()
  await key(page, 'Escape')
  if (process.env.SHOTS) await page.setViewportSize({ width: 720, height: 420 })
  await go(a, 7.57, -36)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Sapin'))
  await playHarvest('Bois de sapin', 'chop', 'woodHit', 'fir', 'fir-impact', 'fir-stump')
  await key(page, 'u')
  await click(page, 'Contrats')
  await page
    .locator('#content')
    .getByText(/Abattre 2 arbres · 1/)
    .waitFor()
  await shot(page, 'contracts')
  await key(page, 'Escape')
  await go(a, -4.43, -43)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Sapin'))
  await page.waitForSelector('#near:enabled')
  await playHarvest('Bois de sapin', 'chop', 'woodHit', 'fir2', 'fir2-impact', 'fir2-stump')
  await go(a, -3, 11)
  await page.waitForFunction(() => document.querySelector('#near').textContent.includes('Solveig'))
  await key(page, 'e')
  await click(page, 'Valider')
  await page
    .locator('#content')
    .getByText(/Coffre/)
    .waitFor()
  await shot(page, 'claimed')
  await click(page, 'Trésorerie')
  await page.getByLabel('Don en or').fill('37')
  await click(page, 'Verser au coffre')
  await page.locator('#gold').filter({ hasText: '5 or' }).waitFor()
  await click(page, 'Maison')
  await click(page, 'Voir la carte')
  await shot(page, 'portal-map')
  await page.locator('#pages').getByRole('button', { name: 'Guilde', exact: true }).click()
  await click(page, 'Maison')
  await click(page, 'Acheter')
  await page.locator('#content').getByText('Maison de guilde', { exact: true }).waitFor()
  await page.locator('#content').getByRole('button', { name: 'Acheter' }).waitFor({ state: 'detached' })
  await key(page, 'Escape')
  await go(a, 18, 13.5)
  await page.locator('#near').filter({ hasText: 'Maison de guilde' }).waitFor()
  await shot(page, 'portal')
  await key(page, 'e')
  await wait(() => a.seen.get('Astrid').instance)
  assert.equal(await page.locator('#book').isHidden(), true)
  await page.locator('#near').filter({ hasText: 'Sortir' }).waitFor()
  await page.waitForTimeout(500)
  await shot(page, 'interior')
  const chest = houseWorld(socialRules.house.chests[1].u, socialRules.house.chests[1].v + 0.95)
  await walkTo(a, chest.x, chest.z)
  await page.locator('#near').filter({ hasText: 'Coffre de guilde' }).waitFor()
  await key(page, 'e')
  await page.locator('#bookTitle').filter({ hasText: 'Coffre de guilde' }).waitFor()
  assert.equal(await page.locator('#pages').getByRole('button', { name: 'Guilde' }).count(), 0)
  await click(page, 'Déposer')
  await page.locator('#content').getByText('Stockage', { exact: true }).waitFor()
  await shot(page, 'residence')
  await click(page, 'Retirer')
  await key(page, 'Escape')
  await page.locator('#book').waitFor({ state: 'hidden' })
  const stairs = houseWorld(socialRules.house.hallSpawn.u, socialRules.house.hallSpawn.v)
  await walkTo(a, stairs.x, stairs.z)
  await shot(page, 'landing')
  await page.locator('#near').filter({ hasText: 'Escalier' }).waitFor()
  await key(page, 'e')
  await page.locator('#menu').getByText('Demandez au chef de guilde').waitFor()
  await shot(page, 'stairs')
  await page.locator('#menu').getByRole('button', { name: 'Fermer', exact: true }).click()
  const exit = houseWorld(socialRules.house.exit.u, socialRules.house.exit.v)
  await walkTo(a, exit.x, exit.z)
  await page.locator('#near').filter({ hasText: 'Sortir' }).waitFor()
  await key(page, 'e')
  await wait(() => !a.seen.get('Astrid').instance)
  await key(page, 'u')
  await b.page.locator('#gold').filter({ hasText: '15 or' }).waitFor()
  await key(page, 'Escape')
  console.log('Party, guild, atlas, wild tree and contracts OK')
  await b.page.context().close()
  await page.waitForSelector('#allies .frame', { state: 'detached' })
  const c = await open('Balin', 2, 2)
  await say(c.page, '/teleport 1.5 33')
  await wait(() => c.seen.get('Garde du Sud')?.kind === 'guard')
  await c.page.waitForTimeout(1000)
  await shot(c.page, 'guard')
  await say(page, '/teleport 0 31')
  await wait(() => c.seen.get('Astrid')?.z === 31)
  await c.page.waitForTimeout(500)
  const nameplate = c.page.locator('#labels div').filter({ hasText: 'Astrid' }).first()
  await nameplate.waitFor()
  const box = await nameplate.boundingBox()
  await c.page.mouse.click(box.x + box.width / 2, box.y + box.height + 35)
  await c.page.locator('#pvp').filter({ hasText: 'Alerte la garde' }).waitFor()
  await shot(c.page, 'pvp')
  await c.page.locator('#pvp').click()
  await wait(() => c.seen.get('Balin').wanted > 0)
  await wait(() =>
    c.events.some((e) => e.op === 'hit' && e.from.startsWith('guard') && e.target === c.seen.get('Balin').id),
  )
  await shot(c.page, 'pursuit')
  await c.page.getByRole('button', { name: 'Revenir à Fort-Givre' }).click()
  await wait(() => c.seen.get('Balin').protected)
  await say(c.page, '/level 2')
  await wait(() => a.seen.get('Balin')?.level === 2)
  await c.page.keyboard.press('t')
  if (process.env.SHOTS) await c.page.setViewportSize({ width: 1280, height: 840 })
  await shot(c.page, 'talents')
  await c.page.locator('.tree button').filter({ hasText: 'Sprint' }).first().click()
  await c.page.waitForSelector('#slots button[data-skill="2"]')
  assert.deepEqual(
    await c.page.locator('#slots button').evaluateAll((nodes) => nodes.map((el) => el.dataset.skill)),
    ['0', '2', 'use'],
  )
  await c.page.keyboard.press('Escape')
  await c.page.keyboard.press('3')
  await wait(() => a.seen.get('Balin')?.speed > 8)
  await say(c.page, '/god')
  await say(c.page, '/teleport 147 -27')
  await wait(() => [...c.mobs.values()].some((m) => m.type === 7 && m.name.includes('impérial')))
  await c.page.waitForTimeout(700)
  await shot(c.page, 'imperial')
  await wait(() => c.seen.get('Balin').swim)
  await c.page.keyboard.down('z')
  await wait(() => c.seen.get('Balin').anim === 'swim')
  await shot(c.page, 'swim')
  await c.page.keyboard.up('z')
  await say(c.page, '/teleport 9 -395')
  await say(c.page, '/spawn 20')
  await wait(() => [...c.mobs.values()].some((m) => m.type === 20))
  await c.page.waitForTimeout(600)
  await shot(c.page, 'sentinel')
  const lair = bosses.variants[0]
  await say(c.page, '/teleport ' + lair.x + ' ' + (lair.z + 2))
  await wait(() => c.seen.get('Balin').z < -30)
  await wait(() => [...c.mobs.values()].some((m) => m.boss && m.type === 0))
  const boss = [...c.mobs.values()].find((m) => m.boss && m.type === 0)
  assert(boss)
  // The boss wanders several metres away from the configured spawn.
  await wait(() => c.seen.get('Balin').cd[2] < 10)
  const current = c.mobs.get(boss.id)
  const spot = Array.from({ length: 16 }, (_, i) => ({
    x: current.x + Math.sin((i * Math.PI) / 8) * 1.5,
    z: current.z + Math.cos((i * Math.PI) / 8) * 1.5,
  })).find((p) => !blocked(p.x, p.z, 0.4) && clearLine(p, current))
  assert(spot)
  await say(c.page, '/teleport ' + spot.x + ' ' + spot.z)
  await wait(() => Math.hypot(c.seen.get('Balin').x - spot.x, c.seen.get('Balin').z - spot.z) < 0.1)
  await key(c.page, 'Tab')
  await key(c.page, 'Tab')
  await c.page.locator('#target strong').filter({ hasText: boss.name }).waitFor()
  await c.page.mouse.move(350, 180)
  await c.page.mouse.down()
  await c.page.mouse.move(455, 252)
  await c.page.mouse.up()
  await c.page.waitForSelector('#slots button[data-skill="0"]:enabled')
  await key(c.page, '1')
  await wait(() => c.mobs.get(boss.id)?.wave > 0)
  await shot(c.page, 'boss')
  await wait(() => c.events.some((m) => m.text?.includes('Couronne de givre')))
  await say(c.page, '/teleport 11 -7')
  await c.page.locator('#near').filter({ hasText: 'Haldor' }).waitFor()
  await key(c.page, 'e')
  await click(c.page, 'Boutique')
  await c.page.locator('#content .entry').filter({ hasText: 'Capuche de peau' }).locator('button').click()
  await wait(() => c.events.some((m) => m.text?.includes('Achat · Capuche')))
  await key(c.page, 'Escape')
  await key(c.page, 'i')
  await c.page.getByRole('button', { name: /Capuche de peau ×/ }).click()
  await c.page.locator('.itemPanel').getByRole('button', { name: 'Équiper' }).click()
  await wait(() => a.seen.get('Balin')?.gear?.head === 'hidehood')
  await key(c.page, 'Escape')
  await c.page.waitForTimeout(400)
  await shot(c.page, 'hood')
  await say(c.page, '/teleport 128 -697')
  await c.page.waitForSelector('#danger')
  await shot(c.page, 'frontier')
  await say(c.page, '/level 10')
  await wait(() => c.seen.get('Balin').level === 10)
  await c.page.mouse.move(455, 252)
  await c.page.mouse.down()
  await c.page.mouse.move(350, 150)
  await c.page.mouse.up()
  await c.page.mouse.move(350, 150)
  await c.page.mouse.down()
  await c.page.mouse.move(350, 82)
  await c.page.mouse.up()
  await wait(() => !c.seen.get('Balin').travelDelay)
  const viewport = c.page.viewportSize()
  await c.page.setViewportSize({ width: 1280, height: 840 })
  for (const [coords, photo] of [
    ['128 -701', 'capital'],
    ['128 -751', 'castle'],
    ['265 66', 'mill'],
  ]) {
    await say(c.page, '/teleport ' + coords)
    await wait(() => c.seen.get('Balin').z === Number(coords.split(' ')[1]))
    await c.page.waitForTimeout(500)
    await shot(c.page, photo)
  }
  if (process.env.SHOTS) {
    // Both orientations of the ramparts are visible above the rooftops.
    await say(c.page, '/teleport 128 -724')
    await wait(() => c.seen.get('Balin').z === -724)
    const toggleFlight = async (enabled) => {
      await c.page.locator('#gmOpen').click()
      await c.page.locator('#gmTabs').getByText('Monde', { exact: true }).click()
      await c.page.locator('#gm').getByRole('button', { name: 'No clip', exact: true }).click()
      await wait(() => c.seen.get('Balin').noclip === enabled)
      await c.page.locator('#closeGm').click()
    }
    await toggleFlight(true)
    await c.page.keyboard.down('Space')
    await wait(() => c.seen.get('Balin').y >= 68)
    await c.page.keyboard.up('Space')
    await c.page.mouse.move(350, 82)
    await c.page.mouse.down()
    await c.page.mouse.move(350, 250)
    await c.page.mouse.up()
    await c.page.waitForTimeout(500)
    await shot(c.page, 'ramparts')
    await c.page.mouse.down()
    await c.page.mouse.move(350, 82)
    await c.page.mouse.up()
    await toggleFlight(false)
  }
  await say(c.page, '/teleport 126 -732')
  await c.page.locator('#near').filter({ hasText: 'Relais' }).waitFor()
  await key(c.page, 'e')
  await c.page.locator('.atlasList button').filter({ hasText: 'Fort-Givre' }).click()
  await c.page.getByRole('button', { name: 'Voyager · Fort-Givre' }).waitFor()
  await shot(c.page, 'relay')
  await click(c.page, 'Voyager · Fort-Givre')
  await wait(() => c.seen.get('Balin').z === 24)
  await c.page.mouse.move(350, 82)
  await c.page.mouse.down()
  await c.page.mouse.move(350, 150)
  await c.page.mouse.up()
  await c.page.setViewportSize(viewport)
  await say(c.page, '/teleport 0 249')
  await c.page.locator('#raid').filter({ hasText: 'Désastroïde' }).waitFor()
  await c.page.waitForTimeout(400)
  await shot(c.page, 'vesper')
  await say(c.page, '/teleport 119 -59')
  await c.page.locator('#near').filter({ hasText: 'Grotte' }).waitFor()
  await c.page.waitForTimeout(500)
  await shot(c.page, 'waterfall')
  await key(c.page, 'e')
  await c.page.locator('#raid').filter({ hasText: 'Poulpocalypse' }).waitFor()
  await c.page.waitForTimeout(500)
  await shot(c.page, 'abyss')
  await key(c.page, 'c')
  await c.page.locator('#content .legend p').filter({ hasText: 'Grotte des marées' }).first().waitFor()
  await shot(c.page, 'cave-map')
  await key(c.page, 'Escape')
  await key(c.page, 'e')
  await wait(() => !c.seen.get('Balin').instance)
  await say(c.page, '/teleport 33 8')
  await wait(() => c.seen.get('Balin').z === 8)
  await key(c.page, 'f')
  await click(c.page, 'Révoquer')
  await c.page.getByRole('button', { name: 'Invoquer', exact: true }).first().click()
  await c.page.locator('#content .subnav').getByText('Talents', { exact: true }).click()
  await c.page.locator('#content .entry').filter({ hasText: 'Cueillette' }).locator('button').click()
  await click(c.page, 'Tâches')
  await c.page.locator('#content .entry').filter({ hasText: 'Récolter' }).locator('button').click()
  await key(c.page, 'Escape')
  await wait(() => c.seen.get('Boule')?.anim === 'gather')
  await shot(c.page, 'pet-gather')
  await wait(() => c.events.some((e) => e.text?.includes('Boule a récolté')))
  await key(c.page, 'f')
  await c.page
    .locator('#content .entry')
    .filter({ hasText: 'Récolter' })
    .getByRole('button', { name: 'Désactiver' })
    .click()
  await key(c.page, 'Escape')
  await say(c.page, '/time 0')
  await wait(() => c.events.some((e) => e.text?.includes('Heure du monde')) && a.page.hour < 1)
  await a.page.evaluate(() => window.stepFrame?.())
  await a.page.waitForFunction(() => {
    window.stepFrame?.()
    return document.getElementById('time').textContent.startsWith('00')
  })
  await inspectBag(c.page, shot)
  assert.equal(errors.length, 0)
  console.log('Three heroes, chat, shared combat, sprint, night and menu OK')
} finally {
  server.kill()
  await browser?.close()
}
