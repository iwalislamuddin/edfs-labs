import { describe, expect, it } from 'vitest'
import { step } from '../../lab/forced'
import { rk4Vec } from '../../lab/ode'
import { cabs, G, mode, pressureShapes, RHO, tank, tld, tldAcc, tldSteady, tuneL, wallPressure, wallRatio, waterForce } from './physics'

describe('sloshing: frekuensi alami tangki persegi', () => {
  it('air dalam: ω1² → πg/L', () => {
    const m = mode(2, 40, 1)
    expect(m.w * m.w).toBeCloseTo((Math.PI * G) / 2, 6)
  })
  it('air dangkal: T1 → 2L/√(gh) (rumus Merian)', () => {
    const L = 100
    const h = 0.5
    expect(mode(L, h, 1).T).toBeCloseTo((2 * L) / Math.sqrt(G * h), 1)
  })
  it('tuneL mengembalikan L dengan f1 = f target', () => {
    const L = tuneL(1.5, 0.25)
    expect(mode(L, 1.5, 1).f).toBeCloseTo(0.25, 8)
  })
})

describe('sloshing: model mekanis ekuivalen', () => {
  it('m1/mw untuk h/L = 0,5 sesuai Graham–Rodriguez dan dekat ACI 350.3', () => {
    const m = mode(10, 5, 1)
    expect(m.mr).toBeCloseTo((8 * Math.tanh(Math.PI / 2)) / (Math.PI ** 3 * 0.5), 10)
    const aci = 0.264 * 2 * Math.tanh(3.16 * 0.5)
    expect(Math.abs(m.mr - aci) / aci).toBeLessThan(0.05)
  })
  it('tinggi massa konvektif = rumus ACI 350.3 (EBP)', () => {
    const L = 10
    const h = 5
    const x = (Math.PI * h) / L
    expect(mode(L, h, 1).hc / h).toBeCloseTo(1 - (Math.cosh(x) - 1) / (x * Math.sinh(x)), 10)
  })
  it('Σ massa = mw dan Σ momen massa = mw·h/2', () => {
    const tk = tank(8, 3, 60)
    const sm = tk.modes.reduce((a, m) => a + m.mr, 0)
    const smh = tk.modes.reduce((a, m) => a + m.mr * m.hc, 0)
    expect(tk.m0r + sm).toBeCloseTo(1, 10)
    expect(tk.m0r * tk.h0 + smh).toBeCloseTo(3 / 2, 10)
    expect(tk.m0r).toBeGreaterThan(0)
  })
  it('percepatan sangat lambat: permukaan miring statik, naik ag·L/(2g) di dinding', () => {
    // ω → 0: η0/ug0 → ω²·Σ αn/ωn² = ω²·L/(2g)
    const L = 6
    const tk = tank(L, 2, 400)
    const w = 0.001
    expect(wallRatio(tk, 0, w) / (w * w)).toBeCloseTo(L / (2 * G), 3)
  })
})

describe('sloshing: tekanan hidrodinamik di dinding', () => {
  const tk = tank(8, 3, 3)
  const sh = pressureShapes(tk, 2000)
  const trapz = (p: number[]) => {
    let a = 0
    for (let j = 1; j < p.length; j++) a += 0.5 * (p[j] + p[j - 1]) * (sh.z[j - 1] - sh.z[j])
    return a
  }
  it('impulsif: nol di permukaan, integralnya = gaya m0·ag', () => {
    const ag = 2
    const p = wallPressure(sh, ag, [0, 0, 0])
    expect(Math.abs(p[0])).toBeLessThan(0.01 * Math.abs(p[p.length - 1]))
    expect((-2 * trapz(p)) / waterForce(tk, ag, [0, 0, 0])).toBeCloseTo(1, 2)
  })
  it('konvektif: p = ρgη di permukaan, integralnya = gaya Σ mn·sn', () => {
    const u = [0.2, -0.05, 0.01]
    const s = tk.modes.map((m, i) => m.w * m.w * u[i])
    const p = wallPressure(sh, 0, s)
    const eta = -tk.modes.reduce((a, m, i) => a + m.alpha * u[i], 0)
    expect(p[0]).toBeCloseTo(RHO * G * eta, 6)
    expect((-2 * trapz(p)) / waterForce(tk, 0, s)).toBeCloseTo(1, 5)
  })
})

describe('sloshing: respons harmonik', () => {
  it('simulasi tunak mode 1 cocok dengan wallRatio', () => {
    const tk = tank(1, 0.3, 1)
    const m = tk.modes[0]
    const zeta = 0.05
    const w = 0.9 * m.w
    const ug0 = 0.005
    const sys = { m: 1, k: m.w * m.w, c: 2 * zeta * m.w, p0: w * w * ug0, w }
    let s = { u: 0, v: 0, psi: 0 }
    const h = 1 / 2000
    let peak = 0
    const tEnd = 80
    for (let t = 0; t < tEnd; t += h) {
      s = step(sys, s, h)
      if (t > tEnd - 5) peak = Math.max(peak, Math.abs(m.alpha * s.u))
    }
    expect(peak / ug0).toBeCloseTo(wallRatio(tk, zeta, w), 2)
  })
})

describe('sloshing: tangki di atap (TLD)', () => {
  const ws = 2 * Math.PI * 0.25
  const sys = tld({ mu: 0.03, r1: 0.75, ws, zs: 0.01, w1: ws, z1: 0.06 })

  it('simulasi tunak cocok dengan solusi fasor', () => {
    const w = 0.97 * ws
    const ug0 = 0.01
    const st = tldSteady(sys, w, ug0)
    // mulai langsung pada keadaan tunak, lalu integrasikan beberapa siklus
    let y = [st.X.im, w * st.X.re, st.U.im, w * st.U.re, 0]
    const f = (q: number[]) => {
      const ag = -w * w * ug0 * Math.sin(q[4])
      const [ax, au] = tldAcc(sys, q[0], q[1], q[2], q[3], ag)
      return [q[1], ax, q[3], au, w]
    }
    let px = 0
    let pu = 0
    for (let i = 0; i < 20000; i++) {
      y = rk4Vec(f, y, 1 / 500)
      px = Math.max(px, Math.abs(y[0]))
      pu = Math.max(pu, Math.abs(y[2]))
    }
    expect(px / cabs(st.X)).toBeCloseTo(1, 3)
    expect(pu / cabs(st.U)).toBeCloseTo(1, 3)
  })

  it('tangki yang disetel memangkas puncak resonansi gedung', () => {
    let peak = 0
    let peakF = 0
    for (let b = 0.7; b <= 1.3; b += 0.001) {
      const st = tldSteady(sys, b * ws, 1)
      peak = Math.max(peak, cabs(st.X))
      peakF = Math.max(peakF, cabs(st.Xf))
    }
    expect(peakF).toBeCloseTo(1 / (2 * 0.01), 0)
    expect(peak).toBeLessThan(0.4 * peakF)
  })

  it('tanpa massa sloshing efektif, respons = air beku', () => {
    const s0 = tld({ mu: 0.03, r1: 1e-9, ws, zs: 0.02, w1: ws * 3, z1: 0.05 })
    const st = tldSteady(s0, 0.8 * ws, 1)
    expect(cabs(st.X)).toBeCloseTo(cabs(st.Xf), 6)
  })
})
