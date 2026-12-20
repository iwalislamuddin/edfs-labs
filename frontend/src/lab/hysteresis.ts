// Model histeresis gaya–perpindahan 1D (pegas nonlinier) untuk elemen/SDOF:
// elastis, bilinear kinematik (α = 0 → elastis–plastis sempurna), Takeda (kekakuan bongkar menurun,
// beban ulang menuju puncak terdahulu) dan Takeda + pinching (beban ulang lewat titik jepit κ·F).
// Dipakai Room Hysteresis; umum untuk SDOF inelastis lain.

export type HystModel = 'elastic' | 'bilinear' | 'takeda' | 'pinching'

export interface HystParams {
  model: HystModel
  /** Kekakuan awal. */
  k: number
  /** Gaya leleh. */
  Fy: number
  /** Rasio kekakuan pasca-leleh. */
  alpha: number
  /** Eksponen penurunan kekakuan bongkar Takeda: ku = k·(uy/um)^β. */
  beta?: number
  /** Faktor jepit (pinching): gaya titik jepit = κ·F puncak (1 = tanpa jepit). */
  kappa?: number
}

interface Pt {
  u: number
  F: number
}

export interface HystState {
  u: number
  F: number
  /** Arah pembebanan terakhir (+1/−1, 0 = belum bergerak). */
  dir: number
  /** Puncak terjauh tiap sisi (minimal titik leleh). */
  pos: Pt
  neg: Pt
  /** Lintasan aktif (polyline monoton searah dir), sesudahnya selubung. */
  path: Pt[]
  /** Sudah pernah leleh. */
  yielded: boolean
}

export const uy = (p: HystParams) => p.Fy / p.k

export function hystInit(p: HystParams): HystState {
  const y = uy(p)
  return { u: 0, F: 0, dir: 0, pos: { u: y, F: p.Fy }, neg: { u: -y, F: -p.Fy }, path: [], yielded: false }
}

/** Selubung (backbone) bilinear monoton. */
export function backbone(p: HystParams, u: number) {
  const y = uy(p)
  if (Math.abs(u) <= y) return p.k * u
  return Math.sign(u) * (p.Fy + p.alpha * p.k * (Math.abs(u) - y))
}

/** Kekakuan bongkar Takeda pada sisi dengan puncak um. */
function kUnload(p: HystParams, um: number) {
  const y = uy(p)
  const b = p.beta ?? 0.4
  return p.k * Math.min(1, (y / Math.max(Math.abs(um), y)) ** b)
}

/** Interpolasi gaya pada lintasan monoton (arah d), lalu selubung. */
function onPath(p: HystParams, path: Pt[], d: number, u: number) {
  for (let i = 0; i + 1 < path.length; i++) {
    const a = path[i]
    const b = path[i + 1]
    if ((u - b.u) * d <= 0) {
      const s = b.u === a.u ? 1 : (u - a.u) / (b.u - a.u)
      return a.F + s * (b.F - a.F)
    }
  }
  return backbone(p, u)
}

/** Membangun lintasan peak-oriented dari keadaan sekarang untuk arah d. */
function buildPath(p: HystParams, s: HystState, d: number): Pt[] {
  const tgt = d > 0 ? s.pos : s.neg
  const pts: Pt[] = [{ u: s.u, F: s.F }]
  let u0 = s.u
  if (s.F * d < 0) {
    // bongkar menuju F = 0 dengan kekakuan bongkar sisi gaya sekarang
    const ku = kUnload(p, s.F > 0 ? s.pos.u : s.neg.u)
    u0 = s.u - s.F / ku
    pts.push({ u: u0, F: 0 })
  } else if ((tgt.u - s.u) * d <= 0) {
    // sudah melewati puncak: lanjut di selubung
    return pts
  }
  const kap = p.model === 'pinching' ? (p.kappa ?? 0.3) : 1
  if (kap < 1 && s.F * d <= 0) {
    const kt = kUnload(p, tgt.u)
    const pu = tgt.u - ((1 - kap) * tgt.F) / kt
    if ((pu - u0) * d > 0) pts.push({ u: pu, F: kap * tgt.F })
  }
  if ((tgt.u - pts[pts.length - 1].u) * d > 0) pts.push({ u: tgt.u, F: tgt.F })
  return pts
}

/** Satu langkah perpindahan ke u (langkah kecil). Mengubah s, mengembalikan gaya. */
export function hystStep(p: HystParams, s: HystState, u: number): number {
  const du = u - s.u
  if (du === 0) return s.F
  const d = Math.sign(du)
  if (p.model === 'elastic') {
    s.u = u
    s.F = p.k * u
    s.dir = d
    return s.F
  }
  if (p.model === 'bilinear') {
    const fy = (1 - p.alpha) * p.Fy
    const ak = p.alpha * p.k
    const trial = s.F + p.k * du
    s.F = Math.max(ak * u - fy, Math.min(ak * u + fy, trial))
    if (Math.abs(s.F) >= p.Fy - 1e-9 * p.Fy) s.yielded = true
    s.u = u
    s.dir = d
    return s.F
  }
  // Takeda / pinching (peak-oriented)
  if (d !== s.dir || s.path.length === 0) {
    s.path = buildPath(p, s, d)
    s.dir = d
  }
  // lintasan kosong: elastis dari titik sekarang; lalu dibatasi selubung di sisi luar
  let F = s.path.length > 1 ? onPath(p, s.path, d, u) : s.F + p.k * du
  const y0 = uy(p)
  if (d > 0 && u > y0) F = Math.min(F, backbone(p, u))
  if (d < 0 && u < -y0) F = Math.max(F, backbone(p, u))
  s.u = u
  s.F = F
  // perbarui puncak bila berada di selubung melewati puncak lama
  const y = uy(p)
  if (u > s.pos.u && u > y) {
    s.pos = { u, F: backbone(p, u) }
    s.yielded = true
  }
  if (u < s.neg.u && u < -y) {
    s.neg = { u, F: backbone(p, u) }
    s.yielded = true
  }
  return F
}

/** Langkah dengan pembagian otomatis agar tiap sub-langkah ≤ uy/50. */
export function hystMove(p: HystParams, s: HystState, u: number): number {
  const maxDu = uy(p) / 50
  const n = Math.max(1, Math.ceil(Math.abs(u - s.u) / maxDu))
  const u0 = s.u
  let F = s.F
  for (let i = 1; i <= n; i++) F = hystStep(p, s, u0 + ((u - u0) * i) / n)
  return F
}

/** Protokol beban siklik kuasi-statik: amplitudo (kelipatan uy), tiap amplitudo `reps` siklus. */
export function protocolLevels(muMax: number): number[] {
  const base = [0.5, 1, 1.5, 2, 3, 4, 6, 8, 10, 12]
  const out = base.filter((m) => m < muMax - 1e-9)
  out.push(muMax)
  return out
}

/** Perpindahan protokol pada "waktu semu" τ (satu siklus = 1 satuan τ). Gelombang segitiga. */
export function protocolAt(levels: number[], reps: number, tau: number): { mu: number; cycle: number; level: number } {
  const n = levels.length * reps
  if (tau >= n) return { mu: 0, cycle: n, level: levels.length - 1 }
  const cycle = Math.floor(tau)
  const level = Math.floor(cycle / reps)
  const A = levels[level]
  const f = tau - cycle
  // 0 → +A → 0 → −A → 0
  const tri = f < 0.25 ? 4 * f : f < 0.75 ? 2 - 4 * f : 4 * f - 4
  return { mu: A * tri, cycle, level }
}

export interface LoopResult {
  pts: [number, number][]
  /** Energi terdisipasi satu siklus (luas loop). */
  ED: number
  /** Energi regangan elastis ekivalen ½·F·u (rata-rata dua sisi). */
  ESo: number
  xi: number
  Fmax: number
}

/** Loop stabil pada daktilitas μ: dua siklus ±μ·uy, siklus kedua diukur. ξeq = ED / (4π ESo). */
export function steadyLoop(p: HystParams, mu: number, nPer = 400): LoopResult {
  const s = hystInit(p)
  const A = mu * uy(p)
  const pts: [number, number][] = []
  let ED = 0
  let Fp = 0
  let Fn = 0
  for (let c = 0; c < 2; c++) {
    for (let i = 1; i <= nPer; i++) {
      const f = i / nPer
      const tri = f < 0.25 ? 4 * f : f < 0.75 ? 2 - 4 * f : 4 * f - 4
      const uPrev = s.u
      const FPrev = s.F
      const F = hystMove(p, s, A * tri)
      if (c === 1) {
        ED += 0.5 * (F + FPrev) * (s.u - uPrev)
        pts.push([s.u, F])
        Fp = Math.max(Fp, F)
        Fn = Math.min(Fn, F)
      }
    }
  }
  const ESo = 0.25 * A * (Fp - Fn) // ½·A·(Fp + |Fn|)/2
  return { pts, ED, ESo, xi: ESo > 0 ? ED / (4 * Math.PI * ESo) : 0, Fmax: Math.max(Fp, -Fn) }
}

/** ξeq analitik bilinear kinematik (α = 0 → EPP: 2(μ−1)/(πμ)). */
export function xiBilinear(mu: number, alpha: number) {
  if (mu <= 1) return 0
  return (2 * (mu - 1) * (1 - alpha)) / (Math.PI * mu * (1 + alpha * mu - alpha))
}

// ---- SDOF inelastis di bawah gerak tanah ----

export interface InelasticState {
  u: number
  v: number
  h: HystState
  /** Energi per satuan massa (J/kg = m²/s²). */
  EI: number
  ED: number
  /** Kerja total pegas ∫F du (= ES + EH). */
  EW: number
}

export const inelInit = (p: HystParams): InelasticState => ({ u: 0, v: 0, h: hystInit(p), EI: 0, ED: 0, EW: 0 })

/**
 * Satu langkah velocity-Verlet SDOF per satuan massa: ü + c·u̇ + f(u) = −ag.
 * p.k = ω², p.Fy = gaya leleh per massa. ag0, ag1 percepatan tanah awal/akhir langkah.
 */
export function inelStep(p: HystParams, s: InelasticState, c: number, ag0: number, ag1: number, h: number) {
  const a0 = -ag0 - c * s.v - s.h.F
  const vh = s.v + 0.5 * h * a0
  const u1 = s.u + h * vh
  const F0 = s.h.F
  const F1 = hystMove(p, s.h, u1)
  // redaman dievaluasi semi-implisit pada akhir langkah
  const v1 = (vh + 0.5 * h * (-ag1 - F1)) / (1 + 0.5 * h * c)
  const du = u1 - s.u
  const vm = 0.5 * (s.v + v1)
  s.EI += -0.5 * (ag0 + ag1) * du
  s.ED += c * vm * du
  s.EW += 0.5 * (F0 + F1) * du
  s.u = u1
  s.v = v1
}

/** Energi regangan terpulihkan bila dibongkar sekarang: F²/(2·k_bongkar). */
export function recoverable(p: HystParams, s: HystState) {
  const ku = p.model === 'takeda' || p.model === 'pinching' ? kUnload(p, s.F > 0 ? s.pos.u : s.neg.u) : p.k
  return (s.F * s.F) / (2 * ku)
}

/** Energi kinetik & regangan elastis tersimpan (per massa); EH = EW − ES. */
export function energyParts(p: HystParams, s: InelasticState) {
  const EK = 0.5 * s.v * s.v
  const ES = recoverable(p, s.h)
  return { EK, ES, EH: s.EW - ES }
}
