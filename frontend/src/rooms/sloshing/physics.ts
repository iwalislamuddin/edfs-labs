// Fisika Room Sloshing: teori gelombang linear (potensial) untuk tangki persegi 2D yang digetarkan horizontal.
//
// Koordinat: ξ ∈ [0, L] dari dinding kiri, permukaan diam di z = 0, dasar di z = −h.
// Permukaan: η(ξ, t) = Σ βn(t)·cos(kn ξ), kn = nπ/L, hanya n ganjil yang tereksitasi gerak horizontal.
// Tiap mode = SDOF: ün + 2ζωn u̇n + ωn² un = −ag(t), dengan βn = −αn·un dan αn = 4·tanh(kn h)/(nπ).
// Gaya air pada tangki (per meter lebar): F = −m0·ag − Σ mn·(ün + ag)  → model mekanis ekuivalen
// (massa impulsif m0 kaku + massa konvektif mn berpegas; Graham & Rodriguez 1952, Housner 1957).

export const G = 9.81
export const RHO = 1000

export interface Mode {
  n: number
  /** Bilangan gelombang kn = nπ/L (1/m). */
  k: number
  /** Frekuensi alami (rad/s), Hz, dan periode (s). */
  w: number
  f: number
  T: number
  /** Faktor partisipasi permukaan: βn = −αn·un. */
  alpha: number
  /** Rasio massa konvektif mn/mw. */
  mr: number
  /** Tinggi massa konvektif di atas dasar (m), tekanan dasar tidak dihitung. */
  hc: number
}

export function mode(L: number, h: number, n: number): Mode {
  const k = (n * Math.PI) / L
  const th = Math.tanh(k * h)
  const w = Math.sqrt(G * k * th)
  return {
    n,
    k,
    w,
    f: w / (2 * Math.PI),
    T: (2 * Math.PI) / w,
    alpha: (4 * th) / (n * Math.PI),
    mr: (8 * th * L) / (n ** 3 * Math.PI ** 3 * h),
    hc: h - Math.tanh((k * h) / 2) / k,
  }
}

export interface Tank {
  L: number
  h: number
  /** Mode ganjil yang disimulasikan (n = 1, 3, 5, …). */
  modes: Mode[]
  /** Massa air per meter lebar (kg/m). */
  mw: number
  /** Rasio massa impulsif m0/mw dan tingginya (m). */
  m0r: number
  h0: number
}

/** Model tangki: `nModes` mode ganjil pertama; m0 dihitung dari deret panjang supaya Σ massa = mw. */
export function tank(L: number, h: number, nModes = 3): Tank {
  const modes: Mode[] = []
  for (let i = 0; i < nModes; i++) modes.push(mode(L, h, 2 * i + 1))
  let sm = 0
  let smh = 0
  for (let i = 0; i < 60; i++) {
    const m = mode(L, h, 2 * i + 1)
    sm += m.mr
    smh += m.mr * m.hc
  }
  const m0r = 1 - sm
  return { L, h, modes, mw: RHO * L * h, m0r, h0: (h / 2 - smh) / m0r }
}

/** Elevasi permukaan pada ξ (m dari dinding kiri) untuk amplitudo modal βn. */
export function surface(tk: Tank, betas: number[], xi: number): number {
  let e = 0
  for (let i = 0; i < tk.modes.length; i++) e += betas[i] * Math.cos(tk.modes[i].k * xi)
  return e
}

// ---- Tekanan hidrodinamik di dinding (di luar hidrostatik) ----
//
// Dinding kiri (ξ = 0), kedalaman z ≤ 0, dengan sn = ωn² un + 2ζωn u̇n (= −(ün + ag)):
//   p(z) = ρ·ag·L·I(z) − ρ·Σ (4L/n²π²)·Cn(z)·sn
//   I(z) = ½ − Σ_ganjil 4·Cn(z)/(n²π²),  Cn(z) = cosh(kn(z+h))/cosh(kn h)
// Suku pertama = impulsif (nol di permukaan, maksimum di dasar); suku kedua = konvektif (ρgη di permukaan).
// Dinding kanan: tekanan berlawanan tanda. Gaya pada tangki F = −2·∫p dz.

export interface Shapes {
  L: number
  /** Stasiun kedalaman z (m), dari 0 (permukaan) ke −h (dasar). */
  z: number[]
  /** Bentuk impulsif I(z). */
  I: number[]
  /** Bentuk konvektif per mode: (4L/n²π²)·Cn(z). */
  Cn: number[][]
}

const coshRatio = (k: number, z: number, h: number) => (Math.exp(k * z) + Math.exp(-k * (z + 2 * h))) / (1 + Math.exp(-2 * k * h))

export function pressureShapes(tk: Tank, nz = 16): Shapes {
  const z: number[] = []
  for (let j = 0; j <= nz; j++) z.push((-tk.h * j) / nz)
  const I = z.map((zj) => {
    let s = 0.5
    for (let i = 0; i < 200; i++) {
      const n = 2 * i + 1
      s -= (4 * coshRatio((n * Math.PI) / tk.L, zj, tk.h)) / (n * n * Math.PI * Math.PI)
    }
    return s
  })
  const Cn = tk.modes.map((m) => z.map((zj) => ((4 * tk.L) / (m.n * m.n * Math.PI * Math.PI)) * coshRatio(m.k, zj, tk.h)))
  return { L: tk.L, z, I, Cn }
}

/** Tekanan hidrodinamik (Pa) di dinding kiri pada tiap stasiun, untuk percepatan tanah ag dan sn tiap mode. */
export function wallPressure(sh: Shapes, ag: number, s: number[]): number[] {
  return sh.z.map((_, j) => {
    let c = 0
    for (let i = 0; i < s.length; i++) c += sh.Cn[i][j] * s[i]
    return RHO * (ag * sh.L * sh.I[j] - c)
  })
}

/** Gaya air pada tangki per meter lebar (N/m): F = −m0·ag + Σ mn·sn. */
export function waterForce(tk: Tank, ag: number, s: number[]): number {
  let f = -tk.m0r * tk.mw * ag
  for (let i = 0; i < s.length; i++) f += tk.modes[i].mr * tk.mw * s[i]
  return f
}

/** Rasio amplitudo tunak elevasi di dinding terhadap amplitudo meja: |η0|/ug0 pada frekuensi ω (rad/s). */
export function wallRatio(tk: Tank, zeta: number, w: number): number {
  let re = 0
  let im = 0
  for (const m of tk.modes) {
    // un/ug0 = ω² / (ωn² − ω² + 2iζωnω)
    const a = m.w * m.w - w * w
    const b = 2 * zeta * m.w * w
    const d = a * a + b * b
    if (d === 0) return Infinity
    re += (m.alpha * w * w * a) / d
    im -= (m.alpha * w * w * b) / d
  }
  return Math.hypot(re, im)
}

/** Panjang tangki L yang membuat frekuensi sloshing pertama = f (Hz) pada kedalaman h. */
export function tuneL(h: number, f: number): number {
  let lo = 0.01
  let hi = 2000
  for (let i = 0; i < 80; i++) {
    const mid = 0.5 * (lo + hi)
    if (mode(mid, h, 1).f > f) lo = mid
    else hi = mid
  }
  return 0.5 * (lo + hi)
}

// ---- Tangki di atap gedung (Tuned Liquid Damper): gedung SDOF + mode sloshing pertama ----
//
// x = simpangan atap relatif tanah, u = koordinat sloshing relatif tangki. Massa total (gedung + air) = 1.
//   (1)·ẍ + m1·ü + C·ẋ + K·x = −ag
//   m1·ẍ + m1·ü + c1·u̇ + k1·u = −m1·ag
// ωs, ζs didefinisikan untuk gedung dengan air "beku" (massa total), supaya pembandingnya adil.

export interface Tld {
  m1: number
  K: number
  C: number
  k1: number
  c1: number
  ws: number
  zs: number
}

export function tld(o: { mu: number; r1: number; ws: number; zs: number; w1: number; z1: number }): Tld {
  // mu = mw / M gedung → bagian air dari massa total = mu/(1+mu); m1 = r1 × massa air
  const m1 = (o.r1 * o.mu) / (1 + o.mu)
  return { m1, K: o.ws * o.ws, C: 2 * o.zs * o.ws, k1: m1 * o.w1 * o.w1, c1: 2 * o.z1 * m1 * o.w1, ws: o.ws, zs: o.zs }
}

/** Percepatan (ẍ, ü) untuk keadaan dan percepatan tanah ag. */
export function tldAcc(s: Tld, x: number, v: number, u: number, vu: number, ag: number): [number, number] {
  const r = s.c1 * vu + s.k1 * u
  const ax = -ag + (-s.C * v - s.K * x + r) / (1 - s.m1)
  return [ax, -ag - ax - r / s.m1]
}

export interface Cx {
  re: number
  im: number
}
const cdiv = (a: Cx, b: Cx): Cx => {
  const d = b.re * b.re + b.im * b.im
  return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d }
}
const cmul = (a: Cx, b: Cx): Cx => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re })
export const cabs = (a: Cx) => Math.hypot(a.re, a.im)

/**
 * Respons tunak terhadap ug = ug0·sin ωt (fasor: x(t) = Im(X·e^{iωt})).
 * X = atap dengan sloshing, U = koordinat sloshing, Xf = atap bila air beku.
 */
export function tldSteady(s: Tld, w: number, ug0: number): { X: Cx; U: Cx; Xf: Cx } {
  const p = w * w * ug0
  const a11: Cx = { re: s.K - w * w, im: w * s.C }
  const a22: Cx = { re: s.k1 - w * w * s.m1, im: w * s.c1 }
  const a12 = -w * w * s.m1
  const det = cmul(a11, a22)
  det.re -= a12 * a12
  const X = cdiv({ re: p * a22.re - a12 * s.m1 * p, im: p * a22.im }, det)
  const U = cdiv({ re: a11.re * s.m1 * p - a12 * p, im: a11.im * s.m1 * p }, det)
  const Xf = cdiv({ re: p, im: 0 }, a11)
  return { X, U, Xf }
}
