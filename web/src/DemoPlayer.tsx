import { AnimatePresence } from 'motion/react'
import * as m from 'motion/react-m'
import { useEffect } from 'react'
import { CUES, LENGTH, VOICES, type Voice, cueAt, demo, useDemo } from './demo'
import { scrollToId } from './motion'

export function DemoPlayer() {
  const { open, playing, t, voice, silent } = useDemo()
  const cue = cueAt(t)
  const done = t >= LENGTH

  // Bring each part of the page into view as the narration reaches it.
  useEffect(() => { if (open && playing) scrollToId(CUES[cue].view) }, [open, playing, cue])

  // Scrolling, or using any control on the page, means the visitor has taken over.
  useEffect(() => {
    if (!open) return
    const own = (e: Event) => { if (!(e.target as Element).closest?.('.demo')) demo.pause() }
    const use = (e: Event) => {
      const on = (e.target as Element).closest?.('button, a, select, input, canvas')
      if (on && !on.closest('.demo, .music')) demo.pause()
    }
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') demo.close()
      else if (['PageDown', 'PageUp', 'Home', 'End'].includes(e.key)) own(e)
    }
    const hide = () => { if (document.hidden) demo.pause() }
    addEventListener('wheel', own, { passive: true })
    addEventListener('touchmove', own, { passive: true })
    addEventListener('pointerdown', use)
    addEventListener('keydown', key)
    document.addEventListener('visibilitychange', hide)
    return () => {
      removeEventListener('wheel', own)
      removeEventListener('touchmove', own)
      removeEventListener('pointerdown', use)
      removeEventListener('keydown', key)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [open])

  return (
    <AnimatePresence>
      {open && (
        <m.section
          className="demo" aria-label="Demo player"
          initial={{ y: '120%' }} animate={{ y: 0 }} exit={{ y: '120%' }} transition={{ duration: 0.35, ease: [0.2, 0.8, 0.2, 1] }}
        >
          <p className="caption">{done ? 'That is the demo. Now try the controls yourself.' : CUES[cue].text}</p>
          <div className="demo-row">
            <button type="button" className="play" onClick={() => demo.toggle()} aria-label={playing ? 'Pause demo' : done ? 'Play demo again' : 'Play demo'}>
              <svg viewBox="0 0 20 20" aria-hidden="true">
                {playing ? <path d="M5 3.5h3.4v13H5zM11.6 3.5H15v13h-3.4z" /> : <path d="M5.5 3v14l11-7z" />}
              </svg>
            </button>
            <input
              type="range" min={0} max={LENGTH} step={0.1} value={t} aria-label="Demo position"
              aria-valuetext={`${Math.floor(t)} of ${LENGTH} seconds`}
              onChange={(e) => demo.seek(+e.target.value)}
              style={{ '--fill': `${(t / LENGTH) * 100}%` } as React.CSSProperties}
            />
            <span className="demo-time">{Math.floor(t)} / {LENGTH} s</span>
            <label className="voice">
              <span>AI voice</span>
              <select value={voice} onChange={(e) => demo.setVoice(e.target.value as Voice)}>
                {VOICES.map((v) => <option key={v.id} value={v.id}>{`${v.name}, ${v.accent}`}</option>)}
              </select>
            </label>
            <button type="button" className="icon" aria-label="Close demo" onClick={() => demo.close()}>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" fill="none" stroke="currentColor" strokeWidth="2" /></svg>
            </button>
          </div>
          {silent && <p className="footnote">This voice did not load, so the demo is running with captions only.</p>}
        </m.section>
      )}
    </AnimatePresence>
  )
}
