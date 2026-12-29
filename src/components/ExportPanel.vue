<script setup lang="ts">
import { computed, ref } from 'vue'
import { canCapture } from '@/exports/captures'
import { download, slug } from '@/exports/download'
import { buildGpx } from '@/exports/gpx'
import { buildImage } from '@/exports/image'
import { printReport } from '@/exports/report'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import { useTrek } from '@/stores/trek'
import AppIcon, { type IconName } from './AppIcon.vue'
import { creditText } from './credits'

const store = useTrek()
const settings = useSettings()
const { t, level, reason } = useFormat()
const busy = ref(false)
const failed = ref(false)

const name = computed(() => store.analysis?.name ?? store.fileName ?? 'HikeWithVertigo')
const note = computed(() => {
  if (!store.analysis) return t('exports.needTrek')
  if (failed.value) return t('exports.failed')
  return canCapture.value ? null : t('exports.needScene')
})

function saveGpx() {
  if (!store.analysis) return
  const xml = buildGpx(store.analysis, store.sections, name.value, {
    name: (s, i) => t('exports.wptName', { n: i + 1, level: level(s.level) }),
    description: (s) => s.reasons.map((r) => reason(r, s)).join('. '),
  })
  download(new Blob([xml], { type: 'application/gpx+xml' }), `${slug(name.value)}-vertigo.gpx`)
}

async function run(task: () => Promise<void>) {
  busy.value = true
  failed.value = false
  try {
    await task()
  } catch {
    failed.value = true
  }
  busy.value = false
}
const saveImage = () =>
  run(async () => {
    const image = await buildImage(name.value, creditText(t, settings.layer, store.analysis?.terrain))
    download(image, `${slug(name.value)}-vertigo.png`)
  })
/** Only icons: the names are in the tooltips. */
const buttons = computed<{ icon: IconName; label: string; disabled: boolean; run: () => void }[]>(() => [
  { icon: 'gpx', label: t('exports.gpx'), disabled: !store.analysis, run: saveGpx },
  { icon: 'print', label: t('exports.report'), disabled: !store.analysis || busy.value, run: () => run(printReport) },
  { icon: 'image', label: t('exports.image'), disabled: !store.analysis || !canCapture.value || busy.value, run: saveImage },
])
</script>

<template>
  <section class="relative flex gap-1.5 lg:flex-col" aria-labelledby="export-title">
    <h2 id="export-title" class="sr-only">{{ t('exports.title') }}</h2>
    <button
      v-for="b in buttons" :key="b.icon" type="button" class="btn btn-plain export tip" :aria-label="b.label" :data-tip="b.label"
      :disabled="b.disabled" aria-describedby="export-note" @click="b.run"
    ><AppIcon :name="b.icon" /></button>
    <p id="export-note" class="sr-only" role="status">{{ note }}</p>
    <!-- A failure must be seen: it does not wait in a tooltip -->
    <p v-if="failed" class="chip failed" aria-hidden="true">{{ t('exports.failed') }}</p>
  </section>
</template>

<style scoped>
.export { flex: 1 1 0; min-width: 2.75rem; padding: 0; }
.failed { position: absolute; z-index: 20; top: calc(100% + 0.375rem); right: 0; width: min(18rem, 80vw); padding: 0.625rem 0.75rem; border-color: var(--color-level-3); font-size: 0.875rem; }
</style>
