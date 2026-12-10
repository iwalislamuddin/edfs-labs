// Grafik Room Rigging.
import { chart, type Series } from '../../lab/chart'
import { C } from '../../lab/theme'
import { t as tr } from '../../i18n'
import { bridleOf, inertia, legsOf, spreaderOf, type Params, type Tab } from './model'
import { bridle, E_STEEL, euler, RAD, solveLegs, spreader } from './rigging'
import { LEG } from './stage'

type Ctx = CanvasRenderingContext2D
export interface ChartIn { tab: Tab; p: Params }

export function drawChart(ctx: Ctx, w: number, h: number, { tab, p }: ChartIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  if (tab === 'dua') {
    const pts: [number, number][] = []
    for (let a = 10; a <= 90.001; a += 1) pts.push([a, 1 / (2 * Math.sin(a * RAD))])
    const o = bridle(bridleOf(p))
    const dots = o.state === 'ok'
      ? [{ x: 90 - o.th1, y: o.T1 / p.W, color: LEG[0], r: 5, label: 'T1' }, { x: 90 - o.th2, y: o.T2 / p.W, color: LEG[1], r: 5, label: 'T2' }]
      : []
    const top = Math.max(2, ...dots.map((d) => d.y * 1.1))
    chart(ctx, 0, 0, w, h, {
      x: [10, 90], y: [0, Math.min(3, top)], xlabel: tr('sudut sling terhadap horizontal α (°)', 'sling angle to horizontal α (°)'), ylabel: tr('gaya per kaki T / W', 'force per leg T / W'),
      series: [{ pts, color: C.navy, label: tr('simetris: 1 / (2 sin α)', 'symmetric: 1 / (2 sin α)'), width: 2.5 }],
      vmarks: [{ v: 30, color: C.red, label: tr('batas 30°', '30° limit') }, { v: 60, color: '#2f9e6b', label: '60°' }],
      hmarks: [{ v: 0.5, color: C.mute, label: 'W/2' }, { v: p.wll / p.W, color: C.orange, label: 'WLL' }].filter((m) => m.v <= Math.min(3, top)),
      dots: dots.filter((d) => d.x >= 10 && d.y <= Math.min(3, top)),
    })
    return
  }
  if (tab === 'banyak') {
    const series: Series[] = []
    const n = p.n
    const cols: [number, number][][] = Array.from({ length: n }, () => [])
    for (let d = -40; d <= 40.001; d += 1) {
      const o = solveLegs(legsOf(p, d))
      o.T.forEach((T, j) => cols[j].push([d, o.ok ? T : NaN]))
    }
    cols.forEach((pts, j) => series.push({ pts: pts.filter((q) => Number.isFinite(q[1])), color: LEG[j], label: `T${j + 1}`, width: 2.4 }))
    const hi = Math.max(p.wll, ...cols.flat().map((q) => (Number.isFinite(q[1]) ? q[1] : 0))) * 1.1
    const now = solveLegs(legsOf(p))
    chart(ctx, 0, 0, w, h, {
      x: [-40, 40], y: [0, hi], xlabel: tr('selisih panjang sling 1 (mm; + = lebih pendek)', 'length error of sling 1 (mm; + = shorter)'), ylabel: tr('gaya sling (kN)', 'sling force (kN)'),
      series,
      hmarks: [{ v: p.wll, color: C.orange, label: 'WLL' }],
      dots: now.ok ? now.T.map((T, j) => ({ x: p.d1, y: T, color: LEG[j], r: 4.5 })) : [],
    })
    return
  }
  const cs: [number, number][] = []
  const ts: [number, number][] = []
  for (let hh = 0.5; hh <= 8.001; hh += 0.125) {
    const o = spreader(spreaderOf(p, hh))
    cs.push([hh, o.C])
    ts.push([hh, Math.max(o.T1, o.T2)])
  }
  const now = spreader(spreaderOf(p))
  const pcr = euler(E_STEEL, inertia(p), p.a3)
  const hi = Math.min(Math.max(...ts.map((q) => q[1])), Math.max(3 * (p.W + p.wb), now.C * 1.3, Math.max(now.T1, now.T2) * 1.3))
  const clip = (a: [number, number][]) => a.filter((q) => q[1] <= hi)
  chart(ctx, 0, 0, w, h, {
    x: [0.5, 8], y: [0, hi], xlabel: tr('tinggi hook di atas balok h (m)', 'hook height above the beam h (m)'), ylabel: tr('gaya (kN)', 'force (kN)'),
    series: [
      { pts: clip(cs), color: C.navy, label: tr('tekan balok C', 'beam compression C'), width: 2.5 },
      { pts: clip(ts), color: C.orange, label: tr('sling atas T maks', 'top sling max T'), width: 2.2 },
    ],
    hmarks: [{ v: pcr, color: C.red, label: 'Pcr' }, { v: p.wll, color: C.mute, label: 'WLL' }].filter((m) => m.v < hi),
    dots: [{ x: p.h3, y: now.C, color: C.navy, r: 5 }, { x: p.h3, y: Math.max(now.T1, now.T2), color: C.orange, r: 5 }].filter((d) => d.y <= hi),
  })
}
