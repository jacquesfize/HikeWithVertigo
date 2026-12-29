<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import BrandPanel from '@/components/BrandPanel.vue'
import DetailPanel from '@/components/DetailPanel.vue'
import ExportPanel from '@/components/ExportPanel.vue'
import OverviewPanel from '@/components/OverviewPanel.vue'
import SettingsPanel from '@/components/SettingsPanel.vue'
import StatsPanel from '@/components/StatsPanel.vue'
import UploadPanel from '@/components/UploadPanel.vue'
import { reportImages } from '@/exports/report'
import PrintReport from '@/exports/PrintReport.vue'
import { useTrek } from '@/stores/trek'

const { t, locale } = useI18n()
const store = useTrek()

watchEffect(() => {
  document.title = t('meta.title')
  document.documentElement.lang = locale.value
  document.querySelector('meta[name="description"]')?.setAttribute('content', t('meta.description'))
})

/** Read aloud by screen readers. */
const announcement = computed(() => {
  if (store.status === 'loading') return t(`upload.steps.${store.progress?.step ?? 'read'}`)
  if (store.status === 'ready' && !store.error) return t('status.ready', { n: store.sections.length }, store.sections.length)
  return ''
})

/** A file dropped beside the upload panel must not replace the page. */
const ignore = (e: DragEvent) => e.preventDefault()
onMounted(() => {
  addEventListener('dragover', ignore)
  addEventListener('drop', ignore)
})
onBeforeUnmount(() => {
  removeEventListener('dragover', ignore)
  removeEventListener('drop', ignore)
})
</script>

<template>
  <div class="layout screen-only">
    <BrandPanel class="brand" />
    <main class="contents">
      <UploadPanel class="upload" />
      <StatsPanel class="stats" :class="{ later: !store.analysis }" />
      <SettingsPanel class="settings" />
      <OverviewPanel id="map" class="map" />
      <DetailPanel class="detail" />
      <ExportPanel class="export" :class="{ later: !store.analysis }" />
    </main>
  </div>
  <p class="sr-only" role="status" aria-live="polite">{{ announcement }}</p>
  <PrintReport v-if="reportImages" />
</template>

<style scoped>
.layout {
  --gap: 0.875rem;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--gap);
  max-width: 120rem;
  margin-inline: auto;
  padding: var(--gap);
}
/* Stacked panels: the summary follows the file, but before that it only explains the levels. */
.later { order: 1; }
#map { scroll-margin-block: var(--gap); }
/* Same width in components/reveal.ts */
@media (width >= 64rem) {
  .layout {
    /* The map takes all the room beside one narrow column of facts. */
    grid-template-columns: clamp(17rem, 22%, 24rem) minmax(0, 1fr) clamp(10.5rem, 14vw, 14rem);
    grid-template-rows: auto auto auto minmax(20rem, 1fr);
    grid-template-areas:
      'brand brand brand'
      'upload settings export'
      'stats map map'
      'detail map map';
    min-height: 100dvh;
  }
  .upload { grid-area: upload; }
  .settings { grid-area: settings; }
  .map { grid-area: map; }
  .detail { grid-area: detail; }
  .stats { grid-area: stats; }
  .export { grid-area: export; }
  .brand { grid-area: brand; }
}
</style>
