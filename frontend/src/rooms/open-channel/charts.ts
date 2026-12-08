// Grafik Room Open Channel: Q–y (Manning dan kritis), E–y (energi spesifik), M–y (momentum).
import { chart, type Dot } from '../../lab/chart'
import { C } from '../../lab/theme'
import { area, G, manningQ, momentum, specificEnergy, topWidth, type Jump, type Sec } from './chan'
import type { Setup } from './model'
import { t } from '../../i18n'

type Ctx = CanvasRenderingContext2D

export interface ChartIn {
  setup: Setup
  s: Sec
  Q: number
  n: number
  S: number
  yn: number | null
  yc: number
  /** energi: kedalaman hulu, hasil ambang */
  y1: number
  y2: number
  E1: number
  E2: number
  Emin: number
  /** loncatan */
  jump: Jump | null
  ygate: number
}

const fixTop = (s: Sec, base: number) => Math.min(base, s.kind === 'lingkaran' ? 0.99 * s.D : base)

export function drawChart(ctx: Ctx, w: number, h: number, o: ChartIn) {
  ctx.clearRect(0, 0, w, h)
  if (o.setup === 'seragam') drawRating(ctx, w, h, o)
  else if (o.setup === 'energi') drawEnergy(ctx, w, h, o)
  else drawMomentum(ctx, w, h, o)
}

function drawRating(ctx: Ctx, w: number, h: number, o: ChartIn) {
  const ymax = fixTop(o.s, Math.max(o.yn ?? 0, o.yc) * 1.6 + 0.1)
  const man: [number, number][] = []
  const crit: [number, number][] = []
  for (let i = 1; i <= 100; i++) {
    const y = (ymax * i) / 100
    man.push([manningQ(o.s, y, o.n, o.S / 1000), y])
    crit.push([Math.sqrt((G * area(o.s, y) ** 3) / topWidth(o.s, y)), y])
  }
  const qmax = Math.max(man[man.length - 1][1] > 0 ? man[man.length - 1][0] : 1, o.Q * 1.4)
  const dots: Dot[] = [{ x: o.Q, y: o.yc, color: C.orange, r: 5, label: 'yc' }]
  if (o.yn !== null) dots.push({ x: o.Q, y: o.yn, color: C.navy, r: 6, label: 'yn' })
  chart(ctx, 0, 0, w, h, {
    x: [0, qmax],
    y: [0, ymax],
    xlabel: t('debit Q (m³/s)', 'discharge Q (m³/s)'),
    ylabel: t('kedalaman y (m)', 'depth y (m)'),
    series: [
      { pts: man, color: C.navy, label: t('Manning (aliran seragam)', 'Manning (uniform flow)'), width: 2.2 },
      { pts: crit, color: C.orange, label: t('Q kritis (Fr = 1)', 'Critical Q (Fr = 1)'), width: 1.8, dash: [5, 4] },
    ],
    vmarks: [{ v: o.Q, color: C.mute }],
    dots,
  })
}

function drawEnergy(ctx: Ctx, w: number, h: number, o: ChartIn) {
  const ymax = fixTop(o.s, Math.max(o.y1, o.yc * 2.2, o.y2 * 1.2) * 1.15)
  const pts: [number, number][] = []
  for (let i = 1; i <= 160; i++) {
    const y = (ymax * i) / 160
    pts.push([specificEnergy(o.s, y, o.Q), y])
  }
  const emax = Math.max(o.E1, ymax) * 1.1
  const diag: [number, number][] = [[0, 0], [emax, emax]]
  const dots: Dot[] = [
    { x: o.E1, y: o.y1, color: C.navy, r: 6, label: '1' },
    { x: o.E2, y: o.y2, color: C.orange, r: 6, label: '2' },
    { x: o.Emin, y: o.yc, color: C.green, r: 5, label: t('kritis', 'critical') },
  ]
  chart(ctx, 0, 0, w, h, {
    x: [0, emax],
    y: [0, ymax],
    xlabel: t('energi spesifik E (m)', 'specific energy E (m)'),
    ylabel: t('kedalaman y (m)', 'depth y (m)'),
    series: [
      { pts, color: C.navy, label: t('E(y) pada Q tetap', 'E(y) at constant Q'), width: 2.2 },
      { pts: diag, color: C.mute, label: 'y = E', width: 1, dash: [3, 4] },
    ],
    vmarks: [{ v: o.Emin, color: C.green, label: t(`Emin = ${o.Emin.toFixed(2).replace('.', ',')}`, `Emin = ${o.Emin.toFixed(2)}`) }],
    hmarks: [{ v: o.yc, color: C.orange }],
    dots,
  })
}

function drawMomentum(ctx: Ctx, w: number, h: number, o: ChartIn) {
  const j = o.jump
  const ymax = fixTop(o.s, Math.max(j?.y2 ?? 0, o.yc * 2, o.ygate) * 1.2)
  const pts: [number, number][] = []
  for (let i = 1; i <= 160; i++) {
    const y = (ymax * i) / 160
    pts.push([momentum(o.s, y, o.Q), y])
  }
  const Mmax = Math.max(...pts.map((p) => p[0])) * 1.02
  const Mmin = Math.min(...pts.map((p) => p[0]))
  const M1 = momentum(o.s, o.ygate, o.Q)
  const dots: Dot[] = [{ x: M1, y: o.ygate, color: C.navy, r: 6, label: 'y₁' }]
  if (j) dots.push({ x: M1, y: j.y2, color: C.orange, r: 6, label: 'y₂' })
  chart(ctx, 0, 0, w, h, {
    x: [Math.max(0, Mmin * 0.9), Math.min(Mmax, Math.max(M1, Mmin) * 2.2)],
    y: [0, ymax],
    xlabel: t('gaya spesifik M = Q²/gA + A·ȳ (m³)', 'specific force M = Q²/gA + A·ȳ (m³)'),
    ylabel: t('kedalaman y (m)', 'depth y (m)'),
    series: [{ pts, color: C.navy, label: t('M(y) pada Q tetap', 'M(y) at constant Q'), width: 2.2 }],
    vmarks: [{ v: M1, color: C.red, label: 'M₁ = M₂' }],
    hmarks: [{ v: o.yc, color: C.orange }],
    dots,
  })
}

