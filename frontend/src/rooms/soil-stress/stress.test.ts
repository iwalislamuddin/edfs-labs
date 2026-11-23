import { describe, expect, it } from 'vitest'
import { cornerI, DMAX, GW, planeForce, poreU, sigApprox, sigmaEff, sigmaV, sigmaZ, sigPoint, sigRect, sigStrip, type LoadSpec, type Profile } from './stress'

const lay = (gam: number, gsat: number) => ({ name: 'x', gam, gsat, color: '#000' })
const base = (o: Partial<Profile> = {}): Profile => ({
  layers: [lay(16, 19), lay(15, 17), lay(18, 20)],
  h1: 4,
  h2: 5,
  zw: 2,
  hc: 0,
  q: 0,
  ...o,
})

describe('tegangan efektif', () => {
  it('hitungan tangan: MAT 2 m, di dasar lapis 1 dan 2', () => {
    const P = base()
    // z = 4: 2·16 + 2·19 = 70; u = 2·9,81
    expect(sigmaV(P, 4)).toBeCloseTo(70, 9)
    expect(poreU(P, 4)).toBeCloseTo(2 * GW, 9)
    expect(sigmaEff(P, 4)).toBeCloseTo(70 - 2 * GW, 9)
    // z = 9: 70 + 5·17 = 155
    expect(sigmaV(P, 9)).toBeCloseTo(155, 9)
    expect(sigmaEff(P, 9)).toBeCloseTo(155 - 7 * GW, 9)
  })
  it('beban merata menambah σv, u tetap, σ′ naik sebesar q', () => {
    const a = base()
    const b = base({ q: 50 })
    expect(sigmaEff(b, 8) - sigmaEff(a, 8)).toBeCloseTo(50, 9)
    expect(poreU(b, 8)).toBe(poreU(a, 8))
  })
  it('MAT turun → σ′ naik; MAT di permukaan → σ′ = Σ γ′·h', () => {
    const P0 = base({ zw: 0 })
    expect(sigmaEff(P0, 4)).toBeCloseTo(4 * (19 - GW), 9)
    expect(sigmaEff(base({ zw: 6 }), 8)).toBeGreaterThan(sigmaEff(base({ zw: 2 }), 8))
  })
  it('kapiler: zona jenuh sampai zw − hc dengan u negatif; σ′ di bawah MAT tidak berubah relatif satu sama lain', () => {
    const P = base({ zw: 3, hc: 1 })
    expect(poreU(P, 2.5)).toBeCloseTo(-0.5 * GW, 9)
    expect(poreU(P, 1.5)).toBe(0)
    // di puncak zona kapiler (z = zw − hc), u = −γw·hc → σ′ = σ + γw·hc; di zw u = 0
    expect(sigmaEff(P, 2.0001)).toBeCloseTo(sigmaV(P, 2.0001) + GW, 2)
    // di bawah zona kapiler efek hc pada σ′ hilang sebagian: σv naik (jenuh), u sama → σ′ naik γsat·hc − γ·hc
    const P0 = base({ zw: 3, hc: 0 })
    expect(sigmaEff(P, 8) - sigmaEff(P0, 8)).toBeCloseTo(1 * (19 - 16), 9)
  })
  it('kontinu di batas lapis dan menaik terhadap z', () => {
    const P = base()
    expect(sigmaV(P, 4 + 1e-9)).toBeCloseTo(sigmaV(P, 4 - 1e-9), 6)
    expect(sigmaV(P, DMAX)).toBeGreaterThan(sigmaV(P, 9))
  })
})

describe('Boussinesq', () => {
  it('titik: di bawah beban σz = 3Q/(2π z²)', () => {
    expect(sigPoint(1000, 0, 2)).toBeCloseTo((3 * 1000) / (2 * Math.PI * 4), 9)
  })
  it('titik: gaya pada bidang z = Q (kesetimbangan)', () => {
    const s: LoadSpec = { ld: 'titik', Q: 1000, qb: 0, B: 0, L: 0 }
    expect(planeForce(s, 3)! / 1000).toBeCloseTo(1, 2)
  })
  it('lajur: gaya pada bidang z = qB; z → 0 memberi q di bawah beban', () => {
    const s: LoadSpec = { ld: 'lajur', Q: 0, qb: 200, B: 4, L: 0 }
    expect(planeForce(s, 2)! / 800).toBeCloseTo(1, 2)
    expect(sigStrip(200, 4, 0, 1e-9)).toBeCloseTo(200, 9)
    expect(sigStrip(200, 4, 0, 0.01)).toBeCloseTo(200, 0)
  })
  it('lajur: sumbu σz = q/π (α + sin α), α = 2 atan(B/2z)', () => {
    const al = 2 * Math.atan(2 / 3)
    expect(sigStrip(100, 4, 0, 3)).toBeCloseTo((100 / Math.PI) * (al + Math.sin(al)), 9)
  })
  it('lajur: simetri dan menurun menjauhi sumbu', () => {
    expect(sigStrip(100, 4, 3, 2)).toBeCloseTo(sigStrip(100, 4, -3, 2), 12)
    expect(sigStrip(100, 4, 3, 2)).toBeLessThan(sigStrip(100, 4, 0, 2))
  })
  it('persegi: faktor sudut Fadum m = n = 1 → 0,1752', () => {
    expect(cornerI(1, 1, 1)).toBeCloseTo(0.1752, 3)
  })
  it('persegi: dangkal → q di bawah beban; L besar → mendekati lajur', () => {
    expect(sigRect(100, 4, 6, 0, 1e-4)).toBeCloseTo(100, 1)
    expect(sigRect(100, 4, 4000, 0, 3)).toBeCloseTo(sigStrip(100, 4, 0, 3), 1)
    expect(sigRect(100, 4, 4000, 5, 3)).toBeCloseTo(sigStrip(100, 4, 5, 3), 1)
  })
  it('persegi bujur sangkar: sumbu = 4 × sudut', () => {
    expect(sigRect(100, 2, 2, 0, 2)).toBeCloseTo(100 * 4 * cornerI(1, 1, 2), 9)
  })
  it('2:1 mendekati eksak pada kedalaman sedang dan sigmaZ meneruskan ke rumus yang benar', () => {
    const s: LoadSpec = { ld: 'lajur', Q: 0, qb: 200, B: 4, L: 0 }
    const ex = sigmaZ(s, 0, 4)
    expect(Math.abs(sigApprox(s, 4)! - ex) / ex).toBeLessThan(0.15)
    expect(sigApprox({ ...s, ld: 'titik' }, 4)).toBeNull()
  })
})
