import { useEffect, useRef } from 'react'
import { reducedMotion } from './motion'

interface Letter {
  el: HTMLElement
  /** Resting centre, relative to the title. */
  cx: number
  cy: number
  x: number
  y: number
  r: number
  vx: number
  vy: number
  vr: number
  seed: number
}

/** A headline that obeys gravity: letters sit still on Earth, and drift and can be pushed around without it. */
export function FloatingTitle({ text, gravity }: { text: string; gravity: boolean }) {
  const title = useRef<HTMLHeadingElement>(null)
  const heavy = useRef(gravity)
  heavy.current = gravity

  useEffect(() => {
    if (reducedMotion()) return
    const root = title.current!
    const letters: Letter[] = [...root.querySelectorAll<HTMLElement>('[data-l]')].map((el, i) => ({
      el, cx: 0, cy: 0, x: 0, y: 0, r: 0, vx: 0, vy: 0, vr: 0, seed: i * 2.399,
    }))
    let scale = 1
    const measure = () => {
      scale = parseFloat(getComputedStyle(root).fontSize) / 92
      for (const l of letters) {
        l.cx = l.el.offsetLeft + l.el.offsetWidth / 2
        l.cy = l.el.offsetTop + l.el.offsetHeight / 2
      }
    }
    measure()
    void document.fonts.ready.then(measure)
    const resize = new ResizeObserver(measure)
    resize.observe(root)

    const pointer = { x: -9999, y: -9999, vx: 0, vy: 0 }
    const move = (e: PointerEvent) => {
      const b = root.getBoundingClientRect()
      const x = e.clientX - b.left
      const y = e.clientY - b.top
      if (pointer.x > -9000) {
        pointer.vx = x - pointer.x
        pointer.vy = y - pointer.y
      }
      pointer.x = x
      pointer.y = y
    }
    addEventListener('pointermove', move, { passive: true })

    let raf = 0
    let last = 0
    let float = 0
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      // Frame timestamps can run slightly backwards after a pause; time in here never does.
      const dt = Math.max(0, Math.min(0.033, (now - last) / 1000))
      last = now
      const t = now / 1000
      const down = heavy.current
      float += ((down ? 0 : 1) - float) * (1 - Math.exp(-dt * (down ? 12 : 0.9)))
      const reach = Math.max(80, root.offsetWidth * 0.16)
      for (const l of letters) {
        // Slow wandering targets that stay close enough for the line to read.
        const tx = Math.sin(t * 0.43 + l.seed) * 4 * scale * float
        const ty = (Math.sin(t * 0.52 + l.seed * 1.7) * 9 - 3) * scale * float
        const tr = Math.sin(t * 0.36 + l.seed * 2.3) * 6 * float
        const k = down ? 130 : 5
        const damp = down ? 11 : 1.5
        if (!down) {
          const dx = l.cx + l.x - pointer.x
          const dy = l.cy + l.y - pointer.y
          const d = Math.hypot(dx, dy)
          if (d < reach) {
            const push = (1 - d / reach) ** 2
            l.vx += (dx / (d + 1)) * push * 1500 * dt + pointer.vx * push * 9
            l.vy += (dy / (d + 1)) * push * 1500 * dt + pointer.vy * push * 9
            l.vr += (pointer.vx - pointer.vy) * push * 5
          }
        }
        l.vx += (-k * (l.x - tx) - damp * l.vx) * dt
        l.vy += (-k * (l.y - ty) - damp * l.vy) * dt
        l.vr += (-k * (l.r - tr) - damp * l.vr) * dt
        l.x += l.vx * dt
        l.y += l.vy * dt
        l.r += l.vr * dt
        if (!(Math.hypot(l.x, l.y) < 1200)) l.x = l.y = l.r = l.vx = l.vy = l.vr = 0
        l.el.style.transform = `translate3d(${l.x.toFixed(2)}px, ${l.y.toFixed(2)}px, 0) rotate(${l.r.toFixed(2)}deg)`
      }
      pointer.vx *= 0.8
      pointer.vy *= 0.8
    }
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(raf)
      if (!e.isIntersecting) return
      last = performance.now()
      raf = requestAnimationFrame(tick)
    })
    seen.observe(root)
    return () => {
      cancelAnimationFrame(raf)
      seen.disconnect()
      resize.disconnect()
      removeEventListener('pointermove', move)
    }
  }, [text])

  return (
    <h1 ref={title} aria-label={text}>
      {text.split(' ').map((word, w) => (
        <span className="word" key={w} aria-hidden="true">
          {[...word].map((c, i) => <span data-l key={i}>{c}</span>)}
        </span>
      ))}
    </h1>
  )
}
