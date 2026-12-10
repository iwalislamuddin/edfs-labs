import { describe, expect, it } from 'vitest'
import { bridle, E_STEEL, euler, levelL2, RAD, solveLegs, spreader, type V3 } from './rigging'

describe('sling dua kaki', () => {
  it('simetris: T = W / (2 cos θ)', () => {
    const o = bridle({ a: 4, L1: 4, L2: 4, e: 0, hg: 1, W: 100 })
    expect(o.state).toBe('ok')
    expect(o.th1).toBeCloseTo(30, 6)
    expect(o.T1).toBeCloseTo(100 / (2 * Math.cos(30 * RAD)), 6)
    expect(o.T2).toBeCloseTo(o.T1, 9)
    expect(o.beta).toBeCloseTo(0, 9)
    expect(o.H).toBeCloseTo(50 * Math.tan(30 * RAD), 6)
  })
  it('titik berat eksentris: beban miring, keseimbangan tetap terpenuhi', () => {
    const o = bridle({ a: 4, L1: 4, L2: 4, e: 0.5, hg: 1, W: 100 })
    expect(o.beta).toBeCloseTo(Math.atan2(0.5, 1 + Math.sqrt(12)) / RAD, 6)
    // ΣFy = W dan ΣFx = 0 di sumbu dunia
    expect(o.T1 * Math.cos(o.th1 * RAD) + o.T2 * Math.cos(o.th2 * RAD)).toBeCloseTo(100, 6)
    expect(o.T1 * Math.sin(o.th1 * RAD)).toBeCloseTo(o.T2 * Math.sin(o.th2 * RAD), 6)
    // sling di sisi titik berat memikul lebih besar
    expect(o.T2).toBeGreaterThan(o.T1)
  })
  it('levelL2 membuat beban datar dan gaya vertikal mengikuti tuas', () => {
    const L2 = levelL2(4, 4, 0.6)!
    const o = bridle({ a: 4, L1: 4, L2, e: 0.6, hg: 1, W: 100 })
    expect(o.beta).toBeCloseTo(0, 9)
    expect(o.T2 * Math.cos(o.th2 * RAD)).toBeCloseTo((100 * 2.6) / 4, 6)
  })
  it('geometri mustahil dan sling kendur', () => {
    expect(bridle({ a: 4, L1: 1.5, L2: 2, e: 0, hg: 1, W: 100 }).state).toBe('geom')
    expect(bridle({ a: 2, L1: 3, L2: 3, e: 1.8, hg: 0.1, W: 100 }).state).toBe('kendur')
  })
})

describe('sling banyak kaki', () => {
  const rect: V3[] = [[-2, -1, 0], [2, -1, 0], [2, 1, 0], [-2, 1, 0]]
  const cosT = 4 / Math.hypot(2, 1, 4)
  it('4 kaki simetris berbagi rata: T = W / (4 cos θ)', () => {
    const o = solveLegs({ pts: rect, hook: [0, 0, 4], W: 100, ea: 20000 })
    expect(o.ok).toBe(true)
    o.T.forEach((x) => expect(x).toBeCloseTo(100 / (4 * cosT), 6))
  })
  it('4 kaki, satu sling terlalu pendek: dua kaki diagonal memikul semuanya', () => {
    const o = solveLegs({ pts: rect, hook: [0, 0, 4], W: 100, ea: 20000, short: [0.05, 0, 0, 0] })
    expect(o.ok).toBe(true)
    expect(o.slack).toEqual([false, true, false, true])
    expect(o.T[0]).toBeCloseTo(100 / (2 * cosT), 6)
    expect(o.T[2]).toBeCloseTo(100 / (2 * cosT), 6)
  })
  it('3 kaki statis tertentu: kesalahan panjang tidak mengubah gaya', () => {
    const tri: V3[] = [[-2, -1, 0], [2, -1, 0], [0, 1, 0]]
    const a = solveLegs({ pts: tri, hook: [0.2, -0.1, 4], W: 100, ea: 20000 })
    const b = solveLegs({ pts: tri, hook: [0.2, -0.1, 4], W: 100, ea: 20000, short: [0.03, 0, 0] })
    expect(a.ok && b.ok).toBe(true)
    a.T.forEach((x, j) => expect(b.T[j]).toBeCloseTo(x, 6))
    expect(a.T.reduce((s, x, j) => s + x * Math.cos(a.theta[j] * RAD), 0)).toBeCloseTo(100, 6)
  })
})

describe('spreader beam', () => {
  it('simetris: C = (W/2) / tan α', () => {
    const o = spreader({ W: 100, Wb: 0, a: 6, h: 3, e: 0 })
    expect(o.V1).toBeCloseTo(50, 9)
    expect(o.al1).toBeCloseTo(45, 9)
    expect(o.C).toBeCloseTo(50, 9)
    expect(o.T1).toBeCloseTo(50 / Math.sin(45 * RAD), 9)
  })
  it('eksentris: hook di atas titik berat gabungan, komponen horizontal sama', () => {
    const o = spreader({ W: 100, Wb: 10, a: 6, h: 3, e: 0.6 })
    expect(o.V1 + o.V2).toBeCloseTo(100, 9)
    expect(o.xc).toBeCloseTo(60 / 110, 9)
    expect(o.T1 * Math.cos(o.al1 * RAD)).toBeCloseTo(o.T2 * Math.cos(o.al2 * RAD), 9)
    expect(o.T1 * Math.sin(o.al1 * RAD) + o.T2 * Math.sin(o.al2 * RAD)).toBeCloseTo(110, 9)
    expect(o.C).toBeCloseTo(o.T1 * Math.cos(o.al1 * RAD), 9)
  })
  it('Euler', () => {
    expect(euler(E_STEEL, 1e-5, 6)).toBeCloseTo((Math.PI ** 2 * 2000) / 36, 6)
  })
})
