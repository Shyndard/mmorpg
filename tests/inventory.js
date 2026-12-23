import { strict as assert } from 'node:assert'
import { items } from '../shared/items.js'

// Use the normal GM and player interfaces on the browser suite's temporary server.
export async function inspectBag(page, shot) {
  await page.setViewportSize({ width: 1280, height: 840 })
  await page.locator('#gmOpen').click()
  await page.locator('#gmTabs').getByText('Joueurs', { exact: true }).click()
  await page.locator('#gm .gmList').getByText('Balin', { exact: false }).click()
  const gm = page.locator('#gm')
  await gm.getByRole('button', { name: 'Sac', exact: true }).click()
  await gm.getByLabel('Objet', { exact: true }).evaluate((select) => {
    const bar = select.parentElement
    const amount = bar.querySelector('input')
    const add = bar.querySelector('button')
    // Start from an empty editor, even if a companion already gathered logs.
    const existing = bar.parentElement.querySelector('.gmBag')
    while (existing.querySelector('button')) existing.querySelector('button').click()
    for (const [index, option] of [...select.options].entries()) {
      select.value = option.value
      amount.value = String(option.value === 'log' ? 9999 : index % 3 ? (index % 55) + 2 : 1)
      add.click()
    }
  })
  const edits = page.locator('#feed').getByText('Le maître du jeu a modifié votre fiche.')
  const before = await edits.count()
  await gm.getByRole('button', { name: 'Appliquer', exact: true }).click()
  await edits.nth(before).waitFor()
  await page.locator('#closeGm').click()
  await page.keyboard.press('i')
  const cells = page.locator('.bagSlot')
  const panel = page.locator('.itemPanel')
  await cells.first().waitFor()
  assert.equal(await cells.count(), Object.keys(items).length)
  await cells.locator('img').evaluateAll((images) => Promise.all(images.map((image) => image.decode())))
  assert.equal(
    await cells.locator('img').evaluateAll((images) => new Set(images.map((el) => el.src)).size),
    Object.keys(items).length,
  )
  const slot = (id) => page.locator('.bagSlot[data-item="' + id + '"]')
  await slot('log').click()
  await panel.locator('summary').click()
  await shot(page, 'bag-full')
  await slot('log').focus()
  await page.keyboard.press('End')
  await page.waitForSelector('.bagSlot:last-child[aria-pressed=true]')
  await page.keyboard.press('ArrowLeft')
  assert.equal(await cells.nth(-2).getAttribute('aria-pressed'), 'true')
  await page.locator('.bagTabs').getByText('Équipement', { exact: true }).click()
  assert.equal(await cells.count(), Object.values(items).filter((s) => s.slot).length)
  await page.getByLabel('Trier les objets').selectOption('quality')
  await cells.first().click()
  await shot(page, 'bag-gear')
  await page.locator('.bagTabs').getByText('Tout', { exact: true }).click()
  const search = page.getByLabel('Rechercher dans le sac')
  await search.fill('inexistant')
  await page.locator('.emptyBag').waitFor()
  await search.fill('ecailles')
  assert.equal(await cells.count(), 1)
  await slot('scale').waitFor()
  await search.fill('')
  await page.locator('.bagTabs').getByText('Provisions', { exact: true }).click()
  await slot('tea').click()
  await panel.getByRole('button', { name: 'Barre · 5' }).click()
  await slot('tea').locator('kbd').waitFor()
  await panel.getByRole('button', { name: 'Retirer de la barre' }).click()
  await slot('tea').locator('kbd').waitFor({ state: 'detached' })
  await page.locator('.bagTabs').getByText('Tout', { exact: true }).click()
  await cells.first().click()
  for (const [width, height] of [
    [720, 420],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    await shot(page, 'bag-' + width)
    for (const selector of ['#content', '#pages', '.bagTabs', '.bagScroll', '.itemPanel']) {
      assert(
        await page.locator(selector).evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        selector + ' width ' + width,
      )
    }
  }
  await page.keyboard.press('Escape')
  await page.keyboard.press('k')
  const hero = page.locator('.fittingRoom canvas')
  await hero.waitFor()
  await page.getByRole('button', { name: 'Tourner à droite' }).click()
  const head = page.locator('[data-slot=head]')
  await head.click()
  await slot('deepstudhood').click()
  await page.locator('.tryItem').getByText('Équiper', { exact: true }).click()
  await head.locator('img').waitFor()
  await page.locator('[data-slot=head][title*=cloutée]').waitFor()
  await head.click()
  await slot('fangs').click()
  for (const [width, height] of [
    [390, 844],
    [720, 420],
    [1280, 840],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(350)
    await shot(page, 'wardrobe-' + width)
    assert(await page.locator('.wardrobe').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  }
  assert(
    await hero.evaluate(
      (el) =>
        el.width > 0 &&
        el
          .getContext('2d')
          .getImageData(0, 0, el.width, el.height)
          .data.some((value) => value),
    ),
  )
  await page.locator('.tryItem').getByText('Annuler').click()
  await head.click()
  await page.locator('.tryItem').getByText('Retirer').click()
  await head.locator('svg').waitFor()
  await page.keyboard.press('Escape')
}
