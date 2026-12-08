// Model Room Open Channel: setup, parameter, rentang slider, turunan, query URL.
import type { Kind, Sec } from './chan'
import { t } from '../../i18n'

export type Setup = 'seragam' | 'energi' | 'loncat'

export interface Params {
  sh: Kind
  /** lebar dasar (m), kemiringan tebing (H:V), diameter (m) */
  b: number
  m: number
  D: number
  /** debit (m³/s), Manning n, kemiringan dasar (‰) */
  Q: number
  n: number
  S: number
  // --- Energi spesifik & ambang ---
  /** kedalaman hulu (m), tinggi ambang (m), 1 = aliran super (cabang bawah) */
  y1: number
  dz: number
  sup: number
  // --- Loncatan ---
  /** kedalaman super di kaki (m) dan kedalaman hilir/tailwater (m) */
  yg: number
  yt: number
}

export const SETUPS: { id: Setup; label: string; hint: string }[] = [
  { id: 'seragam', label: t('Aliran Seragam', 'Uniform Flow'), hint: t('Manning: kedalaman normal, kedalaman kritis, Froude, kurva Q–y', 'Manning: normal depth, critical depth, Froude number, Q–y curve') },
  { id: 'energi', label: t('Energi Spesifik', 'Specific Energy'), hint: t('E(y), kedalaman alternatif, ambang dan pencekikan', 'E(y), alternate depths, sill and choking') },
  { id: 'loncat', label: t('Loncatan Hidrolis', 'Hydraulic Jump'), hint: t('Fungsi momentum, kedalaman konjugasi, kehilangan energi, tailwater', 'Momentum function, conjugate depth, energy loss, tailwater') },
]

export const SHAPES: { id: Kind; label: string; title: string }[] = [
  { id: 'persegi', label: t('Persegi', 'Rectangular'), title: t('penampang persegi panjang', 'rectangular section') },
  { id: 'trapesium', label: t('Trapesium', 'Trapezoidal'), title: t('penampang trapesium', 'trapezoidal section') },
  { id: 'segitiga', label: t('Segitiga', 'Triangular'), title: t('penampang segitiga (V)', 'triangular (V) section') },
  { id: 'lingkaran', label: t('Lingkaran', 'Circular'), title: t('gorong-gorong bulat berpermukaan bebas', 'circular culvert with free surface') },
]

export const MATERIALS: { label: string; n: number }[] = [
  { label: t('Beton halus', 'Smooth concrete'), n: 0.012 },
  { label: t('Beton biasa', 'Ordinary concrete'), n: 0.015 },
  { label: t('Pasangan batu', 'Masonry'), n: 0.025 },
  { label: t('Tanah lurus', 'Straight earth'), n: 0.022 },
  { label: t('Sungai berumput', 'Grassy river'), n: 0.035 },
  { label: t('Sungai berbatu', 'Rocky river'), n: 0.05 },
]

export const DEFAULTS: Params = {
  sh: 'trapesium',
  b: 4,
  m: 1.5,
  D: 2,
  Q: 12,
  n: 0.015,
  S: 1,
  y1: 1.6,
  dz: 0.25,
  sup: 0,
  yg: 0.4,
  yt: 1.6,
}

export interface Range {
  min: number
  max: number
  step: number
}
type Num = { [K in keyof Params]: Params[K] extends number ? K : never }[keyof Params]

export const RANGES: Record<Num, Range> = {
  b: { min: 0.5, max: 15, step: 0.1 },
  m: { min: 0.25, max: 4, step: 0.05 },
  D: { min: 0.5, max: 4, step: 0.05 },
  Q: { min: 0.1, max: 80, step: 0.1 },
  n: { min: 0.008, max: 0.08, step: 0.001 },
  S: { min: 0.05, max: 50, step: 0.05 },
  y1: { min: 0.05, max: 5, step: 0.01 },
  dz: { min: 0, max: 2, step: 0.01 },
  sup: { min: 0, max: 1, step: 1 },
  yg: { min: 0.05, max: 3, step: 0.01 },
  yt: { min: 0.05, max: 6, step: 0.01 },
}

export const KEYS: Record<Setup, (keyof Params)[]> = {
  seragam: ['sh', 'b', 'm', 'D', 'Q', 'n', 'S'],
  energi: ['sh', 'b', 'm', 'D', 'Q', 'y1', 'dz', 'sup'],
  loncat: ['sh', 'b', 'm', 'D', 'Q', 'yg', 'yt'],
}

const clamp = (v: number, r: Range) => Math.min(r.max, Math.max(r.min, v))

export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of Object.keys(RANGES) as Num[]) o[k] = clamp(o[k], RANGES[k])
  if (o.sh === 'segitiga') o.b = 0
  else if (o.b < RANGES.b.min) o.b = RANGES.b.min
  if (o.sh === 'lingkaran') {
    o.y1 = Math.min(o.y1, 0.98 * o.D)
    o.yg = Math.min(o.yg, 0.98 * o.D)
    o.yt = Math.min(o.yt, 0.98 * o.D)
  }
  return o
}

export function secOf(p: Params): Sec {
  return { kind: p.sh, b: p.sh === 'segitiga' ? 0 : p.b, m: p.m, D: p.D }
}

/** Nilai bawaan saat berganti bentuk. */
export function shapeDefaults(sh: Kind, old: Params): Params {
  switch (sh) {
    case 'persegi':
      return { ...old, sh, b: 5, Q: 12 }
    case 'trapesium':
      return { ...old, sh, b: 4, m: 1.5, Q: 12 }
    case 'segitiga':
      return { ...old, sh, b: 0, m: 2, Q: 3 }
    default:
      return { ...old, sh, D: 2, Q: 3 }
  }
}

export function parseQuery(q: string): { setup: Setup; params: Params } {
  const sp = new URLSearchParams(q)
  const rs = sp.get('setup') as Setup | null
  const setup: Setup = rs && SETUPS.some((x) => x.id === rs) ? rs : 'seragam'
  let p: Params = { ...DEFAULTS }
  const sh = sp.get('sh') as Kind | null
  if (sh && SHAPES.some((x) => x.id === sh)) p = shapeDefaults(sh, p)
  for (const key of KEYS[setup]) {
    if (key === 'sh' || !sp.has(key)) continue
    const v = Number(sp.get(key))
    if (Number.isFinite(v)) (p as unknown as Record<string, number>)[key] = v
  }
  return { setup, params: clampParams(p) }
}

export function toQuery(setup: Setup, p: Params): string {
  const sp = new URLSearchParams({ setup })
  for (const key of KEYS[setup]) {
    const v = p[key]
    sp.set(key, typeof v === 'number' ? String(Math.round(v * 1e4) / 1e4) : v)
  }
  return sp.toString()
}
