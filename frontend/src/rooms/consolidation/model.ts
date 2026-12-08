// Model Room Consolidation: tab, rentang parameter, query URL.
import type { Soil } from './consol'
import { t } from '../../i18n'

export type Tab = 'isokron' | 'waktu' | 'elog'
export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'isokron', label: t('Isokron', 'Isochrones'), hint: t('distribusi tekanan pori u(z, t) selama konsolidasi', 'pore pressure distribution u(z, t) during consolidation') },
  { id: 'waktu', label: t('Penurunan–Waktu', 'Settlement–Time'), hint: t('U(t), penurunan S(t), t50 dan t90, metode akar waktu', 'U(t), settlement S(t), t50 and t90, square-root-of-time method') },
  { id: 'elog', label: 'e–log σ′', hint: t('kurva kompresi, OCR, penurunan akhir', 'compression curve, OCR, final settlement') },
]

export interface Params {
  H: number
  cv: number
  ganda: number // 1 = drainase ganda
  dq: number
  s0: number
  e0: number
  Cc: number
  ocr: number
  t: number
}
export const RANGES: Record<keyof Params, { min: number; max: number; step: number }> = {
  H: { min: 1, max: 20, step: 0.5 },
  cv: { min: 0.1, max: 20, step: 0.1 },
  ganda: { min: 0, max: 1, step: 1 },
  dq: { min: 10, max: 300, step: 10 },
  s0: { min: 20, max: 300, step: 10 },
  e0: { min: 0.5, max: 2.5, step: 0.05 },
  Cc: { min: 0.1, max: 1, step: 0.05 },
  ocr: { min: 1, max: 4, step: 0.25 },
  t: { min: 0, max: 30, step: 0.05 },
}
export const KEYS = Object.keys(RANGES) as (keyof Params)[]
export const BASE: Params = { H: 5, cv: 2, ganda: 1, dq: 100, s0: 100, e0: 1, Cc: 0.3, ocr: 1, t: 1 }

export const soilOf = (p: Params): Soil => ({ H: p.H, e0: p.e0, Cc: p.Cc, Cr: p.Cc / 6, s0: p.s0, ocr: p.ocr, dq: p.dq })

export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of KEYS) o[k] = Math.min(RANGES[k].max, Math.max(RANGES[k].min, o[k]))
  o.ganda = o.ganda >= 0.5 ? 1 : 0
  return o
}
export interface State {
  tab: Tab
  p: Params
}
export function parseQuery(q: string): State {
  const sp = new URLSearchParams(q)
  const tb = sp.get('tab')
  const tab: Tab = tb === 'waktu' || tb === 'elog' ? tb : 'isokron'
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
