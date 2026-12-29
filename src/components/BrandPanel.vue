<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import NewsDialog from './NewsDialog.vue'
import OfflineMenu from './OfflineMenu.vue'
import SideMenu from './SideMenu.vue'

const { t } = useI18n()
const news = useTemplateRef('news')
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-8 gap-y-3 px-2 py-1">
    <!-- The name stands on a ledge, and Vertigo is what lies beyond it. -->
    <h1 class="wordmark"><span>HikeWith</span><span>Vertigo</span></h1>
    <p class="flex-1 basis-36 text-sm font-medium">{{ t('brand.tagline') }}</p>
    <div class="relative flex flex-wrap gap-2 sm:ml-auto">
      <OfflineMenu />
      <SideMenu @news="news?.showAll()" />
    </div>
    <!-- Outside the menu: it also opens by itself after an update -->
    <NewsDialog ref="news" />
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
