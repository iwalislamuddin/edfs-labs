import { describe, expect, it } from 'vitest'
import { energyParts, hystInit, hystMove, inelInit, inelStep, steadyLoop, xiBilinear, type HystParams } from './hysteresis'
import { agAt, duration, synth } from './ground'

const base = { k: 10, Fy: 1, alpha: 0 }

describe('histeresis', () => {
  it('elastis tidak mendisipasi energi', () => {
    const r = steadyLoop({ ...base, model: 'elastic' }, 4)
    expect(Math.abs(r.ED)).toBeLessThan(1e-9)
    expect(r.xi).toBeCloseTo(0, 9)
  })

  it('EPP dan bilinear sesuai ξeq analitik', () => {
    for (const alpha of [0, 0.05, 0.2]) {
      for (const mu of [2, 4, 8]) {
        const r = steadyLoop({ ...base, alpha, model: 'bilinear' }, mu)
        expect(r.xi).toBeCloseTo(xiBilinear(mu, alpha), 3)
      }
    }
  })

  it('EPP: luas loop = 4·Fy·(umax − uy)', () => {
    const r = steadyLoop({ ...base, model: 'bilinear' }, 5)
    expect(r.ED).toBeCloseTo(4 * 1 * (0.5 - 0.1), 4)
  })

  it('Takeda < EPP, pinching < Takeda, makin jepit makin kecil', () => {
    const mu = 4
    const epp = steadyLoop({ ...base, model: 'bilinear' }, mu).xi
    const tk = steadyLoop({ ...base, model: 'takeda', beta: 0.4 }, mu).xi
    const p5 = steadyLoop({ ...base, model: 'pinching', beta: 0.4, kappa: 0.5 }, mu).xi
    const p2 = steadyLoop({ ...base, model: 'pinching', beta: 0.4, kappa: 0.2 }, mu).xi
    expect(tk).toBeGreaterThan(0.05)
    expect(tk).toBeLessThan(epp)
    expect(p5).toBeLessThan(tk)
    expect(p2).toBeLessThan(p5)
  })

  it('Takeda: gaya tidak melampaui selubung dan beban ulang kembali ke puncak', () => {
    const p: HystParams = { ...base, alpha: 0.05, model: 'pinching', kappa: 0.3 }
    const s = hystInit(p)
    hystMove(p, s, 0.4)
    const Fpk = s.F
    hystMove(p, s, -0.4)
    hystMove(p, s, 0.4)
    expect(s.F).toBeCloseTo(Fpk, 6)
    expect(s.F).toBeLessThanOrEqual(1 + 0.05 * 10 * 0.3 + 1e-9)
  })

  it('SDOF inelastis: neraca energi tertutup', () => {
    const rec = synth('keras', 0.4, 3)
    for (const model of ['bilinear', 'takeda', 'pinching'] as const) {
      const w = 2 * Math.PI
      const p: HystParams = { model, k: w * w, Fy: 0.15 * 9.81, alpha: 0.03, kappa: 0.3 }
      const s = inelInit(p)
      const h = 1 / 2000
      const c = 2 * 0.05 * w
      const T = duration(rec)
      let umax = 0
      for (let t = 0; t < T; t += h) {
        inelStep(p, s, c, agAt(rec, t), agAt(rec, t + h), h)
        umax = Math.max(umax, Math.abs(s.u))
      }
      const e = energyParts(p, s)
      const sum = e.EK + e.ES + e.EH + s.ED
      expect(Math.abs(sum - s.EI) / s.EI).toBeLessThan(0.01)
      expect(e.EH).toBeGreaterThan(0)
      expect(umax / (p.Fy / p.k)).toBeGreaterThan(1)
    }
  })
})
