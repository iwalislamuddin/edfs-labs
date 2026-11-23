// Fisika Room Pipe Flow: gesekan Darcy–Weisbach (Colebrook, Swamee–Jain), reservoir–pipa, venturimeter, pipa paralel.
// Satuan SI: m, m³/s, s. Tekanan dinyatakan sebagai tinggi kolom air (head).

export const G = 9.81
/** tinggi tekan atmosfer dan tekanan uap air 20 °C (m air) */
export const PATM_HEAD = 10.33
export const PV_HEAD = 0.24

const log10 = Math.log10

/** Colebrook–White (iterasi titik tetap pada x = 1/√f). rr = ε/D. */
export function colebrook(Re: number, rr: number): number {
  let x = -2 * log10(rr / 3.7 + 5.74 / Re ** 0.9)
  for (let i = 0; i < 60; i++) {
    const xn = -2 * log10(rr / 3.7 + (2.51 * x) / Re)
    if (Math.abs(xn - x) < 1e-12) {
      x = xn
      break
    }
    x = xn
  }
  return 1 / (x * x)
}

/** Pendekatan eksplisit Swamee–Jain. */
export function swameeJain(Re: number, rr: number): number {
  const a = log10(rr / 3.7 + 5.74 / Re ** 0.9)
  return 0.25 / (a * a)
}

/** Faktor gesek: laminar 64/Re, turbulen Colebrook, peralihan 2000–4000 diinterpolasi linear. */
export function friction(Re: number, rr: number, formula: 'colebrook' | 'swamee' = 'colebrook'): number {
  if (!(Re > 0)) return 0
  const turb = (r: number) => (formula === 'colebrook' ? colebrook(r, rr) : swameeJain(r, rr))
  if (Re <= 2000) return 64 / Re
  if (Re >= 4000) return turb(Re)
  const t = (Re - 2000) / 2000
  return (1 - t) * 0.032 + t * turb(4000)
}

export interface Pipe {
  /** diameter, panjang, kekasaran (m) dan jumlah koefisien kehilangan minor */
  D: number
  L: number
  eps: number
  K: number
}

export const area = (D: number) => (Math.PI * D * D) / 4

/** Kehilangan tinggi tekan total (gesekan + minor) pada kecepatan V. */
export function lossAtV(pp: Pipe, V: number, nu: number, formula: 'colebrook' | 'swamee' = 'colebrook'): number {
  const Re = (V * pp.D) / nu
  const f = friction(Re, pp.eps / pp.D, formula)
  return (f * pp.L / pp.D + pp.K) * (V * V) / (2 * G)
}

/** Kecepatan yang menghasilkan kehilangan tinggi h (bagi: lossAtV monoton naik). */
export function velocityForLoss(pp: Pipe, h: number, nu: number, formula: 'colebrook' | 'swamee' = 'colebrook'): number {
  if (h <= 0) return 0
  let lo = 0
  let hi = 1
  while (lossAtV(pp, hi, nu, formula) < h && hi < 1e4) hi *= 2
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (lossAtV(pp, mid, nu, formula) < h) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

// ---------- Setup 1: reservoir – pipa ----------

export interface ResSys {
  /** selisih elevasi muka reservoir dan ujung keluar bebas (m) */
  H: number
  pipe: Pipe
  nu: number
  /** koefisien masuk (di x = 0) dan katup (di 0,6 L); K pipa = kin + kv */
  kin: number
  kv: number
}

export interface ResSol {
  V: number
  Q: number
  Re: number
  f: number
  hv: number
  /** kehilangan gesekan, masuk, katup */
  hf: number
  hin: number
  hvalve: number
  /** kemiringan garis energi */
  Sf: number
}

/** Debit dari neraca energi: H = (1 + kin + kv + f L/D) V²/2g. */
export function solveReservoir(s: ResSys, formula: 'colebrook' | 'swamee' = 'colebrook'): ResSol {
  const { pipe: pp } = s
  const need = (V: number) => lossAtV(pp, V, s.nu, formula) + (V * V) / (2 * G)
  let lo = 0
  let hi = Math.sqrt(2 * G * s.H)
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (need(mid) < s.H) lo = mid
    else hi = mid
  }
  const V = (lo + hi) / 2
  const Re = (V * pp.D) / s.nu
  const f = friction(Re, pp.eps / pp.D, formula)
  const hv = (V * V) / (2 * G)
  return {
    V,
    Q: V * area(pp.D),
    Re,
    f,
    hv,
    hf: (f * pp.L * hv) / pp.D,
    hin: s.kin * hv,
    hvalve: s.kv * hv,
    Sf: (f * hv) / pp.D,
  }
}

/** Debit yang dibutuhkan agar H tercapai: H_perlu(Q) untuk kurva sistem. */
export function headNeeded(s: ResSys, Q: number, formula: 'colebrook' | 'swamee' = 'colebrook'): number {
  const V = Q / area(s.pipe.D)
  return lossAtV(s.pipe, V, s.nu, formula) + (V * V) / (2 * G)
}

export const VALVE_AT = 0.6

export interface Prof {
  /** titik garis energi (EGL) dan garis hidrolis (HGL) sepanjang x */
  egl: [number, number][]
  hgl: [number, number][]
  z: (x: number) => number
  /** tinggi tekan minimum dan lokasinya */
  pmin: number
  xmin: number
}

/** Profil garis energi/hidrolis; pipa: (0, zi) → puncak (xh·L, zh) → (L, 0). */
export function profile(s: ResSys, sol: ResSol, zi: number, zh: number, xh: number): Prof {
  const L = s.pipe.L
  const z = (x: number) => {
    const xp = xh * L
    if (x <= xp) return xp > 0 ? zi + ((zh - zi) * x) / xp : zh
    return zh * (1 - (x - xp) / (L - xp))
  }
  const eAt = (x: number, after: boolean) =>
    s.H - sol.hin - sol.Sf * x - (x > VALVE_AT * L || (after && x >= VALVE_AT * L) ? sol.hvalve : 0)
  const egl: [number, number][] = [[0, s.H], [0, s.H - sol.hin]]
  const xv = VALVE_AT * L
  egl.push([xv, eAt(xv, false)], [xv, eAt(xv, true)], [L, eAt(L, true)])
  const hgl: [number, number][] = egl.map(([x, e]) => [x, e - sol.hv])
  let pmin = Infinity
  let xmin = 0
  for (let i = 0; i <= 400; i++) {
    const x = (L * i) / 400
    const p = eAt(x, x >= xv) - sol.hv - z(x)
    if (p < pmin) {
      pmin = p
      xmin = x
    }
  }
  return { egl, hgl, z, pmin, xmin }
}

/** Tekanan terendah apa pun di bawah −(Patm − Pv) berarti kavitasi / kolom putus. */
export const CAV_LIMIT = -(PATM_HEAD - PV_HEAD)

// ---------- Setup 2: venturimeter ----------

export interface Venturi {
  Q: number
  D1: number
  D2: number
  Cd: number
  /** tinggi piezometrik di penampang 1 (m air, terhadap sumbu pipa) */
  h1: number
}

/** koefisien kehilangan difusor (penampang 2 → 3) terhadap (V2 − V3)²/2g */
export const K_DIFFUSER = 0.15

export interface VenturiSol {
  V1: number
  V2: number
  h1: number
  /** beda piezometrik ideal (Bernoulli) dan terukur (÷ Cd²) */
  dhIdeal: number
  dhMeas: number
  /** kehilangan 1→2 dan 2→3 */
  loss12: number
  loss23: number
  h2: number
  h3: number
  E1: number
  E2: number
  E3: number
  /** simpangan manometer raksa (m) */
  hg: number
  /** tinggi tekan absolut di leher (m air) dan batas kavitasi */
  p2abs: number
}

export const RHO_HG_REL = 13.6

export function venturi(v: Venturi): VenturiSol {
  const A1 = area(v.D1)
  const A2 = area(v.D2)
  const V1 = v.Q / A1
  const V2 = v.Q / A2
  const dhIdeal = (V2 * V2 - V1 * V1) / (2 * G)
  const dhMeas = dhIdeal / (v.Cd * v.Cd)
  const loss12 = dhMeas - dhIdeal
  const E1 = v.h1 + (V1 * V1) / (2 * G)
  const E2 = E1 - loss12
  const h2 = E2 - (V2 * V2) / (2 * G)
  const loss23 = (K_DIFFUSER * (V2 - V1) ** 2) / (2 * G)
  const E3 = E2 - loss23
  const h3 = E3 - (V1 * V1) / (2 * G)
  return { V1, V2, h1: v.h1, dhIdeal, dhMeas, loss12, loss23, h2, h3, E1, E2, E3, hg: dhMeas / (RHO_HG_REL - 1), p2abs: h2 + PATM_HEAD }
}

/** Debit dari pembacaan manometer (beda piezometrik terukur). */
export function venturiQ(D1: number, D2: number, Cd: number, dhMeas: number): number {
  const beta4 = (D2 / D1) ** 4
  return Cd * area(D2) * Math.sqrt((2 * G * dhMeas) / (1 - beta4))
}

// ---------- Setup 3: dua pipa paralel ----------

export interface ParSol {
  h: number
  Q1: number
  Q2: number
  V1: number
  V2: number
  Re1: number
  Re2: number
  f1: number
  f2: number
}

export function flowForHead(pp: Pipe, h: number, nu: number, formula: 'colebrook' | 'swamee' = 'colebrook'): number {
  return velocityForLoss(pp, h, nu, formula) * area(pp.D)
}

/** Bagi debit total Qt ke dua pipa dengan kehilangan tinggi sama. */
export function solveParallel(p1: Pipe, p2: Pipe, nu: number, Qt: number, formula: 'colebrook' | 'swamee' = 'colebrook'): ParSol {
  const total = (h: number) => flowForHead(p1, h, nu, formula) + flowForHead(p2, h, nu, formula)
  let lo = 0
  let hi = 1
  while (total(hi) < Qt && hi < 1e6) hi *= 2
  for (let i = 0; i < 70; i++) {
    const mid = (lo + hi) / 2
    if (total(mid) < Qt) lo = mid
    else hi = mid
  }
  const h = (lo + hi) / 2
  const Q1 = flowForHead(p1, h, nu, formula)
  const Q2 = flowForHead(p2, h, nu, formula)
  const V1 = Q1 / area(p1.D)
  const V2 = Q2 / area(p2.D)
  const Re1 = (V1 * p1.D) / nu
  const Re2 = (V2 * p2.D) / nu
  return { h, Q1, Q2, V1, V2, Re1, Re2, f1: friction(Re1, p1.eps / p1.D, formula), f2: friction(Re2, p2.eps / p2.D, formula) }
}
