import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial,
  PlaneGeometry, Scene, ShaderMaterial, Vector3,
} from 'three'
import { CHANNELS, type Channel, type Telemetry, type Test, span } from '../data/study'
import { BLUE, BONE, GOLD, INK, Orbit, Scene3D } from './base'

const LENGTH = 11
const T0 = -30
const T1 = 600
const GAP = 0.66
const DEPTH = 0.3
const RISE = 1.7

const x = (t: number) => ((t - T0) / (T1 - T0) - 0.5) * LENGTH
const z = (i: number) => (i - (CHANNELS.length - 1) / 2) * GAP

const vertexShader = /* glsl */ `
  attribute float aT, aEdge;
  uniform float uGrow;
  varying float vT, vEdge;
  void main() {
    vT = aT;
    vEdge = aEdge;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position.x, position.y * uGrow, position.z, 1.);
  }
`
const fragmentShader = /* glsl */ `
  uniform vec3 uColor, uInk;
  uniform float uNow, uDim, uHot;
  varying float vT, vEdge;
  void main() {
    bool top = vEdge > 1.5;
    bool past = vT <= uNow;
    if (!past && !top) discard;
    vec3 c = top ? mix(uInk, uColor, past ? 1. : .2) : mix(uInk, uColor, .05 + .38 * vEdge * vEdge);
    // The newest readings glow, so the eye follows the moment being replayed.
    float front = past ? exp((vT - uNow) / 9.) * uHot : 0.;
    c += mix(uColor, vec3(1.), .45) * front * (top ? .9 : .15 + .5 * vEdge);
    gl_FragColor = vec4(mix(uInk, c, uDim), 1.);
    #include <colorspace_fragment>
  }
`

interface Label {
  el: HTMLElement
  at: Vector3
}

/** One solid ridge per sensor: time runs left to right, height is change from clean air. */
export class RidgeScene extends Scene3D {
  orbit = new Orbit(0.4, 0.5, { az: 1.35, el: [0.08, 1.2] })
  private scene = new Scene()
  private world = new Group()
  private ridges: Mesh<BufferGeometry, ShaderMaterial>[] = []
  private cursor: Mesh
  private model: Mesh
  private iss: Mesh
  private labels: Label[] = []
  private modelLabel: Label
  private issLabel: Label
  private now = T1
  private test: Test | null = null
  private distance = 14
  private focusId: Channel | null = null
  private grow = 1

  constructor(canvas: HTMLCanvasElement, private overlay: HTMLElement) {
    super(canvas)
    this.camera.fov = 28
    this.scene.add(this.world)
    CHANNELS.forEach((c, i) => {
      const color = c.id === 'plume_t' ? BLUE : c.id === 'iss_sct' ? GOLD : BONE
      const mesh = new Mesh(
        new BufferGeometry(),
        new ShaderMaterial({
          vertexShader, fragmentShader, side: DoubleSide,
          uniforms: {
            uColor: { value: new Color(color) }, uInk: { value: new Color(INK) },
            uNow: { value: T1 }, uDim: { value: 1 }, uHot: { value: 0 }, uGrow: { value: 1 },
          },
        }),
      )
      mesh.position.z = z(i)
      mesh.frustumCulled = false
      this.ridges.push(mesh)
      this.world.add(mesh)
      this.labels.push(this.label(c.name, 'ridge-label', new Vector3(x(T0) - 0.18, 0, z(i))))
    })
    const half = (CHANNELS.length * GAP) / 2 + 0.1
    const grid: number[] = []
    for (let t = 0; t <= T1; t += 100) {
      grid.push(x(t), 0, -half, x(t), 0, half)
      if (t % 200 === 0) this.labels.push(this.label(`${t} s`, 'tick-label', new Vector3(x(t), 0, half + 0.3)))
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array(grid), 3))
    this.world.add(new LineSegments(g, new LineBasicMaterial({ color: BONE, transparent: true, opacity: 0.13 })))

    const sheet = (color: string, opacity: number) => {
      const m = new Mesh(
        new PlaneGeometry(half * 2, RISE * 1.25),
        new MeshBasicMaterial({ color, transparent: true, opacity, side: DoubleSide, depthWrite: false }),
      )
      if (opacity > 0.1) m.add(new LineSegments(new EdgesGeometry(m.geometry), new LineBasicMaterial({ color, transparent: true, opacity: 0.75 })))
      m.rotation.y = Math.PI / 2
      m.position.y = RISE * 0.625
      this.world.add(m)
      return m
    }
    this.cursor = sheet(BONE, 0.07)
    this.model = sheet(BLUE, 0.13)
    this.iss = sheet(GOLD, 0.13)
    this.modelLabel = this.label('', 'alarm-label model', new Vector3(0, RISE * 1.25, -half))
    this.issLabel = this.label('', 'alarm-label iss', new Vector3(0, RISE * 1.25, -half))
    this.labels.push(this.modelLabel, this.issLabel)
  }

  private label(text: string, cls: string, at: Vector3): Label {
    const el = document.createElement('span')
    el.className = cls
    el.textContent = text
    this.overlay.append(el)
    return { el, at }
  }

  setTest(test: Test, data: Telemetry) {
    this.test = test
    CHANNELS.forEach((c, i) => {
      const old = this.ridges[i].geometry
      this.ridges[i].geometry = ridge(data.series[c.id], data.base[c.id], span[c.id], data.t0)
      old.dispose()
    })
    this.model.position.x = this.modelLabel.at.x = x(test.model)
    this.iss.position.x = this.issLabel.at.x = x(test.iss)
    this.modelLabel.el.textContent = `Model alarm, ${test.model} s`
    this.issLabel.el.textContent = `ISS alarm, ${test.iss} s`
    this.grow = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 0
    this.setNow(this.now)
  }

  setNow(t: number) {
    this.now = t
    this.dirty = true
    for (const r of this.ridges) {
      r.material.uniforms.uNow.value = t
      r.material.uniforms.uHot.value = t < (this.test?.end ?? T1) ? 1 : 0
    }
    this.cursor.position.x = x(t)
    this.cursor.visible = t < (this.test?.end ?? T1)
    const show = (mesh: Mesh, label: Label, at: number | undefined) => {
      const on = at !== undefined && t >= at && at <= T1
      mesh.visible = on
      // Flash as the alarm sounds, then settle.
      if (on) (mesh.material as MeshBasicMaterial).opacity = 0.13 + 0.5 * Math.exp(-(t - at) / 14)
      label.el.classList.toggle('on', on)
    }
    show(this.model, this.modelLabel, this.test?.model)
    show(this.iss, this.issLabel, this.test?.iss)
  }

  setFocus(id: Channel | null) {
    this.focusId = id
    this.dirty = true
    CHANNELS.forEach((c, i) => this.labels[i].el.classList.toggle('dim', id !== null && c.id !== id))
  }

  protected layout() {
    const aspect = this.width / this.height
    // Shorten the time axis on narrow screens so the ridges stay tall enough to read.
    const squeeze = Math.max(0.42, Math.min(1, aspect / 1.9))
    this.world.scale.x = squeeze
    const need = (LENGTH * squeeze * 0.62 + (this.width < 720 ? 1.3 : 2.6)) / (Math.tan((this.camera.fov * Math.PI) / 360) * aspect)
    this.distance = Math.max(15.4, need * 1.06)
  }

  frame(dt: number) {
    let busy = this.orbit.update(dt)
    if (this.grow < 1) {
      this.grow = Math.min(1, this.grow + dt * 1.6)
      busy = true
    }
    const ease = 1 - (1 - this.grow) ** 3
    this.ridges.forEach((r, i) => {
      const u = r.material.uniforms
      const goal = this.focusId === null || CHANNELS[i].id === this.focusId ? 1 : 0.22
      if (Math.abs(goal - u.uDim.value) > 0.004) busy = true
      u.uDim.value += (goal - u.uDim.value) * (1 - Math.exp(-dt * 12))
      u.uGrow.value = ease
    })
    if (!busy && !this.dirty) return
    this.dirty = false
    this.orbit.place(this.camera, this.distance, [0, 0.3, 0])
    this.renderer.render(this.scene, this.camera)
    // Name the ridges at whichever end is nearer the viewer; end-on there is no room for names.
    const right = this.orbit.az > 0
    this.overlay.classList.toggle('names-right', right)
    this.overlay.classList.toggle('end-on', Math.abs(this.orbit.az) > 0.95)
    CHANNELS.forEach((_, i) => { this.labels[i].at.x = right ? x(T1) + 0.18 : x(T0) - 0.18 })
    const v = new Vector3()
    for (const l of this.labels) {
      v.copy(l.at)
      v.x *= this.world.scale.x
      v.project(this.camera)
      l.el.style.transform = `translate(${((v.x + 1) / 2) * this.width}px, ${((1 - v.y) / 2) * this.height}px)`
    }
  }

  dispose() {
    super.dispose()
    this.labels.forEach((l) => l.el.remove())
  }
}

function ridge(values: (number | null)[], base: number, scale: number, t0: number) {
  const n = values.length
  const pos = new Float32Array(n * 6 * 3)
  const at = new Float32Array(n * 6)
  const edge = new Float32Array(n * 6)
  const index: number[] = []
  let last = -99
  for (let i = 0; i < n; i++) {
    const v = values[i]
    const t = t0 + i
    const h = v === null ? 0 : 0.012 + Math.min(1.1, Math.abs(v - base) / scale) * RISE
    const X = x(t)
    const f = DEPTH / 2
    // front wall, top, back wall
    pos.set([X, 0, f, X, h, f, X, h, f, X, h, -f, X, h, -f, X, 0, -f], i * 18)
    at.fill(t, i * 6, i * 6 + 6)
    edge.set([0, 1, 2, 2, 1, 0], i * 6)
    if (v === null) continue
    // Bridge dropped packets of up to 5 s; leave longer gaps open.
    if (i - last <= 5) {
      const a = last * 6
      const b = i * 6
      for (const k of [0, 2, 4]) index.push(a + k, b + k, a + k + 1, b + k, b + k + 1, a + k + 1)
    }
    last = i
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('aT', new BufferAttribute(at, 1))
  g.setAttribute('aEdge', new BufferAttribute(edge, 1))
  g.setIndex(index)
  return g
}
