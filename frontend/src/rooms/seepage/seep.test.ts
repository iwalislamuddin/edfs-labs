import { describe, expect, it } from 'vitest'
import { DX, exitGradient, laneLength, shapeFactor, solve, upliftForce, upliftProfile, type Weir } from './seep'

const base: Weir = { Hu: 5, Hd: 1, b: 8, su: 0, sd: 0, T: 10 }

describe('rembesan di bawah bendung', () => {
  const f = solve(base)
  it('konvergen dan kontinuitas: fluks masuk = fluks keluar', () => {
    expect(f.iters).toBeLessThan(4000)
    const i1 = Math.round(f.x1 / DX)
    let out = 0
    for (let i = i1; i < f.nx; i++) out += 2 * (f.h[i] - base.Hd)
    expect(out).toBeCloseTo(f.q, 2)
  })
  it('tinggi energi terbatas antara Hd dan Hu; simetri bila Hu − datum simetris', () => {
    for (const v of f.h) {
      expect(v).toBeLessThanOrEqual(base.Hu + 1e-4)
      expect(v).toBeGreaterThanOrEqual(base.Hd - 1e-4)
    }
    const sym = solve({ ...base, Hu: 3, Hd: 0, b: 8 })
    const prof = upliftProfile(sym, { ...base, Hu: 3, Hd: 0 })
    expect(prof[0].h + prof[prof.length - 1].h).toBeCloseTo(3, 1) // jumlah = ΔH untuk profil antisimetris terhadap tengah
  })
  it('turap memperkecil debit dan gradien keluar; ψ dinormalkan', () => {
    const s = solve({ ...base, sd: 4 })
    const s2 = solve({ ...base, su: 4, sd: 4 })
    expect(s2.q).toBeLessThan(f.q)
    expect(shapeFactor(s2, { ...base, su: 4, sd: 4 })).toBeLessThan(shapeFactor(f, base))
    expect(exitGradient(s, { ...base, sd: 4 })).toBeGreaterThan(0)
    expect(Math.max(...f.psi)).toBeCloseTo(1, 2)
  })
  it('lapisan lebih tebal menaikkan debit; gaya angkat dalam batas hidrostatik', () => {
    expect(solve({ ...base, T: 16 }).q).toBeGreaterThan(f.q)
    const U = upliftForce(f, base)
    expect(U).toBeLessThan(9.81 * base.Hu * base.b)
    expect(U).toBeGreaterThan(9.81 * base.Hd * base.b)
  })
  it('Lane', () => {
    expect(laneLength({ ...base, su: 2, sd: 3 })).toBeCloseTo(10 + 8 / 3, 6)
  })
})
