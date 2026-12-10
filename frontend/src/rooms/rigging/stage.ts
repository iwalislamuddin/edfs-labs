// Panggung Room Rigging.
import { fmt } from '../../lab/chart'
import { arrow } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import { t as tr } from '../../i18n'
import { bridleOf, inertia, legPoints, legsOf, spreaderOf, type Params, type Tab } from './model'
import { bridle, E_STEEL, euler, RAD, solveLegs, spreader, type V3 } from './rigging'

type Ctx = CanvasRenderingContext2D
export const LEG = ['#0f5257', '#0d304b', '#ed8d3b', '#661465']
const OK = '#2f9e6b'
const BODY = '#dcd8cb'
const BODY_TOP = '#eceae1'

/** beta = kemiringan yang digambar (°), mengayun menuju nilai setimbang. */
export interface StageIn { tab: Tab; p: Params; beta: number }

function text(ctx: Ctx, s: string, x: number, y: number, o: { color?: string; align?: CanvasTextAlign; bold?: boolean } = {}) {
  ctx.font = o.bold ? FONT_B : FONT
  ctx.fillStyle = o.color ?? C.ink
  ctx.textAlign = o.align ?? 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(s, x, y)
}
function line(ctx: Ctx, x1: number, y1: number, x2: number, y2: number, col: string, wd = 2, dash: number[] = []) {
  ctx.save()
  ctx.setLineDash(dash)
  ctx.strokeStyle = col
  ctx.lineWidth = wd
  ctx.beginPath()
  ctx.moveTo(x1, y1)
  ctx.lineTo(x2, y2)
  ctx.stroke()
  ctx.restore()
}
function poly(ctx: Ctx, pts: [number, number][], fill: string, stroke = C.steel) {
  ctx.beginPath()
  pts.forEach((q, j) => (j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])))
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1.2
  ctx.stroke()
}
/** Blok kait crane: tali dari atas, blok, dan mata kait di (x, y). */
function hook(ctx: Ctx, x: number, y: number) {
  line(ctx, x, 0, x, y - 34, C.steel, 2)
  ctx.fillStyle = C.orange
  ctx.fillRect(x - 13, y - 34, 26, 20)
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 1.2
  ctx.strokeRect(x - 13, y - 34, 26, 20)
  line(ctx, x, y - 14, x, y, C.steel, 3)
  ctx.fillStyle = C.ink
  ctx.beginPath()
  ctx.arc(x, y, 4, 0, Math.PI * 2)
  ctx.fill()
}
/** Simbol titik berat (lingkaran berkuadran). */
function cog(ctx: Ctx, x: number, y: number, r = 8) {
  ctx.fillStyle = '#fff'
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = C.ink
  for (const a of [0, Math.PI]) {
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.arc(x, y, r, a, a + Math.PI / 2)
    ctx.closePath()
    ctx.fill()
  }
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.stroke()
}
const slingCol = (T: number, wll: number, base: string) => (T > wll * 1.0001 ? C.red : base)
const util = (T: number, wll: number) => `${fmt((100 * T) / wll, 0)}%`

export function drawStage(ctx: Ctx, w: number, h: number, i: StageIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  if (i.tab === 'dua') dua(ctx, w, h, i)
  else if (i.tab === 'banyak') banyak(ctx, w, h, i.p)
  else spreaderStage(ctx, w, h, i.p)
}

// ---------- Sling dua kaki ----------
function dua(ctx: Ctx, w: number, h: number, { p, beta }: StageIn) {
  const o = bridle(bridleOf(p))
  if (o.state === 'geom') {
    text(ctx, tr('Sling tidak bisa terpasang: perlu L1 + L2 > a dan |L1 − L2| < a.', 'The slings cannot be rigged: need L1 + L2 > a and |L1 − L2| < a.'), w / 2, h / 2, { align: 'center', color: C.red, bold: true })
    return
  }
  const D = Math.max(0.6, 2 * p.hg)
  const over = 0.45
  const top = 96
  const s = Math.min((h - top - 70) / (o.yh + D + 0.9), (w - 70) / (p.a + 2 * over + 2.4), 95)
  const hx = w / 2, hy = top
  const c = Math.cos(-beta * RAD), sn = Math.sin(-beta * RAD)
  const P = (x: number, y: number): [number, number] => {
    const dx = x - o.xh, dy = y - o.yh
    return [hx + s * (dx * c - dy * sn), hy - s * (dx * sn + dy * c)]
  }
  const A = P(-p.a / 2, 0), B = P(p.a / 2, 0), G = P(p.e, -p.hg)
  // garis vertikal hook → titik berat
  line(ctx, hx, hy, hx, h - 24, C.mute, 1, [5, 4])
  // beban
  poly(ctx, [P(-p.a / 2 - over, 0), P(p.a / 2 + over, 0), P(p.a / 2 + over, -D), P(-p.a / 2 - over, -D)], BODY)
  // sling
  const slack = o.state === 'kendur'
  const legs: [[number, number], number, number, number][] = [[A, o.T1, o.th1, 0], [B, o.T2, o.th2, 1]]
  for (const [pt, T, th, j] of legs) {
    const bad = T < 0
    line(ctx, hx, hy, pt[0], pt[1], bad ? C.mute : slingCol(T, p.wll, LEG[j]), 3.2, bad ? [6, 5] : [])
    ctx.fillStyle = C.ink
    ctx.beginPath()
    ctx.arc(pt[0], pt[1], 4.5, 0, Math.PI * 2)
    ctx.fill()
    const mx = (hx + pt[0]) / 2, my = (hy + pt[1]) / 2
    const side = j === 0 ? -1 : 1
    const al: CanvasTextAlign = j === 0 ? 'right' : 'left'
    const col = bad ? C.mute : slingCol(T, p.wll, LEG[j])
    text(ctx, bad ? tr(`sling ${j + 1} kendur`, `sling ${j + 1} slack`) : `T${j + 1} = ${fmt(T, 1)} kN (${util(T, p.wll)})`, mx + side * 12, my - 8, { color: col, bold: true, align: al })
    if (!bad) text(ctx, `α${j + 1} = ${fmt(90 - th, 1)}°`, mx + side * 12, my + 8, { color: col, align: al })
  }
  hook(ctx, hx, hy)
  // berat
  cog(ctx, G[0], G[1])
  arrow(ctx, G[0], G[1] + 10, G[0], G[1] + 10 + 54, C.red, 3)
  text(ctx, `W = ${fmt(p.W, 0)} kN`, G[0] + 10, G[1] + 46, { color: C.red, bold: true })
  // gaya tekan pada beban
  if (!slack && o.H > 0.05) {
    const m = P(0, -0.22)
    text(ctx, tr(`→ tekan ${fmt(o.H, 1)} kN ←`, `→ compression ${fmt(o.H, 1)} kN ←`), m[0], m[1], { align: 'center', color: C.navy })
  }
  const amin = 90 - Math.max(o.th1, o.th2)
  text(ctx, slack
    ? tr('Titik berat di luar jangkauan kedua sling: satu sling kendur, beban berputar tak terkendali.', 'The centre of gravity is outside the reach of both slings: one sling goes slack and the load rotates out of control.')
    : tr(`Beban miring β = ${fmt(Math.abs(o.beta), 1)}°${Math.abs(o.beta) < 0.05 ? ' (datar)' : o.beta > 0 ? ' (sisi kanan turun)' : ' (sisi kiri turun)'} · hook selalu tepat di atas titik berat`, `Load tilt β = ${fmt(Math.abs(o.beta), 1)}°${Math.abs(o.beta) < 0.05 ? ' (level)' : o.beta > 0 ? ' (right side down)' : ' (left side down)'} · the hook always sits directly above the centre of gravity`),
  14, 16, { bold: true, color: slack ? C.red : C.ink })
  if (!slack)
    text(ctx, amin < 30
      ? tr(`α terkecil ${fmt(amin, 1)}° < 30°: tidak diizinkan, gaya sling melonjak`, `smallest α ${fmt(amin, 1)}° < 30°: not permitted, sling force soars`)
      : amin < 45
        ? tr(`α terkecil ${fmt(amin, 1)}°: di bawah 45°, hindari bila bisa`, `smallest α ${fmt(amin, 1)}°: below 45°, avoid if possible`)
        : tr(`α terkecil ${fmt(amin, 1)}°: baik (≥ 45°; ideal 60°)`, `smallest α ${fmt(amin, 1)}°: good (≥ 45°; 60° ideal)`),
    14, 36, { color: amin < 30 ? C.red : amin < 45 ? C.orange : OK })
}

// ---------- Sling banyak kaki ----------
function banyak(ctx: Ctx, w: number, h: number, p: Params) {
  const pts = legPoints(p)
  const o = solveLegs(legsOf(p))
  const wide = w >= 680
  const areaW = wide ? w * 0.6 : w
  const depth = 0.8
  const top = 96
  const kx = 0.866, ky = 0.3
  const s = Math.min((areaW - 90) / ((p.lx + p.ly) * kx), (h - top - 60) / (p.h + (p.lx + p.ly) * ky + depth), 90)
  const ox = areaW / 2 - s * (p.ex - p.ey) * kx
  const oy = top + s * p.h - s * (p.ex + p.ey) * ky
  const X = (v: V3): [number, number] => [ox + s * (v[0] - v[1]) * kx, oy + s * (v[0] + v[1]) * ky - s * v[2]]
  const hx = p.lx / 2, hy = p.ly / 2
  // kotak beban: sisi depan lalu atas
  poly(ctx, [X([-hx, hy, 0]), X([hx, hy, 0]), X([hx, hy, -depth]), X([-hx, hy, -depth])], BODY)
  poly(ctx, [X([hx, -hy, 0]), X([hx, hy, 0]), X([hx, hy, -depth]), X([hx, -hy, -depth])], '#cfc9b6')
  poly(ctx, [X([-hx, -hy, 0]), X([hx, -hy, 0]), X([hx, hy, 0]), X([-hx, hy, 0])], BODY_TOP)
  const H = X([p.ex, p.ey, p.h])
  const G = X([p.ex, p.ey, 0])
  line(ctx, H[0], H[1], G[0], G[1], C.mute, 1, [5, 4])
  cog(ctx, G[0], G[1], 7)
  pts.forEach((pt, j) => {
    const q = X(pt)
    const sl = o.slack[j]
    const col = sl ? C.mute : slingCol(o.T[j], p.wll, LEG[j])
    line(ctx, H[0], H[1], q[0], q[1], col, sl ? 1.6 : 3, sl ? [6, 5] : [])
    ctx.fillStyle = LEG[j]
    ctx.beginPath()
    ctx.arc(q[0], q[1], 9, 0, Math.PI * 2)
    ctx.fill()
    text(ctx, `${j + 1}`, q[0], q[1] + 0.5, { align: 'center', color: '#fff', bold: true })
    const left = q[0] < H[0]
    text(ctx, sl ? tr('kendur', 'slack') : `${fmt(o.T[j], 1)} kN`, q[0] + (left ? -14 : 14), q[1] + 16, { color: col, bold: true, align: left ? 'right' : 'left' })
  })
  hook(ctx, H[0], H[1])
  // tampak atas
  if (wide) {
    const bx = w * 0.63, bw = w * 0.34, by = 86, bh = Math.min(h - by - 60, bw)
    const sp = Math.min((bw - 60) / p.lx, (bh - 60) / p.ly)
    const cx = bx + bw / 2, cy = by + bh / 2
    const Q = (x: number, y: number): [number, number] => [cx + x * sp, cy + y * sp] // +y ke bawah: sisi depan pada gambar miring
    text(ctx, tr('tampak atas', 'plan view'), cx, by - 12, { align: 'center', bold: true })
    ctx.strokeStyle = C.line
    ctx.lineWidth = 1
    ctx.strokeRect(bx, by, bw, bh)
    poly(ctx, [Q(-hx, -hy), Q(hx, -hy), Q(hx, hy), Q(-hx, hy)], BODY_TOP)
    const g = Q(p.ex, p.ey)
    pts.forEach((pt, j) => {
      const q = Q(pt[0], pt[1])
      const sl = o.slack[j]
      line(ctx, g[0], g[1], q[0], q[1], sl ? C.mute : LEG[j], sl ? 1.2 : 1.5 + (4 * o.T[j]) / Math.max(1, ...o.T), sl ? [5, 4] : [])
      ctx.fillStyle = LEG[j]
      ctx.beginPath()
      ctx.arc(q[0], q[1], 9, 0, Math.PI * 2)
      ctx.fill()
      text(ctx, `${j + 1}`, q[0], q[1] + 0.5, { align: 'center', color: '#fff', bold: true })
    })
    cog(ctx, g[0], g[1], 7)
    text(ctx, tr('hook di atas titik berat', 'hook above the centre of gravity'), cx, by + bh + 14, { align: 'center', color: C.mute })
  }
  const carrying = o.slack.filter((x) => !x).length
  const tmax = Math.max(...o.T)
  text(ctx, !o.ok
    ? tr('Tidak seimbang: titik berat di luar daerah titik angkat.', 'No equilibrium: the centre of gravity is outside the lifting-point area.')
    : tr(`${carrying} dari ${p.n} sling memikul beban · T maks = ${fmt(tmax, 1)} kN (${util(tmax, p.wll)} WLL)`, `${carrying} of ${p.n} slings carry the load · max T = ${fmt(tmax, 1)} kN (${util(tmax, p.wll)} of WLL)`),
  14, 16, { bold: true, color: !o.ok || tmax > p.wll ? C.red : C.ink })
  text(ctx, p.n === 3
    ? tr('3 kaki: statis tertentu, selisih panjang sling tidak mengubah gaya', '3 legs: statically determinate, sling length mismatch does not change the forces')
    : tr('4 kaki: statis tak tentu, pembagian gaya bergantung pada panjang dan kekakuan sling', '4 legs: statically indeterminate, the force split depends on sling length and stiffness'),
  14, 36, { color: C.mute })
}

// ---------- Spreader beam ----------
function spreaderStage(ctx: Ctx, w: number, h: number, p: Params) {
  const o = spreader(spreaderOf(p))
  const low = 1.1, D = 1.1, over = 0.5
  const top = 96
  const s = Math.min((h - top - 70) / (p.h3 + low + D + 0.7), (w - 80) / (p.a3 + 2 * over + 2.6), 85)
  const cx = w / 2 - (s * o.xc) / 2
  const hx = cx + s * o.xc, hy = top
  const yb = top + s * p.h3
  const xl = cx - (s * p.a3) / 2, xr = cx + (s * p.a3) / 2
  const yl = yb + s * low
  line(ctx, hx, hy, hx, h - 24, C.mute, 1, [5, 4])
  // beban
  ctx.fillStyle = BODY
  ctx.fillRect(xl - s * over, yl, s * (p.a3 + 2 * over), s * D)
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 1.2
  ctx.strokeRect(xl - s * over, yl, s * (p.a3 + 2 * over), s * D)
  const gx = cx + s * p.e3, gy = yl + (s * D) / 2
  // sling bawah (vertikal)
  const lows: [number, number, number][] = [[xl, o.V1, 0], [xr, o.V2, 1]]
  for (const [x, V, j] of lows) {
    const bad = V < 0
    line(ctx, x, yb, x, yl, bad ? C.mute : slingCol(V, p.wll, LEG[j]), 3, bad ? [6, 5] : [])
    text(ctx, bad ? tr('kendur', 'slack') : `V${j + 1} = ${fmt(V, 1)} kN`, x + (j === 0 ? -10 : 10), (yb + yl) / 2, { color: bad ? C.mute : slingCol(V, p.wll, LEG[j]), bold: true, align: j === 0 ? 'right' : 'left' })
  }
  // sling atas
  const tops: [number, number, number, number][] = [[xl, o.T1, o.al1, 0], [xr, o.T2, o.al2, 1]]
  for (const [x, T, al, j] of tops) {
    const col = slingCol(T, p.wll, LEG[j])
    line(ctx, hx, hy, x, yb, col, 3.2)
    const mx = (hx + x) / 2, my = (hy + yb) / 2
    const side = j === 0 ? -1 : 1
    text(ctx, `T${j + 1} = ${fmt(T, 1)} kN (${util(T, p.wll)})`, mx + side * 12, my - 8, { color: col, bold: true, align: j === 0 ? 'right' : 'left' })
    text(ctx, `α${j + 1} = ${fmt(al, 1)}°`, mx + side * 12, my + 8, { color: col, align: j === 0 ? 'right' : 'left' })
  }
  // balok spreader + panah tekan
  const pcr = euler(E_STEEL, inertia(p), p.a3)
  const sf = pcr / Math.max(1e-9, o.C)
  const bcol = sf < 1 ? C.red : sf < 3 ? C.orange : C.navy
  ctx.fillStyle = bcol
  ctx.fillRect(xl, yb - 6, xr - xl, 12)
  arrow(ctx, xl - 46, yb, xl - 6, yb, bcol, 3)
  arrow(ctx, xr + 46, yb, xr + 6, yb, bcol, 3)
  text(ctx, tr(`gaya tekan balok C = ${fmt(o.C, 1)} kN`, `beam compression C = ${fmt(o.C, 1)} kN`), cx, yb - 18, { align: 'center', color: bcol, bold: true })
  for (const x of [xl, xr]) {
    ctx.fillStyle = C.ink
    ctx.beginPath()
    ctx.arc(x, yb, 4.5, 0, Math.PI * 2)
    ctx.fill()
    ctx.beginPath()
    ctx.arc(x, yl, 4.5, 0, Math.PI * 2)
    ctx.fill()
  }
  hook(ctx, hx, hy)
  cog(ctx, gx, gy)
  arrow(ctx, gx, gy + 10, gx, gy + 10 + 46, C.red, 3)
  text(ctx, `W = ${fmt(p.W, 0)} kN`, gx + 10, gy + 40, { color: C.red, bold: true })
  text(ctx, o.state === 'kendur'
    ? tr('Titik berat di luar titik angkat: satu sling bawah kendur, beban terguling.', 'The centre of gravity is outside the lifting points: one lower sling goes slack and the load tips.')
    : tr(`Sling bawah vertikal: beban tidak tertekan · seluruh gaya tekan ${fmt(o.C, 1)} kN dipikul balok`, `Vertical lower slings: no compression in the load · the whole ${fmt(o.C, 1)} kN compression is taken by the beam`),
  14, 16, { bold: true, color: o.state === 'kendur' ? C.red : C.ink })
  text(ctx, tr(`Tekuk Euler Pcr = ${fmt(pcr, 0)} kN → Pcr / C = ${fmt(sf, 2)}${sf < 1 ? ' : balok menekuk' : sf < 3 ? ' : cadangan tipis' : ''}`, `Euler buckling Pcr = ${fmt(pcr, 0)} kN → Pcr / C = ${fmt(sf, 2)}${sf < 1 ? ' : the beam buckles' : sf < 3 ? ' : thin margin' : ''}`), 14, 36, { color: sf < 1 ? C.red : sf < 3 ? C.orange : OK })
}
