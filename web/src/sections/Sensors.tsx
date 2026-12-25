import { useRef, useState } from 'react'
import { CHANNELS, type Channel, subset } from '../data/study'
import { useDemoValue } from '../demo'
import { reducedMotion } from '../motion'
import { Count } from '../ui'

const ISS_MEDIAN = 134
const PRESETS: { label: string; pick: Channel[] }[] = [
  { label: 'Best pair', pick: ['plume_t', 'iss_obs'] },
  { label: 'Smoke sensors only', pick: ['iss_obs', 'iss_sct', 'sts', 'ion_a', 'ion_b', 'ptrak', 'dtb'] },
  { label: 'All eight', pick: CHANNELS.map((c) => c.id) },
]

export function Sensors() {
  const [on, setOn] = useState<Set<Channel>>(new Set(PRESETS[0].pick))
  const rack = useRef<HTMLDivElement>(null)
  const r = subset(on)

  useDemoValue((t) => (t < 20.2 || t >= 24.4 ? null : t < 21.8 ? 2 : 0), (i) => setOn(new Set(PRESETS[i].pick)))

  const flip = (id: Channel) => {
    const next = new Set(on)
    if (!next.delete(id)) next.add(id)
    setOn(next)
  }
  const tilt = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || reducedMotion()) return
    const b = e.currentTarget.getBoundingClientRect()
    rack.current!.style.setProperty('--rx', `${(0.5 - (e.clientY - b.top) / b.height) * 14}deg`)
    rack.current!.style.setProperty('--ry', `${((e.clientX - b.left) / b.width - 0.5) * 18}deg`)
  }
  const level = () => {
    rack.current!.style.removeProperty('--rx')
    rack.current!.style.removeProperty('--ry')
  }
  const same = (p: Channel[]) => p.length === on.size && p.every((c) => on.has(c))

  return (
    <section className="band" id="sensors" aria-labelledby="sensors-title">
      <header className="intro">
        <h2 id="sensors-title">Eight sensors is more than you need</h2>
        <p>Switch sensors on and off. All 255 combinations were scored on the same 41 tests, and this shows the result.</p>
      </header>
      <div className="split" id="sensors-view">
        <div>
          <div className="stage" onPointerMove={tilt} onPointerLeave={level}>
            <div className="rack" ref={rack}>
              {CHANNELS.map((c) => (
                <button key={c.id} type="button" className="tile" aria-pressed={on.has(c.id)} onClick={() => flip(c.id)}>
                  <span className="tile-face">
                    <span className="name">{c.name}</span>
                    <span className="what">{c.short}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="presets" role="group" aria-label="Ready-made combinations">
            {PRESETS.map((p) => (
              <button key={p.label} type="button" aria-pressed={same(p.pick)} onClick={() => setOn(new Set(p.pick))}>{p.label}</button>
            ))}
          </div>
        </div>
        <div className="result" aria-live="polite">
          {r ? (
            <>
              <p className="big"><Count value={r.median} digits={r.median % 1 ? 1 : 0} /> s</p>
              <p className="big-label">median time from heater on to alarm</p>
              <div className="race" aria-hidden="true">
                <span className="model" style={{ width: `${Math.max(1, Math.min(100, (r.median / 160) * 100))}%` }} />
                <span className="iss" style={{ width: `${(ISS_MEDIAN / 160) * 100}%` }} />
              </div>
              <p className="footnote">The gold bar is the ISS detector, at {ISS_MEDIAN} s in this comparison.</p>
              <dl>
                <div><dt>Tests detected</dt><dd>{r.detected} of 41</dd></div>
                <div><dt>Faster than the ISS detector</dt><dd>{r.faster} of 41</dd></div>
                <div><dt>False alarms per hour of clean air</dt><dd>{r.falsePerHour.toFixed(2)}</dd></div>
                <div><dt>Materials named correctly</dt><dd>{r.materials === null ? 'Not scored' : `${r.materials} of 38`}</dd></div>
              </dl>
              <p className="footnote caveat">Combinations were picked and scored on the same tests, so a winner here is promising rather than proven.</p>
            </>
          ) : (
            <p className="empty">Switch on at least one sensor to see how it performs.</p>
          )}
        </div>
      </div>
    </section>
  )
}
