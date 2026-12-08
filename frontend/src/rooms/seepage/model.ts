// Model Room Seepage: tab, rentang, query URL.
import type { Weir } from './seep'
import { t } from '../../i18n'

export type Tab = 'jaring' | 'angkat'
export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'jaring', label: t('Jaring Aliran', 'Flow Net'), hint: t('garis ekipotensial dan garis aliran, debit rembesan', 'equipotential and flow lines, seepage discharge') },
  { id: 'angkat', label: t('Gaya Angkat & Piping', 'Uplift & Piping'), hint: t('tekanan angkat di dasar bendung, gradien keluar, faktor aman piping', 'uplift pressure under the weir, exit gradient, piping safety factor') },
]
export interface Params {
  Hu: number
  Hd: number
  b: number
  su: number
  sd: number
  T: number
  k: number // 10⁻⁵ m/det
  e: number
  nf: number
}
export const RANGES: Record<keyof Params, { min: number; max: number; step: number }> = {
  Hu: { min: 1, max: 8, step: 0.5 },
  Hd: { min: 0, max: 4, step: 0.5 },
  b: { min: 4, max: 16, step: 1 },
  su: { min: 0, max: 6, step: 0.5 },
  sd: { min: 0, max: 6, step: 0.5 },
  T: { min: 6, max: 16, step: 1 },
  k: { min: 0.1, max: 10, step: 0.1 },
  e: { min: 0.4, max: 1.1, step: 0.05 },
  nf: { min: 3, max: 8, step: 1 },
}
export const KEYS = Object.keys(RANGES) as (keyof Params)[]
export const BASE: Params = { Hu: 5, Hd: 1, b: 8, su: 2, sd: 0, T: 10, k: 2, e: 0.65, nf: 4 }
export const GS = 2.65

export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of KEYS) o[k] = Math.min(RANGES[k].max, Math.max(RANGES[k].min, o[k]))
  if (o.Hd > o.Hu - 0.5) o.Hd = Math.max(0, o.Hu - 0.5)
  const lim = o.T - 1.5
  if (o.su > lim) o.su = lim
  if (o.sd > lim) o.sd = lim
  return o
}
export const weirOf = (p: Params): Weir => ({ Hu: p.Hu, Hd: p.Hd, b: p.b, su: p.su, sd: p.sd, T: p.T })

export interface State {
  tab: Tab
  p: Params
}
export function parseQuery(q: string): State {
  const sp = new URLSearchParams(q)
  const tab: Tab = sp.get('tab') === 'angkat' ? 'angkat' : 'jaring'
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
