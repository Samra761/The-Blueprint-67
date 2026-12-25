import { PerspectiveCamera, WebGLRenderer } from 'three'

export const INK = '#0b0a10'
export const BONE = '#d9d4cb'
export const BLUE = '#93a3ff'
export const GOLD = '#e9a53c'

export { reducedMotion } from '../motion'

/** Damped drag-to-rotate state. Vertical page scrolling stays with the browser on touch. */
export class Orbit {
  az: number
  el: number
  private azT: number
  private elT: number
  touched = false

  constructor(
    az: number,
    el: number,
    private limits: { az: number; el: [number, number] },
  ) {
    this.az = this.azT = az
    this.el = this.elT = el
  }

  drag(dx: number, dy: number) {
    this.touched = true
    this.turn(-dx * 0.006, dy * 0.005)
  }

  turn(daz: number, del = 0) {
    const { az, el } = this.limits
    this.azT = Math.max(-az, Math.min(az, this.azT + daz))
    this.elT = Math.max(el[0], Math.min(el[1], this.elT + del))
  }

  /** Returns true while the view is still moving. */
  update(dt: number) {
    const k = 1 - Math.exp(-dt * 9)
    const da = this.azT - this.az
    const de = this.elT - this.el
    this.az += da * k
    this.el += de * k
    return Math.abs(da) + Math.abs(de) > 1e-4
  }

  place(camera: PerspectiveCamera, distance: number, target: [number, number, number]) {
    const c = Math.cos(this.el)
    camera.position.set(
      target[0] + Math.sin(this.az) * c * distance,
      target[1] + Math.sin(this.el) * distance,
      target[2] + Math.cos(this.az) * c * distance,
    )
    camera.lookAt(...target)
  }
}

export abstract class Scene3D {
  renderer: WebGLRenderer
  camera = new PerspectiveCamera(32, 1, 0.1, 60)
  abstract orbit: Orbit
  width = 1
  height = 1
  dirty = true
  /** Most pixels a scene may draw; soft scenes can set this lower. */
  protected pixelBudget = 2.6e6
  private quality = 1

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
    this.renderer.setClearColor(0, 0)
  }

  resize(w: number, h: number) {
    this.width = w
    this.height = h
    const ratio = Math.min(devicePixelRatio, w < 720 ? 1.75 : 2, Math.sqrt(this.pixelBudget / (w * h)))
    this.renderer.setPixelRatio(ratio * this.quality)
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.layout()
    this.camera.updateProjectionMatrix()
    this.dirty = true
  }

  protected layout() {}

  /** Trade resolution for speed on devices that cannot hold the frame rate. */
  lowerQuality() {
    if (this.quality <= 0.5) return
    this.quality = Math.max(0.5, this.quality * 0.8)
    this.resize(this.width, this.height)
  }

  /** Advance and draw one frame. Scenes skip drawing when nothing changed. */
  abstract frame(dt: number): void

  dispose() {
    this.renderer.dispose()
  }
}
