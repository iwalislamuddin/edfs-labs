// Grafik Room Equilibrium.
import { chart, type Series } from '../../lab/chart'
import { C } from '../../lab/theme'
import { atwood, leverMoment, momentAbout, resultant, takal } from './equilibrium'
import type { Params, Sys, Tab } from './model'
import { forcesOf, leverOf, STROKE } from './stage'

type Ctx = CanvasRenderingContext2D
export interface ChartIn { tab: Tab; sys: Sys; p: Params; t: number }

export function drawChart(ctx: Ctx, w: number, h: number, i: ChartIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  const { p, t } = i
  if (i.tab === 'resultan') {
    const fs = forcesOf(p)
    const r = resultant(fs)
    const pts: [number, number][] = []
    for (let x = -2; x <= 12.001; x += 0.25) pts.push([x, momentAbout(fs, x)])
    const ys = pts.map((q) => q[1])
    const lo = Math.min(...ys, -1), hi = Math.max(...ys, 1)
    const pad = (hi - lo) * 0.1
    chart(ctx, 0, 0, w, h, {
      x: [-2, 12], y: [lo - pad, hi + pad], xlabel: 'posisi titik acuan A (m)', ylabel: 'ΣM terhadap A (kN·m)',
      series: [{ pts, color: C.navy, label: 'ΣM(A)', width: 2.5 }],
      vmarks: r.xr !== null && r.xr > -2 && r.xr < 12 ? [{ v: r.xr, color: C.red, label: 'garis kerja R' }] : [],
      hmarks: [{ v: 0, color: C.mute }],
      dots: [{ x: p.xa, y: momentAbout(fs, p.xa), color: C.red, r: 5 }],
    })
    return
  }
  if (i.tab === 'tuas') {
    const pts: [number, number][] = []
    for (let x = 0.5; x <= 9.5001; x += 0.125) pts.push([x, leverMoment({ ...leverOf(p), xf: x })])
    const ys = pts.map((q) => q[1])
    const lo = Math.min(...ys, -1), hi = Math.max(...ys, 1)
    const pad = (hi - lo) * 0.1
    chart(ctx, 0, 0, w, h, {
      x: [0.5, 9.5], y: [lo - pad, hi + pad], xlabel: 'posisi tumpuan (m)', ylabel: 'ΣM terhadap tumpuan (kN·m)',
      series: [{ pts, color: C.navy, label: 'ΣM(tumpuan)', width: 2.5 }],
      hmarks: [{ v: 0, color: C.mute }],
      dots: [{ x: p.xf, y: leverMoment(leverOf(p)), color: C.red, r: 5 }],
    })
    return
  }
  if (i.sys === 'atwood') {
    const o = atwood(p.m1, p.m2, p.mp)
    const tmax = Math.abs(o.a) < 1e-9 ? 5 : Math.sqrt((2 * STROKE) / Math.abs(o.a))
    const mk = (sgn: number): [number, number][] => Array.from({ length: 41 }, (_, k) => { const tt = (k / 40) * tmax; return [tt, sgn * 0.5 * o.a * tt * tt] })
    const s: Series[] = [
      { pts: mk(1), color: '#566449', label: 'm1 turun (+)', width: 2.5 },
      { pts: mk(-1), color: '#0d304b', label: 'm2 turun (+)', width: 2.5 },
    ]
    const tt = Math.min(t, tmax)
    chart(ctx, 0, 0, w, h, {
      x: [0, tmax], y: [-STROKE * 1.05, STROKE * 1.05], xlabel: 't (s)', ylabel: 'perpindahan ke bawah (m)', series: s,
      dots: [{ x: tt, y: 0.5 * o.a * tt * tt, color: C.red, r: 5 }],
    })
    return
  }
  const ideal: [number, number][] = []
  const real: [number, number][] = []
  for (let n = 1; n <= 8; n++) {
    ideal.push([n, takal(n, p.W, 1).F])
    real.push([n, takal(n, p.W, p.eta).F])
  }
  chart(ctx, 0, 0, w, h, {
    x: [1, 8], y: [0, p.W * 1.05], xlabel: 'jumlah tali penopang n', ylabel: 'gaya tarik F (kN)',
    series: [
      { pts: ideal, color: C.orange, label: 'ideal W/n', width: 2, dash: [6, 4] },
      { pts: real, color: C.navy, label: `η = ${p.eta}`, width: 2.5 },
    ],
    dots: [{ x: p.n, y: takal(p.n, p.W, p.eta).F, color: C.red, r: 5 }],
  })
}
