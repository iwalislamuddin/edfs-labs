// Kabel & pelengkung tiga sendi — fisika murni (tanpa DOM). Satuan kN, m. Sumbu x ke kanan, y ke atas.
//
// Kabel: tumpuan A (0, 0) dan B (L, d). Sag f = jarak vertikal talibusur–kabel di tengah bentang.
//   Beban merata horizontal → parabola, berat sendiri → katenari, beban terpusat → poligon funikular.
//   Untuk beban gravitasi apa pun: y(x) = d·x/L − M0(x)/H dengan M0 = momen balok sederhana, H = M0(L/2)/f.
// Pelengkung tiga sendi: A (0, 0), B (L, 0), sendi puncak C (L/2, f). H = M0(L/2)/f,
//   M(x) = M0 − H·y, V = V0 cosφ − H sinφ, N = −(V0 sinφ + H cosφ)  (N tarik +, tekan −; M + = serat bawah tertarik).
import { analyze, type Frame } from '../../lab/frame2d'

export interface PointLoad {
  a: number // jarak dari tumpuan kiri (m)
  P: number // kN ke bawah
}
/** Beban gravitasi pada proyeksi horizontal: merata q pada [c1, c2] + beban terpusat. */
export interface Loading {
  L: number
  q: number
  c1: number
  c2: number
  pts: PointLoad[]
}

const wUni = (l: Loading, x: number) => (l.q === 0 ? 0 : Math.max(0, Math.min(x, l.c2) - l.c1))
export const totalLoad = (l: Loading) => l.q * (l.c2 - l.c1) + l.pts.reduce((s, p) => s + p.P, 0)

/** Reaksi vertikal di A pada balok sederhana (bentang L) akibat beban. */
export function reactionA0(l: Loading) {
  let m = l.q * (l.c2 - l.c1) * (l.L - (l.c1 + l.c2) / 2)
  for (const p of l.pts) m += p.P * (l.L - p.a)
  return m / l.L
}
/** Gaya geser balok sederhana V0(x) (positif ke atas di kiri). */
export function beamV0(l: Loading, x: number) {
  let v = reactionA0(l) - l.q * wUni(l, x)
  for (const p of l.pts) if (x > p.a) v -= p.P
  return v
}
/** Momen balok sederhana M0(x) (positif = sagging). */
export function beamM0(l: Loading, x: number) {
  const w = wUni(l, x)
  let m = reactionA0(l) * x - l.q * w * (x - l.c1 - w / 2)
  for (const p of l.pts) if (x > p.a) m -= p.P * (x - p.a)
  return m
}

/** Pemecah sistem linear n×n (eliminasi Gauss, pivot parsial). Mengembalikan null bila singular. */
export function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length
  const M = A.map((r, i) => [...r, b[i]])
  for (let c = 0; c < n; c++) {
    let p = c
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r
    if (Math.abs(M[p][c]) < 1e-12) return null
    ;[M[c], M[p]] = [M[p], M[c]]
    for (let r = c + 1; r < n; r++) {
      const f = M[r][c] / M[c][c]
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]
    }
  }
  const x = new Array<number>(n).fill(0)
  for (let r = n - 1; r >= 0; r--) {
    let s = M[r][n]
    for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]
    x[r] = s / M[r][r]
  }
  return x
}

/* ============================== KABEL ============================== */

export type CableKind = 'merata' | 'berat' | 'terpusat'

export interface CableIn {
  kind: CableKind
  L: number
  d: number // B lebih tinggi dari A sebesar d (boleh negatif)
  f: number // sag di x = L/2 terhadap talibusur
  q: number // kN/m proyeksi horizontal (merata)
  w: number // kN/m panjang kabel (berat sendiri)
  pts: PointLoad[]
}

export interface Cable {
  kind: CableKind
  L: number
  d: number
  f: number
  H: number
  VA: number
  VB: number
  TA: number
  TB: number
  Tmax: number
  xTmax: number // 0 atau L (tumpuan yang lebih tinggi/curam)
  S: number // panjang kabel
  W: number // beban total
  xLow: number
  yLow: number
  y: (x: number) => number
  slope: (x: number) => number
  T: (x: number) => number
  verts: [number, number][] // poligon funikular (terpusat), selain itu kosong
  a: number // parameter katenari H/w (0 bila bukan)
  x0: number
}

const asinh = Math.asinh
const gInt = (u: number) => u * Math.sqrt(1 + u * u) + asinh(u)

export function polylineLength(pts: [number, number][]) {
  let s = 0
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  return s
}

export function solveCable(c: CableIn): Cable {
  const { L, d, f } = c
  if (c.kind === 'berat') return solveCatenary(c)
  const pts = [...c.pts].sort((p, q) => p.a - q.a)
  const ld: Loading = c.kind === 'merata' ? { L, q: c.q, c1: 0, c2: L, pts: [] } : { L, q: 0, c1: 0, c2: 0, pts }
  const H = beamM0(ld, L / 2) / f
  const VA0 = reactionA0(ld)
  const W = totalLoad(ld)
  const y = (x: number) => (d * x) / L - beamM0(ld, x) / H
  const slope = (x: number) => d / L - beamV0(ld, x) / H
  const T = (x: number) => H * Math.sqrt(1 + slope(x) ** 2)
  const VA = VA0 - (H * d) / L
  const VB = W - VA
  let S: number
  let verts: [number, number][] = []
  let xLow: number
  if (c.kind === 'merata') {
    const u0 = slope(0)
    const k = c.q / H
    S = (gInt(u0 + k * L) - gInt(u0)) / (2 * k)
    xLow = Math.min(L, Math.max(0, -u0 / k))
  } else {
    const xs = [0, ...pts.map((p) => p.a), L]
    verts = xs.map((x) => [x, y(x)])
    S = polylineLength(verts)
    xLow = verts.reduce((b, v) => (v[1] < b[1] ? v : b), verts[0])[0]
  }
  const TA = Math.hypot(H, VA)
  const TB = Math.hypot(H, VB)
  return { kind: c.kind, L, d, f, H, VA, VB, TA, TB, Tmax: Math.max(TA, TB), xTmax: TB >= TA ? L : 0, S, W, xLow, yLow: y(xLow), y, slope, T, verts, a: 0, x0: 0 }
}

/** Katenari y = a·cosh((x − x0)/a) + c dengan sag tengah bentang = f; a = H/w dicari dengan bisection. */
function solveCatenary(c: CableIn): Cable {
  const { L, d, f, w } = c
  const x0f = (a: number) => L / 2 - a * asinh(d / (2 * a * Math.sinh(L / (2 * a))))
  // bentuk stabil: cosh(u) − cosh(v) = 2 sinh((u+v)/2) sinh((u−v)/2)
  const yRel = (a: number, x: number) => 2 * a * Math.sinh((x - 2 * x0f(a)) / (2 * a)) * Math.sinh(x / (2 * a))
  const sag = (a: number) => d / 2 - yRel(a, L / 2)
  let lo = Math.log(L / 400)
  let hi = Math.log(L * 1e4)
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2
    if (sag(Math.exp(mid)) > f) lo = mid // sag terlalu besar → a harus lebih besar
    else hi = mid
  }
  const a = Math.exp((lo + hi) / 2)
  const x0 = x0f(a)
  const H = w * a
  const y = (x: number) => yRel(a, x)
  const slope = (x: number) => Math.sinh((x - x0) / a)
  const T = (x: number) => H * Math.cosh((x - x0) / a)
  const VA = H * Math.sinh(x0 / a)
  const VB = H * Math.sinh((L - x0) / a)
  const S = a * (Math.sinh((L - x0) / a) + Math.sinh(x0 / a))
  const TA = T(0)
  const TB = T(L)
  const xLow = Math.min(L, Math.max(0, x0))
  return { kind: 'berat', L, d, f, H, VA, VB, TA, TB, Tmax: Math.max(TA, TB), xTmax: TB >= TA ? L : 0, S, W: w * S, xLow, yLow: y(xLow), y, slope, T, verts: [], a, x0 }
}

/** Titik-titik x untuk menggambar/plot (seragam + dua sisi tiap beban terpusat). */
export function sampleXs(L: number, n: number, jumps: number[] = []) {
  const xs: number[] = []
  for (let i = 0; i <= n; i++) xs.push((L * i) / n)
  for (const a of jumps) xs.push(Math.max(0, a - 1e-9), Math.min(L, a + 1e-9))
  return xs.sort((p, q) => p - q)
}

export interface CableMeasure {
  H: number
  VA: number
  VB: number
  Tmax: number
  S: number
  seg: { x: number; T: number }[] // gaya tiap segmen di titik tengah (x)
  nSeg: number
}

/**
 * "Terukur": kabel dimodelkan sebagai rantai batang (poligon titik-titik pada kurva) pada solver kekakuan frame2d —
 * tumpuan sendi, beban pada simpul, EA besar dan EI sangat kecil (kabel tak punya kekakuan lentur). Geometri funikular
 * sehingga momen ≈ 0 dan gaya aksial = tarikan kabel. Parabola: simpul berjarak x sama + beban tributari q·Δx → eksak.
 * Katenari: beban simpul = w × setengah panjang busur di kiri/kanan → hampiran O(Δ²). Panjang S: poligon halus 1500 titik.
 */
export function measureCable(cb: Cable, c: CableIn): CableMeasure | null {
  const L = cb.L
  let xs: number[]
  const P = new Map<number, number>()
  if (cb.kind === 'terpusat') {
    xs = [0]
    for (const p of [...c.pts].sort((a, b) => a.a - b.a)) {
      if (p.a - xs[xs.length - 1] < 1e-6) {
        if (xs.length > 1) P.set(xs.length - 1, (P.get(xs.length - 1) ?? 0) + p.P)
        continue
      }
      xs.push(p.a)
      P.set(xs.length - 1, p.P)
    }
    if (L - xs[xs.length - 1] < 1e-6) xs.pop()
    xs.push(L)
  } else {
    const n = cb.kind === 'merata' ? 24 : 40
    xs = Array.from({ length: n + 1 }, (_, k) => (L * k) / n)
  }
  const ys = xs.map((x) => cb.y(x))
  const n = xs.length - 1
  const len = (k: number) => Math.hypot(xs[k + 1] - xs[k], ys[k + 1] - ys[k])
  const nodeLoads: { node: number; fy: number }[] = []
  // k = 0 dan n: beban setengah segmen terakhir langsung masuk ke tumpuan (ikut dalam reaksi)
  for (let k = 0; k <= n; k++) {
    const xl = k > 0 ? xs[k] - xs[k - 1] : 0
    const xr = k < n ? xs[k + 1] - xs[k] : 0
    let v = 0
    if (cb.kind === 'merata') v = (c.q * (xl + xr)) / 2
    else if (cb.kind === 'berat') v = (c.w * ((k > 0 ? len(k - 1) : 0) + (k < n ? len(k) : 0))) / 2
    else v = P.get(k) ?? 0
    if (v) nodeLoads.push({ node: k, fy: -v })
  }
  const fr: Frame = {
    nodes: xs.map((x, k) => ({ x, y: ys[k] })),
    members: Array.from({ length: n }, (_, k) => ({ i: k, j: k + 1, kind: 'frame' as const, EA: 1e5, EI: 1 })),
    supports: [
      { node: 0, ux: true, uy: true },
      { node: n, ux: true, uy: true },
    ],
    nodeLoads,
  }
  const r = analyze(fr, 1)
  if (!r.ok) return null
  const seg = r.members.map((m, k) => ({ x: (xs[k] + xs[k + 1]) / 2, T: Math.max(m.stations[0].N, m.stations[m.stations.length - 1].N) }))
  const rA = r.reactions.find((q) => q.node === 0)!
  const rB = r.reactions.find((q) => q.node === n)!
  const Tmax = Math.max(Math.hypot(rA.rx, rA.ry), Math.hypot(rB.rx, rB.ry)) // tarikan di tumpuan
  const fine: [number, number][] = sampleXs(L, 1500).map((x) => [x, cb.y(x)])
  return { H: Math.abs(rA.rx), VA: rA.ry, VB: rB.ry, Tmax, S: polylineLength(fine), seg, nSeg: n }
}

/* ============================ PELENGKUNG ============================ */

export type ArchShape = 'parabola' | 'lingkaran'

export interface ArchIn {
  shape: ArchShape
  L: number
  f: number
  load: Loading
}

export interface ArchGeom {
  R: number // jari-jari (lingkaran), 0 untuk parabola
  y: (x: number) => number
  dy: (x: number) => number
}

export function archGeom(shape: ArchShape, L: number, f: number): ArchGeom {
  if (shape === 'parabola') {
    return { R: 0, y: (x) => (4 * f * x * (L - x)) / (L * L), dy: (x) => (4 * f * (L - 2 * x)) / (L * L) }
  }
  const R = (L * L) / 4 + f * f
  const r = R / (2 * f)
  const root = (x: number) => Math.sqrt(Math.max(1e-12, r * r - (x - L / 2) ** 2))
  return { R: r, y: (x) => root(x) - (r - f), dy: (x) => -(x - L / 2) / root(x) }
}

export interface Arch {
  H: number
  VA: number
  VB: number
  W: number
  M0half: number
  geom: ArchGeom
  y: (x: number) => number
  phi: (x: number) => number
  M0: (x: number) => number
  yt: (x: number) => number // garis tekan = M0/H
  M: (x: number) => number
  V: (x: number) => number
  N: (x: number) => number
}

export function solveArch(a: ArchIn): Arch {
  const { L, f, load } = a
  const geom = archGeom(a.shape, L, f)
  const M0half = beamM0(load, L / 2)
  const H = M0half / f
  const VA = reactionA0(load)
  const W = totalLoad(load)
  const phi = (x: number) => Math.atan(geom.dy(x))
  return {
    H,
    VA,
    VB: W - VA,
    W,
    M0half,
    geom,
    y: geom.y,
    phi,
    M0: (x) => beamM0(load, x),
    yt: (x) => beamM0(load, x) / H,
    M: (x) => beamM0(load, x) - H * geom.y(x),
    V: (x) => beamV0(load, x) * Math.cos(phi(x)) - H * Math.sin(phi(x)),
    N: (x) => -(beamV0(load, x) * Math.sin(phi(x)) + H * Math.cos(phi(x))),
  }
}

/** Posisi stasiun diagram: seragam + dua sisi tiap beban terpusat dan ujung beban merata sebagian. */
export function archXs(a: ArchIn, n = 120) {
  const j = a.load.pts.map((p) => p.a)
  if (a.load.q !== 0 && a.load.c2 < a.load.L) j.push(a.load.c2)
  return sampleXs(a.load.L, n, j)
}

export interface ArchNum {
  Ax: number
  Ay: number
  Bx: number
  By: number
  M: number[]
  V: number[]
  N: number[]
}

/**
 * Pembanding numerik: empat reaksi dari empat persamaan keseimbangan (ΣFx, ΣFy, ΣM_A, momen di sendi puncak = 0)
 * dengan beban merata diintegrasi per jalur (strip) — tanpa rumus H = M0/f. Gaya dalam tiap penampang dari benda
 * bebas sebelah kiri (resultan reaksi A + beban di kiri) diuraikan ke arah singgung/normal sumbu pelengkung.
 */
export function archNumeric(a: ArchIn, xs: number[], strips = 2000): ArchNum | null {
  const { L, f, load } = a
  const geom = archGeom(a.shape, L, f)
  const dw = (load.c2 - load.c1) / strips
  const pieces: { s0: number; s1: number }[] = []
  if (load.q !== 0) for (let i = 0; i < strips; i++) pieces.push({ s0: load.c1 + i * dw, s1: load.c1 + (i + 1) * dw })
  /** jumlah beban W dan momen Σ P·x di kiri potongan x */
  const left = (x: number) => {
    let W = 0
    let Mx = 0
    for (const s of pieces) {
      const wd = Math.min(s.s1, x) - s.s0
      if (wd <= 0) continue
      const P = load.q * wd
      W += P
      Mx += P * (s.s0 + wd / 2)
    }
    for (const p of load.pts) {
      if (p.a < x) {
        W += p.P
        Mx += p.P * p.a
      }
    }
    return { W, Mx }
  }
  const all = left(L + 1)
  const half = left(L / 2)
  // [Ax, Ay, Bx, By]
  const sol = solveLinear(
    [
      [1, 0, 1, 0],
      [0, 1, 0, 1],
      [0, 0, 0, L],
      [f, -L / 2, 0, 0],
    ],
    [0, all.W, all.Mx, -(half.W * (L / 2) - half.Mx)],
  )
  if (!sol) return null
  const [Ax, Ay, Bx, By] = sol
  const M: number[] = []
  const V: number[] = []
  const N: number[] = []
  for (const x of xs) {
    const { W, Mx } = left(x)
    const ph = Math.atan(geom.dy(x))
    const Rx = Ax
    const Ry = Ay - W
    N.push(-(Rx * Math.cos(ph) + Ry * Math.sin(ph)))
    V.push(-Rx * Math.sin(ph) + Ry * Math.cos(ph))
    M.push(x * Ay - geom.y(x) * Ax - (x * W - Mx))
  }
  return { Ax, Ay, Bx, By, M, V, N }
}

export interface Extremes {
  Mmax: number
  xMmax: number
  Mmin: number
  xMmin: number
  Nmin: number // tekan terbesar (paling negatif)
  xNmin: number
  Nmax: number
  Vabs: number
  xVabs: number
}

export function extremes(xs: number[], M: number[], N: number[], V: number[]): Extremes {
  const e: Extremes = { Mmax: -Infinity, xMmax: 0, Mmin: Infinity, xMmin: 0, Nmin: Infinity, xNmin: 0, Nmax: -Infinity, Vabs: 0, xVabs: 0 }
  xs.forEach((x, i) => {
    if (M[i] > e.Mmax) ((e.Mmax = M[i]), (e.xMmax = x))
    if (M[i] < e.Mmin) ((e.Mmin = M[i]), (e.xMmin = x))
    if (N[i] < e.Nmin) ((e.Nmin = N[i]), (e.xNmin = x))
    if (N[i] > e.Nmax) e.Nmax = N[i]
    if (Math.abs(V[i]) > e.Vabs) ((e.Vabs = Math.abs(V[i])), (e.xVabs = x))
  })
  return e
}
