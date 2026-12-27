<script setup lang="ts">
import { ref, useId } from 'vue'
import { useLens } from './useLens'

withDefaults(defineProps<{ as?: string; solid?: boolean }>(), { as: 'section', solid: false })
const el = ref<HTMLElement | null>(null)
const lens = useLens(el)
const id = `lens-${useId()}`
</script>

<template>
  <component
    :is="as"
    ref="el"
    class="glass"
    :class="{ 'glass-solid': solid, 'has-lens': lens }"
    :style="lens ? { '--lens': `url(#${id})` } : undefined"
  >
    <svg v-if="lens" width="0" height="0" class="absolute" aria-hidden="true">
      <filter
        :id="id" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB"
        x="0" y="0" :width="lens.width" :height="lens.height"
      >
        <feImage :href="lens.map" x="0" y="0" :width="lens.width" :height="lens.height" preserveAspectRatio="none" result="map" />
        <feGaussianBlur in="SourceGraphic" stdDeviation="6" result="frosted" />
        <feDisplacementMap in="SourceGraphic" in2="map" scale="64" xChannelSelector="R" yChannelSelector="G" result="bent" />
        <feColorMatrix in="map" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="rim" />
        <feComposite in="bent" in2="rim" operator="in" result="clear" />
        <feMerge><feMergeNode in="frosted" /><feMergeNode in="clear" /></feMerge>
      </filter>
    </svg>
    <slot />
  </component>
</template>
