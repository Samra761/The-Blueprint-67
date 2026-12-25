import { useEffect, useRef, useState } from 'react'
import {
  CHANNELS, MATERIALS, type Channel, type Telemetry, type Test, loadTelemetry, materialName, tests,
} from '../data/study'
import type { RidgeScene } from '../scenes'
import { SceneHost } from '../SceneHost'
import { Segmented } from '../ui'
import { reducedMotion } from '../motion'

const START = -30

function status(t: number, test: Test) {
  if (t < 0) return 'Clean cabin air. The heater is still off.'
  if (t < test.model) return 'The heater has just switched on.'
  if (t >= test.iss) return 'Both alarms have sounded.'
  if (t >= test.heaterOff) return 'The heater is already off, and the ISS detector is still quiet.'
  return 'The model has raised its alarm. The ISS detector is quiet.'
}

function reading(v: number | null | undefined) {
  if (v === null || v === undefined) return 'No reading'
  const a = Math.abs(v)
  if (a >= 1000) return Math.round(v).toLocaleString('en-US')
  return v.toFixed(a >= 100 ? 0 : a >= 10 ? 1 : 2).replace(/^-(?=0\.00$)/, '')
}

export function Replay({ id, onSelect }: { id: number; onSelect: (id: number) => void }) {
  const test = tests.find((t) => t.id === id)!
  const scene = useRef<RidgeScene | null>(null)
  const [loaded, setLoaded] = useState<{ id: number; data: Telemetry } | null>(null)
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [now, setNow] = useState(test.end)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState(30)
  const [pinned, setPinned] = useState<Channel | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let live = true
    setError(false)
    setPlaying(false)
    setNow(test.end)
    loadTelemetry(id).then(
      (data) => { if (live) setLoaded({ id, data }) },
      () => { if (live) setError(true) },
    )
    return () => { live = false }
  }, [id, test.end, attempt])

  useEffect(() => { if (ready && loaded?.id === id) scene.current!.setTest(test, loaded.data) }, [ready, loaded, id, test])
  useEffect(() => { scene.current?.setNow(now) }, [now, ready, loaded])
  useEffect(() => { scene.current?.setFocus(pinned) }, [pinned, ready])

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const tick = (t: number) => {
      const step = (Math.min(100, t - last) / 1000) * speed
      last = t
      setNow((n) => Math.min(test.end, n + step))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, speed, test.end])
  useEffect(() => { if (playing && now >= test.end) setPlaying(false) }, [playing, now, test.end])

  // Run the first test once when the scene comes into view, unless the visitor got there first.
  const view = useRef<HTMLDivElement>(null)
  const started = useRef(reducedMotion())
  const hasData = loaded !== null
  useEffect(() => {
    if (!ready || !hasData || started.current) return
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting || started.current) return
      started.current = true
      setNow(START)
      setPlaying(true)
    }, { threshold: 0.6 })
    seen.observe(view.current!)
    return () => seen.disconnect()
  }, [ready, hasData])

  const toggle = () => {
    started.current = true
    if (!playing && now >= test.end) setNow(START)
    setPlaying(!playing)
  }
  const step = (d: number) => {
    const i = tests.indexOf(test)
    onSelect(tests[(i + d + tests.length) % tests.length].id)
  }

  const second = Math.floor(now)
  const data = loaded?.id === id ? loaded.data : null
  const pct = (t: number) => `${((t - START) / (test.end - START)) * 100}%`
  const mark = (pred: string) => (pred === test.material ? 'correct' : 'wrong')

  return (
    <section className="band" id="replay" aria-labelledby="replay-title">
      <header className="intro">
        <h2 id="replay-title">Replay a real space station test</h2>
        <p>
          NASA heated small samples on the ISS in 2010 and logged eight sensors every second. Each ridge is one
          sensor’s change from clean air.
        </p>
      </header>

      <div className="replay-bar" id="replay-view">
        <label htmlFor="test">Test</label>
        <button type="button" className="icon" aria-label="Previous test" onClick={() => step(-1)}><Chevron left /></button>
        <select id="test" value={id} onChange={(e) => onSelect(+e.target.value)}>
          {MATERIALS.map((m) => (
            <optgroup key={m} label={materialName(m)}>
              {tests.filter((t) => t.material === m).map((t) => (
                <option key={t.id} value={t.id}>{`${t.id}, ${materialName(m)}`}</option>
              ))}
            </optgroup>
          ))}
        </select>
        <button type="button" className="icon" aria-label="Next test" onClick={() => step(1)}><Chevron /></button>
      </div>

      <div ref={view}>
      <SceneHost
        className="ridge-scene"
        label={`Eight sensor traces from test ${id} drawn as ridges over ${test.end} seconds.`}
        create={(s, canvas, overlay) => new s.RidgeScene(canvas, overlay)}
        onReady={(s) => { scene.current = s; setReady(true) }}
      />
      </div>
      {error && (
        <p className="notice" role="alert">
          The sensor data for test {id} did not load. Check your connection, then{' '}
          <button type="button" className="link" onClick={() => setAttempt((n) => n + 1)}>load it again</button>.
        </p>
      )}

      <div className="transport">
        <button type="button" className="play" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'}>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            {playing ? <path d="M5 3.5h3.4v13H5zM11.6 3.5H15v13h-3.4z" /> : <path d="M5.5 3v14l11-7z" />}
          </svg>
        </button>
        <div className="scrub">
          <span className="heater" style={{ left: pct(0), width: `calc(${pct(test.heaterOff)} - ${pct(0)})` }} />
          <span className="tick model" style={{ left: pct(test.model) }} />
          {test.iss <= test.end && <span className="tick iss" style={{ left: pct(test.iss) }} />}
          <input
            type="range" min={START} max={test.end} step={1} value={second} aria-label="Time since the heater switched on"
            aria-valuetext={`${second} seconds`}
            onChange={(e) => { started.current = true; setPlaying(false); setNow(+e.target.value) }}
            style={{ '--fill': pct(now) } as React.CSSProperties}
          />
        </div>
        <output className="clock">{second} s</output>
        <Segmented
          label="Playback speed" value={speed} onChange={setSpeed}
          options={[10, 30, 60].map((v) => ({ value: v, label: `${v}×` }))}
        />
      </div>

      <div className="readout">
        <div className="verdict">
          <p className="status" aria-live="polite">{status(now, test)}</p>
          <dl>
            <div><dt><i className="key heater" />Heater on</dt><dd>0 to {test.heaterOff} s</dd></div>
            <div><dt><i className="key model" />Model alarm</dt><dd>{now >= test.model ? `${test.model} s` : 'Waiting'}</dd></div>
            <div><dt><i className="key iss" />ISS alarm</dt><dd>{now >= test.iss || (test.iss > test.end && now >= test.end) ? `${test.iss} s` : 'Waiting'}</dd></div>
            <div><dt>First guess at the material</dt><dd>{now >= test.model ? <>{materialName(test.first)}, <b className={mark(test.first)}>{mark(test.first)}</b></> : 'Waiting'}</dd></div>
            <div><dt>Settled answer</dt><dd>{now >= test.end ? <>{materialName(test.settled)}, <b className={mark(test.settled)}>{mark(test.settled)}</b></> : 'Needs more smoke'}</dd></div>
          </dl>
          {test.falseAlarms > 0 && (
            <p className="footnote">
              The model also raised {test.falseAlarms} false alarm{test.falseAlarms > 1 ? 's' : ''} in clean air before this test.
            </p>
          )}
        </div>
        <ul className="sensors-live" aria-label="Sensor readings at this moment">
          {CHANNELS.map((c) => (
            <li key={c.id}>
              <button
                type="button" className={c.id} aria-pressed={pinned === c.id}
                onClick={() => setPinned(pinned === c.id ? null : c.id)}
                onPointerEnter={(e) => { if (e.pointerType === 'mouse' && !pinned) scene.current?.setFocus(c.id) }}
                onPointerLeave={() => scene.current?.setFocus(pinned)}
              >
                <span>{c.name}</span>
                <span className="value">
                  {data ? reading(data.series[c.id][second - data.t0]) : '…'}
                  {data && data.series[c.id][second - data.t0] != null && <small> {c.unit}</small>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}

const Chevron = ({ left = false }) => (
  <svg viewBox="0 0 20 20" aria-hidden="true"><path d={left ? 'M12.5 4 6.5 10l6 6' : 'm7.5 4 6 6-6 6'} fill="none" stroke="currentColor" strokeWidth="2" /></svg>
)
