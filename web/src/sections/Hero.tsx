import { useEffect, useRef, useState } from 'react'
import { demo, useDemoValue } from '../demo'
import type { SmokeScene } from '../scenes'
import { SceneHost } from '../SceneHost'
import { reducedMotion, scrollToId } from '../motion'

export function Hero() {
  const scene = useRef<SmokeScene | null>(null)
  const section = useRef<HTMLElement>(null)
  const [g, setG] = useState(1)

  const change = (v: number) => {
    setG(v)
    scene.current?.setGravity(v)
  }

  // Open with gravity on, then let go of it once, so the difference explains itself.
  const ready = (s: SmokeScene) => {
    scene.current = s
    if (reducedMotion()) change(0)
    else setTimeout(() => { if (!touched.current) change(0) }, 2600)
  }
  const touched = useRef(false)

  useDemoValue((t) => (t < 2.7 ? 1 : 0), (v) => { touched.current = true; change(v) })

  useEffect(() => {
    const onScroll = () => {
      const h = section.current?.offsetHeight ?? 1
      if (scrollY <= h && !reducedMotion()) scene.current?.setScroll(Math.min(1, scrollY / h))
    }
    addEventListener('scroll', onScroll, { passive: true })
    return () => removeEventListener('scroll', onScroll)
  }, [])

  return (
    <section className="hero" ref={section} id="top">
      <SceneHost
        id="smoke-view"
        className="hero-scene"
        label="Smoke leaving a heated sample beneath a ceiling smoke detector."
        create={(s, canvas) => new s.SmokeScene(canvas)}
        onReady={ready}
      />
      <div className="hero-copy">
        <h1>In orbit, smoke never rises to the alarm</h1>
        <p className="lede">
          Flame in Freefall reads eight sensors every second to catch overheating material early, then works out what
          the material is.
        </p>
        <div className="actions">
          <button type="button" className="primary" onClick={() => demo.start()}>Play the 30-second demo</button>
          <button type="button" className="secondary" onClick={() => scrollToId('replay')}>Replay a real test</button>
        </div>
      </div>
      <div className="gravity">
        <label htmlFor="gravity">Gravity</label>
        <input
          id="gravity" type="range" min={0} max={1} step={0.01} value={g}
          aria-valuetext={`${g.toFixed(2)} g`}
          onChange={(e) => { touched.current = true; change(+e.target.value) }}
          style={{ '--fill': `${g * 100}%` } as React.CSSProperties}
        />
        <output htmlFor="gravity">{g.toFixed(2)} g</output>
        <p>{g > 0.6 ? 'Smoke climbs and reaches the detector.' : g > 0.15 ? 'Smoke climbs weakly.' : 'Smoke stays around the sample.'}</p>
      </div>
    </section>
  )
}
