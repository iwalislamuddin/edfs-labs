// Panggung Room Dynamic Lifting.
import { fmt } from '../../lab/chart'
import { arrow, spring } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import { t as tr } from '../../i18n'
import { at, dafBrake, dafDrop, dafLift, dst, pivotAcc, RAD_DEG, type Hist, type Rope, type Scn, type Swing, type SwingHist } from './lift'

type Ctx = CanvasRenderingContext2D
const OK = '#2f9e6b'
const LOAD = '#0d304b'

export type StageIn =
  | { kind: 'hoist'; rope: Rope; scn: Scn; hist: Hist; cap: number; t: number }
  | { kind: 'swing'; sw: Swing; hist: SwingHist; W: number; t: number }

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
function groundLine(ctx: Ctx, x1: number, x2: number, y: number) {
  line(ctx, x1, y, x2, y, C.ink, 2)
  for (let x = x1; x <= x2; x += 14) line(ctx, x, y, x - 7, y + 8, C.mute, 1)
}

/** DAF menurut rumus tanpa redaman untuk skenario ini. */
export function dafFormula(r: Rope, s: Scn): number {
  if (s.kind === 'angkat') return dafLift(s.v, dst(r))
  if (s.kind === 'jatuh') return dafDrop(s.h, dst(r))
  return dafBrake(s.v, s.tb, dst(r), s.dir)
}

export function drawStage(ctx: Ctx, w: number, h: number, i: StageIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  if (i.kind === 'hoist') hoist(ctx, w, h, i)
  else swing(ctx, w, h, i)
}

// ---------- Tali elastis ----------
function hoist(ctx: Ctx, w: number, h: number, { rope, scn, hist, cap, t }: Extract<StageIn, { kind: 'hoist' }>) {
  const k = at(hist, t)
  const x = hist.x[k], e = hist.e[k], T = hist.T[k]
  const d = dst(rope)
  const gaugeW = Math.min(170, w * 0.3)
  const sceneW = w - gaugeW
  const cx = sceneW / 2
  const top = 74
  // rentang gerak beban
  let lo = Infinity, hi = -Infinity
  for (const v of hist.x) { if (v < lo) lo = v; if (v > hi) hi = v }
  lo = Math.min(lo, 0); hi = Math.max(hi, 0)
  const side = 46 + Math.sqrt(rope.W) * 2.2
  const L0 = 78 // panjang gambar pegas saat tali tepat kencang
  const stretchPx = 26 / d // regangan diperbesar: δst digambar 26 px
  const base = h - 46
  const pxm = Math.min(160, (base - side - top - L0 - 26 * 3.4 - 40) / Math.max(0.3, hi - lo))
  const yLoadTop = base - side - (x - lo) * pxm
  const yRef = base - (0 - lo) * pxm // muka tanah / garis acuan x = 0
  // balok atas dan drum
  ctx.fillStyle = '#eceae1'
  ctx.fillRect(cx - 90, 44, 180, 12)
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 1.2
  ctx.strokeRect(cx - 90, 44, 180, 12)
  ctx.fillStyle = C.orange
  ctx.beginPath()
  ctx.arc(cx, top - 4, 14, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  const ang = (hist.y[k] / 0.25) % (Math.PI * 2)
  line(ctx, cx, top - 4, cx + 12 * Math.cos(ang), top - 4 + 12 * Math.sin(ang), C.ink, 2)
  // acuan
  if (scn.kind === 'angkat') groundLine(ctx, cx - 150, cx + 150, base)
  else {
    line(ctx, cx - 130, yRef - side, cx + 130, yRef - side, C.mute, 1, [5, 4])
    text(ctx, scn.kind === 'jatuh' ? tr('tali mulai kencang', 'rope becomes taut') : tr('posisi awal', 'start position'), cx + 134, yRef - side, { color: C.mute })
  }
  // tali + "pegas" (elastisitas tali, regangan diperbesar)
  const slack = e <= 0
  const Ls = slack ? L0 : L0 + Math.min(e * stretchPx, 26 * 3.4)
  const ySpTop = yLoadTop - Ls
  const col = T > cap ? C.red : C.steel
  if (slack) {
    // tali kendur: melengkung
    const bow = Math.min(46, 12 + -e * pxm * 0.6)
    ctx.strokeStyle = C.mute
    ctx.lineWidth = 2
    ctx.setLineDash([6, 4])
    ctx.beginPath()
    ctx.moveTo(cx, top + 10)
    ctx.quadraticCurveTo(cx + bow, (top + ySpTop) / 2, cx, ySpTop)
    ctx.stroke()
    ctx.setLineDash([])
  } else line(ctx, cx, top + 10, cx, ySpTop, col, 2.4)
  spring(ctx, cx, ySpTop, cx, yLoadTop, 7, 9)
  if (T > cap) { ctx.strokeStyle = C.red; ctx.lineWidth = 2.6; ctx.stroke() }
  text(ctx, slack ? tr('kendur', 'slack') : tr(`regang ${fmt(e * 1000, 0)} mm`, `stretch ${fmt(e * 1000, 0)} mm`), cx + 18, (ySpTop + yLoadTop) / 2, { color: slack ? C.mute : col })
  // beban
  ctx.fillStyle = LOAD
  ctx.fillRect(cx - side / 2, yLoadTop, side, side)
  text(ctx, `${fmt(rope.W, 0)} kN`, cx, yLoadTop + side / 2, { align: 'center', color: '#fff', bold: true })
  // gaya
  const kf = 44
  if (T > 0.5) {
    arrow(ctx, cx - side / 2 - 16, yLoadTop + side / 2, cx - side / 2 - 16, yLoadTop + side / 2 - (T / rope.W) * kf, T > cap ? C.red : OK, 3)
    text(ctx, `T = ${fmt(T, 0)} kN`, cx - side / 2 - 24, yLoadTop + side / 2 - (T / rope.W) * kf * 0.5, { align: 'right', color: T > cap ? C.red : OK, bold: true })
  }
  arrow(ctx, cx + side / 2 + 16, yLoadTop + side / 2, cx + side / 2 + 16, yLoadTop + side / 2 + kf, C.red, 3)
  text(ctx, 'W', cx + side / 2 + 24, yLoadTop + side / 2 + kf * 0.6, { color: C.red, bold: true })
  // pengukur T/W
  const daf = dafFormula(rope, scn)
  const gx = sceneW + gaugeW * 0.3, gw = 26
  const gy1 = 86, gy2 = h - 46
  const gmax = Math.max(2.2, (hist.Tmax / rope.W) * 1.12, Math.min(cap / rope.W, 4) * 1.08, Math.min(daf, 6) * 1.08)
  const Y = (v: number) => gy2 - ((gy2 - gy1) * Math.min(v, gmax)) / gmax
  ctx.fillStyle = '#f3f1ea'
  ctx.fillRect(gx, gy1, gw, gy2 - gy1)
  ctx.fillStyle = T > cap ? C.red : OK
  ctx.fillRect(gx, Y(T / rope.W), gw, gy2 - Y(T / rope.W))
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 1.2
  ctx.strokeRect(gx, gy1, gw, gy2 - gy1)
  text(ctx, 'T / W', gx + gw / 2, gy1 - 14, { align: 'center', bold: true })
  const mark = (v: number, label: string, c: string, dash: number[] = []) => {
    if (v > gmax) return
    line(ctx, gx - 5, Y(v), gx + gw + 5, Y(v), c, 1.6, dash)
    text(ctx, label, gx + gw + 9, Y(v), { color: c })
  }
  mark(1, tr('1,0 statis', '1.0 static'), C.mute)
  mark(daf, tr(`rumus ${fmt(daf, 2)}`, `formula ${fmt(daf, 2)}`), C.navy, [5, 3])
  mark(cap / rope.W, tr(`izin ${fmt(cap / rope.W, 2)}`, `limit ${fmt(cap / rope.W, 2)}`), C.red)
  // puncak sejauh ini
  let peak = 0
  for (let j = 0; j <= k; j++) if (hist.T[j] > peak) peak = hist.T[j]
  line(ctx, gx - 9, Y(peak / rope.W), gx, Y(peak / rope.W), C.ink, 3)
  text(ctx, fmt(peak / rope.W, 2), gx - 12, Y(peak / rope.W), { align: 'right', bold: true })
  // teks
  const simDaf = hist.Tmax / rope.W
  text(ctx, tr(`t = ${fmt(t, 2)} s · T = ${fmt(T, 0)} kN = ${fmt(T / rope.W, 2)} W`, `t = ${fmt(t, 2)} s · T = ${fmt(T, 0)} kN = ${fmt(T / rope.W, 2)} W`), 14, 16, { bold: true, color: T > cap ? C.red : C.ink })
  text(ctx, tr(`puncak simulasi ${fmt(simDaf, 2)} W (${fmt(hist.Tmax, 0)} kN) pada t = ${fmt(hist.tMax, 2)} s${hist.Tmax > cap ? ' : melewati batas izin' : ''}`, `simulated peak ${fmt(simDaf, 2)} W (${fmt(hist.Tmax, 0)} kN) at t = ${fmt(hist.tMax, 2)} s${hist.Tmax > cap ? ' : exceeds the limit' : ''}`), 14, 36, { color: hist.Tmax > cap ? C.red : OK })
}

// ---------- Ayunan ----------
function swing(ctx: Ctx, w: number, h: number, { sw, hist, W, t }: Extract<StageIn, { kind: 'swing' }>) {
  const k = at(hist, t)
  const th = hist.th[k], xp = hist.xp[k], vp = hist.vp[k]
  const ap = t < hist.tEnd ? pivotAcc(sw, t) : 0
  const beamY = 112
  const pxm = Math.min(60, (h - beamY - 90) / (sw.l + 0.5))
  const cx = w / 2
  // rel dengan tanda jarak yang bergerak (kamera mengikuti troli)
  ctx.fillStyle = '#eceae1'
  ctx.fillRect(0, beamY - 16, w, 12)
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 1
  ctx.strokeRect(-2, beamY - 16, w + 4, 12)
  const stepM = pxm > 30 ? 1 : pxm > 12 ? 2 : 5
  const first = Math.floor((xp - cx / pxm) / stepM) * stepM
  for (let xm = first; (xm - xp) * pxm + cx < w + 10; xm += stepM) {
    const X = cx + (xm - xp) * pxm
    line(ctx, X, beamY - 4, X, beamY + 3, C.mute, 1)
    if (xm >= 0) text(ctx, `${xm}`, X, beamY + 12, { align: 'center', color: C.mute })
  }
  // troli
  ctx.fillStyle = C.orange
  ctx.fillRect(cx - 22, beamY - 22, 44, 20)
  ctx.strokeStyle = C.steel
  ctx.strokeRect(cx - 22, beamY - 22, 44, 20)
  if (Math.abs(ap) > 1e-6) {
    const d = Math.sign(ap) * 46
    arrow(ctx, cx + Math.sign(d) * 26, beamY - 34, cx + Math.sign(d) * 26 + d, beamY - 34, ap > 0 ? OK : C.red, 3)
    text(ctx, ap > 0 ? tr('dipercepat', 'accelerating') : tr('direm', 'braking'), cx + Math.sign(d) * 26 + d / 2, beamY - 48, { align: 'center', color: ap > 0 ? OK : C.red, bold: true })
  }
  // tali dan beban
  const lx = cx + sw.l * Math.sin(th) * pxm, ly = beamY + sw.l * Math.cos(th) * pxm
  line(ctx, cx, beamY, cx, beamY + sw.l * pxm + 30, C.mute, 1, [5, 4])
  line(ctx, cx, beamY, lx, ly, C.steel, 2.4)
  const side = 30 + Math.sqrt(W) * 1.6
  ctx.save()
  ctx.translate(lx, ly)
  ctx.rotate(-th)
  ctx.fillStyle = LOAD
  ctx.fillRect(-side / 2, 0, side, side)
  ctx.restore()
  // busur sudut
  if (Math.abs(th) > 0.004) {
    ctx.strokeStyle = C.navy
    ctx.lineWidth = 1.6
    ctx.beginPath()
    const r = Math.min(70, sw.l * pxm * 0.4)
    ctx.arc(cx, beamY, r, Math.PI / 2 - Math.max(0, th), Math.PI / 2 - Math.min(0, th))
    ctx.stroke()
    text(ctx, `θ = ${fmt(th * RAD_DEG, 1)}°`, cx + (th > 0 ? -1 : 1) * 14, beamY + r + 14, { color: C.navy, bold: true, align: th > 0 ? 'right' : 'left' })
  }
  const off = sw.l * Math.sin(th)
  text(ctx, tr(`beban ${off >= 0 ? 'mendahului' : 'tertinggal'} ${fmt(Math.abs(off), 2)} m`, `load ${off >= 0 ? 'leads by' : 'lags by'} ${fmt(Math.abs(off), 2)} m`), lx, ly + side + 14, { align: 'center', color: C.mute })
  text(ctx, tr(`t = ${fmt(t, 1)} s · troli x = ${fmt(xp, 1)} m, v = ${fmt(vp, 2)} m/s · θ = ${fmt(th * RAD_DEG, 1)}° · T = ${fmt(hist.Tr[k], 3)} W`, `t = ${fmt(t, 1)} s · trolley x = ${fmt(xp, 1)} m, v = ${fmt(vp, 2)} m/s · θ = ${fmt(th * RAD_DEG, 1)}° · T = ${fmt(hist.Tr[k], 3)} W`), 14, 16, { bold: true })
  const res = hist.resid * RAD_DEG
  text(ctx, tr(`ayunan maks ${fmt(hist.thMax * RAD_DEG, 1)}° · ayunan sisa setelah berhenti ${fmt(res, 1)}° (±${fmt(sw.l * Math.sin(hist.resid), 2)} m) · gaya datar pada troli maks ${fmt(W * Math.tan(hist.thMax), 1)} kN`, `max swing ${fmt(hist.thMax * RAD_DEG, 1)}° · residual swing after stopping ${fmt(res, 1)}° (±${fmt(sw.l * Math.sin(hist.resid), 2)} m) · max horizontal force on trolley ${fmt(W * Math.tan(hist.thMax), 1)} kN`), 14, 36, { color: res > 2 ? C.red : res > 0.5 ? C.orange : OK })
}
