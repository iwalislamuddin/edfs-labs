// Model Room Dynamic Lifting: tab, rentang parameter, query URL.
import { t } from '../../i18n'
import type { Rope, Scn, Swing } from './lift'

export type Tab = 'angkat' | 'rem' | 'ayun'
export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'angkat', label: t('Angkat Mendadak', 'Sudden Lift'), hint: t('beban disentak dari tanah atau jatuh ke tali kendur (snatch load)', 'load snatched off the ground or dropped onto a slack rope (snatch load)') },
  { id: 'rem', label: t('Rem Mendadak', 'Sudden Braking'), hint: t('drum dihentikan saat beban turun atau naik', 'the drum is stopped while the load is lowering or hoisting') },
  { id: 'ayun', label: t('Ayunan Beban', 'Load Swing'), hint: t('beban berayun saat troli dipercepat dan direm', 'the load swings as the trolley accelerates and brakes') },
]

export interface Params {
  W: number; lr: number; ea: number; zeta: number; cap: number
  /** 0 = dari tanah, 1 = jatuh ke tali kendur */
  md: number
  v: number; ta: number; s0: number; h: number
  vb: number; tb: number
  /** 0 = sedang turun, 1 = sedang naik */
  dr: number
  l: number; ac: number; tac: number; tc: number; zs: number
}
export interface Range { min: number; max: number; step: number }
export const RANGES: Record<keyof Params, Range> = {
  W: { min: 10, max: 500, step: 10 }, lr: { min: 5, max: 60, step: 1 }, ea: { min: 5000, max: 60000, step: 1000 },
  zeta: { min: 0, max: 0.2, step: 0.01 }, cap: { min: 20, max: 1000, step: 10 },
  md: { min: 0, max: 1, step: 1 },
  v: { min: 0.05, max: 2, step: 0.05 }, ta: { min: 0, max: 3, step: 0.1 }, s0: { min: 0, max: 0.5, step: 0.01 }, h: { min: 0, max: 1, step: 0.01 },
  vb: { min: 0.05, max: 2, step: 0.05 }, tb: { min: 0, max: 3, step: 0.05 }, dr: { min: 0, max: 1, step: 1 },
  l: { min: 2, max: 40, step: 0.5 }, ac: { min: 0.05, max: 1.5, step: 0.05 }, tac: { min: 0.5, max: 14, step: 0.1 }, tc: { min: 0, max: 15, step: 0.5 }, zs: { min: 0, max: 0.05, step: 0.005 },
}
export const KEYS = Object.keys(RANGES) as (keyof Params)[]
export const BASE: Params = {
  W: 100, lr: 20, ea: 20000, zeta: 0.03, cap: 160,
  md: 0, v: 0.5, ta: 0, s0: 0.1, h: 0.1,
  vb: 0.5, tb: 0, dr: 0,
  l: 15, ac: 0.4, tac: 2, tc: 4, zs: 0.005,
}
export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of KEYS) o[k] = Math.min(RANGES[k].max, Math.max(RANGES[k].min, o[k]))
  o.md = Math.round(o.md)
  o.dr = Math.round(o.dr)
  return o
}
export interface State { tab: Tab; p: Params }
export function parseQuery(q: string): State {
  const sp = new URLSearchParams(q)
  const tb = sp.get('tab')
  const tab: Tab = tb === 'rem' || tb === 'ayun' ? tb : 'angkat'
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
export const ropeOf = (p: Params): Rope => ({ W: p.W, k: p.ea / p.lr, zeta: p.zeta })
export const scnOf = (tab: Tab, p: Params): Scn =>
  tab === 'rem'
    ? { kind: 'rem', v: p.vb, tb: p.tb, dir: p.dr === 1 ? 1 : -1 }
    : p.md === 1
      ? { kind: 'jatuh', h: p.h }
      : { kind: 'angkat', v: p.v, ta: p.ta, s0: p.s0 }
export const swingOf = (p: Params): Swing => ({ l: p.l, a: p.ac, ta: p.tac, tc: p.tc, zeta: p.zs })
