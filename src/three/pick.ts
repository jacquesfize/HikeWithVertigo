import { Vector3, type Camera } from 'three'
import type { Section } from '@/core/types'

const TOLERANCE = 14

/** Section whose drawn line passes closest to a screen point, within a generous distance, and its closest sample. */
export function nearestSection(
  sections: Section[], points: Vector3[], camera: Camera, size: { width: number; height: number },
  px: number, py: number, tolerance = TOLERANCE,
): { section: Section; sample: number } | null {
  camera.updateMatrixWorld()
  const v = new Vector3()
  let best: { section: Section; sample: number } | null = null
  let bestDistance = tolerance
  for (const section of sections) {
    let before: { x: number; y: number } | null = null
    for (let i = section.start; i <= section.end; i++) {
      v.copy(points[i]!).project(camera)
      if (v.z > 1 || v.z < -1) {
        before = null
        continue
      }
      const here = { x: ((v.x + 1) / 2) * size.width, y: ((1 - v.y) / 2) * size.height }
      const distance = toSegment(px, py, before ?? here, here)
      if (distance < bestDistance) {
        bestDistance = distance
        const nearer = before && Math.hypot(px - before.x, py - before.y) < Math.hypot(px - here.x, py - here.y)
        best = { section, sample: nearer ? i - 1 : i }
      }
      before = here
    }
  }
  return best
}

function toSegment(px: number, py: number, a: { x: number; y: number }, b: { x: number; y: number }): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  const t = length ? Math.min(1, Math.max(0, ((px - a.x) * dx + (py - a.y) * dy) / length)) : 0
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy)
}
