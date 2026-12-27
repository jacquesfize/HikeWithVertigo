<script setup lang="ts">
import { computed, ref, useTemplateRef } from 'vue'
import { LEVEL_MIN } from '@/core/config'
import { explainPoint, levelOf, type FactorDetail } from '@/core/score'
import type { Level } from '@/core/types'
import { useFormat } from '@/i18n/format'
import { useSettings } from '@/stores/settings'
import { useTrek } from '@/stores/trek'
import AppIcon from './AppIcon.vue'
import LevelMark from './LevelMark.vue'

/** A button that opens the step-by-step score of the selected section, or of the whole trail if there is none. */
defineOptions({ inheritAttrs: false })
const store = useTrek()
const settings = useSettings()
const { t, metres, km, degrees, percent, level } = useFormat()
const dialog = useTemplateRef('dialog')
const open = ref(false)

const index = computed(() => {
  if (store.selected) return store.selected.peak
  const scores = store.scored!.scores
  return scores.reduce((best, s, i) => (s > scores[best]! ? i : best), 0)
})
const point = computed(() => store.analysis!.metrics[index.value]!)
const result = computed(() => explainPoint(point.value, settings.vertigo))
const reached = computed<Level>(() => store.selected?.level ?? levelOf(result.value.score))

const amount = (f: FactorDetail, v: number) => (f.factor === 'slope' || f.factor === 'descent' ? degrees(v) : metres(v))
function measure(f: FactorDetail): string {
  if (f.factor === 'equipment') {
    const { equipment, sac } = point.value
    if (equipment.length) return equipment.map((e) => t(`equipment.${e}`)).join(', ')
    return sac ? t('calc.grade', { grade: sac }) : t('calc.nothing')
  }
  const side = f.factor === 'ridge' ? t('side.both') : f.side ? t(`side.${f.side}`) : ''
  return `${amount(f, f.value)} ${side}`.trim()
}
const notes = (f: FactorDetail) =>
  [
    f.ramp && t('calc.range', { from: amount(f, f.ramp.from), to: amount(f, f.ramp.to) }),
    f.factor === 'equipment' && !point.value.equipment.length && point.value.sac && t('calc.gradeFrom'),
    f.full - f.effect > 0.005 && t('calc.reduced'),
  ].filter(Boolean).join(', ')

function show() {
  open.value = true
  dialog.value?.showModal()
}
</script>

<template>
  <button type="button" class="btn btn-plain min-h-9 px-3 text-sm" aria-haspopup="dialog" data-testid="calc-open" v-bind="$attrs" @click="show">
    {{ t('calc.open') }}
  </button>
  <dialog ref="dialog" class="panel calc" aria-labelledby="calc-title" data-testid="calc-dialog" @close="open = false" @click.self="dialog?.close()">
    <div v-if="open" class="p-5">
      <div class="flex items-start justify-between gap-4">
        <h2 id="calc-title">{{ store.selected ? t('calc.title') : t('calc.titleNone') }}</h2>
        <button type="button" class="btn btn-round -mt-1.5 -mr-1.5" :aria-label="t('calc.close')" @click="dialog?.close()"><AppIcon name="close" /></button>
      </div>
      <p class="text-sm">{{ t(store.selected ? 'calc.where' : 'calc.whereNone', { km: km(store.analysis!.samples[index]!.dist) }) }}</p>

      <table class="mt-3 w-full">
        <thead>
          <tr class="text-sm">
            <th scope="col">{{ t('calc.factor') }}</th>
            <th scope="col">{{ t('calc.effect') }}</th>
            <th scope="col">{{ t('calc.weight') }}</th>
            <th scope="col">{{ t('calc.points') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="f in result.factors" :key="f.factor">
            <th scope="row">
              <span class="font-bold">{{ t(`settings.factors.${f.factor}`) }}</span>
              <span class="block text-sm font-medium">{{ measure(f) }}</span>
              <span v-if="notes(f)" class="block text-xs font-normal text-ink-soft">{{ notes(f) }}</span>
            </th>
            <td>{{ percent(f.effect) }}</td>
            <td>{{ percent(f.weight) }}</td>
            <td class="font-bold">{{ f.points ? `+${f.points}` : 0 }}</td>
          </tr>
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" colspan="3">
              <span class="flex flex-wrap items-center gap-x-2 font-bold">{{ t('calc.score') }} <LevelMark :level="reached" /> {{ level(reached) }}</span>
            </th>
            <td class="text-xl font-extrabold">{{ result.score }}</td>
          </tr>
        </tfoot>
      </table>

      <ul class="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm" :aria-label="t('calc.scale')">
        <li v-for="(min, i) in LEVEL_MIN" :key="min" class="flex items-center gap-1.5">
          <LevelMark :level="(i + 1) as Level" />{{ level(i + 1) }} {{ t('calc.from', { n: min }) }}
        </li>
      </ul>
      <p class="mt-3 text-sm">{{ t('calc.how') }}</p>
      <p class="mt-2 text-sm">{{ t('calc.basis') }}</p>
    </div>
  </dialog>
</template>

<style scoped>
.calc { position: fixed; margin: auto; width: min(42rem, calc(100vw - 1.5rem)); max-height: calc(100dvh - 1.5rem); overflow-y: auto; color: inherit; }
.calc::backdrop { background: rgb(18 52 59 / 55%); }
th, td { padding: 0.5rem 0 0.5rem 0.75rem; border-bottom: 1px solid var(--color-line); vertical-align: top; text-align: right; }
th:first-child { padding-left: 0; text-align: left; }
@media (width < 30rem) { th, td { padding-left: 0.5rem; font-size: 0.875rem; } }
tfoot th, tfoot td { border-bottom: 0; vertical-align: middle; }
</style>
