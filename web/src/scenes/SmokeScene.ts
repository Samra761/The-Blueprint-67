import {
  ACESFilmicToneMapping, AmbientLight, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, DirectionalLight, Group,
  LineBasicMaterial, LineLoop, Mesh, MeshStandardMaterial, PointLight, Points, Scene, ShaderMaterial, SphereGeometry,
  TorusGeometry, TubeGeometry, Vector3,
} from 'three'
import { BONE, Orbit, Scene3D, reducedMotion } from './base'

const CEILING = 2.25

const vertexShader = /* glsl */ `
  attribute vec4 aSeed;
  attribute float aSize;
  uniform float uPhase, uClock, uG, uPx;
  varying float vAge;
  void main() {
    float age = fract(aSeed.w + uPhase);
    vAge = age;
    vec3 dir = normalize(aSeed.xyz);
    float jitter = fract(aSeed.w * 91.7);
    vec3 wob = vec3(
      sin(uClock * .31 + aSeed.w * 40. + dir.y * 3.),
      cos(uClock * .27 + aSeed.w * 57. + dir.x * 3.),
      sin(uClock * .23 + aSeed.w * 73. + dir.z * 3.));

    // Weightless: smoke pushes outward from the sample and drifts slightly with cabin air.
    vec3 still = dir * (.2 + (.95 + .38 * jitter) * pow(age, .55)) + wob * .13 * age + vec3(.34, .05, 0.) * age * age;

    // With gravity: hot smoke climbs, meets the ceiling and spreads along it.
    float climb = min(age / .58, 1.);
    float spread = pow(max(0., (age - .58) / .42), .75);
    vec2 side = normalize(dir.xz + vec2(1e-4));
    float r = (.07 + .26 * climb) * sqrt(jitter) + spread * (1.5 + .6 * jitter);
    float sway = sin(climb * 5. - uClock * 1.1) * .07 * climb;
    vec3 rising = vec3(side.x * r + sway, (${CEILING.toFixed(2)} - .1) * pow(climb, .82) - .16 * jitter * step(.58, age), side.y * r) + wob * .05 * climb;

    vec4 mv = modelViewMatrix * vec4(mix(still, rising, smoothstep(0., 1., uG)), 1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPx * aSize * (.55 + 1.1 * age) / -mv.z;
  }
`
const fragmentShader = /* glsl */ `
  uniform vec3 uHot, uSmoke;
  uniform float uFade;
  varying float vAge;
  void main() {
    float d = length(gl_PointCoord - .5) * 2.;
    float a = smoothstep(1., .1, d) * smoothstep(0., .06, vAge) * pow(1. - vAge, .9);
    gl_FragColor = vec4(mix(uHot, uSmoke, smoothstep(.02, .3, vAge)), a * .58 * uFade);
    #include <colorspace_fragment>
  }
`

/** A heated sample under a ceiling smoke detector, with an adjustable gravity level. */
export class SmokeScene extends Scene3D {
  orbit = new Orbit(-0.35, 0.1, { az: 1.5, el: [-0.12, 0.7] })
  private scene = new Scene()
  private smoke: ShaderMaterial
  private lamp: MeshStandardMaterial
  private g = 1
  private gTarget = 1
  private scroll = 0
  private distance = 9
  private still = reducedMotion()
  protected pixelBudget = 1.1e6

  constructor(canvas: HTMLCanvasElement) {
    super(canvas)
    this.renderer.toneMapping = ACESFilmicToneMapping
    const n = innerWidth < 720 ? 2600 : 4200
    const seed = new Float32Array(n * 4)
    const size = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const y = Math.random() * 2 - 1
      const a = Math.random() * Math.PI * 2
      const r = Math.sqrt(1 - y * y)
      seed.set([Math.cos(a) * r, y, Math.sin(a) * r, Math.random()], i * 4)
      size[i] = 0.036 + 0.075 * Math.random() ** 3
    }
    const geo = new BufferGeometry()
    geo.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3))
    geo.setAttribute('aSeed', new BufferAttribute(seed, 4))
    geo.setAttribute('aSize', new BufferAttribute(size, 1))
    this.smoke = new ShaderMaterial({
      vertexShader, fragmentShader, transparent: true, depthWrite: false,
      uniforms: {
        uPhase: { value: 0 }, uClock: { value: 0 }, uG: { value: 1 }, uPx: { value: 1 }, uFade: { value: 1 },
        uHot: { value: new Color('#ffb35c') }, uSmoke: { value: new Color(BONE) },
      },
    })
    const points = new Points(geo, this.smoke)
    points.frustumCulled = false
    this.scene.add(points, this.sample(), new AmbientLight('#b9bcd8', 1.1))
    const key = new DirectionalLight('#ffffff', 2.2)
    key.position.set(-3, 5, 4)
    this.scene.add(key)

    this.lamp = new MeshStandardMaterial({ color: '#3a3226', emissive: '#ff9416', emissiveIntensity: 0 })
    this.scene.add(this.detector())
  }

  private sample() {
    const g = new Group()
    const core = new Mesh(
      new CylinderGeometry(0.085, 0.085, 0.42, 32),
      new MeshStandardMaterial({ color: '#c9c3b8', emissive: '#b8481a', emissiveIntensity: 0.3, roughness: 0.7 }),
    )
    const turns = Array.from({ length: 90 }, (_, i) => {
      const a = (i / 89) * Math.PI * 2 * 6
      return new Vector3(Math.cos(a) * 0.115, -0.2 + (i / 89) * 0.4, Math.sin(a) * 0.115)
    })
    const coil = new Mesh(
      new TubeGeometry(new CatmullRomCurve3(turns), 260, 0.013, 8),
      new MeshStandardMaterial({ color: '#7a3a12', emissive: '#ff6a1c', emissiveIntensity: 1.05 }),
    )
    g.add(core, coil)
    g.rotation.z = Math.PI / 2.6
    const glow = new PointLight('#ff9a45', 2.2, 3)
    this.scene.add(glow)
    return g
  }

  private detector() {
    const g = new Group()
    g.position.y = CEILING
    const shell = new MeshStandardMaterial({ color: '#c9c6cf', roughness: 0.6, metalness: 0.05 })
    const body = new Mesh(new CylinderGeometry(0.46, 0.4, 0.13, 64), shell)
    body.position.y = 0.075
    const head = new Mesh(new CylinderGeometry(0.27, 0.2, 0.1, 48), shell)
    head.position.y = -0.03
    const ring = new Mesh(new TorusGeometry(0.33, 0.016, 12, 72), this.lamp)
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.008
    const led = new Mesh(new SphereGeometry(0.035, 16, 16), this.lamp)
    led.position.y = -0.09
    g.add(body, head, ring, led)
    // Rings that mark the ceiling plane.
    for (const [r, o] of [[1.1, 0.34], [1.8, 0.16]]) {
      const pts = Array.from({ length: 128 }, (_, i) => {
        const a = (i / 128) * Math.PI * 2
        return new Vector3(Math.cos(a) * r, 0.14, Math.sin(a) * r)
      })
      g.add(new LineLoop(new BufferGeometry().setFromPoints(pts), new LineBasicMaterial({ color: BONE, transparent: true, opacity: o })))
    }
    return g
  }

  setGravity(g: number) {
    this.gTarget = g
    this.dirty = true
  }

  /** 0 at the top of the page, 1 when the hero has scrolled away. */
  setScroll(s: number) {
    this.scroll = s
    this.dirty = true
  }

  protected layout() {
    const wide = this.width >= 900
    this.distance = wide ? 9.4 : this.width / this.height > 1.05 ? 9.6 : 10.8
    // Keep the subject clear of the text: right of centre on wide screens.
    if (wide) this.camera.setViewOffset(this.width, this.height, -this.width * 0.2, this.height * 0.045, this.width, this.height)
    else this.camera.clearViewOffset()
    this.smoke.uniforms.uPx.value = this.height * this.renderer.getPixelRatio() * 1.75
  }

  frame(dt: number) {
    const u = this.smoke.uniforms
    this.g += (this.gTarget - this.g) * (1 - Math.exp(-dt * 2.6))
    u.uG.value = this.g
    const moving = this.orbit.update(dt)
    if (this.still && !this.dirty && !moving && Math.abs(this.g - this.gTarget) < 1e-3) return
    if (!this.still) {
      u.uClock.value += dt
      u.uPhase.value += dt * (0.045 + 0.075 * this.g)
    }
    u.uFade.value = 1 - this.scroll * 0.7
    this.lamp.emissiveIntensity = 2.6 * Math.max(0, (this.g - 0.45) / 0.55) ** 1.5
    const az = this.orbit.az
    this.orbit.az = az + this.scroll * 0.9
    this.orbit.place(this.camera, this.distance - this.scroll * 2.4, [0, 0.85 + this.scroll * 0.5, 0])
    this.orbit.az = az
    this.renderer.render(this.scene, this.camera)
    this.dirty = false
  }
}
