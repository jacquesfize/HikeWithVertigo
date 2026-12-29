<script setup lang="ts">
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOffline } from '@/stores/offline'
import AppIcon from './AppIcon.vue'
import LevelsDialog from './LevelsDialog.vue'
import NewsDialog from './NewsDialog.vue'
import SideMenu from './SideMenu.vue'

const { t } = useI18n()
const offline = useOffline()
const levels = useTemplateRef('levels')
const news = useTemplateRef('news')
</script>

<template>
  <header class="flex flex-wrap items-center gap-x-4 gap-y-3 px-2 py-1">
    <!-- The name stands on a ledge, and Vertigo is what lies beyond it. -->
    <h1 class="wordmark"><span>HikeWith</span><span>Vertigo</span></h1>
    <div class="ml-auto flex flex-wrap items-center gap-4">
      <p v-if="!offline.online" class="flex items-center gap-1.5 text-sm font-semibold" role="status"><AppIcon name="noNetwork" />{{ t('offline.noNetwork') }}</p>
      <SideMenu @levels="levels?.show()" @news="news?.showAll()" />
    </div>
    <LevelsDialog ref="levels" />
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
/* Leaves room for the menu on the same line */
@media (width < 26rem) { .wordmark { font-size: 1.5rem; } }
.wordmark span:last-child { align-self: end; padding: 0 0 0.0625rem 0.5rem; }
</style>
