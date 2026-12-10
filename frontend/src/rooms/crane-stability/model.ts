// Model Room Crane Stability: tab, rentang parameter, query URL.
import { t } from '../../i18n'
import type { Mobile, Tower } from './crane'

export type Tab = 'mobile' | 'tower' | 'outrigger'
export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'mobile', label: t('Mobile Crane', 'Mobile Crane'), hint: t('momen guling vs momen penahan, kurva kapasitas–radius, tanah miring', 'overturning vs stabilising moment, capacity–radius curve, sloping ground') },
  { id: 'tower', label: t('Tower Crane', 'Tower Crane'), hint: t('kontra-berat, momen di fondasi, tekanan tanah, angin', 'counterweight, foundation moment, soil pressure, wind') },
  { id: 'outrigger', label: t('Tekanan Outrigger', 'Outrigger Pressure'), hint: t('reaksi empat outrigger saat boom berputar, tekanan tanah di bawah pelat', 'four outrigger reactions as the boom slews, ground pressure under the pads') },
]

export interface Params {
  W: number; L: number; phi: number; sx: number; Wc: number; Wcw: number; tilt: number
  sy: number; psi: number; pad: number; qa: number
  tw: number; tr: number; lj: number; lc: number; tcw: number; th: number; tb: number; wind: number
}
export interface Range { min: number; max: number; step: number }
export const RANGES: Record<keyof Params, Range> = {
  W: { min: 0, max: 400, step: 5 }, L: { min: 10, max: 40, step: 1 }, phi: { min: 15, max: 80, step: 1 },
  sx: { min: 4, max: 9, step: 0.25 }, Wc: { min: 150, max: 800, step: 10 }, Wcw: { min: 0, max: 400, step: 10 }, tilt: { min: 0, max: 5, step: 0.1 },
  sy: { min: 3, max: 9, step: 0.25 }, psi: { min: 0, max: 360, step: 5 }, pad: { min: 0.4, max: 2, step: 0.1 }, qa: { min: 50, max: 500, step: 10 },
  tw: { min: 0, max: 120, step: 2 }, tr: { min: 3, max: 70, step: 1 }, lj: { min: 30, max: 70, step: 1 }, lc: { min: 10, max: 20, step: 0.5 },
  tcw: { min: 40, max: 320, step: 5 }, th: { min: 20, max: 80, step: 1 }, tb: { min: 4, max: 10, step: 0.25 }, wind: { min: -80, max: 80, step: 2 },
}
export const KEYS = Object.keys(RANGES) as (keyof Params)[]
export const BASE: Params = {
  W: 60, L: 25, phi: 55, sx: 7, Wc: 350, Wcw: 150, tilt: 0,
  sy: 6.5, psi: 45, pad: 1.2, qa: 200,
  tw: 40, tr: 30, lj: 50, lc: 15, tcw: 160, th: 40, tb: 6, wind: 0,
}
export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of KEYS) o[k] = Math.min(RANGES[k].max, Math.max(RANGES[k].min, o[k]))
  o.tr = Math.min(o.tr, o.lj) // troli tidak melewati ujung jib
  return o
}
export interface State { tab: Tab; p: Params }
export function parseQuery(q: string): State {
  const sp = new URLSearchParams(q)
  const tb = sp.get('tab')
  const tab: Tab = tb === 'tower' || tb === 'outrigger' ? tb : 'mobile'
  const p = { ...BASE }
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

// ---------- jembatan ke fisika ----------
export const mobileOf = (p: Params, phi = p.phi): Mobile => ({ W: p.W, L: p.L, phi, b: p.sx, Wc: p.Wc, Wcw: p.Wcw, tilt: p.tilt })
/** Tampak atas: crane di tanah datar (kemiringan hanya di tab Mobile Crane). */
export const mobileFlat = (p: Params): Mobile => ({ ...mobileOf(p), tilt: 0 })
export const towerOf = (p: Params): Tower => ({ W: p.tw, r: p.tr, Lj: p.lj, Lc: p.lc, Wcw: p.tcw, H: p.th, B: p.tb, wind: p.wind })
