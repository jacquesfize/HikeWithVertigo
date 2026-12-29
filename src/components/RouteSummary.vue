<script setup lang="ts">
import { computed } from 'vue'
import { useFormat } from '@/i18n/format'
import { useTrek } from '@/stores/trek'
import AppIcon, { type IconName } from './AppIcon.vue'

/** The route on one line, a symbol before each figure. */
const store = useTrek()
const { t, metres, length } = useFormat()

/** `full` replaces the figure for screen readers and in the tooltip when it says more. */
const facts = computed<{ icon: IconName; name: string; value: string; full?: string }[]>(() => {
  if (!store.analysis) return []
  const s = store.analysis.stats
  return [
    { icon: 'distance', name: t('stats.distance'), value: length(s.length) },
    { icon: 'ascent', name: t('stats.ascent'), value: metres(s.ascent) },
    { icon: 'descent', name: t('stats.descent'), value: metres(s.descent) },
    { icon: 'altitude', name: t('stats.altitude'), value: metres(s.maxEle), full: t('stats.range', { min: metres(s.minEle), max: metres(s.maxEle) }) },
  ]
})

/** Width of the whole line, in ems: symbols, padding and gaps, then the figures. Measured in the app's font, with some margin. */
const ems = computed(() => 8.8 + 0.58 * facts.value.reduce((n, f) => n + f.value.length, 0))
</script>

<template>
  <div v-if="store.analysis" class="summary mb-3">
    <dl class="facts" :style="{ '--ems': ems }" :aria-label="t('stats.title')">
      <!-- Can take the focus, so that a tap or the keyboard also opens the tooltip -->
      <div v-for="f in facts" :key="f.icon" class="pill" tabindex="0">
        <dt><AppIcon :name="f.icon" /><span class="sr-only">{{ f.name }}</span></dt>
        <dd class="font-bold"><span :aria-hidden="!!f.full">{{ f.value }}</span><span v-if="f.full" class="sr-only">{{ f.full }}</span></dd>
        <dd class="tooltip" aria-hidden="true">{{ f.full ? `${f.name}${$i18n.locale === 'fr' ? '\u00a0' : ''}: ${f.full}` : f.name }}</dd>
      </div>
    </dl>
    <p v-if="store.analysis.terrain !== 'ign'" class="notice">{{ t(`stats.${store.analysis.terrain}`) }}</p>
    <p v-if="!store.analysis.osmAvailable" class="notice">{{ t('stats.osmMissing') }}</p>
  </div>
</template>

<style scoped>
/* Four figures must stay on one line, even on a phone or for a long hike: the text shrinks to fit. */
.summary { container-type: inline-size; }
.facts { display: flex; gap: 0.3em; font-size: clamp(0.625rem, calc(100cqi / var(--ems)), 0.875rem); white-space: nowrap; }
.pill {
  position: relative;
  display: flex;
  flex: 1 0 auto;
  align-items: center;
  justify-content: center;
  gap: 0.25em;
  min-height: 1.75rem;
  padding-inline: 0.3em;
  border-radius: var(--radius);
  background: #efefef;
  color: #666;
  border: 1px solid #EFEFEF;
}
.pill svg { width: 1.05em; height: 1.05em; }
.tooltip {
  position: absolute;
  bottom: calc(100% + 0.375rem);
  left: 50%;
  z-index: 20;
  padding: 0.25rem 0.5rem;
  border-radius: var(--radius);
  background: var(--color-ink);
  color: #fff;
  font-size: 0.8125rem;
  font-weight: 600;
  pointer-events: none;
  translate: -50%;
  visibility: hidden;
}
/* The ones at the ends stay inside the panel. */
.pill:first-child .tooltip { left: 0; translate: none; }
.pill:last-child .tooltip { right: 0; left: auto; translate: none; }
.pill:hover .tooltip, .pill:focus .tooltip { visibility: visible; }
.notice { margin-top: 0.5rem; padding-left: 0.625rem; border-left: 4px solid var(--color-level-2); font-size: 0.75rem; }
</style>
