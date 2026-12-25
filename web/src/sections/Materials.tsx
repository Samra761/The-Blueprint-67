import { AnimatePresence } from 'motion/react'
import * as m from 'motion/react-m'
import { useRef, useState } from 'react'
import { MATERIALS, type Material, materialName, tests } from '../data/study'
import { useDemoValue } from '../demo'
import type { SampleScene } from '../scenes'
import { SceneHost } from '../SceneHost'

const ABOUT: Record<Material, string> = {
  'Cotton Lamp wick': 'Woven cellulose. It stands in for clothing, towels and paper on board.',
  Kapton: 'Amber polyimide film, wrapped around wiring and used in insulation blankets.',
  Pyrell: 'Flame-retardant polyurethane foam, used for padding and packing.',
  Silicone: 'Soft rubber, found in seals, gaskets and tubing.',
  Teflon: 'Slippery fluoropolymer, used to insulate wire.',
}

export function Materials({ onOpen }: { onOpen: (id: number) => void }) {
  const [pick, setPick] = useState<Material>('Kapton')
  const scene = useRef<SampleScene | null>(null)
  const mine = tests.filter((t) => t.material === pick)
  const right = mine.filter((t) => t.settled === pick)
  const missed = mine.filter((t) => t.settled !== pick)
  const count = (k: 'first' | 'settled') => tests.filter((t) => t[k] === t.material).length

  const choose = (v: Material) => {
    setPick(v)
    scene.current?.setMaterial(v)
  }

  useDemoValue<Material>((t) => (t < 24.4 ? null : t < 26.4 ? 'Kapton' : t < 28.2 ? 'Silicone' : 'Teflon'), choose)

  return (
    <section className="band" id="materials" aria-labelledby="materials-title">
      <header className="intro">
        <h2 id="materials-title">Naming the material takes longer</h2>
        <p>
          At the first alarm the model picks the right material in {count('first')} of 41 tests. Once smoke builds up,
          it gets {count('settled')} of 41.
        </p>
      </header>
      <div className="split materials" id="materials-view">
        <SceneHost
          className="sample-scene"
          label="A 3D model of the selected material."
          create={(s, canvas) => new s.SampleScene(canvas)}
          onReady={(s) => { scene.current = s; s.setMaterial(pick) }}
        />
        <div>
          <div className="material-tabs" role="group" aria-label="Material">
            {MATERIALS.map((x) => (
              <button key={x} type="button" aria-pressed={x === pick} onClick={() => choose(x)}>{materialName(x)}</button>
            ))}
          </div>
          <AnimatePresence mode="wait" initial={false}>
            <m.div
              key={pick} className="material-info"
              initial={{ opacity: 0, x: 14 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }}
              transition={{ duration: 0.18 }}
            >
              <p>{ABOUT[pick]}</p>
              <p className="score">{right.length} of {mine.length} tests named correctly</p>
              <ul className="calls">
                {[...right, ...missed].map((t) => (
                  <li key={t.id}>
                    <button
                      type="button" className={t.settled === pick ? 'right' : 'missed'} onClick={() => onOpen(t.id)}
                      aria-label={`Replay test ${t.id}, identified as ${materialName(t.settled)}`}
                    >{t.id}</button>
                  </li>
                ))}
              </ul>
              <p className="footnote">
                {missed.length > 0 && <>Missed: {missed.map((t) => `test ${t.id} was called ${materialName(t.settled).toLowerCase().replace('kapton', 'Kapton').replace('teflon', 'Teflon').replace('pyrell', 'Pyrell')}`).join(', ')}. </>}
                Select a test to replay it. The 3D shape is illustrative.
              </p>
            </m.div>
          </AnimatePresence>
        </div>
      </div>
    </section>
  )
}
