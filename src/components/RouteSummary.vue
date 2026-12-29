<script setup lang="ts">
import { computed } from 'vue'
import { useFormat } from '@/i18n/format'
import { useTrek } from '@/stores/trek'
import AppIcon, { type IconName } from './AppIcon.vue'

/** The whole route on one line, a symbol before each figure. */
const store = useTrek()
const { t, metres, length, percent } = useFormat()

/** `full` replaces the figure for screen readers and in the tooltip when it says more. */
const facts = computed<{ icon: IconName; name: string; value: string; full?: string }[]>(() => {
  if (!store.analysis) return []
  const s = store.analysis.stats
  return [
    { icon: 'distance', name: t('stats.distance'), value: length(s.length) },
    { icon: 'ascent', name: t('stats.ascent'), value: metres(s.ascent) },
    { icon: 'descent', name: t('stats.descent'), value: metres(s.descent) },
    {
      icon: 'altitude', name: t('stats.altitude'), value: metres(s.maxEle),
      full: t('stats.range', { min: metres(s.minEle), max: metres(s.maxEle) }),
    },
    store.exposedLength
      ? {
          icon: 'exposed', name: t('stats.exposed'), value: length(store.exposedLength),
          full: t('stats.exposedShare', { length: length(store.exposedLength), share: percent(store.exposedLength / s.length) }),
        }
      : { icon: 'exposed', name: t('stats.exposed'), value: '–', full: t('stats.none') },
  ]
})

/** Width of the whole line, in ems: the symbols and gaps, then the figures. Measured in the app's font, with some margin. */
const ems = computed(() => 11.2 + 0.45 * facts.value.reduce((n, f) => n + f.value.length, 0))
</script>

<template>
  <div v-if="store.analysis" class="summary mt-2.5">
    <dl class="facts" :style="{ '--ems': ems }" :aria-label="t('stats.title')">
      <div v-for="f in facts" :key="f.icon" :title="`${f.name}${$i18n.locale === 'fr' ? '\u00a0' : ''}: ${f.full ?? f.value}`">
        <dt><AppIcon :name="f.icon" /><span class="sr-only">{{ f.name }}</span></dt>
        <dd><span :aria-hidden="!!f.full">{{ f.value }}</span><span v-if="f.full" class="sr-only">{{ f.full }}</span></dd>
      </div>
    </dl>
    <p v-if="store.analysis.terrain !== 'ign'" class="notice">{{ t(`stats.${store.analysis.terrain}`) }}</p>
    <p v-if="!store.analysis.osmAvailable" class="notice">{{ t('stats.osmMissing') }}</p>
  </div>
</template>

<style scoped>
/* Five figures must stay on one line, even on a phone or for a long hike: the text shrinks to fit. */
.summary { container-type: inline-size; margin-inline: -0.5rem; }
.facts {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.25rem 0.4em;
  padding-inline: 0.125rem;
  font-size: clamp(0.625rem, calc((100cqi - 0.25rem) / var(--ems)), 0.875rem);
  white-space: nowrap;
}
.facts > div { display: flex; align-items: center; gap: 0.15em; }
.facts svg { width: 1.1em; height: 1.1em; color: var(--color-ink-soft); }
dd { font-weight: 700; }
.notice { margin: 0.5rem 0.5rem 0; padding-left: 0.625rem; border-left: 4px solid var(--color-level-2); font-size: 0.75rem; }
</style>
