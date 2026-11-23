import { describe, expect, it } from 'vitest'
import { settleFinal, timeForU, tvForU, tvOf, uAvg, uRatio, voidAt, type Soil } from './consol'

const soil: Soil = { H: 5, e0: 1, Cc: 0.3, Cr: 0.05, s0: 100, ocr: 1, dq: 100 }

describe('konsolidasi Terzaghi', () => {
  it('U–Tv sesuai tabel baku', () => {
    expect(tvForU(0.5)).toBeCloseTo(0.197, 3)
    expect(tvForU(0.9)).toBeCloseTo(0.848, 3)
    expect(uAvg(1)).toBeCloseTo(0.9313, 3)
    expect(uAvg(0.1)).toBeCloseTo(0.3568, 3)
  })
  it('U kontinu dan monoton di sambungan Tv = 0,02', () => {
    expect(Math.abs(uAvg(0.0199) - uAvg(0.0201))).toBeLessThan(0.003)
    let p = 0
    for (let k = 1; k <= 200; k++) {
      const u = uAvg(k * 0.01)
      expect(u).toBeGreaterThanOrEqual(p)
      p = u
    }
  })
  it('isokron: batas drainase u=0, tengah lapis ganda, rata-rata tekanan pori = 1 − U', () => {
    expect(uRatio(0, 0.2)).toBeCloseTo(0, 6)
    expect(uRatio(2, 0.2)).toBeCloseTo(0, 6)
    expect(uRatio(1, 0.01)).toBeCloseTo(1, 3)
    let sum = 0
    const n = 400
    for (let k = 0; k < n; k++) sum += uRatio(((k + 0.5) / n) * 2, 0.3)
    expect(sum / n).toBeCloseTo(1 - uAvg(0.3), 3)
  })
  it('Tv dan waktu', () => {
    expect(tvOf(2, 1, 2.5)).toBeCloseTo(0.32, 6)
    expect(timeForU(0.9, 2, 2.5)).toBeCloseTo((0.848 * 6.25) / 2, 1)
  })
  it('penurunan: NC hitungan tangan dan OC bertahap', () => {
    expect(settleFinal(soil)).toBeCloseTo(0.75 * Math.log10(2) , 3)
    const oc = { ...soil, ocr: 2, dq: 50 }
    expect(settleFinal(oc)).toBeCloseTo(2.5 * 0.05 * Math.log10(1.5), 4)
    const oc2 = { ...soil, ocr: 2, dq: 200 }
    expect(settleFinal(oc2)).toBeCloseTo(2.5 * (0.05 * Math.log10(2) + 0.3 * Math.log10(300 / 200)), 4)
  })
  it('angka pori mengikuti jalur e–log σ′', () => {
    expect(voidAt(soil, 100)).toBeCloseTo(1, 6)
    expect(voidAt(soil, 1000)).toBeCloseTo(0.7, 6)
    expect(voidAt({ ...soil, ocr: 2 }, 400)).toBeCloseTo(1 - 0.05 * Math.log10(2) - 0.3 * Math.log10(2), 6)
  })
})
