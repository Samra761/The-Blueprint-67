import { LazyMotion, MotionConfig, domAnimation } from 'motion/react'
import { useEffect, useState } from 'react'
import { music, saved, useMusic } from './audio'
import { demo, useDemoValue } from './demo'
import { DemoPlayer } from './DemoPlayer'
import { scrollToId } from './motion'
import { Hero } from './sections/Hero'
import { LeadTime } from './sections/LeadTime'
import { Footer, Limits } from './sections/Limits'
import { Materials } from './sections/Materials'
import { Replay } from './sections/Replay'
import { Sensors } from './sections/Sensors'

const LINKS = [['replay', 'Replay'], ['lead-time', 'Lead time'], ['sensors', 'Sensors'], ['materials', 'Materials'], ['limits', 'Limits']]

export function App() {
  const [test, setTest] = useState(58)
  const [menu, setMenu] = useState(false)
  const [here, setHere] = useState('')
  const playing = useMusic()
  const open = (id: number) => {
    demo.pause()
    setTest(id)
    scrollToId('replay-view')
  }

  useEffect(() => {
    const seen = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) setHere(e.target.id) }),
      { rootMargin: '-45% 0px -50%' },
    )
    for (const id of ['top', ...LINKS.map(([id]) => id)]) seen.observe(document.getElementById(id)!)
    return () => seen.disconnect()
  }, [])

  // The demo narrates test 58.
  useDemoValue<number>((t) => (t < 13.8 ? 58 : null), setTest)

  // Someone who left the music on last time gets it back with their first click.
  useEffect(() => {
    if (saved.get('music') !== 'on') return
    const resume = (e: Event) => { if (!(e.target as Element).closest?.('.music')) void music.play() }
    addEventListener('click', resume, { once: true })
    return () => removeEventListener('click', resume)
  }, [])

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <a className="skip" href="#replay">Skip to the replay</a>
        <nav className={menu ? 'open' : ''} aria-label="Main">
          <a className="brand" href="#top" onClick={() => setMenu(false)}>Flame in Freefall</a>
          <button type="button" className="music" aria-pressed={playing} onClick={() => (playing ? music.stop() : void music.play())}>
            <span className="bars" aria-hidden="true"><i /><i /><i /><i /></span>Music
          </button>
          <button type="button" className="menu" aria-expanded={menu} aria-controls="links" onClick={() => setMenu(!menu)}>
            {menu ? 'Close' : 'Menu'}
          </button>
          <ul id="links">
            {LINKS.map(([id, name]) => (
              <li key={id}><a href={`#${id}`} aria-current={here === id ? 'true' : undefined} onClick={() => setMenu(false)}>{name}</a></li>
            ))}
          </ul>
        </nav>
        <main>
          <Hero />
          <Replay id={test} onSelect={setTest} />
          <LeadTime onOpen={open} />
          <Sensors />
          <Materials onOpen={open} />
          <Limits />
        </main>
        <Footer />
        <DemoPlayer />
      </MotionConfig>
    </LazyMotion>
  )
}
