// Grafik Room Dynamic Lifting.
import { chart } from '../../lab/chart'
import { C } from '../../lab/theme'
import { t as tr } from '../../i18n'
import { at, G, pivotAcc, RAD_DEG } from './lift'
import { dafFormula, type StageIn } from './stage'

type Ctx = CanvasRenderingContext2D

export function drawChart(ctx: Ctx, w: number, h: number, i: StageIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  if (i.kind === 'hoist') {
    const { hist, rope, scn, cap, t } = i
    const pts: [number, number][] = hist.t.map((tt, j) => [tt, hist.T[j] / rope.W])
    const daf = dafFormula(rope, scn)
    const hi = Math.max(2.2, (hist.Tmax / rope.W) * 1.12, Math.min(daf, 6) * 1.08)
    const k = at(hist, t)
    chart(ctx, 0, 0, w, h, {
      x: [0, hist.tEnd], y: [0, hi], xlabel: 't (s)', ylabel: tr('gaya tali T / W', 'rope force T / W'),
      series: [{ pts, color: C.navy, label: tr('simulasi', 'simulation'), width: 2.2 }],
      hmarks: [
        { v: 1, color: C.mute, label: 'W' },
        { v: daf, color: C.orange, label: tr('rumus tanpa redaman', 'undamped formula') },
        { v: cap / rope.W, color: C.red, label: tr('batas izin', 'limit') },
      ].filter((m) => m.v <= hi),
      vmarks: [{ v: t, color: C.mute }],
      dots: [{ x: hist.t[k], y: hist.T[k] / rope.W, color: C.red, r: 5 }],
    })
    return
  }
  const { hist, sw, t } = i
  const th: [number, number][] = hist.t.map((tt, j) => [tt, hist.th[j] * RAD_DEG])
  // sudut setimbang semu saat dipercepat: −atan(a/g)
  const qs: [number, number][] = hist.t.map((tt) => [tt, -Math.atan(pivotAcc(sw, tt) / G) * RAD_DEG])
  const m = Math.max(1, hist.thMax * RAD_DEG) * 1.15
  const k = at(hist, t)
  chart(ctx, 0, 0, w, h, {
    x: [0, hist.tEnd], y: [-m, m], xlabel: 't (s)', ylabel: tr('sudut tali θ (°)', 'rope angle θ (°)'),
    series: [
      { pts: qs, color: C.orange, label: tr('setimbang semu −atan(a/g)', 'quasi-static −atan(a/g)'), width: 1.8, dash: [6, 4] },
      { pts: th, color: C.navy, label: 'θ(t)', width: 2.3 },
    ],
    hmarks: [{ v: 0, color: C.mute }],
    vmarks: [{ v: t, color: C.mute }],
    dots: [{ x: hist.t[k], y: hist.th[k] * RAD_DEG, color: C.red, r: 5 }],
  })
}
