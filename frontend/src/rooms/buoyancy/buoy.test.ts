import { describe, expect, it } from 'vitest'
import {
  areaBelow,
  centroid,
  clipBelow,
  draftFor,
  gzAt,
  gzCurve,
  gzLinear,
  gzWallSided,
  heelState,
  hullArea,
  outline,
  polyArea,
  pressureLoad,
  sectionAt,
  stabilityTheory,
  stableRoots,
  vanishing,
  wallSidedLimit,
  type Dim,
  type Shape,
} from './buoy'
import { archModel, clampParams, DEFAULTS, parseQuery, stabModel, toQuery } from './model'

const RHO = 1000
const G = 9.81
const rad = (d: number) => (d * Math.PI) / 180
const dimOf = (shape: Shape, B = 4, H = 2.5, tp = 0.5): Dim => ({ shape, B, H: shape === 'lingkaran' ? B : H, tp })
const SHAPES: Shape[] = ['persegi', 'segitiga', 'trapesium', 'lingkaran', 'katamaran']

describe('geometri', () => {
  it('poligon CCW dan luas = rumus', () => {
    for (const sh of SHAPES) {
      const d = dimOf(sh)
      const a = polyArea(outline(d))
      expect(a).toBeGreaterThan(0)
      expect(Math.abs(a - hullArea(d)) / hullArea(d)).toBeLessThan(sh === 'lingkaran' ? 5e-4 : 1e-12)
    }
  })

  it('sectionAt (rumus) = potongan poligon (A, yB)', () => {
    for (const sh of SHAPES) {
      const d = dimOf(sh)
      const H = d.H
      for (const f of [0.15, 0.4, 0.7, 0.95]) {
        const dr = f * H
        const sub = clipBelow(outline(d, 720), dr)
        const s = sectionAt(d, dr)
        expect(polyArea(sub)).toBeCloseTo(s.A, 2)
        expect(centroid(sub)[1]).toBeCloseTo(s.yB, 2)
      }
    }
  })

  it('draftFor: persegi = Ad/B, segitiga = √(2·H·Ad/B)', () => {
    expect(draftFor(dimOf('persegi'), 3)).toBeCloseTo(3 / 4, 10)
    const t = dimOf('segitiga')
    expect(draftFor(t, 3)).toBeCloseTo(Math.sqrt((2 * t.H * 3) / t.B), 9)
  })
})

describe('Archimedes: integral tekanan', () => {
  it('Fy = ρ·g·A terendam, Fx = 0, garis kerja lewat pusat luas (tegak dan miring)', () => {
    for (const sh of SHAPES) {
      const d = dimOf(sh)
      const out = outline(d, 360)
      for (const f of [0.3, 0.6, 0.9]) {
        const yw = f * d.H
        const r = pressureLoad(out, yw, RHO, G, 3)
        const A = areaBelow(out, yw)
        expect(Math.abs(r.Fy - RHO * G * A) / (RHO * G * A)).toBeLessThan(1e-9)
        expect(Math.abs(r.Fx)).toBeLessThan(1e-6 * r.Fy)
        expect(r.M / r.Fy).toBeCloseTo(centroid(clipBelow(out, yw))[0], 6)
      }
    }
  })

  it('terendam penuh: Fb = ρ·g·A, tidak bergantung kedalaman', () => {
    const out = outline(dimOf('persegi'))
    const a = pressureLoad(out, 2.5, RHO, G).Fy
    const b = pressureLoad(out, 40, RHO, G).Fy
    expect(a).toBeCloseTo(RHO * G * 10, 6)
    expect(b).toBeCloseTo(a, 6)
  })

  it('balok kayu: sarat = ρb/ρ·H; terbenam bila ρb > ρ', () => {
    const p = { ...DEFAULTS, rb: 650 }
    const m = archModel(p)
    const d = draftFor(m.dim, m.W / (p.rho * p.g))
    expect(d).toBeCloseTo(0.65 * p.H, 9)
    const heavy = archModel({ ...DEFAULTS, rb: 1200 })
    expect(heavy.W).toBeGreaterThan(heavy.Fmax)
  })

  it('beban tambahan maksimum = Fmax − berat benda', () => {
    const m = archModel({ ...DEFAULTS, rb: 600 })
    const Pmax = m.Fmax - m.Wb
    const m2 = archModel({ ...DEFAULTS, rb: 600, P: Pmax / 1e3 })
    expect(m2.W).toBeCloseTo(m2.Fmax, 6)
  })

  it('kotak berongga baja mengapung bila dinding tipis', () => {
    const thin = archModel({ ...DEFAULTS, sh: 'berongga', rb: 7850, tw: 0.05 })
    expect(thin.W).toBeLessThan(thin.Fmax)
    const thick = archModel({ ...DEFAULTS, sh: 'berongga', rb: 7850, tw: 0.3 })
    expect(thick.W).toBeGreaterThan(thick.Fmax)
  })
})

describe('stabilitas: teori vs integral tekanan', () => {
  it('BM = B²/(12d) untuk persegi; KM silinder = R pada semua sarat', () => {
    const r = dimOf('persegi', 6, 2.4)
    const th = stabilityTheory(r, 0.5 * 6 * 2.4, 1.2)
    expect(th.d).toBeCloseTo(1.2, 12)
    expect(th.BM).toBeCloseTo(36 / (12 * 1.2), 12)
    expect(th.GM).toBeCloseTo(0.6 + 2.5 - 1.2, 12)
    const c = dimOf('lingkaran', 4)
    for (const s of [0.2, 0.5, 0.8]) {
      const t = stabilityTheory(c, s * hullArea(c), 1)
      expect(t.KM).toBeCloseTo(2, 9)
    }
  })

  it('persegi: GZ terukur = rumus sisi tegak (G di tengah dan G bergeser)', () => {
    const d = dimOf('persegi', 6, 2.4)
    const out = outline(d)
    const Ad = 0.5 * hullArea(d)
    const lim = wallSidedLimit(d, 1.2)!
    expect(lim).toBeCloseTo(0.4, 12)
    for (const Gc of [[0, 1.2], [0.25, 1.5]] as [number, number][]) {
      const th = stabilityTheory(d, Ad, Gc[1])
      for (const deg of [-18, -8, 5, 12, 20]) {
        expect(Math.abs(Math.tan(rad(deg)))).toBeLessThan(lim)
        const m = heelState(out, Gc, rad(deg), Ad, RHO, G).GZ
        expect(m).toBeCloseTo(gzWallSided(th, rad(deg), Gc[0]), 6)
      }
    }
  })

  it('silinder homogen-ke-G: GZ = (R − KG)·sinφ pada semua sudut', () => {
    const d = dimOf('lingkaran', 4)
    const out = outline(d, 720)
    const Ad = 0.4 * hullArea(d)
    for (const deg of [10, 45, 90, 150]) {
      const m = heelState(out, [0, 1.4], rad(deg), Ad, RHO, G).GZ
      expect(m).toBeCloseTo((2 - 1.4) * Math.sin(rad(deg)), 2)
    }
  })

  it('kemiringan GZ di φ = 0 sama dengan GM (semua bentuk)', () => {
    for (const sh of SHAPES) {
      const d = dimOf(sh, 5, 2.5)
      const out = outline(d, 720)
      const Ad = 0.45 * hullArea(d)
      const KG = 0.6 * d.H
      const th = stabilityTheory(d, Ad, KG)
      const h = rad(0.3)
      const num = (heelState(out, [0, KG], h, Ad, RHO, G).GZ - heelState(out, [0, KG], -h, Ad, RHO, G).GZ) / (2 * Math.sin(h))
      expect(num).toBeCloseTo(th.GM, 2)
    }
  })

  it('GM negatif: tegak tidak stabil, ada sudut loll di GZ = 0 (≈ rumus sisi tegak)', () => {
    const d = dimOf('persegi', 4, 2.4)
    const Gtop: [number, number] = [0, 1.9]
    const Ad = 0.5 * hullArea(d)
    const th = stabilityTheory(d, Ad, Gtop[1])
    expect(th.GM).toBeLessThan(0)
    const cv = gzCurve(outline(d), Gtop, Ad, RHO, G)
    const roots = stableRoots(cv)
    expect(roots.length).toBeGreaterThan(0)
    // GM + ½·BM·tan²φ = 0 → tan φ = √(−2GM/BM)
    const loll = (Math.atan(Math.sqrt((-2 * th.GM) / th.BM)) * 180) / Math.PI
    expect(Math.abs(roots[0])).toBeCloseTo(loll, 1)
  })

  it('kurva GZ ganjil untuk benda simetris, nol di 0° dan 180°', () => {
    const d = dimOf('trapesium', 6, 2.4)
    const cv = gzCurve(outline(d), [0, 1.0], 0.5 * hullArea(d), RHO, G)
    expect(cv.length).toBe(361)
    expect(cv[180]).toBeCloseTo(0, 9)
    expect(cv[0]).toBeCloseTo(0, 6)
    expect(gzAt(cv, 20)).toBeCloseTo(-gzAt(cv, -20), 9)
    const v = vanishing(cv, 0, 1)
    expect(v).not.toBeNull()
    expect(v!).toBeGreaterThan(20)
  })

  it('beban samping: sudut miring ≈ atan(xg/GM) dan akar stabil dari kurva', () => {
    const p = clampParams({ ...DEFAULTS, lp: 0.05, lx: 0.8, lz: 1 })
    const m = stabModel(p)
    const th = stabilityTheory(m.dim, m.Ad, m.G[1])
    const cv = gzCurve(outline(m.dim), m.G, m.Ad, p.rho, p.g)
    const root = stableRoots(cv)[0]
    const lin = (Math.atan(m.G[0] / th.GM) * 180) / Math.PI
    expect(Math.abs(root - lin) / lin).toBeLessThan(0.06)
    // gzLinear = 0 di sudut itu
    expect(gzLinear(th.GM, rad(lin), m.G[0])).toBeCloseTo(0, 9)
  })
})

describe('query URL', () => {
  it('pulang-pergi', () => {
    const { setup, params } = parseQuery('setup=stabilitas&ss=katamaran&kg=1.6&lp=0.2&lx=-0.5&ph=12')
    expect(setup).toBe('stabilitas')
    expect(params.ss).toBe('katamaran')
    expect(params.kg).toBeCloseTo(1.6, 9)
    const back = parseQuery(toQuery(setup, params))
    expect(back.params).toEqual(params)
  })
})
