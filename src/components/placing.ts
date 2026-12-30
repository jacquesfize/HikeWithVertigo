import { onScopeDispose, ref, shallowRef } from 'vue'

/** A press that moves further than this is a drag, pixels. */
const DRAG = 6

/** Section under the walker, and the sample of the trail closest to it when known. */
export interface Target { id: string; sample?: number }

/**
 * The walker taken from its button and put down on a section of the map. Either dragged there, or picked up
 * with a click and put down with another one; in between the map can still be turned and zoomed.
 */
export function usePlacing(options: { aim(x: number, y: number): Target | null; drop(target: Target): void }) {
  /** `held`: picked up with a click. */
  const mode = ref<'idle' | 'dragging' | 'held'>('idle')
  /** Where the walker is on screen; null until the pointer has moved. */
  const at = shallowRef<{ x: number; y: number } | null>(null)
  const target = shallowRef<Target | null>(null)
  let press: { id: number; x: number; y: number } | null = null
  /** Browsers also send a click at the end of a drag. */
  let dragged = false
  /** Start of the last press on the page while held: turning the map must not put the walker down. */
  let down: { x: number; y: number } | null = null

  const far = (from: { x: number; y: number }, e: MouseEvent) => Math.hypot(e.clientX - from.x, e.clientY - from.y) > DRAG

  function follow(e: MouseEvent) {
    at.value = { x: e.clientX, y: e.clientY }
    target.value = options.aim(e.clientX, e.clientY)
  }
  function onKey(e: KeyboardEvent) {
    if (e.key !== 'Escape') return
    // Puts the walker back, without also leaving full screen
    e.preventDefault()
    e.stopPropagation()
    cancel()
  }
  const onPageDown = (e: PointerEvent) => { down = { x: e.clientX, y: e.clientY } }

  function start(next: 'dragging' | 'held') {
    mode.value = next
    addEventListener('keydown', onKey, true)
    if (next !== 'held') return
    addEventListener('pointermove', follow)
    addEventListener('pointerdown', onPageDown, true)
  }
  function cancel() {
    mode.value = 'idle'
    at.value = target.value = press = down = null
    removeEventListener('keydown', onKey, true)
    removeEventListener('pointermove', follow)
    removeEventListener('pointerdown', onPageDown, true)
  }
  function putDown(e: MouseEvent) {
    const found = options.aim(e.clientX, e.clientY)
    if (found || mode.value === 'dragging') cancel()
    if (found) options.drop(found)
    return !!found
  }
  onScopeDispose(cancel)

  return {
    mode, at, target, cancel,
    /** Listeners of the button. */
    button: {
      pointerdown(e: PointerEvent) {
        dragged = false
        if (!e.isPrimary || e.button !== 0) return
        press = { id: e.pointerId, x: e.clientX, y: e.clientY }
        ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
      },
      pointermove(e: PointerEvent) {
        if (press?.id !== e.pointerId) return
        if (mode.value !== 'dragging') {
          if (!far(press, e)) return
          const { id, x, y } = press
          cancel()
          press = { id, x, y }
          dragged = true
          start('dragging')
        }
        follow(e)
      },
      pointerup(e: PointerEvent) {
        if (press?.id !== e.pointerId) return
        press = null
        if (mode.value === 'dragging') putDown(e)
      },
      pointercancel: cancel,
      click(e: MouseEvent) {
        if (dragged) dragged = false
        else if (mode.value === 'held') cancel()
        else {
          start('held')
          follow(e)
        }
      },
    },
    /** Click on the map, listened to before the labels receive it. */
    mapClick(e: MouseEvent) {
      if (mode.value !== 'held' || (down && far(down, e))) return
      if (putDown(e)) e.stopPropagation()
    },
  }
}
