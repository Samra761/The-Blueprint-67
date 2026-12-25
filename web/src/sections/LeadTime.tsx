import { useEffect, useRef, useState } from 'react'
import { MATERIALS, materialName, median, tests } from '../data/study'
import { Count, Segmented } from '../ui'

const AXIS = 300
const at = (s: number) => `${(Math.min(s, AXIS) / AXIS) * 100}%`

type Mode = 'all' | 'smoke'

export function LeadTime({ onOpen }: { onOpen: (id: number) => void }) {
  const [mode, setMode] = useState<Mode>('all')
  const alarm = (t: (typeof tests)[number]) => (mode === 'all' ? t.model : t.smoke)
  const chart = useRef<HTMLDivElement>(null)
  const [race, setRace] = useState(0)

  useEffect(() => {
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      setRace(1)
      seen.disconnect()
    }, { rootMargin: '0px 0px -35%' })
    seen.observe(chart.current!)
    return () => seen.disconnect()
  }, [])
  const pick = (m: Mode) => {
    setMode(m)
    setRace((n) => n + 1)
  }

  const faster = tests.filter((t) => alarm(t) < t.iss).length

  return (
    <section className="band" id="lead-time" aria-labelledby="lead-title">
      <header className="intro">
        <h2 id="lead-title">The heater was always off before the ISS detector noticed</h2>
        <p>That held in all 41 tests. Each line below is one test, from the model’s alarm to the detector’s.</p>
      </header>

      <div className="lead-head">
        <Segmented<Mode>
          label="Sensors used by the model" value={mode} onChange={pick}
          options={[{ value: 'all', label: 'With the thermocouple' }, { value: 'smoke', label: 'Smoke sensors only' }]}
        />
        <p aria-live="polite">
          Median alarm at <strong className="model"><Count value={median(tests.map(alarm))} /> s</strong>, against{' '}
          <strong className="iss">{median(tests.map((t) => t.iss))} s</strong> for the ISS detector. Faster in{' '}
          <Count value={faster} /> of {tests.length} tests.{' '}
          {mode === 'all'
            ? 'The thermocouple sits directly above the heated sample, so treat this as the best case.'
            : 'This is the fairer estimate for a detector placed across the cabin.'}
        </p>
      </div>

      <div className={`lead-chart ${race === 0 ? 'waiting' : race % 2 ? 'race-a' : 'race-b'}`} ref={chart}>
        <div className="lead-axis" aria-hidden="true">
          {[0, 100, 200, 300].map((s) => <span key={s} style={{ left: at(s) }}>{s} s</span>)}
        </div>
        {MATERIALS.map((m) => (
          <div className="lead-group" key={m}>
            <h3>{materialName(m)}</h3>
            <div className="lead-rows">
              <span className="heat-zone" style={{ width: at(53) }} aria-hidden="true" />
              <span className="sweep" aria-hidden="true" />
              {tests.filter((t) => t.material === m).map((t) => {
                const a = alarm(t)
                const lo = Math.min(a, t.iss)
                const hi = Math.max(a, t.iss)
                return (
                  <button
                    key={t.id} type="button" onClick={() => onOpen(t.id)}
                    aria-label={`Replay test ${t.id}: model alarm at ${a} seconds, ISS alarm at ${t.iss} seconds`}
                  >
                    <span className="line" style={{ left: at(lo), '--lo': Math.min(lo, AXIS), '--hi': Math.min(hi, AXIS) } as React.CSSProperties} />
                    <span className={`dot iss${t.iss > AXIS ? ' beyond' : ''}`} style={{ left: at(t.iss), '--t': Math.min(t.iss, AXIS) } as React.CSSProperties} />
                    <span className={`dot model${a > AXIS ? ' beyond' : ''}`} style={{ left: at(a), '--t': Math.min(a, AXIS) } as React.CSSProperties} />
                    <span className="tip">Test {t.id}: model {a} s, ISS {t.iss} s</span>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
        <ul className="legend">
          <li><i className="key heater" />Heater on</li>
          <li><i className="key model" />Model alarm</li>
          <li><i className="key iss" />ISS alarm</li>
          <li><i className="key beyond" />Alarm after 300 s</li>
        </ul>
        <p className="footnote">
          Select any line to replay that test, or{' '}
          <button type="button" className="link" onClick={() => setRace((n) => n + 1)}>run the race again</button>.
        </p>
      </div>
    </section>
  )
}
