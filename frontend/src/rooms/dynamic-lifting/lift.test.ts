import { describe, expect, it } from 'vitest'
import { dafBrake, dafDrop, dafLift, drum, dst, G, LEAD, period, residual1, simSwing, simulate, swingPeriod, type Rope } from './lift'

const R: Rope = { W: 100, k: 1000, zeta: 0 } // δst = 0,1 m

describe('beban pada tali elastis', () => {
  it('angkat mendadak dari tanah: DAF = 1 + v/√(g δst)', () => {
    const h = simulate(R, { kind: 'angkat', v: 0.5, ta: 0, s0: 0 })
    expect(h.Tmax / R.W).toBeCloseTo(dafLift(0.5, dst(R)), 2)
    // beban lepas dari tanah saat T = W: t = δst / v
    expect(h.tOff!).toBeCloseTo(0.1 / 0.5, 2)
  })
  it('tali kendur hanya menunda, tidak mengubah puncak (kecepatan drum sama)', () => {
    const a = simulate(R, { kind: 'angkat', v: 0.5, ta: 0, s0: 0 })
    const b = simulate(R, { kind: 'angkat', v: 0.5, ta: 0, s0: 0.2 })
    expect(b.Tmax).toBeCloseTo(a.Tmax, 1)
    expect(b.tOff! - a.tOff!).toBeCloseTo(0.4, 2)
  })
  it('percepatan drum yang halus menurunkan puncak', () => {
    const a = simulate(R, { kind: 'angkat', v: 0.5, ta: 0, s0: 0 })
    const b = simulate(R, { kind: 'angkat', v: 0.5, ta: 2, s0: 0 })
    expect(b.Tmax).toBeLessThan(a.Tmax * 0.85)
  })
  it('jatuh bebas ke tali: DAF = 1 + √(1 + 2h/δst); h = 0 memberi 2', () => {
    expect(simulate(R, { kind: 'jatuh', h: 0.2 }).Tmax / R.W).toBeCloseTo(dafDrop(0.2, 0.1), 2)
    expect(simulate(R, { kind: 'jatuh', h: 0 }).Tmax / R.W).toBeCloseTo(2, 2)
  })
  it('rem seketika saat turun = rumus angkat mendadak; tegangan awal = W', () => {
    const h = simulate(R, { kind: 'rem', v: 0.5, tb: 0, dir: -1 })
    expect(h.T[0]).toBeCloseTo(R.W, 6)
    expect(h.Tmax / R.W).toBeCloseTo(dafLift(0.5, 0.1), 2)
    expect(dafBrake(0.5, 0, 0.1, -1)).toBeCloseTo(dafLift(0.5, 0.1), 9)
  })
  it('rem dengan perlambatan konstan mengikuti rumus pulsa', () => {
    const Tn = period(R)
    for (const tb of [0.1, 0.25 * Tn, Tn, 1.2]) {
      const down = simulate(R, { kind: 'rem', v: 0.5, tb, dir: -1 })
      expect(down.Tmax / R.W).toBeCloseTo(dafBrake(0.5, tb, 0.1, -1), 2)
      const up = simulate(R, { kind: 'rem', v: 0.5, tb, dir: 1 })
      expect(up.Tmax / R.W).toBeCloseTo(dafBrake(0.5, tb, 0.1, 1), 2)
    }
  })
  it('redaman menurunkan puncak; drum berhenti di posisi yang benar', () => {
    const a = simulate(R, { kind: 'angkat', v: 0.5, ta: 0, s0: 0 })
    const b = simulate({ ...R, zeta: 0.1 }, { kind: 'angkat', v: 0.5, ta: 0, s0: 0 })
    expect(b.Tmax).toBeLessThan(a.Tmax)
    const s = { kind: 'rem', v: 0.5, tb: 1, dir: -1 } as const
    expect(drum(s, 5)[0]).toBeCloseTo(-0.5 * (LEAD + 0.5), 9)
    expect(drum(s, 5)[1]).toBe(0)
  })
})

describe('ayunan beban', () => {
  it('saat dipercepat beban tertinggal dan berayun di sekitar −a/g sampai 2a/g', () => {
    const l = 10
    const T = swingPeriod(l)
    const h = simSwing({ l, a: 0.2, ta: T, tc: 3 * T, zeta: 0 })
    expect(h.thMax).toBeCloseTo((2 * 0.2) / G, 3)
    expect(Math.min(...h.th)).toBeLessThan(0)
  })
  it('lama percepatan = satu periode: tidak ada ayunan sisa', () => {
    const l = 10
    const T = swingPeriod(l)
    const good = simSwing({ l, a: 0.2, ta: T, tc: 4, zeta: 0 })
    const bad = simSwing({ l, a: 0.2, ta: T / 2, tc: T, zeta: 0 })
    expect(good.resid).toBeLessThan(0.002)
    expect(bad.resid).toBeGreaterThan(0.05)
    expect(residual1({ l, a: 0.2, ta: T })).toBeCloseTo(0, 9)
  })
  it('troli menempuh a·ta·(ta + tc) lalu berhenti', () => {
    const h = simSwing({ l: 10, a: 0.5, ta: 2, tc: 3, zeta: 0.01 })
    expect(h.xp[h.xp.length - 1]).toBeCloseTo(0.5 * 2 * 5, 2)
    expect(h.vp[h.vp.length - 1]).toBe(0)
  })
})
