<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useFormat } from '@/i18n/format'
import { useTrek } from '@/stores/trek'
import ElevationProfile from './ElevationProfile.vue'
import BasePanel from './BasePanel.vue'
import CalculationDialog from './CalculationDialog.vue'
import EquipmentList from './EquipmentList.vue'
import LevelMark from './LevelMark.vue'
import { revealPreview } from './reveal'

const store = useTrek()
const { t, length, km, level, reason } = useFormat()
const list = ref<HTMLElement | null>(null)
const showLimits = ref(false)

function pick(id: string) {
  store.select(id)
  revealPreview()
}

// Scrolls the list only, never the page.
watch(() => store.selected?.id, async () => {
  await nextTick()
  const box = list.value
  const row = box?.querySelector<HTMLElement>('[aria-current="true"]')
  if (!box || !row || box.scrollHeight <= box.clientHeight) return
  const top = row.offsetTop
  if (top < box.scrollTop || top + row.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTo({ top: top - 8, behavior: 'smooth' })
})
</script>

<template>
  <BasePanel class="flex flex-col px-5 pt-2.5 pb-4" aria-labelledby="detail-title">
    <div class="flex flex-wrap items-center justify-between gap-x-6">
      <h2 id="detail-title">{{ t('detail.title') }}</h2>
      <CalculationDialog v-if="store.analysis && store.scored" class="ml-auto" />
      <button type="button" class="btn-text min-h-10 text-sm font-semibold" :aria-expanded="showLimits" aria-controls="limits" @click="showLimits = !showLimits">
        {{ t('detail.limitsTitle') }}
      </button>
    </div>
    <p v-show="showLimits" id="limits" class="mb-3 max-w-[90ch] text-sm">{{ t('detail.limits') }}</p>
    <p v-if="!store.analysis || !store.scored" class="mt-1">{{ t('detail.empty') }}</p>

    <div v-else class="mt-1 grid grow gap-x-6 gap-y-4 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <ElevationProfile
        class="h-52 xl:h-auto xl:min-h-44" :trek="store.analysis" :scored="store.scored" :selected-id="store.selected?.id" :hovered="store.hovered"
        @select="pick" @hover="store.hovered = $event"
      />

      <div v-if="!store.sections.length" class="self-center">
        <h3 class="text-lg font-bold">{{ t('detail.noneTitle') }}</h3>
        <p class="mt-1 max-w-[50ch]">{{ t('detail.noneText') }}</p>
      </div>
      <ol v-else ref="list" class="relative -mx-2 px-1 lg:h-48 lg:overflow-y-auto" :aria-label="t('detail.list')">
        <li v-for="(s, i) in store.sections" :key="s.id">
          <button type="button" class="row" :aria-current="s.id === store.selected?.id" @click="pick(s.id)">
            <span class="number">{{ i + 1 }}</span>
            <span class="min-w-0 grow">
              <span class="flex flex-wrap items-center gap-x-2">
                <LevelMark :level="s.level" />
                <b>{{ level(s.level) }}</b>
                <span class="text-sm max-sm:basis-full sm:ml-auto">{{ t('detail.fromTo', { from: km(s.startDist), to: km(s.endDist) }) }}, {{ length(s.length) }}</span>
              </span>
              <span v-for="r in s.id === store.selected?.id ? s.reasons : s.reasons.slice(0, 1)" :key="r.factor" class="block text-sm">{{ reason(r, s) }}</span>
            </span>
          </button>
        </li>
      </ol>
    </div>
    <EquipmentList v-if="store.analysis?.osmAvailable && store.scored" class="mt-4" />
  </BasePanel>
</template>

<style scoped>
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
.row[aria-current='true'] { background: var(--color-panel); box-shadow: inset 0 0 0 2px var(--color-primary); }
.row:focus-visible { outline-offset: -3px; }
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
