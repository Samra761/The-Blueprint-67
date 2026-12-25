import { AnimatePresence } from 'motion/react'
import * as m from 'motion/react-m'
import { useEffect, useRef } from 'react'
import { LENGTH, LINES, VOICES, type Voice, demo, lineAt, useDemo } from './demo'
import { scrollToId } from './motion'

/** The five tested materials in plain words: cotton wick, Kapton, Pyrell, silicone and Teflon. */
const GUESSES = ['Cotton', 'Plastic film', 'Foam', 'Rubber', 'Teflon']

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const clock = (s: number) => (s < 60 ? `${Math.floor(s)} s` : `${Math.floor(s / 60)} min ${Math.floor(s % 60)} s`)
const fade = { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.35 } }

/** Captions and controls of the 45-second film. The picture behind it is the opening scene. */
export function Film() {
  const { playing, t, voice, silent } = useDemo()
  const line = lineAt(t)
  const player = useRef<HTMLButtonElement>(null)
  const done = t >= LENGTH

  useEffect(() => {
    player.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') demo.close() }
    const hide = () => { if (document.hidden) demo.pause() }
    addEventListener('keydown', key)
    document.addEventListener('visibilitychange', hide)
    return () => {
      removeEventListener('keydown', key)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])

  // Both clocks start together. The model stops at 3 s; the station runs on to its median, 133 s.
  const model = clamp((t - 26.1) * 1.75, 0, 3)
  const station = t < 29.9 ? model : clamp(3 + ((t - 29.9) / 2.4) ** 1.6 * 130, 3, 133)
  const picked = t < 34.6 ? -1 : t < 37 ? Math.floor((t - 34.6) / 0.24) % GUESSES.length : GUESSES.indexOf('Teflon')

  return (
    <div className="film" role="dialog" aria-label="45-second film">
      <button type="button" className="film-close" onClick={() => demo.close()}>Close</button>

      <AnimatePresence>
        {t >= 25.7 && t < 33.6 && (
          <m.div className="race-clocks" key="race" {...fade}>
            <div className={model >= 3 ? 'model stopped' : ''}><strong>{clock(model)}</strong><span>Our system</span></div>
            <div className={station >= 133 ? 'iss stopped' : ''}><strong>{clock(station)}</strong><span>Station alarm</span></div>
          </m.div>
        )}
        {t >= 34 && t < 39.2 && (
          <m.ul className="guess" key="guess" {...fade}>
            {GUESSES.map((x, i) => <li key={x} className={i === picked ? (t >= 37 ? 'found' : 'on') : ''}>{x}</li>)}
          </m.ul>
        )}
        {t >= 39.5 && (
          <m.div className="film-end" key="end" {...fade} transition={{ duration: 1.1 }}>
            <p className="film-title">Flame in Freefall</p>
            <p>An earlier warning, for places with no up.</p>
            {done && (
              <button type="button" className="primary" onClick={() => { demo.close(); requestAnimationFrame(() => scrollToId('replay')) }}>
                See the real tests
              </button>
            )}
          </m.div>
        )}
      </AnimatePresence>

      <div className="film-foot">
        <AnimatePresence mode="wait">
          {line >= 0 && LINES[line].text && (
            <m.p
              className="caption" key={line}
              initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.28 }}
            >{LINES[line].text}</m.p>
          )}
        </AnimatePresence>
        <div className="film-row">
          <button ref={player} type="button" className="play" onClick={() => demo.toggle()} aria-label={playing ? 'Pause' : done ? 'Watch again' : 'Play'}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              {playing ? <path d="M5 3.5h3.4v13H5zM11.6 3.5H15v13h-3.4z" /> : <path d="M5.5 3v14l11-7z" />}
            </svg>
          </button>
          <input
            type="range" min={0} max={LENGTH} step={0.1} value={t} aria-label="Position in the film"
            aria-valuetext={`${Math.floor(t)} of ${LENGTH} seconds`}
            onChange={(e) => demo.seek(+e.target.value)}
            style={{ '--fill': `${(t / LENGTH) * 100}%` } as React.CSSProperties}
          />
          <label className="voice">
            <span>AI voice</span>
            <select value={voice} onChange={(e) => demo.setVoice(e.target.value as Voice)}>
              {VOICES.map((v) => <option key={v.id} value={v.id}>{`${v.name}, ${v.accent}`}</option>)}
            </select>
          </label>
        </div>
        {silent && <p className="footnote">This voice did not load, so the film is running with captions only.</p>}
      </div>
    </div>
  )
}
