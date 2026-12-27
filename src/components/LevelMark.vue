<script setup lang="ts">
import { LEVEL_COLORS, LEVEL_WIDTH } from '@/core/config'
import type { Level } from '@/core/types'

defineProps<{ level: Level; onDark?: boolean }>()
</script>

<template>
  <!-- A piece of trail as drawn on the profile: dark casing, colour and width by level. -->
  <svg viewBox="0 0 28 14" width="28" height="14" class="shrink-0" aria-hidden="true" stroke-linecap="round">
    <path d="M5 7h18" :stroke="onDark ? '#f7fbfc' : '#12343b'" :stroke-width="LEVEL_WIDTH[level] * 3.2 + 2" />
    <path d="M5 7h18" :stroke="LEVEL_COLORS[level]" :stroke-width="LEVEL_WIDTH[level] * 3.2" />
  </svg>
</template>
