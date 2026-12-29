import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import { equipmentStretches, type EquipmentStretch } from '@/core/equipment'
import { GpxError, parseGpx } from '@/core/gpx'
import { scoreTrek } from '@/core/score'
import type { AnalysisProgress, GpxErrorCode, ScoredTrek, Section, TrekAnalysis } from '@/core/types'
import { analyseTrek } from '@/services/analyse'
import { useSettings } from './settings'

export type TrekError = GpxErrorCode | 'network'
export const EXAMPLE_URL = '/examples/dent-de-crolles.gpx'

export const useTrek = defineStore('trek', () => {
  const settings = useSettings()
  const status = ref<'empty' | 'loading' | 'ready'>('empty')
  const error = ref<TrekError | null>(null)
  const progress = ref<AnalysisProgress | null>(null)
  const fileName = ref<string | null>(null)
  const analysis = shallowRef<TrekAnalysis | null>(null)
  const selectedId = ref<string | null>(null)
  /** Sample under the pointer in the profile. */
  const hovered = ref<number | null>(null)
  /** Grows each time a section is picked, even the same one again. */
  const picks = ref(0)
  /** Stretch the map was last sent to, outside any section choice; often a single point. A new object each time. */
  const visited = shallowRef<{ from: number; to: number } | null>(null)
  let running: AbortController | null = null

  const scored = computed<ScoredTrek | null>(() =>
    analysis.value ? scoreTrek(analysis.value, settings.vertigo) : null,
  )
  const sections = computed<Section[]>(() => scored.value?.sections ?? [])
  const worst = computed<Section | null>(() =>
    sections.value.reduce<Section | null>((a, b) => (!a || b.peakScore > a.peakScore ? b : a), null),
  )
  /** Moving a slider may resize the selected section: keep the one holding its peak. */
  const lastPeak = ref<number | null>(null)
  const selected = computed<Section | null>(() => {
    if (selectedId.value === null) return null
    const exact = sections.value.find((s) => s.id === selectedId.value)
    if (exact) return exact
    const peak = lastPeak.value
    return peak === null ? null : (sections.value.find((s) => s.start <= peak && s.end >= peak) ?? null)
  })
  /** Everything OpenStreetMap knows on the trail, inside difficult sections or not. */
  const equipment = computed<EquipmentStretch[]>(() =>
    analysis.value ? equipmentStretches(analysis.value.samples, analysis.value.metrics) : [],
  )
  const exposedLength = computed(() => sections.value.reduce((sum, s) => sum + s.length, 0))

  function visit(from: number, to = from) {
    visited.value = { from, to }
  }

  function select(id: string | null) {
    visited.value = null
    selectedId.value = id
    picks.value++
    lastPeak.value = sections.value.find((s) => s.id === id)?.peak ?? null
  }

  function selectNext(step: 1 | -1) {
    const list = sections.value
    if (!list.length) return
    const i = list.findIndex((s) => s.id === selected.value?.id)
    const next = i < 0 ? (step === 1 ? 0 : list.length - 1) : (i + step + list.length) % list.length
    select(list[next]!.id)
  }

  function show(result: TrekAnalysis, name: string | null) {
    analysis.value = result
    fileName.value = name
    hovered.value = null
    select(worst.value?.id ?? null)
  }

  /** Shows a saved analysis, without network or computing. */
  function open(result: TrekAnalysis, name: string | null) {
    running?.abort()
    running = null
    error.value = null
    show(result, name)
    status.value = 'ready'
  }

  /** On failure the previous trek, if any, stays on screen. */
  async function load(xml: string, name: string) {
    running?.abort()
    const run = (running = new AbortController())
    error.value = null
    progress.value = null
    status.value = 'loading'
    try {
      const gpx = parseGpx(xml)
      const result = await analyseTrek(
        gpx,
        (p) => {
          if (running === run) progress.value = p
        },
        run.signal,
      )
      if (running !== run) return
      show(result, name)
    } catch (e) {
      if (running !== run) return
      error.value = e instanceof GpxError ? e.code : 'network'
    }
    status.value = analysis.value ? 'ready' : 'empty'
  }

  async function loadFile(file: File) {
    await load(await file.text(), file.name)
  }

  async function loadExample() {
    try {
      const response = await fetch(EXAMPLE_URL)
      if (!response.ok) throw new Error(String(response.status))
      await load(await response.text(), 'dent-de-crolles.gpx')
    } catch {
      error.value = 'network'
    }
  }

  return {
    status, error, progress, fileName, analysis, scored, sections, worst, selected, exposedLength, equipment, hovered, picks, visited,
    select, visit, selectNext, open, loadFile, loadExample,
  }
})
