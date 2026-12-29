import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Reason, Section } from '@/core/types'

/** Numbers and sentences in the current language. */
export function useFormat() {
  const { t, locale } = useI18n()
  const formats = computed(() => {
    const make = (options: Intl.NumberFormatOptions) => new Intl.NumberFormat(locale.value === 'en' ? 'en-GB' : 'fr-FR', options)
    return {
      metres: make({ style: 'unit', unit: 'meter', maximumFractionDigits: 0 }),
      kilometres: make({ style: 'unit', unit: 'kilometer', minimumFractionDigits: 1, maximumFractionDigits: 1 }),
      km: make({ minimumFractionDigits: 2, maximumFractionDigits: 2 }),
      degrees: make({ style: 'unit', unit: 'degree', unitDisplay: 'narrow', maximumFractionDigits: 0 }),
      percent: make({ style: 'percent', maximumFractionDigits: 0 }),
      plain: make({ maximumFractionDigits: 1 }),
    }
  })

  /** English formats use a plain space, which would let "10 m" break across lines. */
  const solid = (s: string) => s.replace(/ /g, '\u00a0')
  const metres = (v: number) => solid(formats.value.metres.format(v))
  /** Metres under 1 km, kilometres above. */
  const length = (v: number) => (v < 1000 ? metres(v) : solid(formats.value.kilometres.format(v / 1000)))
  /** Bare kilometre mark along the trail, e.g. "3,24". */
  const km = (dist: number) => formats.value.km.format(dist / 1000)
  /** Position of something on the trail: one mark when it is shorter than two samples. */
  const place = (s: { startDist: number; endDist: number }) =>
    s.endDist - s.startDist < 20 ? `km\u00a0${km(s.startDist)}` : t('detail.fromTo', { from: km(s.startDist), to: km(s.endDist) })
  const degrees = (v: number) => formats.value.degrees.format(Math.abs(v))
  /** A small share never reads as zero. */
  const percent = (ratio: number) =>
    ratio > 0 && ratio < 0.01 ? `< ${formats.value.percent.format(0.01)}` : formats.value.percent.format(ratio)
  const plain = (v: number) => formats.value.plain.format(v)
  const level = (l: number) => t(`levels.${l}`)

  function reason(r: Reason, section: Section): string {
    // Without a side the void alternates, as on switchbacks.
    const side = t(`side.${r.side ?? 'changing'}`)
    switch (r.factor) {
      case 'drop':
        return t('reason.drop', { value: metres(r.value), side, length: length(section.length) })
      case 'slope':
        return t('reason.slope', { value: degrees(r.value), side })
      case 'ridge':
        return t('reason.ridge', { value: metres(r.value) })
      case 'descent':
        return t('reason.descent', { value: degrees(r.value) })
      case 'equipment':
        // Without a list, only the hiking grade in OpenStreetMap is known.
        return r.equipment?.length ? t('reason.equipment', { list: r.equipment.map((e) => t(`equipment.${e}`)).join(', ') }) : t('reason.grade')
    }
  }

  /** The same in a few words, for the map. */
  function criterion(r: Reason, withSide = false): string {
    const side = withSide ? ` ${t(`side.${r.side ?? 'changing'}`)}` : ''
    switch (r.factor) {
      case 'drop':
        return t('criterion.drop', { value: metres(r.value) }) + side
      case 'slope':
        return t('criterion.slope', { value: degrees(r.value) }) + side
      case 'ridge':
        return t('criterion.ridge', { value: metres(r.value) })
      case 'descent':
        return t('criterion.descent', { value: degrees(r.value) })
      case 'equipment':
        return r.equipment?.length ? r.equipment.map((e) => t(`equipment.${e}`)).join(', ') : t('criterion.grade')
    }
  }

  return { t, locale, metres, length, km, place, degrees, percent, plain, level, reason, criterion }
}
