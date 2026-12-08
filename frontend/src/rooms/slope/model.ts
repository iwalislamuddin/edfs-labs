// Model Room Slope: tab, rentang, query URL.
import { crestX, type Slope } from './slope'
import { t } from '../../i18n'

export type Tab = 'lingkaran' | 'kritis' | 'sensitivitas'
export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'lingkaran', label: t('Lingkaran & Irisan', 'Circle & Slices'), hint: t('atur pusat lingkaran gelincir, lihat irisan, FS Fellenius dan Bishop', 'set the slip-circle center, view slices, Fellenius and Bishop FS') },
  { id: 'kritis', label: t('Lingkaran Kritis', 'Critical Circle'), hint: t('peta FS di grid pusat lingkaran dan lingkaran dengan FS minimum', 'FS map over the circle-center grid and the circle with minimum FS') },
  { id: 'sensitivitas', label: t('Sensitivitas', 'Sensitivity'), hint: t('pengaruh tekanan pori dan gempa terhadap FS', 'effect of pore pressure and earthquake on FS') },
]
export interface Params {
  H: number
  beta: number
  c: number
  phi: number
  gam: number
  ru: number
  kh: number
  xc: number
  yc: number
  Df: number
}
export const RANGES: Record<keyof Params, { min: number; max: number; step: number }> = {
  H: { min: 3, max: 20, step: 0.5 },
  beta: { min: 15, max: 60, step: 1 },
  c: { min: 0, max: 60, step: 1 },
  phi: { min: 0, max: 40, step: 1 },
  gam: { min: 15, max: 22, step: 0.5 },
  ru: { min: 0, max: 0.5, step: 0.05 },
  kh: { min: 0, max: 0.3, step: 0.01 },
  xc: { min: -10, max: 40, step: 0.5 },
  yc: { min: 3, max: 50, step: 0.5 },
  Df: { min: 0, max: 15, step: 0.5 },
}
export const KEYS = Object.keys(RANGES) as (keyof Params)[]
export const BASE: Params = { H: 10, beta: 30, c: 15, phi: 22, gam: 18, ru: 0.2, kh: 0, xc: 8, yc: 18, Df: 2 }
export const slopeOf = (p: Params): Slope => ({ H: p.H, beta: p.beta, c: p.c, phi: p.phi, gam: p.gam, ru: p.ru, kh: p.kh })
export const xCrest = (p: Params) => crestX(slopeOf(p))

export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of KEYS) o[k] = Math.min(RANGES[k].max, Math.max(RANGES[k].min, o[k]))
  if (o.yc < o.H * 1.02) o.yc = Math.min(RANGES.yc.max, o.H * 1.02)
  return o
}
export interface State {
  tab: Tab
  p: Params
}
export function parseQuery(q: string): State {
  const sp = new URLSearchParams(q)
  const tb = sp.get('tab')
  const tab: Tab = tb === 'kritis' || tb === 'sensitivitas' ? tb : 'lingkaran'
  const p: Params = { ...BASE }
  for (const k of KEYS) {
    const v = Number(sp.get(k))
    if (sp.has(k) && Number.isFinite(v)) p[k] = v
  }
  return { tab, p: clampParams(p) }
}
export function toQuery(s: State): string {
  const q = new URLSearchParams({ tab: s.tab })
  for (const k of KEYS) q.set(k, String(Math.round(s.p[k] * 1e4) / 1e4))
  return q.toString()
}
