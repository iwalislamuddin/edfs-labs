// Fisika Room Consolidation: konsolidasi satu dimensi Terzaghi + kompresi e–log σ′.

/** Jumlah suku deret Fourier. */
const NT = 200
const M = (m: number) => (Math.PI * (2 * m + 1)) / 2

/** Faktor waktu Tv = cv·t / Hdr². */
export const tvOf = (cv: number, t: number, hdr: number) => (cv * t) / (hdr * hdr)

/** Rasio tekanan pori u/u0 pada kedalaman relatif Z = z/Hdr (z diukur dari batas drainase, Z ∈ [0, 2]). */
export function uRatio(Z: number, tv: number): number {
  if (tv <= 0) return 1
  let s = 0
  for (let m = 0; m < NT; m++) {
    const Mm = M(m)
    const e = Math.exp(-Mm * Mm * tv)
    if (e < 1e-14) break
    s += (2 / Mm) * Math.sin(Mm * Z) * e
  }
  return s
}

/** Derajat konsolidasi rata-rata U(Tv). */
export function uAvg(tv: number): number {
  if (tv <= 0) return 0
  if (tv < 0.02) return 2 * Math.sqrt(tv / Math.PI) // deret konvergen lambat; ini sangat akurat untuk U < 0,6
  let s = 0
  for (let m = 0; m < NT; m++) {
    const Mm = M(m)
    const e = Math.exp(-Mm * Mm * tv)
    if (e < 1e-14) break
    s += (2 / (Mm * Mm)) * e
  }
  return 1 - s
}

/** Tv untuk derajat konsolidasi U (bisection). */
export function tvForU(U: number): number {
  let lo = 0
  let hi = 10
  for (let k = 0; k < 80; k++) {
    const mid = (lo + hi) / 2
    if (uAvg(mid) < U) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

export interface Soil {
  H: number // tebal lapis lempung (m)
  e0: number
  Cc: number
  Cr: number
  s0: number // σ′0 di tengah lapis (kPa)
  ocr: number
  dq: number // tambahan tegangan Δσ (kPa)
}

/** Penurunan konsolidasi primer akhir (m): kembali ke σp′ bila OCR > 1. */
export function settleFinal(s: Soil): number {
  const sp = s.ocr * s.s0
  const s1 = s.s0 + s.dq
  const k = s.H / (1 + s.e0)
  if (s1 <= sp) return k * s.Cr * Math.log10(s1 / s.s0)
  return k * (s.Cr * Math.log10(sp / s.s0) + s.Cc * Math.log10(s1 / sp))
}

/** Angka pori pada tegangan efektif σ (lintasan kompresi pertama dari σ′0). */
export function voidAt(s: Soil, sig: number): number {
  const sp = s.ocr * s.s0
  if (sig <= sp) return s.e0 - s.Cr * Math.log10(sig / s.s0)
  return s.e0 - s.Cr * Math.log10(sp / s.s0) - s.Cc * Math.log10(sig / sp)
}

/** Jalur drainase terpanjang Hdr (m). */
export const hdrOf = (H: number, ganda: boolean) => (ganda ? H / 2 : H)

/** Waktu (tahun) untuk derajat U. */
export const timeForU = (U: number, cv: number, hdr: number) => (tvForU(U) * hdr * hdr) / cv
