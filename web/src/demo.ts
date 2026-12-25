import { useSyncExternalStore } from 'react'
import { music, saved } from './audio'
import type { Stage } from './scenes/StageScene'

export const LENGTH = 45

export const VOICES = [
  { id: 'michael', name: 'Michael', accent: 'American' },
  { id: 'fenrir', name: 'Fenrir', accent: 'American' },
  { id: 'puck', name: 'Puck', accent: 'American' },
  { id: 'onyx', name: 'Onyx', accent: 'American, deep' },
  { id: 'george', name: 'George', accent: 'British' },
  { id: 'fable', name: 'Fable', accent: 'British' },
] as const
export type Voice = (typeof VOICES)[number]['id']

/** Every voice was recorded to this same timeline, so voices can be swapped at any point. */
export const LINES = [
  { at: 0.8, text: 'On Earth, smoke rises.' },
  { at: 2.9, text: 'That is how a smoke alarm finds a fire.' },
  { at: 6, text: 'Take gravity away, and nothing rises.' },
  { at: 9.3, text: 'The smoke hangs where it started, and the alarm stays quiet.' },
  { at: 13.7, text: 'That is a problem on a space station, where you cannot just step outside.' },
  { at: 18.4, text: 'So we took real smoke tests that NASA ran in orbit,' },
  { at: 22.1, text: 'and taught a computer to watch eight sensors at once.' },
  { at: 25.7, text: 'With a sensor close to the heat, it noticed in 3 seconds.' },
  { at: 29.8, text: 'The station’s own detector took more than 2 minutes.' },
  { at: 33.8, text: 'Then it works out what is overheating, and gets it right about 8 times in 10.' },
  { at: 39.4, text: '' },
]
export const lineAt = (t: number) => LINES.filter((l) => t >= l.at).length - 1

/** What the scene shows at each moment of the film. */
export function stageAt(t: number): Partial<Stage> {
  const on = (from: number, to = LENGTH + 1) => (t >= from && t < to ? 1 : 0)
  return {
    gravity: on(0, 6.5),
    space: on(6.9),
    flame: on(0, 18.4) || (t < 39.2 ? 0.3 : 1),
    smoke: 1,
    detector: on(0, 33.8),
    alarm: on(3.3, 6.2) || on(32.3, 33.8),
    sensors: on(21.9, 33.6),
    noticed: on(27.7, 33.6),
    zoom: t < 6.5 ? 1 : t < 13.6 ? 0.86 : t < 18.3 ? 0.66 : t < 25.6 ? 0.92 : t < 33.7 ? 0.86 : t < 39.2 ? 1.02 : 0.74,
    x: 0,
    // The two clocks sit above the scene on phones, so it moves down to make room.
    y: t < 6.5 ? 0.09 : t >= 25.6 && t < 33.7 && innerWidth < 720 ? 0.02 : t < 33.7 ? 0.13 : t < 39.2 ? 0.15 : 0.27,
  }
}

interface State {
  open: boolean
  playing: boolean
  t: number
  voice: Voice
  /** The narration could not play; the film continues with captions. */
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
    audio.src = `/audio/film/${voice}.mp3`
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
    const step = Math.max(0, (now - this.last) / 1000)
    this.last = now
    // The narration is the clock. While it buffers, currentTime waits and so does the film.
    const next = Math.min(LENGTH, silent || !this.audio ? t + step : this.audio.ended ? LENGTH : this.audio.currentTime)
    this.set({ t: next })
    if (next >= LENGTH) this.pause()
    else this.raf = requestAnimationFrame(this.tick)
  }
}

export const demo = new Demo()
export const useDemo = () => useSyncExternalStore(demo.subscribe, demo.get)
export const useDemoOpen = () => useSyncExternalStore(demo.subscribe, () => demo.get().open)
