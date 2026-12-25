import { useEffect, useRef, useState } from 'react'
import { demo, stageAt, useDemoOpen } from '../demo'
import { Film } from '../Film'
import { FloatingTitle } from '../FloatingTitle'
import type { StageScene } from '../scenes'
import type { Stage } from '../scenes/StageScene'
import { SceneHost } from '../SceneHost'
import { reducedMotion, scrollToId } from '../motion'

/** Where the scene sits: beside the text on wide screens, in the space left below it on narrow ones. */
function placement(hero: HTMLElement) {
  if (innerWidth >= 900) return { detector: 1, zoom: 1, x: 0.21, y: 0.05 }
  const height = hero.offsetHeight
  const top = hero.querySelector('.actions')!.getBoundingClientRect().bottom - hero.getBoundingClientRect().top
  // Leave the gravity switch its own strip at the bottom.
  const room = height - top - 66
  // The full scene spans 3.5 units from the detector down. Without room for it, show the flame alone.
  const full = room > 230
  const [units, middle] = full ? [3.5, 0.9] : [2.1, 0.15]
  const camera = hero.offsetWidth < height ? 12.2 : 9.6
  const zoom = Math.min(1.05, ((room * 0.94) / units) * ((0.5735 * camera) / height))
  const unit = (height * zoom) / (0.5735 * camera)
  return { detector: full ? 1 : 0, zoom, x: 0, y: 0.5 - ((middle - 0.75) * unit + top + room / 2) / height }
}

const opening = (gravity: boolean, hero: HTMLElement): Stage => ({
  gravity: gravity ? 1 : 0, space: gravity ? 0 : 1, flame: 1, smoke: 1, alarm: gravity ? 1 : 0, sensors: 0, noticed: 0,
  ...placement(hero),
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
    s.set(opening(true, section.current!), true)
    if (reducedMotion()) setGravity(false)
    else setTimeout(() => { if (!touched.current) setGravity(false) }, 2400)
  }

  useEffect(() => {
    if (film) return
    const place = () => { if (!demo.get().open) scene.current?.set(opening(gravity, section.current!)) }
    place()
    void document.fonts.ready.then(place)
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
