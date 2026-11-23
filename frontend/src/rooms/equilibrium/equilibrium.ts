// Fisika Room Equilibrium: resultan gaya bidang, tuas & momen, katrol (Atwood dan takal).
export const G = 9.81
const RAD = Math.PI / 180

export interface Force {
  /** besar (kN) */
  F: number
  /** sudut dari sumbu +x berlawanan arah jarum jam (°) */
  ang: number
  /** titik tangkap (m) */
  x: number
  y: number
}
export const fx = (f: Force) => f.F * Math.cos(f.ang * RAD)
export const fy = (f: Force) => f.F * Math.sin(f.ang * RAD)

export interface Resultant {
  Rx: number
  Ry: number
  R: number
  /** arah resultan (°, −180..180) */
  theta: number
  /** momen sistem terhadap titik acuan, berlawanan jarum jam positif (kN·m) */
  M: number
  /** perpotongan garis kerja resultan dengan garis y = y0; null bila Ry ≈ 0 */
  xr: number | null
}
/** Resultan dan momen sistem gaya bidang terhadap titik acuan (x0, y0). */
export function resultant(fs: Force[], x0 = 0, y0 = 0): Resultant {
  let Rx = 0
  let Ry = 0
  let M = 0
  for (const f of fs) {
    Rx += fx(f)
    Ry += fy(f)
    M += (f.x - x0) * fy(f) - (f.y - y0) * fx(f)
  }
  const R = Math.hypot(Rx, Ry)
  return { Rx, Ry, R, theta: Math.atan2(Ry, Rx) / RAD, M, xr: Math.abs(Ry) > 1e-9 ? x0 + M / Ry : null }
}
/** Momen sistem terhadap titik A(x) di garis y = 0: linear terhadap x dengan kemiringan −Ry. */
export const momentAbout = (fs: Force[], x: number) => resultant(fs, x, 0).M

// ---------- tuas ----------
export interface Lever {
  /** panjang batang (m) */
  L: number
  /** posisi tumpuan (m) */
  xf: number
  loads: { W: number; x: number }[]
  /** berat batang di tengah (kN) */
  wb: number
  /** posisi gaya usaha ke bawah (m) dan besarnya (kN) */
  xe: number
  F: number
}
/** Momen bersih terhadap tumpuan, searah jarum jam positif (gaya ke bawah di kanan tumpuan). */
export function leverMoment(P: Lever): number {
  return P.loads.reduce((s, l) => s + l.W * (l.x - P.xf), 0) + P.wb * (P.L / 2 - P.xf) + P.F * (P.xe - P.xf)
}
/** Gaya usaha (ke bawah) agar seimbang; null bila usaha di tumpuan. Negatif = harus ke atas. */
export function balanceF(P: Lever): number | null {
  const d = P.xe - P.xf
  if (Math.abs(d) < 1e-9) return null
  return -leverMoment({ ...P, F: 0 }) / d
}
/** Reaksi tumpuan (ke atas) = jumlah gaya ke bawah. */
export const leverReaction = (P: Lever) => P.loads.reduce((s, l) => s + l.W, 0) + P.wb + P.F

// ---------- katrol ----------
export interface AtwoodOut {
  a: number
  T1: number
  T2: number
  /** gaya total pada penumpu katrol (N) */
  support: number
}
/** Mesin Atwood; katrol cakram pejal bermassa mp (kg) menambah massa ekuivalen mp/2. m1 turun bila a > 0. */
export function atwood(m1: number, m2: number, mp: number): AtwoodOut {
  const a = ((m1 - m2) * G) / (m1 + m2 + mp / 2)
  const T1 = m1 * (G - a)
  const T2 = m2 * (G + a)
  return { a, T1, T2, support: T1 + T2 + mp * G }
}
export interface TakalOut {
  F: number
  /** keuntungan mekanik nyata W/F */
  ma: number
  /** panjang tali tarik untuk mengangkat beban sejauh h */
  pull: (h: number) => number
  /** kerja masuk untuk angkat h */
  work: (h: number) => number
}
/** Takal dengan n tali penopang dan efisiensi total η. W dalam kN. */
export function takal(n: number, W: number, eta: number): TakalOut {
  const F = W / (n * eta)
  return { F, ma: W / F, pull: (h) => n * h, work: (h) => F * n * h }
}
