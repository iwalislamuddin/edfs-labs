// Fisika Room Crane Stability: mobile crane di atas outrigger (guling), tower crane (fondasi), reaksi outrigger.
// Satuan: kN, m, derajat. x = arah boom/jib dari sumbu putar, z = ke atas dari muka tanah.

export const RAD = Math.PI / 180

// ---------- Mobile crane ----------
/** Geometri tetap crane (m) dan berat boom per meter (kN/m). */
export const GEO = { xf: 1.0, zf: 2.2, xc: -0.3, zc: 1.3, xcw: -3.4, zcw: 2.1, wbm: 1.5 }
/** Kapasitas izin = fraksi beban guling (crane di atas outrigger, ASME B30.5: 85%). */
export const RATED = 0.85

export interface Mobile {
  W: number
  /** panjang boom dan sudutnya dari horizontal */
  L: number; phi: number
  /** jarak outrigger searah boom */
  b: number
  /** berat crane (carrier + superstruktur) dan kontra-berat */
  Wc: number; Wcw: number
  /** kemiringan tanah ke arah beban (°) */
  tilt: number
}
export interface Part { name: 'crane' | 'cw' | 'boom' | 'load'; w: number; x: number; z: number }
export interface MobileOut {
  /** radius kerja (datar) dan tinggi ujung boom */
  R: number; tipZ: number
  /** lengan beban terhadap sumbu putar termasuk efek kemiringan */
  Reff: number
  N: number
  /** momen terhadap sumbu putar (+ ke arah beban) */
  Mc: number
  /** reaksi outrigger depan (sisi beban) dan belakang */
  Rf: number; Rr: number
  /** momen penahan dan momen guling terhadap outrigger depan */
  Ms: number; Mo: number
  /** beban guling dan kapasitas izin pada radius ini */
  Wtip: number; rated: number
  /** 'over' = melewati kapasitas izin, 'tip' = terguling ke depan, 'back' = terguling ke belakang */
  state: 'ok' | 'over' | 'tip' | 'back'
}

export const boomTip = (m: Pick<Mobile, 'L' | 'phi'>) => ({ x: GEO.xf + m.L * Math.cos(m.phi * RAD), z: GEO.zf + m.L * Math.sin(m.phi * RAD) })

/** Bagian-bagian berbobot; beban bekerja di ujung boom (tali angkat vertikal). */
export function parts(m: Mobile): Part[] {
  const tip = boomTip(m)
  return [
    { name: 'crane', w: m.Wc, x: GEO.xc, z: GEO.zc },
    { name: 'cw', w: m.Wcw, x: GEO.xcw, z: GEO.zcw },
    { name: 'boom', w: GEO.wbm * m.L, x: (GEO.xf + tip.x) / 2, z: (GEO.zf + tip.z) / 2 },
    { name: 'load', w: m.W, x: tip.x, z: tip.z },
  ]
}

export function mobile(m: Mobile): MobileOut {
  const c = Math.cos(m.tilt * RAD), s = Math.sin(m.tilt * RAD)
  // lengan horizontal terhadap sumbu putar di muka tanah saat tanah miring ke arah beban
  const arm = (p: Part) => p.x * c + p.z * s
  const ps = parts(m)
  const xf = (m.b / 2) * c
  let N = 0, Mc = 0, Ms = 0, MoSelf = 0
  for (const p of ps) {
    N += p.w
    Mc += p.w * arm(p)
    if (p.name === 'load') continue
    const a = arm(p) - xf
    if (a < 0) Ms += -p.w * a
    else MoSelf += p.w * a
  }
  const load = ps[3]
  const aL = arm(load) - xf
  const Wtip = aL > 1e-9 ? Math.max(0, (Ms - MoSelf) / aL) : Infinity
  const Rf = (Mc + N * xf) / (2 * xf)
  const Rr = N - Rf
  const rated = RATED * Wtip
  return {
    R: load.x, tipZ: load.z, Reff: arm(load), N, Mc, Rf, Rr, Ms, Mo: MoSelf + m.W * Math.max(0, aL), Wtip, rated,
    state: Rf < 0 ? 'back' : Rr < 0 ? 'tip' : m.W > rated ? 'over' : 'ok',
  }
}

// ---------- Tower crane ----------
/** Berat per meter jib, kontra-jib, menara (kN/m); troli + kait (kN); tebal fondasi (m); beton (kN/m³). */
export const TW = { wj: 1.0, wcj: 1.4, wt: 1.8, trolley: 5, D: 1.5, gc: 24 }
export interface Tower {
  W: number
  /** radius troli */
  r: number
  Lj: number; Lc: number
  Wcw: number
  H: number
  /** lebar fondasi persegi B × B */
  B: number
  /** gaya angin resultan (kN, + ke arah jib) di 2/3 tinggi menara */
  wind: number
}
export interface TowerOut {
  N: number
  /** momen di dasar fondasi (+ ke arah jib) */
  M: number
  e: number
  /** faktor keamanan guling N(B/2)/|M| */
  fs: number
  qmax: number; qmin: number
  /** panjang bidang kontak tanah */
  contact: number
  Wf: number
  state: 'ok' | 'angkat' | 'guling'
}
/** N dan M tanpa beban angkat (troli tetap di r). */
function towerBase(t: Tower) {
  const Wf = TW.gc * t.B * t.B * TW.D
  const n0 = TW.trolley + TW.wj * t.Lj + TW.wcj * t.Lc + TW.wt * t.H + t.Wcw + Wf
  const m0 = TW.trolley * t.r + (TW.wj * t.Lj * t.Lj) / 2 - (TW.wcj * t.Lc * t.Lc) / 2 - t.Wcw * (t.Lc - 1) + t.wind * ((2 * t.H) / 3 + TW.D)
  return { n0, m0, Wf }
}
export function tower(t: Tower): TowerOut {
  const { n0, m0, Wf } = towerBase(t)
  const N = n0 + t.W
  const M = m0 + t.W * t.r
  const e = M / N
  const ae = Math.abs(e)
  const fs = ae < 1e-12 ? Infinity : t.B / 2 / ae
  let qmax = 0, qmin = 0, contact = t.B
  let state: TowerOut['state'] = 'ok'
  if (ae >= t.B / 2) {
    state = 'guling'
    contact = 0
    qmax = Infinity
  } else if (ae <= t.B / 6) {
    qmax = (N / (t.B * t.B)) * (1 + (6 * ae) / t.B)
    qmin = (N / (t.B * t.B)) * (1 - (6 * ae) / t.B)
  } else {
    state = 'angkat'
    contact = 3 * (t.B / 2 - ae)
    qmax = (2 * N) / (contact * t.B)
  }
  return { N, M, e, fs, qmax, qmin, contact, Wf, state }
}
/** Beban izin pada radius r agar |e| ≤ c·B ke arah jib (c = 1/3 → FS guling 1,5; c = 1/6 → tanpa angkat). */
export function towerAllow(t: Tower, r: number, c: number): number {
  const { n0, m0 } = towerBase({ ...t, r })
  const lim = c * t.B
  if (r <= lim + 1e-9) return Infinity
  return Math.max(0, (lim * n0 - m0) / (r - lim))
}
/** Kontra-berat yang membuat momen tanpa beban = −momen dengan beban (angin diabaikan). */
export function balanceCw(t: Tower): number {
  const { m0 } = towerBase({ ...t, Wcw: 0, wind: 0 })
  return (m0 + (t.W * t.r) / 2) / (t.Lc - 1)
}

// ---------- Reaksi outrigger (tampak atas) ----------
/** Sudut: 0 = (+x,+y) depan-kiri, 1 = (+x,−y) depan-kanan, 2 = (−x,−y), 3 = (−x,+y). */
export const corners = (sx: number, sy: number): [number, number][] => [[sx / 2, sy / 2], [sx / 2, -sy / 2], [-sx / 2, -sy / 2], [-sx / 2, sy / 2]]
export interface OutOut { R: number[]; lifted: boolean[]; state: 'ok' | 'angkat' | 'guling' }
/**
 * Rangka kaku di atas 4 outrigger: distribusi bidang R_i = N/4 + Mx·x_i/Σx² + My·y_i/Σy².
 * Bila satu reaksi negatif, outrigger itu terangkat dan tiga sisanya dihitung dengan statika.
 * psi = sudut putar boom dari arah +x (°); M = momen terhadap sumbu putar searah boom.
 */
export function outriggers(N: number, M: number, psi: number, sx: number, sy: number): OutOut {
  const pts = corners(sx, sy)
  const Mx = M * Math.cos(psi * RAD), My = M * Math.sin(psi * RAD)
  let R = pts.map(([x, y]) => N / 4 + (Mx * x) / (sx * sx) + (My * y) / (sy * sy))
  const lifted = [false, false, false, false]
  const tol = -1e-9 * N
  let worst = 0
  R.forEach((v, j) => { if (v < R[worst]) worst = j })
  if (R[worst] >= tol) return { R, lifted, state: 'ok' }
  lifted[worst] = true
  const k = [0, 1, 2, 3].filter((j) => j !== worst)
  // ΣR = N, ΣR·x = Mx, ΣR·y = My  (Cramer 3×3)
  const A = [[1, 1, 1], k.map((j) => pts[j][0]), k.map((j) => pts[j][1])]
  const det3 = (m: number[][]) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0])
  const D = det3(A)
  const rhs = [N, Mx, My]
  const sol = [0, 1, 2].map((c) => det3(A.map((row, r) => row.map((v, cc) => (cc === c ? rhs[r] : v)))) / D)
  R = [0, 0, 0, 0]
  k.forEach((j, idx) => (R[j] = sol[idx]))
  return { R, lifted, state: sol.some((v) => v < tol) ? 'guling' : 'angkat' }
}
