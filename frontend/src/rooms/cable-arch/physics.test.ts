import { describe, expect, it } from 'vitest'
import { analyze, type Frame } from '../../lab/frame2d'
import {
  archNumeric,
  archXs,
  beamM0,
  beamV0,
  extremes,
  measureCable,
  polylineLength,
  reactionA0,
  sampleXs,
  solveArch,
  solveCable,
  solveLinear,
  totalLoad,
  type ArchIn,
  type CableIn,
  type Loading,
} from './physics'

const near = (a: number, b: number, tol = 1e-7) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(b)))
const cin = (o: Partial<CableIn> = {}): CableIn => ({ kind: 'merata', L: 30, d: 0, f: 4, q: 10, w: 2, pts: [], ...o })

describe('Beban & balok sederhana', () => {
  it('reaksi, momen tengah bentang', () => {
    const l: Loading = { L: 10, q: 6, c1: 0, c2: 10, pts: [{ a: 4, P: 20 }] }
    near(totalLoad(l), 80)
    near(reactionA0(l), 30 + 20 * 0.6)
    near(beamM0(l, 10), 0, 1e-9)
    near(beamM0(l, 5), 42 * 5 - 6 * 25 / 2 - 20 * 1)
  })
  it('pemecah linear', () => {
    const x = solveLinear([[2, 1], [1, 3]], [5, 10])!
    near(x[0], 1)
    near(x[1], 3)
    expect(solveLinear([[1, 1], [2, 2]], [1, 2])).toBeNull()
  })
})

describe('Kabel parabola (beban merata horizontal)', () => {
  it('H = qL²/8f, sag tengah = f, tumpuan sama tinggi', () => {
    const c = solveCable(cin())
    near(c.H, (10 * 900) / (8 * 4))
    near(c.y(15), -4)
    near(c.VA, 150)
    near(c.VB, 150)
    near(c.Tmax, Math.hypot(c.H, 150))
    near(c.W, 300)
  })
  it('panjang kabel = rumus tertutup S = L/2·√(1+16n²) + L/(8n)·asinh(4n)', () => {
    const c = solveCable(cin())
    const n = 4 / 30
    near(c.S, (30 / 2) * Math.sqrt(1 + 16 * n * n) + (30 / (8 * n)) * Math.asinh(4 * n))
    // juga = integrasi numerik poligon halus
    const pts = sampleXs(30, 4000).map((x) => [x, c.y(x)] as [number, number])
    near(polylineLength(pts), c.S, 1e-6)
  })
  it('tumpuan beda tinggi: kesetimbangan momen, H sama di mana-mana, tarikan maks di tumpuan tinggi', () => {
    const c = solveCable(cin({ d: 6, f: 3, q: 8 }))
    near(c.y(0), 0, 1e-12)
    near(c.y(30), 6, 1e-9)
    near(c.y(15), 3 - 3, 1e-9) // chord 3 − sag 3
    near(c.VA + c.VB, 8 * 30)
    // ΣM terhadap A: VB·L − H·d − q·L²/2 = 0
    near(c.VB * 30 - c.H * 6 - (8 * 900) / 2, 0, 1e-9)
    expect(c.VB).toBeGreaterThan(c.VA)
    expect(c.xTmax).toBe(30)
    // turunan numerik kurva = slope; T = H·√(1+y'²) di ujung
    const h = 1e-5
    near((c.y(30) - c.y(30 - h)) / h, c.slope(30), 1e-4)
    near(c.T(30), c.TB)
    // titik terendah di slope = 0
    near(c.slope(c.xLow), 0, 1e-9)
    near(c.yLow, c.y(c.xLow))
  })
})

describe('Kabel beban terpusat (poligon funikular)', () => {
  it('satu beban: segitiga statis tertentu — H, reaksi, tarikan', () => {
    const c = solveCable(cin({ kind: 'terpusat', f: 3, pts: [{ a: 10, P: 90 }] }))
    // M0(15) = RA·15 − P·5 ; RA = P·(L−a)/L = 60
    const M0 = 60 * 15 - 90 * 5
    near(c.H, M0 / 3)
    // titik beban: y = −M0(10)/H = −(600/ H)
    near(c.y(10), -(60 * 10) / c.H)
    near(c.VA, 60)
    near(c.VB, 30)
    near(c.TA, Math.hypot(c.H, 60))
    // kesetimbangan simpul beban: komponen vertikal kedua segmen = P
    const s1 = (c.y(10) - c.y(0)) / 10
    const s2 = (c.y(30) - c.y(10)) / 20
    near(c.H * (s2 - s1), 90)
  })
  it('keseimbangan simpul untuk tiga beban & tumpuan beda tinggi', () => {
    const pts = [
      { a: 6, P: 50 },
      { a: 15, P: 80 },
      { a: 24, P: 30 },
    ]
    const c = solveCable(cin({ kind: 'terpusat', d: -4, f: 5, pts }))
    const xs = [0, 6, 15, 24, 30]
    for (let k = 1; k < 4; k++) {
      const sl = (c.y(xs[k]) - c.y(xs[k - 1])) / (xs[k] - xs[k - 1])
      const sr = (c.y(xs[k + 1]) - c.y(xs[k])) / (xs[k + 1] - xs[k])
      near(c.H * (sr - sl), pts[k - 1].P, 1e-9)
    }
    near(c.VA + c.VB, 160)
    near(c.y(30), -4, 1e-9)
    near(c.S, polylineLength(c.verts))
  })
  it('hasil kabel dari frame2d (rantai batang, EI ≈ 0) cocok untuk tiga beban', () => {
    const cfg = cin({ kind: 'terpusat', d: 3, f: 4, pts: [{ a: 7, P: 60 }, { a: 14, P: 100 }, { a: 22, P: 40 }] })
    const c = solveCable(cfg)
    const m = measureCable(c, cfg)!
    near(m.H, c.H, 1e-4)
    near(m.VA, c.VA, 1e-4)
    near(m.VB, c.VB, 1e-4)
    near(m.Tmax, c.Tmax, 1e-4)
    // gaya tiap segmen = T teori di segmen itu
    m.seg.forEach((s) => near(s.T, c.T(s.x), 1e-4))
  })
})

describe('Kabel parabola vs frame2d (beban tributari → eksak)', () => {
  it('H, reaksi, tarikan segmen, termasuk tumpuan beda tinggi', () => {
    for (const d of [0, 5]) {
      const cfg = cin({ d, f: 3.5, q: 12 })
      const c = solveCable(cfg)
      const m = measureCable(c, cfg)!
      near(m.H, c.H, 1e-4)
      near(m.VA, c.VA, 1e-4)
      near(m.VB, c.VB, 1e-4)
      near(m.Tmax, c.Tmax, 1e-3)
      near(m.S, c.S, 1e-6)
      m.seg.forEach((s) => near(s.T, c.T(s.x), 1e-4))
    }
  })
})

describe('Katenari (berat sendiri)', () => {
  it('tumpuan sama tinggi: y = a(cosh(u) − cosh(L/2a)), sag = f, H = w·a', () => {
    const c = solveCable(cin({ kind: 'berat', f: 3, w: 2 }))
    expect(c.a).toBeGreaterThan(0)
    near(c.H, 2 * c.a)
    near(c.x0, 15, 1e-9)
    near(c.y(15), -3, 1e-8)
    near(c.y(0), 0, 1e-8)
    near(c.y(30), 0, 1e-8)
    const direct = (x: number) => c.a * (Math.cosh((x - 15) / c.a) - Math.cosh(15 / c.a))
    for (const x of [2, 9, 15, 23]) near(c.y(x), direct(x), 1e-9)
  })
  it('keseimbangan: VA + VB = w·S, T = w(y − y0) dan H konstan', () => {
    for (const d of [0, 7, -5]) {
      const c = solveCable(cin({ kind: 'berat', d, f: 4, w: 1.5 }))
      near(c.VA + c.VB, 1.5 * c.S, 1e-9)
      near(c.W, 1.5 * c.S)
      // panjang busur numerik
      const pts = sampleXs(30, 6000).map((x) => [x, c.y(x)] as [number, number])
      near(polylineLength(pts), c.S, 1e-6)
      // reaksi vertikal = H·kemiringan di ujung
      const h = 1e-6
      near((-(c.y(h) - c.y(0)) / h) * c.H, c.VA, 1e-4)
      near(((c.y(30) - c.y(30 - h)) / h) * c.H, c.VB, 1e-4)
      near(c.y(15), d / 2 - 4, 1e-8)
      near(c.y(30), d, 1e-8)
    }
  })
  it('sag kecil (f/L → 0): katenari ≈ parabola dengan q = w·S/L', () => {
    const cat = solveCable(cin({ kind: 'berat', f: 0.6, w: 3 }))
    const par = solveCable(cin({ kind: 'merata', f: 0.6, q: (3 * cat.S) / 30 }))
    near(cat.H, par.H, 2e-3)
    near(cat.S, par.S, 1e-4)
  })
  it('sag besar: katenari berbeda dari parabola (parabola mengecilkan H)', () => {
    const cat = solveCable(cin({ kind: 'berat', f: 12, w: 3 }))
    const par = solveCable(cin({ kind: 'merata', f: 12, q: (3 * cat.S) / 30 }))
    expect(Math.abs(cat.H - par.H) / cat.H).toBeGreaterThan(0.02)
  })
  it('cocok dengan frame2d (rantai 40 batang) dalam hampiran diskretisasi', () => {
    const cfg = cin({ kind: 'berat', f: 4, w: 2, d: 3 })
    const c = solveCable(cfg)
    const m = measureCable(c, cfg)!
    near(m.H, c.H, 5e-3)
    near(m.VA, c.VA, 5e-3)
    near(m.VB, c.VB, 5e-3)
    near(m.Tmax, c.Tmax, 5e-3)
  })
})

/* -------------------------- pelengkung -------------------------- */

const arch = (shape: 'parabola' | 'lingkaran', load: Loading, f = 6): ArchIn => ({ shape, L: 24, f, load })
const full = (q: number): Loading => ({ L: 24, q, c1: 0, c2: 24, pts: [] })
const half = (q: number): Loading => ({ L: 24, q, c1: 0, c2: 12, pts: [] })
const point = (a: number, P: number): Loading => ({ L: 24, q: 0, c1: 0, c2: 0, pts: [{ a, P }] })

describe('Pelengkung tiga sendi — teori', () => {
  it('parabola + beban merata penuh: momen nol di semua penampang, garis tekan = sumbu', () => {
    const t = solveArch(arch('parabola', full(20)))
    near(t.H, (20 * 24 * 24) / (8 * 6))
    near(t.VA, 240)
    near(t.VB, 240)
    for (let k = 0; k <= 48; k++) {
      const x = (24 * k) / 48
      expect(Math.abs(t.M(x))).toBeLessThan(1e-9)
      near(t.yt(x), t.y(x), 1e-9)
    }
    // N di tumpuan = −√(H² + V²)
    near(-t.N(0), Math.hypot(t.H, 240), 1e-9)
  })
  it('lingkaran + beban merata penuh: momen tidak nol, nol di sendi A, B, C', () => {
    const t = solveArch(arch('lingkaran', full(20)))
    near(t.M(0), 0, 1e-9)
    near(t.M(24), 0, 1e-9)
    near(t.M(12), 0, 1e-9)
    let mx = 0
    for (let k = 1; k < 48; k++) mx = Math.max(mx, Math.abs(t.M((24 * k) / 48)))
    expect(mx).toBeGreaterThan(5)
    near(t.geom.y(12), 6, 1e-9)
    near(t.geom.y(0), 0, 1e-9)
  })
  it('beban terpusat: H = M0/f, reaksi, momen di tengah segmen kiri', () => {
    const t = solveArch(arch('parabola', point(6, 120)))
    near(t.VA, 90)
    near(t.VB, 30)
    near(t.H, (90 * 12 - 120 * 6) / 6) // M0(L/2) = VA·12 − P·6
    near(t.M(6), 90 * 6 - t.H * t.y(6))
    near(t.M(12), 0, 1e-9)
  })
  it('beban merata setengah bentang: parabola tak lagi bebas momen', () => {
    const t = solveArch(arch('parabola', half(20)))
    let mx = 0
    for (let k = 1; k < 48; k++) mx = Math.max(mx, Math.abs(t.M((24 * k) / 48)))
    expect(mx).toBeGreaterThan(10)
  })
  it('kesetimbangan potongan: N, V, M dari arah singgung memenuhi ΣF terhadap reaksi', () => {
    const t = solveArch(arch('lingkaran', point(8, 100), 7))
    for (const x of [3, 7, 11, 15, 21]) {
      // komponen resultan kiri: (H, V0) harus = −N·t + V·n
      const ph = t.phi(x)
      const N = t.N(x)
      const V = t.V(x)
      const Rx = -N * Math.cos(ph) - V * Math.sin(ph)
      const Ry = -N * Math.sin(ph) + V * Math.cos(ph)
      near(Rx, t.H, 1e-9)
      near(Ry, t.VA - (x > 8 ? 100 : 0), 1e-9)
    }
  })
})

describe('Pelengkung — numerik (4 persamaan keseimbangan + strip) vs teori', () => {
  const cases: [string, ArchIn][] = [
    ['parabola merata', arch('parabola', full(20))],
    ['lingkaran merata', arch('lingkaran', full(20), 7)],
    ['parabola setengah', arch('parabola', half(15))],
    ['lingkaran terpusat', arch('lingkaran', point(5, 150), 8)],
    ['parabola terpusat', arch('parabola', point(17, 90), 5)],
  ]
  for (const [name, a] of cases) {
    it(name, () => {
      const t = solveArch(a)
      const xs = archXs(a, 60)
      const nm = archNumeric(a, xs)!
      near(nm.Ax, t.H, 1e-6)
      near(nm.Bx, -t.H, 1e-6)
      near(nm.Ay, t.VA, 1e-6)
      near(nm.By, t.VB, 1e-6)
      xs.forEach((x, i) => {
        near(nm.M[i], t.M(x), 1e-5)
        near(nm.V[i], t.V(x), 1e-5)
        near(nm.N[i], t.N(x), 1e-5)
      })
    })
  }
  it('ekstrem: parabola merata → |M| maks ≈ 0; N tekan terbesar di tumpuan', () => {
    const a = arch('parabola', full(20))
    const t = solveArch(a)
    const xs = archXs(a, 60)
    const e = extremes(xs, xs.map(t.M), xs.map(t.N), xs.map(t.V))
    expect(Math.max(Math.abs(e.Mmax), Math.abs(e.Mmin))).toBeLessThan(1e-9)
    expect([0, 24]).toContain(e.xNmin)
  })
})

describe('Pelengkung vs frame2d (kantilever statis tertentu dengan reaksi B sebagai beban)', () => {
  /** Poligon sumbu pelengkung dari A (jepit) ke B (bebas; gaya reaksi B diberikan sebagai beban simpul). */
  function cantilever(a: ArchIn, n: number) {
    const t = solveArch(a)
    const L = a.L
    const nodes = Array.from({ length: n + 1 }, (_, k) => ({ x: (L * k) / n, y: t.y((L * k) / n) }))
    const nodeLoads: { node: number; fx?: number; fy?: number }[] = []
    const q = a.load.q
    const dx = L / n
    for (let k = 0; k <= n; k++) {
      let fy = 0
      const x = nodes[k].x
      if (q) {
        const lo = Math.max(a.load.c1, x - dx / 2)
        const hi = Math.min(a.load.c2, x + dx / 2)
        fy -= q * Math.max(0, hi - lo)
      }
      for (const p of a.load.pts) if (Math.abs(p.a - x) < 1e-9) fy -= p.P
      if (k === n) nodeLoads.push({ node: n, fx: -t.H, fy: fy + t.VB })
      else if (fy) nodeLoads.push({ node: k, fy })
    }
    const fr: Frame = {
      nodes,
      members: Array.from({ length: n }, (_, k) => ({ i: k, j: k + 1, kind: 'frame' as const, EA: 1e7, EI: 1e6 })),
      supports: [{ node: 0, ux: true, uy: true, rz: true }],
      nodeLoads,
    }
    return { t, fr, nodes }
  }
  it('beban terpusat di simpul: N, V, M di semua simpul (selain simpul beban) sama dengan teori', () => {
    const a = arch('lingkaran', point(6, 120), 7)
    const { t, fr } = cantilever(a, 96) // simpul ke-24 = x = 6
    const r = analyze(fr, 1)
    expect(r.ok).toBe(true)
    // reaksi di jepit A: Fx = −H... (gaya pada struktur oleh tumpuan)
    near(r.reactions[0].rx, t.H, 1e-6) // ΣFx = 0: beban simpul B = −H → tumpuan A memberi +H
    r.members.forEach((m, k) => {
      const st = m.stations[0]
      const x = st.x
      if (Math.abs(x - 6) < 1e-6) return
      near(st.M, t.M(x), 1e-6)
      // N, V diuraikan ke arah batang (tali busur), bukan singgung di simpul → bandingkan dengan sudut tali busur
      const V0 = beamV0(a.load, x)
      near(st.N, -(V0 * m.s + t.H * m.c), 1e-6)
      near(st.V, V0 * m.c - t.H * m.s, 1e-6)
      void k
    })
  })
  it('beban merata (tributari) pada parabola dan lingkaran: momen simpul ≈ teori', () => {
    for (const shape of ['parabola', 'lingkaran'] as const) {
      const a = arch(shape, full(20), 7)
      const { t, fr } = cantilever(a, 96)
      const r = analyze(fr, 1)
      expect(r.ok).toBe(true)
      r.members.forEach((m) => {
        const st = m.stations[0]
        expect(Math.abs(st.M - t.M(st.x))).toBeLessThan(0.02 * 20 * 24 * 24 / 8 / 10)
      })
    }
  })
})
