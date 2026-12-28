<script setup lang="ts">
import { onMounted, shallowRef, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { markSeen, RELEASES, takeNews, type Release } from '@/news'
import AppIcon from './AppIcon.vue'

/** A button that lists what changed in each version. Opens by itself once after an update. */
const { t, locale } = useI18n()
const dialog = useTemplateRef('dialog')
const shown = shallowRef<Release[]>([])
const updated = shallowRef(false)

const day = (date: string) =>
  // The date has no time: read in UTC, or it would be the day before in America
  new Intl.DateTimeFormat(locale.value === 'en' ? 'en-GB' : 'fr-FR', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(date))

function show(releases: Release[], afterUpdate: boolean) {
  shown.value = releases
  updated.value = afterUpdate
  dialog.value?.showModal()
}
function closed() {
  shown.value = []
  markSeen()
}
onMounted(() => {
  const news = takeNews()
  if (news.length) show(news, true)
})
</script>

<template>
  <button type="button" class="btn btn-plain text-sm" aria-haspopup="dialog" @click="show(RELEASES, false)">{{ t('news.button') }}</button>
  <dialog ref="dialog" class="panel dialog news" aria-labelledby="news-title" data-testid="news-dialog" @close="closed" @click.self="dialog?.close()">
    <div v-if="shown.length" class="p-5">
      <div class="flex items-start justify-between gap-4">
        <h2 id="news-title">{{ updated ? t('news.updated') : t('news.title') }}</h2>
        <button type="button" class="btn btn-round -mt-1.5 -mr-1.5" :aria-label="t('news.close')" @click="dialog?.close()"><AppIcon name="close" /></button>
      </div>
      <section v-for="r in shown" :key="r.id" class="mt-4 border-t border-line pt-3">
        <h3 class="text-sm font-semibold text-ink-soft"><time :datetime="r.date">{{ day(r.date) }}</time></h3>
        <ul class="mt-2 space-y-3">
          <li v-for="item in r.items" :key="item">
            <p class="font-bold">{{ t(`news.items.${item}.title`) }}</p>
            <p class="text-sm">{{ t(`news.items.${item}.text`) }}</p>
          </li>
        </ul>
      </section>
      <p v-if="updated" class="mt-4 text-sm text-ink-soft">{{ t('news.again') }}</p>
    </div>
  </dialog>
</template>

<style scoped>
.news { width: min(32rem, calc(100vw - 1.5rem)); }
</style>
