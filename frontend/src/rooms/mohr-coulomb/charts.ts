// Grafik Room Mohr–Coulomb: τ–δ (geser langsung), q–ε dan u–ε / lintasan tegangan (triaksial).
import { chart, type Dot, type Series } from '../../lab/chart'
import { C } from '../../lab/theme'
import type { Drain, Tab } from './model'
import { endOf, measure, type Spec } from './run'
import { dsPeak, type Params } from './soil'
import { t } from '../../i18n'

type Ctx = CanvasRenderingContext2D

/** Warna benda uji (indeks k). */
export const COLS = ['#566449', '#0d304b', '#ed8d3b', '#b5452f', '#5b8fb0']

export interface ChartIn {
  p: Params
  tab: Tab
  drain: Drain
  specs: Spec[]
  active: number
}

const sym = (tab: Tab) => (tab === 'geser' ? 'σn' : 'σ3')

function seriesOf(i: ChartIn, pick: (s: Spec) => [number, number][]): Series[] {
  return i.specs.filter((s) => s.data.length > 1).map((s) => ({ pts: pick(s), color: COLS[s.k], label: `${sym(i.tab)} = ${s.s}`, width: s.k === i.active ? 2.5 : 2 }))
}

export function drawChart(ctx: Ctx, w: number, h: number, i: ChartIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  const { p, tab, specs } = i
  const xmax = Math.max(...specs.map((s) => endOf(p, tab, s.s)))
  if (tab === 'geser') {
    const ymax = dsPeak(p, specs[specs.length - 1].s) * 1.18 + 5
    const dots: Dot[] = []
    for (const s of specs) {
      const m = s.done ? measure(s) : null
      if (m) dots.push({ x: m.xPeak, y: m.peak, color: C.red, r: 4 })
    }
    const act = specs[i.active]
    if (act) dots.push({ x: act.pos, y: act.data[act.data.length - 1][1], color: COLS[act.k], r: 5 })
    chart(ctx, 0, 0, w, h, { x: [0, xmax], y: [0, ymax], xlabel: t('perpindahan geser δ (mm)', 'shear displacement δ (mm)'), ylabel: t('tegangan geser τ (kPa)', 'shear stress τ (kPa)'), series: seriesOf(i, (s) => s.data), dots })
    return
  }
  const cu = i.drain === 'cu'
  const split = w > 560
  const wl = split ? w * 0.5 : w
  const qmax = Math.max(1, ...specs.map((s) => Math.max(...s.data.map((q) => q[1])))) * 1.15
  const act = specs[i.active]
  const dots: Dot[] = []
  for (const s of specs) {
    const m = s.done ? measure(s) : null
    if (m) dots.push({ x: m.xPeak, y: m.peak, color: C.red, r: 4 })
  }
  if (act) dots.push({ x: act.pos, y: act.data[act.data.length - 1][1], color: COLS[act.k], r: 5 })
  chart(ctx, 0, 0, wl, h, { x: [0, xmax], y: [0, Math.max(qmax, p.c)], xlabel: t('regangan aksial ε (%)', 'axial strain ε (%)'), ylabel: t('tegangan deviator q = σ1 − σ3 (kPa)', 'deviator stress q = σ1 − σ3 (kPa)'), series: seriesOf(i, (s) => s.data), dots })
  if (!split) return
  if (cu) {
    const us = specs.flatMap((s) => s.data2.map((q) => q[1]))
    const lo = Math.min(0, ...us) * 1.2
    const hi = Math.max(1, ...us) * 1.15
    chart(ctx, wl, 0, w - wl, h, {
      x: [0, xmax],
      y: [lo, hi],
      xlabel: t('regangan aksial ε (%)', 'axial strain ε (%)'),
      ylabel: t('tekanan pori berlebih u (kPa)', 'excess pore pressure u (kPa)'),
      series: seriesOf(i, (s) => s.data2),
      hmarks: [{ v: 0, color: C.mute }],
    })
  } else {
    // lintasan tegangan s′ = (σ1′ + σ3′)/2, t = q/2 dengan garis Kf teori
    const path = (s: Spec): [number, number][] => s.data.map((q, j) => [s.s + q[1] / 2 - s.data2[j][1], q[1] / 2])
    const pmax = Math.max(...specs.map((s) => s.s + (s.data.length > 1 ? Math.max(...s.data.map((q) => q[1])) : 0) / 2), 1) * 1.1
    const sinp = Math.sin((p.phi * Math.PI) / 180)
    const a = p.c * Math.cos((p.phi * Math.PI) / 180)
    const kf: Series = { pts: [[0, a], [pmax, a + pmax * sinp]], color: C.green, width: 1.5, dash: [5, 4], label: t('Kf teori', 'Kf theory') }
    chart(ctx, wl, 0, w - wl, h, {
      x: [0, pmax],
      y: [0, Math.max(qmax / 2, a + pmax * sinp * 0.7)],
      xlabel: 's′ = (σ1′ + σ3′)/2 (kPa)',
      ylabel: 't = (σ1′ − σ3′)/2 (kPa)',
      series: [kf, ...seriesOf(i, path).map((s) => ({ ...s, label: undefined }))],
    })
  }
}
