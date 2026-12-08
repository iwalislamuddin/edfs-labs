// Model Room Pipe Flow: setup, parameter, rentang slider, turunan, query URL.
import { area, type Pipe, type ResSys, type Venturi } from './pipe'
import { t } from '../../i18n'

export type Setup = 'reservoir' | 'venturi' | 'paralel'

export interface Params {
  // --- Reservoir – pipa ---
  /** selisih muka reservoir dan ujung keluar (m) */
  H: number
  /** elevasi pipa masuk dan puncak pipa (m dari ujung keluar), posisi puncak (× L) */
  zi: number
  zh: number
  xh: number
  /** panjang (m), diameter (mm), kekasaran (mm) */
  L: number
  D: number
  e: number
  /** koefisien masuk dan katup */
  kin: number
  kv: number
  /** viskositas kinematik ×10⁻⁶ m²/s */
  nu: number
  // --- Venturi ---
  /** debit (L/s), diameter pipa dan leher (mm), Cd, tinggi piezometrik di hulu (m) */
  vQ: number
  vD1: number
  vD2: number
  vCd: number
  vh: number
  // --- Paralel ---
  /** debit total (L/s); pipa 1 dan 2: diameter (mm), panjang (m); katup pipa 2 */
  qT: number
  d1: number
  l1: number
  d2: number
  l2: number
  k2: number
}

export const SETUPS: { id: Setup; label: string; hint: string }[] = [
  { id: 'reservoir', label: t('Reservoir–Pipa', 'Reservoir–Pipe'), hint: t('Bernoulli + Darcy–Weisbach, garis energi (EGL) dan hidrolis (HGL), kavitasi di puncak', 'Bernoulli + Darcy–Weisbach, energy (EGL) and hydraulic (HGL) grade lines, cavitation at the crest') },
  { id: 'venturi', label: t('Venturimeter', 'Venturi Meter'), hint: t('Persamaan kontinuitas dan Bernoulli, manometer, Cd', 'Continuity and Bernoulli equations, manometer, Cd') },
  { id: 'paralel', label: t('Pipa Paralel', 'Parallel Pipes'), hint: t('Dua pipa dari A ke B: kehilangan tinggi sama, debit terbagi', 'Two pipes from A to B: equal head loss, flow is split') },
]

export const FLUIDS: { label: string; nu: number }[] = [
  { label: t('Air 5 °C', 'Water 5 °C'), nu: 1.52 },
  { label: t('Air 20 °C', 'Water 20 °C'), nu: 1.0 },
  { label: t('Air 60 °C', 'Water 60 °C'), nu: 0.48 },
  { label: t('Minyak ringan', 'Light oil'), nu: 15 },
  { label: t('Minyak berat', 'Heavy oil'), nu: 400 },
]

export const DEFAULTS: Params = {
  H: 10,
  zi: 4,
  zh: 6,
  xh: 0.5,
  L: 500,
  D: 300,
  e: 0.15,
  kin: 0.5,
  kv: 0,
  nu: 1.0,
  vQ: 60,
  vD1: 200,
  vD2: 100,
  vCd: 0.98,
  vh: 6,
  qT: 150,
  d1: 300,
  l1: 800,
  d2: 200,
  l2: 600,
  k2: 0,
}

export interface Range {
  min: number
  max: number
  step: number
}
type Num = keyof Params

export const RANGES: Record<Num, Range> = {
  H: { min: 1, max: 40, step: 0.1 },
  zi: { min: 0, max: 40, step: 0.1 },
  zh: { min: 0, max: 45, step: 0.1 },
  xh: { min: 0.15, max: 0.85, step: 0.01 },
  L: { min: 50, max: 3000, step: 10 },
  D: { min: 50, max: 1000, step: 5 },
  e: { min: 0, max: 5, step: 0.01 },
  kin: { min: 0, max: 1, step: 0.05 },
  kv: { min: 0, max: 100, step: 0.5 },
  nu: { min: 0.3, max: 500, step: 0.1 },
  vQ: { min: 5, max: 200, step: 1 },
  vD1: { min: 80, max: 600, step: 5 },
  vD2: { min: 30, max: 400, step: 5 },
  vCd: { min: 0.9, max: 1, step: 0.005 },
  vh: { min: 0, max: 30, step: 0.1 },
  qT: { min: 10, max: 600, step: 1 },
  d1: { min: 80, max: 800, step: 5 },
  l1: { min: 100, max: 3000, step: 10 },
  d2: { min: 80, max: 800, step: 5 },
  l2: { min: 100, max: 3000, step: 10 },
  k2: { min: 0, max: 200, step: 0.5 },
}

export const KEYS: Record<Setup, Num[]> = {
  reservoir: ['H', 'zi', 'zh', 'xh', 'L', 'D', 'e', 'kin', 'kv', 'nu'],
  venturi: ['vQ', 'vD1', 'vD2', 'vCd', 'vh'],
  paralel: ['qT', 'd1', 'l1', 'd2', 'l2', 'e', 'k2', 'nu'],
}

const clamp = (v: number, r: Range) => Math.min(r.max, Math.max(r.min, v))

export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of Object.keys(RANGES) as Num[]) o[k] = clamp(o[k], RANGES[k])
  o.zi = Math.min(o.zi, o.H - 0.3)
  o.zh = Math.min(o.zh, o.H + 9)
  o.vD2 = Math.min(o.vD2, o.vD1 * 0.9)
  return o
}

// ---------- turunan ----------

export const mm = (v: number) => v / 1000

export function resSys(p: Params): ResSys {
  const pipe: Pipe = { D: mm(p.D), L: p.L, eps: mm(p.e), K: p.kin + p.kv }
  return { H: p.H, pipe, nu: p.nu * 1e-6, kin: p.kin, kv: p.kv }
}

export function venturiOf(p: Params): Venturi {
  return { Q: p.vQ / 1000, D1: mm(p.vD1), D2: mm(p.vD2), Cd: p.vCd, h1: p.vh }
}

export function parallelPipes(p: Params): { p1: Pipe; p2: Pipe; Qt: number; nu: number } {
  return {
    p1: { D: mm(p.d1), L: p.l1, eps: mm(p.e), K: 0 },
    p2: { D: mm(p.d2), L: p.l2, eps: mm(p.e), K: p.k2 },
    Qt: p.qT / 1000,
    nu: p.nu * 1e-6,
  }
}

export const areaOf = (dmm: number) => area(mm(dmm))

export function parseQuery(q: string): { setup: Setup; params: Params } {
  const sp = new URLSearchParams(q)
  const rs = sp.get('setup') as Setup | null
  const setup: Setup = rs && SETUPS.some((x) => x.id === rs) ? rs : 'reservoir'
  const p: Params = { ...DEFAULTS }
  for (const key of KEYS[setup]) {
    if (!sp.has(key)) continue
    const v = Number(sp.get(key))
    if (Number.isFinite(v)) p[key] = v
  }
  return { setup, params: clampParams(p) }
}

export function toQuery(setup: Setup, p: Params): string {
  const sp = new URLSearchParams({ setup })
  for (const key of KEYS[setup]) sp.set(key, String(Math.round(p[key] * 1e4) / 1e4))
  return sp.toString()
}
