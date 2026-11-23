// Fisika Room Buoyancy: gaya apung (Archimedes) dan stabilitas benda apung penampang 2D (per 1 m panjang).
// Dua jalur hitung yang sengaja dipisah:
//  - TEORI: rumus tertutup per bentuk (luas terendam, pusat apung KB, BM = I/V, GM, sisi tegak GZ).
//  - TERUKUR: integral numerik tekanan Σ p·n·ds pada sisi poligon terendam (gaya, titik tangkap → lengan GZ).
// Konvensi: sumbu x ke kanan, y ke atas; poligon berlawanan jarum jam (CCW). Koordinat badan: dasar/lunas di y = 0,
// tengah di x = 0. Sudut miring φ > 0 = miring ke KANAN (searah jarum jam, sisi kanan turun).
// Lengan penegak GZ > 0 = momen mengembalikan ke tegak. Satuan SI (m, kg, N), gaya per meter panjang (N/m).

export type Pt = [number, number]
export type Shape = 'persegi' | 'lingkaran' | 'segitiga' | 'trapesium' | 'katamaran' | 'berongga'

export interface Dim {
  shape: Shape
  /** lebar atas (diameter untuk lingkaran) */
  B: number
  /** tinggi (diabaikan untuk lingkaran: H = B) */
  H: number
  /** trapesium: lebar dasar / lebar atas */
  tp: number
}

/** Lebar tiap lambung katamaran (× B) dan tebal dek penghubung (× H). */
export const HULL_W = 0.25
export const DECK_T = 0.08

export const heightOf = (d: Dim) => (d.shape === 'lingkaran' ? d.B : d.H)

/** Poligon penampang (CCW), lunas di y = 0. Lingkaran didekati n sisi (mulai dari titik terbawah). */
export function outline(dim: Dim, n = 180): Pt[] {
  const { B, H } = dim
  switch (dim.shape) {
    case 'persegi':
    case 'berongga':
      return [[-B / 2, 0], [B / 2, 0], [B / 2, H], [-B / 2, H]]
    case 'segitiga':
      return [[0, 0], [B / 2, H], [-B / 2, H]]
    case 'trapesium': {
      const a = (dim.tp * B) / 2
      return [[-a, 0], [a, 0], [B / 2, H], [-B / 2, H]]
    }
    case 'katamaran': {
      const c = HULL_W * B
      const t = DECK_T * H
      return [
        [-B / 2, 0], [-B / 2 + c, 0], [-B / 2 + c, H - t], [B / 2 - c, H - t],
        [B / 2 - c, 0], [B / 2, 0], [B / 2, H], [-B / 2, H],
      ]
    }
    case 'lingkaran': {
      const R = B / 2
      const out: Pt[] = []
      for (let i = 0; i < n; i++) {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / n
        out.push([R * Math.cos(a), R + R * Math.sin(a)])
      }
      return out
    }
  }
}

// ---------- poligon ----------

export function polyArea(p: Pt[]): number {
  let s = 0
  for (let i = 0; i < p.length; i++) {
    const a = p[i]
    const b = p[(i + 1) % p.length]
    s += a[0] * b[1] - b[0] * a[1]
  }
  return s / 2
}

export function centroid(p: Pt[]): Pt {
  let a = 0
  let cx = 0
  let cy = 0
  for (let i = 0; i < p.length; i++) {
    const u = p[i]
    const v = p[(i + 1) % p.length]
    const cr = u[0] * v[1] - v[0] * u[1]
    a += cr
    cx += (u[0] + v[0]) * cr
    cy += (u[1] + v[1]) * cr
  }
  if (Math.abs(a) < 1e-14) return [0, 0]
  return [cx / (3 * a), cy / (3 * a)]
}

/** Bagian poligon di bawah garis y = yw (Sutherland–Hodgman; sah juga untuk poligon cekung). */
export function clipBelow(p: Pt[], yw: number): Pt[] {
  const out: Pt[] = []
  for (let i = 0; i < p.length; i++) {
    const a = p[i]
    const b = p[(i + 1) % p.length]
    const ia = a[1] <= yw
    const ib = b[1] <= yw
    if (ia) out.push(a)
    if (ia !== ib) {
      const t = (yw - a[1]) / (b[1] - a[1])
      out.push([a[0] + t * (b[0] - a[0]), yw])
    }
  }
  return out
}

export const areaBelow = (p: Pt[], yw: number) => polyArea(clipBelow(p, yw))

/** Putar searah jarum jam sebesar phi terhadap G; hasilnya relatif terhadap G (G di titik asal). */
export function rotateAbout(p: Pt[], G: Pt, phi: number): Pt[] {
  const c = Math.cos(phi)
  const s = Math.sin(phi)
  return p.map(([x, y]) => {
    const dx = x - G[0]
    const dy = y - G[1]
    return [dx * c + dy * s, -dx * s + dy * c] as Pt
  })
}

/** Gaya & momen tekanan hidrostatis pada sisi poligon (CCW) di bawah muka air y = yw. Momen terhadap titik asal.
 *  Tiap sisi dipotong di muka air lalu dibagi n pias; gaya pada tubuh = p·(−dy, dx) (p = ρg(yw − y); momen dihitung eksak per pias). */
export function pressureLoad(p: Pt[], yw: number, rho: number, g: number, n = 4): { Fx: number; Fy: number; M: number } {
  let Fx = 0
  let Fy = 0
  let M = 0
  for (let i = 0; i < p.length; i++) {
    const a = p[i]
    const b = p[(i + 1) % p.length]
    let t0 = 0
    let t1 = 1
    const ina = a[1] <= yw
    const inb = b[1] <= yw
    if (!ina && !inb) continue
    if (ina !== inb) {
      const t = (yw - a[1]) / (b[1] - a[1])
      if (ina) t1 = t
      else t0 = t
    }
    const ex = b[0] - a[0]
    const ey = b[1] - a[1]
    for (let k = 0; k < n; k++) {
      const u0 = t0 + ((t1 - t0) * k) / n
      const u1 = t0 + ((t1 - t0) * (k + 1)) / n
      const du = u1 - u0
      const pa = rho * g * (yw - (a[1] + ey * u0))
      const pb = rho * g * (yw - (a[1] + ey * u1))
      const pm = (pa + pb) / 2
      Fx += -pm * ey * du
      Fy += pm * ex * du
      // momen: ∫ p·(r·e) du; p dan r·e linear di sepanjang pias → rumus hasil kali dua fungsi linear (eksak)
      const fa = (a[0] + ex * u0) * ex + (a[1] + ey * u0) * ey
      const fb = (a[0] + ex * u1) * ex + (a[1] + ey * u1) * ey
      M += du * (((fa + fb) / 2) * pm + ((fb - fa) * (pb - pa)) / 12)
    }
  }
  return { Fx, Fy, M }
}

/** Tinggi muka air yw (pada poligon yang sudah diputar) yang menenggelamkan luas A — bagi dua. */
export function waterlineFor(poly: Pt[], A: number): number {
  let lo = Infinity
  let hi = -Infinity
  for (const [, y] of poly) {
    lo = Math.min(lo, y)
    hi = Math.max(hi, y)
  }
  if (A >= polyArea(poly)) return hi
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2
    if (areaBelow(poly, mid) < A) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

// ---------- penampang analitik (teori) ----------

export interface Section {
  /** luas terendam (m²) = volume per m panjang */
  A: number
  /** tinggi pusat apung dari lunas */
  yB: number
  /** lebar garis air */
  w: number
  /** inersia garis air ∫x²dx terhadap sumbu tengah (m³) */
  I: number
}

/** Besaran terendam bentuk tegak pada sarat d (dari lunas), rumus tertutup per bentuk. */
export function sectionAt(dim: Dim, d: number): Section {
  const H = heightOf(dim)
  const dd = Math.min(Math.max(d, 0), H)
  const { B } = dim
  const zero: Section = { A: 0, yB: 0, w: 0, I: 0 }
  if (dd <= 0) return zero
  switch (dim.shape) {
    case 'persegi':
    case 'berongga':
      return { A: B * dd, yB: dd / 2, w: B, I: B ** 3 / 12 }
    case 'segitiga': {
      const w = (B * dd) / H
      return { A: (w * dd) / 2, yB: (2 * dd) / 3, w, I: w ** 3 / 12 }
    }
    case 'trapesium': {
      const a = dim.tp * B
      const cc = (B - a) / H
      const w = a + cc * dd
      const A = a * dd + (cc * dd * dd) / 2
      return { A, yB: ((a * dd * dd) / 2 + (cc * dd ** 3) / 3) / A, w, I: w ** 3 / 12 }
    }
    case 'katamaran': {
      const c = HULL_W * B
      const yd = H - DECK_T * H
      if (dd <= yd) {
        return { A: 2 * c * dd, yB: dd / 2, w: 2 * c, I: (2 * ((B / 2) ** 3 - (B / 2 - c) ** 3)) / 3 }
      }
      const e = dd - yd
      const A = 2 * c * dd + (B - 2 * c) * e
      const mom = c * dd * dd + ((B - 2 * c) * (dd * dd - yd * yd)) / 2
      return { A, yB: mom / A, w: B, I: B ** 3 / 12 }
    }
    case 'lingkaran': {
      const R = B / 2
      if (dd >= 2 * R - 1e-12) return { A: Math.PI * R * R, yB: R, w: 0, I: 0 }
      const th = Math.acos((R - dd) / R)
      const s = Math.sin(th)
      const co = Math.cos(th)
      const seg = th - s * co
      const w = 2 * R * s
      return { A: R * R * seg, yB: seg < 1e-14 ? 0 : R - (2 * R * s ** 3) / (3 * seg), w, I: w ** 3 / 12 }
    }
  }
}

export const hullArea = (dim: Dim) => sectionAt(dim, heightOf(dim)).A

/** Sarat tegak (dari lunas) untuk luas terendam Ad — membalik A(d) tertutup dengan bagi dua. */
export function draftFor(dim: Dim, Ad: number): number {
  const H = heightOf(dim)
  if (Ad >= hullArea(dim) - 1e-12) return H
  let lo = 0
  let hi = H
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2
    if (sectionAt(dim, mid).A < Ad) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Luas bahan penampang (untuk massa); `berongga` = kotak berongga berdinding t. */
export function solidArea(dim: Dim, t: number): number {
  const { B, H } = dim
  switch (dim.shape) {
    case 'berongga': {
      const tt = Math.min(t, 0.49 * Math.min(B, H))
      return B * H - (B - 2 * tt) * (H - 2 * tt)
    }
    default:
      return hullArea(dim)
  }
}

// ---------- stabilitas ----------

export interface StabTheory {
  /** sarat tegak, tinggi pusat apung KB, BM = I/V, KM = KB + BM, GM = KM − KG */
  d: number
  KB: number
  BM: number
  KM: number
  GM: number
}

export function stabilityTheory(dim: Dim, Ad: number, KG: number): StabTheory {
  const d = draftFor(dim, Ad)
  const s = sectionAt(dim, d)
  const KB = s.yB
  const BM = s.A > 1e-12 ? s.I / s.A : 0
  return { d, KB, BM, KM: KB + BM, GM: KB + BM - KG }
}

/** Rumus sisi tegak: GZ = sinφ(GM + ½·BM·tan²φ) − xg·cosφ. Berlaku selama sisi di garis air tetap tegak
 *  dan dek/lunas tidak muncul/terbenam. */
export function gzWallSided(th: StabTheory, phi: number, xg = 0): number {
  const t = Math.tan(phi)
  return Math.sin(phi) * (th.GM + 0.5 * th.BM * t * t) - xg * Math.cos(phi)
}

/** Batas tan φ rumus sisi tegak untuk persegi (dek tenggelam / lunas muncul); bentuk lain: null. */
export function wallSidedLimit(dim: Dim, d: number): number | null {
  if (dim.shape !== 'persegi') return null
  return Math.min((2 * d) / dim.B, (2 * (dim.H - d)) / dim.B)
}

/** GZ linear (kecil): GM·sinφ − xg·cosφ. */
export const gzLinear = (GM: number, phi: number, xg = 0) => GM * Math.sin(phi) - xg * Math.cos(phi)

// ---------- terukur (integral tekanan) ----------

export interface HeelState {
  /** poligon yang sudah diputar, relatif G */
  poly: Pt[]
  /** tinggi muka air relatif G */
  yw: number
  Fx: number
  Fy: number
  /** lengan penegak = M_G / Fy (m, + = menegakkan) */
  GZ: number
  /** pusat apung (pusat luas terendam) relatif G */
  B: Pt
}

/** Keadaan setimbang vertikal pada sudut phi: muka air dicari agar luas terendam = Ad, lalu tekanan diintegralkan. */
export function heelState(outl: Pt[], G: Pt, phi: number, Ad: number, rho: number, g: number, n = 4): HeelState {
  const poly = rotateAbout(outl, G, phi)
  const yw = waterlineFor(poly, Ad)
  const f = pressureLoad(poly, yw, rho, g, n)
  return { poly, yw, Fx: f.Fx, Fy: f.Fy, GZ: f.Fy > 1e-12 ? f.M / f.Fy : 0, B: centroid(clipBelow(poly, yw)) }
}

/** Kurva GZ(φ) pada φ = −180…180° langkah 1° (indeks i ↔ φ = i − 180°). */
export function gzCurve(outl: Pt[], G: Pt, Ad: number, rho: number, g: number): number[] {
  const c = new Array<number>(361).fill(0)
  const sym = Math.abs(G[0]) < 1e-12
  for (let i = 180; i <= 360; i++) {
    const v = heelState(outl, G, ((i - 180) * Math.PI) / 180, Ad, rho, g, 2).GZ
    c[i] = v
    if (sym) c[360 - i] = -v
  }
  if (!sym) {
    for (let i = 0; i < 180; i++) c[i] = heelState(outl, G, ((i - 180) * Math.PI) / 180, Ad, rho, g, 2).GZ
  }
  return c
}

export function gzAt(curve: number[], deg: number): number {
  const x = (((deg + 180) % 360) + 360) % 360
  const i = Math.floor(x)
  const f = x - i
  return curve[i] * (1 - f) + curve[i + 1] * f
}

/** Akar stabil (GZ naik melewati nol) dalam derajat, terurut dari yang terdekat ke 0. */
export function stableRoots(curve: number[]): number[] {
  const out: number[] = []
  for (let i = 0; i < 360; i++) {
    const a = curve[i]
    const b = curve[i + 1]
    if (a <= 0 && b > 0) out.push(i - 180 + -a / (b - a))
  }
  return out.sort((x, y) => Math.abs(x) - Math.abs(y))
}

/** Sudut hilang stabilitas dari kesetimbangan phiS (derajat) ke arah dir (+1/−1): lengan penegak (searah dir)
 *  turun melewati nol; null = tidak ada (terguling ke sisi itu tak mungkin dalam 360°). */
export function vanishing(curve: number[], phiS: number, dir: 1 | -1): number | null {
  const st = 0.5
  const h = (x: number) => dir * gzAt(curve, x)
  for (let k = 1; k < 720; k++) {
    const x = phiS + dir * k * st
    const a = h(x)
    const b = h(x + dir * st)
    if (a > 0 && b <= 0) return x + dir * st * (a / (a - b))
  }
  return null
}

/** Lengan penegak maksimum dalam rentang [dari, ke] derajat (dirata-rata arah: nilai mutlak). */
export function gzMax(curve: number[], from: number, to: number): { gz: number; deg: number } {
  let best = { gz: 0, deg: from }
  const lo = Math.min(from, to)
  const hi = Math.max(from, to)
  for (let x = lo; x <= hi; x += 0.5) {
    const v = Math.abs(gzAt(curve, x))
    if (v > best.gz) best = { gz: v, deg: x }
  }
  return best
}

/** Cari akar f(deg) = 0 dalam [a, b] derajat dengan bagi dua (f harus berbeda tanda di ujung). */
export function bisect(f: (deg: number) => number, a: number, b: number): number {
  let fa = f(a)
  for (let i = 0; i < 50; i++) {
    const m = (a + b) / 2
    const fm = f(m)
    if (fa * fm <= 0) b = m
    else {
      a = m
      fa = fm
    }
  }
  return (a + b) / 2
}
