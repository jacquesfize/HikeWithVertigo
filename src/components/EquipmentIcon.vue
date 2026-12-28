<script setup lang="ts">
import { EQUIPMENT_ICONS } from '@/core/equipment'
import type { ShownEquipment } from '@/core/types'

defineProps<{ kind: ShownEquipment }>()
</script>

<template>
  <!-- Same look as the marks on the 3D map. -->
  <svg viewBox="-4 -4 32 32" width="20" height="20" class="shrink-0" aria-hidden="true">
    <rect x="-3" y="-3" width="30" height="30" rx="6" fill="#ffffff" stroke="#12343b" stroke-width="2" />
    <path :d="EQUIPMENT_ICONS[kind]" fill="none" stroke="#12343b" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
</template>
