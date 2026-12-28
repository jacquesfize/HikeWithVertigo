<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { setLocale, type Locale } from '@/i18n'
import DropdownButton from './DropdownButton.vue'
import NewsDialog from './NewsDialog.vue'
import OfflineMenu from './OfflineMenu.vue'

const { t, locale } = useI18n()
const languages: { value: Locale; label: string; flag: string }[] = [
  { value: 'fr', label: 'Français', flag: '🇫🇷' },
  { value: 'en', label: 'English', flag: '🇬🇧' },
]
const current = computed(() => languages.find((l) => l.value === locale.value))

function choose(value: Locale, close: () => void) {
  setLocale(value)
  close()
}
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-8 gap-y-3 px-2 py-1">
    <!-- The name stands on a ledge, and Vertigo is what lies beyond it. -->
    <h1 class="wordmark"><span>HikeWith</span><span>Vertigo</span></h1>
    <p class="flex-1 basis-36 text-sm font-medium">{{ t('brand.tagline') }}</p>
    <div class="relative flex flex-wrap gap-2 sm:ml-auto">
      <OfflineMenu />
      <NewsDialog />
      <DropdownButton :label="t('brand.sources')">
        <div class="w-88 max-w-[calc(100vw-3rem)] space-y-2 p-4 text-sm">
          <p>{{ t('brand.sourcesText') }}</p>
          <p>{{ t('brand.method') }}</p>
          <p>{{ t('brand.privacy') }}</p>
        </div>
      </DropdownButton>
      <DropdownButton :label="t('brand.language')">
        <template #label><span class="sr-only">{{ t('brand.language') }}</span><span aria-hidden="true">{{ current?.flag }}</span>{{ current?.label }}</template>
        <template #default="{ close }">
          <div class="flex flex-col gap-1 p-1">
            <button
              v-for="l in languages"
              :key="l.value"
              type="button"
              :lang="l.value"
              :aria-pressed="l.value === locale"
              class="flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-semibold"
              :class="l.value === locale ? 'bg-primary text-white' : 'hover:bg-ground'"
              @click="choose(l.value, close)"
            ><span aria-hidden="true">{{ l.flag }}</span>{{ l.label }}</button>
          </div>
        </template>
      </DropdownButton>
    </div>
  </header>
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
</style>
