import { CanvasTexture, GreaterDepth, Group, SRGBColorSpace, Sprite, SpriteMaterial, type Vector3 } from 'three'
import { EQUIPMENT_ICONS } from '@/core/equipment'
import type { ShownEquipment } from '@/core/types'
import type { Stage } from './stage'

export type MarkerKind = 'start' | 'end' | 'loop' | 'dot' | ShownEquipment

/** Equipment signs, CSS pixels, and the distance between stacked ones as a share of it. */
export const SIGN = 24
export const SIGN_STEP = 1.08
const isEquipment = (kind: MarkerKind): kind is ShownEquipment => kind in EQUIPMENT_ICONS

const INK = '#12343B'
const LAKE = '#1B7A8C'

/** Flat pin, a ring for the hovered point, or a square sign for equipment. Shape and glyph differ, not only colour. */
function draw(kind: MarkerKind): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = kind === 'dot' || isEquipment(kind) ? 96 : 120
  const g = canvas.getContext('2d')!
  if (isEquipment(kind)) {
    g.beginPath()
    g.roundRect(4, 4, 88, 88, 18)
    g.fillStyle = '#FFFFFF'
    g.fill()
    g.lineWidth = 6
    g.strokeStyle = INK
    g.stroke()
    g.translate(12, 12)
    g.scale(3, 3)
    g.lineWidth = 2.5
    g.lineCap = g.lineJoin = 'round'
    g.stroke(new Path2D(EQUIPMENT_ICONS[kind]))
    return canvas
  }
  if (kind === 'dot') {
    g.beginPath()
    g.arc(48, 48, 34, 0, Math.PI * 2)
    g.fillStyle = '#FFFFFF'
    g.fill()
    g.lineWidth = 16
    g.strokeStyle = INK
    g.stroke()
    return canvas
  }
  g.beginPath()
  g.arc(48, 46, 38, Math.PI * 0.8, Math.PI * 0.2)
  g.lineTo(48, 115)
  g.closePath()
  g.fillStyle = kind === 'end' ? INK : LAKE
  g.fill()
  g.lineWidth = 7
  g.lineJoin = 'round'
  g.strokeStyle = '#FFFFFF'
  g.stroke()
  g.fillStyle = '#FFFFFF'
  if (kind === 'start') {
    g.beginPath()
    g.moveTo(37, 27)
    g.lineTo(68, 46)
    g.lineTo(37, 65)
    g.fill()
  } else if (kind === 'end') {
    g.fillRect(32, 30, 32, 32)
  } else {
    g.beginPath()
    g.arc(48, 46, 16, 0, Math.PI * 2)
    g.lineWidth = 9
    g.stroke()
  }
  return canvas
}

export interface Marker {
  readonly object: Group
  place(position: Vector3 | null): void
  /** Keeps a constant size on screen; call after a resize. */
  resize(): void
  dispose(): void
}

/** `stack` lifts a sign above others standing at the same place. */
export function createMarker(stage: Stage, kind: MarkerKind, stack = 0): Marker {
  const image = draw(kind)
  const texture = new CanvasTexture(image)
  texture.colorSpace = SRGBColorSpace
  const pixels = kind === 'dot' ? 18 : isEquipment(kind) ? SIGN : 38
  const always = kind === 'dot'
  const front = new SpriteMaterial({ map: texture, sizeAttenuation: false, depthTest: !always, depthWrite: false })
  // Faint copy where the terrain hides the marker.
  const behind = new SpriteMaterial({
    map: texture, sizeAttenuation: false, depthFunc: GreaterDepth, depthWrite: false, opacity: 0.35,
  })
  const object = new Group()
  object.visible = false
  for (const material of always ? [front] : [front, behind]) {
    const sprite = new Sprite(material)
    // Start and end pins stay above equipment
    sprite.renderOrder = isEquipment(kind) ? 19 : 20
    if (isEquipment(kind)) sprite.center.set(0.5, -stack * SIGN_STEP)
    else if (kind !== 'dot') sprite.center.set(0.5, 0.04)
    object.add(sprite)
  }
  const marker: Marker = {
    object,
    place(position) {
      object.visible = !!position
      if (position) object.position.copy(position)
    },
    resize() {
      const unit = (2 * Math.tan((stage.camera.fov * Math.PI) / 360)) / stage.size.height
      for (const sprite of object.children) {
        sprite.scale.set((pixels * unit * image.width) / image.height, pixels * unit, 1)
      }
    },
    dispose() {
      object.removeFromParent()
      texture.dispose()
      front.dispose()
      behind.dispose()
    },
  }
  marker.resize()
  stage.scene.add(object)
  return marker
}
