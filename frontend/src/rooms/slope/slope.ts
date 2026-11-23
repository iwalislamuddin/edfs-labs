// Fisika Room Slope: stabilitas lereng lingkaran gelincir, metode irisan (Fellenius & Bishop sederhana).
// Koordinat: kaki lereng (0,0), y ke atas. Lereng naik ke kanan dengan sudut β sampai tinggi H, lalu mendatar.

export interface Slope {
  H: number // tinggi lereng (m)
  beta: number // sudut lereng (derajat)
  c: number // kohesi efektif (kPa)
  phi: number // sudut geser efektif (derajat)
  gam: number // berat isi (kN/m³)
  ru: number // rasio tekanan pori ru = u/(γ h)
  kh: number // koefisien gempa horizontal (pseudo-statik)
}
export interface Circle {
  xc: number
  yc: number
  R: number
}
export interface SliceR {
  x: number // tengah irisan
  b: number
  h: number // tinggi irisan
  alpha: number // sudut dasar (rad), + bila di kanan pusat
  W: number
  drive: number // W sinα + gaya gempa
  resist: number // tahanan geser Fellenius
}
export interface Result {
  ok: boolean
  fs: number // Fellenius
  fsB: number // Bishop sederhana
  slices: SliceR[]
  xa: number // titik keluar (kiri)
  xb: number // titik masuk (kanan)
  arc: number // panjang busur
}

const rad = (d: number) => (d * Math.PI) / 180

/** Tinggi permukaan tanah di x. */
export const ground = (s: Slope, x: number) => (x <= 0 ? 0 : Math.min(s.H, x * Math.tan(rad(s.beta))))
export const crestX = (s: Slope) => s.H / Math.tan(rad(s.beta))

/** Lingkaran menyinggung y = −Df, pusat (xc, yc). */
export const circleOf = (xc: number, yc: number, Df: number): Circle => ({ xc, yc, R: yc + Df })

/** Titik potong lingkaran dengan permukaan tanah (kiri xa, kanan xb); null bila tidak memotong. */
export function intersections(s: Slope, c: Circle): [number, number] | null {
  // fungsi g(x) = permukaan − dasar lingkaran bagian bawah; cari tanda berubah pada rentang x
  const lo = c.xc - c.R
  const hi = c.xc + c.R
  const f = (x: number) => ground(s, x) - (c.yc - Math.sqrt(Math.max(0, c.R * c.R - (x - c.xc) ** 2)))
  const n = 600
  let prev = f(lo)
  let xa: number | null = null
  let xb: number | null = null
  for (let k = 1; k <= n; k++) {
    const x = lo + ((hi - lo) * k) / n
    const cur = f(x)
    if (prev <= 0 && cur > 0 && xa === null) {
      // bisection
      let a = x - (hi - lo) / n
      let b = x
      for (let q = 0; q < 40; q++) {
        const m = (a + b) / 2
        if (f(m) <= 0) a = m
        else b = m
      }
      xa = (a + b) / 2
    }
    if (prev > 0 && cur <= 0) {
      let a = x - (hi - lo) / n
      let b = x
      for (let q = 0; q < 40; q++) {
        const m = (a + b) / 2
        if (f(m) > 0) a = m
        else b = m
      }
      xb = (a + b) / 2
    }
    prev = cur
  }
  return xa !== null && xb !== null && xb > xa ? [xa, xb] : null
}

export function analyze(s: Slope, c: Circle, n = 40): Result {
  const bad: Result = { ok: false, fs: NaN, fsB: NaN, slices: [], xa: 0, xb: 0, arc: 0 }
  const it = intersections(s, c)
  if (!it) return bad
  const [xa, xb] = it
  const b = (xb - xa) / n
  const tphi = Math.tan(rad(s.phi))
  const slices: SliceR[] = []
  let arc = 0
  for (let k = 0; k < n; k++) {
    const x = xa + (k + 0.5) * b
    const yb = c.yc - Math.sqrt(Math.max(0, c.R * c.R - (x - c.xc) ** 2))
    const h = ground(s, x) - yb
    if (h <= 0) continue
    const sinA = (x - c.xc) / c.R
    const alpha = Math.asin(Math.max(-1, Math.min(1, sinA)))
    const W = s.gam * h * b
    const ym = (ground(s, x) + yb) / 2
    const l = b / Math.cos(alpha)
    arc += l
    const drive = W * sinA + (s.kh * W * (c.yc - ym)) / c.R
    const N = W * Math.cos(alpha) - s.ru * W / Math.cos(alpha)
    slices.push({ x, b, h, alpha, W, drive, resist: s.c * l + Math.max(0, N) * tphi })
  }
  const D = slices.reduce((a, q) => a + q.drive, 0)
  if (!slices.length || D <= 1e-9) return { ...bad, ok: true, fs: Infinity, fsB: Infinity, slices, xa, xb, arc }
  const fs = slices.reduce((a, q) => a + q.resist, 0) / D
  // Bishop sederhana (iterasi)
  let F = Math.max(fs, 0.5)
  for (let k = 0; k < 60; k++) {
    let num = 0
    for (const q of slices) {
      const ca = Math.cos(q.alpha)
      const m = ca * (1 + (Math.tan(q.alpha) * tphi) / F)
      num += (s.c * q.b + q.W * (1 - s.ru) * tphi) / Math.max(m, 0.05)
    }
    const Fn = num / D
    if (Math.abs(Fn - F) < 1e-7) {
      F = Fn
      break
    }
    F = Fn
  }
  return { ok: true, fs, fsB: F, slices, xa, xb, arc }
}

export interface Search {
  xs: number[]
  ys: number[]
  fs: number[][] // [iy][ix], NaN bila tidak valid
  best: { xc: number; yc: number; fs: number } | null
}

/** Pencarian pusat lingkaran kritis pada grid, Df tetap. */
export function search(s: Slope, Df: number, nx = 26, ny = 20): Search {
  const xcrest = crestX(s)
  const x0 = -0.5 * s.H
  const x1 = xcrest + 0.8 * s.H
  const y0 = s.H * 1.05
  const y1 = s.H * 2.8
  const xs = Array.from({ length: nx }, (_, i) => x0 + ((x1 - x0) * i) / (nx - 1))
  const ys = Array.from({ length: ny }, (_, j) => y0 + ((y1 - y0) * j) / (ny - 1))
  let best: Search['best'] = null
  const fs = ys.map((yc) =>
    xs.map((xc) => {
      const r = analyze(s, circleOf(xc, yc, Df), 24)
      const v = r.ok && Number.isFinite(r.fsB) ? r.fsB : NaN
      if (Number.isFinite(v) && (!best || v < best.fs)) best = { xc, yc, fs: v }
      return v
    }),
  )
  return { xs, ys, fs, best }
}
