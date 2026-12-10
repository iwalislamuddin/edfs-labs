// Model Room Rigging: tab, rentang parameter, query URL.
import { t } from '../../i18n'
import type { Bridle, Spreader, V3 } from './rigging'

export type Tab = 'dua' | 'banyak' | 'spreader'
export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'dua', label: t('Sling 2 Kaki', '2-Leg Sling'), hint: t('gaya sling vs sudut, titik berat eksentris membuat beban miring', 'sling force vs angle, an off-centre centre of gravity tilts the load') },
  { id: 'banyak', label: t('Sling 3–4 Kaki', '3–4-Leg Sling'), hint: t('pembagian beban, statis tak tentu, sling kendur akibat selisih panjang', 'load sharing, static indeterminacy, slack legs from length mismatch') },
  { id: 'spreader', label: t('Spreader Beam', 'Spreader Beam'), hint: t('sling bawah vertikal, gaya tekan di balok, tekuk', 'vertical lower slings, compression in the beam, buckling') },
]

export interface Params {
  W: number; wll: number
  a: number; L1: number; L2: number; e: number; hg: number
  n: number; lx: number; ly: number; h: number; ex: number; ey: number; ea: number; d1: number
  a3: number; h3: number; e3: number; wb: number; inr: number
}
export interface Range { min: number; max: number; step: number }
export const RANGES: Record<keyof Params, Range> = {
  W: { min: 10, max: 500, step: 10 }, wll: { min: 10, max: 500, step: 5 },
  a: { min: 1, max: 8, step: 0.25 }, L1: { min: 1, max: 10, step: 0.05 }, L2: { min: 1, max: 10, step: 0.05 },
  e: { min: -2, max: 2, step: 0.05 }, hg: { min: 0, max: 3, step: 0.1 },
  n: { min: 3, max: 4, step: 1 }, lx: { min: 1, max: 8, step: 0.25 }, ly: { min: 1, max: 6, step: 0.25 }, h: { min: 1, max: 10, step: 0.25 },
  ex: { min: -1.5, max: 1.5, step: 0.05 }, ey: { min: -1, max: 1, step: 0.05 },
  ea: { min: 2000, max: 50000, step: 1000 }, d1: { min: -40, max: 40, step: 1 },
  a3: { min: 2, max: 12, step: 0.5 }, h3: { min: 0.5, max: 8, step: 0.25 }, e3: { min: -2, max: 2, step: 0.05 },
  wb: { min: 0, max: 30, step: 1 }, inr: { min: 100, max: 20000, step: 100 },
}
export const KEYS = Object.keys(RANGES) as (keyof Params)[]
export const BASE: Params = {
  W: 100, wll: 80,
  a: 4, L1: 4, L2: 4, e: 0, hg: 0.8,
  n: 4, lx: 4, ly: 2.5, h: 4, ex: 0, ey: 0, ea: 20000, d1: 0,
  a3: 6, h3: 3, e3: 0, wb: 5, inr: 2000,
}
export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of KEYS) o[k] = Math.min(RANGES[k].max, Math.max(RANGES[k].min, o[k]))
  o.n = Math.round(o.n)
  return o
}
export interface State { tab: Tab; p: Params }
export function parseQuery(q: string): State {
  const sp = new URLSearchParams(q)
  const tb = sp.get('tab')
  const tab: Tab = tb === 'banyak' || tb === 'spreader' ? tb : 'dua'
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
export const bridleOf = (p: Params): Bridle => ({ a: p.a, L1: p.L1, L2: p.L2, e: p.e, hg: p.hg, W: p.W })
/** Titik angkat tampak atas: 4 sudut persegi, atau 3 titik (dua di sisi −y, satu di tengah sisi +y). */
export const legPoints = (p: Params): V3[] =>
  p.n === 3
    ? [[-p.lx / 2, -p.ly / 2, 0], [p.lx / 2, -p.ly / 2, 0], [0, p.ly / 2, 0]]
    : [[-p.lx / 2, -p.ly / 2, 0], [p.lx / 2, -p.ly / 2, 0], [p.lx / 2, p.ly / 2, 0], [-p.lx / 2, p.ly / 2, 0]]
export const legsOf = (p: Params, d1 = p.d1) => ({
  pts: legPoints(p), hook: [p.ex, p.ey, p.h] as V3, W: p.W, ea: p.ea,
  short: legPoints(p).map((_, j) => (j === 0 ? d1 / 1000 : 0)),
})
export const spreaderOf = (p: Params, h = p.h3): Spreader => ({ W: p.W, Wb: p.wb, a: p.a3, h, e: p.e3 })
/** I (cm⁴) → m⁴ */
export const inertia = (p: Params) => p.inr * 1e-8
