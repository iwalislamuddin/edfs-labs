// Grafik Room Pipe Flow: kurva sistem H(Q), Δh venturi vs Q, kehilangan tinggi pipa paralel.
import { chart, type Dot, type Series } from '../../lab/chart'
import { C } from '../../lab/theme'
import { flowForHead, headNeeded, venturi, type Pipe, type ResSys } from './pipe'
import type { Params, Setup } from './model'
import { venturiOf } from './model'

type Ctx = CanvasRenderingContext2D

export interface ChartIn {
  setup: Setup
  p: Params
  res: { sys: ResSys; Q: number } | null
  par: { p1: Pipe; p2: Pipe; nu: number; Q1: number; Q2: number; h: number } | null
}

export function drawChart(ctx: Ctx, w: number, h: number, o: ChartIn) {
  ctx.clearRect(0, 0, w, h)
  if (o.setup === 'reservoir' && o.res) drawRes(ctx, w, h, o.res.sys, o.res.Q)
  else if (o.setup === 'venturi') drawVen(ctx, w, h, o.p)
  else if (o.setup === 'paralel' && o.par) drawPar(ctx, w, h, o.par)
}

function drawRes(ctx: Ctx, w: number, h: number, sys: ResSys, Q: number) {
  const qmax = Math.max(Q * 1.8, 1e-3)
  const th: [number, number][] = []
  const sj: [number, number][] = []
  for (let i = 0; i <= 80; i++) {
    const q = (qmax * i) / 80
    th.push([q * 1000, headNeeded(sys, q)])
    sj.push([q * 1000, headNeeded(sys, q, 'swamee')])
  }
  const ymax = Math.max(sys.H * 1.4, 1)
  const series: Series[] = [
    { pts: th, color: C.navy, label: 'H perlu (Colebrook)', width: 2.2 },
    { pts: sj, color: C.green, label: 'Swamee–Jain', width: 1.5, dash: [5, 4] },
  ]
  const dots: Dot[] = [{ x: Q * 1000, y: sys.H, color: C.orange, r: 6, label: 'Q' }]
  chart(ctx, 0, 0, w, h, {
    x: [0, qmax * 1000],
    y: [0, ymax],
    xlabel: 'debit Q (L/s)',
    ylabel: 'tinggi energi H (m)',
    series,
    hmarks: [{ v: sys.H, color: C.red, label: `H tersedia = ${sys.H.toFixed(1).replace('.', ',')} m` }],
    vmarks: [{ v: Q * 1000, color: C.orange }],
    dots,
  })
}

function drawVen(ctx: Ctx, w: number, h: number, p: Params) {
  const v = venturiOf(p)
  const qmax = Math.max(p.vQ * 1.8, 20)
  const real: [number, number][] = []
  const ideal: [number, number][] = []
  for (let i = 0; i <= 60; i++) {
    const q = (qmax * i) / 60
    real.push([q, venturi({ ...v, Q: q / 1000 }).hg * 1000])
    ideal.push([q, venturi({ ...v, Q: q / 1000, Cd: 1 }).hg * 1000])
  }
  const now = venturi(v)
  const ymax = Math.max(real[real.length - 1][1], now.hg * 1000, 10) * 1.05
  chart(ctx, 0, 0, w, h, {
    x: [0, qmax],
    y: [0, ymax],
    xlabel: 'debit Q (L/s)',
    ylabel: 'simpangan manometer raksa (mm)',
    series: [
      { pts: real, color: C.navy, label: `Cd = ${p.vCd.toFixed(3).replace('.', ',')}`, width: 2.2 },
      { pts: ideal, color: C.green, label: 'Cd = 1 (ideal)', width: 1.5, dash: [5, 4] },
    ],
    vmarks: [{ v: p.vQ, color: C.orange }],
    dots: [{ x: p.vQ, y: now.hg * 1000, color: C.orange, r: 6, label: 'kini' }],
  })
}

function drawPar(ctx: Ctx, w: number, h: number, o: NonNullable<ChartIn['par']>) {
  const hmax = Math.max(o.h * 1.8, 0.5)
  const a: [number, number][] = []
  const b: [number, number][] = []
  const t: [number, number][] = []
  for (let i = 0; i <= 80; i++) {
    const hh = (hmax * i) / 80
    const q1 = flowForHead(o.p1, hh, o.nu) * 1000
    const q2 = flowForHead(o.p2, hh, o.nu) * 1000
    a.push([q1, hh])
    b.push([q2, hh])
    t.push([q1 + q2, hh])
  }
  const qmax = t[t.length - 1][0]
  chart(ctx, 0, 0, w, h, {
    x: [0, qmax],
    y: [0, hmax],
    xlabel: 'debit Q (L/s)',
    ylabel: 'kehilangan tinggi hf (m)',
    series: [
      { pts: a, color: C.navy, label: 'pipa 1', width: 2 },
      { pts: b, color: C.green, label: 'pipa 2', width: 2 },
      { pts: t, color: C.orange, label: 'total (jumlah debit)', width: 2.4 },
    ],
    hmarks: [{ v: o.h, color: C.red, label: `hf = ${o.h.toFixed(2).replace('.', ',')} m` }],
    dots: [
      { x: o.Q1 * 1000, y: o.h, color: C.navy, r: 5 },
      { x: o.Q2 * 1000, y: o.h, color: C.green, r: 5 },
      { x: (o.Q1 + o.Q2) * 1000, y: o.h, color: C.orange, r: 6 },
    ],
  })
}
