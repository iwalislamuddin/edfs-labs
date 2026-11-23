import { describe, expect, it } from 'vitest'
import { analyze, circleOf, crestX, ground, intersections, search, type Slope } from './slope'

const s: Slope = { H: 10, beta: 30, c: 10, phi: 25, gam: 18, ru: 0, kh: 0 }

describe('stabilitas lereng', () => {
  it('geometri permukaan', () => {
    expect(ground(s, -3)).toBe(0)
    expect(ground(s, crestX(s))).toBeCloseTo(10, 6)
    expect(ground(s, 100)).toBe(10)
  })
  it('potongan lingkaran dengan permukaan', () => {
    const c = circleOf(10, 16, 3)
    const it = intersections(s, c)
    expect(it).not.toBeNull()
    expect(it![1]).toBeGreaterThan(it![0])
  })
  it('tanpa kekuatan geser (c = 0, φ = 0) FS = 0; tanpa pori & tanpa gempa FS positif', () => {
    const t: Slope = { ...s, c: 0, phi: 0 }
    expect(analyze(t, circleOf(8, 18, 2)).fs).toBeCloseTo(0, 6)
    expect(analyze(s, circleOf(8, 18, 2)).fs).toBeGreaterThan(0)
  })
  it('Bishop ≥ Fellenius pada kondisi umum, dan monoton terhadap c, φ, ru, kh', () => {
    const r0 = analyze(s, circleOf(8, 18, 2), 40)
    expect(r0.fsB).toBeGreaterThanOrEqual(r0.fs - 1e-6)
    expect(analyze({ ...s, c: 30 }, circleOf(8, 18, 2)).fsB).toBeGreaterThan(r0.fsB)
    expect(analyze({ ...s, phi: 35 }, circleOf(8, 18, 2)).fsB).toBeGreaterThan(r0.fsB)
    expect(analyze({ ...s, ru: 0.4 }, circleOf(8, 18, 2)).fsB).toBeLessThan(r0.fsB)
    expect(analyze({ ...s, kh: 0.15 }, circleOf(8, 18, 2)).fsB).toBeLessThan(r0.fsB)
  })
  it('pencarian menemukan FS minimum ≤ lingkaran sembarang', () => {
    const sr = search(s, 2)
    expect(sr.best).not.toBeNull()
    const r = analyze(s, circleOf(8, 18, 2), 24)
    expect(sr.best!.fs).toBeLessThanOrEqual(r.fsB + 1e-6)
  })
  it('tanah kohesif φ = 0: Fellenius = Bishop = ΣcL / ΣW sinα (hitungan tangan)', () => {
    const t: Slope = { ...s, phi: 0, c: 30 }
    const r = analyze(t, circleOf(8, 18, 2), 60)
    const d = r.slices.reduce((a, q) => a + q.W * Math.sin(q.alpha), 0)
    expect(r.fs).toBeCloseTo((30 * r.arc) / d, 4)
    expect(r.fsB).toBeCloseTo(r.fs, 4)
  })
})
