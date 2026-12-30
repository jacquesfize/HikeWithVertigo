<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { ICONS } from './AppIcon.vue'
import { createCloth } from './cloth'

/** The walker held by the head at a point of the page. It floats like cloth, unless the person prefers no motion. */
const props = defineProps<{ x: number; y: number; ready: boolean }>()
/** Pixels per unit of the icon, and the part of the icon that the cloth covers. */
const SCALE = 1.9
const BOX = { x: 6, y: 2.8, width: 13, height: 19 }
/** The head, under the pointer. */
const HAND = 13.5 - BOX.x
/** Units between two points of the redrawn line. */
const DETAIL = 0.8

const drawing = ref('')
let frame = 0
const corner = () => ({ x: props.x - HAND * SCALE, y: props.y })

/** The icon as points on the cloth, one list per line. */
function trace(): { u: number; v: number }[][] {
  return ICONS.walk.split(/(?=M)/).map((d) => {
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    line.setAttribute('d', d)
    const length = line.getTotalLength()
    const count = Math.ceil(length / DETAIL)
    return Array.from({ length: count + 1 }, (_, i) => {
      const p = line.getPointAtLength((length * i) / count)
      return { u: (p.x - BOX.x) / BOX.width, v: (p.y - BOX.y) / BOX.height }
    })
  })
}

onMounted(() => {
  const lines = trace()
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  const size = { width: BOX.width * SCALE, height: BOX.height * SCALE }
  const start = corner()
  const cloth = createCloth(size.width, size.height, start.x, start.y)
  let before = performance.now()
  const draw = (now: number) => {
    const { x, y } = corner()
    cloth.move(x, y, Math.max(0, now - before) / 1000)
    before = now
    const place = calm ? (u: number, v: number) => ({ x: x + u * size.width, y: y + v * size.height }) : cloth.at
    drawing.value = lines
      .map((points) => `M${points.map(({ u, v }) => { const p = place(u, v); return `${p.x.toFixed(1)} ${p.y.toFixed(1)}` }).join('L')}`)
      .join('')
    frame = requestAnimationFrame(draw)
  }
  draw(before)
})
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <svg class="pointer-events-none fixed inset-0 z-30 size-full" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-testid="held-walker">
    <!-- White around it, to stand out on any map -->
    <path :d="drawing" stroke="#ffffff" stroke-width="9" />
    <path :d="drawing" :class="ready ? 'stroke-primary-dark' : 'stroke-ink'" stroke-width="4.2" />
  </svg>
</template>
