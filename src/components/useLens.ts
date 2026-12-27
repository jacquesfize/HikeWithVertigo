import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/** Width of the curved rim, CSS pixels. */
const BEZEL = 20
const RADIUS = 28

/**
 * Picture telling the browser how far to shift each pixel behind the pane.
 * Red and green hold the shift across and down, blue how clear the rim is there.
 */
function lensMap(width: number, height: number): string {
  const canvas = document.createElement('canvas')
  canvas.width = Math.ceil(width / 2)
  canvas.height = Math.ceil(height / 2)
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(canvas.width, canvas.height)
  const px = image.data
  const r = Math.min(RADIUS, width / 2, height / 2)
  for (let j = 0, k = 0; j < canvas.height; j++) {
    for (let i = 0; i < canvas.width; i++, k += 4) {
      const x = i * 2 + 1 - width / 2
      const y = j * 2 + 1 - height / 2
      const qx = Math.abs(x) - (width / 2 - r)
      const qy = Math.abs(y) - (height / 2 - r)
      const corner = qx > 0 && qy > 0
      const out = corner ? Math.hypot(qx, qy) : Math.max(qx, qy)
      const depth = Math.min(1, Math.max(0, (r - out) / BEZEL))
      // Outward normal of the rounded rectangle.
      const nx = corner ? (qx / out) * Math.sign(x) : qx > qy ? Math.sign(x) : 0
      const ny = corner ? (qy / out) * Math.sign(y) : qx > qy ? 0 : Math.sign(y)
      const bend = (1 - depth) ** 2
      px[k] = 128 - nx * bend * 127
      px[k + 1] = 128 - ny * bend * 127
      px[k + 2] = 255 * Math.min(1, (1 - depth) * 1.6)
      px[k + 3] = 255
    }
  }
  ctx.putImageData(image, 0, 0)
  return canvas.toDataURL()
}

/** Only Chromium applies SVG filters to a backdrop (class set in main.ts). */
export function useLens(el: Ref<HTMLElement | null>) {
  const lens = ref<{ width: number; height: number; map: string } | null>(null)
  let observer: ResizeObserver | null = null
  let timer = 0

  onMounted(() => {
    if (!el.value || !document.documentElement.classList.contains('refracts')) return
    observer = new ResizeObserver(() => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        const width = el.value?.offsetWidth ?? 0
        const height = el.value?.offsetHeight ?? 0
        if (width && height) lens.value = { width, height, map: lensMap(width, height) }
      }, lens.value ? 120 : 0)
    })
    observer.observe(el.value)
  })
  onBeforeUnmount(() => {
    observer?.disconnect()
    clearTimeout(timer)
  })
  return lens
}
