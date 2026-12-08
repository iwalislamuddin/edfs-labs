// Model Room Equilibrium: tab, rentang parameter, query URL.
import { t } from '../../i18n'
export type Tab = 'resultan' | 'tuas' | 'katrol'
export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'resultan', label: t('Resultan Gaya', 'Force Resultant'), hint: t('sistem gaya bidang: resultan, poligon gaya, momen, gaya penyeimbang', 'plane force system: resultant, force polygon, moment, balancing force') },
  { id: 'tuas', label: t('Tuas & Momen', 'Levers & Moments'), hint: t('batang dengan tumpuan: momen, reaksi, keseimbangan', 'bar on a fulcrum: moment, reaction, equilibrium') },
  { id: 'katrol', label: t('Katrol', 'Pulleys'), hint: t('mesin Atwood dan takal (keuntungan mekanik)', 'Atwood machine and block and tackle (mechanical advantage)') },
]
export type Sys = 'atwood' | 'takal'

export interface Params {
  f1: number; a1: number; x1: number
  f2: number; a2: number; x2: number
  f3: number; a3: number; x3: number
  xa: number
  w1: number; p1: number; w2: number; p2: number
  xf: number; xe: number; wb: number; F: number
  m1: number; m2: number; mp: number
  n: number; W: number; eta: number
}
export interface Range { min: number; max: number; step: number }
const force = { min: 0, max: 100, step: 5 }
const ang = { min: -180, max: 180, step: 5 }
const pos = { min: 0, max: 10, step: 0.5 }
export const RANGES: Record<keyof Params, Range> = {
  f1: force, a1: ang, x1: pos, f2: force, a2: ang, x2: pos, f3: force, a3: ang, x3: pos,
  xa: { min: -2, max: 12, step: 0.5 },
  w1: { min: 0, max: 100, step: 5 }, p1: pos, w2: { min: 0, max: 100, step: 5 }, p2: pos,
  xf: { min: 0.5, max: 9.5, step: 0.25 }, xe: pos, wb: { min: 0, max: 30, step: 2 }, F: { min: 0, max: 200, step: 1 },
  m1: { min: 0.5, max: 10, step: 0.5 }, m2: { min: 0.5, max: 10, step: 0.5 }, mp: { min: 0, max: 5, step: 0.5 },
  n: { min: 1, max: 8, step: 1 }, W: { min: 10, max: 500, step: 10 }, eta: { min: 0.5, max: 1, step: 0.05 },
}
export const KEYS = Object.keys(RANGES) as (keyof Params)[]
export const BASE: Params = {
  f1: 40, a1: -90, x1: 2, f2: 30, a2: -60, x2: 5, f3: 20, a3: -120, x3: 8, xa: 0,
  w1: 60, p1: 1, w2: 30, p2: 8, xf: 4, xe: 9.5, wb: 0, F: 0,
  m1: 3, m2: 2, mp: 0, n: 4, W: 100, eta: 0.9,
}
export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of KEYS) o[k] = Math.min(RANGES[k].max, Math.max(RANGES[k].min, o[k]))
  o.n = Math.round(o.n)
  return o
}
export interface State { tab: Tab; sys: Sys; p: Params }
export function parseQuery(q: string): State {
  const sp = new URLSearchParams(q)
  const t = sp.get('tab')
  const tab: Tab = t === 'tuas' || t === 'katrol' ? t : 'resultan'
  const p = { ...BASE }
  for (const k of KEYS) {
    const v = Number(sp.get(k))
    if (sp.has(k) && Number.isFinite(v)) p[k] = v
  }
  return { tab, sys: sp.get('sys') === 'takal' ? 'takal' : 'atwood', p: clampParams(p) }
}
export function toQuery(s: State): string {
  const q = new URLSearchParams({ tab: s.tab, sys: s.sys })
  for (const k of KEYS) q.set(k, String(Math.round(s.p[k] * 1e4) / 1e4))
  return q.toString()
}
