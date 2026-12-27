import { GreaterDepth, Group, LessEqualDepth, Vector3 } from 'three'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LEVEL_COLORS, LEVEL_WIDTH } from '@/core/config'
import type { Bounds, Level, TrackSample } from '@/core/types'
import { inside, toWorld } from './camera'
import type { HeightAt } from './terrain'

const LEVELS = [0, 1, 2, 3, 4] as const
const INK = '#12343B'
/** Core width at level 0, CSS pixels. */
const WIDTH = 3.2
/** Added by the white casing and by the dark outline of the selected section. */
const CASING = 3
const OUTLINE = 6.5
const LIFT = 0.3

export interface Trail {
  readonly object: Group
  /** World position of each sample, on the ground. */
  readonly points: Vector3[]
  setLevels(levels: Uint8Array | null): void
  /** Outlines a range of samples. */
  highlight(range: { start: number; end: number } | null): void
  dispose(): void
}

/**
 * Pulls the line towards the camera by a share of its distance, in depth only, so
 * a flat screen-facing line is not half buried in the slope behind it.
 */
function pullForward(material: LineMaterial, share: number) {
  material.vertexShader = material.vertexShader.replace(
    'gl_Position = clip;',
    `float farDepth = - projectionMatrix[ 2 ][ 2 ];
     clip.z = ( farDepth + ( clip.z / clip.w - farDepth ) / ${(1 - share).toFixed(4)} ) * clip.w;
     gl_Position = clip;`,
  )
}

function lineMaterial(color: string, width: number): LineMaterial {
  // All transparent, and none writes depth: renderOrder alone decides which line is on top.
  const material = new LineMaterial({ color, linewidth: width, transparent: true, depthWrite: false, depthFunc: LessEqualDepth })
  pullForward(material, 0.008)
  return material
}

/** Line materials, kept for the whole life of a scene: new ones would recompile their shaders. */
export function createTrailStyle() {
  const levels = LEVELS.map((level) => {
    const width = WIDTH * LEVEL_WIDTH[level]
    const ghost = lineMaterial(LEVEL_COLORS[level], width)
    ghost.depthFunc = GreaterDepth
    ghost.opacity = 0.35
    return {
      ghost,
      casing: lineMaterial('#FFFFFF', width + CASING),
      core: lineMaterial(LEVEL_COLORS[level], width),
    }
  })
  const outline = lineMaterial(INK, WIDTH * LEVEL_WIDTH[4] + OUTLINE)
  return {
    levels,
    outline,
    dispose() {
      outline.dispose()
      for (const m of levels) {
        m.ghost.dispose()
        m.casing.dispose()
        m.core.dispose()
      }
    },
  }
}
export type TrailStyle = ReturnType<typeof createTrailStyle>

/** Shows nothing until setLevels is called. */
export function createTrail(
  samples: TrackSample[], heightAt: HeightAt, style: TrailStyle, step: number, area?: Bounds,
): Trail {
  const object = new Group()
  const height = (x: number, y: number, fallback: number) => {
    const h = heightAt(x, y)
    return Number.isNaN(h) ? fallback : h
  }
  const points = samples.map((s) => toWorld(s.x, s.y, height(s.x, s.y, s.ele)))

  /** Line pieces between sample i and i+1, following the ground. Empty across a gap. */
  const pieces = samples.map((s, i) => {
    const n = samples[i + 1]
    if (!n || n.segment !== s.segment || (area && !(inside(area, s) && inside(area, n)))) return []
    const count = Math.max(1, Math.min(20, Math.ceil(Math.hypot(n.x - s.x, n.y - s.y) / step)))
    const at = (k: number) => {
      const t = k / count
      const x = s.x + (n.x - s.x) * t
      const y = s.y + (n.y - s.y) * t
      return [x, height(x, y, s.ele + (n.ele - s.ele) * t) + LIFT, -y]
    }
    const out: number[] = []
    for (let k = 0; k < count; k++) out.push(...at(k), ...at(k + 1))
    return out
  })

  let geometries: LineSegmentsGeometry[] = []
  let outlineGeometry: LineSegmentsGeometry | null = null
  const lines = new Group()
  const outlines = new Group()
  object.add(lines, outlines)

  function add(parent: Group, geometry: LineSegmentsGeometry, material: LineMaterial, order: number) {
    const line = new LineSegments2(geometry, material)
    line.renderOrder = order
    line.frustumCulled = false
    parent.add(line)
  }

  function clear() {
    lines.clear()
    for (const g of geometries) g.dispose()
    geometries = []
  }

  return {
    object,
    points,
    setLevels(levels) {
      clear()
      for (const level of LEVELS) {
        const positions: number[] = []
        pieces.forEach((piece, i) => {
          // The harder end wins: a trail must never look easier than it is
          const own = levels ? Math.max(levels[i] ?? 0, levels[i + 1] ?? 0) : 0
          if (own === level) positions.push(...piece)
        })
        if (!positions.length) continue
        const geometry = new LineSegmentsGeometry().setPositions(positions)
        geometries.push(geometry)
        const m = style.levels[level as Level]!
        add(lines, geometry, m.ghost, 1)
        add(lines, geometry, m.casing, 3)
        add(lines, geometry, m.core, 4 + level)
      }
    },
    highlight(range) {
      outlines.clear()
      outlineGeometry?.dispose()
      outlineGeometry = null
      const positions = range ? pieces.slice(range.start, range.end).flat() : []
      if (!positions.length) return
      outlineGeometry = new LineSegmentsGeometry().setPositions(positions)
      add(outlines, outlineGeometry, style.outline, 2)
    },
    dispose() {
      object.removeFromParent()
      clear()
      outlineGeometry?.dispose()
    },
  }
}
