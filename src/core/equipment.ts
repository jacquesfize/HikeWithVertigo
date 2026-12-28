import type { PointMetrics, ShownEquipment, TrackSample } from './types'

/** Order of display, from the most to the least impressive. */
export const EQUIPMENT: ShownEquipment[] = ['via-ferrata', 'ladder', 'cable', 'assisted', 'bridge', 'road-bridge']

/** Line drawings on a 24 x 24 grid, shared by the panels and the 3D map. */
export const EQUIPMENT_ICONS: Record<ShownEquipment, string> = {
  // Carabiner, ladder, rope between two anchors, handrail, hanging footbridge, stone arch
  'via-ferrata': 'M7 13v3a5 5 0 0 0 10 0V8A5 5 0 0 0 7 8l4 5',
  ladder: 'M8 3v18M16 3v18M8 7.5h8M8 12h8M8 16.5h8',
  cable: 'M7.5 17.5c6 0 3-11 9-11M2.5 17.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M16.5 6.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
  assisted: 'M3 7h18M6 7v13M12 7v13M18 7v13',
  bridge: 'M4 5v14M20 5v14M2 16h20M4 6c4 7 12 7 16 0M12 11.5V16',
  'road-bridge': 'M2 7h20M3.5 7v12M20.5 7v12M6.5 19a5.5 7 0 0 1 11 0',
}

/** One piece of equipment along the trail. Independent from the person's settings. */
export interface EquipmentStretch {
  kind: ShownEquipment
  /** Inclusive sample indexes. */
  start: number
  end: number
  startDist: number
  endDist: number
}

/** Groups neighbouring samples of the same kind, in walking order. */
export function equipmentStretches(samples: TrackSample[], metrics: PointMetrics[]): EquipmentStretch[] {
  const list: EquipmentStretch[] = []
  for (const kind of EQUIPMENT) {
    let last: EquipmentStretch | null = null
    metrics.forEach((m, i) => {
      if (!(kind === 'road-bridge' ? m.roadBridge : m.equipment.includes(kind))) return
      const s = samples[i]!
      // One sample without a match is matching noise, not the end of a cable
      if (last && i - last.end <= 2 && samples[last.end]!.segment === s.segment) {
        last.end = i
        last.endDist = s.dist
      } else list.push((last = { kind, start: i, end: i, startDist: s.dist, endDist: s.dist }))
    })
  }
  return list.sort((a, b) => a.start - b.start)
}

/** Marks closer than this share one place on the map, metres. */
const SAME_PLACE = 15

export interface EquipmentMark { kind: ShownEquipment; index: number; /** Samples of the stretch. */ start: number; end: number; /** Marks of other kinds already at this place. */ stack: number }

/** One mark in the middle of each stretch. A bridge crossed on the way out and back is marked once. */
export function equipmentMarks(stretches: EquipmentStretch[], samples: TrackSample[]): EquipmentMark[] {
  const marks: EquipmentMark[] = []
  for (const { kind, start, end } of stretches) {
    const p = samples[(start + end) >> 1]!
    const near = marks.filter((m) => Math.hypot(samples[m.index]!.x - p.x, samples[m.index]!.y - p.y) <= SAME_PLACE)
    if (near.some((m) => m.kind === kind)) continue
    // Marks of one place share a point, so that the map can stack their icons
    marks.push({ kind, start, end, index: near[0]?.index ?? (start + end) >> 1, stack: near.length })
  }
  return marks
}
