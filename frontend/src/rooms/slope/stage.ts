// Panggung & grafik Room Slope.
import { chart, fmt, type Series } from '../../lab/chart'
import { C, FONT, FONT_B } from '../../lab/theme'
import { analyze, circleOf, crestX, ground, type Result, type Search, type Slope } from './slope'
import type { Params, Tab } from './model'
import { t } from '../../i18n'

type Ctx = CanvasRenderingContext2D
export interface In {
  tab: Tab
  p: Params
  s: Slope
  r: Result
  sr: Search | null
  crit: Result | null
  sweepRu: [number, number, number][] // [ru, Fellenius, Bishop]
  sweepKh: [number, number, number][]
  sweepXc: [number, number][]
}
const SOIL = '#e3d3a1'

function text(ctx: Ctx, s: string, x: number, y: number, o: { color?: string; align?: CanvasTextAlign; bold?: boolean } = {}) {
  ctx.font = o.bold ? FONT_B : FONT
  ctx.fillStyle = o.color ?? C.ink
  ctx.textAlign = o.align ?? 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(s, x, y)
}

export function fsColor(v: number) {
  if (!Number.isFinite(v)) return '#f3f1ea'
  if (v < 1) return '#d9695a'
  if (v < 1.3) return '#ed8d3b'
  if (v < 1.5) return '#e6cf5c'
  if (v < 2) return '#9bbf73'
  return '#566449'
}

export function drawStage(ctx: Ctx, w: number, h: number, i: In) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  const { p, s } = i
  const xcr = crestX(s)
  const xmin = -0.9 * p.H
  const xmax = xcr + 1.3 * p.H
  const ymin = -(p.Df + 0.25 * p.H)
  const ymax = Math.max(p.yc, p.H) * 1.06 + 1
  const sc = Math.min((w - 30) / (xmax - xmin), (h - 40) / (ymax - ymin))
  const ox = (w - (xmax - xmin) * sc) / 2 - xmin * sc
  const oy = 20 + ymax * sc
  const X = (x: number) => ox + x * sc
  const Y = (y: number) => oy - y * sc
  // tanah
  ctx.fillStyle = SOIL
  ctx.beginPath()
  ctx.moveTo(X(xmin), Y(ymin))
  ctx.lineTo(X(xmin), Y(0))
  ctx.lineTo(X(0), Y(0))
  ctx.lineTo(X(xcr), Y(s.H))
  ctx.lineTo(X(xmax), Y(s.H))
  ctx.lineTo(X(xmax), Y(ymin))
  ctx.closePath()
  ctx.fill()
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(X(xmin), Y(0))
  ctx.lineTo(X(0), Y(0))
  ctx.lineTo(X(xcr), Y(s.H))
  ctx.lineTo(X(xmax), Y(s.H))
  ctx.stroke()
  ctx.lineWidth = 1
  const shown = i.tab === 'kritis' && i.crit && i.sr?.best ? { r: i.crit, xc: i.sr.best.xc, yc: i.sr.best.yc, crit: true } : { r: i.r, xc: p.xc, yc: p.yc, crit: false }
  const cir = circleOf(shown.xc, shown.yc, p.Df)
  const rr = shown.r
  if (rr.ok && rr.slices.length) {
    // irisan
    rr.slices.forEach((q, k) => {
      const yb = shown.yc - Math.sqrt(Math.max(0, cir.R ** 2 - (q.x - shown.xc) ** 2))
      const yt = ground(s, q.x)
      ctx.fillStyle = k % 2 ? 'rgba(86,100,73,0.20)' : 'rgba(86,100,73,0.34)'
      ctx.fillRect(X(q.x - q.b / 2), Y(yt), q.b * sc, (yt - yb) * sc)
    })
    // busur
    ctx.strokeStyle = shown.crit ? C.red : C.navy
    ctx.lineWidth = 2.6
    ctx.beginPath()
    for (let k = 0; k <= 80; k++) {
      const x = rr.xa + ((rr.xb - rr.xa) * k) / 80
      const y = shown.yc - Math.sqrt(Math.max(0, cir.R ** 2 - (x - shown.xc) ** 2))
      k ? ctx.lineTo(X(x), Y(y)) : ctx.moveTo(X(x), Y(y))
    }
    ctx.stroke()
    ctx.lineWidth = 1
    // jari-jari ke ujung
    ctx.strokeStyle = 'rgba(13,48,75,0.4)'
    ctx.setLineDash([4, 3])
    ctx.beginPath()
    ctx.moveTo(X(shown.xc), Y(shown.yc))
    ctx.lineTo(X(rr.xa), Y(ground(s, rr.xa)))
    ctx.moveTo(X(shown.xc), Y(shown.yc))
    ctx.lineTo(X(rr.xb), Y(ground(s, rr.xb)))
    ctx.stroke()
    ctx.setLineDash([])
  }
  // pusat
  ctx.fillStyle = shown.crit ? C.red : C.navy
  ctx.beginPath()
  ctx.arc(X(shown.xc), Y(shown.yc), 5, 0, Math.PI * 2)
  ctx.fill()
  text(ctx, shown.crit ? t('pusat kritis', 'critical center') : t('pusat O', 'center O'), X(shown.xc) + 9, Y(shown.yc), { bold: true, color: shown.crit ? C.red : C.navy })
  // label
  text(ctx, `H = ${fmt(p.H, 1)} m · β = ${fmt(p.beta, 0)}°`, X(xcr / 2), Y(s.H / 2) - 18, { color: C.steel, bold: true, align: 'right' })
  if (rr.ok) {
    text(ctx, `${shown.crit ? t('FS kritis', 'Critical FS') : 'FS'} Bishop = ${fmt(rr.fsB, 2)}  ·  Fellenius = ${fmt(rr.fs, 2)}`, 12, 14, { bold: true, color: rr.fsB < 1 ? C.red : C.green })
  } else text(ctx, t('lingkaran tidak memotong lereng — geser pusat atau ubah kedalaman', 'circle does not intersect the slope — move the center or change the depth'), 12, 14, { color: C.red, bold: true })
}

export function drawChart(ctx: Ctx, w: number, h: number, i: In) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  const { p, r } = i
  const split = w > 560
  const wl = split ? w * 0.5 : w
  if (i.tab === 'lingkaran') {
    const drive: [number, number][] = r.slices.map((q) => [q.x, q.drive])
    const res: [number, number][] = r.slices.map((q) => [q.x, q.resist])
    const ymax = Math.max(1, ...drive.map((q) => q[1]), ...res.map((q) => q[1])) * 1.1
    const ymin = Math.min(0, ...drive.map((q) => q[1])) * 1.1
    chart(ctx, 0, 0, wl, h, {
      x: [r.xa || 0, r.xb || 10],
      y: [ymin, ymax],
      xlabel: t('x irisan (m)', 'slice x (m)'),
      ylabel: t('gaya per irisan (kN/m)', 'force per slice (kN/m)'),
      series: [
        { pts: drive, color: C.red, label: t('penggerak W sinα', 'driving W sinα'), width: 2.5 },
        { pts: res, color: C.green, label: t('tahanan geser', 'shear resistance'), width: 2.5 },
      ],
    })
    if (split) {
      chart(ctx, wl, 0, w - wl, h, {
        x: [i.sweepXc[0][0], i.sweepXc[i.sweepXc.length - 1][0]],
        y: [0, Math.max(...i.sweepXc.map((q) => q[1])) * 1.1],
        xlabel: t('posisi pusat xc (m), yc dan Df tetap', 'center position xc (m), yc and Df fixed'),
        ylabel: 'FS Bishop',
        series: [{ pts: i.sweepXc, color: C.navy, width: 2.5 }],
        hmarks: [{ v: 1, color: C.red, label: 'FS = 1' }],
        vmarks: [{ v: p.xc, color: C.mute }],
      })
    }
    return
  }
  if (i.tab === 'kritis') {
    heat(ctx, w, h, i)
    return
  }
  const mk = (a: [number, number, number][], k: 1 | 2): [number, number][] => a.filter((q) => Number.isFinite(q[k])).map((q) => [q[0], q[k]])
  const ser = (a: [number, number, number][]): Series[] => [
    { pts: mk(a, 2), color: C.navy, label: 'Bishop', width: 2.5 },
    { pts: mk(a, 1), color: C.orange, label: 'Fellenius', width: 2, dash: [6, 4] },
  ]
  chart(ctx, 0, 0, wl, h, {
    x: [0, 0.5],
    y: [0, Math.max(1.2, ...mk(i.sweepRu, 2).map((q) => q[1])) * 1.1],
    xlabel: t('rasio tekanan pori ru', 'pore pressure ratio ru'),
    ylabel: 'FS',
    series: ser(i.sweepRu),
    hmarks: [{ v: 1, color: C.red, label: 'FS = 1' }],
    dots: [{ x: p.ru, y: r.fsB, color: C.red, r: 5 }],
  })
  if (split)
    chart(ctx, wl, 0, w - wl, h, {
      x: [0, 0.3],
      y: [0, Math.max(1.2, ...mk(i.sweepKh, 2).map((q) => q[1])) * 1.1],
      xlabel: t('koefisien gempa horizontal kh', 'horizontal seismic coefficient kh'),
      ylabel: 'FS',
      series: ser(i.sweepKh),
      hmarks: [{ v: 1, color: C.red, label: 'FS = 1' }],
      dots: [{ x: p.kh, y: r.fsB, color: C.red, r: 5 }],
    })
}

function heat(ctx: Ctx, w: number, h: number, { p, sr }: In) {
  if (!sr) return
  const L = 54
  const T = 24
  const B = 34
  const R = 150
  const pw = w - L - R
  const ph = h - T - B
  const nx = sr.xs.length
  const ny = sr.ys.length
  const cw = pw / nx
  const ch = ph / ny
  const px = (x: number) => L + ((x - sr.xs[0]) / (sr.xs[nx - 1] - sr.xs[0])) * (pw - cw) + cw / 2
  const py = (y: number) => T + ph - ch / 2 - ((y - sr.ys[0]) / (sr.ys[ny - 1] - sr.ys[0])) * (ph - ch)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      ctx.fillStyle = fsColor(sr.fs[j][i])
      ctx.fillRect(L + i * cw, T + ph - (j + 1) * ch, cw + 0.5, ch + 0.5)
    }
  ctx.strokeStyle = C.mute
  ctx.strokeRect(L, T, pw, ph)
  text(ctx, 'xc (m)', L + pw, T + ph + 22, { align: 'right', color: C.mute })
  text(ctx, 'yc (m)', L + 4, T - 10, { color: C.mute })
  for (let k = 0; k < 5; k++) {
    const x = sr.xs[0] + ((sr.xs[nx - 1] - sr.xs[0]) * k) / 4
    const y = sr.ys[0] + ((sr.ys[ny - 1] - sr.ys[0]) * k) / 4
    text(ctx, fmt(x, 0), px(x), T + ph + 10, { align: 'center', color: C.mute })
    text(ctx, fmt(y, 0), L - 6, py(y), { align: 'right', color: C.mute })
  }
  // pusat saat ini & kritis
  ctx.strokeStyle = C.navy
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(px(p.xc), py(p.yc), 6, 0, Math.PI * 2)
  ctx.stroke()
  if (sr.best) {
    ctx.fillStyle = C.ink
    ctx.beginPath()
    ctx.arc(px(sr.best.xc), py(sr.best.yc), 5, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.lineWidth = 1
  const leg: [string, string][] = [[t('< 1,0', '< 1.0'), fsColor(0.9)], [t('1,0 – 1,3', '1.0 – 1.3'), fsColor(1.1)], [t('1,3 – 1,5', '1.3 – 1.5'), fsColor(1.4)], [t('1,5 – 2,0', '1.5 – 2.0'), fsColor(1.8)], [t('> 2,0', '> 2.0'), fsColor(2.5)], [t('tak valid', 'invalid'), fsColor(NaN)]]
  leg.forEach(([lt, c], k) => {
    ctx.fillStyle = c
    ctx.fillRect(w - R + 14, T + k * 20, 14, 14)
    text(ctx, lt, w - R + 34, T + k * 20 + 7, { color: C.mute })
  })
  text(ctx, t('○ pusat sekarang', '○ current center'), w - R + 14, T + 140, { color: C.navy })
  text(ctx, t('● FS minimum', '● minimum FS'), w - R + 14, T + 160, { color: C.ink })
}

export const sweepXc = (s: Slope, p: Params): [number, number][] => {
  const out: [number, number][] = []
  for (let k = 0; k <= 30; k++) {
    const xc = p.xc - 8 + (k / 30) * 16
    const r = analyze(s, circleOf(xc, p.yc, p.Df), 24)
    if (r.ok && Number.isFinite(r.fsB)) out.push([xc, r.fsB])
  }
  return out.length > 1 ? out : [[p.xc - 1, 1], [p.xc + 1, 1]]
}
