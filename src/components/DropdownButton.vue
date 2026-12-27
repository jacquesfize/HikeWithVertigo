<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, useId, useTemplateRef } from 'vue'
import AppIcon from './AppIcon.vue'

/**
 * A button that opens a small panel under itself. The slot receives `close`. On phones the
 * panel hangs from the nearest positioned parent instead, or it would leave the screen.
 */
defineProps<{ label: string }>()

const open = ref(false)
const id = useId()
const root = useTemplateRef('root')
const button = useTemplateRef('button')

function close() {
  open.value = false
  button.value?.focus()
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
  <div ref="root" class="sm:relative" @keydown.esc="open && close()">
    <button ref="button" type="button" class="btn btn-plain text-sm" :aria-expanded="open" :aria-controls="id" @click="open = !open">
      <slot name="label">{{ label }}</slot>
      <AppIcon name="down" class="-mr-1.5" :class="{ 'rotate-180': open }" />
    </button>
    <div v-show="open" :id="id" role="group" :aria-label="label" class="chip absolute top-full left-0 z-30 sm:right-0 sm:left-auto mt-1 min-w-full">
      <slot :close="close" />
    </div>
  </div>
</template>
