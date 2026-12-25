import { useSyncExternalStore } from 'react'

const LEVEL = 0.32
const DUCKED = 0.1
/** The file wraps half a second of the loop at both ends, so these points join without a gap. */
const LOOP = { start: 0.5, end: 48.5 }

export const saved = {
  get(key: string) {
    try { return localStorage.getItem(key) } catch { return null }
  },
  set(key: string, value: string) {
    try { localStorage.setItem(key, value) } catch { /* private browsing */ }
  },
}

/** Background music. Browsers allow sound only after the visitor interacts, so it never starts by itself. */
class Music {
  on = false
  private context: AudioContext | null = null
  private gain: GainNode | null = null
  private ducked = false
  private listeners = new Set<() => void>()

  subscribe = (fn: () => void) => {
    this.listeners.add(fn)
    return () => { this.listeners.delete(fn) }
  }
  isOn = () => this.on

  private change(on: boolean) {
    this.on = on
    this.listeners.forEach((fn) => fn())
  }

  async play(remember = true) {
    if (remember) saved.set('music', 'on')
    if (this.on) return
    this.change(true)
    try {
      if (!this.context) {
        const context = new AudioContext()
        this.context = context
        this.gain = context.createGain()
        this.gain.gain.value = 0
        this.gain.connect(context.destination)
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) void context.suspend()
          else if (this.on) void context.resume()
        })
        const response = await fetch('/audio/music.mp3')
        if (!response.ok) throw new Error(`Music returned ${response.status}`)
        const source = context.createBufferSource()
        source.buffer = await context.decodeAudioData(await response.arrayBuffer())
        source.loop = true
        source.loopStart = LOOP.start
        source.loopEnd = LOOP.end
        source.connect(this.gain)
        source.start(0, LOOP.start)
      }
      if (this.on) {
        await this.context.resume()
        this.fade(1.6)
      }
    } catch (e) {
      console.error(e)
      void this.context?.close()
      this.context = null
      this.change(false)
    }
  }

  stop() {
    saved.set('music', 'off')
    this.change(false)
    this.fade(0.5)
    setTimeout(() => { if (!this.on) void this.context?.suspend() }, 700)
  }

  /** Lower the music while the narration speaks. */
  duck(ducked: boolean) {
    if (ducked === this.ducked) return
    this.ducked = ducked
    this.fade(0.7)
  }

  private fade(seconds: number) {
    if (!this.context || !this.gain) return
    const now = this.context.currentTime
    const p = this.gain.gain
    p.cancelScheduledValues(now)
    p.setValueAtTime(p.value, now)
    p.linearRampToValueAtTime(this.on ? (this.ducked ? DUCKED : LEVEL) : 0, now + seconds)
  }
}

export const music = new Music()
export const useMusic = () => useSyncExternalStore(music.subscribe, music.isOn)
