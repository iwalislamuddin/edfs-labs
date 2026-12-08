// Fisika Room Open Channel: geometri penampang, Manning, aliran kritis, energi spesifik, fungsi momentum, loncatan hidrolis.
import { t } from '../../i18n'
// Satuan SI. y = kedalaman air (m), Q = debit (m³/s).

export const G = 9.81

export type Kind = 'persegi' | 'trapesium' | 'segitiga' | 'lingkaran'

export interface Sec {
  kind: Kind
  /** lebar dasar (m) — persegi/trapesium */
  b: number
  /** kemiringan tebing m (H:V = m:1) — trapesium/segitiga */
  m: number
  /** diameter — lingkaran */
  D: number
}

/** Kedalaman maksimum yang dibahas (lingkaran: hampir penuh agar T > 0). */
export const yTop = (s: Sec) => (s.kind === 'lingkaran' ? 0.99 * s.D : Infinity)

const theta = (s: Sec, y: number) => 2 * Math.acos(Math.max(-1, Math.min(1, 1 - (2 * y) / s.D)))

export function area(s: Sec, y: number): number {
  switch (s.kind) {
    case 'persegi':
      return s.b * y
    case 'trapesium':
      return (s.b + s.m * y) * y
    case 'segitiga':
      return s.m * y * y
    default: {
      const t = theta(s, y)
      return (s.D * s.D * (t - Math.sin(t))) / 8
    }
  }
}

export function wetted(s: Sec, y: number): number {
  switch (s.kind) {
    case 'persegi':
      return s.b + 2 * y
    case 'trapesium':
      return s.b + 2 * y * Math.sqrt(1 + s.m * s.m)
    case 'segitiga':
      return 2 * y * Math.sqrt(1 + s.m * s.m)
    default:
      return (s.D * theta(s, y)) / 2
  }
}

export function topWidth(s: Sec, y: number): number {
  switch (s.kind) {
    case 'persegi':
      return s.b
    case 'trapesium':
      return s.b + 2 * s.m * y
    case 'segitiga':
      return 2 * s.m * y
    default:
      return s.D * Math.sin(theta(s, y) / 2)
  }
}

/** Momen pertama luas terhadap muka air: A·ȳ (m³). */
export function firstMoment(s: Sec, y: number): number {
  switch (s.kind) {
    case 'persegi':
      return (s.b * y * y) / 2
    case 'trapesium':
      return (s.b * y * y) / 2 + (s.m * y ** 3) / 3
    case 'segitiga':
      return (s.m * y ** 3) / 3
    default: {
      const R = s.D / 2
      const al = theta(s, y) / 2
      return (2 / 3) * R ** 3 * Math.sin(al) ** 3 - R * Math.cos(al) * area(s, y)
    }
  }
}

export const hydR = (s: Sec, y: number) => (y > 0 ? area(s, y) / wetted(s, y) : 0)

/** Manning: Q = (1/n)·A·R^(2/3)·√S. */
export function manningQ(s: Sec, y: number, n: number, S: number): number {
  if (y <= 0) return 0
  return (area(s, y) * hydR(s, y) ** (2 / 3) * Math.sqrt(S)) / n
}

/** Kedalaman dengan debit maksimum (lingkaran ≈ 0,938 D; lainnya naik terus). */
export function yQmax(s: Sec): number {
  if (s.kind !== 'lingkaran') return Infinity
  let best = 0
  let yb = 0
  for (let i = 1; i <= 990; i++) {
    const y = (s.D * i) / 1000
    const q = manningQ(s, y, 1, 1)
    if (q > best) {
      best = q
      yb = y
    }
  }
  return yb
}

function bisect(f: (y: number) => number, lo: number, hi: number, it = 90): number {
  const flo = f(lo)
  for (let i = 0; i < it; i++) {
    const mid = (lo + hi) / 2
    const fm = f(mid)
    if (fm === 0) return mid
    if (fm * flo > 0) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Batas atas pencarian kedalaman untuk saluran terbuka tak terhingga. */
function yHigh(s: Sec, Q: number): number {
  const top = yTop(s)
  if (Number.isFinite(top)) return top
  let y = 0.1
  while (area(s, y) < 1e9 && y < 1e4) {
    if (Q / area(s, y) < 0.01) break
    y *= 2
  }
  return y * 4
}

/** Kedalaman normal; null bila Q melebihi kapasitas (lingkaran). */
export function normalDepth(s: Sec, Q: number, n: number, S: number): number | null {
  const ym = Number.isFinite(yTop(s)) ? yQmax(s) : yHigh(s, Q)
  if (manningQ(s, ym, n, S) < Q) return null
  return bisect((y) => manningQ(s, y, n, S) - Q, 1e-6, ym)
}

/** Froude: Fr² = Q²·T/(g·A³). */
export function froude(s: Sec, y: number, Q: number): number {
  const A = area(s, y)
  return Math.sqrt((Q * Q * topWidth(s, y)) / (G * A * A * A))
}

/** Kedalaman kritis (Fr = 1). */
export function criticalDepth(s: Sec, Q: number): number {
  const top = Number.isFinite(yTop(s)) ? yTop(s) : yHigh(s, Q)
  const f = (y: number) => (Q * Q * topWidth(s, y)) / (G * area(s, y) ** 3) - 1
  if (f(top) > 0) return top // lingkaran penuh pun masih kritis
  return bisect(f, 1e-6, top)
}

/** Energi spesifik E = y + Q²/(2gA²). */
export function specificEnergy(s: Sec, y: number, Q: number): number {
  const A = area(s, y)
  return y + (Q * Q) / (2 * G * A * A)
}

/** Kedalaman pada energi E di cabang sub (true) atau super (false); null bila E < Emin. */
export function depthAtEnergy(s: Sec, Q: number, E: number, sub: boolean): number | null {
  const yc = criticalDepth(s, Q)
  const Emin = specificEnergy(s, yc, Q)
  if (E < Emin - 1e-12) return null
  if (sub) {
    const hi = Number.isFinite(yTop(s)) ? yTop(s) : E
    if (specificEnergy(s, hi, Q) < E) return null
    return bisect((y) => specificEnergy(s, y, Q) - E, yc, hi)
  }
  return bisect((y) => specificEnergy(s, y, Q) - E, 1e-6, yc)
}

/** Fungsi momentum (gaya spesifik/γ): M = Q²/(gA) + A·ȳ. */
export function momentum(s: Sec, y: number, Q: number): number {
  return (Q * Q) / (G * area(s, y)) + firstMoment(s, y)
}

/** Kedalaman konjugasi: dari kedalaman y1 (super) ke y2 (sub) bila up = true, kebalikannya bila false. */
export function conjugate(s: Sec, Q: number, y: number, up: boolean): number | null {
  const yc = criticalDepth(s, Q)
  const M = momentum(s, y, Q)
  if (up) {
    const hi = Number.isFinite(yTop(s)) ? yTop(s) : yHigh(s, Q)
    if (momentum(s, hi, Q) < M) return null
    return bisect((yy) => momentum(s, yy, Q) - M, yc, hi)
  }
  return bisect((yy) => momentum(s, yy, Q) - M, 1e-6, yc)
}

/** Rumus Bélanger (khusus persegi): y2 = ½·y1·(√(1+8Fr₁²) − 1). */
export const belanger = (y1: number, Fr1: number) => 0.5 * y1 * (Math.sqrt(1 + 8 * Fr1 * Fr1) - 1)

export interface Jump {
  y2: number
  Fr1: number
  Fr2: number
  E1: number
  E2: number
  dE: number
  /** panjang loncatan ≈ 6·y2 */
  Lj: number
  /** efisiensi E2/E1 */
  eff: number
  kind: string
}

export function jumpKind(Fr1: number): string {
  if (Fr1 < 1.7) return t('undular (bergelombang)', 'undular')
  if (Fr1 < 2.5) return t('lemah', 'weak')
  if (Fr1 < 4.5) return t('berosilasi', 'oscillating')
  if (Fr1 < 9) return t('tetap (stabil)', 'steady')
  return t('kuat', 'strong')
}

export function hydraulicJump(s: Sec, Q: number, y1: number): Jump | null {
  const y2 = conjugate(s, Q, y1, true)
  if (y2 === null) return null
  const E1 = specificEnergy(s, y1, Q)
  const E2 = specificEnergy(s, y2, Q)
  const Fr1 = froude(s, y1, Q)
  return { y2, Fr1, Fr2: froude(s, y2, Q), E1, E2, dE: E1 - E2, Lj: 6 * y2, eff: E2 / E1, kind: jumpKind(Fr1) }
}

/** Kemiringan kritis Sc: kemiringan yang membuat kedalaman normal = kedalaman kritis. */
export function criticalSlope(s: Sec, Q: number, n: number): number {
  const yc = criticalDepth(s, Q)
  const q = manningQ(s, yc, n, 1)
  return (Q / q) ** 2
}

export interface Bump {
  /** keadaan hulu / di atas ambang / hulu setelah tercekik */
  y1: number
  y2: number
  E1: number
  E2: number
  Emin: number
  yc: number
  choked: boolean
  /** kedalaman hulu yang dibutuhkan agar Q melewati ambang (tercekik, aliran sub) */
  y1new: number | null
}

/** Aliran melewati ambang setinggi dz pada saluran prismatis (tanpa kehilangan). */
export function overBump(s: Sec, Q: number, y1: number, dz: number, sub: boolean): Bump {
  const yc = criticalDepth(s, Q)
  const Emin = specificEnergy(s, yc, Q)
  const E1 = specificEnergy(s, y1, Q)
  const E2 = E1 - dz
  if (E2 >= Emin) {
    const y2 = depthAtEnergy(s, Q, E2, sub)
    return { y1, y2: y2 ?? yc, E1, E2, Emin, yc, choked: false, y1new: null }
  }
  // tercekik: di ambang terjadi kedalaman kritis; hulu (sub) naik sampai E1' = Emin + dz
  const y1new = sub ? depthAtEnergy(s, Q, Emin + dz, true) : null
  return { y1, y2: yc, E1, E2: Emin, Emin, yc, choked: true, y1new }
}
