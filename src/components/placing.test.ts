import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { effectScope, type EffectScope } from 'vue'
import { usePlacing, type Target } from './placing'

/** The only section lies right of x = 100. */
const aim = (x: number): Target | null => (x > 100 ? { id: 'a', sample: 7 } : null)
const drop = vi.fn()
let scope: EffectScope
let placing: ReturnType<typeof usePlacing>
const button = { setPointerCapture() {} }
const pointer = (x: number, y = 0) =>
  ({ clientX: x, clientY: y, pointerId: 1, isPrimary: true, button: 0, currentTarget: button, stopPropagation: vi.fn() }) as unknown as PointerEvent
const press = (x: number) => dispatchEvent(new MouseEvent('pointerdown', { clientX: x }))

beforeEach(() => {
  drop.mockClear()
  scope = effectScope()
  placing = scope.run(() => usePlacing({ aim, drop }))!
})
afterEach(() => scope.stop())

function drag(to: number) {
  placing.button.pointerdown(pointer(0))
  placing.button.pointermove(pointer(to))
}
function release(at: number) {
  placing.button.pointerup(pointer(at))
  placing.button.click(pointer(at))
}

it('puts the walker down where it is dragged', () => {
  drag(150)
  expect(placing.mode.value).toBe('dragging')
  expect(placing.target.value?.id).toBe('a')
  release(150)
  expect(drop).toHaveBeenCalledExactlyOnceWith({ id: 'a', sample: 7 })
  expect(placing.mode.value).toBe('idle')
})
it('goes back to its button when released away from a section', () => {
  drag(50)
  release(50)
  expect(drop).not.toHaveBeenCalled()
  expect(placing.mode.value).toBe('idle')
})
it('can be picked up with a click and put down with another', () => {
  placing.button.pointerdown(pointer(0))
  release(2)
  expect(placing.mode.value).toBe('held')
  // Nothing there: still held
  press(50)
  placing.mapClick(pointer(50))
  expect(placing.mode.value).toBe('held')
  // End of a drag that turned the map
  press(20)
  placing.mapClick(pointer(150))
  expect(drop).not.toHaveBeenCalled()
  press(150)
  placing.mapClick(pointer(151))
  expect(drop).toHaveBeenCalledOnce()
  expect(placing.mode.value).toBe('idle')
})
it('is given up with Escape, during a drag too', () => {
  drag(150)
  dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  expect(placing.mode.value).toBe('idle')
  release(150)
  expect(drop).not.toHaveBeenCalled()
  expect(placing.mode.value).toBe('idle')
})
