import { useEffect, useRef, useState } from 'react'
import type { Scene3D } from './scenes/base'

type Scenes = typeof import('./scenes')

interface Props<S extends Scene3D> {
  create: (scenes: Scenes, canvas: HTMLCanvasElement, overlay: HTMLElement) => S
  onReady: (scene: S) => void
  label: string
  className?: string
  id?: string
}

/** Loads a 3D scene when it nears the viewport, runs it only while visible, and wires drag and arrow keys. */
export function SceneHost<S extends Scene3D>({ create, onReady, label, className = '', id }: Props<S>) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')

  useEffect(() => {
    const el = canvas.current!
    let scene: S | null = null
    let raf = 0
    let last = 0
    let visible = false
    let started = false
    let gone = false
    let slow = 0

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick)
      // On 120 and 144 Hz screens draw every other refresh, which leaves the graphics chip room to breathe.
      const gap = t - last
      if (gap >= 0 && gap < 11) return
      const dt = Math.max(0, Math.min(0.05, gap / 1000))
      // Long gaps are background throttling, not a slow device.
      if (gap < 120) slow = gap > 21 ? slow + 1 : Math.max(0, slow - 0.5)
      if (slow > 24) {
        slow = 0
        scene!.lowerQuality()
      }
      last = t
      scene!.frame(dt)
    }
    const run = () => {
      cancelAnimationFrame(raf)
      if (!scene || !visible) return
      last = performance.now()
      raf = requestAnimationFrame(tick)
    }
    const start = async () => {
      started = true
      try {
        const scenes = await import('./scenes')
        if (gone) return
        scene = create(scenes, el, overlay.current!)
        size.observe(el)
        scene.resize(el.clientWidth, el.clientHeight)
        onReady(scene)
        setState('ready')
        run()
      } catch (e) {
        console.error(e)
        if (!gone) setState('failed')
      }
    }
    const size = new ResizeObserver(() => {
      if (el.clientWidth && el.clientHeight) scene?.resize(el.clientWidth, el.clientHeight)
    })
    const near = new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) void start() }, { rootMargin: '250px' })
    const seen = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting
      run()
    })
    near.observe(el)
    seen.observe(el)

    let held = false
    let px = 0
    let py = 0
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return
      held = true
      px = e.clientX
      py = e.clientY
      el.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (!held) return
      scene?.orbit.drag(e.clientX - px, e.pointerType === 'touch' ? 0 : e.clientY - py)
      px = e.clientX
      py = e.clientY
    }
    const up = () => { held = false }
    const key = (e: KeyboardEvent) => {
      const step = { ArrowLeft: [30, 0], ArrowRight: [-30, 0], ArrowUp: [0, 26], ArrowDown: [0, -26] }[e.key]
      if (!step || !scene) return
      e.preventDefault()
      scene.orbit.drag(step[0], step[1])
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('keydown', key)
    return () => {
      gone = true
      cancelAnimationFrame(raf)
      near.disconnect()
      seen.disconnect()
      size.disconnect()
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('keydown', key)
      scene?.dispose()
    }
    // Scenes are created once; later changes go through the scene's own setters.
  }, [])

  return (
    <div id={id} className={`scene ${state} ${className}`}>
      <canvas ref={canvas} tabIndex={0} role="img" aria-label={`${label} Drag or use the arrow keys to rotate.`} />
      <div ref={overlay} className="scene-overlay" aria-hidden="true" />
      {state === 'failed' && (
        <p className="scene-failed">The 3D view needs WebGL, which this browser has turned off. The figures and controls still work.</p>
      )}
    </div>
  )
}
