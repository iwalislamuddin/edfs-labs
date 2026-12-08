// Panggung Room Mohr–Coulomb: kotak geser langsung / sel triaksial (kiri) dan diagram selubung keruntuhan (kanan,
// bertumpuk bila sempit). Diagram geser: τ–σn dengan titik puncak/residu + garis regresi. Diagram triaksial: lingkaran
// Mohr tiap uji (total dan efektif) + selubung bersinggungan + sudut bidang runtuh.
import { arrow, dimH } from '../../lab/draw'
import { dec, fmt, niceStep } from '../../lab/chart'
import { C, FONT, FONT_B } from '../../lab/theme'
import { COLS } from './charts'
import type { Drain, Tab } from './model'
import { endOf, measure, type Fits, type Spec } from './run'
import { dsPeak, failureAngle, noise, phiRes, tangentPoint, triFail, triState, type Params } from './soil'
import { t } from '../../i18n'

type Ctx = CanvasRenderingContext2D
interface Rect {
  x: number
  y: number
  w: number
  h: number
}

const SOIL = '#cdbf9f'
const SOIL_DARK = '#a8987a'
const RAD = Math.PI / 180

export interface StageIn {
  p: Params
  tab: Tab
  drain: Drain
  specs: Spec[]
  /** indeks benda uji yang sedang berjalan (−1 = tidak ada) */
  active: number
  fits: Fits
}

export function layout(w: number, h: number): { a: Rect; d: Rect } {
  if (w >= 640) return { a: { x: 0, y: 0, w: w * 0.44, h }, d: { x: w * 0.44, y: 0, w: w * 0.56, h } }
  return { a: { x: 0, y: 0, w, h: h * 0.46 }, d: { x: 0, y: h * 0.46, w, h: h * 0.54 } }
}

/** Benda uji yang ditampilkan: yang berjalan, atau yang terakhir selesai. */
export function focusOf(specs: Spec[], active: number): Spec | null {
  if (active >= 0) return specs[active]
  for (let i = specs.length - 1; i >= 0; i--) if (specs[i].done) return specs[i]
  return null
}

// ---------- sumbu ----------

interface Plane {
  px: (x: number) => number
  py: (y: number) => number
  sc: number
  pw: number
  /** tinggi area plot yang dipakai (≤ ph) dan y layar bagian atasnya */
  hUsed: number
  top: number
  r: Rect
}
/** Sumbu σ–τ berskala sama; (0,0) di kiri-bawah. */
function plane(ctx: Ctx, r: Rect, xmax: number, ymax: number, xlabel: string, ylabel: string): Plane {
  const L = 46
  const R = 14
  const T = 34
  const B = 56
  const pw = r.w - L - R
  const ph = r.h - T - B
  const sc = Math.min(pw / xmax, ph / ymax)
  const px = (x: number) => r.x + L + x * sc
  const py = (y: number) => r.y + T + ph - y * sc
  const x1 = pw / sc
  const y1 = Math.min(ph / sc, ymax)
  ctx.font = FONT
  ctx.lineWidth = 1
  const sx = niceStep(x1, Math.max(3, Math.floor(pw / 70)))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  for (let x = 0; x <= x1 + 1e-9; x += sx) {
    ctx.strokeStyle = C.grid
    ctx.beginPath()
    ctx.moveTo(px(x), py(0))
    ctx.lineTo(px(x), py(y1))
    ctx.stroke()
    ctx.fillStyle = C.mute
    ctx.fillText(fmt(x, dec(sx)), px(x), py(0) + 4)
  }
  const sy = niceStep(y1, Math.max(3, Math.floor(ph / 60)))
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  for (let y = 0; y <= y1 + 1e-9; y += sy) {
    ctx.strokeStyle = C.grid
    ctx.beginPath()
    ctx.moveTo(px(0), py(y))
    ctx.lineTo(px(x1), py(y))
    ctx.stroke()
    ctx.fillStyle = C.mute
    ctx.fillText(fmt(y, dec(sy)), px(0) - 6, py(y))
  }
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(px(0), py(y1))
  ctx.lineTo(px(0), py(0))
  ctx.lineTo(px(x1), py(0))
  ctx.stroke()
  ctx.fillStyle = C.mute
  ctx.textAlign = 'right'
  ctx.textBaseline = 'top'
  ctx.fillText(xlabel, px(x1), py(0) + 20)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'bottom'
  ctx.fillText(ylabel, r.x + 6, py(y1) - 6)
  return { px, py, sc, pw, hUsed: y1 * sc, top: py(y1), r }
}

function clipTo(ctx: Ctx, pl: Plane) {
  ctx.beginPath()
  ctx.rect(pl.px(0), pl.top, pl.pw, pl.hUsed)
  ctx.clip()
}

/** Garis τ = c + σ tan φ dari σ = 0 sampai xmax. */
function envelope(ctx: Ctx, pl: Plane, c: number, phi: number, xmax: number, color: string, width: number, dash: number[]) {
  ctx.save()
  clipTo(ctx, pl)
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.setLineDash(dash)
  ctx.beginPath()
  ctx.moveTo(pl.px(0), pl.py(c))
  ctx.lineTo(pl.px(xmax * 1.5), pl.py(c + xmax * 1.5 * Math.tan(phi * RAD)))
  ctx.stroke()
  ctx.restore()
}

function dot(ctx: Ctx, x: number, y: number, color: string, r = 4.5, ring = false) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, 2 * Math.PI)
  if (ring) {
    ctx.fillStyle = '#fff'
    ctx.fill()
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.stroke()
  } else {
    ctx.fillStyle = color
    ctx.fill()
  }
}

/** Busur sudut dari arah a0 ke a1 (radian layar, y ke bawah) di (x, y) dengan label. */
function angleArc(ctx: Ctx, x: number, y: number, r: number, a0: number, a1: number, label: string, color: string) {
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(x, y, r, a0, a1, a1 < a0)
  ctx.stroke()
  const am = (a0 + a1) / 2
  ctx.fillStyle = color
  ctx.font = FONT_B
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + (r + 6) * Math.cos(am), y + (r + 6) * Math.sin(am))
  ctx.font = FONT
}

// ---------- geser langsung ----------

export function drawStage(ctx: Ctx, w: number, h: number, st: StageIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  const { a, d } = layout(w, h)
  if (st.tab === 'geser') {
    drawShearBox(ctx, a, st)
    drawShearPlane(ctx, d, st)
  } else {
    drawTriCell(ctx, a, st)
    drawMohr(ctx, d, st)
  }
}

function phaseOf(x: number) {
  if (x <= 0) return t('Siap — benda uji terpasang', 'Ready — specimen installed')
  if (x < 0.999) return t('Pra-puncak: kekuatan termobilisasi', 'Pre-peak: strength mobilising')
  if (x < 1.4) return t('Puncak — runtuh Mohr–Coulomb', 'Peak — Mohr–Coulomb failure')
  return t('Pasca-puncak: menuju kuat residu', 'Post-peak: heading to residual strength')
}

function drawShearBox(ctx: Ctx, r: Rect, st: StageIn) {
  const { p, specs } = st
  const f = focusOf(specs, st.active)
  const sn = f ? f.s : specs[0].s
  const delta = f ? f.pos : 0
  const tau = f ? f.data[f.data.length - 1][1] : 0
  const dMax = Math.max(...specs.map((s) => endOf(p, 'geser', s.s)))
  const bw = Math.min(r.w * 0.58, 230)
  const bh = Math.min(r.h * 0.15, 66)
  const x0 = r.x + r.w * 0.36
  const y0 = r.y + r.h * 0.42
  const px = Math.min(9, (r.w * 0.2) / dMax)
  const shift = delta * px

  ctx.font = FONT_B
  ctx.fillStyle = C.ink
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(f ? t(`Benda uji ${f.k + 1} dari ${specs.length}`, `Specimen ${f.k + 1} of ${specs.length}`) : t('Kotak geser langsung', 'Direct shear box'), r.x + 10, r.y + 8)
  ctx.font = FONT
  ctx.fillStyle = C.mute
  if (f) ctx.fillText(`σn = ${fmt(sn, 0)} kPa  ·  δ = ${fmt(delta, 1)} mm  ·  τ = ${fmt(tau, 0)} kPa`, r.x + 10, r.y + 26)
  if (f) ctx.fillText(phaseOf(delta / deltaPeakOf(p, sn)), r.x + 10, r.y + 42)

  const box = (x: number, y: number, ww: number, hh: number, seed: number) => {
    ctx.fillStyle = SOIL
    ctx.fillRect(x, y, ww, hh)
    ctx.fillStyle = SOIL_DARK
    for (let i = 0; i < 70; i++) {
      const gx = x + 4 + ((noise(seed + i * 2) + 1) / 2) * (ww - 8)
      const gy = y + 4 + ((noise(seed + i * 2 + 1) + 1) / 2) * (hh - 8)
      ctx.beginPath()
      ctx.arc(gx, gy, 1.6, 0, 2 * Math.PI)
      ctx.fill()
    }
    ctx.strokeStyle = C.block
    ctx.lineWidth = 3
    ctx.strokeRect(x, y, ww, hh)
  }
  box(x0, y0, bw, bh, 10)
  box(x0 + shift, y0 + bh, bw, bh, 90)
  // zona geser setelah puncak
  const reached = f ? delta >= deltaPeakOf(p, sn) : false
  ctx.strokeStyle = reached ? C.red : C.mute
  ctx.lineWidth = reached ? 3 : 1.5
  ctx.setLineDash(reached ? [] : [5, 4])
  ctx.beginPath()
  ctx.moveTo(x0 + Math.min(0, shift), y0 + bh)
  ctx.lineTo(x0 + bw + Math.max(0, shift), y0 + bh)
  ctx.stroke()
  ctx.setLineDash([])
  // pelat penutup + beban normal
  ctx.fillStyle = C.block
  ctx.fillRect(x0, y0 - 12, bw, 12)
  const len = 16 + (sn / Math.max(...specs.map((s) => s.s))) * 34
  for (let i = 0; i < 5; i++) {
    const ax = x0 + 14 + (i * (bw - 28)) / 4
    arrow(ctx, ax, y0 - 12 - len, ax, y0 - 13, C.navy, 2)
  }
  ctx.fillStyle = C.navy
  ctx.font = FONT_B
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.fillText(`σn = ${fmt(sn, 0)} kPa`, x0 + bw / 2, y0 - 16 - len)
  // dinding penahan kotak atas + gaya geser pada kotak bawah
  ctx.fillStyle = C.steel
  ctx.fillRect(x0 - 12, y0, 9, bh)
  const fl = 20 + Math.min(1, tau / Math.max(1, dsPeak(p, specs[specs.length - 1].s))) * 56
  arrow(ctx, x0 + bw + shift + fl, y0 + bh * 1.5, x0 + bw + shift + 2, y0 + bh * 1.5, C.orange, 3)
  ctx.fillStyle = C.orange
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  ctx.fillText('T = τ·A', x0 + bw + shift + fl, y0 + bh * 1.5 - 12)
  ctx.font = FONT
  // dimensi δ
  if (shift > 3) dimH(ctx, x0, x0 + shift, y0 + 2 * bh + 18, `δ = ${fmt(delta, 1)} mm`, C.red)
  ctx.fillStyle = C.mute
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(t('bidang geser dipaksa horizontal', 'shear plane forced horizontal'), x0, y0 + 2 * bh + 34)
}
const deltaPeakOf = (p: Params, sn: number) => p.dp * (1 + (0.4 * sn) / 300)

function drawShearPlane(ctx: Ctx, r: Rect, st: StageIn) {
  const { p, specs, fits } = st
  const smax = Math.max(...specs.map((s) => s.s)) * 1.12
  const ymax = dsPeak(p, specs[specs.length - 1].s) * 1.25 + 4
  const pl = plane(ctx, r, smax, ymax, t('tegangan normal σn (kPa)', 'normal stress σn (kPa)'), t('kuat geser τ (kPa)', 'shear strength τ (kPa)'))
  envelope(ctx, pl, p.c, p.phi, smax, C.green, 1.5, [6, 4])
  envelope(ctx, pl, 0, phiRes(p), smax, '#f2c39a', 1.5, [6, 4])
  if (fits.main) envelope(ctx, pl, fits.main.c, fits.main.phi, smax, C.navy, 2.5, [])
  if (fits.resPhi !== null) envelope(ctx, pl, 0, fits.resPhi, smax, C.orange, 2, [])
  for (const s of specs) {
    const m = s.done ? measure(s) : null
    if (!m) continue
    dot(ctx, pl.px(s.s), pl.py(m.peak), C.navy, 5)
    dot(ctx, pl.px(s.s), pl.py(m.res), C.orange, 4.5)
  }
  const act = specs[st.active]
  if (act) {
    const t = act.data[act.data.length - 1][1]
    ctx.strokeStyle = COLS[act.k]
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(pl.px(act.s), pl.py(0))
    ctx.lineTo(pl.px(act.s), pl.py(t))
    ctx.stroke()
    ctx.setLineDash([])
    dot(ctx, pl.px(act.s), pl.py(t), C.red, 5.5, true)
  }
  // c dan φ dari regresi
  if (fits.main) {
    const { c, phi } = fits.main
    const ref = smax * 0.62
    ctx.strokeStyle = C.mute
    ctx.lineWidth = 1
    ctx.setLineDash([2, 3])
    ctx.beginPath()
    ctx.moveTo(pl.px(0), pl.py(c))
    ctx.lineTo(pl.px(ref), pl.py(c))
    ctx.stroke()
    ctx.setLineDash([])
    angleArc(ctx, pl.px(0), pl.py(c), 72, 0, -phi * RAD, `φ = ${fmt(phi, 1)}°`, C.navy)
    dot(ctx, pl.px(0), pl.py(c), C.navy, 5, true)
    ctx.fillStyle = C.navy
    ctx.font = FONT_B
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText(`c = ${fmt(c, 1)} kPa`, pl.px(0) + 10, pl.py(c) + 8)
  }
  // legenda
  const items: [string, string][] = [
    [C.navy, t('puncak (titik, regresi)', 'peak (points, regression)')],
    [C.orange, t('residu (titik, regresi)', 'residual (points, regression)')],
    [C.green, t('input teori', 'theory input')],
  ]
  ctx.font = FONT
  items.forEach(([col, tx], i) => {
    const y = r.y + 10 + i * 14
    const x = r.x + r.w - 150
    ctx.fillStyle = col
    ctx.fillRect(x, y - 2, 12, 3)
    ctx.fillStyle = C.mute
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(tx, x + 16, y)
  })
}

// ---------- triaksial ----------

function drawTriCell(ctx: Ctx, r: Rect, st: StageIn) {
  const { p, specs } = st
  const cu = st.drain === 'cu'
  const f = focusOf(specs, st.active)
  const s3 = f ? f.s : specs[0].s
  const k = f ? f.k : 0
  const eps = f ? f.pos : 0
  const sNow = f ? triState(p, s3, cu, k, eps) : null
  const x = sNow ? sNow.x : 0

  ctx.font = FONT_B
  ctx.fillStyle = C.ink
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(f ? t(`Benda uji ${f.k + 1} dari ${specs.length} — ${cu ? 'CU (tak terdrainase)' : 'CD (terdrainase)'}`, `Specimen ${f.k + 1} of ${specs.length} — ${cu ? 'CU (undrained)' : 'CD (drained)'}`) : t('Sel triaksial', 'Triaxial cell'), r.x + 10, r.y + 8)
  ctx.font = FONT
  ctx.fillStyle = C.mute
  if (f && sNow) {
    ctx.fillText(`ε = ${fmt(eps, 1)} %  ·  q = ${fmt(sNow.q, 0)} kPa${cu ? `  ·  u = ${fmt(sNow.u, 0)} kPa` : ''}`, r.x + 10, r.y + 26)
    ctx.fillText(phaseOf(x), r.x + 10, r.y + 42)
  }

  const cw = Math.min(r.w * 0.72, 230)
  const ch = Math.min(r.h * 0.6, 330)
  const cx = r.x + r.w * 0.5
  const top = r.y + r.h * 0.22
  // bejana sel
  ctx.fillStyle = '#e8eef2'
  ctx.fillRect(cx - cw / 2, top, cw, ch)
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 3
  ctx.strokeRect(cx - cw / 2, top, cw, ch)
  // benda uji
  const sh0 = ch * 0.5
  const sw0 = cw * 0.36
  const sh = sh0 * (1 - Math.min(0.3, eps / 100))
  const sw = sw0 / Math.sqrt(1 - Math.min(0.3, eps / 100))
  const sy = top + ch - 14 - sh
  ctx.fillStyle = SOIL
  ctx.fillRect(cx - sw / 2, sy, sw, sh)
  ctx.strokeStyle = C.block
  ctx.lineWidth = 2
  ctx.strokeRect(cx - sw / 2, sy, sw, sh)
  ctx.fillStyle = SOIL_DARK
  for (let i = 0; i < 40; i++) {
    ctx.beginPath()
    ctx.arc(cx - sw / 2 + 4 + ((noise(i * 3 + 5) + 1) / 2) * (sw - 8), sy + 4 + ((noise(i * 3 + 6) + 1) / 2) * (sh - 8), 1.5, 0, 2 * Math.PI)
    ctx.fill()
  }
  // topi, pedestal, batang beban
  ctx.fillStyle = C.block
  ctx.fillRect(cx - sw / 2 - 4, sy - 7, sw + 8, 7)
  ctx.fillRect(cx - cw / 2 + 8, top + ch - 14, cw - 16, 14)
  ctx.fillStyle = C.steel
  ctx.fillRect(cx - 5, top - 34, 10, sy - 7 - top + 34)
  // bidang runtuh bersudut 45° + φ/2 terhadap horizontal
  if (x >= 0.999) {
    const ang = failureAngle(p.phi) * RAD
    const mx = cx
    const my = sy + sh / 2
    const dxx = Math.cos(ang)
    const dyy = Math.sin(ang)
    const tt = Math.min((sw / 2) / dxx, (sh / 2) / dyy)
    ctx.strokeStyle = C.red
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(mx - dxx * tt, my + dyy * tt)
    ctx.lineTo(mx + dxx * tt, my - dyy * tt)
    ctx.stroke()
    ctx.strokeStyle = C.mute
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(mx - 6, my)
    ctx.lineTo(mx + sw / 2 + 4, my)
    ctx.stroke()
    ctx.setLineDash([])
    angleArc(ctx, mx, my, 24, 0, -ang, `${fmt(failureAngle(p.phi), 1)}°`, C.red)
  }
  // σ1 (batang) dan σ3 (sel)
  const s1 = sNow ? sNow.s1 : s3
  const smaxAll = Math.max(...specs.map((s) => s.s + triFail(p, s.s, cu, s.k).q))
  const l1 = 16 + (s1 / smaxAll) * 24
  arrow(ctx, cx, top - 34 - l1, cx, top - 35, C.navy, 3)
  ctx.fillStyle = C.navy
  ctx.font = FONT_B
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(`σ1 = ${fmt(s1, 0)}`, cx + 12, top - 34 - l1 / 2)
  const l3 = 12 + (s3 / smaxAll) * 40
  for (let i = 0; i < 3; i++) {
    const yy = sy + sh * (0.2 + 0.3 * i)
    arrow(ctx, cx - sw / 2 - 4 - l3, yy, cx - sw / 2 - 4, yy, C.orange, 2)
    arrow(ctx, cx + sw / 2 + 4 + l3, yy, cx + sw / 2 + 4, yy, C.orange, 2)
  }
  ctx.fillStyle = C.orange
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.fillText(t(`σ3 = ${fmt(s3, 0)} kPa (tetap)`, `σ3 = ${fmt(s3, 0)} kPa (constant)`), cx, top + ch - 14 - sh - 20)
  ctx.font = FONT
  // katup / pengukur tekanan pori di dasar
  const vy = top + ch + 20
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cx, top + ch)
  ctx.lineTo(cx, vy)
  ctx.lineTo(cx + cw / 2 - 20, vy)
  ctx.stroke()
  dot(ctx, cx + 20, vy, cu ? C.red : C.green, 6)
  ctx.fillStyle = C.mute
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(cu ? t('katup tertutup: ukur u', 'valve closed: measure u') : t('katup terbuka: u = 0', 'valve open: u = 0'), cx - cw / 2, vy + 10)
  if (cu && sNow) {
    const gx = cx + cw / 2 - 12
    dot(ctx, gx, vy, C.navy, 11, true)
    ctx.fillStyle = C.navy
    ctx.font = FONT_B
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('u', gx, vy)
    ctx.font = FONT
  }
}

function drawMohr(ctx: Ctx, r: Rect, st: StageIn) {
  const { p, specs, fits } = st
  const cu = st.drain === 'cu'
  const last = specs[specs.length - 1]
  const fl = triFail(p, last.s, cu, last.k)
  const xmax = fl.s1 * 1.1
  const ymax = Math.max(...specs.map((s) => triFail(p, s.s, cu, s.k).q / 2)) * 1.25
  const pl = plane(ctx, r, xmax, ymax, t('tegangan normal σ (kPa)', 'normal stress σ (kPa)'), t('tegangan geser τ (kPa)', 'shear stress τ (kPa)'))
  envelope(ctx, pl, p.c, p.phi, xmax, C.green, 1.5, [6, 4])
  if (cu && fits.total) envelope(ctx, pl, fits.total.c, fits.total.phi, xmax, C.mute, 1.5, [2, 3])
  if (fits.main) envelope(ctx, pl, fits.main.c, fits.main.phi, xmax, C.navy, 2.5, [])

  const circle = (a: number, b: number, col: string, wd: number, dash: number[], fill = false) => {
    const cx = (a + b) / 2
    const rr = (b - a) / 2
    ctx.save()
    clipTo(ctx, pl)
    ctx.beginPath()
    ctx.arc(pl.px(cx), pl.py(0), rr * pl.sc, Math.PI, 2 * Math.PI)
    if (fill) {
      ctx.fillStyle = col + '22'
      ctx.fill()
    }
    ctx.strokeStyle = col
    ctx.lineWidth = wd
    ctx.setLineDash(dash)
    ctx.stroke()
    ctx.restore()
  }
  const act = st.active >= 0 ? specs[st.active] : null
  for (const s of specs) {
    if (!s.done) continue
    const m = measure(s)
    if (!m) continue
    circle(s.s, s.s + m.peak, COLS[s.k], 1.8, [])
    const u = cu ? m.uPeak : 0
    if (cu) circle(s.s - u, s.s + m.peak - u, COLS[s.k], 1.8, [5, 3])
    const phiT = fits.main?.phi ?? p.phi
    const [sg, tg] = tangentPoint(s.s - u + m.peak / 2, m.peak / 2, phiT)
    dot(ctx, pl.px(sg), pl.py(tg), COLS[s.k], 3.5)
  }
  if (act) {
    const t = triState(p, act.s, cu, act.k, act.pos)
    circle(t.s3, t.s1, COLS[act.k], 2.5, [], true)
    if (cu) circle(t.s3p, t.s1p, COLS[act.k], 2.2, [5, 3])
  }
  // geometri bidang runtuh pada benda uji terfokus (lingkaran efektif saat runtuh)
  let twoTheta: number | null = null
  const f = focusOf(specs, st.active)
  if (f && (f.done || f.pos >= p.ef - 1e-9)) {
    const ee = triFail(p, f.s, cu, f.k)
    const cx = (ee.s1p + ee.s3p) / 2
    const rr = (ee.s1p - ee.s3p) / 2
    const [sg, tg] = tangentPoint(cx, rr, fits.main?.phi ?? p.phi)
    ctx.strokeStyle = C.red
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(pl.px(cx), pl.py(0))
    ctx.lineTo(pl.px(sg), pl.py(tg))
    ctx.stroke()
    dot(ctx, pl.px(sg), pl.py(tg), C.red, 5, true)
    const ang = Math.atan2(tg, sg - cx)
    angleArc(ctx, pl.px(cx), pl.py(0), Math.min(36, rr * pl.sc * 0.5), 0, -ang, '2θ', C.red)
    twoTheta = (ang * 180) / Math.PI
  }
  // c dan φ + sudut bidang runtuh (blok teks di kiri atas, jauh dari lingkaran)
  const tx = pl.px(0) + 10
  let ty = r.y + 44
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  if (fits.main) {
    const { c, phi } = fits.main
    dot(ctx, pl.px(0), pl.py(c), C.navy, 5, true)
    ctx.fillStyle = C.navy
    ctx.font = FONT_B
    ctx.fillText(`${cu ? "c′" : 'c'} = ${fmt(c, 1)} kPa · ${cu ? "φ′" : 'φ'} = ${fmt(phi, 1)}°`, tx, ty)
    ty += 16
  }
  ctx.font = FONT_B
  if (twoTheta !== null) {
    ctx.fillStyle = C.red
    ctx.fillText(`2θ = 90° + ${cu ? "φ′" : 'φ'} = ${fmt(twoTheta, 0)}°  (θ = ${fmt(twoTheta / 2, 1)}°)`, tx, ty)
    ty += 16
  }
  ctx.font = FONT
  if (cu) {
    ctx.fillStyle = C.mute
    ctx.fillText(t('penuh = total · putus-putus = efektif', 'solid = total · dashed = effective'), tx, ty)
    ty += 16
  }
  // legenda (di blok teks kiri atas)
  const items: [string, string][] = [
    [C.navy, cu ? t('selubung efektif (regresi)', 'effective envelope (regression)') : t('selubung (regresi)', 'envelope (regression)')],
    [C.green, t('selubung input teori', 'theory input envelope')],
  ]
  if (cu) items.push([C.mute, t('selubung total (regresi)', 'total envelope (regression)')])
  ctx.font = FONT
  items.forEach(([col, lt], i) => {
    const y = ty + 6 + i * 14
    ctx.fillStyle = col
    ctx.fillRect(tx, y - 2, 12, 3)
    ctx.fillStyle = C.mute
    ctx.textBaseline = 'middle'
    ctx.fillText(lt, tx + 16, y)
  })
}
