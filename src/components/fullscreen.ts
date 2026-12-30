import { nextTick, readonly, ref } from 'vue'

/**
 * The map over the whole screen. CSS alone makes it cover the page; the browser is also asked to hide its own
 * bars where it can, which iPhones refuse. The whole document goes full screen, not only the map, so that
 * both cases look the same.
 */
const expanded = ref(false)
/** The page gets shorter without the map, so its position must be put back afterwards. */
let scroll = 0

function onChange() {
  // Also reached with the Escape key or a gesture, which the browser handles itself
  if (!document.fullscreenElement) void leave()
}
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape' && !e.defaultPrevented && !document.fullscreenElement) void leave()
}

async function enter() {
  if (expanded.value) return
  scroll = window.scrollY
  expanded.value = true
  document.documentElement.classList.add('map-expanded')
  document.addEventListener('fullscreenchange', onChange)
  document.addEventListener('keydown', onKey)
  try {
    await document.documentElement.requestFullscreen?.()
  } catch { /* refused: the map still covers the page */ }
  // Closed while the browser was still answering
  if (!expanded.value && document.fullscreenElement) await document.exitFullscreen()
}

async function leave() {
  if (!expanded.value) return
  expanded.value = false
  document.documentElement.classList.remove('map-expanded')
  document.removeEventListener('fullscreenchange', onChange)
  document.removeEventListener('keydown', onKey)
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
  await nextTick()
  window.scrollTo(0, scroll)
}

export const useFullscreen = () => ({ expanded: readonly(expanded), enter, leave })
