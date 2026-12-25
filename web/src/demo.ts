import { useEffect, useSyncExternalStore } from 'react'
import { music, saved } from './audio'

export const LENGTH = 30

export const VOICES = [
  { id: 'michael', name: 'Michael', accent: 'American' },
  { id: 'fenrir', name: 'Fenrir', accent: 'American' },
  { id: 'puck', name: 'Puck', accent: 'American' },
  { id: 'onyx', name: 'Onyx', accent: 'American, deep' },
  { id: 'george', name: 'George', accent: 'British' },
  { id: 'fable', name: 'Fable', accent: 'British' },
] as const
export type Voice = (typeof VOICES)[number]['id']

/** Every voice was recorded to this same timeline, so voices can be swapped mid-sentence. */
export const CUES = [
  { at: 0, view: 'smoke-view', text: 'On Earth, smoke rises to the alarm. In orbit, it stays where it started.' },
  { at: 5.4, view: 'replay-view', text: 'Here are eight sensors from a real NASA test in orbit. The model sounds its alarm three seconds after the heater starts.' },
  { at: 13.8, view: 'lead-view', text: 'The station’s detector takes about two minutes. With smoke sensors alone, the gap nearly closes.' },
  { at: 20.2, view: 'sensors-view', text: 'Just two sensors catch every test as fast as all eight.' },
  { at: 24.4, view: 'materials-view', text: 'Then the model names the material, correctly in 33 of 41 tests.' },
]

export const cueAt = (t: number) => CUES.filter((c) => t >= c.at).length - 1

interface State {
  open: boolean
  playing: boolean
  t: number
  voice: Voice
  /** The narration could not play; the demo continues with captions. */
  silent: boolean
}

const known = (v: string | null): v is Voice => VOICES.some((x) => x.id === v)

class Demo {
  private state: State = {
    open: false, playing: false, t: 0, silent: false,
    voice: ((v) => (known(v) ? v : 'michael'))(saved.get('voice')),
  }
  private audio: HTMLAudioElement | null = null
  private listeners = new Set<() => void>()
  private raf = 0
  private last = 0

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  get = () => this.state

  private set(next: Partial<State>) {
    this.state = { ...this.state, ...next }
    this.listeners.forEach((fn) => fn())
  }

  /** Point the narration at the current voice and position. */
  private load() {
    const { voice, t } = this.state
    const audio = (this.audio ??= new Audio())
    audio.src = `/audio/${voice}.mp3`
    audio.volume = 0.85
    audio.currentTime = t
    return audio
  }

  start() {
    this.set({ open: true, t: 0, silent: false })
    this.load()
    if (saved.get('music') !== 'off') void music.play(false)
    this.play()
  }

  play() {
    if (this.state.t >= LENGTH) this.seek(0)
    const audio = this.audio ?? this.load()
    this.set({ playing: true })
    music.duck(true)
    this.last = performance.now()
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.tick)
    audio.play().then(
      () => { if (!this.state.playing) audio.pause() },
      (e: Error) => { if (e.name !== 'AbortError') this.set({ silent: true }) },
    )
  }

  pause() {
    if (!this.state.playing) return
    cancelAnimationFrame(this.raf)
    this.audio?.pause()
    this.set({ playing: false })
    music.duck(false)
  }

  toggle() {
    if (this.state.playing) this.pause()
    else this.play()
  }

  seek(t: number) {
    if (this.audio) this.audio.currentTime = t
    this.set({ t })
  }

  close() {
    this.pause()
    this.set({ open: false, t: 0 })
  }

  setVoice(voice: Voice) {
    saved.set('voice', voice)
    this.set({ voice, silent: false })
    this.load()
    if (this.state.playing) this.play()
  }

  private tick = (now: number) => {
    const { silent, t } = this.state
    const step = (now - this.last) / 1000
    this.last = now
    // The narration is the clock. While it buffers, currentTime waits and so does the demo.
    const next = Math.min(LENGTH, silent || !this.audio ? t + step : this.audio.ended ? LENGTH : this.audio.currentTime)
    this.set({ t: next })
    if (next >= LENGTH) this.pause()
    else this.raf = requestAnimationFrame(this.tick)
  }
}

export const demo = new Demo()
export const useDemo = () => useSyncExternalStore(demo.subscribe, demo.get)

/**
 * Let the demo operate a control. `pick` returns the value the control should have at time t,
 * or null while the demo leaves it alone. A visitor's own change holds until the value next changes.
 */
export function useDemoValue<T extends string | number>(pick: (t: number) => T | null, apply: (v: T) => void) {
  const value = useSyncExternalStore(demo.subscribe, () => {
    const s = demo.get()
    return s.open ? pick(s.t) : null
  })
  useEffect(() => { if (value !== null) apply(value) }, [value])
}
