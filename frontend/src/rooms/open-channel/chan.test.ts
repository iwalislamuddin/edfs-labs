import { describe, expect, it } from 'vitest'
import {
  area,
  belanger,
  conjugate,
  criticalDepth,
  criticalSlope,
  depthAtEnergy,
  firstMoment,
  froude,
  G,
  hydraulicJump,
  manningQ,
  normalDepth,
  overBump,
  specificEnergy,
  topWidth,
  yQmax,
  type Sec,
} from './chan'

const rect: Sec = { kind: 'persegi', b: 5, m: 0, D: 0 }
const trap: Sec = { kind: 'trapesium', b: 4, m: 1.5, D: 0 }
const tri: Sec = { kind: 'segitiga', b: 0, m: 2, D: 0 }
const circ: Sec = { kind: 'lingkaran', b: 0, m: 0, D: 2 }

/** integrasi numerik momen pertama luas ∫(y−s)·T(s) ds */
function momentNumeric(s: Sec, y: number) {
  const N = 4000
  let acc = 0
  for (let i = 0; i < N; i++) {
    const t = ((i + 0.5) * y) / N
    acc += (y - t) * topWidth(s, t) * (y / N)
  }
  return acc
}

describe('geometri', () => {
  it('momen pertama closed-form = integrasi numerik', () => {
    for (const s of [rect, trap, tri, circ]) {
      for (const y of [0.2, 0.7, s.kind === 'lingkaran' ? 1.5 : 2]) {
        expect(firstMoment(s, y)).toBeCloseTo(momentNumeric(s, y), 3)
      }
    }
  })
  it('dA/dy = T', () => {
    for (const s of [rect, trap, tri, circ]) {
      const y = 0.8
      const h = 1e-5
      expect((area(s, y + h) - area(s, y - h)) / (2 * h)).toBeCloseTo(topWidth(s, y), 4)
    }
  })
})

describe('Manning', () => {
  it('persegi: yn menghasilkan Q kembali', () => {
    const yn = normalDepth(rect, 12, 0.015, 0.001)!
    expect(manningQ(rect, yn, 0.015, 0.001)).toBeCloseTo(12, 6)
  })
  it('kasus buku: b=5 y=2 n=0,015 S=0,001 → Q ≈ 10,5 m³/s', () => {
    // A = 10, P = 9, R = 1,111 → Q = 10·1,111^(2/3)·√0,001/0,015
    const q = manningQ(rect, 2, 0.015, 0.001)
    expect(q).toBeCloseTo(((10 * (10 / 9) ** (2 / 3)) * Math.sqrt(0.001)) / 0.015, 8)
  })
  it('lingkaran: Qmax pada ≈ 0,938 D dan melebihinya → null', () => {
    expect(yQmax(circ) / circ.D).toBeCloseTo(0.938, 2)
    const qmax = manningQ(circ, yQmax(circ), 0.013, 0.005)
    expect(normalDepth(circ, qmax * 1.01, 0.013, 0.005)).toBeNull()
    expect(normalDepth(circ, qmax * 0.5, 0.013, 0.005)).not.toBeNull()
  })
})

describe('aliran kritis & energi spesifik', () => {
  it('persegi: yc = (q²/g)^(1/3), Emin = 1,5 yc', () => {
    const Q = 15
    const yc = criticalDepth(rect, Q)
    expect(yc).toBeCloseTo(Math.cbrt((Q / rect.b) ** 2 / G), 6)
    expect(specificEnergy(rect, yc, Q)).toBeCloseTo(1.5 * yc, 6)
    expect(froude(rect, yc, Q)).toBeCloseTo(1, 6)
  })
  it('kedalaman alternatif punya E sama', () => {
    const Q = 15
    const E = 3
    const ys = depthAtEnergy(trap, Q, E, true)!
    const yp = depthAtEnergy(trap, Q, E, false)!
    expect(ys).toBeGreaterThan(criticalDepth(trap, Q))
    expect(yp).toBeLessThan(criticalDepth(trap, Q))
    expect(specificEnergy(trap, ys, Q)).toBeCloseTo(E, 8)
    expect(specificEnergy(trap, yp, Q)).toBeCloseTo(E, 8)
  })
  it('E di bawah Emin → tak ada solusi; kemiringan kritis → yn = yc', () => {
    const Q = 15
    expect(depthAtEnergy(rect, Q, 0.5 * specificEnergy(rect, criticalDepth(rect, Q), Q), true)).toBeNull()
    const Sc = criticalSlope(rect, Q, 0.015)
    expect(normalDepth(rect, Q, 0.015, Sc)).toBeCloseTo(criticalDepth(rect, Q), 5)
  })
})

describe('loncatan hidrolis', () => {
  it('persegi: konjugasi numerik = Bélanger', () => {
    const Q = 15
    const y1 = 0.4
    const Fr1 = froude(rect, y1, Q)
    expect(Fr1).toBeGreaterThan(1)
    expect(conjugate(rect, Q, y1, true)!).toBeCloseTo(belanger(y1, Fr1), 6)
  })
  it('kebalikan konjugasi mengembalikan y1; momentum kekal', () => {
    const j = hydraulicJump(trap, 20, 0.35)!
    expect(conjugate(trap, 20, j.y2, false)!).toBeCloseTo(0.35, 6)
    expect(j.dE).toBeGreaterThan(0)
    expect(j.Fr2).toBeLessThan(1)
  })
  it('persegi: ΔE = (y2−y1)³/(4·y1·y2)', () => {
    const j = hydraulicJump(rect, 15, 0.4)!
    expect(j.dE).toBeCloseTo((j.y2 - 0.4) ** 3 / (4 * 0.4 * j.y2), 6)
  })
})

describe('ambang', () => {
  const Q = 15
  const yc = criticalDepth(rect, Q)
  it('aliran sub melewati ambang kecil: muka air turun lebih kecil dari dz', () => {
    const y1 = 1.5
    const b = overBump(rect, Q, y1, 0.2, true)
    expect(b.choked).toBe(false)
    expect(b.y2).toBeLessThan(y1)
    expect(b.y2 + 0.2).toBeLessThan(y1 + 1e-9) // muka air di atas ambang turun
    expect(b.E2).toBeCloseTo(b.E1 - 0.2, 10)
  })
  it('aliran super: kedalaman naik di atas ambang', () => {
    const y1 = 0.4
    const b = overBump(rect, Q, y1, 0.2, false)
    expect(b.y2).toBeGreaterThan(y1)
    expect(b.y2).toBeLessThan(yc)
  })
  it('ambang terlalu tinggi → tercekik, hulu naik', () => {
    const y1 = 1.2
    const dz = specificEnergy(rect, y1, Q) - 1.5 * yc + 0.3
    const b = overBump(rect, Q, y1, dz, true)
    expect(b.choked).toBe(true)
    expect(b.y2).toBeCloseTo(yc, 10)
    expect(b.y1new!).toBeGreaterThan(y1)
    expect(specificEnergy(rect, b.y1new!, Q)).toBeCloseTo(1.5 * yc + dz, 7)
  })
})
