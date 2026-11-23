// Fisika Room Soil Stress: tegangan efektif tanah berlapis + tegangan tambahan Boussinesq (titik, lajur, persegi).
export const GW = 9.81
/** Kedalaman profil (m). */
export const DMAX = 15

export interface Layer {
  name: string
  /** berat isi di atas muka air / zona kering (kN/m³) */
  gam: number
  /** berat isi jenuh (kN/m³) */
  gsat: number
  color: string
}
export interface Profile {
  /** tiga lapisan; tebal lapis 1 dan 2 = h1, h2, lapis 3 sampai DMAX */
  layers: [Layer, Layer, Layer]
  h1: number
  h2: number
  /** kedalaman muka air tanah dari permukaan (m) */
  zw: number
  /** tinggi kenaikan kapiler di atas muka air (m): jenuh dengan u negatif */
  hc: number
  /** beban merata di permukaan (kPa) */
  q: number
}

/** Batas atas/bawah tiap lapis. */
export function bounds(P: Profile): [number, number][] {
  const b1 = P.h1
  const b2 = P.h1 + P.h2
  return [[0, b1], [b1, b2], [b2, DMAX]]
}
export const layerIndex = (P: Profile, z: number) => (z < P.h1 ? 0 : z < P.h1 + P.h2 ? 1 : 2)

/** Tegangan vertikal total σv (kPa) pada kedalaman z: zona di bawah (zw − hc) jenuh. */
export function sigmaV(P: Profile, z: number): number {
  const zs = P.zw - P.hc
  let s = P.q
  bounds(P).forEach(([top, bot], i) => {
    const b = Math.min(z, bot)
    if (b <= top) return
    const dry = Math.max(0, Math.min(b, zs) - top)
    s += dry * P.layers[i].gam + (b - top - dry) * P.layers[i].gsat
  })
  return s
}
/** Tekanan pori u (kPa): hidrostatik di bawah muka air, negatif (isap) di zona kapiler, nol di atasnya. */
export function poreU(P: Profile, z: number): number {
  return z <= P.zw - P.hc ? 0 : GW * (z - P.zw)
}
/** Tegangan efektif σ′ = σ − u. */
export const sigmaEff = (P: Profile, z: number) => sigmaV(P, z) - poreU(P, z)

// ---------- Boussinesq (penampang melalui sumbu beban, y = 0) ----------

export type Load = 'titik' | 'lajur' | 'persegi'

/** Beban titik Q (kN): σz = 3Q z³ / (2π R⁵), R² = x² + z². */
export function sigPoint(Q: number, x: number, z: number): number {
  const zz = Math.max(z, 1e-6)
  const R2 = x * x + zz * zz
  return (3 * Q * zz ** 3) / (2 * Math.PI * R2 ** 2.5)
}
/** Beban lajur lentur lebar B (kPa) tak hingga panjangnya: dua sudut a1, a2 dari vertikal. */
export function sigStrip(q: number, B: number, x: number, z: number): number {
  if (z < 1e-6) {
    const ax = Math.abs(x)
    return ax < B / 2 - 1e-9 ? q : Math.abs(ax - B / 2) < 1e-9 ? q / 2 : 0
  }
  const u = x + B / 2
  const v = x - B / 2
  const a1 = Math.atan(u / z)
  const a2 = Math.atan(v / z)
  return (q / Math.PI) * (a1 - a2 + (z * u) / (u * u + z * z) - (z * v) / (v * v + z * z))
}
/** Faktor pengaruh Boussinesq di bawah SUDUT beban persegi a × b pada kedalaman z (Newmark/Fadum). */
export function cornerI(a: number, b: number, z: number): number {
  const zz = Math.max(z, 1e-4)
  const m = a / zz
  const n = b / zz
  const m2 = m * m
  const n2 = n * n
  const r = Math.sqrt(m2 + n2 + 1)
  const t1 = ((2 * m * n * r) / (m2 + n2 + m2 * n2 + 1)) * ((m2 + n2 + 2) / (m2 + n2 + 1))
  const t2 = Math.atan2(2 * m * n * r, m2 + n2 - m2 * n2 + 1)
  return (t1 + t2) / (4 * Math.PI)
}
/** σz pada (x, y = 0, z) akibat beban persegi B × L (kPa), superposisi sudut. */
export function sigRect(q: number, B: number, L: number, x: number, z: number): number {
  const G = (a: number) => Math.sign(a) * cornerI(Math.abs(a), L / 2, z)
  return 2 * q * (G(x + B / 2) - G(x - B / 2))
}

export interface LoadSpec {
  ld: Load
  Q: number
  qb: number
  B: number
  L: number
}
export function sigmaZ(s: LoadSpec, x: number, z: number): number {
  if (s.ld === 'titik') return sigPoint(s.Q, x, z)
  if (s.ld === 'lajur') return sigStrip(s.qb, s.B, x, z)
  return sigRect(s.qb, s.B, s.L, x, z)
}
/** Metode sebaran 2:1 pada sumbu (hanya lajur dan persegi). */
export function sigApprox(s: LoadSpec, z: number): number | null {
  if (s.ld === 'lajur') return (s.qb * s.B) / (s.B + z)
  if (s.ld === 'persegi') return (s.qb * s.B * s.L) / ((s.B + z) * (s.L + z))
  return null
}
/** Gaya total yang dipikul bidang z (integral numerik σz); harus sama dengan beban: Q (titik) atau qB per m (lajur). */
export function planeForce(s: LoadSpec, z: number): number | null {
  if (s.ld === 'persegi') return null
  const R = 120 * z
  const N = 4000
  const h = R / N
  let sum = 0
  for (let i = 0; i <= N; i++) {
    const r = i * h
    const w = i === 0 || i === N ? 1 : i % 2 ? 4 : 2
    sum += w * (s.ld === 'titik' ? sigPoint(s.Q, r, z) * 2 * Math.PI * r : 2 * sigStrip(s.qb, s.B, r, z))
  }
  return (sum * h) / 3
}

/** Segmen isobar (marching squares) pada grid nx×nz bernilai f[j*nx+i]; koordinat dalam indeks grid. */
export function isoSegments(f: Float32Array, nx: number, nz: number, level: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = []
  const at = (i: number, j: number) => f[j * nx + i] - level
  const lerp = (a: number, b: number) => (a === b ? 0.5 : a / (a - b))
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = at(i, j) // kiri-atas
      const b = at(i + 1, j) // kanan-atas
      const c = at(i + 1, j + 1) // kanan-bawah
      const d = at(i, j + 1) // kiri-bawah
      const pts: [number, number][] = []
      if (a > 0 !== b > 0) pts.push([i + lerp(a, b), j])
      if (b > 0 !== c > 0) pts.push([i + 1, j + lerp(b, c)])
      if (d > 0 !== c > 0) pts.push([i + lerp(d, c), j + 1])
      if (a > 0 !== d > 0) pts.push([i, j + lerp(a, d)])
      if (pts.length === 2) out.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]])
      else if (pts.length === 4) out.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]], [pts[2][0], pts[2][1], pts[3][0], pts[3][1]])
    }
  }
  return out
}
