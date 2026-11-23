// Fisika Room Seepage: rembesan permanen di bawah bendung (Laplace, beda hingga volume-hingga + SOR).
// Tanah homogen isotropik, dasar kedap. Datum tinggi = permukaan tanah. Sel persegi 0,5 m.

export const DX = 0.5
export const UP = 10 // panjang tanah hulu (m)
export const DN = 14 // panjang tanah hilir (m)

export interface Weir {
  Hu: number // tinggi muka air hulu di atas permukaan tanah (m)
  Hd: number // hilir
  b: number // lebar dasar bendung (m)
  su: number // kedalaman turap hulu (m)
  sd: number // kedalaman turap hilir (m)
  T: number // tebal lapisan tanah permeabel (m)
}

export interface Field {
  nx: number
  ny: number
  h: Float32Array // tinggi energi di pusat sel (ny × nx, baris 0 = permukaan)
  hn: Float32Array // di titik sudut (ny+1 × nx+1), untuk kontur
  psi: Float32Array // fungsi aliran di titik sudut, dinormalkan terhadap q
  q: number // debit per m lebar untuk k = 1 (m²/det per k)
  iters: number
  x0: number // x tepi kiri bendung
  x1: number // x tepi kanan bendung
}

export function solve(w: Weir): Field {
  const nx = Math.round((UP + w.b + DN) / DX)
  const ny = Math.round(w.T / DX)
  const x0 = UP
  const x1 = UP + w.b
  const i0 = Math.round(x0 / DX)
  const i1 = Math.round(x1 / DX)
  const ju = Math.round(w.su / DX)
  const jd = Math.round(w.sd / DX)
  const h = new Float32Array(nx * ny)
  // kondisi awal: interpolasi linear sepanjang x
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) h[j * nx + i] = w.Hu + ((w.Hd - w.Hu) * i) / (nx - 1)
  // penghalang: sisi kanan sel (i,j) tertutup bila turap
  const blockR = (i: number, j: number) => (i === i0 - 1 && j < ju) || (i === i1 - 1 && j < jd)
  // sel baris 0 dengan kontak ke air (Dirichlet separuh sel)
  const topHead = (i: number): number | null => (i < i0 ? w.Hu : i >= i1 ? w.Hd : null)
  const omega = 1.92
  let iters = 0
  for (; iters < 4000; iters++) {
    let maxd = 0
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        let sg = 0
        let sh = 0
        if (i > 0 && !blockR(i - 1, j)) {
          sg += 1
          sh += h[j * nx + i - 1]
        }
        if (i < nx - 1 && !blockR(i, j)) {
          sg += 1
          sh += h[j * nx + i + 1]
        }
        if (j > 0) {
          sg += 1
          sh += h[(j - 1) * nx + i]
        }
        if (j < ny - 1) {
          sg += 1
          sh += h[(j + 1) * nx + i]
        }
        if (j === 0) {
          const th = topHead(i)
          if (th !== null) {
            sg += 2
            sh += 2 * th
          }
        }
        if (sg === 0) continue
        const old = h[j * nx + i]
        const nw = old + omega * (sh / sg - old)
        h[j * nx + i] = nw
        const d = Math.abs(nw - old)
        if (d > maxd) maxd = d
      }
    }
    if (maxd < 2e-6) break
  }
  // debit: total masuk lewat permukaan hulu
  let q = 0
  for (let i = 0; i < i0; i++) q += 2 * (w.Hu - h[i])
  // fungsi aliran di titik sudut: ψ(ic, jc) = Σ_{j ≥ jc} fluks horizontal melalui muka ic (kanan +)
  const psi = new Float32Array((nx + 1) * (ny + 1))
  for (let ic = 1; ic < nx; ic++) {
    let acc = 0
    for (let jc = ny - 1; jc >= 0; jc--) {
      if (!blockR(ic - 1, jc)) acc += h[jc * nx + ic - 1] - h[jc * nx + ic]
      psi[jc * (nx + 1) + ic] = acc
    }
  }
  // sisi kiri/kanan dan dasar kedap: ψ = 0 (nilai awal array). Di permukaan ψ naik 0→q di hulu dan turun q→0 di hilir.
  // dinormalkan
  for (let k = 0; k < psi.length; k++) psi[k] = q > 0 ? psi[k] / q : 0
  // tinggi di titik sudut: rata-rata sel sekitar, Dirichlet di permukaan basah
  const hn = new Float32Array((nx + 1) * (ny + 1))
  for (let jc = 0; jc <= ny; jc++) {
    for (let ic = 0; ic <= nx; ic++) {
      let s = 0
      let n = 0
      for (const [di, dj] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) {
        const i = ic + di
        const j = jc + dj
        if (i < 0 || j < 0 || i >= nx || j >= ny) continue
        s += h[j * nx + i]
        n++
      }
      hn[jc * (nx + 1) + ic] = s / n
      if (jc === 0) {
        const wet = [ic - 1, ic].filter((i) => i >= 0 && i < nx).map(topHead).filter((v): v is number => v !== null)
        if (wet.length && wet.every((v) => v === wet[0])) hn[ic] = wet[0]
      }
    }
  }
  return { nx, ny, h, hn, psi, q, iters, x0, x1 }
}

/** Faktor bentuk q / (k ΔH), ΔH = Hu − Hd. */
export const shapeFactor = (f: Field, w: Weir) => f.q / (w.Hu - w.Hd)

/** Tinggi energi di dasar bendung (x dari tepi hulu 0..b) — profil gaya angkat. */
export function upliftProfile(f: Field, _w?: Weir): { x: number; h: number }[] {
  const i0 = Math.round(f.x0 / DX)
  const i1 = Math.round(f.x1 / DX)
  const out: { x: number; h: number }[] = []
  for (let i = i0; i < i1; i++) out.push({ x: (i - i0 + 0.5) * DX, h: f.h[i] })
  return out
}

/** Gaya angkat total per m (kN/m), berat air γw = 9,81 kN/m³; tekanan pori = γw·h (datum permukaan). */
export function upliftForce(f: Field, w: Weir, gw = 9.81): number {
  return upliftProfile(f, w).reduce((s, p) => s + gw * p.h * DX, 0)
}

/** Gradien keluar rata-rata pada 1 m hilir tumit hilir bendung (beda tinggi energi / jarak ke permukaan). */
export function exitGradient(f: Field, w: Weir): number {
  const i1 = Math.round(f.x1 / DX)
  let s = 0
  let n = 0
  for (let i = i1; i < Math.min(f.nx, i1 + 2); i++) {
    s += (f.h[i] - w.Hd) / (DX / 2)
    n++
  }
  return n ? s / n : 0
}

/** Gradien kritis i_cr = (Gs − 1)/(1 + e). */
export const critGradient = (Gs: number, e: number) => (Gs - 1) / (1 + e)

/** Panjang rayap terbobot Lane: Σ Lv + ⅓ Σ Lh (m) di sepanjang kontur dasar bendung dan turap. */
export const laneLength = (w: Weir) => 2 * w.su + 2 * w.sd + w.b / 3

/** Ruas garis kontur (koordinat indeks titik sudut) untuk level tertentu. */
export function contour(field: Float32Array, nxn: number, nyn: number, level: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = []
  const at = (i: number, j: number) => field[j * nxn + i] - level
  const lerp = (a: number, b: number) => (a === b ? 0.5 : a / (a - b))
  for (let j = 0; j < nyn - 1; j++) {
    for (let i = 0; i < nxn - 1; i++) {
      const a = at(i, j)
      const b = at(i + 1, j)
      const c = at(i + 1, j + 1)
      const d = at(i, j + 1)
      const pts: [number, number][] = []
      if (a > 0 !== b > 0) pts.push([i + lerp(a, b), j])
      if (b > 0 !== c > 0) pts.push([i + 1, j + lerp(b, c)])
      if (d > 0 !== c > 0) pts.push([i + lerp(d, c), j + 1])
      if (a > 0 !== d > 0) pts.push([i, j + lerp(a, d)])
      if (pts.length === 2) out.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]])
      else if (pts.length === 4) out.push([pts[0][0], pts[0][1], pts[1][0], pts[1][1]], [pts[2][0], pts[2][1], pts[3][0], pts[3][1]])
    }
  }
  return out
}
