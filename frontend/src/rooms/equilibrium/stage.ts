// Panggung Room Equilibrium.
import { fmt } from '../../lab/chart'
import { arrow } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import { t as tr } from '../../i18n'
import { atwood, balanceF, fx, fy, leverMoment, leverReaction, resultant, takal, type Force, type Lever } from './equilibrium'
import type { Params, Sys, Tab } from './model'

type Ctx = CanvasRenderingContext2D
export const COLS = ['#0f5257', '#0d304b', '#ed8d3b']
export const forcesOf = (p: Params): Force[] => [
  { F: p.f1, ang: p.a1, x: p.x1, y: 0 },
  { F: p.f2, ang: p.a2, x: p.x2, y: 0 },
  { F: p.f3, ang: p.a3, x: p.x3, y: 0 },
]
export const leverOf = (p: Params, F = p.F): Lever => ({ L: 10, xf: p.xf, loads: [{ W: p.w1, x: p.p1 }, { W: p.w2, x: p.p2 }], wb: p.wb, xe: p.xe, F })
/** Langkah jarak (m) penuh mesin Atwood dan tinggi angkat takal pada animasi. */
export const STROKE = 2.5

export interface StageIn { tab: Tab; sys: Sys; p: Params; t: number }

function text(ctx: Ctx, s: string, x: number, y: number, o: { color?: string; align?: CanvasTextAlign; bold?: boolean } = {}) {
  ctx.font = o.bold ? FONT_B : FONT
  ctx.fillStyle = o.color ?? C.ink
  ctx.textAlign = o.align ?? 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(s, x, y)
}

export function drawStage(ctx: Ctx, w: number, h: number, i: StageIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  if (i.tab === 'resultan') resultan(ctx, w, h, i.p)
  else if (i.tab === 'tuas') tuas(ctx, w, h, i.p)
  else if (i.sys === 'atwood') atwoodStage(ctx, w, h, i)
  else takalStage(ctx, w, h, i)
}

function resultan(ctx: Ctx, w: number, h: number, p: Params) {
  const fs = forcesOf(p)
  const r = resultant(fs, 0, 0)
  const wide = w >= 640
  const areaW = wide ? w * 0.58 : w
  const sx = (areaW - 90) / 10
  const X = (x: number) => 45 + x * sx
  const by = wide ? h * 0.5 : h * 0.3
  const k = 120 / Math.max(1, ...fs.map((f) => f.F), r.R)
  // batang
  ctx.fillStyle = '#dcd8cb'
  ctx.fillRect(X(0), by - 7, 10 * sx, 14)
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 1.2
  ctx.strokeRect(X(0), by - 7, 10 * sx, 14)
  for (let x = 0; x <= 10; x += 1) text(ctx, `${x}`, X(x), by + 22, { align: 'center', color: C.mute })
  const vec = (f: Force, x: number, col: string, wd = 2.6, dash = false) => {
    ctx.setLineDash(dash ? [6, 4] : [])
    arrow(ctx, X(x), by, X(x) + fx(f) * k, by - fy(f) * k, col, wd)
    ctx.setLineDash([])
  }
  fs.forEach((f, j) => {
    if (f.F < 0.5) return
    vec(f, f.x, COLS[j])
    ctx.fillStyle = COLS[j]
    ctx.beginPath()
    ctx.arc(X(f.x), by, 3.5, 0, Math.PI * 2)
    ctx.fill()
    text(ctx, `F${j + 1} = ${fmt(f.F, 0)} kN ∠${fmt(f.ang, 0)}°`, X(f.x) + fx(f) * k + (fx(f) >= 0 ? 6 : -6), by - fy(f) * k + (fy(f) > 0 ? -10 : 10), { color: COLS[j], bold: true, align: fx(f) >= 0 ? 'left' : 'right' })
  })
  if (r.R > 0.5) {
    const xr = r.xr ?? 5
    if (r.xr !== null) {
      vec({ F: r.R, ang: r.theta, x: xr, y: 0 }, xr, C.red, 3.6)
      vec({ F: r.R, ang: r.theta + 180, x: xr, y: 0 }, xr, '#2f9e6b', 2, true)
      text(ctx, tr(`R = ${fmt(r.R, 1)} kN ∠${fmt(r.theta, 1)}°  di x = ${fmt(xr, 2)} m`, `R = ${fmt(r.R, 1)} kN ∠${fmt(r.theta, 1)}°  at x = ${fmt(xr, 2)} m`), 14, 36, { color: C.red, bold: true })
    }
  } else text(ctx, 'R ≈ 0', X(5), by + 44, { align: 'center', color: C.red, bold: true })
  text(ctx, tr('merah = resultan · hijau putus-putus = gaya penyeimbang (−R pada garis kerja yang sama)', 'red = resultant · green dashed = balancing force (−R on the same line of action)'), 14, 16, { color: C.mute })
  // poligon gaya
  const pts: [number, number][] = [[0, 0]]
  fs.forEach((f) => pts.push([pts[pts.length - 1][0] + fx(f), pts[pts.length - 1][1] + fy(f)]))
  const xs = pts.map((q) => q[0])
  const ys = pts.map((q) => q[1])
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const bx = wide ? w * 0.6 : 20
  const bw = wide ? w * 0.37 : w - 40
  const byy = wide ? 50 : h * 0.42
  const bh = wide ? h - 110 : h * 0.55 - 40
  const sc = Math.min(bw / Math.max(1, x1 - x0), bh / Math.max(1, y1 - y0)) * 0.85
  const P = (q: [number, number]): [number, number] => [bx + bw / 2 + (q[0] - (x0 + x1) / 2) * sc, byy + bh / 2 - (q[1] - (y0 + y1) / 2) * sc]
  ctx.strokeStyle = C.line
  ctx.lineWidth = 1
  ctx.strokeRect(bx, byy, bw, bh)
  text(ctx, tr('poligon gaya (ujung ke pangkal)', 'force polygon (head to tail)'), bx + bw / 2, byy - 12, { align: 'center', bold: true })
  fs.forEach((f, j) => {
    if (f.F < 0.5) return
    const a = P(pts[j]), b = P(pts[j + 1])
    arrow(ctx, a[0], a[1], b[0], b[1], COLS[j], 2.4)
    text(ctx, `F${j + 1}`, (a[0] + b[0]) / 2 + 8, (a[1] + b[1]) / 2 - 8, { color: COLS[j], bold: true })
  })
  if (r.R > 0.5) {
    const a = P(pts[0]), b = P(pts[3])
    arrow(ctx, a[0], a[1], b[0], b[1], C.red, 3)
    text(ctx, 'R', (a[0] + b[0]) / 2 - 10, (a[1] + b[1]) / 2 + 10, { color: C.red, bold: true })
  }
}

function tuas(ctx: Ctx, w: number, h: number, p: Params) {
  const P = leverOf(p)
  const M = leverMoment(P)
  const sc = Math.min((w - 90) / 10, 70)
  const px = w / 2 + (p.xf - 5) * sc
  const py = h * 0.5
  const sum = P.loads.reduce((s, l) => s + l.W, 0) + P.wb + P.F
  const th = (12 * Math.tanh(M / Math.max(1, 0.15 * sum * 10))) * (Math.PI / 180)
  const pt = (x: number): [number, number] => [px + (x - p.xf) * sc * Math.cos(th), py + (x - p.xf) * sc * Math.sin(th)]
  // tumpuan
  ctx.fillStyle = C.steel
  ctx.beginPath()
  ctx.moveTo(px, py + 8)
  ctx.lineTo(px - 24, py + 70)
  ctx.lineTo(px + 24, py + 70)
  ctx.closePath()
  ctx.fill()
  ctx.fillRect(px - 60, py + 70, 120, 6)
  // batang
  ctx.save()
  ctx.translate(px, py)
  ctx.rotate(th)
  ctx.fillStyle = '#cfc9b6'
  ctx.fillRect(-p.xf * sc, -7, 10 * sc, 14)
  ctx.strokeStyle = C.steel
  ctx.strokeRect(-p.xf * sc, -7, 10 * sc, 14)
  ctx.restore()
  const kW = 90 / Math.max(10, ...P.loads.map((l) => l.W), p.F, P.wb)
  const down = (x: number, W: number, col: string, label: string) => {
    if (W < 0.5) return
    const [a, b] = pt(x)
    arrow(ctx, a, b - 8 - W * kW, a, b - 8, col, 3)
    ctx.fillStyle = col
    ctx.beginPath()
    ctx.arc(a, b, 3.5, 0, Math.PI * 2)
    ctx.fill()
    text(ctx, label, a, b - 8 - W * kW - 10, { align: 'center', color: col, bold: true })
  }
  down(p.p1, p.w1, COLS[1], `W1 ${fmt(p.w1, 0)}`)
  down(p.p2, p.w2, COLS[1], `W2 ${fmt(p.w2, 0)}`)
  down(5, p.wb, C.steel, tr(`berat ${fmt(p.wb, 0)}`, `weight ${fmt(p.wb, 0)}`))
  down(p.xe, p.F, '#2f9e6b', `F ${fmt(p.F, 0)}`)
  // reaksi
  const R = leverReaction(P)
  arrow(ctx, px, py + 100, px, py + 80, C.red, 3)
  text(ctx, `R = ${fmt(R, 1)} kN`, px + 10, py + 100, { color: C.red, bold: true })
  // lengan dan momen
  const arm = (x: number, W: number, row: number, label: string, col: string) => {
    if (W < 0.5 || Math.abs(x - p.xf) < 0.01) return
    const y = py + 120 + row * 18
    ctx.strokeStyle = col
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(px, y)
    ctx.lineTo(px + (x - p.xf) * sc, y)
    ctx.stroke()
    text(ctx, `${label}: ${fmt(W, 0)} × ${fmt(Math.abs(x - p.xf), 2)} = ${fmt(W * (x - p.xf), 1)} kN·m`, Math.max(14, Math.min(px, px + (x - p.xf) * sc)), y + 9, { color: col, bold: true })
  }
  arm(p.p1, p.w1, 0, 'W1', COLS[1])
  arm(p.p2, p.w2, 1, 'W2', COLS[1])
  arm(5, p.wb, 2, tr('berat', 'weight'), C.steel)
  arm(p.xe, p.F, 3, 'F', '#2f9e6b')
  const ok = Math.abs(M) < 0.5
  const need = balanceF(leverOf(p, 0))
  text(ctx, ok ? tr('SEIMBANG (ΣM = 0)', 'BALANCED (ΣM = 0)') : tr(`ΣM tumpuan = ${fmt(M, 1)} kN·m → ${M > 0 ? 'berputar searah jarum jam' : 'berputar berlawanan jarum jam'}`, `ΣM about fulcrum = ${fmt(M, 1)} kN·m → ${M > 0 ? 'rotates clockwise' : 'rotates counterclockwise'}`), 14, 18, { color: ok ? '#2f9e6b' : C.red, bold: true })
  text(ctx, need === null ? tr('usaha di tumpuan: tak ada lengan', 'effort at the fulcrum: no arm') : tr(`F seimbang di x = ${fmt(p.xe, 1)} m: ${fmt(need, 2)} kN${need < 0 ? ' (ke atas)' : ''}`, `Balancing F at x = ${fmt(p.xe, 1)} m: ${fmt(need, 2)} kN${need < 0 ? ' (upward)' : ''}`), 14, 38, { color: C.mute })
}

function atwoodStage(ctx: Ctx, w: number, h: number, { p, t }: StageIn) {
  const o = atwood(p.m1, p.m2, p.mp)
  const cx = w / 2
  const r = 36
  const cy = 90
  const pxm = 100
  const d = Math.min(STROKE, 0.5 * Math.abs(o.a) * t * t) * Math.sign(o.a)
  const y0 = 270
  ctx.fillStyle = '#eceae1'
  ctx.fillRect(cx - 70, 30, 140, 12)
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(cx, 42)
  ctx.lineTo(cx, cy)
  ctx.stroke()
  ctx.fillStyle = '#d7d3c2'
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  const ang = (d * pxm) / r
  ctx.beginPath()
  ctx.moveTo(cx, cy)
  ctx.lineTo(cx + Math.cos(ang) * r * 0.85, cy + Math.sin(ang) * r * 0.85)
  ctx.stroke()
  const block = (m: number, x: number, y: number, col: string, label: string, T: number) => {
    const s = 26 + 9 * Math.sqrt(m)
    ctx.strokeStyle = C.steel
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(x, cy)
    ctx.lineTo(x, y)
    ctx.stroke()
    ctx.fillStyle = col
    ctx.fillRect(x - s / 2, y, s, s)
    text(ctx, `${fmt(m, 1)} kg`, x, y + s / 2, { align: 'center', color: '#fff', bold: true })
    arrow(ctx, x + s / 2 + 14, y + s / 2, x + s / 2 + 14, y + s / 2 + m * G9 * 1.1, C.red, 2.4)
    text(ctx, `${label}  W = ${fmt(m * 9.81, 1)} N`, x + s / 2 + 22, y + s / 2 + 14, { color: C.red })
    arrow(ctx, x - s / 2 - 14, y + s / 2, x - s / 2 - 14, y + s / 2 - (T / 9.81) * G9 * 1.1, C.navy, 2.4)
    text(ctx, `T = ${fmt(T, 1)} N`, x - s / 2 - 22, y + s / 2 - 8, { color: C.navy, align: 'right' })
  }
  block(p.m1, cx - r, y0 + d * pxm, COLS[0], 'm1', o.T1)
  block(p.m2, cx + r, y0 - d * pxm, COLS[1], 'm2', o.T2)
  text(ctx, `a = ${fmt(Math.abs(o.a), 3)} m/s² ${Math.abs(o.a) < 1e-9 ? tr('(diam)', '(at rest)') : o.a > 0 ? tr('(m1 turun)', '(m1 down)') : tr('(m2 turun)', '(m2 down)')}   ·   t = ${fmt(t, 2)} s   ·   v = ${fmt(Math.abs(o.a) * Math.min(t, Math.sqrt((2 * STROKE) / Math.max(1e-9, Math.abs(o.a)))), 2)} m/s`, 14, 16, { color: C.ink, bold: true })
  text(ctx, tr(`gaya pada penumpu katrol = ${fmt(o.support, 1)} N (T1 + T2${p.mp > 0 ? ' + berat katrol' : ''})`, `force on pulley support = ${fmt(o.support, 1)} N (T1 + T2${p.mp > 0 ? ' + pulley weight' : ''})`), 14, h - 18, { color: C.mute })
}
const G9 = 0.45 // skala panjang panah gaya (px per N/9,81 → kg)

function takalStage(ctx: Ctx, w: number, h: number, { p, t }: StageIn) {
  const o = takal(p.n, p.W, p.eta)
  const hh = Math.min(STROKE, 0.5 * t)
  const cx = w * 0.42
  const topY = 60
  const base = h - 110
  const pxm = 90
  const blockY = base - hh * pxm
  const span = 28 + 20 * p.n
  ctx.fillStyle = '#eceae1'
  ctx.fillRect(cx - span / 2 - 24, 30, span + 48, 14)
  ctx.fillStyle = '#c5c0ac'
  ctx.fillRect(cx - span / 2 - 12, topY - 12, span + 24, 24)
  ctx.strokeStyle = C.steel
  ctx.strokeRect(cx - span / 2 - 12, topY - 12, span + 24, 24)
  ctx.fillStyle = '#c5c0ac'
  ctx.fillRect(cx - span / 2 - 12, blockY - 24, span + 24, 24)
  ctx.strokeRect(cx - span / 2 - 12, blockY - 24, span + 24, 24)
  ctx.lineWidth = 2
  ctx.strokeStyle = COLS[1]
  for (let j = 0; j < p.n; j++) {
    const x = cx - span / 2 + (span * (j + 0.5)) / p.n
    ctx.beginPath()
    ctx.moveTo(x, topY + 12)
    ctx.lineTo(x, blockY - 24)
    ctx.stroke()
  }
  const lx = cx + span / 2 + 12
  ctx.beginPath()
  ctx.moveTo(lx, topY)
  ctx.lineTo(lx + 40, topY)
  ctx.lineTo(lx + 40, topY + 30 + o.pull(hh) * 12)
  ctx.stroke()
  arrow(ctx, lx + 40, topY + 40 + o.pull(hh) * 12, lx + 40, topY + 90 + o.pull(hh) * 12, '#2f9e6b', 3)
  text(ctx, `F = ${fmt(o.F, 1)} kN`, lx + 50, topY + 70 + o.pull(hh) * 12, { color: '#2f9e6b', bold: true })
  ctx.fillStyle = COLS[0]
  const s = 40 + p.W / 12
  ctx.strokeStyle = C.steel
  ctx.beginPath()
  ctx.moveTo(cx, blockY)
  ctx.lineTo(cx, blockY + 14)
  ctx.stroke()
  ctx.fillRect(cx - s / 2, blockY + 14, s, s * 0.7)
  text(ctx, `${fmt(p.W, 0)} kN`, cx, blockY + 14 + s * 0.35, { align: 'center', color: '#fff', bold: true })
  arrow(ctx, cx - s / 2 - 16, blockY + 14 + s * 0.2, cx - s / 2 - 16, blockY + 14 + s * 0.2 + 40, C.red, 2.4)
  text(ctx, 'W', cx - s / 2 - 24, blockY + 14 + s * 0.2 + 50, { align: 'right', color: C.red, bold: true })
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(cx - span / 2 - 40, base + 14 + 50)
  ctx.lineTo(cx + span / 2 + 40, base + 14 + 50)
  ctx.stroke()
  text(ctx, tr(`n = ${p.n} tali penopang · η = ${fmt(p.eta, 2)} → keuntungan mekanik nyata ${fmt(o.ma, 2)} (ideal ${p.n})`, `n = ${p.n} supporting ropes · η = ${fmt(p.eta, 2)} → actual mechanical advantage ${fmt(o.ma, 2)} (ideal ${p.n})`), 14, 16, { bold: true })
  text(ctx, tr(`beban naik ${fmt(hh, 2)} m, tali ditarik ${fmt(o.pull(hh), 2)} m · kerja masuk ${fmt(o.work(hh), 1)} kJ vs keluar ${fmt(p.W * hh, 1)} kJ`, `load rises ${fmt(hh, 2)} m, rope pulled ${fmt(o.pull(hh), 2)} m · input work ${fmt(o.work(hh), 1)} kJ vs output ${fmt(p.W * hh, 1)} kJ`), 14, h - 18, { color: C.mute })
}
