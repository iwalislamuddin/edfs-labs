// Fisika Room Lifted Element: elemen yang sedang diangkat.
// Satuan: kN, m, ° (tegangan MPa). Momen sagging +, gaya aksial tarik +.
import { analyze, type Frame, type FrameResult } from '../../lab/frame2d'

export const RAD = Math.PI / 180
/** Berat isi beton bertulang (kN/m³). */
export const GAMMA_C = 24
/** Letak titik angkat simetris yang menyamakan |M−| dan M+: a = 0,2071 L. */
export const A_OPT = (Math.SQRT2 - 1) / 2

// ---------- Balok diangkat di dua titik ----------
/** x1, x2 = posisi titik angkat dari ujung kiri; hk = tinggi hook di atas balok (null = sling vertikal). */
export interface BeamLift { L: number; q: number; x1: number; x2: number; hk: number | null }
export interface BeamOut {
  ok: boolean
  V1: number; V2: number
  /** momen di titik angkat (≤ 0, hogging) */
  M1: number; M2: number
  /** momen terbesar di antara titik angkat dan letaknya */
  Mpos: number; xpos: number
  /** komponen horizontal sling = gaya tekan balok di antara titik angkat */
  H: number
  T1: number; T2: number
  /** sudut sling dari horizontal (°) */
  al1: number; al2: number
}
export function beamLift(i: BeamLift): BeamOut {
  const W = i.q * i.L
  const span = i.x2 - i.x1
  const V1 = (W * (i.x2 - i.L / 2)) / span
  const V2 = W - V1
  const M1 = (-i.q * i.x1 * i.x1) / 2
  const M2 = (-i.q * (i.L - i.x2) ** 2) / 2
  const xpos = Math.min(i.x2, Math.max(i.x1, V1 / i.q))
  const Mpos = momentAt(i, xpos, V1)
  let H = 0, al1 = 90, al2 = 90
  if (i.hk !== null) {
    const d1 = i.L / 2 - i.x1, d2 = i.x2 - i.L / 2
    H = (V1 * d1) / i.hk
    al1 = Math.atan2(i.hk, d1) / RAD
    al2 = Math.atan2(i.hk, d2) / RAD
  }
  return { ok: span > 1e-9 && V1 >= 0 && V2 >= 0, V1, V2, M1, M2, Mpos, xpos, H, T1: Math.hypot(V1, H), T2: Math.hypot(V2, H), al1, al2 }
}
/** Momen lentur di x (sling vertikal maupun miring: komponen horizontal bekerja di sumbu balok). */
export function momentAt(i: BeamLift, x: number, V1 = beamLift(i).V1): number {
  const W = i.q * i.L
  let M = (-i.q * x * x) / 2
  if (x > i.x1) M += V1 * (x - i.x1)
  if (x > i.x2) M += (W - V1) * (x - i.x2)
  return M
}
/** Model frame2d balok yang sama (untuk lendutan dan pembanding). Sendi di titik 1, rol di titik 2. */
export function beamFrame(i: BeamLift, EA: number, EI: number): { frame: Frame; n1: number; n2: number } {
  const xs = [0, i.x1, i.x2, i.L].filter((x, k, a) => k === 0 || x - a[k - 1] > 1e-6)
  const idx = (x: number) => xs.findIndex((v) => Math.abs(v - x) < 1e-6)
  const n1 = idx(i.x1), n2 = idx(i.x2)
  const H = beamLift(i).H
  return {
    n1, n2,
    frame: {
      nodes: xs.map((x) => ({ x, y: 0 })),
      members: xs.slice(1).map((_, k) => ({ i: k, j: k + 1, EA, EI, qy: -i.q })),
      supports: [{ node: n1, ux: true, uy: true }, { node: n2, uy: true }],
      nodeLoads: H > 0 ? [{ node: n2, fx: -H }] : [],
    },
  }
}
/** Garis lendutan [x, uy] (m) dari frame2d. */
export function beamDeflection(i: BeamLift, EA: number, EI: number): { res: FrameResult; pts: [number, number][]; max: number } {
  const res = analyze(beamFrame(i, EA, EI).frame, 12)
  const pts: [number, number][] = []
  for (const m of res.members) for (const st of m.stations) pts.push([st.x, st.uy])
  return { res, pts, max: pts.reduce((a, q) => Math.max(a, Math.abs(q[1])), 0) }
}
/** Tegangan serat tepi penampang persegi akibat M (kNm): M / S dalam MPa. */
export const bendStress = (M: number, b: number, h: number) => M / ((b * h * h) / 6) / 1000
/** Modulus runtuh beton fr = 0,62 √fc′ (MPa). */
export const rupture = (fc: number) => 0.62 * Math.sqrt(fc)
/** Modulus elastisitas beton Ec = 4700 √fc′ (MPa). */
export const ec = (fc: number) => 4700 * Math.sqrt(fc)

// ---------- Tandem lift (dua crane, satu beban) ----------
/** u1, u2 = titik angkat sepanjang beban (dari tengah); e = eksentrisitas titik berat;
 *  d = titik berat di bawah garis titik angkat (+) atau di atasnya (−); th = kemiringan (+ = ujung 2 naik). */
export interface Tandem { W: number; u1: number; u2: number; e: number; d: number; th: number }
export interface TandemOut { ok: boolean; R1: number; R2: number; x1: number; x2: number; xg: number; dh: number }
export function tandem(i: Tandem): TandemOut {
  const c = Math.cos(i.th * RAD), s = Math.sin(i.th * RAD)
  const x1 = i.u1 * c, x2 = i.u2 * c
  const xg = i.e * c + i.d * s
  const R2 = (i.W * (xg - x1)) / (x2 - x1)
  const R1 = i.W - R2
  return { ok: R1 >= 0 && R2 >= 0, R1, R2, x1, x2, xg, dh: (i.u2 - i.u1) * s }
}
/** Kemiringan (°) saat beban crane 2 = R2; null bila titik berat tepat di garis titik angkat. */
export function tiltFor(i: Tandem, R2: number): number | null {
  if (Math.abs(i.d) < 1e-9) return null
  return Math.atan(((R2 / i.W) * (i.u2 - i.u1) - i.e + i.u1) / i.d) / RAD
}

// ---------- Upending (menegakkan elemen dengan crane utama + crane ekor) ----------
/** Koordinat badan: u dari dasar sepanjang sumbu, v tegak lurus sumbu (+ = sisi atas saat rebah).
 *  g = letak titik berat; (um, vm) lug utama; (ut, vt) lug ekor; th = sudut sumbu dari horizontal. */
export interface Upend { W: number; g: number; um: number; vm: number; ut: number; vt: number; th: number }
export interface UpendOut {
  state: 'ok' | 'balik' | 'luar'
  /** beban crane utama dan crane ekor */
  P: number; T: number
  /** posisi horizontal lug utama, lug ekor, titik berat (relatif titik asal badan) */
  xm: number; xt: number; xg: number
}
export const bodyXY = (u: number, v: number, th: number): [number, number] => {
  const c = Math.cos(th * RAD), s = Math.sin(th * RAD)
  return [u * c - v * s, u * s + v * c]
}
export function upend(i: Upend): UpendOut {
  const xm = bodyXY(i.um, i.vm, i.th)[0]
  const xt = bodyXY(i.ut, i.vt, i.th)[0]
  const xg = bodyXY(i.g, 0, i.th)[0]
  const span = xm - xt
  // lug utama, lug ekor, dan titik berat segaris vertikal: seluruh beban di crane utama
  if (Math.abs(span) < 1e-9) return { state: 'ok', P: i.W, T: 0, xm, xt, xg }
  const P = (i.W * (xg - xt)) / span
  const T = i.W - P
  const tol = 1e-9 * i.W
  // sling hanya bisa menarik: begitu satu sling kendur, sling yang lain memikul seluruh W
  if (T < -tol) return { state: 'balik', P: i.W, T: 0, xm, xt, xg }
  if (P < -tol) return { state: 'luar', P: 0, T: i.W, xm, xt, xg }
  return { state: 'ok', P, T, xm, xt, xg }
}
/** Sudut (°) saat titik berat tepat di bawah lug utama (beban ekor nol); null bila tidak terjadi sebelum 90°. */
export function flipAngle(i: Upend): number | null {
  if (i.vm <= 1e-9) return null
  const th = Math.atan2(i.um - i.g, i.vm) / RAD
  return th < 90 ? th : null
}
