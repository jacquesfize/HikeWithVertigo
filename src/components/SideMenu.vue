<script setup lang="ts">
import { computed, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { setLocale, type Locale } from '@/i18n'
import AppIcon from './AppIcon.vue'
import DropdownButton from './DropdownButton.vue'

/** What is read or set once in a while, in a drawer on the right: language, levels, news, sources and limits. */
defineEmits<{ levels: []; news: [] }>()
const { t, locale } = useI18n()
const drawer = useTemplateRef('drawer')
const languages: { value: Locale; label: string; flag: string }[] = [
  { value: 'fr', label: 'Français', flag: '🇫🇷' },
  { value: 'en', label: 'English', flag: '🇬🇧' },
]
const current = computed(() => languages.find((l) => l.value === locale.value)!)

function choose(value: Locale, close: () => void) {
  setLocale(value)
  close()
}
</script>

<template>
  <button type="button" class="btn btn-plain text-sm" aria-haspopup="dialog" data-testid="menu-open" @click="drawer?.showModal()">
    <AppIcon name="menu" class="-ml-1.5" />{{ t('menu.open') }}
  </button>
  <dialog ref="drawer" class="drawer" aria-labelledby="menu-title" data-testid="menu" @click.self="drawer?.close()">
    <div class="flex min-h-full flex-col px-5 py-4">
      <div class="flex items-center justify-between gap-4">
        <h2 id="menu-title">{{ t('menu.open') }}</h2>
        <button type="button" class="btn btn-round -mr-2" :aria-label="t('menu.close')" @click="drawer?.close()"><AppIcon name="close" /></button>
      </div>

      <div class="row relative mt-3">
        <span aria-hidden="true">{{ t('brand.language') }}</span>
        <DropdownButton :label="t('brand.language')">
          <template #label>
            <span class="sr-only">{{ t('brand.language') }}, {{ current.label }}</span>
            <span aria-hidden="true">{{ current.flag }}</span><span aria-hidden="true">{{ current.value.toUpperCase() }}</span>
          </template>
          <template #default="{ close }">
            <div class="flex flex-col gap-1 p-1">
              <button
                v-for="l in languages" :key="l.value" type="button" :lang="l.value" :aria-pressed="l.value === locale"
                class="flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-semibold"
                :class="l.value === locale ? 'bg-primary text-white' : 'hover:bg-ground'" @click="choose(l.value, close)"
              ><span aria-hidden="true">{{ l.flag }}</span>{{ l.label }}</button>
            </div>
          </template>
        </DropdownButton>
      </div>

      <button type="button" class="row link w-full" aria-haspopup="dialog" @click="$emit('levels')">{{ t('stats.levelsTitle') }}<AppIcon name="next" /></button>
      <button type="button" class="row link w-full" aria-haspopup="dialog" @click="$emit('news')">{{ t('news.button') }}<AppIcon name="next" /></button>

      <section class="border-t border-line pt-4" aria-labelledby="sources-title">
        <h3 id="sources-title" class="font-bold">{{ t('brand.sources') }}</h3>
        <div class="mt-2 space-y-3 text-sm">
          <p>{{ t('brand.sourcesText') }}</p>
          <p>{{ t('brand.method') }}</p>
          <p>{{ t('brand.privacy') }}</p>
        </div>
      </section>
    </div>
  </dialog>
</template>

<style scoped>
.drawer {
  position: fixed;
  inset: 0 0 0 auto;
  width: min(24rem, calc(100vw - 2.5rem));
  height: 100dvh;
  max-height: none;
  margin: 0;
  overflow-y: auto;
  /* The ledge of the wordmark, standing on its end */
  border-left: 6px solid var(--color-ink);
  background: var(--color-panel);
  color: inherit;
}
.drawer::backdrop { background: rgb(18 52 59 / 55%); }
.drawer[open] { transition: translate 0.2s ease-out; }
@starting-style {
  .drawer[open] { translate: 100% 0; }
}
.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  min-height: 3.75rem;
  border-top: 1px solid var(--color-line);
  font-weight: 700;
  text-align: left;
}
.link:hover { color: var(--color-primary-dark); }
.link:focus-visible { outline-offset: -3px; }
</style>
