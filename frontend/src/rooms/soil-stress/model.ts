// Model Room Soil Stress: tab, profil bawaan, rentang parameter, query URL.
import { t } from '../../i18n'
import { DMAX, type Layer, type Load, type Profile } from './stress'

export type Tab = 'efektif' | 'boussinesq'
export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'efektif', label: t('Tegangan Efektif', 'Effective Stress'), hint: t('σv, u, σ′ pada tanah berlapis; muka air, kapiler, beban merata', 'σv, u, σ′ in layered soil; water table, capillary rise, surcharge') },
  { id: 'boussinesq', label: 'Boussinesq', hint: t('tegangan tambahan di bawah beban titik, lajur, persegi: bulb tekanan', 'additional stress under point, strip, and rectangular loads: pressure bulb') },
]
export const LOADS: { id: Load; label: string; hint: string }[] = [
  { id: 'titik', label: t('Titik', 'Point'), hint: t('beban terpusat Q', 'concentrated load Q') },
  { id: 'lajur', label: t('Lajur', 'Strip'), hint: t('beban merata lebar B, panjang tak hingga (regangan bidang)', 'uniform load of width B, infinite length (plane strain)') },
  { id: 'persegi', label: t('Persegi', 'Rectangle'), hint: t('beban merata B × L; penampang melalui sumbu', 'uniform load B × L; section through the axis') },
]

const L = (name: string, gam: number, gsat: number, color: string): Layer => ({ name, gam, gsat, color })
export interface Soil {
  id: string
  label: string
  note: string
  layers: [Layer, Layer, Layer]
}
export const SOILS: Soil[] = [
  {
    id: 'pasir-lempung',
    label: t('Pasir – lempung lunak – pasir', 'Sand – soft clay – sand'),
    note: t('pasir (γ 16,5 / γsat 19,5), lempung lunak (16 / 16,5), pasir padat (18 / 20,5)', 'sand (γ 16.5 / γsat 19.5), soft clay (16 / 16.5), dense sand (18 / 20.5)'),
    layers: [L(t('Pasir', 'Sand'), 16.5, 19.5, '#e3d3a1'), L(t('Lempung lunak', 'Soft clay'), 16, 16.5, '#b9a58a'), L(t('Pasir padat', 'Dense sand'), 18, 20.5, '#cdb87e')],
  },
  {
    id: 'timbunan',
    label: t('Timbunan di atas lempung', 'Fill over clay'),
    note: t('timbunan (17 / 18,5), lempung NC (15,5 / 16), lanau lempungan (17 / 18)', 'fill (17 / 18.5), NC clay (15.5 / 16), clayey silt (17 / 18)'),
    layers: [L(t('Timbunan', 'Fill'), 17, 18.5, '#d9c9a0'), L(t('Lempung NC', 'NC clay'), 15.5, 16, '#a89279'), L(t('Lanau lempungan', 'Clayey silt'), 17, 18, '#c2b296')],
  },
  {
    id: 'homogen',
    label: t('Pasir homogen', 'Homogeneous sand'),
    note: t('tiga lapis sama: γ 17 / γsat 20 — γ′ = γsat − γw ≈ 10,2', 'three identical layers: γ 17 / γsat 20 — γ′ = γsat − γw ≈ 10.2'),
    layers: [L(t('Pasir', 'Sand'), 17, 20, '#e3d3a1'), L(t('Pasir', 'Sand'), 17, 20, '#ddcc98'), L(t('Pasir', 'Sand'), 17, 20, '#d6c28d')],
  },
]
export const soilById = (id: string) => SOILS.find((s) => s.id === id) ?? SOILS[0]

export interface Params {
  h1: number
  h2: number
  zw: number
  hc: number
  q: number
  z: number
  Q: number
  qb: number
  B: number
  L: number
  zp: number
}
export interface Range {
  min: number
  max: number
  step: number
}
export const RANGES: Record<keyof Params, Range> = {
  h1: { min: 1, max: 8, step: 0.5 },
  h2: { min: 1, max: 8, step: 0.5 },
  zw: { min: 0, max: DMAX, step: 0.25 },
  hc: { min: 0, max: 4, step: 0.25 },
  q: { min: 0, max: 200, step: 10 },
  z: { min: 0.5, max: DMAX, step: 0.25 },
  Q: { min: 100, max: 5000, step: 100 },
  qb: { min: 50, max: 500, step: 10 },
  B: { min: 1, max: 10, step: 0.5 },
  L: { min: 1, max: 20, step: 0.5 },
  zp: { min: 0.5, max: 12, step: 0.25 },
}
export const KEYS = Object.keys(RANGES) as (keyof Params)[]
export const BASE: Params = { h1: 4, h2: 5, zw: 2, hc: 0, q: 0, z: 8, Q: 1000, qb: 200, B: 4, L: 8, zp: 4 }

export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of KEYS) o[k] = Math.min(RANGES[k].max, Math.max(RANGES[k].min, o[k]))
  if (o.h1 + o.h2 > DMAX - 1) o.h2 = DMAX - 1 - o.h1
  return o
}
export const profileOf = (soil: string, p: Params): Profile => ({ layers: soilById(soil).layers, h1: p.h1, h2: p.h2, zw: p.zw, hc: p.hc, q: p.q })

export interface State {
  tab: Tab
  soil: string
  ld: Load
  p: Params
}
export function parseQuery(q: string): State {
  const sp = new URLSearchParams(q)
  const tab: Tab = sp.get('tab') === 'boussinesq' ? 'boussinesq' : 'efektif'
  const ld: Load = sp.get('ld') === 'titik' ? 'titik' : sp.get('ld') === 'persegi' ? 'persegi' : 'lajur'
  const p: Params = { ...BASE }
  for (const k of KEYS) {
    const v = Number(sp.get(k))
    if (sp.has(k) && Number.isFinite(v)) p[k] = v
  }
  return { tab, soil: soilById(sp.get('soil') ?? '').id, ld, p: clampParams(p) }
}
export function toQuery(s: State): string {
  const q = new URLSearchParams({ tab: s.tab, soil: s.soil, ld: s.ld })
  for (const k of KEYS) q.set(k, String(Math.round(s.p[k] * 1e4) / 1e4))
  return q.toString()
}
