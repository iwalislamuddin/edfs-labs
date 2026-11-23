import { describe, expect, it } from 'vitest'
import { advance, computeFits, endOf, measure, newSpecs, valueAt } from './run'
import { dsPeak, dsRes, fitCircles, mcFromLine, triFail, type Params } from './soil'

const p: Params = { c: 20, phi: 30, phir: 20, dp: 4, af: 0.5, ef: 6, n: 4, smax: 300, nz: 0, v: 1 }

describe('uji virtual', () => {
  it('geser langsung: puncak dan residu terukur dekat teori, regresi memulihkan c dan φ', () => {
    const specs = newSpecs(p)
    for (const sp of specs) advance(p, 'geser', 'cd', sp, 1e9)
    expect(specs.every((s) => s.done)).toBe(true)
    for (const sp of specs) {
      const m = measure(sp)!
      expect(m.peak).toBeGreaterThan(dsPeak(p, sp.s) * 0.99)
      expect(m.peak).toBeLessThan(dsPeak(p, sp.s) * 1.01)
      expect(Math.abs(m.res - dsRes(p, sp.s))).toBeLessThan(dsRes(p, sp.s) * 0.04)
    }
    const f = mcFromLine(specs.map((s) => [s.s, measure(s)!.peak] as [number, number]))!
    expect(Math.abs(f.phi - 30)).toBeLessThan(0.6)
    expect(Math.abs(f.c - 20)).toBeLessThan(3)
  })
  it('triaksial CU: peak q ≈ qf, u terukur ≈ u teori, lingkaran efektif memberi φ′ ≈ input', () => {
    const specs = newSpecs(p)
    for (const sp of specs) advance(p, 'triaksial', 'cu', sp, 1e9)
    const circles = specs.map((sp) => {
      const m = measure(sp)!
      const f = triFail(p, sp.s, true, sp.k)
      expect(Math.abs(m.peak - f.q)).toBeLessThan(f.q * 0.015)
      expect(Math.abs(m.uPeak - f.u)).toBeLessThan(Math.abs(f.u) * 0.03 + 1)
      return { s1: sp.s + m.peak - m.uPeak, s3: sp.s - m.uPeak }
    })
    const m = fitCircles(circles)!
    expect(Math.abs(m.phi - 30)).toBeLessThan(1)
  })
  it('advance bertahap = sekali jalan; tidak mundur', () => {
    const a = newSpecs(p)[1]
    const b = newSpecs(p)[1]
    const end = endOf(p, 'geser', a.s)
    for (let t = 0.1; t <= 1.0001; t += 0.1) advance(p, 'geser', 'cd', a, t * end)
    advance(p, 'geser', 'cd', b, end)
    expect(a.data).toEqual(b.data)
    advance(p, 'geser', 'cd', a, 0)
    expect(a.pos).toBeCloseTo(end, 6)
    expect(valueAt(p, 'geser', 'cd', a, 0).y).toBe(0)
  })
})

describe('computeFits', () => {
  it('geser: φ dan φr dari benda uji selesai; belum cukup data → null', () => {
    const specs = newSpecs(p)
    expect(computeFits('geser', 'cd', specs).main).toBeNull()
    for (const sp of specs) advance(p, 'geser', 'cd', sp, 1e9)
    const f = computeFits('geser', 'cd', specs)
    expect(Math.abs(f.main!.phi - 30)).toBeLessThan(0.6)
    expect(Math.abs(f.resPhi! - 20)).toBeLessThan(1.5)
  })
  it('triaksial CU: selubung total lebih landai dari efektif', () => {
    const q: Params = { ...p, c: 0, af: 0.8 }
    const specs = newSpecs(q)
    for (const sp of specs) advance(q, 'triaksial', 'cu', sp, 1e9)
    const f = computeFits('triaksial', 'cu', specs)
    expect(Math.abs(f.main!.phi - 30)).toBeLessThan(1)
    expect(f.total!.phi).toBeLessThan(f.main!.phi - 5)
  })
})
