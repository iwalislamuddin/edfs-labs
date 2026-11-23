// Pengambilan data uji virtual: tiap benda uji dijalankan dari 0 sampai ujung, titik direkam dengan derau kecil
// (seperti pembacaan dial). Murni (tanpa React) agar bisa diuji.
import type { Drain, Tab } from './model'
import { dsCurve, dsEnd, fitCircles, fitOrigin, mcFromLine, noise, stresses, triEnd, triState, type MC, type Params } from './soil'

export type XY = [number, number]

export interface Spec {
  k: number
  /** σn (geser langsung) atau σ3 (triaksial), kPa */
  s: number
  /** posisi uji: δ (mm) atau ε aksial (%) */
  pos: number
  done: boolean
  /** (x, τ) atau (ε, q) */
  data: XY[]
  /** (ε, u) untuk triaksial tak terdrainase */
  data2: XY[]
}

export const newSpecs = (p: Params): Spec[] => stresses(p).map((s, k) => ({ k, s, pos: 0, done: false, data: [[0, 0]], data2: [[0, 0]] }))

export const endOf = (p: Params, tab: Tab, s: number) => (tab === 'geser' ? dsEnd(p, s) : triEnd(p))
const STEPS = 160

/** Nilai tanpa derau pada posisi x: y utama dan tekanan pori u. */
export function valueAt(p: Params, tab: Tab, drain: Drain, sp: Spec, x: number): { y: number; u: number } {
  if (tab === 'geser') return { y: dsCurve(p, sp.s, sp.k, x), u: 0 }
  const t = triState(p, sp.s, drain === 'cu', sp.k, x)
  return { y: t.q, u: t.u }
}

/** Majukan benda uji ke posisi baru; merekam titik pada kelipatan end/160. */
export function advance(p: Params, tab: Tab, drain: Drain, sp: Spec, to: number) {
  const end = endOf(p, tab, sp.s)
  const pos = Math.min(end, Math.max(sp.pos, to))
  const step = end / STEPS
  for (let i = sp.data.length; i * step <= pos + 1e-9; i++) {
    const x = i * step
    const v = valueAt(p, tab, drain, sp, x)
    sp.data.push([x, v.y * (1 + 0.004 * noise(sp.k * 1000 + i))])
    sp.data2.push([x, v.u * (1 + 0.004 * noise(sp.k * 1000 + i + 500))])
  }
  sp.pos = pos
  if (pos >= end - 1e-9) sp.done = true
}

export interface Measured {
  peak: number
  xPeak: number
  /** rata-rata 10% data terakhir (residu) */
  res: number
  /** u pada titik puncak (triaksial) */
  uPeak: number
}
export function measure(sp: Spec): Measured | null {
  if (sp.data.length < 3) return null
  let ip = 0
  for (let i = 1; i < sp.data.length; i++) if (sp.data[i][1] > sp.data[ip][1]) ip = i
  const xEnd = sp.data[sp.data.length - 1][0]
  const tail = sp.data.filter((q) => q[0] >= 0.9 * xEnd)
  return { peak: sp.data[ip][1], xPeak: sp.data[ip][0], res: tail.reduce((s, q) => s + q[1], 0) / tail.length, uPeak: sp.data2[ip][1] }
}

export interface Fits {
  /** geser: regresi puncak; triaksial: regresi lingkaran efektif */
  main: MC | null
  /** triaksial CU: regresi lingkaran total */
  total: MC | null
  /** geser: φ residu (°, regresi melalui titik asal) */
  resPhi: number | null
}

/** Regresi c dan φ dari benda uji yang sudah selesai. */
export function computeFits(tab: Tab, drain: Drain, specs: Spec[]): Fits {
  const done = specs.filter((s) => s.done)
  const ms = done.map((s) => ({ s: s.s, m: measure(s)! })).filter((q) => q.m)
  if (tab === 'geser') {
    const res = fitOrigin(ms.map((q) => [q.s, q.m.res]))
    return {
      main: mcFromLine(ms.map((q) => [q.s, q.m.peak])),
      total: null,
      resPhi: res ? (Math.atan(res.b) * 180) / Math.PI : null,
    }
  }
  const cu = drain === 'cu'
  return {
    main: fitCircles(ms.map((q) => ({ s1: q.s + q.m.peak - (cu ? q.m.uPeak : 0), s3: q.s - (cu ? q.m.uPeak : 0) }))),
    total: cu ? fitCircles(ms.map((q) => ({ s1: q.s + q.m.peak, s3: q.s }))) : null,
    resPhi: null,
  }
}
