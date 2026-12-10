// Fisika Room Dynamic Lifting: beban pada tali elastis (angkat mendadak, jatuh ke tali kendur, rem mendadak)
// dan ayunan beban akibat percepatan troli. Satuan: kN, m, s; massa m = W/g (kN·s²/m).
import { rk4Vec } from '../../lab/ode'

export const G = 9.81
/** rad → derajat */
export const RAD_DEG = 180 / Math.PI

// ---------- Beban pada tali elastis ----------
export interface Rope {
  W: number
  /** kekakuan tali k = EA/L (kN/m) */
  k: number
  zeta: number
}
export type Scn =
  /** beban di tanah, drum menggulung dengan kecepatan v (dicapai dalam ta), tali kendur s0 */
  | { kind: 'angkat'; v: number; ta: number; s0: number }
  /** beban jatuh bebas setinggi h sebelum tali kencang; drum diam */
  | { kind: 'jatuh'; h: number }
  /** beban bergerak tunak dengan kecepatan v (dir +1 naik, −1 turun), drum direm sampai berhenti dalam tb */
  | { kind: 'rem'; v: number; tb: number; dir: 1 | -1 }

export const dst = (r: Rope) => r.W / r.k
export const omega = (r: Rope) => Math.sqrt(G / dst(r))
export const period = (r: Rope) => (2 * Math.PI) / omega(r)

/** Angkat mendadak dari tanah / tali kencang seketika pada kecepatan v: DAF = 1 + v/√(g·δst). */
export const dafLift = (v: number, d: number) => 1 + v / Math.sqrt(G * d)
/** Jatuh bebas setinggi h ke tali: DAF = 1 + √(1 + 2h/δst). */
export const dafDrop = (h: number, d: number) => 1 + Math.sqrt(1 + (2 * h) / d)
/** Rem dengan perlambatan konstan a = v/tb (tanpa redaman). Turun: puncak saat pengereman; naik: puncak setelahnya. */
export function dafBrake(v: number, tb: number, d: number, dir: 1 | -1): number {
  const w = Math.sqrt(G / d)
  if (tb <= 1e-9) return 1 + (v * w) / G
  const a = v / tb
  if (dir === -1 && tb >= Math.PI / w) return 1 + (2 * a) / G
  return 1 + ((2 * a) / G) * Math.abs(Math.sin((w * tb) / 2))
}

/** Waktu tunak sebelum rem bekerja (s). */
export const LEAD = 0.4

/** Posisi dan kecepatan drum (ujung atas tali; + = naik). */
export function drum(s: Scn, t: number): [number, number] {
  if (s.kind === 'jatuh') return [0, 0]
  if (s.kind === 'angkat') {
    if (s.ta <= 1e-9) return [s.v * t, s.v]
    if (t < s.ta) return [(0.5 * s.v * t * t) / s.ta, (s.v * t) / s.ta]
    return [s.v * (t - s.ta / 2), s.v]
  }
  const v = s.dir * s.v
  if (t < LEAD) return [v * t, v]
  const u = t - LEAD
  if (u >= s.tb) return [v * (LEAD + s.tb / 2), 0]
  return [v * (LEAD + u - (0.5 * u * u) / s.tb), v * (1 - u / s.tb)]
}

export interface Hist {
  dt: number
  t: number[]
  /** posisi beban, posisi drum, regangan tali (negatif = kendur), gaya tali */
  x: number[]; y: number[]; e: number[]; T: number[]
  Tmax: number; tMax: number; Tmin: number
  /** saat tali mulai memikul penuh / beban lepas dari tanah (angkat) */
  tOff: number | null
  tEnd: number
}

export function duration(r: Rope, s: Scn): number {
  const tail = Math.max(2.5, 7 * period(r))
  if (s.kind === 'angkat') return Math.min(14, s.s0 / Math.max(0.05, s.v) + s.ta + dst(r) / Math.max(0.05, s.v) + tail)
  if (s.kind === 'jatuh') return Math.min(14, Math.sqrt((2 * s.h) / G) + tail)
  return Math.min(14, LEAD + s.tb + tail)
}

/** Integrasi Euler semi-implisit (langkah 1/5000 s) dengan tali yang hanya bisa menarik dan kontak tanah. */
export function simulate(r: Rope, s: Scn, tEnd = duration(r, s)): Hist {
  const h = 1 / 5000
  const every = 20
  const m = r.W / G
  const c = 2 * r.zeta * Math.sqrt(r.k * m)
  const s0 = s.kind === 'angkat' ? s.s0 : 0
  const ground = s.kind === 'angkat'
  let x = s.kind === 'jatuh' ? s.h : s.kind === 'rem' ? -dst(r) : 0
  let vx = s.kind === 'rem' ? s.dir * s.v : 0
  const out: Hist = { dt: h * every, t: [], x: [], y: [], e: [], T: [], Tmax: 0, tMax: 0, Tmin: Infinity, tOff: null, tEnd }
  const n = Math.round(tEnd / h)
  for (let i = 0; i <= n; i++) {
    const t = i * h
    const [y, vy] = drum(s, t)
    const e = y - x - s0
    const T = e > 0 ? Math.max(0, r.k * e + c * (vy - vx)) : 0
    if (T > out.Tmax) { out.Tmax = T; out.tMax = t }
    if (out.tOff !== null || !ground) out.Tmin = Math.min(out.Tmin, T)
    if (i % every === 0) { out.t.push(t); out.x.push(x); out.y.push(y); out.e.push(e); out.T.push(T) }
    if (ground && x <= 0 && vx <= 0 && T < r.W) { x = 0; vx = 0; continue }
    if (ground && out.tOff === null) out.tOff = t
    vx += ((T - r.W) / m) * h
    x += vx * h
    if (ground && x < 0) { x = 0; vx = Math.max(0, vx) }
  }
  if (!Number.isFinite(out.Tmin)) out.Tmin = 0
  return out
}

// ---------- Ayunan beban ----------
export interface Swing {
  /** panjang tali */
  l: number
  /** percepatan troli, lama percepatan, lama melaju; perlambatan = cermin percepatan */
  a: number; ta: number; tc: number
  zeta: number
}
export const swingPeriod = (l: number) => 2 * Math.PI * Math.sqrt(l / G)
/** Percepatan troli pada profil trapesium. */
export function pivotAcc(s: Swing, t: number): number {
  if (t < s.ta) return s.a
  if (t < s.ta + s.tc) return 0
  if (t < 2 * s.ta + s.tc) return -s.a
  return 0
}
export const moveEnd = (s: Swing) => 2 * s.ta + s.tc
/** Amplitudo ayunan sisa setelah satu pulsa percepatan (sudut kecil, tanpa redaman), rad. */
export const residual1 = (s: Pick<Swing, 'l' | 'a' | 'ta'>) => ((2 * s.a) / G) * Math.abs(Math.sin((Math.sqrt(G / s.l) * s.ta) / 2))

export interface SwingHist {
  dt: number
  t: number[]
  /** sudut tali (rad; + = beban di depan troli), posisi dan kecepatan troli, T/W */
  th: number[]; xp: number[]; vp: number[]; Tr: number[]
  thMax: number
  /** amplitudo setelah troli berhenti */
  resid: number
  TrMax: number
  tEnd: number
}
export function simSwing(s: Swing, tEnd = Math.min(90, moveEnd(s) + Math.max(6, 2.5 * swingPeriod(s.l)))): SwingHist {
  const h = 1 / 1000
  const every = 20
  const w = Math.sqrt(G / s.l)
  const end = moveEnd(s)
  const out: SwingHist = { dt: h * every, t: [], th: [], xp: [], vp: [], Tr: [], thMax: 0, resid: 0, TrMax: 0, tEnd }
  // keadaan: [θ, θ̇, x troli, v troli]
  let y = [0, 0, 0, 0]
  const n = Math.round(tEnd / h)
  for (let i = 0; i <= n; i++) {
    const t = i * h
    const ap = pivotAcc(s, t + h / 2)
    const Tr = Math.cos(y[0]) + (s.l * y[1] * y[1] - ap * Math.sin(y[0])) / G
    out.thMax = Math.max(out.thMax, Math.abs(y[0]))
    out.TrMax = Math.max(out.TrMax, Tr)
    if (t >= end) out.resid = Math.max(out.resid, Math.abs(y[0]))
    if (i % every === 0) { out.t.push(t); out.th.push(y[0]); out.xp.push(y[2]); out.vp.push(y[3]); out.Tr.push(Tr) }
    y = rk4Vec((q) => [q[1], -(G / s.l) * Math.sin(q[0]) - (ap / s.l) * Math.cos(q[0]) - 2 * s.zeta * w * q[1], q[3], ap], y, h)
    if (t + h >= end && t < end) y[3] = 0 // troli berhenti tepat
  }
  return out
}

/** Indeks sampel pada waktu t. */
export const at = (h: { dt: number; t: number[] }, t: number) => Math.max(0, Math.min(h.t.length - 1, Math.round(t / h.dt)))
