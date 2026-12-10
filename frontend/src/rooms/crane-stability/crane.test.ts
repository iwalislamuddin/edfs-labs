import { describe, expect, it } from 'vitest'
import { balanceCw, corners, GEO, mobile, outriggers, RATED, tower, towerAllow, TW, type Mobile, type Tower } from './crane'

const M0: Mobile = { W: 60, L: 25, phi: 55, b: 7, Wc: 350, Wcw: 150, tilt: 0 }

describe('mobile crane', () => {
  it('reaksi outrigger memenuhi ΣF dan ΣM', () => {
    const o = mobile(M0)
    expect(o.Rf + o.Rr).toBeCloseTo(o.N, 9)
    expect(o.N).toBeCloseTo(350 + 150 + GEO.wbm * 25 + 60, 9)
    // momen terhadap sumbu putar: (Rf − Rr)·b/2 = Mc
    expect(((o.Rf - o.Rr) * 7) / 2).toBeCloseTo(o.Mc, 6)
  })
  it('pada beban guling reaksi belakang nol dan Ms = Mo', () => {
    const o = mobile(M0)
    const t = mobile({ ...M0, W: o.Wtip })
    expect(t.Rr).toBeCloseTo(0, 6)
    expect(t.Ms).toBeCloseTo(t.Mo, 6)
    expect(o.rated).toBeCloseTo(RATED * o.Wtip, 9)
    expect(mobile({ ...M0, W: o.Wtip * 1.01 }).state).toBe('tip')
    expect(mobile({ ...M0, W: o.rated * 1.01 }).state).toBe('over')
  })
  it('radius lebih besar dan tanah miring menurunkan beban guling', () => {
    const o = mobile(M0)
    expect(mobile({ ...M0, phi: 40 }).Wtip).toBeLessThan(o.Wtip)
    const t = mobile({ ...M0, tilt: 3 })
    expect(t.Wtip).toBeLessThan(o.Wtip * 0.9)
    expect(t.Reff).toBeGreaterThan(o.R)
  })
  it('kontra-berat besar tanpa beban dan outrigger sempit: terguling ke belakang', () => {
    expect(mobile({ ...M0, W: 0, phi: 80, L: 10, Wc: 100, Wcw: 800, b: 4 }).state).toBe('back')
  })
})

describe('tower crane', () => {
  const T0: Tower = { W: 40, r: 30, Lj: 50, Lc: 15, Wcw: 160, H: 40, B: 6, wind: 0 }
  it('N dan M dasar', () => {
    const o = tower(T0)
    expect(o.Wf).toBeCloseTo(TW.gc * 36 * TW.D, 9)
    expect(o.N).toBeCloseTo(40 + 5 + 50 + 21 + 72 + 160 + 1296, 9)
    expect(o.M).toBeCloseTo(45 * 30 + 1250 - 157.5 - 160 * 14, 9)
    expect(o.state).toBe('ok')
    // rata-rata tekanan × luas = N
    expect(((o.qmax + o.qmin) / 2) * 36).toBeCloseTo(o.N, 6)
  })
  it('di luar inti: bidang kontak mengecil, resultan tetap N', () => {
    const o = tower({ ...T0, W: 100, r: 50 })
    expect(o.state).toBe('angkat')
    expect((o.qmax * o.contact * 6) / 2).toBeCloseTo(o.N, 6)
    expect(tower({ ...T0, W: 120, r: 50, B: 5 }).state).toBe('guling')
  })
  it('beban izin memberi tepat FS 1,5 dan e = B/6', () => {
    const a = towerAllow(T0, 45, 1 / 3)
    expect(tower({ ...T0, r: 45, W: a }).fs).toBeCloseTo(1.5, 6)
    const k = towerAllow(T0, 45, 1 / 6)
    expect(tower({ ...T0, r: 45, W: k }).e).toBeCloseTo(1, 6)
  })
  it('kontra-berat seimbang: momen tanpa beban = −momen dengan beban', () => {
    const Wcw = balanceCw(T0)
    expect(tower({ ...T0, Wcw }).M).toBeCloseTo(-tower({ ...T0, Wcw, W: 0 }).M, 6)
  })
})

describe('reaksi outrigger', () => {
  const sum = (R: number[]) => R.reduce((s, v) => s + v, 0)
  it('distribusi bidang: ΣR = N, momen terpenuhi, maksimum saat boom di atas sudut', () => {
    const o = outriggers(600, 900, 30, 7, 6)
    const pts = corners(7, 6)
    expect(o.state).toBe('ok')
    expect(sum(o.R)).toBeCloseTo(600, 9)
    expect(o.R.reduce((s, v, j) => s + v * pts[j][0], 0)).toBeCloseTo(900 * Math.cos(Math.PI / 6), 6)
    expect(o.R.reduce((s, v, j) => s + v * pts[j][1], 0)).toBeCloseTo(900 * Math.sin(Math.PI / 6), 6)
    const diag = Math.atan2(7, 6) * (180 / Math.PI) // arah yang memaksimalkan R0 = M(cos/2sx + sin/2sy)
    expect(outriggers(600, 900, diag, 7, 6).R[0]).toBeGreaterThan(outriggers(600, 900, 0, 7, 6).R[0])
    expect(outriggers(600, 900, diag, 7, 6).R[0]).toBeGreaterThan(outriggers(600, 900, 90, 7, 6).R[0])
  })
  it('satu outrigger terangkat: tiga sisanya tetap seimbang', () => {
    const o = outriggers(600, 1400, 40, 7, 6)
    const pts = corners(7, 6)
    expect(o.state).toBe('angkat')
    expect(o.lifted).toEqual([false, false, true, false])
    expect(sum(o.R)).toBeCloseTo(600, 6)
    expect(o.R.reduce((s, v, j) => s + v * pts[j][0], 0)).toBeCloseTo(1400 * Math.cos(40 * Math.PI / 180), 6)
  })
  it('momen terlalu besar: terguling', () => {
    expect(outriggers(600, 4000, 0, 7, 6).state).toBe('guling')
  })
})
