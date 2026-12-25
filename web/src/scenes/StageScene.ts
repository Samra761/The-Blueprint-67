import {
  ACESFilmicToneMapping, AdditiveBlending, AmbientLight, BackSide, BoxGeometry, BufferAttribute, BufferGeometry,
  CatmullRomCurve3, Color, CustomBlending, CylinderGeometry, Data3DTexture, DirectionalLight, Group, LineBasicMaterial,
  LineLoop, LineSegments, LinearFilter, LinearMipmapLinearFilter, Matrix3, Mesh, MeshStandardMaterial, OneFactor,
  OneMinusSrcAlphaFactor, PlaneGeometry, PointLight, Points, RedFormat, RepeatWrapping, Scene, ShaderMaterial,
  SphereGeometry, TextureLoader, TorusGeometry, TubeGeometry, Vector3,
} from 'three'
import { BONE, Orbit, Scene3D, reducedMotion } from './base'

/** Everything the opening and the film can change. Values ease toward their targets. */
export interface Stage {
  /** 1 on Earth, 0 in orbit. */
  gravity: number
  /** Stars and the planet. */
  space: number
  flame: number
  smoke: number
  /** Ceiling detector: visible, and sounding. */
  detector: number
  alarm: number
  /** The eight sensors, and the one that notices first. */
  sensors: number
  noticed: number
  zoom: number
  /** Offset of the subject from the centre of the frame, as a fraction of its size. */
  x: number
  y: number
}

const CEILING = 2.35
const rad = Math.PI / 180

/* ---------- Earth: ray against a sphere, so the air glows correctly at the limb ---------- */

const earthVertex = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = position.xy; gl_Position = vec4(position.xy, 1., 1.); }
`
const earthFragment = /* glsl */ `
  uniform sampler2D uMap;
  uniform mat3 uToEarth;
  uniform vec3 uCentre;
  uniform vec2 uLens;
  uniform float uSpace, uReady, uRoll;
  varying vec2 vUv;
  void main() {
    vec2 s = vUv * uLens;
    s = mat2(cos(uRoll), -sin(uRoll), sin(uRoll), cos(uRoll)) * s;
    vec3 dir = normalize(vec3(s, -1.));
    vec3 sun = normalize(vec3(.62, -.2, -.76));
    float b = dot(dir, uCentre);
    float c2 = dot(uCentre, uCentre);
    float miss = sqrt(max(0., c2 - b * b)) - 1.;
    vec3 limb = normalize(dir * b - uCentre);
    float dawn = pow(max(0., dot(normalize(dir), sun)), 9.);
    vec3 air = mix(vec3(.16, .36, 1.), vec3(1., .62, .34), dawn * .85);
    vec3 col = vec3(0.);
    float a = 0.;
    if (miss < 0.) {
      vec3 n = dir * (b - sqrt(1. - (c2 - b * b))) - uCentre;
      vec3 e = uToEarth * n;
      float lat = asin(clamp(e.y, -1., 1.));
      float u = atan(e.x, e.z) / 6.2831853 + .5;
      float w = fract(u + .5);
      vec2 uv = vec2(u, lat / 3.14159265 + .5);
      vec2 dx = vec2(abs(dFdx(u)) < abs(dFdx(w)) ? dFdx(u) : dFdx(w), dFdx(uv.y));
      vec2 dy = vec2(abs(dFdy(u)) < abs(dFdy(w)) ? dFdy(u) : dFdy(w), dFdy(uv.y));
      vec3 m = textureGrad(uMap, uv, dx, dy).rgb * uReady;
      float light = smoothstep(-.12, .55, dot(n, sun));
      col = vec3(.011, .021, .052) * (.4 + m.g * 2.4) + vec3(.5, .56, .7) * m.b * (.045 + light * .8);
      col += vec3(.2, .27, .4) * m.g * light;
      col += vec3(1., .66, .3) * pow(m.r, 1.4) * 4.6 * (1. - light * .8) * (1. - m.b * .7);
      col += air * (.8 * pow(clamp(1. + miss * 16., 0., 1.), 3.) + .07 * pow(clamp(1. + miss * 5., 0., 1.), 2.)) * (1. + dawn * 2.2) + vec3(.5, .7, 1.) * exp(miss * 620.) * .5;
      a = 1.;
    } else {
      float glow = exp(-miss * 210.) * .9 + exp(-miss * 62.) * .22 + exp(-miss * 17.) * .035;
      float wide = exp(-miss * 17.) * .035;
      col = air * (glow - wide) * (1. + dawn * 2.2) + vec3(.14, .3, .9) * wide + vec3(.5, .7, 1.) * exp(-miss * 620.) * .5;
      a = clamp(glow, 0., 1.);
    }
    gl_FragColor = vec4(col * uSpace, a * uSpace);
    #include <colorspace_fragment>
  }
`

/* ---------- Flame: marched through a small volume ---------- */

const flameVertex = /* glsl */ `
  varying vec3 vPos;
  void main() { vPos = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vPos, 1.); }
`
const flameFragment = /* glsl */ `
  precision highp sampler3D;
  uniform sampler3D uNoise;
  uniform float uG, uTime, uPower;
  uniform vec3 uLow, uHigh;
  varying vec3 vPos;

  vec3 glowAt(vec3 p) {
    // Most of the volume is empty: leave before the texture reads wherever neither flame can reach.
    bool tall = uG > .01 && dot(p.xz, p.xz) < .5;
    bool round = uG < .99 && dot(p, p) < 1.05;
    if (!tall && !round) return vec3(0.);
    float n = texture(uNoise, p * vec3(.5, .3, .5) + vec3(0., -uTime * .62 * uG - uTime * .02, uTime * .03)).r - .5;
    float f = texture(uNoise, p * vec3(1.15, .7, 1.15) + vec3(.3, -uTime * 1.15 * uG, .1)).r - .5;
    vec3 e = vec3(0.);
    if (tall) {
      // On Earth: hot gas rises and stretches the flame into a point.
      float h = (p.y + .18) / (1.75 * mix(.45, 1., uG));
      vec2 q = p.xz + vec2(n, f) * .42 * smoothstep(.15, 1., h) * uG;
      float w = .68 * pow(clamp(h, 0., 1.), .5) * pow(clamp(1. - h, 0., 1.), 1.05) + f * .05 * h;
      float d = w - length(q);
      float body = smoothstep(-.02, .2, d) * step(0., h) * step(h, 1.);
      float skin = smoothstep(-.06, .05, d) * step(0., h) * step(h, 1.);
      vec3 warm = mix(vec3(1., .3, .05), vec3(1., .8, .42), smoothstep(.0, .2, d));
      e += (warm * (skin * 1.3 + body * 7.4) * smoothstep(.04, .3, h) * (1.15 - h * .5)
         + vec3(.1, .26, 1.) * skin * 1.7 * smoothstep(.3, .05, h)) * uG * uG;
    }
    if (round) {
      // In orbit: nothing rises, so the flame closes into a thin blue shell.
      float z = 1. - uG;
      float size = mix(.3, .68, z);
      float r = length(p) + (n * .1 + f * .035);
      float shell = exp(-pow((r - size) / .06, 2.));
      float halo = exp(-max(0., r - size) * 5.5) * step(size, r) * smoothstep(1.02, .78, r);
      e += (vec3(.08, .2, 1.) * shell * (2.5 + n * 5.) + vec3(.3, .5, 1.) * pow(shell, 5.) * 1.15
         + vec3(.1, .2, .85) * halo * .34 + vec3(.08, .1, .6) * step(r, size) * .13
         + vec3(1., .42, .12) * exp(-r * 6.5) * 2.1) * z * z;
    }
    return e;
  }

  void main() {
    vec3 ro = cameraPosition;
    vec3 rd = normalize(vPos - ro);
    vec3 t1 = (uLow - ro) / rd, t2 = (uHigh - ro) / rd;
    vec3 lo = min(t1, t2), hi = max(t1, t2);
    float near = max(max(lo.x, lo.y), max(lo.z, 0.)), far = min(hi.x, min(hi.y, hi.z));
    if (far <= near) discard;
    const float N = 18.;
    float ds = (far - near) / N;
    float t = near + ds * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
    vec3 sum = vec3(0.);
    for (float i = 0.; i < N; i++) { sum += glowAt(ro + rd * t) * ds; t += ds; }
    vec3 col = 1. - exp(-sum * uPower);
    gl_FragColor = vec4(col, max(col.r, max(col.g, col.b)) * .75);
    #include <colorspace_fragment>
  }
`

/* ---------- Smoke ---------- */

const smokeVertex = /* glsl */ `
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
    vec3 still = dir * (.72 + (.62 + .5 * jitter) * pow(age, .6)) + wob * .15 * age + vec3(.3, .04, 0.) * age * age;

    float climb = min(age / .5, 1.);
    float spread = pow(max(0., (age - .5) / .5), .75);
    vec2 side = normalize(dir.xz + vec2(1e-4));
    float r = (.05 + .24 * climb) * sqrt(jitter) + spread * (1.3 + .7 * jitter);
    float sway = sin(climb * 5. - uClock * 1.1) * .08 * climb;
    vec3 rising = vec3(side.x * r + sway, 1.15 + (${CEILING.toFixed(2)} - 1.27) * pow(climb, .9) - .16 * jitter * step(.5, age), side.y * r) + wob * .05 * climb;

    vec4 mv = modelViewMatrix * vec4(mix(still, rising, smoothstep(0., 1., uG)), 1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPx * aSize * (.55 + 1.1 * age) / -mv.z;
  }
`
const smokeFragment = /* glsl */ `
  uniform vec3 uHot, uSmoke;
  uniform float uFade;
  varying float vAge;
  void main() {
    float d = length(gl_PointCoord - .5) * 2.;
    float a = smoothstep(1., .1, d) * smoothstep(0., .1, vAge) * pow(1. - vAge, .9);
    gl_FragColor = vec4(mix(uHot, uSmoke, smoothstep(.02, .22, vAge)), a * .5 * uFade);
    #include <colorspace_fragment>
  }
`

/* ---------- Stars and sensors ---------- */

const starVertex = /* glsl */ `
  attribute float aMag;
  uniform float uRatio;
  varying float vMag;
  void main() {
    vMag = aMag;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    gl_PointSize = (1.25 + aMag * 2.2) * uRatio;
  }
`
const starFragment = /* glsl */ `
  uniform float uSpace;
  varying float vMag;
  void main() {
    float a = smoothstep(1., .2, length(gl_PointCoord - .5) * 2.);
    gl_FragColor = vec4(mix(vec3(.72, .8, 1.), vec3(1., .9, .76), fract(vMag * 37.)), a * (.34 + .66 * vMag) * uSpace);
  }
`
const nodeVertex = /* glsl */ `
  attribute float aIndex;
  uniform float uOn, uNoticed, uPx, uTime;
  varying float vOn, vHit;
  void main() {
    vOn = clamp(uOn * 9. - aIndex, 0., 1.);
    vHit = aIndex < .5 ? uNoticed : 0.;
    vec4 mv = modelViewMatrix * vec4(position, 1.);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = uPx * (.17 + vHit * (.3 + .08 * sin(uTime * 7.))) * vOn / -mv.z;
  }
`
const nodeFragment = /* glsl */ `
  varying float vOn, vHit;
  void main() {
    float d = length(gl_PointCoord - .5) * 2.;
    float dot = smoothstep(mix(.34, .24, vHit), mix(.26, .18, vHit), d);
    float ring = smoothstep(.1, .0, abs(d - .72)) * .8;
    float glow = exp(-d * 4.) * .5;
    vec3 c = mix(vec3(.9, .92, 1.), vec3(.5, .6, 1.), vHit);
    gl_FragColor = vec4(c, (dot + ring + glow) * vOn * smoothstep(1., .85, d));
  }
`

const haloFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uPower;
  varying vec2 vAt;
  void main() {
    float d = length(vAt);
    gl_FragColor = vec4(uColor, pow(max(0., 1. - d), 2.6) * uPower);
  }
`
const haloVertex = /* glsl */ `
  uniform float uSize;
  varying vec2 vAt;
  void main() {
    vAt = position.xy * 2.;
    vec4 mv = modelViewMatrix * vec4(0., .25, 0., 1.);
    mv.xy += position.xy * uSize;
    gl_Position = projectionMatrix * mv;
  }
`

const NODES = [
  [0.1, 0.92, 0.25], [1.32, 0.66, 0.1], [0.92, -0.72, 0.62], [-0.3, -1.12, 0.5],
  [-1.24, -0.52, -0.1], [-1.2, 0.72, 0.3], [-0.52, 1.12, -0.85], [0.92, 1.0, -0.72],
]

function noiseTexture() {
  const n = 32
  const lattice = (size: number) => {
    const v = Float32Array.from({ length: size ** 3 }, () => Math.random())
    const at = (x: number, y: number, z: number) => v[(x % size) + size * ((y % size) + size * (z % size))]
    return (x: number, y: number, z: number) => {
      const s = (t: number) => t * t * (3 - 2 * t)
      const [X, Y, Z] = [x * size, y * size, z * size]
      const [i, j, k] = [Math.floor(X), Math.floor(Y), Math.floor(Z)]
      const [a, b, c] = [s(X - i), s(Y - j), s(Z - k)]
      const mix = (p: number, q: number, t: number) => p + (q - p) * t
      const face = (kk: number) => mix(mix(at(i, j, kk), at(i + 1, j, kk), a), mix(at(i, j + 1, kk), at(i + 1, j + 1, kk), a), b)
      return mix(face(k), face(k + 1), c)
    }
  }
  const [low, high] = [lattice(4), lattice(9)]
  const data = new Uint8Array(n ** 3)
  for (let z = 0, o = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, o++) {
    data[o] = 255 * (low(x / n, y / n, z / n) * 0.66 + high(x / n, y / n, z / n) * 0.34)
  }
  const t = new Data3DTexture(data, n, n, n)
  t.format = RedFormat
  t.minFilter = t.magFilter = LinearFilter
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}

/** A flame, its smoke and a ceiling detector, first on Earth and then in orbit. */
export class StageScene extends Scene3D {
  orbit = new Orbit(-0.3, 0.06, { az: 1.5, el: [-0.12, 0.6] })
  protected pixelBudget = 8.5e5
  private scene = new Scene()
  private sky = new Scene()
  private still = reducedMotion()
  private now: Stage = {
    gravity: 1, space: 0, flame: 1, smoke: 1, detector: 1, alarm: 0, sensors: 0, noticed: 0, zoom: 1, x: 0, y: 0,
  }
  private goal: Stage = { ...this.now }
  private scroll = 0
  private time = 0
  private lamp = new MeshStandardMaterial({ color: '#3a3226', emissive: '#ff9416', emissiveIntensity: 0 })
  private detectorGroup = new Group()
  private rings: LineBasicMaterial[] = []
  private links = new LineBasicMaterial({ color: '#aab6ff', transparent: true, opacity: 0, depthWrite: false })
  private fire = new PointLight('#ff9a45', 3, 9)
  private earth: ShaderMaterial
  private flame: ShaderMaterial
  private flameMesh: Mesh
  private smoke: ShaderMaterial
  private stars: ShaderMaterial
  private starField: Points
  private nodes: ShaderMaterial
  private halo: ShaderMaterial
  private lon = 66

  constructor(canvas: HTMLCanvasElement) {
    super(canvas)
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.autoClear = false
    this.camera.far = 120

    this.earth = new ShaderMaterial({
      vertexShader: earthVertex, fragmentShader: earthFragment, depthTest: false, depthWrite: false, transparent: true,
      blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: {
        uMap: { value: null }, uToEarth: { value: new Matrix3() }, uCentre: { value: new Vector3() },
        uLens: { value: [1, 1] }, uSpace: { value: 0 }, uReady: { value: 0 }, uRoll: { value: 0.07 },
      },
    })
    const quad = new Mesh(new PlaneGeometry(2, 2), this.earth)
    quad.frustumCulled = false
    quad.renderOrder = 1
    new TextureLoader().load('/earth.webp', (t) => {
      t.wrapS = RepeatWrapping
      t.minFilter = LinearMipmapLinearFilter
      t.anisotropy = 8
      this.earth.uniforms.uMap.value = t
      this.earth.uniforms.uReady.value = 1
      this.dirty = true
    })

    const starCount = 1100
    const at = new Float32Array(starCount * 3)
    const mag = new Float32Array(starCount)
    for (let i = 0; i < starCount; i++) {
      const v = new Vector3().randomDirection().multiplyScalar(60)
      at.set([v.x, v.y, v.z], i * 3)
      mag[i] = Math.random() ** 5
    }
    const starGeometry = new BufferGeometry()
    starGeometry.setAttribute('position', new BufferAttribute(at, 3))
    starGeometry.setAttribute('aMag', new BufferAttribute(mag, 1))
    this.stars = new ShaderMaterial({
      vertexShader: starVertex, fragmentShader: starFragment, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { uSpace: { value: 0 }, uRatio: { value: 1 } },
    })
    this.starField = new Points(starGeometry, this.stars)
    this.starField.frustumCulled = false
    this.sky.add(this.starField, quad)

    const low = new Vector3(-1.05, -1.05, -1.05)
    const high = new Vector3(1.05, 1.65, 1.05)
    this.flame = new ShaderMaterial({
      vertexShader: flameVertex, fragmentShader: flameFragment, side: BackSide, transparent: true, depthWrite: false,
      depthTest: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      uniforms: {
        uNoise: { value: noiseTexture() }, uG: { value: 1 }, uTime: { value: 0 }, uPower: { value: 1 },
        uLow: { value: low }, uHigh: { value: high },
      },
    })
    this.flameMesh = new Mesh(new BoxGeometry(2.1, 2.7, 2.1).translate(0, 0.3, 0), this.flame)
    this.flameMesh.renderOrder = 3

    this.halo = new ShaderMaterial({
      vertexShader: haloVertex, fragmentShader: haloFragment, transparent: true, depthWrite: false, depthTest: false,
      blending: AdditiveBlending, uniforms: { uColor: { value: new Color() }, uPower: { value: 0 }, uSize: { value: 7 } },
    })
    const glow = new Mesh(new PlaneGeometry(1, 1), this.halo)
    glow.frustumCulled = false
    glow.renderOrder = 1

    const n = innerWidth < 720 ? 1900 : 2900
    const seed = new Float32Array(n * 4)
    const size = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const v = new Vector3().randomDirection()
      seed.set([v.x, v.y, v.z, Math.random()], i * 4)
      size[i] = 0.034 + 0.08 * Math.random() ** 3
    }
    const smokeGeometry = new BufferGeometry()
    smokeGeometry.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3))
    smokeGeometry.setAttribute('aSeed', new BufferAttribute(seed, 4))
    smokeGeometry.setAttribute('aSize', new BufferAttribute(size, 1))
    this.smoke = new ShaderMaterial({
      vertexShader: smokeVertex, fragmentShader: smokeFragment, transparent: true, depthWrite: false,
      uniforms: {
        uPhase: { value: 0 }, uClock: { value: 0 }, uG: { value: 1 }, uPx: { value: 1 }, uFade: { value: 1 },
        uHot: { value: new Color('#ffb98a') }, uSmoke: { value: new Color(BONE) },
      },
    })
    const cloud = new Points(smokeGeometry, this.smoke)
    cloud.frustumCulled = false
    cloud.renderOrder = 2

    const nodeGeometry = new BufferGeometry()
    nodeGeometry.setAttribute('position', new BufferAttribute(new Float32Array(NODES.flat()), 3))
    nodeGeometry.setAttribute('aIndex', new BufferAttribute(Float32Array.from(NODES, (_, i) => i), 1))
    this.nodes = new ShaderMaterial({
      vertexShader: nodeVertex, fragmentShader: nodeFragment, transparent: true, depthWrite: false, depthTest: false,
      uniforms: { uOn: { value: 0 }, uNoticed: { value: 0 }, uPx: { value: 1 }, uTime: { value: 0 } },
    })
    const nodePoints = new Points(nodeGeometry, this.nodes)
    nodePoints.frustumCulled = false
    nodePoints.renderOrder = 5
    const lines = new LineSegments(
      new BufferGeometry().setFromPoints(NODES.flatMap(([x, y, z]) => {
        const v = new Vector3(x, y, z)
        return [v.clone().multiplyScalar(0.9), v.clone().multiplyScalar(0.58)]
      })),
      this.links,
    )
    lines.renderOrder = 4

    const key = new DirectionalLight('#cfd8ff', 1.5)
    key.position.set(-3, 5, 4)
    this.scene.add(glow, cloud, this.flameMesh, lines, nodePoints, this.sample(), this.detector(), new AmbientLight('#b9bcd8', 0.75), key, this.fire)
  }

  private sample() {
    const g = new Group()
    const core = new Mesh(
      new CylinderGeometry(0.075, 0.075, 0.38, 32),
      new MeshStandardMaterial({ color: '#c9c3b8', emissive: '#b8481a', emissiveIntensity: 0.5, roughness: 0.7 }),
    )
    const turns = Array.from({ length: 90 }, (_, i) => {
      const a = (i / 89) * Math.PI * 12
      return new Vector3(Math.cos(a) * 0.102, -0.18 + (i / 89) * 0.36, Math.sin(a) * 0.102)
    })
    const coil = new Mesh(
      new TubeGeometry(new CatmullRomCurve3(turns), 260, 0.012, 8),
      new MeshStandardMaterial({ color: '#7a3a12', emissive: '#ff5a12', emissiveIntensity: 0.95 }),
    )
    g.add(core, coil)
    g.rotation.z = Math.PI / 2.6
    return g
  }

  private detector() {
    const g = this.detectorGroup
    g.position.y = CEILING
    const shell = new MeshStandardMaterial({ color: '#c9c6cf', roughness: 0.55, metalness: 0.1 })
    const body = new Mesh(new CylinderGeometry(0.46, 0.4, 0.13, 64), shell)
    body.position.y = 0.075
    const head = new Mesh(new CylinderGeometry(0.27, 0.2, 0.1, 48), shell)
    head.position.y = -0.03
    const ring = new Mesh(new TorusGeometry(0.33, 0.016, 12, 72), this.lamp)
    ring.rotation.x = Math.PI / 2
    ring.position.y = 0.008
    const led = new Mesh(new SphereGeometry(0.04, 16, 16), this.lamp)
    led.position.y = -0.09
    g.add(body, head, ring, led)
    for (const [r, o] of [[1.1, 0.3], [1.8, 0.14]]) {
      const pts = Array.from({ length: 128 }, (_, i) => {
        const a = (i / 128) * Math.PI * 2
        return new Vector3(Math.cos(a) * r, 0.14, Math.sin(a) * r)
      })
      const m = new LineBasicMaterial({ color: BONE, transparent: true, opacity: o })
      m.userData.full = o
      this.rings.push(m)
      g.add(new LineLoop(new BufferGeometry().setFromPoints(pts), m))
    }
    return g
  }

  set(next: Partial<Stage>, instantly = false) {
    Object.assign(this.goal, next)
    if (instantly || this.still) Object.assign(this.now, this.goal)
    this.dirty = true
  }

  /** 0 at the top of the page, 1 when the opening has scrolled away. */
  setScroll(s: number) {
    this.scroll = s
    this.dirty = true
  }

  protected layout() {
    const px = this.height * this.renderer.getPixelRatio() * 1.75
    this.smoke.uniforms.uPx.value = px
    this.nodes.uniforms.uPx.value = px * 1.15
    this.stars.uniforms.uRatio.value = Math.max(1, this.renderer.getPixelRatio())
  }

  /** Orientation of the planet below: the view looks north-east from the Arabian Sea toward Pakistan. */
  private turnEarth(space: number) {
    const u = this.earth.uniforms
    const portrait = this.width < this.height
    const limb = (portrait ? 11.2 : 7.8) + (1 - space) * 14 - this.scroll * 5
    const down = (limb + 57.9) * rad
    const reach = 1.18
    u.uCentre.value.set(0, -Math.sin(down) * reach, -Math.cos(down) * reach)
    const lens = Math.tan((this.camera.fov * rad) / 2)
    u.uLens.value = [lens * this.camera.aspect, lens]

    const lat = 11 * rad
    const lon = (this.lon + this.orbit.az * 9) * rad
    const heading = 15 * rad
    const up = new Vector3(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon))
    const east = new Vector3(Math.cos(lon), 0, -Math.sin(lon))
    const north = new Vector3().crossVectors(up, east)
    const ahead = north.multiplyScalar(Math.cos(heading)).addScaledVector(east, Math.sin(heading))
    const right = new Vector3().crossVectors(ahead, up)
    const camUp = new Vector3(0, Math.sin(down), Math.cos(down))
    const camAhead = new Vector3(0, Math.cos(down), -Math.sin(down))
    const row = (k: 'x' | 'y' | 'z') => [
      right[k], up[k] * camUp.y + ahead[k] * camAhead.y, up[k] * camUp.z + ahead[k] * camAhead.z,
    ] as const
    u.uToEarth.value.set(...row('x'), ...row('y'), ...row('z'))
  }

  frame(dt: number) {
    const s = this.now
    const moving = this.orbit.update(dt)
    let easing = false
    for (const k of Object.keys(s) as (keyof Stage)[]) {
      const d = this.goal[k] - s[k]
      if (Math.abs(d) < 1e-4) continue
      easing = true
      const rate = k === 'gravity' ? 2.7 : k === 'space' ? 1.25 : k === 'sensors' ? 1.3 : k === 'alarm' || k === 'noticed' ? 7 : 2
      s[k] += d * (1 - Math.exp(-dt * rate))
    }
    if (this.still && !this.dirty && !moving && !easing) return
    this.dirty = false
    if (!this.still) {
      this.time += dt
      this.lon += dt * 0.22
      this.smoke.uniforms.uPhase.value += dt * (0.042 + 0.075 * s.gravity)
    }
    const flicker = this.still ? 1 : 1 + s.gravity * 0.1 * Math.sin(this.time * 11) * Math.sin(this.time * 7.3)

    this.smoke.uniforms.uClock.value = this.time
    this.smoke.uniforms.uG.value = s.gravity
    this.smoke.uniforms.uFade.value = s.smoke * (1 - this.scroll * 0.7)
    const f = this.flame.uniforms
    f.uG.value = s.gravity
    f.uTime.value = this.time
    f.uPower.value = s.flame * flicker * 1.5
    this.flameMesh.visible = s.flame > 0.01
    this.halo.uniforms.uColor.value.set('#ff8a3c').lerp(new Color('#4a6bff'), 1 - s.gravity)
    this.halo.uniforms.uPower.value = (0.13 + 0.05 * s.gravity) * s.flame * flicker
    this.halo.uniforms.uSize.value = 6 + s.gravity * 1.5
    this.fire.color.set('#ff9a45').lerp(new Color('#6d86ff'), 1 - s.gravity)
    this.fire.intensity = (1.6 + 7 * s.gravity) * s.flame * flicker
    this.fire.position.set(0, 0.35 + 0.75 * s.gravity, 0.55)
    this.lamp.emissiveIntensity = 2.6 * s.alarm * (this.still ? 1 : 0.55 + 0.45 * Math.sign(Math.sin(this.time * 9)))
    this.detectorGroup.visible = s.detector > 0.01
    this.detectorGroup.scale.setScalar(0.6 + 0.4 * s.detector)
    this.detectorGroup.position.y = CEILING + (1 - s.detector) * 1.6
    for (const r of this.rings) r.opacity = r.userData.full * s.detector
    this.nodes.uniforms.uOn.value = s.sensors
    this.nodes.uniforms.uNoticed.value = s.noticed
    this.nodes.uniforms.uTime.value = this.time
    this.links.opacity = 0.45 * s.sensors

    const w = this.width
    const h = this.height
    this.camera.setViewOffset(w, h, -w * s.x, h * s.y, w, h)
    const portrait = w < h
    const az = this.orbit.az
    this.orbit.az = az + this.scroll * 0.6
    this.orbit.place(this.camera, ((portrait ? 12.2 : 9.6) - this.scroll * 2.2) / s.zoom, [0, 0.75, 0])
    this.orbit.az = az

    this.turnEarth(s.space)
    this.earth.uniforms.uSpace.value = s.space
    this.stars.uniforms.uSpace.value = s.space * (1 - this.scroll * 0.5)
    this.starField.position.copy(this.camera.position)
    this.starField.rotation.y = this.time * 0.002
    this.renderer.clear()
    if (s.space > 0.004) this.renderer.render(this.sky, this.camera)
    this.renderer.render(this.scene, this.camera)
  }
}
