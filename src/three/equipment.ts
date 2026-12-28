import {
  AlwaysDepth, BoxGeometry, BufferAttribute, CatmullRomCurve3, Color, CylinderGeometry, EqualStencilFunc, Group, Mesh,
  MeshBasicMaterial, MeshLambertMaterial, Quaternion, ReplaceStencilOp, TubeGeometry, Vector3, type BufferGeometry,
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { equipmentMarks, equipmentStretches } from '@/core/equipment'
import type { Bounds, EquipmentTip, ShownEquipment, TrekAnalysis } from '@/core/types'
import { bridgeSpan, isBridge, overBridges, type Span } from './bridges'
import { headingAt, inside, toWorld } from './camera'
import { createMarker, SIGN, SIGN_STEP, type Marker } from './markers'
import type { Stage } from './stage'
import type { HeightAt } from './terrain'

const WOOD = '#B9803F'
const PLANK = '#D9A860'
const STEEL = '#4A5A62'
const ROPE = '#12343B'
const ROCK = '#A7B0B3'
const STONE = '#C9C4B5'

/** Length of a model along the trail, metres. */
const LENGTH = 14
/** From afar a real footbridge would be invisible: models never get smaller than this, CSS pixels. */
const MIN_PIXELS = 46
/**
 * At eye level a model stands beside the path, close to human size: walking through a rock or a
 * ladder would be confusing. Bridges are walked on, so their deck lies on the ground instead.
 */
const WALK: Record<ShownEquipment, { scale: number; aside?: number; deck?: number }> = {
  'via-ferrata': { scale: 0.45, aside: 5 },
  ladder: { scale: 0.4, aside: 2.2 },
  cable: { scale: 0.3, aside: 1.4 },
  assisted: { scale: 0.27, aside: 1.2 },
  bridge: { scale: 0.45, deck: 1.4 },
  'road-bridge': { scale: 0.8, deck: 1.4 },
}
/** Posts go on below the ground, which is rarely flat. */
const FOOT = -3

/*
 * Models are symbols, not surveys: OpenStreetMap gives a place and a kind, not a shape.
 * x runs along the trail, y is up, z is to the right.
 */
type Point = [number, number, number]

function painted(geometry: BufferGeometry, color: string): BufferGeometry {
  const { r, g, b } = new Color(color)
  const count = geometry.getAttribute('position').count
  const colors = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3)
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  return geometry
}

const box = (size: Point, at: Point, color: string) =>
  painted(new BoxGeometry(...size).translate(...at), color)

function bar(from: Point, to: Point, radius: number, color: string) {
  const a = new Vector3(...from)
  const b = new Vector3(...to)
  const along = b.clone().sub(a)
  const geometry = new CylinderGeometry(radius, radius, along.length(), 8)
    .applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.normalize()))
    .translate(...a.add(b).multiplyScalar(0.5).toArray())
  return painted(geometry, color)
}

const rope = (points: Point[], radius: number, color: string) =>
  painted(new TubeGeometry(new CatmullRomCurve3(points.map((p) => new Vector3(...p))), 24, radius, 6), color)

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

/** Only bridges use the length: they reach from bank to bank. */
const PARTS: Record<ShownEquipment, (length: number) => BufferGeometry[]> = {
  bridge(length) {
    const end = length / 2 - 0.5
    // More planks and ropes on a longer bridge, up to what can be told apart
    const planks = Math.min(150, Math.round(length / 1.2))
    const hangers = Math.min(80, Math.max(9, Math.round(length / 1.6)))
    const pitch = length / planks
    /** Height of the hanging ropes above the deck. */
    const sag = (x: number) => 2.4 + 2.6 * (x / end) ** 2
    const xs = range(hangers).map((i) => -end + (i * 2 * end) / (hangers - 1))
    return [
      ...range(planks).map((i) => box([pitch * 0.8, 0.35, 4], [(i + 0.5) * pitch - length / 2, 1.2, 0], PLANK)),
      ...[-2, 2].flatMap((z) => [
        box([length, 0.4, 0.35], [0, 0.85, z * 0.85], WOOD),
        ...[-end, end].map((x) => box([0.6, 5.2 - FOOT, 0.6], [x, (5.2 + FOOT) / 2, z], WOOD)),
        rope(xs.map((x) => [x, sag(x), z]), 0.16, ROPE),
        ...xs.slice(1, -1).map((x) => bar([x, 1.2, z], [x, sag(x), z], 0.09, ROPE)),
      ]),
    ]
  },
  ladder() {
    // Leans towards +x, the uphill side
    const x = (y: number) => -1.8 + y * 0.3
    return [
      ...[-1.4, 1.4].map((z) => bar([x(FOOT), FOOT, z], [x(11), 11, z], 0.28, STEEL)),
      ...range(9).map((i) => bar([x(1 + i * 1.15), 1 + i * 1.15, -1.4], [x(1 + i * 1.15), 1 + i * 1.15, 1.4], 0.2, STEEL)),
    ]
  },
  cable() {
    const posts = [-6.5, -2.2, 2.2, 6.5]
    return [
      ...posts.flatMap((x) => [bar([x, FOOT, 0], [x, 4, 0], 0.26, STEEL), box([0.8, 0.8, 0.8], [x, 4, 0], STEEL)]),
      ...posts.slice(1).map((x, i) => rope([[posts[i]!, 4, 0], [(posts[i]! + x) / 2, 2.9, 0], [x, 4, 0]], 0.2, ROPE)),
    ]
  },
  'via-ferrata'() {
    // Iron steps and a cable up a piece of rock face
    return [
      box([3, 11 - FOOT, 7], [2, (11 + FOOT) / 2, 0], ROCK),
      box([3, 7 - FOOT, 4], [2.6, (7 + FOOT) / 2, 4.5], ROCK),
      ...range(6).flatMap((i) => {
        const y = 1.2 + i * 1.7
        const z = i % 2 ? 0.1 : -1.5
        return [
          bar([-0.4, y, z - 0.9], [-0.4, y, z + 0.9], 0.22, STEEL),
          ...[-0.9, 0.9].map((d) => bar([-0.4, y, z + d], [0.6, y, z + d], 0.2, STEEL)),
        ]
      }),
      rope([[-0.2, 0, 2.4], [-0.5, 3.5, 2], [-0.2, 7, 2.5], [-0.2, 10.8, 2]], 0.18, ROPE),
    ]
  },
  'road-bridge': (length) => [
    box([length, 0.8, 7], [0, 1, 0], STONE),
    ...[-3.3, 3.3].map((z) => box([length, 1.3, 0.5], [0, 2, z], ROCK)),
    ...[1 - length / 2, length / 2 - 1].map((x) => box([2, 1 - FOOT, 6.6], [x, (1 + FOOT) / 2, 0], ROCK)),
  ],
  assisted: () => [
    ...[-6, -2, 2, 6].map((x) => box([0.55, 4 - FOOT, 0.55], [x, (4 + FOOT) / 2, 0], WOOD)),
    box([13.4, 0.5, 0.7], [0, 4, 0], PLANK),
    box([13.4, 0.35, 0.35], [0, 2.2, 0], PLANK),
  ],
}
/** Height at which the sign floats above each model. */
const TOP: Record<ShownEquipment, number> = { bridge: 6, 'road-bridge': 4, ladder: 12, cable: 5.5, 'via-ferrata': 12, assisted: 5.5 }
/** These follow the slope of the trail, or a bridge would end in the air; the others stay upright. */
const TILTED: ShownEquipment[] = ['cable', 'assisted', 'bridge', 'road-bridge']

export const buildModel = (kind: ShownEquipment, length = LENGTH): BufferGeometry => {
  const parts = PARTS[kind](length)
  const merged = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return merged
}

export interface EquipmentModels {
  /** Stands the models on the current ground, and returns the ground the trail must follow: over the bridges. */
  place(ground: HeightAt): HeightAt
  /** At eye level, models stand beside the path instead of on it. */
  setWalking(walking: boolean): void
  /** Adapts sizes to the camera; call before each render. */
  update(): void
  resize(): void
  /** Icon at a point of the view, the closest to the camera first. */
  at(x: number, y: number): EquipmentTip | null
  dispose(): void
}

/**
 * The trail must stay visible on every model. Models hide each other and are hidden by the terrain as
 * usual; then their depth is wiped where they are seen, so that lines drawn later pass over them.
 */
function createMaterials() {
  const paint = new MeshLambertMaterial({ vertexColors: true, stencilWrite: true, stencilRef: 1, stencilZPass: ReplaceStencilOp })
  const wipe = new MeshBasicMaterial({
    colorWrite: false, depthFunc: AlwaysDepth, stencilWrite: true, stencilRef: 1, stencilFunc: EqualStencilFunc,
  })
  wipe.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>', '#include <project_vertex>\n gl_Position.z = gl_Position.w * 0.99999;',
    )
  }
  return { paint, wipe }
}

/** 3D models along the trail, each under a sign with its icon; only those inside `area` when given. */
export function createEquipment(stage: Stage, trek: TrekAnalysis, area?: Bounds): EquipmentModels {
  const { samples, metrics } = trek
  const object = new Group()
  const { paint, wipe } = createMaterials()
  const geometries = new Map<string, BufferGeometry>()
  const items: { kind: ShownEquipment; index: number; mesh: Mesh; signs: { kind: ShownEquipment; marker: Marker }[]; heading: { x: number; y: number }; base: Vector3; aside: Vector3; span: Span | null }[] = []
  let walking = false
  for (const { kind, index, stack, start, end } of equipmentMarks(equipmentStretches(samples, metrics), samples)) {
    // A long bridge may start in the area and end far outside
    const [first, last] = isBridge(kind) ? [start, end] : [index, index]
    if (area && !samples.slice(first, last + 1).some((s) => inside(area, s))) continue
    const sign = { kind, marker: createMarker(stage, kind, stack) }
    // Two models at one place would hide each other: the first stands for all, under every sign
    const shared = stack ? items.find((item) => item.index === index) : undefined
    const span = isBridge(kind) ? bridgeSpan(samples, { start, end }) : null
    const length = span ? 2 * span.half : LENGTH
    const key = `${kind}-${length}`
    const geometry = geometries.get(key) ?? buildModel(kind, length)
    geometries.set(key, geometry)
    if (shared) {
      shared.signs.push(sign)
      // The trail needs its bridge, whatever else is there
      if (span && !shared.span) {
        const [mesh, wiper] = [shared.mesh, shared.mesh.children[0] as Mesh]
        mesh.geometry = wiper.geometry = geometry
        Object.assign(shared, { kind, span, heading: span.heading })
      }
      continue
    }
    const mesh = new Mesh(geometry, paint)
    const wiper = new Mesh(geometry, wipe)
    // After the terrain, before the trail
    mesh.renderOrder = 0.5
    wiper.renderOrder = 0.6
    mesh.add(wiper)
    object.add(mesh)
    items.push({ kind, index, mesh, signs: [sign], span, heading: span?.heading ?? headingAt(samples, index, 1), base: new Vector3(), aside: new Vector3() })
  }
  stage.scene.add(object)

  return {
    place(terrain) {
      const ground = overBridges(terrain, items.flatMap(({ span }) => span ?? []))
      for (const item of items) {
        const s = { ele: samples[item.index]!.ele, ...(item.span ?? samples[item.index]!) }
        const half = item.span?.half ?? LENGTH / 2
        const height = (d: number) => {
          const h = ground(s.x + item.heading.x * d, s.y + item.heading.y * d)
          return Number.isNaN(h) ? s.ele : h
        }
        item.base.copy(toWorld(s.x, s.y, height(0)))
        // Beside the path means on the higher side: the other one may be a void
        const reach = WALK[item.kind].aside ?? 0
        const beside = [1, -1].map((side) => {
          const x = s.x + item.heading.y * reach * side
          const y = s.y - item.heading.x * reach * side
          const h = ground(x, y)
          return toWorld(x, y, Number.isNaN(h) ? s.ele : h)
        })
        item.aside.copy(beside[0]!.y >= beside[1]!.y ? beside[0]! : beside[1]!)
        const [low, high] = [height(-half * 0.99), height(half * 0.99)]
        const rise = high - low
        if (item.span) {
          // From bank to bank, even when the ground rises in between
          item.base.y = (low + high) / 2
          item.aside.copy(item.base)
        }
        const facing = Math.atan2(item.heading.y, item.heading.x)
        const tilted = TILTED.includes(item.kind)
        // Ladders and rock faces are climbed: they lean on the higher side
        item.mesh.rotation.y = !tilted && rise < 0 ? facing + Math.PI : facing
        item.mesh.rotation.z = tilted ? Math.max(-0.9, Math.min(0.9, Math.atan2(rise, 2 * half))) : 0
      }
      return ground
    },
    setWalking(next) {
      walking = next
      // At eye level the trail lies on the ground, and what stands in front of it must hide it
      wipe.visible = !next
    },
    update() {
      const perPixel = (2 * Math.tan((stage.camera.fov * Math.PI) / 360)) / stage.size.height
      for (const { kind, mesh, signs, base, aside, span } of items) {
        const scale = walking ? WALK[kind].scale : Math.max(1, (MIN_PIXELS * perPixel * stage.camera.position.distanceTo(base)) / LENGTH)
        // A bridge has its real length, unless it would be too small to see
        mesh.scale.set(span ? Math.max(1, (scale * LENGTH) / (2 * span.half)) : scale, scale, scale)
        mesh.position.copy(walking ? aside : base)
        // The deck lies just under the trail; on a slope it is thicker when measured vertically
        mesh.position.y -= ((WALK[kind].deck ?? 0) * (walking ? scale : 1)) / Math.cos(mesh.rotation.z) + (span ? 0.05 : 0)
        const top = mesh.position.clone().setY(mesh.position.y + TOP[kind] * scale)
        for (const { marker } of signs) marker.place(top)
      }
    },
    resize() {
      for (const { signs } of items) for (const { marker } of signs) marker.resize()
    },
    at(x, y) {
      const { camera, size } = stage
      camera.updateMatrixWorld()
      const p = new Vector3()
      let best: EquipmentTip | null = null
      let nearest = Infinity
      for (const { signs } of items) {
        signs.forEach(({ kind, marker }, i) => {
          p.copy(marker.object.position).project(camera)
          if (p.z < -1 || p.z > 1 || p.z >= nearest) return
          const middle = {
            x: ((p.x + 1) / 2) * size.width,
            y: ((1 - p.y) / 2) * size.height - (i * SIGN_STEP + 0.5) * SIGN,
          }
          if (Math.max(Math.abs(x - middle.x), Math.abs(y - middle.y)) > SIGN / 2 + 2) return
          nearest = p.z
          best = { kind, ...middle, width: size.width }
        })
      }
      return best
    },
    dispose() {
      object.removeFromParent()
      for (const { signs } of items) for (const { marker } of signs) marker.dispose()
      for (const g of geometries.values()) g.dispose()
      paint.dispose()
      wipe.dispose()
    },
  }
}

/** Tells which icon is under the pointer, or was tapped, also while the camera moves. */
export function watchIcons(stage: Stage, models: () => EquipmentModels | null, onChange: (tip: EquipmentTip | null) => void) {
  const { canvas } = stage
  let pointer: { x: number; y: number } | null = null
  let shown: EquipmentTip | null = null

  function refresh() {
    const next = pointer ? models()?.at(pointer.x, pointer.y) ?? null : null
    if (next?.kind === shown?.kind && next?.x === shown?.x && next?.y === shown?.y) return
    shown = next
    onChange(next)
  }
  const follow = (event: PointerEvent) => {
    const box = canvas.getBoundingClientRect()
    pointer = { x: event.clientX - box.left, y: event.clientY - box.top }
    refresh()
  }
  const forget = () => {
    pointer = null
    refresh()
  }
  // A drag moves the view, not the attention
  const onMove = (event: PointerEvent) => (event.buttons ? forget() : follow(event))
  // A finger always leaves after a tap: the label stays until the next touch
  const onLeave = (event: PointerEvent) => { if (event.pointerType !== 'touch') forget() }
  canvas.addEventListener('pointerdown', follow)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerleave', onLeave)
  return {
    /** Call after each move of the camera or the models. */
    refresh,
    dispose() {
      canvas.removeEventListener('pointerdown', follow)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerleave', onLeave)
      forget()
    },
  }
}
