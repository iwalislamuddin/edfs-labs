// Model Room Mohr–Coulomb: tab, tanah bawaan, rentang parameter, query URL.
import type { Params } from './soil'
import { t } from '../../i18n'

export type Tab = 'geser' | 'triaksial'
/** CD = terkonsolidasi–terdrainase (u = 0), CU = terkonsolidasi–tak terdrainase dengan ukur tekanan pori. */
export type Drain = 'cd' | 'cu'

export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'geser', label: t('Geser Langsung', 'Direct Shear'), hint: t('kotak geser: σn bertahap, τ–δ, puncak vs residu, regresi c dan φ', 'shear box: stepped σn, τ–δ, peak vs residual, c and φ regression') },
  { id: 'triaksial', label: t('Triaksial', 'Triaxial'), hint: t('σ3 tetap, σ1 naik sampai runtuh: lingkaran Mohr, selubung, drained/undrained', 'σ3 constant, σ1 raised to failure: Mohr circles, envelope, drained/undrained') },
]

export interface Soil {
  id: string
  label: string
  note: string
  p: Pick<Params, 'c' | 'phi' | 'phir' | 'dp' | 'af' | 'ef'>
  /** kondisi drainase bawaan untuk tab Triaksial */
  drain: Drain
}

export const SOILS: Soil[] = [
  {
    id: 'pasir-lepas',
    label: t('Pasir lepas', 'Loose sand'),
    note: t('c ≈ 0, tanpa puncak berarti (φr = φ), kontraktif bila tak terdrainase (A besar)', 'c ≈ 0, no significant peak (φr = φ), contractive when undrained (large A)'),
    p: { c: 0, phi: 30, phir: 30, dp: 6, af: 0.8, ef: 12 },
    drain: 'cd',
  },
  {
    id: 'pasir-padat',
    label: t('Pasir padat', 'Dense sand'),
    note: t('c ≈ 0, puncak jelas lalu turun ke φr (kritis), dilatan: A negatif saat runtuh', 'c ≈ 0, clear peak then drops to φr (critical), dilatant: negative A at failure'),
    p: { c: 0, phi: 40, phir: 32, dp: 3, af: -0.1, ef: 4 },
    drain: 'cd',
  },
  {
    id: 'lempung-nc',
    label: t('Lempung NC', 'NC clay'),
    note: t('terkonsolidasi normal: c′ kecil, φ′ ≈ 20–28°, tekanan pori naik besar saat geser tak terdrainase', 'normally consolidated: small c′, φ′ ≈ 20–28°, large pore pressure rise in undrained shear'),
    p: { c: 5, phi: 24, phir: 22, dp: 5, af: 0.9, ef: 8 },
    drain: 'cu',
  },
  {
    id: 'lempung-oc',
    label: t('Lempung OC', 'OC clay'),
    note: t('terkonsolidasi lebih: c′ lebih besar, puncak tajam, residu jauh lebih rendah, A kecil', 'overconsolidated: larger c′, sharp peak, much lower residual, small A'),
    p: { c: 25, phi: 22, phir: 14, dp: 3.5, af: 0.2, ef: 5 },
    drain: 'cu',
  },
]
export const soilById = (id: string) => SOILS.find((s) => s.id === id) ?? SOILS[0]

export interface Range {
  min: number
  max: number
  step: number
}
export const RANGES: Record<keyof Params, Range> = {
  c: { min: 0, max: 100, step: 1 },
  phi: { min: 10, max: 45, step: 0.5 },
  phir: { min: 5, max: 45, step: 0.5 },
  dp: { min: 1, max: 12, step: 0.5 },
  af: { min: -0.1, max: 1.5, step: 0.05 },
  ef: { min: 1, max: 20, step: 0.5 },
  n: { min: 3, max: 5, step: 1 },
  smax: { min: 100, max: 600, step: 25 },
  nz: { min: 0, max: 8, step: 0.5 },
  v: { min: 0.25, max: 4, step: 0.25 },
}

export const KEYS: (keyof Params)[] = ['c', 'phi', 'phir', 'dp', 'af', 'ef', 'n', 'smax', 'nz']

export const BASE: Params = { ...SOILS[3].p, n: 4, smax: 300, nz: 2, v: 1 }

export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of Object.keys(RANGES) as (keyof Params)[]) o[k] = Math.min(RANGES[k].max, Math.max(RANGES[k].min, o[k]))
  o.n = Math.round(o.n)
  o.phir = Math.min(o.phir, o.phi)
  return o
}

export interface State {
  tab: Tab
  soil: string
  drain: Drain
  p: Params
}

export function parseQuery(q: string): State {
  const sp = new URLSearchParams(q)
  const tab: Tab = sp.get('tab') === 'triaksial' ? 'triaksial' : 'geser'
  const rs = sp.get('soil')
  const soil = soilById(rs ?? 'lempung-oc')
  const drain: Drain = sp.has('drain') ? (sp.get('drain') === 'cd' ? 'cd' : 'cu') : soil.drain
  const p: Params = { ...BASE, ...soil.p }
  for (const k of KEYS) {
    const v = Number(sp.get(k))
    if (sp.has(k) && Number.isFinite(v)) p[k] = v
  }
  return { tab, soil: soil.id, drain, p: clampParams(p) }
}

export function toQuery(s: State): string {
  const q = new URLSearchParams({ tab: s.tab, soil: s.soil })
  if (s.tab === 'triaksial') q.set('drain', s.drain)
  for (const k of KEYS) q.set(k, String(Math.round(s.p[k] * 1e4) / 1e4))
  return q.toString()
}
