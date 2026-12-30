import { DoubleSide, Group, Mesh, MeshBasicMaterial, Quaternion, Shape, ShapeGeometry, Vector3 } from 'three'
import type { Stage } from './stage'

/** Sizes in CSS pixels: the arrows look equally large on every screen. */
const HALF_WIDTH = 46
const DEPTH = 30
const THICKNESS = 32
const OUTLINE = 5
/** From the middle of the pair to each arrow. */
const SPREAD = 60
/** Share of the height at which the pair lies, and the room the controls need under it. */
const PLACE = 0.76
const ROOM_BELOW = 190
/** In front of the eyes, metres. */
const DISTANCE = 4
/** Seen flatter than this, radians, the arrows could no longer be read or touched. */
const FLATTEST = 0.55

const FILL = '#6ab04c'
const FILL_ACTIVE = '#3f7327'
const UP = new Vector3(0, 1, 0)

/** Chevron lying flat and pointing to -Z, grown by `extra` on every side. */
function chevron(extra: number): ShapeGeometry {
  const w = HALF_WIDTH + extra
  const tip = DEPTH / 2 + THICKNESS / 2 + extra * 1.2
  const wing = -DEPTH / 2 + THICKNESS / 2 + extra * 0.4
  const thick = THICKNESS + extra * 1.8
  const shape = new Shape()
  shape.moveTo(0, tip)
  shape.lineTo(w, wing)
  shape.lineTo(w, wing - thick)
  shape.lineTo(0, tip - thick)
  shape.lineTo(-w, wing - thick)
  shape.lineTo(-w, wing)
  shape.closePath()
  return new ShapeGeometry(shape).rotateX(-Math.PI / 2) as ShapeGeometry
}

/** 1 along the trail, -1 against it, 0 for neither. */
export type Way = -1 | 0 | 1

/**
 * Two arrows on the ground in front of the walker, one for each way along the trail. They turn with it but
 * stay at the same place of the view, wherever the person looks, and nothing hides them.
 */
export function createArrows(stage: Stage) {
  const { camera, scene, size } = stage
  const inner = chevron(0)
  const outer = chevron(OUTLINE)
  const white = new MeshBasicMaterial({ color: '#ffffff', side: DoubleSide, depthTest: false, depthWrite: false, transparent: true, fog: false })
  const pair = new Group()
  const arrows = ([1, -1] as const).map((way) => {
    const fill = white.clone()
    fill.color.set(FILL)
    const object = new Group()
    // Transparent only in name: this draws them after everything else
    const [back, front] = [new Mesh(outer, white), new Mesh(inner, fill)]
    back.renderOrder = 20
    front.renderOrder = 21
    object.add(back, front)
    object.position.z = -way * SPREAD
    if (way < 0) object.rotation.y = Math.PI
    pair.add(object)
    return { way, object, fill }
  })
  pair.visible = false
  scene.add(pair)

  const screen = (object: Group) => {
    const p = object.getWorldPosition(new Vector3()).project(camera)
    return { x: ((p.x + 1) / 2) * size.width, y: ((1 - p.y) / 2) * size.height }
  }

  return {
    /** Call before each render, with the direction of the trail and the gaze, and the ways that lead somewhere. */
    update(heading: number, gaze: number, open: (way: 1 | -1) => boolean) {
      pair.visible = true
      for (const { way, object } of arrows) object.visible = open(way)
      camera.updateMatrixWorld()
      const y = Math.min(size.height * PLACE, size.height - ROOM_BELOW)
      const ray = new Vector3(0, 1 - (2 * y) / size.height, 0.5).unproject(camera).sub(camera.position).normalize()
      pair.position.copy(camera.position).addScaledVector(ray, DISTANCE)
      pair.scale.setScalar((2 * DISTANCE * Math.tan((camera.fov * Math.PI) / 360)) / size.height)
      const tilt = Math.max(0, FLATTEST + Math.asin(ray.y))
      const right = new Vector3(Math.cos(gaze), 0, Math.sin(gaze))
      pair.quaternion.setFromAxisAngle(right, tilt).multiply(new Quaternion().setFromAxisAngle(UP, -heading))
      pair.updateMatrixWorld(true)
    },
    hide() {
      pair.visible = false
    },
    /** Arrow at a point of the view, CSS pixels. */
    at(x: number, y: number): Way {
      if (!pair.visible) return 0
      let best: Way = 0
      let nearest = 1
      for (const { way, object } of arrows) {
        if (!object.visible) continue
        const p = screen(object)
        const away = Math.max(Math.abs(x - p.x) / (HALF_WIDTH + 10), Math.abs(y - p.y) / 32)
        if (away >= nearest) continue
        nearest = away
        best = way
      }
      return best
    },
    /** Darkens the arrow being pointed at or followed. */
    highlight(way: Way) {
      for (const a of arrows) a.fill.color.set(a.way === way ? FILL_ACTIVE : FILL)
    },
    dispose() {
      pair.removeFromParent()
      inner.dispose()
      outer.dispose()
      white.dispose()
      for (const a of arrows) a.fill.dispose()
    },
  }
}
