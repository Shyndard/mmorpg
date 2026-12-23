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

  const c=await open('Balin',2,2)
  await inspectBag(c.page,async (p,name)=>p.screenshot({path:'/private/tmp/frost-shots/'+name+'.jpg'}))
  assert.equal(errors.length,0)
} finally {
  server.kill()
  await browser?.close()
}
