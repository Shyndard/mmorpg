import assert from 'node:assert/strict'
import { Simulation } from '../server/sim.js'
import { mounts } from '../shared/mounts.js'
import social from '../config/social.json' with { type: 'json' }
import { server, setLevel } from '../server/data.js'

// Supply an entitlement only to the isolated simulation behind this Playwright page.
export async function inspectGm(browser, url, shot) {
  const sim = new Simulation()
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })
  const errors = []
  const actions = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.resolve()
  })
  let client
  await page.routeWebSocket('**/*', (socket) => {
    client = sim.connect((msg) => socket.send(JSON.stringify(msg)), false, undefined, 'staff', [
      'game-master',
    ])
    socket.onMessage((data) => {
      const msg = JSON.parse(data)
      if (msg.op === 'gm') actions.push(msg.action)
      sim.receive(client, msg)
    })
    socket.onClose(() => sim.disconnect(client))
  })
  const capacity = server.maxPlayers
  const tick = setInterval(() => sim.tick(), 1000 / server.tickRate)
  try {
    await page.goto(url + '/?quality=0')
    await page.locator('#loading').waitFor({ state: 'hidden' })
    await page.locator('#name').fill('Solstice')
    await page.locator('#enter').dispatchEvent('click')
    await page.locator('#gmOpen').waitFor()
    await page.keyboard.press('F3')
    await page.locator('#debug').waitFor()
    await page.keyboard.press('F3')
    await page.locator('#debug').waitFor({ state: 'hidden' })
    const hero = sim.players.get(client.id)
    const panel = page.locator('#gm')
    const press = (name) => panel.getByRole('button', { name, exact: true }).click()
    const selected = (id) => panel.locator('#' + id + '[aria-pressed=true]').waitFor()
    await page.keyboard.press('h')
    await page.locator('.mountInfo h3').filter({ hasText: 'Dragon du firmament' }).waitFor()
    assert.deepEqual(await page.locator('.mountList button b').allTextContents(), ['Dragon du firmament'])
    // A role change can arrive while the journal is open and the hero is on foot.
    hero.gm = false
    await page.locator('.emptyCollection').waitFor()
    await page.locator('#debug').waitFor({ state: 'hidden' })
    assert.equal(await page.locator('.mountJournal :is(img,canvas,.mountActions)').count(), 0)
    hero.gm = true
    await page.locator('.mountList img[src]').evaluate((img) => img.decode())
    await shot(page, 'dragon-journal')
    await page.locator('.mountActions .primary').click()
    await page.locator('#quickMount[aria-pressed=true]').waitFor()
    assert.equal(mounts[hero.mount].id, 'dragon')
    await shot(page, 'dragon')
    await page.keyboard.press('r')
    await page.locator('#quickMount[aria-pressed=false]').waitFor()
    const capePortrait = await page.locator('#face').getAttribute('src')
    await page.keyboard.press('F4')
    await selected('gmCape')
    await panel.getByText('1 en ligne').waitFor()
    await page.keyboard.press('F3')
    await page.locator('#debug').waitFor()
    await shot(page, 'gm-world')
    await page.keyboard.press('F3')
    await page.locator('#debug').waitFor({ state: 'hidden' })
    assert.ok(await panel.locator('#gmBody').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
    await press('Plélan-le-Grand')
    await page.locator('#location').filter({ hasText: 'Plélan-le-Grand' }).waitFor()
    assert.equal(hero.world, 'plelan')
    await shot(page, 'plelan')
    await page.keyboard.press('c')
    await page.locator('.atlas canvas').waitFor()
    assert.equal(await page.locator('.atlas').getByText('Hall des aventuriers').count(), 0)
    await shot(page, 'plelan-atlas')
    await page.keyboard.press('Escape')
    await page.keyboard.press('F4')
    await selected('gmCape')
    assert.ok(await panel.locator('#gmBody').evaluate((el) => el.scrollHeight <= el.clientHeight + 1))
    await press('Forges de Paimpont')
    await page.locator('#chat').getByText('Téléportation effectuée.', { exact: false }).last().waitFor({ state: 'attached' })
    assert.deepEqual([hero.x, hero.z], [-2138.3, 5.2])
    await press('Paimpont')
    await page.locator('#location').filter({ hasText: /^Paimpont$/ }).waitFor()
    assert.deepEqual([hero.x, hero.z], [-4633, -2972.8])
    await press('La Grotte')
    await page.locator('#location').filter({ hasText: 'Grotte Notre-Dame de Paimpont' }).waitFor()
    assert.deepEqual([hero.x, hero.z], [-5052.5, -3424.6])
    await press('Retour à Frostvale')
    await page.locator('#location').filter({ hasText: 'Fort-Givre' }).waitFor()
    assert.equal(hero.world, 'frostvale')
    await page.keyboard.press('F4')
    await selected('gmCape')
    const draft = panel.getByPlaceholder('Message à tout le serveur')
    await draft.fill('Un message en préparation')
    await press('Personnage')
    await selected('gmClassic')
    assert.equal(hero.gmCape, false)
    assert.equal(hero.gm, true)
    assert.notEqual(await page.locator('#face').getAttribute('src'), capePortrait)
    await panel.locator('#gm-god').click()
    await panel.locator('#gm-god[aria-checked=true]').waitFor()
    assert.equal(await draft.inputValue(), 'Un message en préparation')
    await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    await shot(page, 'gm-classic')
    await page.keyboard.press('F4')
    await selected('gmClassic')
    await press('Cape MJ')
    await selected('gmCape')
    assert.equal(hero.gmCape, true)
    await panel.locator('#gm-noclip').click()
    await panel.locator('#gm-noclip[aria-checked=true]').waitFor()
    assert.equal(hero.noclip, true)
    await press('Pouvoirs')
    await panel.locator('#gm-hidden').waitFor()
    await shot(page, 'gm-powers')
    assert.ok(await panel.locator('#gmBody').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await panel.locator('#gm-hidden').click()
    await panel.locator('#gm-hidden[aria-checked=true]').waitFor()
    assert.equal(hero.hidden, true)
    await panel.locator('#gm-frost').click()
    await page.locator('#gmPowers').waitFor()
    assert.equal(await page.locator('#gmPowers button').count(), 3)
    await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'hidden' })
    await shot(page, 'gm-hud')
    await page.keyboard.press('F4')
    await panel.waitFor()
    await press('Monde')
    await press('Soigner tous')
    await press('Annuler')
    assert.ok(!actions.includes('healAll'))
    // Freeze movement after one populated tick to measure the directory separately from world rendering.
    clearInterval(tick)
    if (process.env.STEP_FRAMES === '1')
      await page.evaluate(() => {
        const draw = window.requestAnimationFrame.bind(window)
        let pending
        window.requestAnimationFrame = (fn) => {
          if (fn.name !== 'frame') return draw(fn)
          pending = fn
        }
        window.stepFrame = () => pending?.(performance.now())
      })
    server.maxPlayers = 500
    const names = ['Aëlys', 'Alban', 'Aldric', 'Ambrine', 'Anaëlle', 'Andorin', 'Anja', 'Armel']
    const letters = []
    for (let i = 0; i < 499; i++) {
      const peer = sim.connect(
        (msg) => {
          if (msg.op === 'log') letters.push([i, msg.text])
        },
        false,
        undefined,
        'account' + i,
      )
      sim.receive(peer, {
        op: 'join',
        name: names[i] || 'Voyageur ' + i,
        job: i % 4,
        race: 0,
        color: '#306ad0',
        delta: true,
        stream: 2,
      })
      const other = sim.players.get(peer.id)
      if (i === 0) for (let n = 0; n < 6; n++) peer.safety.signal('impossible', performance.now())
      setLevel(other, 1 + ((i * 3) % 10))
      const guild = [
        'Les Veilleurs',
        'Aurore',
        'Gardiens du col',
        'Le Refuge',
        'Les Arpenteurs',
        'La Vigie',
        'Les Astres',
        'Vent du Nord',
      ][i]
      if (guild) {
        const hall = sim.npcs.get(social.hall)
        Object.assign(other, { x: hall.x, y: hall.y, z: hall.z })
        sim.receive(peer, { op: 'social', kind: 'guild', action: 'create', name: guild })
      }
      other.x = -300 + (i % 24) * 25
      other.z = -300 + ((i * 11) % 24) * 25
      if (i === 1) other.wantedUntil = sim.time + 60
      if (i === 2) other.hp = 0
      if (i === 4) other.hp = Math.floor(other.maxHp * 0.42)
    }
    sim.tick()
    await press('Sécurité')
    const cases = panel.locator('.gmCase')
    await cases.first().waitFor()
    assert.equal(await cases.count(), 8)
    await shot(page, 'gm-security')
    await panel.locator('#gmSearch').fill('Aëlys')
    await panel.getByText('1 dossier', { exact: true }).waitFor()
    await cases.first().click()
    await panel.getByText('Action invalide ou interdite × 6').waitFor()
    await shot(page, 'gm-security-detail')
    await press('Avertir')
    await panel.getByLabel('Motif', { exact: true }).selectOption('conduct')
    await press('Confirmer')
    await panel.getByText('Avertissement', { exact: true }).waitFor()
    assert(letters.some(([i, text]) => i === 0 && text.startsWith('Avertissement')))
    await press('Joueurs')
    const rows = panel.locator('.gmRecord')
    await panel.getByText('1–8 sur 500').waitFor()
    assert.equal(await rows.count(), 8)
    await shot(page, 'gm-players')
    await press('Page suivante')
    await panel.getByText('9–16 sur 500').waitFor()
    await rows.first().click()
    await press('‹ Retour')
    await panel.getByText('9–16 sur 500').waitFor()
    const search = panel.locator('#gmSearch')
    await search.fill('aelys')
    await panel.getByText('1–1 sur 1').waitFor()
    await rows.first().click()
    await panel.getByPlaceholder('Écrire à Aëlys').fill('Besoin d’aide ?')
    await press('Envoyer')
    await panel.getByText('Message envoyé à Aëlys.').waitFor()
    assert.deepEqual(
      letters.filter(([, text]) => text.includes('Besoin')),
      [[0, 'Solstice · Besoin d’aide ?']],
    )
    await shot(page, 'gm-detail')
    await press('Invincibilité')
    await panel.locator('.gmTitle').filter({ hasText: 'Invincible' }).waitFor()
    assert.ok(!actions.includes('editPlayer'))
    await press('Fiche')
    await panel.getByLabel('Or', { exact: true }).fill('50')
    await press('‹ Retour')
    await press('Annuler')
    await press('Appliquer')
    await panel.getByText('Aëlys a été modifié.').waitFor()
    await press('‹ Retour')
    assert.equal(await search.inputValue(), 'aelys')
    await search.fill('introuvable')
    await press('Effacer les filtres')
    await panel.getByLabel('Filtrer').selectOption('wanted')
    await panel.getByText('Alban', { exact: true }).waitFor()
    await panel.getByText('1–1 sur 1').waitFor()
    await press('Monde')
    await press('Joueurs à terre')
    await panel.getByText('Aldric', { exact: true }).waitFor()
    await panel.getByLabel('Filtrer').selectOption('all')
    await panel.getByText('1–8 sur 500').waitFor()
    await press('Guildes')
    await panel.getByText('Les Veilleurs', { exact: true }).waitFor()
    await shot(page, 'gm-guilds')
    await search.fill('aelys')
    await panel.getByText('1–1 sur 1').waitFor()
    await rows.first().click()
    await press('Membres')
    await press('Voir le joueur')
    await press('Voir la guilde')
    await panel.locator('.gmTitle').filter({ hasText: 'Les Veilleurs' }).waitFor()
    await press('Stats')
    await panel.getByText('Activité du royaume').waitFor()
    await shot(page, 'gm-stats')
    for (const [width, height] of [
      [720, 420],
      [390, 740],
    ]) {
      await page.setViewportSize({ width, height })
      await press('Sécurité')
      await cases.first().waitFor()
      await shot(page, 'gm-security-' + width)
      assert.ok(await panel.locator('#gmBody').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      await press('Monde')
      await shot(page, 'gm-' + width)
      await press('Joueurs')
      await panel.getByText('1–8 sur 500').waitFor()
      await shot(page, 'gm-players-' + width)
      assert.ok(await panel.locator('#gmBody').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      await rows.first().click()
      await panel.locator('.gmOverview').waitFor()
      await shot(page, 'gm-detail-' + width)
      await panel.getByLabel('Rubrique').selectOption('sheet')
      await panel.getByLabel('Or', { exact: true }).waitFor()
      assert.ok(await panel.locator('#gmBody').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    }
    assert.deepEqual(errors, [])
  } finally {
    server.maxPlayers = capacity
    clearInterval(tick)
    await page.close()
  }
}
