<script setup lang="ts">
import { useFormat } from '@/i18n/format'
import { useOffline } from '@/stores/offline'
import { useTrek } from '@/stores/trek'
import AppIcon from './AppIcon.vue'
import DropdownButton from './DropdownButton.vue'

const store = useOffline()
const trek = useTrek()
const { t, percent, plain } = useFormat()

function open(close: () => void) {
  void store.open()
  close()
}
</script>

<template>
  <DropdownButton :label="t('offline.button')">
    <template #label>
      <AppIcon :name="store.online ? 'offline' : 'noNetwork'" class="-ml-1.5" />
      {{ store.online ? t('offline.button') : t('offline.noNetwork') }}
      <span v-if="store.progress !== null" aria-hidden="true">{{ percent(store.progress) }}</span>
    </template>
    <template #default="{ close }">
      <div class="w-80 max-w-[calc(100vw-3rem)] space-y-3 p-4 text-sm">
        <p v-if="!store.supported">{{ t('offline.insecure') }}</p>
        <template v-else>
          <div v-if="store.saved" class="space-y-2 border-b border-line pb-3">
            <h2 class="text-sm">{{ t('offline.saved') }}</h2>
            <p class="flex justify-between gap-3">
              <span class="truncate" :title="store.saved.name">{{ store.saved.name }}</span>
              <span class="shrink-0">{{ t('offline.size', { size: plain(store.saved.bytes / 1e6) }) }}</span>
            </p>
            <p v-if="store.saved.missing" class="font-semibold">{{ t('offline.missing', { n: store.saved.missing }, store.saved.missing) }}</p>
            <div class="flex gap-2">
              <button type="button" class="btn btn-plain flex-1" @click="open(close)">{{ t('offline.open') }}</button>
              <button type="button" class="btn btn-plain flex-1" :disabled="store.progress !== null" @click="store.remove()">{{ t('offline.remove') }}</button>
            </div>
          </div>

          <div v-if="store.progress !== null" class="space-y-2">
            <p class="flex justify-between font-semibold"><span>{{ t('offline.saving') }}</span><span>{{ percent(store.progress) }}</span></p>
            <div
              class="h-2 overflow-hidden rounded-md bg-line" role="progressbar" :aria-label="t('offline.saving')"
              aria-valuemin="0" aria-valuemax="100" :aria-valuenow="Math.round(store.progress * 100)"
            >
              <div class="h-full rounded-md bg-primary transition-[width] duration-300" :style="{ width: `${store.progress * 100}%` }" />
            </div>
            <button type="button" class="btn btn-plain w-full" @click="store.cancel()">{{ t('offline.cancel') }}</button>
          </div>
          <template v-else>
            <button type="button" class="btn w-full" :class="store.canStart ? 'btn-main' : 'btn-plain'" :disabled="!store.canStart" @click="store.save()">{{ t('offline.save') }}</button>
            <p v-if="!store.online">{{ t('offline.needNetwork') }}</p>
            <p v-else-if="!trek.analysis">{{ t('offline.needTrek') }}</p>
            <p v-else-if="store.saved">{{ t('offline.replaces') }}</p>
          </template>
          <p v-if="store.error" role="alert" class="rounded-md p-3 ring-2 ring-level-3">{{ t(`offline.errors.${store.error}`) }}</p>
          <p class="text-xs text-ink-soft">{{ t('offline.intro') }}</p>
        </template>
      </div>
    </template>
  </DropdownButton>
</template>
