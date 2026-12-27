<script setup lang="ts">
import { computed } from 'vue'
import type { SceneCallbacks } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import { useTrek } from '@/stores/trek'
import AppIcon from './AppIcon.vue'
import { credits } from './credits'
import GlassPanel from './GlassPanel.vue'

export type SceneError = Parameters<NonNullable<SceneCallbacks['onError']>>[0]
defineProps<{ title: string; empty: boolean; loading: boolean; error: SceneError | null }>()
defineEmits<{ retry: []; dismiss: [] }>()

const { t } = useFormat()
const settings = useSettings()
const store = useTrek()
const sources = computed(() => credits(settings.layer, store.analysis?.terrain))
</script>

<template>
  <GlassPanel class="flex p-2" :class="empty ? 'glass-clear min-h-56 sm:min-h-72' : 'min-h-104'" :aria-label="title">
    <div class="relative grow overflow-hidden rounded-[1.3125rem]" :class="{ 'bg-mist shadow-[0_0_0_1px_rgb(18_52_59/0.25)]': !empty }">
      <!-- The 3D scene adds its canvas to this slot. -->
      <slot name="host" />

      <div v-if="empty" class="absolute inset-0 grid content-center p-5 sm:p-7"><slot name="empty" /></div>

      <template v-else>
        <slot />
        <p class="credits">
          <template v-for="(c, i) in sources" :key="c.key"><template v-if="i">, </template><a :href="c.href" target="_blank" rel="noopener">{{ t(c.key) }}</a></template>
        </p>
        <p v-if="loading && !error" class="chip absolute top-1/2 left-1/2 -translate-1/2 px-5 py-2.5 font-semibold whitespace-nowrap" role="status">
          {{ t('map.loading') }}
        </p>
        <div v-if="error" class="chip absolute top-1/2 left-1/2 z-10 w-[min(22rem,calc(100%-2rem))] -translate-1/2 p-4" role="alert">
          <p class="pr-9">{{ t(`sceneError.${error}`) }}</p>
          <button type="button" class="btn btn-round absolute top-2 right-2" :aria-label="t('sceneError.dismiss')" @click="$emit('dismiss')"><AppIcon name="close" /></button>
          <button v-if="error !== 'webgl'" type="button" class="btn btn-main mt-3" @click="$emit('retry')">{{ t('sceneError.retry') }}</button>
        </div>
      </template>
    </div>
  </GlassPanel>
</template>

<style scoped>
.credits {
  position: absolute;
  right: 0;
  bottom: 0;
  padding: 0.1875rem 0.75rem 0.125rem 0.625rem;
  border-top-left-radius: 0.625rem;
  background: rgb(247 251 252 / 0.88);
  font-size: 0.75rem;
}
.credits a:hover { text-decoration: underline; }
</style>
