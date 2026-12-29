<script setup lang="ts">
import type { Level } from '@/core/types'
import { useFormat } from '@/i18n/format'
import BasePanel from './BasePanel.vue'
import LevelMark from './LevelMark.vue'

/** What the four levels mean, shown until a track is open. */
const LEVELS: Level[] = [1, 2, 3, 4]
const { t, level } = useFormat()
</script>

<template>
  <BasePanel class="flex flex-col p-5" aria-labelledby="levels-title">
    <h2 id="levels-title" class="mb-3">{{ t('stats.levelsTitle') }}</h2>
    <ul class="flex grow flex-col justify-evenly gap-3">
      <li v-for="l in LEVELS" :key="l" class="flex gap-3">
        <LevelMark :level="l" class="mt-1" />
        <div class="leading-snug">
          <p class="font-bold">{{ level(l) }}</p>
          <p class="text-sm">{{ t(`levelHelp.${l}`) }}</p>
        </div>
      </li>
    </ul>
  </BasePanel>
</template>
