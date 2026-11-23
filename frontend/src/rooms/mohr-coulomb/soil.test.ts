import { describe, expect, it } from 'vitest'
import {
  deltaPeak,
  dsCurve,
  dsEnd,
  dsPeak,
  dsRes,
  failureAngle,
  fitCircles,
  fitLine,
  fitOrigin,
  kp,
  mcFromLine,
  mobilization,
  noise,
  scatter,
  shape,
  stresses,
  tangentPoint,
  triEnd,
  triFail,
  triSpec,
  triState,
  type Params,
} from './soil'

const base: Params = { c: 20, phi: 30, phir: 20, dp: 4, af: 0.5, ef: 6, n: 4, smax: 300, nz: 0, v: 1 }
const sand: Params = { ...base, c: 0, phi: 36, phir: 30 }

describe('bentuk kurva', () => {
  it('puncak mulus di x = 1, kontinu C1, turun ke residu', () => {
    expect(shape(1, 0.4)).toBeCloseTo(1, 12)
    expect((shape(1 - 1e-6, 0.4) - shape(1 + 1e-6, 0.4)) / 2e-6).toBeCloseTo(0, 4)
    expect(shape(0.5, 0.4)).toBeCloseTo(0.75, 12)
    expect(shape(30, 0.4)).toBeCloseTo(0.4, 8)
    for (let x = 0; x < 5; x += 0.01) expect(shape(x, 0.4)).toBeLessThanOrEqual(1 + 1e-12)
  })
  it('noise deterministik di [−1, 1]', () => {
    for (let i = 0; i < 50; i++) {
      expect(noise(i)).toBe(noise(i))
      expect(Math.abs(noise(i))).toBeLessThanOrEqual(1)
    }
  })
})

describe('geser langsung', () => {
  it('puncak = c + σn tanφ, residu = σn tanφr (maks sama dengan puncak)', () => {
    expect(dsPeak(base, 100)).toBeCloseTo(20 + 100 * Math.tan((30 * Math.PI) / 180), 10)
    expect(dsRes(base, 100)).toBeCloseTo(100 * Math.tan((20 * Math.PI) / 180), 10)
    expect(dsRes({ ...base, phir: 40 }, 100)).toBeCloseTo(100 * Math.tan((30 * Math.PI) / 180), 10) // φr dibatasi ≤ φ
    expect(dsRes({ ...sand, phir: 36 }, 100)).toBeCloseTo(dsPeak(sand, 100), 10) // tanpa pelunakan
  })
  it('kurva τ–δ: nol di awal, puncak di δp, ke residu di ujung', () => {
    const sn = 200
    expect(dsCurve(base, sn, 0, 0)).toBe(0)
    const dpk = deltaPeak(base, sn)
    expect(dsCurve(base, sn, 0, dpk)).toBeCloseTo(dsPeak(base, sn), 8)
    let mx = 0
    for (let d = 0; d <= dsEnd(base, sn); d += dpk / 200) mx = Math.max(mx, dsCurve(base, sn, 0, d))
    expect(mx).toBeCloseTo(dsPeak(base, sn), 3)
    expect(dsCurve(base, sn, 0, 50)).toBeCloseTo(dsRes(base, sn), 6)
    expect(dsCurve(base, sn, 0, dsEnd(base, sn))).toBeLessThan(dsPeak(base, sn) * 0.97)
  })
  it('regresi tanpa sebaran memulihkan c dan φ persis', () => {
    const pts = stresses(base).map((sn, k) => [sn, dsCurve(base, sn, k, deltaPeak(base, sn))] as [number, number])
    const f = mcFromLine(pts)!
    expect(f.c).toBeCloseTo(20, 8)
    expect(f.phi).toBeCloseTo(30, 8)
    expect(f.r2).toBeCloseTo(1, 10)
    const res = stresses(base).map((sn) => [sn, dsRes(base, sn)] as [number, number])
    expect(fitOrigin(res)!.b).toBeCloseTo(Math.tan((20 * Math.PI) / 180), 10)
  })
  it('regresi dengan sebaran tetap dekat input dan R² < 1', () => {
    const q: Params = { ...base, nz: 5 }
    const pts = stresses(q).map((sn, k) => [sn, dsCurve(q, sn, k, deltaPeak(q, sn))] as [number, number])
    const f = mcFromLine(pts)!
    expect(Math.abs(f.phi - 30)).toBeLessThan(4)
    expect(f.r2).toBeLessThan(1)
    expect(f.r2).toBeGreaterThan(0.97)
  })
  it('fitLine umum', () => {
    const f = fitLine([[0, 1], [1, 3], [2, 5]])!
    expect(f.a).toBeCloseTo(1, 12)
    expect(f.b).toBeCloseTo(2, 12)
    expect(fitLine([[1, 1]])).toBeNull()
    expect(scatter({ ...base, nz: 0 }, 3)).toBe(1)
  })
})

describe('triaksial', () => {
  it('Kp dan sudut bidang runtuh', () => {
    expect(kp(30)).toBeCloseTo(3, 10)
    expect(kp(0)).toBeCloseTo(1, 12)
    expect(failureAngle(30)).toBe(60)
    expect(failureAngle(36)).toBe(63)
  })
  it('drained: qf = σ3(Kp−1) + 2c√Kp, u = 0', () => {
    const f = triFail(base, 100, false, 0)
    expect(f.q).toBeCloseTo(100 * 2 + 2 * 20 * Math.sqrt(3), 8)
    expect(f.u).toBe(0)
    expect(f.s1p).toBeCloseTo(f.s1, 12)
    expect(f.s1p).toBeCloseTo(100 * 3 + 2 * 20 * Math.sqrt(3), 8) // σ1′ = σ3′Kp + 2c√Kp
  })
  it('puncak q tepat di x = 1; sesudahnya turun ke residu', () => {
    for (const und of [false, true]) {
      const sp = triSpec(base, 150, und, 1)
      let mx = 0
      for (let e = 0; e <= triEnd(base); e += 0.01) mx = Math.max(mx, triState(base, 150, und, 1, e).q)
      expect(mx).toBeCloseTo(sp.qf, 6)
      expect(triState(base, 150, und, 1, 100).q).toBeCloseTo(sp.qf * sp.r, 4)
    }
  })
  it('tak terdrainase: qf = D/(1 + A(Kp−1)), lingkaran efektif menyinggung selubung', () => {
    for (const af of [-0.1, 0, 0.3, 0.8, 1.2]) {
      const p: Params = { ...base, c: 0, af }
      const K = kp(30) - 1
      const f = triFail(p, 200, true, 0)
      expect(f.q).toBeCloseTo((200 * K) / (1 + af * K), 8)
      expect(f.u).toBeCloseTo(af * f.q, 8)
      expect(f.s1p / f.s3p).toBeCloseTo(kp(30), 8) // c = 0 → σ1′/σ3′ = Kp
      expect(mobilization(p, f)).toBeCloseTo(1, 8)
    }
  })
  it('lingkaran efektif tidak pernah melewati selubung sebelum runtuh (A naik dan turun)', () => {
    for (const af of [-0.1, 0.1, 0.5, 1.4]) {
      for (const c of [0, 15, 40]) {
        const p: Params = { ...base, c, af }
        for (const s3 of stresses(p)) {
          for (let e = 0; e <= triEnd(p); e += 0.02) {
            const s = triState(p, s3, true, 0, e)
            expect(mobilization(p, s)).toBeLessThanOrEqual(1 + 1e-9)
            expect(s.s3p).toBeGreaterThan(0)
          }
        }
      }
    }
  })
  it('σ3′ dijaga positif saat c besar dan A besar', () => {
    const p: Params = { ...base, c: 80, af: 1.5 }
    const f = triFail(p, 75, true, 0)
    expect(f.s3p).toBeGreaterThanOrEqual(0.05 * 75 - 1e-6)
    expect(mobilization(p, f)).toBeCloseTo(1, 8)
  })
  it('regresi lingkaran efektif memulihkan c′ dan φ′ (drained dan undrained)', () => {
    for (const und of [false, true]) {
      const p: Params = { ...base, c: 12, phi: 28, af: 0.6 }
      const circles = stresses(p).map((s3, k) => {
        const f = triFail(p, s3, und, k)
        return { s1: f.s1p, s3: f.s3p }
      })
      const m = fitCircles(circles)!
      expect(m.phi).toBeCloseTo(28, 6)
      expect(m.c).toBeCloseTo(12, 6)
    }
  })
  it('selubung total undrained (c = 0): sin φcu = K/(2 + 2AK + K)', () => {
    const p: Params = { ...base, c: 0, phi: 30, af: 0.8 }
    const K = 2
    const circles = stresses(p).map((s3, k) => {
      const f = triFail(p, s3, true, k)
      return { s1: f.s1, s3: f.s3 }
    })
    const m = fitCircles(circles)!
    expect(Math.sin((m.phi * Math.PI) / 180)).toBeCloseTo(K / (2 + 2 * 0.8 * K + K), 8)
    expect(m.phi).toBeLessThan(30)
    expect(m.c).toBeCloseTo(0, 6)
  })
  it('titik singgung terletak pada selubung dan pada lingkaran', () => {
    const f = triFail(base, 100, false, 0)
    const s = (f.s1p + f.s3p) / 2
    const t = (f.s1p - f.s3p) / 2
    const [sg, tg] = tangentPoint(s, t, 30)
    expect(tg).toBeCloseTo(20 + sg * Math.tan(Math.PI / 6), 8)
    expect((sg - s) ** 2 + tg ** 2).toBeCloseTo(t * t, 8)
    // sudut bidang runtuh: 2θ = 90° + φ diukur dari σ1 (titik σ1′ di sumbu) ke titik singgung
    const ang = (Math.atan2(tg, sg - s) * 180) / Math.PI
    expect(ang).toBeCloseTo(90 + 30, 8)
    expect(ang / 2).toBeCloseTo(failureAngle(30), 8)
  })
  it('sebaran: kekuatan benda uji berubah tetapi tetap deterministik', () => {
    const p: Params = { ...base, nz: 6 }
    expect(triFail(p, 100, false, 2).q).toBe(triFail(p, 100, false, 2).q)
    expect(triFail(p, 100, false, 2).q).not.toBeCloseTo(triFail(base, 100, false, 2).q, 3)
    expect(stresses(base)).toEqual([75, 150, 225, 300])
  })
})
