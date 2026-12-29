/** Takes the screenshots of the documentation. See docs/installation/documentation.md. */
import { rename, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { chromium } from 'playwright'
import sharp from 'sharp'
import { shots } from './shots.js'

const BASE_URL = process.env.BASE_URL ?? 'http://localhost:8080'
const OUT = process.env.OUT_DIR ?? '/images'
/** IGN can take 20 s per block when busy. */
const LOAD_TIMEOUT = 240_000
/** No request for this long means that the maps have finished loading, ms. */
const QUIET = 1500
const PAGES = {
  empty: { viewport: { width: 1440, height: 960 } },
  desktop: { viewport: { width: 1440, height: 960 } },
  mobile: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true },
}

const names = shots.map((s) => s.name)
const wanted = process.argv.slice(2)
if (wanted.includes('--help') || wanted.includes('-h')) {
  console.log('Usage: screenshots [all | --list | NAME...]')
  process.exit(0)
}
if (wanted.includes('--list')) {
  for (const s of shots) console.log(`${s.name.padEnd(14)} ${s.about}`)
  process.exit(0)
}
const unknown = wanted.filter((n) => n !== 'all' && !names.includes(n))
if (unknown.length) {
  console.error(`Unknown screenshot: ${unknown.join(', ')}\nValid names: all, ${names.join(', ')}`)
  process.exit(2)
}
const chosen = !wanted.length || wanted.includes('all') ? shots : shots.filter((s) => wanted.includes(s.name))

const pause = (ms) => new Promise((done) => setTimeout(done, ms))

/** Follows the requests of a context, workers and service worker included. */
function watchNetwork(context) {
  const running = new Set()
  let last = Date.now()
  context.on('request', (r) => { running.add(r); last = Date.now() })
  const end = (r) => { running.delete(r); last = Date.now() }
  context.on('requestfinished', end)
  context.on('requestfailed', end)
  return () => running.size === 0 && Date.now() - last > QUIET
}

/** Waits until nothing loads any more and two pictures in a row are identical. */
async function settle({ page, isQuiet }) {
  const limit = Date.now() + LOAD_TIMEOUT
  let before = null
  while (Date.now() < limit) {
    if (isQuiet() && !(await page.getByText('Chargement du relief…').first().isVisible())) {
      const problem = page.getByRole('alert').first()
      if (await problem.isVisible()) throw new Error(`the page shows an error: ${await problem.innerText()}`)
      const now = await page.screenshot()
      if (before?.equals(now)) return
      before = now
    }
    await pause(400)
  }
  throw new Error('the page never finished loading')
}

/** Without working 3D the image would be an empty frame that looks like a success. */
async function checkScenes(page) {
  const canvases = await page.locator('.scene-host canvas').all()
  if (canvases.length !== 1) throw new Error(`expected one 3D view, found ${canvases.length}`)
  for (const canvas of canvases) {
    const image = await canvas.screenshot()
    const { width, height } = await sharp(image).metadata()
    // The middle only: a narrow hike leaves wide white margins on both sides of the terrain
    const middle = { left: Math.round(width * 0.35), top: Math.round(height * 0.2), width: Math.round(width * 0.3), height: Math.round(height * 0.35) }
    const { entropy } = await sharp(await sharp(image).extract(middle).toBuffer()).stats()
    if (entropy < 3) throw new Error(`a 3D view looks blank (entropy ${entropy.toFixed(1)})`)
  }
}

async function openPage(browser, kind) {
  const context = await browser.newContext({
    ...PAGES[kind], deviceScaleFactor: 2, locale: 'fr-FR', timezoneId: 'Europe/Paris', reducedMotion: 'reduce', colorScheme: 'light',
  })
  const isQuiet = watchNetwork(context)
  const page = await context.newPage()
  page.on('pageerror', (e) => console.warn(`  page error: ${e.message}`))
  const opened = { page, context, isQuiet }
  try {
    await page.goto(BASE_URL)
    if (kind !== 'empty') {
      await page.getByRole('button', { name: /Essayer l’exemple/ }).click()
      await page.getByText(/^Trace affichée/).waitFor({ timeout: LOAD_TIMEOUT })
    }
    await page.evaluate(() => document.fonts.ready)
    await settle(opened)
    if (kind !== 'empty') {
      await checkScenes(page)
      if (await page.getByText(/OpenStreetMap n’a pas répondu/).isVisible()) {
        console.warn('  OpenStreetMap did not answer: the images show a notice about it. Try again later.')
      }
    }
    return opened
  } catch (e) {
    await context.close()
    throw e
  }
}

/** Common frame of several elements, with a little air around it. */
async function frame(page, locators) {
  const boxes = await Promise.all(locators.map((l) => l.boundingBox()))
  if (boxes.includes(null)) throw new Error('an element to photograph is hidden')
  const air = 12
  const x = Math.max(0, Math.min(...boxes.map((b) => b.x)) - air)
  const y = Math.max(0, Math.min(...boxes.map((b) => b.y)) - air)
  const { width, height } = page.viewportSize()
  return {
    x, y,
    width: Math.min(width, Math.max(...boxes.map((b) => b.x + b.width)) + air) - x,
    height: Math.min(height, Math.max(...boxes.map((b) => b.y + b.height)) + air) - y,
  }
}

async function take(shot, opened) {
  const { page } = opened
  page.setDefaultTimeout(15_000)
  const target = await shot.take(page)
  // Nothing should look hovered
  await page.mouse.move(0, 0)
  await settle(opened)
  const png = Array.isArray(target)
    ? await page.screenshot({ clip: await frame(page, target) })
    : await (target ?? page).screenshot()
  const image = await sharp(png).webp({ quality: 82, effort: 6 }).toBuffer()
  // Written aside then renamed: a failure never leaves a broken or missing image
  const file = path.join(OUT, `${shot.name}.webp`)
  await writeFile(`${file}.tmp`, image)
  await rename(`${file}.tmp`, file)
  await page.keyboard.press('Escape')
  return image.length
}

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
const pages = new Map()
const failed = []
console.log(`${chosen.length} screenshot(s) of ${BASE_URL}`)
for (const shot of chosen) {
  const start = Date.now()
  try {
    if (!pages.has(shot.page)) pages.set(shot.page, await openPage(browser, shot.page))
    const size = await take(shot, pages.get(shot.page))
    console.log(`  ok      ${shot.name.padEnd(14)} ${Math.round(size / 1024)} kB, ${Math.round((Date.now() - start) / 1000)} s`)
  } catch (e) {
    failed.push(shot.name)
    console.error(`  FAILED  ${shot.name}: ${e.message}`)
    // The page may be in any state: the next shot starts from a new one
    await pages.get(shot.page)?.context.close()
    pages.delete(shot.page)
  }
}
await browser.close()
if (failed.length) {
  console.error(`Not updated: ${failed.join(', ')}. The previous images, if any, were kept.`)
  process.exit(1)
}
