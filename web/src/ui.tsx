import { animate } from 'motion/react'
import { useEffect, useRef } from 'react'
import { reducedMotion } from './motion'

interface SegmentedProps<T extends string | number> {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
}

export function Segmented<T extends string | number>({ label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** Number that counts to its new value when it changes. */
export function Count({ value, digits = 0 }: { value: number; digits?: number }) {
  const el = useRef<HTMLSpanElement>(null)
  const from = useRef(value)
  useEffect(() => {
    const show = (v: number) => { if (el.current) el.current.textContent = v.toFixed(digits) }
    if (reducedMotion() || from.current === value) {
      from.current = value
      return show(value)
    }
    const run = animate(from.current, value, {
      duration: 0.55, ease: [0.2, 0.8, 0.2, 1],
      onUpdate: (v) => { from.current = v; show(v) },
    })
    return () => run.stop()
  }, [value, digits])
  return <span ref={el}>{value.toFixed(digits)}</span>
}
