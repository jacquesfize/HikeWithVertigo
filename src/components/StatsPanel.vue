<script setup lang="ts">
import type { Level } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useTrek } from '@/stores/trek'
import BasePanel from './BasePanel.vue'
import LevelMark from './LevelMark.vue'
import { revealPreview } from './reveal'

const LEVELS: Level[] = [1, 2, 3, 4]
const store = useTrek()
const { t, metres, length, percent, km, level, reason } = useFormat()

function pick(id: string) {
  store.select(id)
  revealPreview()
}
</script>

<template>
  <BasePanel class="flex flex-col p-5" aria-labelledby="stats-title">
    <template v-if="store.analysis">
      <h2 id="stats-title" class="mb-1">{{ t('stats.title') }}</h2>
      <dl>
        <div><dt>{{ t('stats.distance') }}</dt><dd>{{ length(store.analysis.stats.length) }}</dd></div>
        <div><dt>{{ t('stats.ascent') }}</dt><dd>{{ metres(store.analysis.stats.ascent) }}</dd></div>
        <div><dt>{{ t('stats.descent') }}</dt><dd>{{ metres(store.analysis.stats.descent) }}</dd></div>
        <div>
          <dt>{{ t('stats.altitude') }}</dt>
          <dd>{{ t('stats.range', { min: metres(store.analysis.stats.minEle), max: metres(store.analysis.stats.maxEle) }) }}</dd>
        </div>
        <div>
          <dt>{{ t('stats.exposed') }}</dt>
          <dd v-if="store.exposedLength">
            {{ t('stats.exposedShare', { length: length(store.exposedLength), share: percent(store.exposedLength / store.analysis.stats.length) }) }}
          </dd>
          <dd v-else>{{ t('stats.none') }}</dd>
        </div>
      </dl>

      <button v-if="store.worst" type="button" class="worst" @click="pick(store.worst.id)">
        <span class="block text-sm">{{ t('stats.worst') }}</span>
        <span class="mt-1 flex items-center gap-2 text-lg leading-tight font-bold">
          <LevelMark :level="store.worst.level" />
          {{ t('stats.worstText', { level: level(store.worst.level), km: km(store.worst.startDist) }) }}
        </span>
        <span v-if="store.worst.reasons[0]" class="mt-1 block text-sm">{{ reason(store.worst.reasons[0], store.worst) }}</span>
      </button>

      <p v-if="store.analysis.terrain !== 'ign'" class="notice">{{ t(`stats.${store.analysis.terrain}`) }}</p>
      <p v-if="!store.analysis.osmAvailable" class="notice">{{ t('stats.osmMissing') }}</p>
    </template>

    <template v-else>
      <h2 id="stats-title" class="mb-3">{{ t('stats.levelsTitle') }}</h2>
      <ul class="flex grow flex-col justify-evenly gap-3">
        <li v-for="l in LEVELS" :key="l" class="flex gap-3">
          <LevelMark :level="l" class="mt-1" />
          <div class="leading-snug">
            <p class="font-bold">{{ level(l) }}</p>
            <p class="text-sm">{{ t(`levelHelp.${l}`) }}</p>
          </div>
        </li>
      </ul>
    </template>
  </BasePanel>
</template>

<style scoped>
dl > div {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  column-gap: 0.75rem;
  padding-block: 0.4375rem;
}
dl > div + div { border-top: 1px solid var(--color-line); }
dt { font-size: 0.875rem; }
dd { font-weight: 700; }
.worst {
  margin-top: 0.75rem;
  padding: 0.75rem 0.875rem;
  border: 1px solid var(--color-line);
  border-radius: var(--radius);
  background: var(--color-ground);
  text-align: left;
}
.worst:hover { border-color: var(--color-primary-dark); background: var(--color-ground); }
.notice {
  margin-top: 0.75rem;
  padding-left: 0.75rem;
  border-left: 4px solid var(--color-level-2);
  font-size: 0.875rem;
}
</style>
