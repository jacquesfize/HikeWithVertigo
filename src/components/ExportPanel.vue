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
import AppIcon from './AppIcon.vue'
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
</script>

<template>
  <section class="flex flex-col gap-1.5 sm:max-lg:flex-row sm:max-lg:flex-wrap" aria-labelledby="export-title">
    <h2 id="export-title" class="sr-only">{{ t('exports.title') }}</h2>
    <button type="button" class="btn btn-plain export" :disabled="!store.analysis" aria-describedby="export-note" @click="saveGpx">
      <AppIcon name="gpx" />{{ t('exports.gpx') }}
    </button>
    <button type="button" class="btn btn-plain export" :disabled="!store.analysis || busy" aria-describedby="export-note" @click="run(printReport)">
      <AppIcon name="print" />{{ t('exports.report') }}
    </button>
    <button type="button" class="btn btn-plain export" :disabled="!store.analysis || !canCapture || busy" aria-describedby="export-note" @click="saveImage">
      <AppIcon name="image" />{{ t('exports.image') }}
    </button>
    <p id="export-note" class="px-3 text-xs sm:max-lg:basis-full" role="status">{{ note }}</p>
  </section>
</template>

<style scoped>
button.export { flex: 1 1 auto; justify-content: flex-start; min-height: 2.5rem; padding-inline: 0.75rem; font-size: 0.875rem; text-align: left; }
</style>
