import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { GpxError, parseGpx } from './gpx'
import { buildTrack, gpxOrigin, trackStats } from './track'

const code = (xml: string) => {
  try {
    parseGpx(xml)
  } catch (e) {
    return (e as GpxError).code
  }
  return null
}
const pts = (n: number, tag = 'trkpt', lat0 = 45, ele = false) =>
  Array.from({ length: n }, (_, i) => `<${tag} lat="${lat0 + i * 0.001}" lon="5.5">${ele ? `<ele>${1000 + i}</ele>` : ''}</${tag}>`).join('')
const gpx = (body: string) => `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>`

describe('parseGpx', () => {
  it('reads tracks, names and missing heights', () => {
    const r = parseGpx(gpx(`<trk><name>A &amp; B</name><trkseg>${pts(5)}</trkseg></trk>`))
    expect(r.name).toBe('A & B')
    expect(r.segments).toHaveLength(1)
    expect(r.segments[0]!.every((p) => p.ele === null)).toBe(true)
  })
  it('accepts prefixed names and text before the declaration', () => {
    const xml = `\uFEFF\n<?xml version="1.0"?><g:gpx xmlns:g="http://www.topografix.com/GPX/1/1"><g:trk><g:trkseg>${pts(5, 'g:trkpt')}</g:trkseg></g:trk></g:gpx>`
    expect(parseGpx(xml).segments[0]).toHaveLength(5)
  })
  it('uses routes when there is no track', () => {
    expect(parseGpx(gpx(`<rte><name>R</name>${pts(5, 'rtept')}</rte>`))).toMatchObject({ name: 'R', segments: [{ length: 5 }] })
  })
  it('drops invalid and duplicate points', () => {
    const bad = '<trkpt lat="x" lon="5"/><trkpt lat="" lon=""/><trkpt lat="95" lon="5"/><trkpt lon="5"/>'
    const twice = '<trkpt lat="44.999" lon="5.5"/><trkpt lat="44.999" lon="5.5"/>'
    expect(parseGpx(gpx(`<trk><trkseg>${bad}${twice}${pts(5)}</trkseg></trk>`)).segments[0]).toHaveLength(6)
  })
  it('gives a code for each failure', () => {
    expect(code('not xml')).toBe('invalid')
    expect(code('')).toBe('invalid')
    expect(code('<gpx><trk>')).toBe('invalid')
    expect(code('<kml></kml>')).toBe('invalid')
    expect(code(gpx('<wpt lat="45" lon="5"/>'))).toBe('empty')
    expect(code(gpx('<trk><trkseg><trkpt lat="45" lon="5"/><trkpt lat="45.0001" lon="5"/></trkseg></trk>'))).toBe('too-short')
    expect(code(gpx(`<trk><trkseg>${pts(800)}</trkseg></trk>`))).toBe('too-long')
  })
})

describe('buildTrack', () => {
  const build = (xml: string) => {
    const g = parseGpx(xml)
    return buildTrack(g, gpxOrigin(g))
  }
  it('never bridges segments nor counts the gap', () => {
    const s = build(gpx(`<trk><trkseg>${pts(5)}</trkseg><trkseg>${pts(5, 'trkpt', 45.1)}</trkseg></trk>`))
    const cut = s.findIndex((p) => p.segment === 1)
    expect(s[cut]!.dist).toBe(s[cut - 1]!.dist)
    expect(s[cut]!.y - s[cut - 1]!.y).toBeGreaterThan(9000)
    expect(s[s.length - 1]!.dist).toBeCloseTo(2 * 444.8, -1)
  })
  it('samples about every 10 m and keeps switchbacks', () => {
    const d = 0.0005
    const zigzag = Array.from({ length: 8 }, (_, i) => `<trkpt lat="${45 + i * 0.0001}" lon="${5 + (i % 2) * d}"/>`).join('')
    const s = build(gpx(`<trk><trkseg>${zigzag}</trkseg></trk>`))
    const xs = s.map((p) => p.x)
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(36)
    for (let i = 1; i < s.length; i++) expect(s[i]!.dist - s[i - 1]!.dist).toBeCloseTo(10, 0)
  })
  it('reads the example', () => {
    const s = build(readFileSync('public/examples/dent-de-crolles.gpx', 'utf8'))
    expect(s.length).toBeGreaterThan(300)
    expect(s.every((p) => Number.isFinite(p.x + p.y + p.ele))).toBe(true)
  })
})

describe('extent limit', () => {
  const seg = (points: [number, number][]) =>
    `<trkseg>${points.map(([lat, lon]) => `<trkpt lat="${lat}" lon="${lon}"/>`).join('')}</trkseg>`
  it('refuses short tracks that span the world', () => {
    // Across the date line: 200 m walked, 40,000 km once projected
    expect(code(gpx(`<trk>${seg([[45, 179.999], [45, -179.999]])}</trk>`))).toBe('too-long')
    // Two short walks on different continents
    expect(code(gpx(`<trk>${seg([[45, 5], [45.01, 5]])}${seg([[-30, 140], [-30.01, 140]])}</trk>`))).toBe('too-long')
  })
  it('accepts stages separated by a transfer', () => {
    expect(parseGpx(gpx(`<trk>${seg([[45, 5], [45.01, 5]])}${seg([[45.5, 5.5], [45.51, 5.5]])}</trk>`)).segments).toHaveLength(2)
  })
})

describe('trackStats', () => {
  const at = (heights: number[]) => trackStats(heights.map((ele, i) => ({ x: 0, y: i * 10, lon: 0, lat: 0, ele, dist: i * 10, segment: 0 })))
  it('ignores height noise', () => {
    expect(at(Array.from({ length: 200 }, (_, i) => 100 + (i % 2) * 3))).toMatchObject({ ascent: 0, descent: 0 })
  })
  it('counts real climbs', () => {
    const s = at([...Array.from({ length: 50 }, (_, i) => i * 2 + (i % 2)), ...Array.from({ length: 50 }, (_, i) => 98 - i)])
    expect(s.ascent).toBeCloseTo(99, -0.5)
    expect(s.descent).toBeCloseTo(50, -0.5)
  })
})
