import raw from './study.json'

export type Channel = 'plume_t' | 'iss_obs' | 'iss_sct' | 'sts' | 'ion_a' | 'ion_b' | 'ptrak' | 'dtb'
export type Material = 'Cotton Lamp wick' | 'Kapton' | 'Pyrell' | 'Silicone' | 'Teflon'

export interface Test {
  id: number
  material: Material
  aged: boolean
  /** Seconds after the heater switched on. */
  heaterOff: number
  end: number
  model: number
  iss: number
  smoke: number
  trigger: Channel
  falseAlarms: number
  cleanSecs: number
  issFalseAlarms: number
  first: Material
  settled: Material
}

export interface Telemetry {
  t0: number
  base: Record<Channel, number>
  series: Record<Channel, (number | null)[]>
}

/** detected, median s, p90 s, false alarms per clean hour, tests faster than ISS, materials correct of 38 */
type SubsetRow = [number, number, number, number, number, number | null]

const study = raw as unknown as {
  span: Record<Channel, number>
  tests: Test[]
  subsets: Record<string, SubsetRow>
}

export const { tests, span } = study

export const CHANNELS: { id: Channel; name: string; short: string; unit: string }[] = [
  { id: 'plume_t', name: 'Plume temperature', short: 'Thermocouple above the sample', unit: '°C' },
  { id: 'iss_obs', name: 'ISS obscuration', short: 'Light blocked by smoke', unit: 'V' },
  { id: 'iss_sct', name: 'ISS scatter', short: 'Light scattered by smoke', unit: 'V' },
  { id: 'sts', name: 'Shuttle detector', short: 'STS smoke detector', unit: 'V' },
  { id: 'ion_a', name: 'Ionisation A', short: 'Ion chamber', unit: 'V' },
  { id: 'ion_b', name: 'Ionisation B', short: 'Ion chamber', unit: 'V' },
  { id: 'ptrak', name: 'P-Trak', short: 'Ultrafine particle count', unit: '/cm³' },
  { id: 'dtb', name: 'DustTrak', short: 'Aerosol mass', unit: 'mg/m³' },
]

export const MATERIALS: Material[] = ['Cotton Lamp wick', 'Kapton', 'Pyrell', 'Silicone', 'Teflon']

export const materialName = (m: Material) => (m === 'Cotton Lamp wick' ? 'Cotton lamp wick' : m)

export const median = (v: number[]) => {
  const s = [...v].sort((a, b) => a - b)
  const i = s.length >> 1
  return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2
}

export function subset(channels: Set<Channel>) {
  const key = CHANNELS.reduce((k, c, i) => (channels.has(c.id) ? k | (1 << i) : k), 0)
  const row = study.subsets[key]
  if (!row) return null
  const [detected, medianS, p90, falsePerHour, faster, materials] = row
  return { detected, median: medianS, p90, falsePerHour, faster, materials }
}

const cache = new Map<number, Promise<Telemetry>>()

export function loadTelemetry(id: number): Promise<Telemetry> {
  let p = cache.get(id)
  if (!p) {
    p = fetch(`/data/${id}.json`).then((r) => {
      if (!r.ok) throw new Error(`Test ${id} returned ${r.status}`)
      return r.json() as Promise<Telemetry>
    })
    p.catch(() => cache.delete(id))
    cache.set(id, p)
  }
  return p
}
