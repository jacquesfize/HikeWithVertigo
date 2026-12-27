import { CanvasTexture, GreaterDepth, Group, SRGBColorSpace, Sprite, SpriteMaterial, type Vector3 } from 'three'
import type { Stage } from './stage'

export type MarkerKind = 'start' | 'end' | 'loop' | 'dot'

const INK = '#12343B'
const LAKE = '#1B7A8C'

/** Flat pin, or a ring for the hovered point. Shape and glyph differ, not only colour. */
function draw(kind: MarkerKind): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 96
  canvas.height = kind === 'dot' ? 96 : 120
  const g = canvas.getContext('2d')!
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

export function createMarker(stage: Stage, kind: MarkerKind): Marker {
  const image = draw(kind)
  const texture = new CanvasTexture(image)
  texture.colorSpace = SRGBColorSpace
  const pixels = kind === 'dot' ? 18 : 38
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
    sprite.renderOrder = 20
    if (kind !== 'dot') sprite.center.set(0.5, 0.04)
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
