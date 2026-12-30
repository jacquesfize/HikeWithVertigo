import { afterEach, expect, it, vi } from 'vitest'
import { useFullscreen } from './fullscreen'

const { expanded, enter, leave } = useFullscreen()
const root = document.documentElement
let current: Element | null = null
function browserAllows(allowed: boolean) {
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => current })
  root.requestFullscreen = async () => {
    if (!allowed) throw new TypeError('refused')
    current = root
  }
  document.exitFullscreen = vi.fn(async () => { current = null })
}
const escape = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

afterEach(async () => {
  await leave()
  current = null
})

it('covers the page even when the browser refuses, and Escape closes it', async () => {
  browserAllows(false)
  await enter()
  expect(expanded.value).toBe(true)
  expect(root.classList.contains('map-expanded')).toBe(true)
  escape()
  expect(expanded.value).toBe(false)
  expect(root.classList.contains('map-expanded')).toBe(false)
})
it('follows the browser when it leaves full screen by itself', async () => {
  browserAllows(true)
  await enter()
  current = null
  document.dispatchEvent(new Event('fullscreenchange'))
  expect(expanded.value).toBe(false)
})
it('leaves full screen with the button', async () => {
  browserAllows(true)
  await enter()
  await leave()
  expect(document.exitFullscreen).toHaveBeenCalledOnce()
  expect(expanded.value).toBe(false)
})
it('does not stay in full screen when closed before the browser answered', async () => {
  browserAllows(true)
  let answer = () => {}
  root.requestFullscreen = () => new Promise((done) => {
    answer = () => { current = root; done() }
  })
  const opening = enter()
  await leave()
  answer()
  await opening
  expect(document.fullscreenElement).toBe(null)
})
