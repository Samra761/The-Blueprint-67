import { useEffect, useRef, useState } from 'react'
import { demo, stageAt, useDemoOpen } from '../demo'
import { Film } from '../Film'
import { FloatingTitle } from '../FloatingTitle'
import type { StageScene } from '../scenes'
import type { Stage } from '../scenes/StageScene'
import { SceneHost } from '../SceneHost'
import { reducedMotion, scrollToId } from '../motion'

/** The opening composition: beside the text on wide screens, below it on narrow ones. */
const opening = (gravity: boolean): Stage => ({
  gravity: gravity ? 1 : 0, space: gravity ? 0 : 1, flame: 1, smoke: 1, detector: 1, alarm: gravity ? 1 : 0,
  sensors: 0, noticed: 0,
  ...(innerWidth >= 900 ? { zoom: 1, x: 0.21, y: 0.05 } : { zoom: 0.68, x: 0, y: -0.235 }),
})

export function Hero() {
  const scene = useRef<StageScene | null>(null)
  const section = useRef<HTMLElement>(null)
  const touched = useRef(false)
  const [gravity, setGravity] = useState(true)
  const film = useDemoOpen()

  // Open on Earth, then let go once, so the difference explains itself.
  const ready = (s: StageScene) => {
    scene.current = s
    s.set(opening(true), true)
    if (reducedMotion()) setGravity(false)
    else setTimeout(() => { if (!touched.current) setGravity(false) }, 2400)
  }

  useEffect(() => {
    if (film) return
    const place = () => scene.current?.set(opening(gravity))
    place()
    addEventListener('resize', place)
    return () => removeEventListener('resize', place)
  }, [gravity, film])

  useEffect(() => {
    if (!film) return
    touched.current = true
    scrollTo({ top: 0, behavior: 'instant' })
    scene.current?.setScroll(0)
    document.documentElement.classList.add('filming')
    const show = () => { if (demo.get().open) scene.current?.set(stageAt(demo.get().t)) }
    show()
    const stop = demo.subscribe(show)
    return () => {
      stop()
      document.documentElement.classList.remove('filming')
      setGravity(false)
    }
  }, [film])

  useEffect(() => {
    const onScroll = () => {
      const h = section.current?.offsetHeight ?? 1
      if (scrollY <= h && !reducedMotion()) scene.current?.setScroll(Math.min(1, scrollY / h))
    }
    addEventListener('scroll', onScroll, { passive: true })
    return () => removeEventListener('scroll', onScroll)
  }, [])

  return (
    <section className={`hero${film ? ' filming' : ''}`} ref={section} id="top">
      <SceneHost
        className="hero-scene"
        label="A flame beneath a smoke detector. With gravity it is tall and its smoke rises. Without gravity it is a blue sphere floating above Earth."
        create={(s, canvas) => new s.StageScene(canvas)}
        onReady={ready}
      />
      {film ? <Film /> : (
        <>
          <div className="hero-copy">
            <FloatingTitle text="In space, smoke never rises to the alarm" gravity={gravity} />
            <p className="lede">
              Without gravity, smoke just hangs in the air and detectors find it late. We built an early warning that
              notices sooner.
            </p>
            <div className="actions">
              <button type="button" className="primary" onClick={() => demo.start()}>Watch the 45-second film</button>
              <button type="button" className="secondary" onClick={() => scrollToId('replay')}>See the real tests</button>
            </div>
          </div>
          <button
            type="button" className="gravity" role="switch" aria-checked={gravity}
            onClick={() => { touched.current = true; setGravity(!gravity) }}
          >
            <span className="gravity-name">Gravity</span>
            <span className="gravity-track" aria-hidden="true"><i /></span>
            <span className="gravity-state">{gravity ? 'On' : 'Off'}</span>
          </button>
        </>
      )}
    </section>
  )
}
