// Grafik Room Lifted Element.
import { chart } from '../../lab/chart'
import { C } from '../../lab/theme'
import { t as tr } from '../../i18n'
import { allow, beamCheck, selfWeight, tandemOf, upendOf, type Params, type Tab } from './model'
import { A_OPT, flipAngle, tandem, upend } from './lifted'
import { LEG } from './stage'

type Ctx = CanvasRenderingContext2D
type Pt = [number, number]
export interface ChartIn { tab: Tab; p: Params; th3: number }

export function drawChart(ctx: Ctx, w: number, h: number, { tab, p, th3 }: ChartIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  if (tab === 'balok') {
    // titik angkat simetris: |M−| dan M+ terhadap a/L
    const q = selfWeight(p), L = p.L
    const hog: Pt[] = [], sag: Pt[] = []
    for (let f = 0; f <= 0.4501; f += 0.005) {
      hog.push([f, (q * (f * L) ** 2) / 2])
      const m = (q * L * L) / 8 - (q * L * f * L) / 2
      if (m >= 0) sag.push([f, m])
    }
    const ck = beamCheck(p)
    const o = ck.o
    const hi = (q * L * L) / 8 * 1.08
    const sym = Math.abs(p.f1 - p.f2) < 1e-9
    chart(ctx, 0, 0, w, h, {
      x: [0, 0.45], y: [0, hi], xlabel: tr('letak titik angkat dari ujung a / L (simetris)', 'lifting-point distance from the end a / L (symmetric)'), ylabel: tr('momen (kNm)', 'moment (kNm)'),
      series: [
        { pts: hog.filter((d) => d[1] <= hi), color: C.navy, label: tr('|M−| di titik angkat', '|M−| at the lifting points'), width: 2.4 },
        { pts: sag, color: C.orange, label: tr('M+ di tengah', 'M+ at midspan'), width: 2.4 },
      ],
      vmarks: [{ v: A_OPT, color: '#2f9e6b', label: tr('0,207 L', '0.207 L') }],
      hmarks: [{ v: ck.Mcr, color: C.red, label: tr('M retak / DAF', 'cracking M / DAF') }].filter((m) => m.v < hi),
      dots: [
        { x: p.f1, y: -o.M1, color: LEG[0], r: 5, label: sym ? undefined : '1' },
        { x: p.f2, y: -o.M2, color: LEG[1], r: 5, label: sym ? undefined : '2' },
        ...(sym && o.Mpos >= 0 ? [{ x: p.f1, y: o.Mpos, color: C.orange, r: 5 }] : []),
      ].filter((d) => d.y <= hi),
    })
    return
  }
  const [a1, a2] = allow(p)
  if (tab === 'tandem') {
    const r1: Pt[] = [], r2: Pt[] = []
    const hi = Math.max(p.W, a1, a2) * 1.1
    for (let th = -20; th <= 20.001; th += 0.5) {
      const o = tandem(tandemOf(p, th))
      if (o.R1 >= 0 && o.R1 <= hi) r1.push([th, o.R1])
      if (o.R2 >= 0 && o.R2 <= hi) r2.push([th, o.R2])
    }
    const now = tandem(tandemOf(p))
    chart(ctx, 0, 0, w, h, {
      x: [-20, 20], y: [0, hi], xlabel: tr('kemiringan beban θ (°; + = ujung crane 2 naik)', 'load tilt θ (°; + = crane 2 end up)'), ylabel: tr('beban crane (kN)', 'crane load (kN)'),
      series: [
        { pts: r1, color: LEG[0], label: 'R1', width: 2.4 },
        { pts: r2, color: LEG[1], label: 'R2', width: 2.4 },
      ],
      vmarks: [{ v: 0, color: C.mute, label: tr('datar', 'level') }],
      hmarks: (Math.abs(a1 - a2) < 1e-6 ? [{ v: a1, color: C.red, label: tr('izin', 'allowable') }] : [{ v: a1, color: C.red, label: tr('izin 1', 'allowable 1') }, { v: a2, color: C.orange, label: tr('izin 2', 'allowable 2') }]).filter((m) => m.v < hi),
      dots: [{ x: p.th, y: now.R1, color: LEG[0], r: 5 }, { x: p.th, y: now.R2, color: LEG[1], r: 5 }].filter((d) => d.y >= 0 && d.y <= hi),
    })
    return
  }
  const ps: Pt[] = [], ts: Pt[] = []
  const hi = Math.max(p.W, a1, a2) * 1.1
  for (let th = 0; th <= 90.001; th += 1) {
    const o = upend(upendOf(p, th))
    if (o.P >= 0 && o.P <= hi) ps.push([th, o.P])
    if (o.T >= 0 && o.T <= hi) ts.push([th, o.T])
  }
  const now = upend(upendOf(p, th3))
  const fl = flipAngle(upendOf(p))
  chart(ctx, 0, 0, w, h, {
    x: [0, 90], y: [0, hi], xlabel: tr('sudut elemen dari horizontal θ (°)', 'element angle from horizontal θ (°)'), ylabel: tr('beban crane (kN)', 'crane load (kN)'),
    series: [
      { pts: ps, color: LEG[0], label: tr('crane utama P', 'main crane P'), width: 2.4 },
      { pts: ts, color: LEG[1], label: tr('crane ekor T', 'tailing crane T'), width: 2.4 },
    ],
    vmarks: fl !== null ? [{ v: fl, color: C.red, label: tr('beban ekor nol', 'tail load zero') }] : [],
    hmarks: [{ v: p.W, color: C.mute, label: 'W' }, ...(Math.abs(a1 - a2) < 1e-6 ? [{ v: a1, color: C.red, label: tr('izin', 'allowable') }] : [{ v: a1, color: C.red, label: tr('izin utama', 'main allowable') }, { v: a2, color: C.orange, label: tr('izin ekor', 'tail allowable') }])].filter((m) => m.v < hi),
    dots: [{ x: th3, y: now.P, color: LEG[0], r: 5 }, { x: th3, y: now.T, color: LEG[1], r: 5 }].filter((d) => d.y >= 0 && d.y <= hi),
  })
}
