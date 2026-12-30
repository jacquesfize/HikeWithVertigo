<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { canCapture } from '@/exports/captures'
import { useExports } from '@/exports/useExports'
import { useFormat } from '@/i18n/format'
import { useTrek } from '@/stores/trek'
import AppIcon from './AppIcon.vue'
import BasePanel from './BasePanel.vue'
import CalculationDialog from './CalculationDialog.vue'
import EquipmentList from './EquipmentList.vue'
import LevelMark from './LevelMark.vue'
import { revealMap } from './reveal'

const store = useTrek()
const { t, length, km, level, percent, reason } = useFormat()
const { busy, failed, saveGpx, saveReport, saveImage } = useExports()
const list = ref<HTMLElement | null>(null)
const showLimits = ref(false)
const calculation = useTemplateRef('calculation')
const share = computed(() => (store.analysis ? store.exposedLength / store.analysis.stats.length : 0))

function pick(id: string) {
  store.select(id)
  revealMap()
}

// Scrolls the list only, never the page.
watch(() => store.selected?.id, async () => {
  await nextTick()
  const box = list.value
  const row = box?.querySelector<HTMLElement>('li:has([aria-current="true"])')
  if (!box || !row || box.scrollHeight <= box.clientHeight) return
  const top = row.offsetTop
  if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTo({ top: top - 8, behavior: 'smooth' })
})
</script>

<template>
  <BasePanel class="flex flex-col px-5 pt-2.5 pb-4" aria-labelledby="detail-title">
    <div class="flex flex-wrap items-center justify-between gap-x-6">
      <h2 id="detail-title">{{ t('detail.title') }}</h2>
      <!-- Always visible, next to the results it is about -->
      <p class="order-last basis-full text-sm lg:order-none">{{ t('brand.caution') }}</p>
      <button type="button" class="btn-text min-h-10 text-sm font-semibold" :aria-expanded="showLimits" aria-controls="limits" @click="showLimits = !showLimits">
        {{ t('detail.limitsTitle') }}
      </button>
    </div>
    <p v-show="showLimits" id="limits" class="mb-3 max-w-[90ch] text-sm">{{ t('detail.limits') }}</p>

    <div v-if="share > 0" class="mt-2 mb-2">
      <i18n-t keypath="stats.exposedLine" tag="p" scope="global" class="text-sm" data-testid="exposed">
        <template #length><b>{{ length(store.exposedLength) }}</b></template>
        <template #share><b>{{ percent(share) }}</b></template>
      </i18n-t>
      <!-- The line above says it to screen readers -->
      <div class="mt-1 h-2 overflow-hidden rounded-md bg-line" aria-hidden="true">
        <div class="h-full rounded-md bg-exposed transition-[width] duration-300" :style="{ width: `${share * 100}%` }" />
      </div>
    </div>
    <div v-if="store.analysis && store.scored" ref="list" class="relative mt-1 lg:h-0 lg:min-h-0 lg:grow lg:overflow-y-auto">
      <div v-if="!store.sections.length">
        <h3 class="text-lg font-bold">{{ t('detail.noneTitle') }}</h3>
        <p class="mt-1 max-w-[50ch]">{{ t('detail.noneText') }}</p>
        <button type="button" class="btn btn-plain mt-3 min-h-9 px-3 text-sm" aria-haspopup="dialog" @click="calculation?.show(null)">{{ t('calc.open') }}</button>
      </div>
      <ol v-else class="px-1" :aria-label="t('detail.list')">
        <li v-for="(s, i) in store.sections" :key="s.id" class="relative">
          <button type="button" class="row" :aria-current="s.id === store.selected?.id" @click="pick(s.id)">
            <span class="number">{{ i + 1 }}</span>
            <span class="min-w-0 grow">
              <span class="flex flex-wrap items-center gap-x-2 pr-8">
                <LevelMark :level="s.level" />
                <b>{{ level(s.level) }}</b>
                <span class="text-sm max-sm:basis-full sm:max-lg:ml-auto lg:basis-full">{{ t('detail.fromTo', { from: km(s.startDist), to: km(s.endDist) }) }}, {{ length(s.length) }}</span>
              </span>
              <span v-for="r in s.id === store.selected?.id ? s.reasons : s.reasons.slice(0, 1)" :key="r.factor" class="block text-sm">{{ reason(r, s) }}</span>
            </span>
          </button>
          <!-- Beside the row, not inside: a button cannot hold another. Leaves the map where it is. -->
          <button
            type="button" class="btn btn-round info" aria-haspopup="dialog" :aria-label="t('calc.openSection', { n: i + 1 })" :title="t('calc.openSection', { n: i + 1 })"
            @click="calculation?.show(s)"
          ><AppIcon name="info" /></button>
        </li>
      </ol>
      <EquipmentList v-if="store.analysis.osmAvailable" class="mt-4" />
    </div>
    <div v-if="store.analysis && store.scored" class="mt-3 border-t border-line pt-3">
      <div class="flex gap-2" role="group" :aria-label="t('exports.title')">
        <button type="button" class="btn btn-plain export" :aria-label="t('exports.gpx')" :title="t('exports.gpx')" @click="saveGpx"><AppIcon name="gpx" />{{ t('exports.gpxShort') }}</button>
        <button type="button" class="btn btn-plain export" :aria-label="t('exports.report')" :title="t('exports.report')" :disabled="busy" @click="saveReport"><AppIcon name="print" />{{ t('exports.reportShort') }}</button>
        <button
          type="button" class="btn btn-plain export" :aria-label="t('exports.image')" :title="canCapture ? t('exports.image') : t('exports.needScene')"
          :disabled="!canCapture || busy" @click="saveImage"
        ><AppIcon name="image" />{{ t('exports.imageShort') }}</button>
      </div>
      <p v-if="failed" role="alert" class="mt-2 text-sm">{{ t(failed === 'image' ? 'exports.failed' : 'exports.reportFailed') }}</p>
    </div>
    <CalculationDialog v-if="store.analysis && store.scored" ref="calculation" />
  </BasePanel>
</template>

<style scoped>
/* The name under its icon: three of them fit in the narrow column. */
.export { flex: 1 1 0; flex-direction: column; gap: 0.125rem; padding-inline: 0.25rem; font-size: 0.875rem; white-space: nowrap; }
.row {
  display: flex;
  gap: 0.75rem;
  width: 100%;
  margin-block: 2px;
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius);
  text-align: left;
}
.row:hover { background: var(--color-ground); }
.row:active { background: var(--color-line); }
.row[aria-current='true'] { background: var(--color-panel); box-shadow: inset 0 0 0 2px var(--color-primary); }
.row:focus-visible { outline-offset: -3px; }
.info { position: absolute; top: 0.25rem; right: 0.25rem; color: var(--color-ink-soft); }
.info:hover { color: var(--color-primary-dark); }
.number {
  flex: none;
  width: 1.375rem;
  height: 1.375rem;
  border: 1.5px solid var(--color-ink);
  border-radius: var(--radius);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.375rem;
  text-align: center;
}
[aria-current='true'] .number { border-color: var(--color-primary); background: var(--color-primary); color: #fff; }
</style>
