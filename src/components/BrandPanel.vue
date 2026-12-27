<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { setLocale, type Locale } from '@/i18n'
import SegmentedControl from './SegmentedControl.vue'

const { t, locale } = useI18n()
const model = computed<Locale>({ get: () => locale.value as Locale, set: setLocale })
const languages = [
  { value: 'fr' as const, label: 'Français' },
  { value: 'en' as const, label: 'English' },
]
</script>

<template>
  <!-- Printed straight on the map sheet, like a cartouche: no glass. -->
  <footer class="flex flex-col justify-end gap-2.5 px-2 pb-1">
    <!-- The name stands on a ledge, and Vertigo is what lies beyond it. -->
    <h1 class="wordmark"><span>HikeWith</span><span>Vertigo</span></h1>
    <p class="text-sm font-medium">{{ t('brand.tagline') }}</p>
    <SegmentedControl v-model="model" class="chip self-start text-sm" :legend="t('brand.language')" :options="languages" />
    <details class="text-sm">
      <summary class="inline-flex min-h-10 items-center font-semibold underline underline-offset-4">{{ t('brand.sources') }}</summary>
      <div class="chip space-y-2 p-4">
        <p>{{ t('brand.sourcesText') }}</p>
        <p>{{ t('brand.method') }}</p>
      </div>
    </details>
  </footer>
</template>

<style scoped>
.wordmark { display: flex; font-size: 1.75rem; font-weight: 850; line-height: 1; letter-spacing: -0.02em; }
.wordmark span:first-child {
  height: 3.75rem;
  padding-right: 0.375rem;
  background:
    linear-gradient(var(--color-ink), var(--color-ink)) 0 1.875rem / calc(100% - 3px) 6px no-repeat,
    linear-gradient(var(--color-ink), var(--color-ink)) 100% 1.875rem / 6px 100% no-repeat;
}
.wordmark span:last-child { align-self: end; padding: 0 0 0.0625rem 0.5rem; }
@media (64rem <= width < 80rem) { .wordmark { font-size: 1.5rem; } }
</style>
