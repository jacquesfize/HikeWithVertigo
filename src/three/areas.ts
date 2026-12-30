import { cropBounds, longestSide, padBounds } from '@/core/geo'
import type { Bounds, Section, TrekAnalysis } from '@/core/types'

/**
 * Areas the 3D views load. Shared with offline saving, which must ask for exactly the
 * same ones. No Three.js here: the page reads this without opening a 3D view.
 */
export interface Area { bounds: Bounds; cell: number }
interface Point { x: number; y: number }

const PADDING = 150
const MAX_SIDE = 1000
/** IGN LiDAR holds real detail down to this size, metres. */
const FINEST = 0.5
/** Phones get a lighter mesh. */
const SECTION_SIDE = matchMedia('(pointer: coarse)').matches ? 500 : 900
const OVERVIEW_SIDE = 340
/** Coarse landscape around the block, only for the eye-level view. */
export const SURROUNDINGS = 2500
const SURROUNDINGS_SIDE = 420
/** Block loaded when walking on, past the first one: side and smallest cell, metres. Lighter, as it is built during the walk. */
const STRETCH = 450
const STRETCH_CELL = 0.75

export function overviewArea(trek: TrekAnalysis): Area {
  const bounds = padBounds(trek.bounds, Math.min(Math.max(longestSide(trek.bounds) * 0.15, 300), 1500))
  return { bounds, cell: Math.max(longestSide(bounds) / OVERVIEW_SIDE, 4) }
}

/** Box around the section, or around its worst point when it is very long. */
export function sectionArea(trek: TrekAnalysis, section: Section): Area {
  const b: Bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  for (let i = section.start; i <= section.end; i++) {
    const s = trek.samples[i]!
    b.minX = Math.min(b.minX, s.x)
    b.maxX = Math.max(b.maxX, s.x)
    b.minY = Math.min(b.minY, s.y)
    b.maxY = Math.max(b.maxY, s.y)
  }
  const bounds = cropBounds(padBounds(b, PADDING), trek.samples[section.peak]!, MAX_SIDE)
  return { bounds, cell: Math.max(FINEST, longestSide(bounds) / SECTION_SIDE) }
}

/** Box around a point of the trail, for a walk that has left the area of its section. */
export const stretchArea = ({ x, y }: Point): Area =>
  ({ bounds: padBounds({ minX: x, maxX: x, minY: y, maxY: y }, STRETCH / 2), cell: Math.max(STRETCH_CELL, STRETCH / SECTION_SIDE) })

export function surroundingsArea({ x, y }: Point): Area {
  return {
    bounds: padBounds({ minX: x, maxX: x, minY: y, maxY: y }, SURROUNDINGS),
    cell: (SURROUNDINGS * 2) / SURROUNDINGS_SIDE,
  }
}

/** Everything the views can load for these sections, each area once. */
export function allAreas(trek: TrekAnalysis, sections: Section[]): Area[] {
  const areas = [overviewArea(trek), ...sections.flatMap((s) => [sectionArea(trek, s), surroundingsArea(trek.samples[s.peak]!)])]
  return [...new Map(areas.map((a) => [JSON.stringify(a), a])).values()]
}
