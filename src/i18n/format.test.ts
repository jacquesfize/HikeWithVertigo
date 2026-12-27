import { createApp, h } from 'vue'
import { describe, expect, it } from 'vitest'
import { fixtureTrek } from '@/dev/fixture'
import { i18n, setLocale } from '.'
import { en } from './en'
import { useFormat } from './format'
import { fr } from './fr'

function format() {
  let result!: ReturnType<typeof useFormat>
  const app = createApp({ setup: () => ((result = useFormat()), () => h('i')) })
  app.use(i18n).mount(document.createElement('div'))
  return result
}
const section = { ...fixtureTrek().scored.sections[0]!, length: 491, side: 'both' as const }
/** Non-breaking spaces read as ordinary ones here. */
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ')

describe('reasons', () => {
  it('presents a drop as a maximum, never over the whole section', () => {
    setLocale('fr')
    const f = format()
    expect(plain(f.reason({ factor: 'drop', value: 35, side: 'right' }, section))).toBe('Jusqu’à 35 m de vide à droite, sur un passage de 491 m')
    setLocale('en')
    expect(plain(f.reason({ factor: 'drop', value: 35, side: 'right' }, section))).toBe('Up to 35 m of drop on the right, along a 491 m section')
  })

  it('never claims both sides when the void alternates', () => {
    setLocale('fr')
    for (const factor of ['drop', 'slope'] as const) {
      expect(format().reason({ factor, value: 40 }, section)).toContain('tantôt à gauche, tantôt à droite')
    }
  })

  it('tells a hiking grade from real equipment', () => {
    setLocale('fr')
    const f = format()
    expect(f.reason({ factor: 'equipment', value: 0 }, section)).toBe('Sentier alpin exigeant selon OpenStreetMap')
    expect(plain(f.reason({ factor: 'equipment', value: 0, equipment: ['cable', 'ladder'] }, section))).toBe('Passage équipé : câble, échelle')
  })

  it('formats numbers for each language', () => {
    setLocale('fr')
    const f = format()
    expect(plain(f.length(3110))).toBe('3,1 km')
    expect(plain(f.percent(0.004))).toBe('< 1 %')
    setLocale('en')
    expect(plain(f.length(3110))).toBe('3.1 km')
  })
})

it('uses the same placeholders in both languages', () => {
  const holes = (o: object, path = ''): string[] =>
    Object.entries(o).flatMap(([k, v]) =>
      typeof v === 'string' ? [`${path}${k}:${[...new Set(v.match(/\{\w+\}/g))].sort()}`] : holes(v, `${path}${k}.`))
  expect(holes(en)).toEqual(holes(fr))
})
