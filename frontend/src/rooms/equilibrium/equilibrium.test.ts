import { describe, expect, it } from 'vitest'
import { atwood, balanceF, G, leverMoment, leverReaction, momentAbout, resultant, takal, type Force, type Lever } from './equilibrium'

describe('resultan', () => {
  it('3-4-5: 30 kN ke kanan + 40 kN ke atas', () => {
    const r = resultant([{ F: 30, ang: 0, x: 0, y: 0 }, { F: 40, ang: 90, x: 0, y: 0 }])
    expect(r.R).toBeCloseTo(50, 9)
    expect(r.theta).toBeCloseTo(Math.atan2(4, 3) * (180 / Math.PI), 9)
    expect(r.M).toBeCloseTo(0, 9)
  })
  it('dua gaya sejajar ke bawah: lokasi resultan = pusat berat gaya', () => {
    const fs: Force[] = [{ F: 40, ang: -90, x: 2, y: 0 }, { F: 60, ang: -90, x: 7, y: 0 }]
    const r = resultant(fs)
    expect(r.Ry).toBeCloseTo(-100, 9)
    expect(r.M).toBeCloseTo(-(40 * 2 + 60 * 7), 9)
    expect(r.xr).toBeCloseTo(5, 9)
  })
  it('kopel: resultan nol tetapi momen tidak nol dan sama di semua titik acuan', () => {
    const fs: Force[] = [{ F: 10, ang: 90, x: 0, y: 0 }, { F: 10, ang: -90, x: 3, y: 0 }]
    const r = resultant(fs)
    expect(r.R).toBeCloseTo(0, 9)
    expect(r.xr).toBeNull()
    expect(momentAbout(fs, 0)).toBeCloseTo(-30, 9)
    expect(momentAbout(fs, 11)).toBeCloseTo(-30, 9)
  })
  it('resultan tunggal ekuivalen: momen R di garis kerja = momen sistem; gaya penyeimbang menjadikan jumlah nol', () => {
    const fs: Force[] = [{ F: 40, ang: -90, x: 2, y: 0 }, { F: 30, ang: -60, x: 5, y: 0 }, { F: 20, ang: -120, x: 8, y: 0 }]
    const r = resultant(fs)
    expect(r.xr! * r.Ry).toBeCloseTo(r.M, 9)
    const eq: Force = { F: r.R, ang: r.theta + 180, x: r.xr!, y: 0 }
    const z = resultant([...fs, eq])
    expect(z.R).toBeCloseTo(0, 9)
    expect(z.M).toBeCloseTo(0, 8)
  })
  it('momen turun linear terhadap titik acuan dengan kemiringan −Ry', () => {
    const fs: Force[] = [{ F: 40, ang: -90, x: 2, y: 0 }, { F: 25, ang: 30, x: 6, y: 0 }]
    const r = resultant(fs)
    expect(momentAbout(fs, 3) - momentAbout(fs, 1)).toBeCloseTo(-2 * r.Ry, 9)
    expect(momentAbout(fs, r.xr!)).toBeCloseTo(0, 9)
  })
})

describe('tuas', () => {
  const P: Lever = { L: 10, xf: 4, loads: [{ W: 60, x: 1 }, { W: 30, x: 8 }], wb: 0, xe: 9.5, F: 0 }
  it('momen terhadap tumpuan dan gaya usaha seimbang', () => {
    expect(leverMoment(P)).toBeCloseTo(-60 * 3 + 30 * 4, 9)
    const F = balanceF(P)!
    expect(F).toBeCloseTo(60 / 5.5, 9)
    expect(leverMoment({ ...P, F })).toBeCloseTo(0, 9)
    expect(leverReaction({ ...P, F })).toBeCloseTo(90 + F, 9)
  })
  it('berat batang di tengah ikut dihitung; usaha di tumpuan → null', () => {
    expect(leverMoment({ ...P, loads: [], wb: 10, xf: 5 })).toBeCloseTo(0, 9)
    expect(balanceF({ ...P, xe: 4 })).toBeNull()
  })
})

describe('katrol', () => {
  it('Atwood 3 kg vs 2 kg tanpa massa katrol', () => {
    const o = atwood(3, 2, 0)
    expect(o.a).toBeCloseTo(G / 5, 9)
    expect(o.T1).toBeCloseTo(o.T2, 9)
    expect(o.T1).toBeCloseTo((2 * 3 * 2 * G) / 5, 9)
    expect(o.support).toBeCloseTo(2 * o.T1, 9)
  })
  it('massa sama → diam; katrol bermassa memperkecil percepatan', () => {
    expect(atwood(2, 2, 1).a).toBeCloseTo(0, 12)
    expect(atwood(3, 2, 2).a).toBeLessThan(atwood(3, 2, 0).a)
  })
  it('takal ideal F = W/n; kerja masuk = kerja keluar bila η = 1', () => {
    const t = takal(4, 100, 1)
    expect(t.F).toBeCloseTo(25, 9)
    expect(t.pull(2)).toBe(8)
    expect(t.work(2)).toBeCloseTo(100 * 2, 9)
    expect(takal(4, 100, 0.8).F).toBeCloseTo(31.25, 9)
  })
})
