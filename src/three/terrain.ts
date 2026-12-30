import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, SRGBColorSpace, Vector4,
} from 'three'
import type { Bounds, HeightGrid } from '@/core/types'

/** An empty area: its far corner comes before the near one. */
const NO_HOLE = new Vector4(1, 1, 0, 0)

/** Metres between two contour lines, as on French hiking maps. Every fifth one is thicker. */
export const CONTOUR_STEP = 10

/**
 * Drawn from the height of each pixel: the lines keep the same width at any distance and need no geometry.
 * Where they would touch each other, on cliffs or far away, they fade out rather than fill the slope.
 */
const CONTOURS = `
float contourLine(float level, float width) {
  float perPixel = length(vec2(dFdx(level), dFdy(level)));
  // A lake lying exactly on a line would be filled
  if (perPixel < 1e-5) return 0.0;
  float away = abs(fract(level - 0.5) - 0.5) / perPixel;
  float line = 1.0 - smoothstep(width * 0.5 - 0.5, width * 0.5 + 0.5, away);
  return line * (1.0 - smoothstep(0.12, 0.3, perPixel * width));
}`

export type HeightAt = (x: number, y: number) => number

export interface Terrain {
  readonly object: Group
  readonly bounds: Bounds
  readonly minHeight: number
  readonly maxHeight: number
  /** NaN outside the grid or where the terrain is unknown. */
  readonly heightAt: HeightAt
  /** Drapes a map whose edges match the grid bounds; null shows heights as soft colours. */
  setImage(image: HTMLCanvasElement | null, anisotropy?: number): void
  /** Stops drawing an area covered by a more detailed terrain. Needs the `cuttable` option. */
  setHole(area: Bounds | null): void
  dispose(): void
}

export interface TerrainOptions {
  /**
   * Leaves the area of this detailed terrain empty and passes just below its border.
   * Fixed when built; for an area that changes later, see setHole.
   */
  around?: Terrain
  /** Allows setHole. Off by default, as it slows drawing down a little. */
  cuttable?: boolean
  /**
   * Contour lines: their width in device pixels, 0 to hide them. Shared by the terrains of a view, so that
   * one change reaches them all. Needs the `cuttable` option.
   */
  contours?: { value: number }
  /** Vertical walls closing the block. */
  skirt?: boolean
}

/** Bilinear height; ignores unknown neighbours. */
export function sampleHeight(grid: HeightGrid, x: number, y: number): number {
  const { bounds: b, width, height, data } = grid
  if (!(x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY)) return NaN
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max)
  const c = clamp(((x - b.minX) / (b.maxX - b.minX)) * width - 0.5, width - 1)
  const r = clamp(((b.maxY - y) / (b.maxY - b.minY)) * height - 0.5, height - 1)
  const c0 = Math.floor(c)
  const r0 = Math.floor(r)
  let sum = 0
  let weight = 0
  for (let dr = 0; dr < 2; dr++) {
    for (let dc = 0; dc < 2; dc++) {
      const w = (dr ? r - r0 : 1 - r + r0) * (dc ? c - c0 : 1 - c + c0)
      if (w <= 0) continue
      const h = data[(r0 + dr) * width + c0 + dc]!
      if (Number.isNaN(h)) continue
      sum += w * h
      weight += w
    }
  }
  return weight > 0 ? sum / weight : NaN
}

const HEIGHT_COLORS = ['#A9C4B4', '#CFDCD0', '#E9EEEB', '#F7FBFC'].map((c) => new Color(c))
const WALL_TOP = new Color('#8FA7B0')
const WALL_BOTTOM = new Color('#C9D9E0')

function heightColor(ratio: number, out: Color): Color {
  const t = Math.min(Math.max(ratio, 0), 1) * (HEIGHT_COLORS.length - 1)
  const i = Math.min(Math.floor(t), HEIGHT_COLORS.length - 2)
  return out.lerpColors(HEIGHT_COLORS[i]!, HEIGHT_COLORS[i + 1]!, t - i)
}

export function createTerrain(grid: HeightGrid, options: TerrainOptions = {}): Terrain {
  const { bounds: b, width: w, height: h, data } = grid
  const sizeX = b.maxX - b.minX
  const sizeY = b.maxY - b.minY
  const cellX = sizeX / w
  const cellY = sizeY / h

  let min = Infinity
  let max = -Infinity
  for (const v of data) {
    if (v < min) min = v
    if (v > max) max = v
  }
  if (min > max) throw new Error('no terrain data')
  const range = Math.max(max - min, 1)

  const count = w * h
  const positions = new Float32Array(count * 3)
  const normals = new Float32Array(count * 3)
  const uvs = new Float32Array(count * 2)
  const colors = new Float32Array(count * 3)
  const color = new Color()

  /** Slope between two neighbours, falling back to the centre where one is unknown. */
  const slope = (before: number, here: number, after: number, cell: number) => {
    const a = Number.isNaN(before) ? here : before
    const z = Number.isNaN(after) ? here : after
    const steps = (a === here && Number.isNaN(before) ? 0 : 1) + (z === here && Number.isNaN(after) ? 0 : 1)
    return steps ? (z - a) / (steps * cell) : 0
  }

  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const i = r * w + c
      const v = data[i]!
      const known = !Number.isNaN(v)
      const u = (c + 0.5) / w
      const t = 1 - (r + 0.5) / h
      const x = b.minX + u * sizeX
      const y = b.minY + t * sizeY
      let ele = known ? v : min
      // Overlapping cells pass just below the detailed ground instead of poking through it.
      const inner = options.around?.heightAt(x, y) ?? NaN
      if (!Number.isNaN(inner)) ele = Math.min(ele, inner) - 3
      positions.set([x, ele, -y], i * 3)
      uvs.set([u, t], i * 2)
      let nx = 0
      let nz = 0
      if (known) {
        nx = -slope(c > 0 ? data[i - 1]! : NaN, v, c < w - 1 ? data[i + 1]! : NaN, cellX)
        nz = -slope(r > 0 ? data[i - w]! : NaN, v, r < h - 1 ? data[i + w]! : NaN, cellY)
      }
      const length = Math.hypot(nx, 1, nz)
      normals.set([nx / length, 1 / length, nz / length], i * 3)
      heightColor((ele - min) / range, color).toArray(colors, i * 3)
    }
  }

  const covered = options.around?.bounds
  const indices: number[] = []
  for (let r = 0; r < h - 1; r++) {
    for (let c = 0; c < w - 1; c++) {
      const a = r * w + c
      if (covered) {
        // Whole cells inside the covered area are skipped; those on its edge stay and overlap a little.
        const x = b.minX + (c + 0.5) * cellX
        const y = b.maxY - (r + 0.5) * cellY
        if (x > covered.minX && x + cellX < covered.maxX && y < covered.maxY && y - cellY > covered.minY) continue
      }
      const d = a + w
      const nw = !Number.isNaN(data[a]!)
      const ne = !Number.isNaN(data[a + 1]!)
      const sw = !Number.isNaN(data[d]!)
      const se = !Number.isNaN(data[d + 1]!)
      if (ne && sw) {
        if (nw) indices.push(a, d, a + 1)
        if (se) indices.push(a + 1, d, d + 1)
      }
    }
  }

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  geometry.setIndex(indices)
  const material = new MeshLambertMaterial({ vertexColors: true })
  const hole = { value: NO_HOLE.clone() }
  const contours = options.contours ?? { value: 0 }
  if (options.cuttable) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.hole = hole
      shader.uniforms.contours = contours
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vGround;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGround = position;')
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform vec4 hole;\nuniform float contours;\nvarying vec3 vGround;${CONTOURS}`)
        .replace(
          '#include <clipping_planes_fragment>',
          '#include <clipping_planes_fragment>\nif (all(greaterThan(vGround.xz, hole.xy)) && all(lessThan(vGround.xz, hole.zw))) discard;',
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
if (contours > 0.0) {
  float level = vGround.y / ${CONTOUR_STEP}.0;
  float line = max(0.65 * contourLine(level, contours), 0.9 * contourLine(level / 5.0, contours * 2.0));
  vec3 ink = vec3(0.13, 0.05, 0.015);
#ifdef USE_MAP
  // Light lines over dark forests; a blurred copy of the map keeps each line in one colour
  float around = dot(texture2D(map, vMapUv, 5.0).rgb, vec3(0.2126, 0.7152, 0.0722));
  ink = mix(vec3(0.9, 0.82, 0.66), ink, smoothstep(0.08, 0.14, around));
#endif
  diffuseColor.rgb = mix(diffuseColor.rgb, ink, line);
}`,
        )
    }
  }
  const object = new Group()
  object.add(new Mesh(geometry, material))

  let wall: Mesh<BufferGeometry, MeshBasicMaterial> | null = null
  if (options.skirt) {
    wall = createWall(grid, positions, min - Math.max(sizeX, sizeY) * 0.03)
    object.add(wall)
  }

  let texture: CanvasTexture | null = null
  return {
    object,
    bounds: b,
    minHeight: min,
    maxHeight: max,
    heightAt: (x, y) => sampleHeight(grid, x, y),
    setImage(image, anisotropy = 1) {
      texture?.dispose()
      texture = image ? new CanvasTexture(image) : null
      if (texture) {
        texture.colorSpace = SRGBColorSpace
        texture.anisotropy = anisotropy
      }
      material.map = texture
      material.vertexColors = !texture
      material.needsUpdate = true
    },
    setHole(area) {
      if (area) hole.value.set(area.minX, -area.maxY, area.maxX, -area.minY)
      else hole.value.copy(NO_HOLE)
    },
    dispose() {
      object.removeFromParent()
      geometry.dispose()
      material.dispose()
      texture?.dispose()
      wall?.geometry.dispose()
      wall?.material.dispose()
    },
  }
}

/** Closes the four sides so the terrain reads as a cut block. */
function createWall(grid: HeightGrid, top: Float32Array, base: number) {
  const { width: w, height: h, data } = grid
  const ring: number[] = []
  for (let c = 0; c < w - 1; c++) ring.push(c)
  for (let r = 0; r < h - 1; r++) ring.push(r * w + w - 1)
  for (let c = w - 1; c > 0; c--) ring.push((h - 1) * w + c)
  for (let r = h - 1; r > 0; r--) ring.push(r * w)

  const positions: number[] = []
  const colors: number[] = []
  const indices: number[] = []
  for (const i of ring) {
    const x = top[i * 3]!
    const z = top[i * 3 + 2]!
    positions.push(x, top[i * 3 + 1]!, z, x, base, z)
    colors.push(...WALL_TOP.toArray(), ...WALL_BOTTOM.toArray())
  }
  for (let k = 0; k < ring.length; k++) {
    const next = (k + 1) % ring.length
    if (Number.isNaN(data[ring[k]!]!) || Number.isNaN(data[ring[next]!]!)) continue
    const a = k * 2
    const n = next * 2
    indices.push(a, a + 1, n, n, a + 1, n + 1)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3))
  geometry.setIndex(indices)
  return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }))
}
