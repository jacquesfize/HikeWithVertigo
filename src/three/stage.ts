import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import type { MapLayer } from '@/core/types'

export const MIST = '#D6E4EA'

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export interface Stage {
  readonly canvas: HTMLCanvasElement
  readonly renderer: WebGLRenderer
  readonly scene: Scene
  readonly camera: PerspectiveCamera
  readonly size: { width: number; height: number }
  /** Share of the height left free by the panels lying over the view. */
  readonly free: number
  /** Height covered at the top and the bottom, CSS pixels: the view is centred in between. */
  setInsets(top: number, bottom: number): void
  /** Runs before each render; return true to ask for another frame. dt in seconds. */
  onFrame: (dt: number) => boolean
  onResize: () => void
  /** Asks for one render. */
  invalidate(): void
  /** Finest texture filtering the graphics card offers. */
  readonly maxAnisotropy: number
  /** Shades slopes to suit the map draped on them. Flat ground always keeps its exact map colour. */
  setRelief(layer: MapLayer | null): void
  capture(): Promise<Blob>
  dispose(): void
}

/** Renderer, lights, sizing and an on-demand render loop. Null when WebGL is missing. */
export function createStage(host: HTMLElement, onContextLost: () => void): Stage | null {
  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, stencil: true, powerPreference: 'high-performance' })
  } catch {
    return null
  }
  const canvas = renderer.domElement
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;outline:none'
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative'
  host.appendChild(canvas)
  renderer.setClearColor(MIST, 0)

  const scene = new Scene()
  const camera = new PerspectiveCamera(40, 1, 1, 10000)
  const sky = new HemisphereLight('#ffffff', '#d3dce0')
  // From the south-west and high: the default view looks north, so visible slopes stay bright.
  const sun = new DirectionalLight('#ffffff')
  sun.position.set(-1, Math.SQRT2, 1)
  scene.add(sky, sun)

  const size = { width: 1, height: 1 }
  const insets = { top: 0, bottom: 0 }
  let frame = 0
  let dirty = true
  let onScreen = true
  let disposed = false
  let last = 0

  function schedule() {
    if (!frame && !disposed && onScreen && !document.hidden) frame = requestAnimationFrame(tick)
  }

  function tick(now: number) {
    frame = 0
    // A pause must not turn into a jump.
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60
    dirty = false
    const more = stage.onFrame(dt)
    renderer.render(scene, camera)
    last = more || dirty ? now : 0
    if (more || dirty) {
      dirty = true
      schedule()
    }
  }

  /** Shifts the picture so that its centre is the middle of the free part. */
  function applyLens() {
    camera.setViewOffset(size.width, size.height, 0, (insets.bottom - insets.top) / 2, size.width, size.height)
  }

  function resize() {
    const width = Math.max(1, host.clientWidth)
    const height = Math.max(1, host.clientHeight)
    const ratio = Math.min(devicePixelRatio || 1, 2)
    if (width === size.width && height === size.height && ratio === renderer.getPixelRatio()) return
    size.width = width
    size.height = height
    renderer.setPixelRatio(ratio)
    renderer.setSize(width, height, false)
    applyLens()
    stage.onResize()
    // Resizing clears the canvas: draw now to avoid a blank flash.
    renderer.render(scene, camera)
    stage.invalidate()
  }

  const onVisibility = () => {
    last = 0
    if (dirty) schedule()
  }
  const onLost = (event: Event) => {
    event.preventDefault()
    if (!disposed) onContextLost()
  }
  const onRestored = () => stage.invalidate()
  const resizeObserver = new ResizeObserver(resize)
  const viewObserver = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1]!.isIntersecting
    onVisibility()
  })

  const stage: Stage = {
    canvas, renderer, scene, camera, size,
    get free() {
      return Math.max(0.35, 1 - (insets.top + insets.bottom) / size.height)
    },
    setInsets(top, bottom) {
      if (top === insets.top && bottom === insets.bottom) return
      Object.assign(insets, { top, bottom })
      applyLens()
      stage.onResize()
      stage.invalidate()
    },
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
    onFrame: () => false,
    onResize: () => {},
    invalidate() {
      dirty = true
      schedule()
    },
    setRelief(layer) {
      // Photos and maps already carry some shading of their own.
      const strength = layer === 'photo' ? 0.35 : layer ? 0.5 : 0.75
      // With this balance horizontal ground receives exactly 1.
      sun.intensity = Math.PI * strength
      sky.intensity = Math.PI * (1 - strength * Math.SQRT1_2)
      stage.invalidate()
    },
    capture() {
      const background = scene.background
      scene.background ??= new Color(MIST)
      renderer.render(scene, camera)
      return new Promise((resolve, reject) => {
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('capture failed'))), 'image/png')
        scene.background = background
        stage.invalidate()
      })
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      viewObserver.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      canvas.removeEventListener('webglcontextlost', onLost)
      canvas.removeEventListener('webglcontextrestored', onRestored)
      sun.dispose()
      sky.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }

  document.addEventListener('visibilitychange', onVisibility)
  canvas.addEventListener('webglcontextlost', onLost)
  canvas.addEventListener('webglcontextrestored', onRestored)
  resizeObserver.observe(host)
  viewObserver.observe(host)
  stage.setRelief(null)
  resize()
  return stage
}
