<script setup lang="ts">
import type { EquipmentTip } from '@/core/types'
import { useFormat } from '@/i18n/format'

defineProps<{ tip: EquipmentTip }>()
const { t } = useFormat()
/** From the middle of the icon to the label. */
const GAP = 18
</script>

<template>
  <!-- Opens on the side that has room. Hidden from screen readers: the equipment list says the same. -->
  <p
    class="pointer-events-none absolute z-10 -translate-y-1/2 rounded-md bg-ink px-2.5 py-1 text-sm font-semibold whitespace-nowrap text-white first-letter:uppercase"
    aria-hidden="true" data-testid="equipment-tip"
    :style="{ top: `${tip.y}px`, ...(tip.x > tip.width / 2 ? { right: `${tip.width - tip.x + GAP}px` } : { left: `${tip.x + GAP}px` }) }"
  >{{ t(`equipment.${tip.kind}`) }}</p>
</template>
