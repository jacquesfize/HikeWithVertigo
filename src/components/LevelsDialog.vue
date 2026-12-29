<script setup lang="ts">
import { useTemplateRef } from 'vue'
import type { Level } from '@/core/types'
import { useFormat } from '@/i18n/format'
import AppIcon from './AppIcon.vue'
import LevelMark from './LevelMark.vue'

/** What the four levels mean. Opened from the menu. */
const LEVELS: Level[] = [1, 2, 3, 4]
const { t, level } = useFormat()
const dialog = useTemplateRef('dialog')
defineExpose({ show: () => dialog.value?.showModal() })
</script>

<template>
  <dialog ref="dialog" class="panel dialog levels" aria-labelledby="levels-title" data-testid="levels-dialog" @click.self="dialog?.close()">
    <div class="p-5">
      <div class="flex items-start justify-between gap-4">
        <h2 id="levels-title">{{ t('stats.levelsTitle') }}</h2>
        <button type="button" class="btn btn-round -mt-1.5 -mr-1.5" :aria-label="t('stats.levelsClose')" @click="dialog?.close()"><AppIcon name="close" /></button>
      </div>
      <ul class="mt-3 space-y-3">
        <li v-for="l in LEVELS" :key="l" class="flex gap-3">
          <LevelMark :level="l" class="mt-1" />
          <div class="leading-snug">
            <p class="font-bold">{{ level(l) }}</p>
            <p class="text-sm">{{ t(`levelHelp.${l}`) }}</p>
          </div>
        </li>
      </ul>
    </div>
  </dialog>
</template>

<style scoped>
.levels { width: min(26rem, calc(100vw - 1.5rem)); }
</style>
