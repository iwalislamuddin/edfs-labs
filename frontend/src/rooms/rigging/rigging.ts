// Fisika Room Rigging: sling dua kaki (bridle), sling banyak kaki (3–4, elastis + kendur), spreader beam.
// Satuan: kN, m, derajat. Sudut θ diukur dari vertikal, α = 90° − θ dari horizontal.

export const RAD = Math.PI / 180

// ---------- Sling dua kaki ----------
/** Titik angkat A(−a/2, 0) dan B(+a/2, 0) pada beban; titik berat G(e, −hg); sling L1 ke A, L2 ke B. */
export interface Bridle { a: number; L1: number; L2: number; e: number; hg: number; W: number }
export interface BridleOut {
  /** 'geom' = sling tidak bisa membentuk segitiga; 'kendur' = satu sling tertekan (kendur) */
  state: 'ok' | 'geom' | 'kendur'
  /** posisi hook di sumbu beban */
  xh: number; yh: number
  /** kemiringan beban (°); + = sisi kanan (B) turun */
  beta: number
  T1: number; T2: number
  /** sudut sling terhadap vertikal (°) */
  th1: number; th2: number
  /** komponen horizontal gaya sling = gaya tekan pada beban di antara titik angkat */
  H: number
}

export function bridle(b: Bridle): BridleOut {
  const bad: BridleOut = { state: 'geom', xh: 0, yh: 0, beta: 0, T1: 0, T2: 0, th1: 0, th2: 0, H: 0 }
  if (b.L1 + b.L2 <= b.a + 1e-9 || Math.abs(b.L1 - b.L2) >= b.a - 1e-9) return bad
  const xh = (b.L1 * b.L1 - b.L2 * b.L2) / (2 * b.a)
  const yh = Math.sqrt(Math.max(0, b.L1 * b.L1 - (xh + b.a / 2) ** 2))
  if (yh < 1e-6) return bad
  // arah gravitasi di sumbu beban: dari hook ke titik berat (hook selalu tepat di atas G)
  const vx = b.e - xh
  const vy = -(b.hg + yh)
  const vl = Math.hypot(vx, vy)
  const ux = vx / vl, uy = vy / vl
  const ax = (-b.a / 2 - xh) / b.L1, ay = -yh / b.L1
  const bx = (b.a / 2 - xh) / b.L2, by = -yh / b.L2
  const det = ax * by - ay * bx
  const T1 = (b.W * (ux * by - uy * bx)) / det
  const T2 = (b.W * (ax * uy - ay * ux)) / det
  const th1 = Math.acos(Math.min(1, Math.max(-1, ax * ux + ay * uy))) / RAD
  const th2 = Math.acos(Math.min(1, Math.max(-1, bx * ux + by * uy))) / RAD
  return {
    state: T1 < -1e-9 || T2 < -1e-9 ? 'kendur' : 'ok',
    xh, yh,
    beta: Math.atan2(vx, -vy) / RAD,
    T1, T2, th1, th2,
    H: Math.abs(T1 * Math.sin(th1 * RAD)),
  }
}

/** Panjang L2 agar beban datar (hook tepat di atas G tanpa miring), tinggi hook mengikuti L1. */
export function levelL2(a: number, L1: number, e: number): number | null {
  const y2 = L1 * L1 - (e + a / 2) ** 2
  if (y2 <= 1e-9) return null
  return Math.sqrt(y2 + (a / 2 - e) ** 2)
}

// ---------- Sling banyak kaki ----------
export type V3 = [number, number, number]
export interface LegsIn {
  /** titik angkat pada beban */
  pts: V3[]
  /** hook (harus tepat di atas titik berat) */
  hook: V3
  W: number
  /** kekakuan aksial sling EA (kN); k = EA/L */
  ea?: number
  /** kesalahan panjang tiap sling (m); + = sling lebih pendek dari nominal */
  short?: number[]
}
export interface LegsOut {
  T: number[]
  L: number[]
  /** sudut terhadap vertikal (°) */
  theta: number[]
  slack: boolean[]
  /** keseimbangan terpenuhi */
  ok: boolean
}

function solve3(A: number[][], b: number[]): number[] {
  const M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < 3; c++) {
    let piv = c
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r
    ;[M[c], M[piv]] = [M[piv], M[c]]
    if (Math.abs(M[c][c]) < 1e-300) return [NaN, NaN, NaN]
    for (let r = 0; r < 3; r++) {
      if (r === c) continue
      const f = M[r][c] / M[c][c]
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k]
    }
  }
  return [M[0][3] / M[0][0], M[1][3] / M[1][1], M[2][3] / M[2][2]]
}

/**
 * Beban kaku digantung n sling elastis yang bertemu di satu hook. Rotasi beban terhadap hook tidak
 * memanjangkan sling (orde satu), jadi hanya 3 translasi q yang bekerja:
 *   T_i = k_i (d_i·q + s_i),  Σ T_i d_i = W ẑ   (d_i = arah satuan titik angkat → hook)
 * Sling dengan T < 0 dianggap kendur dan dikeluarkan (iterasi himpunan aktif).
 */
export function solveLegs(i: LegsIn): LegsOut {
  const n = i.pts.length
  const d: V3[] = []
  const L: number[] = []
  for (const p of i.pts) {
    const v: V3 = [i.hook[0] - p[0], i.hook[1] - p[1], i.hook[2] - p[2]]
    const l = Math.hypot(v[0], v[1], v[2])
    L.push(l)
    d.push([v[0] / l, v[1] / l, v[2] / l])
  }
  const k = L.map((l) => (i.ea ?? 1) / l)
  const s = i.short ?? L.map(() => 0)
  const eps = 1e-10 * Math.max(...k)
  const active = L.map(() => true)
  let T = L.map(() => 0)
  for (let it = 0; it < n; it++) {
    const K = [[eps, 0, 0], [0, eps, 0], [0, 0, eps]]
    const rhs = [0, 0, i.W]
    for (let j = 0; j < n; j++) {
      if (!active[j]) continue
      for (let r = 0; r < 3; r++) {
        rhs[r] -= k[j] * (s[j] ?? 0) * d[j][r]
        for (let c = 0; c < 3; c++) K[r][c] += k[j] * d[j][r] * d[j][c]
      }
    }
    const q = solve3(K, rhs)
    T = L.map((_, j) => (active[j] ? k[j] * (d[j][0] * q[0] + d[j][1] * q[1] + d[j][2] * q[2] + (s[j] ?? 0)) : 0))
    let worst = -1
    for (let j = 0; j < n; j++) if (active[j] && T[j] < -1e-9 * i.W && (worst < 0 || T[j] < T[worst])) worst = j
    if (worst < 0) break
    active[worst] = false
  }
  const res = [0, 0, -i.W]
  for (let j = 0; j < n; j++) for (let r = 0; r < 3; r++) res[r] += T[j] * d[j][r]
  const ok = T.every((x) => Number.isFinite(x) && x > -1e-6 * i.W) && Math.hypot(res[0], res[1], res[2]) < 1e-5 * i.W
  return { T, L, theta: d.map((v) => Math.acos(Math.min(1, v[2])) / RAD), slack: active.map((x, j) => !x || T[j] < 1e-7 * i.W), ok }
}

// ---------- Spreader beam ----------
/** Balok spreader sepanjang a, sling bawah vertikal ke beban, sling atas dari ujung balok ke hook setinggi h. */
export interface Spreader { W: number; Wb: number; a: number; h: number; e: number }
export interface SpreaderOut {
  state: 'ok' | 'kendur'
  /** sling bawah (vertikal) kiri/kanan */
  V1: number; V2: number
  /** posisi hook dari tengah balok (di atas titik berat gabungan) */
  xc: number
  /** sling atas kiri/kanan dan sudutnya terhadap horizontal (°) */
  T1: number; T2: number; al1: number; al2: number
  /** gaya tekan balok */
  C: number
  hook: number
}
export function spreader(s: Spreader): SpreaderOut {
  const V1 = (s.W * (s.a / 2 - s.e)) / s.a
  const V2 = (s.W * (s.a / 2 + s.e)) / s.a
  const U1 = V1 + s.Wb / 2
  const U2 = V2 + s.Wb / 2
  const xc = (s.W * s.e) / (s.W + s.Wb)
  const al1 = Math.atan2(s.h, s.a / 2 + xc)
  const al2 = Math.atan2(s.h, s.a / 2 - xc)
  return {
    state: V1 < -1e-9 || V2 < -1e-9 ? 'kendur' : 'ok',
    V1, V2, xc,
    T1: U1 / Math.sin(al1), T2: U2 / Math.sin(al2), al1: al1 / RAD, al2: al2 / RAD,
    C: (U1 * (s.a / 2 + xc)) / s.h,
    hook: s.W + s.Wb,
  }
}

/** Beban tekuk Euler batang sendi–sendi (kN); E dalam kPa, I dalam m⁴. */
export const euler = (E: number, I: number, L: number) => (Math.PI * Math.PI * E * I) / (L * L)
/** Baja: E = 200 GPa. */
export const E_STEEL = 200e6
