<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, useTemplateRef } from 'vue'
import AppIcon from './AppIcon.vue'

/**
 * A button that opens a small panel under itself. The slot receives `close`. With `wide`,
 * the panel hangs from the left of the nearest positioned parent. On phones it always hangs from the nearest positioned parent instead, or it would leave the screen.
 */
defineProps<{ label: string; wide?: boolean }>()

const open = ref(false)
const id = useId()
const root = useTemplateRef('root')
const button = useTemplateRef('button')

function close() {
  open.value = false
  button.value?.focus()
}
/** Closes this panel only, not the dialog it may be in. */
function onEscape(e: KeyboardEvent) {
  if (!open.value) return
  e.preventDefault()
  close()
}
const closeOutside = (e: Event) => {
  if (!root.value?.contains(e.target as Node)) open.value = false
}
onMounted(() => {
  addEventListener('pointerdown', closeOutside)
  addEventListener('focusin', closeOutside)
})
onBeforeUnmount(() => {
  removeEventListener('pointerdown', closeOutside)
  removeEventListener('focusin', closeOutside)
})
</script>

<template>
  <div ref="root" :class="{ 'sm:relative': !wide }" @keydown.esc="onEscape">
    <button
      ref="button" type="button" class="btn btn-plain w-full text-sm" :class="{ 'px-2 whitespace-nowrap': wide }" :aria-expanded="open" :aria-controls="id" @click="open = !open"
    >
      <slot name="label">{{ label }}</slot>
      <AppIcon v-if="!wide" name="down" class="-mr-1.5" :class="{ 'rotate-180': open }" />
    </button>
    <div v-show="open" :id="id" role="group" :aria-label="label" class="chip absolute top-full z-30 mt-1 min-w-full" :class="wide ? 'left-0' : 'right-0'">
      <slot :close="close" />
    </div>
  </div>
</template>
