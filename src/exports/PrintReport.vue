<script setup lang="ts">
import { computed } from 'vue'
import { creditText } from '@/components/credits'
import EquipmentIcon from '@/components/EquipmentIcon.vue'
import ElevationProfile from '@/components/ElevationProfile.vue'
import { strengthKey } from '@/components/strength'
import type { FactorKey } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import { useTrek } from '@/stores/trek'
import { reportImages } from './report'

const FACTORS: FactorKey[] = ['drop', 'slope', 'ridge', 'descent', 'equipment']
const store = useTrek()
const settings = useSettings()
const { t, locale, length, metres, km, place, level, reason } = useFormat()
const date = computed(() => new Intl.DateTimeFormat(locale.value, { dateStyle: 'long' }).format(new Date()))
</script>

<template>
  <article v-if="store.analysis && store.scored" class="print-report">
    <h1>{{ store.analysis.name ?? store.fileName }}</h1>
    <p>{{ t('report.title') }}. {{ t('report.date', { date }) }}.</p>

    <dl>
      <div><dt>{{ t('stats.distance') }}</dt><dd>{{ length(store.analysis.stats.length) }}</dd></div>
      <div><dt>{{ t('stats.ascent') }}</dt><dd>{{ metres(store.analysis.stats.ascent) }}</dd></div>
      <div><dt>{{ t('stats.descent') }}</dt><dd>{{ metres(store.analysis.stats.descent) }}</dd></div>
      <div><dt>{{ t('stats.altitude') }}</dt><dd>{{ t('stats.range', { min: metres(store.analysis.stats.minEle), max: metres(store.analysis.stats.maxEle) }) }}</dd></div>
      <div><dt>{{ t('stats.exposed') }}</dt><dd>{{ store.exposedLength ? length(store.exposedLength) : t('stats.none') }}</dd></div>
    </dl>
    <p v-if="store.analysis.terrain !== 'ign'"><b>{{ t(`stats.${store.analysis.terrain}`) }}</b></p>
    <p v-if="!store.analysis.osmAvailable"><b>{{ t('stats.osmMissing') }}</b></p>

    <ElevationProfile :trek="store.analysis" :scored="store.scored" :fixed="{ width: 680, height: 200 }" />

    <h2>{{ t('detail.list') }}</h2>
    <table v-if="store.sections.length">
      <thead>
        <tr><th></th><th>{{ t('report.level') }}</th><th>{{ t('report.km') }}</th><th>{{ t('report.length') }}</th><th>{{ t('report.drop') }}</th><th>{{ t('report.reasons') }}</th></tr>
      </thead>
      <tbody>
        <tr v-for="(s, i) in store.sections" :key="s.id">
          <td>{{ i + 1 }}</td>
          <td><b>{{ level(s.level) }}</b></td>
          <td>{{ t('detail.fromTo', { from: km(s.startDist), to: km(s.endDist) }) }}</td>
          <td>{{ length(s.length) }}</td>
          <td>{{ metres(s.maxDrop) }}</td>
          <td><div v-for="r in s.reasons" :key="r.factor">{{ reason(r, s) }}</div></td>
        </tr>
      </tbody>
    </table>
    <p v-else>{{ t('detail.noneTitle') }}. {{ t('detail.noneText') }}</p>

    <template v-if="store.analysis.osmAvailable">
      <h2>{{ t('equipmentList.title') }}</h2>
      <p v-if="!store.equipment.length">{{ t('equipmentList.none') }}</p>
      <ul v-else class="equipment">
        <li v-for="e in store.equipment" :key="`${e.kind}-${e.start}`"><EquipmentIcon :kind="e.kind" />{{ t(`equipment.${e.kind}`) }}, {{ place(e) }}</li>
      </ul>
    </template>

    <div class="pictures">
      <figure v-if="reportImages?.map"><img :src="reportImages.map" alt="" /><figcaption>{{ t('report.map') }}</figcaption></figure>
      <figure v-if="reportImages?.preview"><img :src="reportImages.preview" alt="" /><figcaption>{{ t('report.preview') }}</figcaption></figure>
    </div>
    <p v-if="reportImages?.map || reportImages?.preview">{{ creditText(t, settings.layer, store.analysis.terrain) }}</p>

    <h2>{{ t('report.settings') }}</h2>
    <p>{{ t('report.preset') }}{{ locale === 'fr' ? '\u00a0:' : ':' }} {{ t(`settings.preset.${settings.vertigo.preset}`) }}.</p>
    <ul>
      <li v-for="f in FACTORS" :key="f">{{ t(`settings.factors.${f}`) }}{{ locale === 'fr' ? '\u00a0:' : ':' }} {{ t(`settings.strength.${strengthKey(settings.vertigo.weights[f])}`) }}</li>
    </ul>

    <h2>{{ t('detail.limitsTitle') }}</h2>
    <p>{{ t('detail.limits') }}</p>
    <p>{{ t('brand.sourcesText') }}</p>
    <p>{{ t('brand.tagline') }}</p>
  </article>
</template>

<style scoped>
/* Laid out but unseen on screen, so pictures are decoded before printing. */
.print-report { position: absolute; left: -9999px; width: 680px; visibility: hidden; font-size: 10.5pt; }
@media print {
  .print-report { position: static; width: auto; visibility: visible; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
h1 { font-size: 20pt; font-weight: 800; line-height: 1.1; }
h2 { margin: 1.25rem 0 0.375rem; break-after: avoid; }
p + p { margin-top: 0.375rem; }
dl { display: flex; flex-wrap: wrap; gap: 0.5rem 2rem; margin-block: 1rem; }
dd { font-weight: 700; }
table { width: 100%; border-collapse: collapse; }
th, td { padding: 0.375rem 0.75rem 0.375rem 0; border-bottom: 1px solid #12343b; text-align: left; vertical-align: top; }
td:nth-child(-n + 5) { white-space: nowrap; }
tr, figure { break-inside: avoid; }
.equipment { display: flex; flex-wrap: wrap; gap: 0.25rem 1.25rem; }
.equipment li { display: flex; align-items: center; gap: 0.375rem; break-inside: avoid; }
.pictures { display: flex; gap: 1rem; margin-top: 1.25rem; }
figure { flex: 1; min-width: 0; }
img { width: 100%; }
</style>
