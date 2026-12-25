import {
  ACESFilmicToneMapping, BufferGeometry, CanvasTexture, CatmullRomCurve3, CylinderGeometry, DirectionalLight, DoubleSide, Group, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, PMREMGenerator, PlaneGeometry, RepeatWrapping, Scene, TubeGeometry, Vector3,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Material } from '../data/study'
import { Orbit, Scene3D, reducedMotion } from './base'

/** Turntable for the five spacecraft materials. Shapes are illustrative. */
export class SampleScene extends Scene3D {
  orbit = new Orbit(0.5, 0.35, { az: Infinity, el: [-0.7, 1.1] })
  private scene = new Scene()
  private models = new Map<Material, Group>()
  private current: Material | null = null
  private still = reducedMotion()

  constructor(canvas: HTMLCanvasElement) {
    super(canvas)
    this.camera.fov = 30
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 0.8
    const pmrem = new PMREMGenerator(this.renderer)
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    this.scene.environmentIntensity = 0.45
    pmrem.dispose()
    const key = new DirectionalLight('#fff3df', 1.9)
    key.position.set(3, 5, 4)
    const rim = new DirectionalLight('#93a3ff', 1.4)
    rim.position.set(-4, 1, -4)
    this.scene.add(key, rim)
    const build: Record<Material, () => Group> = {
      'Cotton Lamp wick': wick, Kapton: film, Pyrell: foam, Silicone: rubber, Teflon: teflon,
    }
    for (const [name, make] of Object.entries(build) as [Material, () => Group][]) {
      const g = make()
      g.scale.setScalar(0)
      g.visible = false
      this.models.set(name, g)
      this.scene.add(g)
    }
  }

  setMaterial(m: Material) {
    if (this.current === null || this.still) this.models.get(m)!.scale.setScalar(1)
    this.current = m
    this.dirty = true
  }

  frame(dt: number) {
    if (!this.still && !this.orbit.touched) this.orbit.turn(dt * 0.22)
    let busy = this.orbit.update(dt) || !this.still
    for (const [name, g] of this.models) {
      const goal = name === this.current ? 1 : 0
      let s = g.scale.x
      if (Math.abs(goal - s) > 0.002) {
        s = this.still ? goal : s + (goal - s) * (1 - Math.exp(-dt * (goal ? 6 : 14)))
        busy = true
      } else s = goal
      g.scale.setScalar(s)
      g.rotation.y = (goal - s) * (goal ? -1.4 : -1)
      g.visible = s > 0.01
    }
    if (!busy && !this.dirty) return
    this.dirty = false
    this.orbit.place(this.camera, this.width / this.height < 1 ? 8.4 : 7.2, [0, 0, 0])
    this.renderer.render(this.scene, this.camera)
  }
}

const wrap = (...m: Mesh[]) => new Group().add(...m)

function texture(size: number, draw: (c: CanvasRenderingContext2D) => void, rx = 1, ry = 1) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = size
  draw(cv.getContext('2d')!)
  const t = new CanvasTexture(cv)
  t.wrapS = t.wrapT = RepeatWrapping
  t.repeat.set(rx, ry)
  t.anisotropy = 4
  return t
}

/** Flat braid of seven cotton strands. */
function wick() {
  const bump = texture(128, (c) => {
    c.fillStyle = '#777'
    c.fillRect(0, 0, 128, 128)
    for (let i = -128; i < 256; i += 9) {
      c.strokeStyle = i % 2 ? '#ddd' : '#222'
      c.lineWidth = 4
      c.beginPath()
      c.moveTo(i, 0)
      c.lineTo(i + 60, 128)
      c.stroke()
    }
  }, 26, 2)
  const mat = new MeshStandardMaterial({ color: '#e6dcc6', roughness: 0.95, bumpMap: bump, bumpScale: 2.2 })
  const strands = Array.from({ length: 7 }, (_, s) => {
    const pts = Array.from({ length: 70 }, (_, i) => {
      const u = i / 69
      const a = u * Math.PI * 7 + (s / 7) * Math.PI * 2
      return new Vector3(Math.sin(a) * 0.52, (u - 0.5) * 3.1, Math.sin(a * 2) * 0.13 + Math.sin(u * 3) * 0.12)
    })
    return new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 240, 0.125, 12), mat)
  })
  const g = wrap(...strands)
  g.children.forEach((c) => (c.rotation.z = 0.5))
  return g
}

/** Thin amber polyimide film with a loose curl. */
function film() {
  const geo = new PlaneGeometry(3.4, 1.9, 120, 24)
  const p = geo.attributes.position
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 1.7
    const v = p.getY(i)
    const a = u * 2.15
    p.setXYZ(i, Math.sin(a) * (0.95 + 0.16 * u), v + u * 0.18, Math.cos(a) * 0.85 - 0.35 + 0.12 * u + 0.05 * Math.sin(v * 2.4))
  }
  geo.computeVertexNormals()
  return wrap(new Mesh(geo, new MeshPhysicalMaterial({
    color: '#e58a12', transparent: true, opacity: 0.8, roughness: 0.13, metalness: 0.15, side: DoubleSide,
    clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.6,
  })))
}

/** Open-cell polyurethane foam block. */
function foam() {
  const cells = (c: CanvasRenderingContext2D) => {
    c.fillStyle = '#c8c8c8'
    c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 2600; i++) {
      const r = 2 + Math.random() ** 2 * 11
      const X = Math.random() * 512
      const Y = Math.random() * 512
      c.fillStyle = `rgba(26,25,30,${0.3 + Math.random() * 0.5})`
      for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) {
        c.beginPath()
        c.ellipse(X + dx, Y + dy, r, r * (0.7 + 0.3 * Math.sin(i)), i, 0, 7)
        c.fill()
      }
    }
  }
  const map = texture(512, cells)
  return wrap(new Mesh(new RoundedBoxGeometry(2.3, 1.45, 1.55, 6, 0.09), new MeshStandardMaterial({
    color: '#a5a2ad', map, bumpMap: map, bumpScale: 5, roughness: 1,
  })))
}

/** Soft translucent silicone pads. */
function rubber() {
  const mat = new MeshPhysicalMaterial({
    color: '#b4483d', roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.5, sheen: 0.6, sheenColor: '#ffb0a0',
  })
  return wrap(...[0, 1, 2].map((i) => {
    const m = new Mesh(new RoundedBoxGeometry(2.3, 0.34, 1.7, 10, 0.16), mat)
    m.position.y = (i - 1) * 0.4
    m.rotation.y = (i - 1) * 0.34
    return m
  }))
}

/** Machined PTFE rod and disc. */
function teflon() {
  const mat = new MeshPhysicalMaterial({ color: '#f1f1ee', roughness: 0.34, clearcoat: 0.25, clearcoatRoughness: 0.4 })
  const part = (geo: BufferGeometry, y: number) => {
    const m = new Mesh(geo, mat)
    m.position.y = y
    return m
  }
  const g = wrap(
    part(new CylinderGeometry(0.95, 0.95, 0.34, 96), -0.85), part(new CylinderGeometry(0.42, 0.42, 1.9, 72), 0.25),
    part(new CylinderGeometry(0.36, 0.42, 0.06, 72), 1.23),
  )
  const outer = new Group().add(g)
  g.rotation.z = 0.42
  return outer
}
