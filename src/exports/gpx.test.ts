import { describe, expect, it } from 'vitest'
import { fixtureTrek } from '@/dev/fixture'
import { buildGpx, escapeXml } from './gpx'

const text = { name: (_: unknown, i: number) => `${i + 1}. A & B`, description: () => 'vide <45 m> "à droite"' }

function build(change?: (t: ReturnType<typeof fixtureTrek>) => void) {
  const fixture = fixtureTrek()
  change?.(fixture)
  const xml = buildGpx(fixture.trek, fixture.scored.sections, "L'Œille & <co>", text)
  return { fixture, xml, doc: new DOMParser().parseFromString(xml, 'application/xml') }
}

describe('buildGpx', () => {
  it('escapes names and descriptions', () => {
    const { xml } = build()
    expect(xml).toContain('<name>L&apos;Œille &amp; &lt;co&gt;</name>')
    expect(xml).toContain('<desc>vide &lt;45 m&gt; &quot;à droite&quot;</desc>')
    expect(escapeXml('a\u0000b\u000bc\n')).toBe('abc\n')
  })

  it('writes one waypoint per section, at its start', () => {
    const { doc, fixture } = build()
    const points = [...doc.getElementsByTagName('wpt')]
    expect(points).toHaveLength(2)
    const start = fixture.trek.samples[120]!
    expect(Number(points[0]!.getAttribute('lat'))).toBeCloseTo(start.lat, 5)
    expect(Number(points[0]!.getAttribute('lon'))).toBeCloseTo(start.lon, 5)
  })

  it('follows the GPX 1.1 element order', () => {
    const { xml } = build()
    expect(xml.indexOf('<metadata>')).toBeLessThan(xml.indexOf('<wpt'))
    expect(xml.lastIndexOf('</wpt>')).toBeLessThan(xml.indexOf('<trk>'))
    expect(xml).toMatch(/<wpt [^>]+><ele>[^<]+<\/ele><name>[^<]+<\/name><desc>[^<]+<\/desc><sym>[^<]+<\/sym><type>[^<]+<\/type><\/wpt>/)
  })

  it('keeps every sample and separates segments', () => {
    const { doc, xml } = build(({ trek }) => trek.samples.slice(200).forEach((s) => (s.segment = 1)))
    expect(doc.getElementsByTagName('trkpt')).toHaveLength(301)
    expect(xml.match(/<trkseg>/g)).toHaveLength(2)
    expect(xml.match(/<\/trkseg>/g)).toHaveLength(2)
  })

  it('omits unknown heights', () => {
    const { xml } = build(({ trek }) => (trek.samples[0]!.ele = NaN))
    expect(xml).not.toContain('NaN')
  })
})
