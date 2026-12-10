// Model Room Lifted Element: tab, rentang parameter, query URL.
import { t } from '../../i18n'
import { beamDeflection, beamLift, bendStress, ec, GAMMA_C, rupture, type BeamLift, type Tandem, type Upend } from './lifted'

export type Tab = 'balok' | 'tandem' | 'tegak'
export const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'balok', label: t('Titik Angkat', 'Lifting Points'), hint: t('momen balok saat diangkat, titik angkat optimum 0,207 L, retak beton muda', 'beam moments while lifted, optimum lifting points at 0.207 L, cracking of young concrete') },
  { id: 'tandem', label: t('Tandem Lift', 'Tandem Lift'), hint: t('pembagian beban dua crane dan pergeserannya saat beban miring', 'load sharing between two cranes and how it shifts as the load tilts') },
  { id: 'tegak', label: t('Upending', 'Upending'), hint: t('menegakkan elemen: perpindahan beban dari crane ekor ke crane utama', 'upending an element: load transfer from the tailing crane to the main crane') },
]

export interface Params {
  L: number; bw: number; hh: number; f1: number; f2: number; sm: number; hk: number; fc: number; daf: number
  W: number; c1: number; c2: number; kt: number
  lb: number; p1: number; p2: number; e: number; d: number; th: number
  le: number; gf: number; dia: number; mf: number; rm: number; rt: number; th3: number
}
export interface Range { min: number; max: number; step: number }
export const RANGES: Record<keyof Params, Range> = {
  L: { min: 4, max: 30, step: 0.5 }, bw: { min: 0.2, max: 1.2, step: 0.05 }, hh: { min: 0.2, max: 2, step: 0.05 },
  f1: { min: 0, max: 0.45, step: 0.005 }, f2: { min: 0, max: 0.45, step: 0.005 },
  sm: { min: 0, max: 1, step: 1 }, hk: { min: 1, max: 12, step: 0.25 }, fc: { min: 5, max: 60, step: 1 }, daf: { min: 1, max: 2, step: 0.05 },
  W: { min: 50, max: 2000, step: 10 }, c1: { min: 50, max: 2000, step: 10 }, c2: { min: 50, max: 2000, step: 10 }, kt: { min: 50, max: 100, step: 5 },
  lb: { min: 6, max: 40, step: 0.5 }, p1: { min: 0, max: 8, step: 0.25 }, p2: { min: 0, max: 8, step: 0.25 },
  e: { min: -4, max: 4, step: 0.1 }, d: { min: -3, max: 3, step: 0.1 }, th: { min: -20, max: 20, step: 0.5 },
  le: { min: 6, max: 40, step: 0.5 }, gf: { min: 0.3, max: 0.7, step: 0.01 }, dia: { min: 0.5, max: 5, step: 0.1 },
  mf: { min: 0.6, max: 1, step: 0.01 }, rm: { min: 0, max: 1, step: 0.25 }, rt: { min: -1, max: 1, step: 0.25 }, th3: { min: 0, max: 90, step: 1 },
}
export const KEYS = Object.keys(RANGES) as (keyof Params)[]
export const BASE: Params = {
  L: 12, bw: 0.4, hh: 0.6, f1: 0.1, f2: 0.1, sm: 0, hk: 4, fc: 15, daf: 1.2,
  W: 600, c1: 900, c2: 500, kt: 75,
  lb: 20, p1: 2, p2: 2, e: 0, d: 1, th: 0,
  le: 20, gf: 0.45, dia: 3, mf: 0.9, rm: 0, rt: 1, th3: 0,
}
export function clampParams(p: Params): Params {
  const o = { ...p }
  for (const k of KEYS) o[k] = Math.min(RANGES[k].max, Math.max(RANGES[k].min, o[k]))
  o.sm = Math.round(o.sm)
  // titik angkat tandem tidak boleh bertemu
  if (o.p1 + o.p2 > o.lb - 2) o.p2 = Math.max(0, o.lb - 2 - o.p1)
  return o
}
export interface State { tab: Tab; p: Params }
export function parseQuery(q: string): State {
  const sp = new URLSearchParams(q)
  const tb = sp.get('tab')
  const tab: Tab = tb === 'tandem' || tb === 'tegak' ? tb : 'balok'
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
/** Berat sendiri balok beton persegi (kN/m). */
export const selfWeight = (p: Params) => GAMMA_C * p.bw * p.hh
export const beamOf = (p: Params, f1 = p.f1, f2 = p.f2): BeamLift => ({
  L: p.L, q: selfWeight(p), x1: f1 * p.L, x2: p.L * (1 - f2), hk: p.sm === 1 ? p.hk : null,
})
/** Cek retak saat angkat: tegangan tarik × DAF terhadap modulus runtuh. */
export function beamCheck(p: Params) {
  const o = beamLift(beamOf(p))
  const A = p.bw * p.hh
  const sTop = p.daf * bendStress(Math.max(-o.M1, -o.M2), p.bw, p.hh)
  const sBot = p.daf * (bendStress(o.Mpos, p.bw, p.hh) - o.H / A / 1000)
  const fr = rupture(p.fc)
  const sMax = Math.max(sTop, sBot)
  /** momen retak yang masih boleh bekerja (sudah dibagi DAF), kNm */
  const Mcr = (fr * 1000 * (p.bw * p.hh * p.hh) / 6) / p.daf
  return { o, sTop, sBot, sMax, fr, util: sMax / fr, Mcr }
}
export function beamShape(p: Params) {
  const E = ec(p.fc) * 1000 // kN/m²
  return beamDeflection(beamOf(p), E * p.bw * p.hh, (E * p.bw * p.hh ** 3) / 12)
}
export const tandemOf = (p: Params, th = p.th): Tandem => ({ W: p.W, u1: -p.lb / 2 + p.p1, u2: p.lb / 2 - p.p2, e: p.e, d: p.d, th })
export const upendOf = (p: Params, th = p.th3): Upend => ({
  W: p.W, g: p.gf * p.le, um: p.mf * p.le, vm: (p.rm * p.dia) / 2, ut: 0, vt: (p.rt * p.dia) / 2, th,
})
/** Beban izin tiap crane pada pengangkatan dua crane (kapasitas × faktor reduksi). */
export const allow = (p: Params): [number, number] => [(p.c1 * p.kt) / 100, (p.c2 * p.kt) / 100]
