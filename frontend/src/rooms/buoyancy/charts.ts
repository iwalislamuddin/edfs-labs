// Grafik Room Buoyancy: gaya apung terhadap sarat (Archimedes) dan lengan penegak GZ terhadap sudut miring (Stabilitas).
import { t } from '../../i18n'
import { chart, type Dot, type Series } from '../../lab/chart'
import { C } from '../../lab/theme'
import { gzAt, gzLinear, gzWallSided, type StabTheory } from './buoy'
import type { Params, Setup } from './model'

type Ctx = CanvasRenderingContext2D

export interface ArchCurves {
  /** tinggi benda (batas sumbu sarat) */
  H: number
  W: number
  Fmax: number
  /** sarat kesetimbangan teori (null = tenggelam) */
  dEq: number | null
  /** Fb(d) teori (rumus) dan titik terukur (integral tekanan), dalam N/m */
  th: [number, number][]
  meas: [number, number][]
}

export interface StabCurves {
  gz: number[]
  th: StabTheory
  xg: number
  /** batas tan φ rumus sisi tegak (null = tak berlaku untuk bentuk ini) */
  wallLimit: number | null
  /** kurva simetris → sumbu hanya 0…180° */
  sym: boolean
}

export interface Live {
  /** sarat saat ini (Archimedes) / sudut saat ini dalam derajat (Stabilitas) */
  d: number
  deg: number
}

export function drawChart(
  ctx: Ctx,
  w: number,
  h: number,
  o: { setup: Setup; p: Params; arch: ArchCurves | null; stab: StabCurves | null; live: Live },
) {
  ctx.clearRect(0, 0, w, h)
  if (o.setup === 'archimedes' && o.arch) drawArch(ctx, w, h, o.arch, o.live)
  else if (o.setup === 'stabilitas' && o.stab) drawStab(ctx, w, h, o.stab, o.live)
}

function drawArch(ctx: Ctx, w: number, h: number, a: ArchCurves, live: Live) {
  const kN = (v: number) => v / 1e3
  const xmax = a.H * 1.25
  const ymax = Math.max(a.Fmax, a.W) * 1.12
  const series: Series[] = [{ pts: a.th.map(([x, y]) => [x, kN(y)]), color: C.navy, label: t('Fb = ρ·g·A(d) (rumus)', 'Fb = ρ·g·A(d) (formula)'), width: 2 }]
  const dots: Dot[] = a.meas.map(([x, y]) => ({ x, y: kN(y), color: C.green, r: 3.5 }))
  const f = a.th.reduce((best, q) => (Math.abs(q[0] - live.d) < Math.abs(best[0] - live.d) ? q : best), a.th[0])
  if (live.d >= 0 && live.d <= xmax) dots.push({ x: live.d, y: kN(f[1]), color: C.orange, r: 6, label: t('benda', 'body') })
  chart(ctx, 0, 0, w, h, {
    x: [0, xmax],
    y: [0, kN(ymax)],
    xlabel: t('sarat d (m)', 'draft d (m)'),
    ylabel: t('gaya (kN/m)', 'force (kN/m)'),
    series,
    hmarks: [{ v: kN(a.W), color: C.red, label: `W = ${(a.W / 1e3).toFixed(2).replace('.', ',')}` }],
    vmarks: a.dEq !== null ? [{ v: a.dEq, color: C.green, label: `d* = ${a.dEq.toFixed(3).replace('.', ',')} m` }] : [],
    dots,
  })
}

function drawStab(ctx: Ctx, w: number, h: number, s: StabCurves, live: Live) {
  const x0 = s.sym ? 0 : -180
  const pts: [number, number][] = []
  let lo = 0
  let hi = 0
  for (let deg = x0; deg <= 180; deg += 1) {
    const v = gzAt(s.gz, deg)
    pts.push([deg, v])
    lo = Math.min(lo, v)
    hi = Math.max(hi, v)
  }
  const mag = Math.max(hi, -lo, 0.05)
  const series: Series[] = [{ pts, color: C.green, label: t('GZ terukur (integral tekanan)', 'GZ measured (pressure integral)'), width: 2.5 }]
  // teori linear (garis singgung di φ = 0) dalam rentang kecil
  const lin: [number, number][] = []
  for (let deg = Math.max(x0, -60); deg <= 60; deg += 1) lin.push([deg, gzLinear(s.th.GM, (deg * Math.PI) / 180, s.xg)])
  series.push({ pts: lin.filter(([, y]) => Math.abs(y) < mag * 1.6), color: C.navy, label: 'GM·sinφ − xg·cosφ', width: 1.5, dash: [5, 4] })
  if (s.wallLimit !== null) {
    const lim = (Math.atan(s.wallLimit) * 180) / Math.PI
    const ws: [number, number][] = []
    for (let deg = Math.max(x0, -lim); deg <= lim; deg += 0.5) ws.push([deg, gzWallSided(s.th, (deg * Math.PI) / 180, s.xg)])
    series.push({ pts: ws, color: C.orange, label: t('sisi tegak', 'wall-sided'), width: 2, dash: [2, 3] })
  }
  const dots: Dot[] = [{ x: live.deg, y: gzAt(s.gz, live.deg), color: C.orange, r: 6, label: t('kini', 'now') }]
  chart(ctx, 0, 0, w, h, {
    x: [x0, 180],
    y: [Math.min(lo * 1.15, -0.05 * mag), mag * 1.15],
    xlabel: t('sudut miring φ (°)', 'heel angle φ (°)'),
    ylabel: t('lengan penegak GZ (m)', 'righting arm GZ (m)'),
    series,
    hmarks: [{ v: 0, color: C.mute }],
    vmarks: [{ v: live.deg, color: C.orange }],
    dots,
  })
}
