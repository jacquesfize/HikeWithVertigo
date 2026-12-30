<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watchEffect } from 'vue'
import { useI18n } from 'vue-i18n'
import BrandPanel from '@/components/BrandPanel.vue'
import { useFullscreen } from '@/components/fullscreen'
import DetailPanel from '@/components/DetailPanel.vue'
import OverviewPanel from '@/components/OverviewPanel.vue'
import SettingsPanel from '@/components/SettingsPanel.vue'
import UploadPanel from '@/components/UploadPanel.vue'
import { reportImages } from '@/exports/report'
import PrintReport from '@/exports/PrintReport.vue'
import { useTrek } from '@/stores/trek'

const { t, locale } = useI18n()
const store = useTrek()
/** Panels hidden behind the full screen map must not take the keyboard. */
const { expanded } = useFullscreen()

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
  <div class="layout screen-only" :class="{ blank: !store.analysis }">
    <BrandPanel class="brand" :inert="expanded" />
    <main class="contents">
      <UploadPanel class="upload" :inert="expanded" />
      <SettingsPanel class="settings" :inert="expanded" />
      <OverviewPanel id="map" class="map" />
      <!-- Nothing to list yet: the start page has the whole width -->
      <DetailPanel v-if="store.analysis" class="detail" :inert="expanded" />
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
#map { scroll-margin-block: var(--gap); }
/* Same width in components/reveal.ts */
@media (width >= 64rem) {
  .layout {
    /* The map takes all the room beside one narrow column of facts. */
    grid-template-columns: clamp(19rem, 22%, 24rem) minmax(0, 1fr);
    grid-template-rows: auto auto minmax(20rem, 1fr);
    grid-template-areas:
      'brand brand'
      'upload settings'
      'detail map';
    min-height: 100dvh;
  }
  .layout.blank {
    grid-template-areas:
      'brand brand'
      'upload settings'
      'map map';
  }
  .upload { grid-area: upload; }
  .settings { grid-area: settings; }
  .map { grid-area: map; }
  .detail { grid-area: detail; }
  .brand { grid-area: brand; }
}
</style>
