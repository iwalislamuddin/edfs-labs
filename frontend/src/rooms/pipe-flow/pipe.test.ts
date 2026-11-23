import { describe, expect, it } from 'vitest'
import {
  area,
  colebrook,
  friction,
  G,
  headNeeded,
  lossAtV,
  profile,
  solveParallel,
  solveReservoir,
  swameeJain,
  venturi,
  venturiQ,
  type Pipe,
  type ResSys,
} from './pipe'

const NU = 1e-6

describe('faktor gesek', () => {
  it('Colebrook Re=1e6, ε/D=0,001 ≈ 0,0198 (diagram Moody)', () => {
    expect(colebrook(1e6, 0.001)).toBeCloseTo(0.0198, 3)
  })
  it('pipa halus Re=1e5 ≈ 0,018', () => {
    expect(colebrook(1e5, 0)).toBeCloseTo(0.018, 3)
  })
  it('Swamee–Jain dalam 2% dari Colebrook', () => {
    for (const [Re, rr] of [[1e4, 0.0005], [1e5, 0.002], [1e6, 0.01], [5e6, 1e-5]]) {
      expect(Math.abs(swameeJain(Re, rr) / colebrook(Re, rr) - 1)).toBeLessThan(0.02)
    }
  })
  it('laminar 64/Re dan peralihan kontinu', () => {
    expect(friction(1000, 0.001)).toBeCloseTo(0.064, 10)
    const a = friction(2000, 0.001)
    const b = friction(2000.001, 0.001)
    const c = friction(3999.999, 0.001)
    const d = friction(4000, 0.001)
    expect(Math.abs(a - b)).toBeLessThan(1e-4)
    expect(Math.abs(c - d)).toBeLessThan(1e-4)
  })
})

const pipe: Pipe = { D: 0.3, L: 500, eps: 0.00015, K: 0.5 }
const sys: ResSys = { H: 10, pipe, nu: NU, kin: 0.5, kv: 0 }

describe('reservoir – pipa', () => {
  it('neraca energi: H = hf + hm + V²/2g', () => {
    const s = solveReservoir(sys)
    expect(s.hf + s.hin + s.hvalve + s.hv).toBeCloseTo(sys.H, 6)
    expect(headNeeded(sys, s.Q)).toBeCloseTo(sys.H, 6)
  })
  it('laminar (minyak kental) cocok Hagen–Poiseuille', () => {
    const lam: ResSys = { H: 2, nu: 5e-4, kin: 0, kv: 0, pipe: { D: 0.05, L: 100, eps: 0, K: 0 } }
    const s = solveReservoir(lam)
    expect(s.Re).toBeLessThan(2000)
    // hf = 32 ν L V / (g D²) ; H = hf + V²/2g
    const hf = (32 * lam.nu * 100 * s.V) / (G * 0.05 ** 2)
    expect(hf + s.hv).toBeCloseTo(2, 6)
  })
  it('katup menurunkan debit dan garis energi turun mendadak', () => {
    const a = solveReservoir(sys)
    const sv = { ...sys, kv: 10, pipe: { ...pipe, K: 10.5 } }
    const b = solveReservoir(sv)
    expect(b.Q).toBeLessThan(a.Q)
    const pr = profile(sv, b, 4, 4, 0.5)
    const jumps = pr.egl.filter((p, i) => i && p[0] === pr.egl[i - 1][0])
    expect(jumps.length).toBe(2) // masuk dan katup
    expect(pr.egl[pr.egl.length - 1][1]).toBeCloseTo(b.hv, 6) // di ujung E = V²/2g (z = 0, p = 0)
  })
  it('tekanan di puncak = HGL − z', () => {
    const s = solveReservoir(sys)
    const pr = profile(sys, s, 4, 8, 0.5)
    const xh = 250
    const hgl = sys.H - s.hin - s.Sf * xh - s.hv
    expect(pr.pmin).toBeLessThanOrEqual(hgl - 8 + 1e-6)
  })
})

describe('venturimeter', () => {
  const v = { Q: 0.06, D1: 0.2, D2: 0.1, Cd: 0.98, h1: 5 }
  it('Bernoulli ideal: Cd = 1 ⇒ tanpa kehilangan', () => {
    const s = venturi({ ...v, Cd: 1 })
    expect(s.loss12).toBeCloseTo(0, 12)
    expect(s.h2).toBeCloseTo(v.h1 - s.dhIdeal, 10)
  })
  it('Q dari manometer kembali ke Q', () => {
    const s = venturi(v)
    expect(venturiQ(v.D1, v.D2, v.Cd, s.dhMeas)).toBeCloseTo(v.Q, 8)
  })
  it('kontinuitas dan energi', () => {
    const s = venturi(v)
    expect(s.V1 * area(v.D1)).toBeCloseTo(s.V2 * area(v.D2), 10)
    expect(s.E1 - s.E2).toBeCloseTo(s.loss12, 10)
    expect(s.hg).toBeCloseTo(s.dhMeas / 12.6, 10)
  })
})

describe('pipa paralel', () => {
  const p1: Pipe = { D: 0.3, L: 800, eps: 0.0003, K: 0 }
  const p2: Pipe = { D: 0.2, L: 600, eps: 0.0003, K: 0 }
  it('jumlah debit = total dan kehilangan sama', () => {
    const s = solveParallel(p1, p2, NU, 0.15)
    expect(s.Q1 + s.Q2).toBeCloseTo(0.15, 8)
    expect(lossAtV(p1, s.V1, NU)).toBeCloseTo(s.h, 5)
    expect(lossAtV(p2, s.V2, NU)).toBeCloseTo(s.h, 5)
  })
  it('pipa lebih besar membawa debit lebih banyak', () => {
    const s = solveParallel(p1, p2, NU, 0.15)
    expect(s.Q1).toBeGreaterThan(s.Q2)
  })
  it('pipa identik membagi sama', () => {
    const s = solveParallel(p1, { ...p1 }, NU, 0.1)
    expect(s.Q1).toBeCloseTo(0.05, 8)
  })
})
