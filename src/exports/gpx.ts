import type { Section, TrackSample, TrekAnalysis } from '@/core/types'

export interface WaypointText {
  name(section: Section, index: number): string
  description(section: Section): string
}

/** Escapes XML and drops the control characters XML 1.0 forbids. */
export function escapeXml(text: string): string {
  return text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

const position = (p: TrackSample) => `lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"`
const height = (p: TrackSample) => (Number.isFinite(p.ele) ? `<ele>${p.ele.toFixed(1)}</ele>` : '')

/** GPX 1.1: one waypoint where each section begins, then the track. */
export function buildGpx(trek: TrekAnalysis, sections: Section[], name: string, text: WaypointText): string {
  const waypoints = sections.map((section, i) => {
    const p = trek.samples[section.start]!
    return `  <wpt ${position(p)}>${height(p)}<name>${escapeXml(text.name(section, i))}</name><desc>${escapeXml(text.description(section))}</desc><sym>Danger Area</sym><type>vertigo-${section.level}</type></wpt>`
  })
  const segments: string[] = []
  let current: number | null = null
  for (const p of trek.samples) {
    if (p.segment !== current) {
      if (current !== null) segments.push('    </trkseg>')
      segments.push('    <trkseg>')
      current = p.segment
    }
    segments.push(`      <trkpt ${position(p)}>${height(p)}</trkpt>`)
  }
  if (current !== null) segments.push('    </trkseg>')
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="HikeWithVertigo" xmlns="http://www.topografix.com/GPX/1/1">',
    `  <metadata><name>${escapeXml(name)}</name></metadata>`,
    ...waypoints,
    '  <trk>',
    `    <name>${escapeXml(name)}</name>`,
    ...segments,
    '  </trk>',
    '</gpx>',
    '',
  ].join('\n')
}
