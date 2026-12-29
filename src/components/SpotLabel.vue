<script setup lang="ts">
import type { Section } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useTrek } from '@/stores/trek'
import LevelMark from './LevelMark.vue'

/** Label of one section on the map: every criterion once chosen, otherwise the main one, or only its number. */
defineProps<{ section: Section; n: number; selected: boolean; compact?: boolean }>()
const store = useTrek()
const { t, km, metres, length, level, criterion } = useFormat()
</script>

<template>
  <span class="label" :class="{ selected, compact }">
    <span class="number">{{ n }}</span>
    <span v-if="selected" class="min-w-0">
      <b class="flex items-center gap-1.5 text-sm">{{ level(section.level) }}<LevelMark :level="section.level" /></b>
      <span v-for="r in section.reasons" :key="r.factor" class="block font-semibold first-letter:uppercase">{{ criterion(r, true) }}</span>
      <span class="block">{{ t('map.facts', { km: km(section.startDist), length: length(section.length), altitude: metres(store.analysis!.samples[section.peak]!.ele) }) }}</span>
    </span>
    <template v-else-if="!compact">
      <LevelMark :level="section.level" /><b>{{ section.reasons[0] ? criterion(section.reasons[0]) : level(section.level) }}</b>
    </template>
  </span>
</template>

<style scoped>
.label {
  display: flex;
  align-items: center;
  gap: 0.375rem;
  width: max-content;
  max-width: 14.5rem;
  padding: 0.1875rem 0.5rem 0.1875rem 0.1875rem;
  border: 1.5px solid var(--color-ink);
  border-radius: var(--radius);
  background: var(--color-panel);
  font-size: 0.75rem;
  line-height: 1.35;
  text-align: left;
}
.compact { padding: 0; border: 0; }
.selected { align-items: flex-start; gap: 0.5rem; padding: 0.375rem 0.625rem 0.375rem 0.375rem; border-color: var(--color-primary); border-width: 2px; font-size: 0.8125rem; }
.number { flex: none; min-width: 1.25rem; height: 1.25rem; border-radius: 3px; font-weight: 700; line-height: 1.25rem; text-align: center; }
.compact .number { width: 26px; height: 26px; border: 1.5px solid var(--color-ink); border-radius: var(--radius); line-height: 23px; }
.selected .number { background: var(--color-primary); color: #fff; }
</style>
