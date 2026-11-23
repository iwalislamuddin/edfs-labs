// Fisika Room Mohr–Coulomb: kuat geser tanah τ = c + σ tan φ, uji geser langsung dan triaksial virtual.
// Satuan: tegangan kPa, perpindahan mm, regangan %, sudut derajat. Tekan +, tegangan Mohr digambar dengan τ ke atas.
// Model: tanah satu-bahan (c, φ) dengan puncak lalu residu (c = 0, φr); semua kurva analitis + sebaran benda uji deterministik.

const RAD = Math.PI / 180
const DEG = 180 / Math.PI
const tan = (d: number) => Math.tan(d * RAD)

export interface Params {
  c: number // kohesi (efektif) kPa
  phi: number // sudut geser puncak °
  phir: number // sudut geser residu ° (≤ φ)
  dp: number // geser langsung: perpindahan di puncak (mm) pada σn rendah
  af: number // triaksial tak terdrainase: parameter Skempton A saat runtuh
  ef: number // triaksial: regangan aksial saat puncak (%)
  n: number // jumlah benda uji
  smax: number // σn (geser langsung) atau σ3 (triaksial) terbesar, kPa
  nz: number // sebaran antar benda uji (%)
  v: number // kecepatan animasi (×)
}

/** Deret tegangan normal / tegangan sel benda uji ke-i (kPa): smax·(i+1)/n. */
export const stresses = (p: Params) => Array.from({ length: p.n }, (_, i) => Math.round((p.smax * (i + 1)) / p.n))

/** Bilangan pseudo-acak deterministik di [−1, 1] dari indeks bulat. */
export function noise(i: number) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453
  return 2 * (s - Math.floor(s)) - 1
}
/** Faktor sebaran kuat benda uji ke-k (1 ± nz%). */
export const scatter = (p: Params, k: number) => 1 + (p.nz / 100) * noise(k * 7 + 3)

// ---------- kurva dasar ----------

/** Puncak mulus lalu turun ke residu: g(x) = 2x − x² (x ≤ 1); r + (1 − r)(1 + b·u)e^(−b·u), u = x − 1 (kontinu C1). */
export function shape(x: number, r: number, b = 3) {
  if (x <= 0) return 0
  if (x <= 1) return x * (2 - x)
  const u = x - 1
  return r + (1 - r) * (1 + b * u) * Math.exp(-b * u)
}

// ---------- geser langsung ----------

export const phiRes = (p: Params) => Math.min(p.phi, p.phir)
export const dsPeak = (p: Params, sn: number) => p.c + sn * tan(p.phi)
export const dsRes = (p: Params, sn: number) => Math.min(dsPeak(p, sn), sn * tan(phiRes(p)))
/** Perpindahan puncak naik sedikit dengan σn. */
export const deltaPeak = (p: Params, sn: number) => p.dp * (1 + (0.4 * sn) / 300)
export const dsEnd = (p: Params, sn: number) => 3.5 * deltaPeak(p, sn)

/** τ pada perpindahan geser δ (mm) untuk benda uji ke-k pada σn (tanpa derau titik). */
export function dsCurve(p: Params, sn: number, k: number, delta: number) {
  const f = scatter(p, k)
  const tp = dsPeak(p, sn) * f
  const tr = dsRes(p, sn) * f
  const x = delta / deltaPeak(p, sn)
  return x <= 1 ? tp * shape(x, 1) : tr + (tp - tr) * shape(x, 0)
}

// ---------- regresi ----------

export interface Fit {
  /** intersep pada sumbu vertikal */
  a: number
  /** kemiringan */
  b: number
  r2: number
}
/** Regresi linear kuadrat terkecil y = a + b·x (≥ 2 titik). */
export function fitLine(pts: [number, number][]): Fit | null {
  const n = pts.length
  if (n < 2) return null
  const mx = pts.reduce((s, q) => s + q[0], 0) / n
  const my = pts.reduce((s, q) => s + q[1], 0) / n
  let sxx = 0
  let sxy = 0
  let syy = 0
  for (const [x, y] of pts) {
    sxx += (x - mx) ** 2
    sxy += (x - mx) * (y - my)
    syy += (y - my) ** 2
  }
  if (sxx < 1e-12) return null
  const b = sxy / sxx
  return { a: my - b * mx, b, r2: syy < 1e-12 ? 1 : (sxy * sxy) / (sxx * syy) }
}
/** Regresi melalui titik asal y = b·x (c = 0, untuk residu). */
export function fitOrigin(pts: [number, number][]): { b: number } | null {
  const sxx = pts.reduce((s, q) => s + q[0] * q[0], 0)
  if (pts.length < 1 || sxx < 1e-12) return null
  return { b: pts.reduce((s, q) => s + q[0] * q[1], 0) / sxx }
}

export interface MC {
  c: number
  phi: number
  r2: number
}
/** Dari titik (σn, τ): c = intersep, φ = arctan(kemiringan). */
export function mcFromLine(pts: [number, number][]): MC | null {
  const f = fitLine(pts)
  return f ? { c: f.a, phi: Math.atan(f.b) * DEG, r2: f.r2 } : null
}

// ---------- triaksial ----------

/** Kp = tan²(45° + φ/2). */
export const kp = (phi: number) => tan(45 + phi / 2) ** 2
/** Sudut bidang runtuh terhadap bidang utama besar (horizontal): 45° + φ/2. */
export const failureAngle = (phi: number) => 45 + phi / 2
/** σ1′ saat runtuh dari σ3′: σ3′Kp + 2c√Kp. */
export const s1Fail = (c: number, phi: number, s3p: number) => s3p * kp(phi) + 2 * c * Math.sqrt(kp(phi))

export interface TriSpec {
  /** A saat runtuh yang dipakai benda uji ini (dibatasi agar σ3′ ≥ 5% σ3) */
  af: number
  /** qf = σ1 − σ3 saat runtuh (kPa) */
  qf: number
  /** rasio q residu / qf */
  r: number
}
/** Besaran runtuh satu benda uji ke-k pada σ3 (kPa); drained → A = 0, u = 0. */
export function triSpec(p: Params, s3: number, undrained: boolean, k: number): TriSpec {
  const K = kp(p.phi) - 1
  const D = s3 * K + 2 * p.c * Math.sqrt(kp(p.phi))
  let af = 0
  if (undrained) {
    const cap = D - 0.95 * s3 * K > 1e-9 ? (0.95 * s3) / (D - 0.95 * s3 * K) : Infinity
    af = Math.min(p.af, cap)
  }
  const qf = (D * scatter(p, k)) / Math.max(0.05, 1 + af * K)
  const Kr = kp(phiRes(p)) - 1
  const r = D > 0 ? Math.max(0, Math.min(1, (s3 * Kr) / D)) : 1
  return { af, qf, r }
}

export interface TriPt {
  x: number // ε/εf
  q: number // σ1 − σ3
  u: number // tekanan pori berlebih
  s1: number
  s3: number
  s1p: number
  s3p: number
}
/** Keadaan pada regangan aksial ε (%) untuk benda uji ke-k pada σ3. */
export function triState(p: Params, s3: number, undrained: boolean, k: number, eps: number): TriPt {
  const sp = triSpec(p, s3, undrained, k)
  const K = kp(p.phi) - 1
  const x = Math.max(0, eps / p.ef)
  const g = shape(x, sp.r)
  const q = sp.qf * g
  let u = 0
  if (undrained) {
    // A naik/turun dari 1/3 (elastis) ke Af; dibatasi agar lingkaran efektif tidak melewati selubung
    const naive = 1 / 3 + (sp.af - 1 / 3) * Math.min(1, x)
    const bound = x < 1 && g > 1e-9 ? sp.af + ((1 - g) * (1 + sp.af * K)) / (g * K) : Infinity
    u = Math.min(naive, bound) * q
  }
  return { x, q, u, s1: s3 + q, s3, s1p: s3 + q - u, s3p: s3 - u }
}
export const triFail = (p: Params, s3: number, undrained: boolean, k: number) => triState(p, s3, undrained, k, p.ef)
export const triEnd = (p: Params) => 2.5 * p.ef

/** Perbandingan kekuatan termobilisasi terhadap selubung efektif (≤ 1 selama pra-runtuh; 1 = menyinggung). */
export function mobilization(p: Params, s: TriPt) {
  const t = (s.s1p - s.s3p) / 2
  const pc = (s.s1p + s.s3p) / 2
  const tmax = pc * Math.sin(p.phi * RAD) + p.c * Math.cos(p.phi * RAD)
  return tmax > 0 ? t / tmax : 0
}

/** Regresi selubung dari lingkaran runtuh: t = (σ1−σ3)/2 terhadap s = (σ1+σ3)/2 → sin φ = kemiringan, c = a/cos φ. */
export function fitCircles(c: { s1: number; s3: number }[]): MC | null {
  const f = fitLine(c.map((q) => [(q.s1 + q.s3) / 2, (q.s1 - q.s3) / 2]))
  if (!f || f.b <= 0 || f.b >= 1) return null
  const phi = Math.asin(f.b)
  return { c: f.a / Math.cos(phi), phi: phi * DEG, r2: f.r2 }
}

/** Titik singgung lingkaran (pusat s, jari-jari t) dengan selubung φ: (σ, τ). */
export function tangentPoint(s: number, t: number, phi: number): [number, number] {
  const sp = Math.sin(phi * RAD)
  return [s - t * sp, t * Math.cos(phi * RAD)]
}

export const toDeg = (r: number) => r * DEG
