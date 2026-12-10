import { describe, expect, it } from 'vitest'
import { analyze, sampleAt } from '../../lab/frame2d'
import { A_OPT, beamDeflection, beamFrame, beamLift, bendStress, flipAngle, momentAt, rupture, tandem, tiltFor, upend, type BeamLift, type Tandem, type Upend } from './lifted'

describe('balok diangkat di dua titik', () => {
  const L = 12, q = 5.76
  it('titik angkat di ujung: balok sederhana, M+ = qL²/8', () => {
    const o = beamLift({ L, q, x1: 0, x2: L, hk: null })
    expect(o.V1).toBeCloseTo((q * L) / 2, 9)
    expect(o.M1).toBeCloseTo(0, 9)
    expect(o.Mpos).toBeCloseTo((q * L * L) / 8, 9)
    expect(o.xpos).toBeCloseTo(L / 2, 9)
  })
  it('a = 0,2071 L menyamakan |M−| dan M+ (= qL²/46,6)', () => {
    const a = A_OPT * L
    const o = beamLift({ L, q, x1: a, x2: L - a, hk: null })
    expect(-o.M1).toBeCloseTo(o.Mpos, 9)
    expect(o.Mpos).toBeCloseTo((q * L * L) / 46.63, 2)
  })
  it('titik angkat tak simetris: hukum tuas dan ΣV = W', () => {
    const o = beamLift({ L, q, x1: 1, x2: 9, hk: null })
    expect(o.V1 + o.V2).toBeCloseTo(q * L, 9)
    expect(o.V1 * (6 - 1)).toBeCloseTo(o.V2 * (9 - 6), 9)
    expect(o.M2).toBeCloseTo((-q * 9) / 2, 9)
  })
  it('titik berat di luar titik angkat: tidak seimbang', () => {
    expect(beamLift({ L, q, x1: 7, x2: 10, hk: null }).ok).toBe(false)
  })
  it('sling miring: H = V d / hk, T = √(V² + H²), momen ujung kanan nol', () => {
    const i: BeamLift = { L, q, x1: 2, x2: 10, hk: 3 }
    const o = beamLift(i)
    expect(o.H).toBeCloseTo((o.V1 * 4) / 3, 9)
    expect(o.T1).toBeCloseTo(Math.hypot(o.V1, o.H), 9)
    expect(o.al1).toBeCloseTo((Math.atan2(3, 4) * 180) / Math.PI, 9)
    expect(momentAt(i, L)).toBeCloseTo(0, 9)
  })
  it('cocok dengan frame2d: momen, gaya tekan, dan arah lendutan', () => {
    const i: BeamLift = { L, q, x1: 1.5, x2: 9, hk: 4 }
    const o = beamLift(i)
    const { frame, n1 } = beamFrame(i, 4e6, 1.5e5)
    const r = analyze(frame, 16)
    expect(r.ok).toBe(true)
    const mid = r.members[n1] // batang di antara titik angkat
    expect(mid.stations[0].M).toBeCloseTo(o.M1, 6)
    expect(mid.stations[mid.stations.length - 1].M).toBeCloseTo(o.M2, 6)
    expect(sampleAt(mid, 3).M).toBeCloseTo(momentAt(i, 4.5), 1)
    expect(mid.stations[4].N).toBeCloseTo(-o.H, 6)
    expect(r.reactions.find((x) => x.node === n1)!.ry).toBeCloseTo(o.V1, 6)
    const d = beamDeflection({ ...i, x1: 0, x2: L, hk: null }, 4e6, 1.5e5)
    expect(d.max).toBeCloseTo((5 * q * L ** 4) / (384 * 1.5e5), 5)
  })
  it('tegangan lentur dan modulus runtuh', () => {
    expect(bendStress(60, 0.4, 0.6)).toBeCloseTo(2.5, 9)
    expect(rupture(25)).toBeCloseTo(3.1, 9)
  })
})

describe('tandem lift', () => {
  const base: Tandem = { W: 600, u1: -8, u2: 8, e: 0, d: 1, th: 0 }
  it('datar: hukum tuas', () => {
    const o = tandem({ ...base, e: 2 })
    expect(o.R2).toBeCloseTo((600 * 10) / 16, 9)
    expect(o.R1 + o.R2).toBeCloseTo(600, 9)
  })
  it('titik berat di bawah titik angkat: crane yang lebih tinggi memikul lebih', () => {
    const o = tandem({ ...base, th: 10 })
    expect(o.R2).toBeGreaterThan(300)
    expect(o.R2).toBeCloseTo(600 * (8 + Math.tan((10 * Math.PI) / 180)) / 16, 9)
  })
  it('titik berat di atas titik angkat: sebaliknya; di garis titik angkat: tidak berubah', () => {
    expect(tandem({ ...base, d: -1, th: 10 }).R2).toBeLessThan(300)
    expect(tandem({ ...base, d: 0, th: 10 }).R2).toBeCloseTo(300, 9)
  })
  it('tiltFor adalah invers tandem', () => {
    const th = tiltFor(base, 375)!
    expect(tandem({ ...base, th }).R2).toBeCloseTo(375, 8)
    expect(tiltFor({ ...base, d: 0 }, 375)).toBeNull()
  })
})

describe('upending', () => {
  const base: Upend = { W: 800, g: 9, um: 18, vm: 0, ut: 0, vt: 1.5, th: 0 }
  it('rebah: hukum tuas; tegak: seluruh beban di crane utama', () => {
    const a = upend(base)
    expect(a.P).toBeCloseTo((800 * 9) / 18, 9)
    expect(a.T).toBeCloseTo(400, 9)
    const b = upend({ ...base, th: 90 })
    expect(b.P).toBeCloseTo(800, 6)
    expect(b.T).toBeCloseTo(0, 6)
  })
  it('trunnion di sumbu: beban ekor turun monoton, tidak pernah negatif', () => {
    let prev = Infinity
    for (let th = 0; th <= 90; th += 5) {
      const o = upend({ ...base, th })
      expect(o.state).toBe('ok')
      expect(o.T).toBeLessThanOrEqual(prev + 1e-9)
      prev = o.T
    }
    expect(flipAngle(base)).toBeNull()
  })
  it('lug utama di sisi atas: beban ekor nol sebelum tegak, lalu berbalik', () => {
    const i = { ...base, vm: 1.5 }
    const th = flipAngle(i)!
    expect(th).toBeCloseTo((Math.atan2(9, 1.5) * 180) / Math.PI, 9)
    expect(upend({ ...i, th }).T).toBeCloseTo(0, 6)
    expect(upend({ ...i, th: th + 3 }).state).toBe('balik')
  })
  it('lug ekor di sisi bawah: titik berat melewati lug ekor (crane utama kendur)', () => {
    const i = { ...base, vt: -1.5 }
    expect(upend({ ...i, th: 85 }).state).toBe('luar')
  })
})
