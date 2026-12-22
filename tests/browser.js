import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
const server = spawn(process.execPath, ['server/index.js'], {
  env: { ...process.env, PORT: '0', HOST: '127.0.0.1', FROSTVALE_DEV: '1' },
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
    page.setDefaultTimeout(90000)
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
        } else events.push(m)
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
    assert.equal(await page.locator('#player').textContent(), name)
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
  await a.page.getByText('Commandes', { exact: true }).dispatchEvent('click')
  await a.page.keyboard.press('Escape')
  await a.page.keyboard.press('Escape')
  await b.page.context().close()
  const c = await open('Balin', 2, 2)
  await c.page.keyboard.press('3')
  await wait(() => a.seen.get('Balin')?.speed > 8)
  await say(c.page, '/time 0')
  await wait(() => c.events.some((e) => e.text?.includes('Heure du monde')) && a.page.hour < 1)
  await a.page.evaluate(() => window.stepFrame?.())
  await a.page.waitForFunction(() => {
    window.stepFrame?.()
    return document.getElementById('time').textContent.startsWith('00')
  })
  assert.equal(errors.length, 0)
  console.log('Three heroes, chat, shared combat, sprint, night and menu OK')
} finally {
  server.kill()
  await browser?.close()
}
