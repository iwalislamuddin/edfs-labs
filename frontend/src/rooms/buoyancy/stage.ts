// Gambar panggung Room Buoyancy: bak Archimedes (benda bisa ditarik naik-turun) dan penampang kapal miring (drag memutar).
import { t } from '../../i18n'
import { fmt } from '../../lab/chart'
import { arrow, dimV } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import { heelState, heightOf, outline, pressureLoad, rotateAbout, sectionAt, stabilityTheory, type Pt } from './buoy'
import { archModel, stabModel, TANK_H, TANK_W, type Params } from './model'

type Ctx = CanvasRenderingContext2D

export interface View {
  ox: number
  oy: number
  sc: number
}
const X = (v: View, x: number) => v.ox + x * v.sc
const Y = (v: View, y: number) => v.oy - y * v.sc
export const toWorld = (v: View, px: number, py: number): [number, number] => [(px - v.ox) / v.sc, (v.oy - py) / v.sc]

export interface Layout {
  view: View
  /** titik putar layar (G) untuk drag sudut */
  pivot?: [number, number]
  hit: (x: number, y: number) => boolean
}

const WATER = 'rgba(13, 48, 75, 0.12)'
const WATER_OVER = 'rgba(13, 48, 75, 0.20)'

function inside(poly: [number, number][], x: number, y: number) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
  }
  return c
}

/** Warna benda menurut rapat massa: ringan (kayu) → berat (baja). */
function bodyColor(rho: number) {
  const t = Math.min(1, Math.max(0, Math.log(rho / 200) / Math.log(8000 / 200)))
  const a = [214, 190, 140]
  const b = [96, 106, 120]
  return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`
}

function tracePoly(ctx: Ctx, pts: [number, number][]) {
  ctx.beginPath()
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  ctx.closePath()
}

function waveLine(ctx: Ctx, x0: number, x1: number, y: number, t: number) {
  ctx.strokeStyle = C.navy
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let x = x0; x <= x1; x += 4) {
    const yy = y + Math.sin(x * 0.05 + t * 1.6) * 1.2
    if (x === x0) ctx.moveTo(x, yy)
    else ctx.lineTo(x, yy)
  }
  ctx.stroke()
}

function dot(ctx: Ctx, x: number, y: number, color: string, label: string, dx = 8, dy = -8) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.arc(x, y, 4.5, 0, 2 * Math.PI)
  ctx.fill()
  ctx.font = FONT_B
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label, x + dx, y + dy)
}

// ---------- Archimedes ----------

export interface ArchStage {
  p: Params
  /** sarat saat ini: kedalaman dasar benda di bawah muka air (m; < 0 = terangkat) */
  d: number
  t: number
  held: boolean
}

export function drawArch(ctx: Ctx, w: number, h: number, s: ArchStage): Layout {
  ctx.clearRect(0, 0, w, h)
  const { p } = s
  const m = archModel(p)
  const dim = m.dim
  const H = heightOf(dim)
  const yTop = H + 0.9
  const yBot = -TANK_H - 0.3
  const sc = Math.min((w - 30) / (TANK_W + 0.4), (h - 24) / (yTop - yBot))
  const v: View = { ox: w / 2, oy: 12 + yTop * sc, sc }
  const x0 = X(v, -TANK_W / 2)
  const x1 = X(v, TANK_W / 2)

  // air & bak
  ctx.fillStyle = WATER
  ctx.fillRect(x0, Y(v, 0), x1 - x0, Y(v, -TANK_H) - Y(v, 0))
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(x0, Y(v, 0) - 40)
  ctx.lineTo(x0, Y(v, -TANK_H))
  ctx.lineTo(x1, Y(v, -TANK_H))
  ctx.lineTo(x1, Y(v, 0) - 40)
  ctx.stroke()
  ctx.lineWidth = 1
  ctx.strokeStyle = C.mute
  ctx.beginPath()
  for (let x = x0 + 4; x < x1; x += 10) {
    ctx.moveTo(x, Y(v, -TANK_H))
    ctx.lineTo(x - 8, Y(v, -TANK_H) + 9)
  }
  ctx.stroke()

  // benda
  const d = Math.min(Math.max(s.d, -0.8), TANK_H)
  const out = outline(dim)
  const scr: [number, number][] = out.map(([x, y]) => [X(v, x), Y(v, y - d)])
  ctx.fillStyle = bodyColor(p.rb)
  tracePoly(ctx, scr)
  ctx.fill()
  if (p.sh === 'berongga') {
    const t = Math.min(p.tw, 0.49 * Math.min(p.B, p.H))
    ctx.fillStyle = '#f6f4ee'
    ctx.fillRect(X(v, -p.B / 2 + t), Y(v, p.H - t - d), (p.B - 2 * t) * sc, (p.H - 2 * t) * sc)
  }
  // beban tambahan di atas benda
  if (p.P > 0) {
    const lw = Math.min(p.B * 0.6, 1.4)
    const lh = Math.min(0.12 + p.P / 180, 0.5)
    ctx.fillStyle = C.red
    ctx.fillRect(X(v, -lw / 2), Y(v, H - d + lh), lw * sc, lh * sc)
    ctx.fillStyle = '#fff'
    ctx.font = FONT_B
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (lh * sc > 13) ctx.fillText(`${fmt(p.P, 1)} kN/m`, X(v, 0), Y(v, H - d + lh / 2))
  }
  // air menimpa bagian terendam
  ctx.save()
  ctx.beginPath()
  ctx.rect(x0, Y(v, 0), x1 - x0, Y(v, -TANK_H) - Y(v, 0))
  ctx.clip()
  ctx.fillStyle = WATER_OVER
  tracePoly(ctx, scr)
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 1.8
  tracePoly(ctx, scr)
  ctx.stroke()
  waveLine(ctx, x0 + 1, x1 - 1, Y(v, 0), s.t)

  // gaya (terukur dari integral tekanan pada kondisi saat ini)
  const pl = pressureLoad(out, d, p.rho, p.g, 6)
  const Fb = Math.max(0, pl.Fy)
  const W = m.W
  const xB = Fb > 1e-9 ? pl.M / pl.Fy : 0
  const sec = sectionAt(dim, d)
  const Fscale = Math.max(W, m.Fmax, 1)
  const Lmax = Math.min(110, h * 0.3)
  const bx = X(v, xB) + 9
  if (Fb > 1e-6) {
    const yb = Y(v, sec.yB - d)
    arrow(ctx, bx, yb, bx, yb - (Fb / Fscale) * Lmax, C.navy)
    dot(ctx, bx, yb, C.navy, 'B', 8, 0)
  }
  const gy = Y(v, m.yGt - d)
  arrow(ctx, X(v, 0) - 9, gy, X(v, 0) - 9, gy + (W / Fscale) * Lmax, C.red)
  dot(ctx, X(v, 0) - 9, gy, C.red, 'G', -22, 0)
  const rest = d >= TANK_H - 1e-6 && W - Fb > 1
  if (rest) arrow(ctx, X(v, 0), Y(v, -TANK_H) + (W - Fb) / Fscale * Lmax, X(v, 0), Y(v, -TANK_H), C.green)

  // ukuran sarat dan lambung timbul
  const dx = X(v, dim.B / 2) + 32
  if (d > 0.02) dimV(ctx, dx, Y(v, 0), Y(v, -Math.min(d, H)), `d = ${fmt(d, 2)} m`, C.navy)
  if (d < H - 0.02 && d >= 0) {
    dimV(ctx, dx + 4, Y(v, H - d), Y(v, 0), '', C.green)
    ctx.fillStyle = C.green
    ctx.font = FONT
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(t(`muncul ${fmt(H - d, 2)} m`, `freeboard ${fmt(H - d, 2)} m`), dx + 10, (Y(v, H - d) + Y(v, 0)) / 2 - 12)
  }

  // legenda angka
  ctx.font = FONT_B
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  const lines: [string, string][] = [
    [`W = ${fmt(W / 1e3, 2)} kN/m`, C.red],
    [`Fb = ${fmt(Fb / 1e3, 2)} kN/m`, C.navy],
    [rest ? t(`Reaksi dasar N = ${fmt((W - Fb) / 1e3, 2)} kN/m`, `Bottom reaction N = ${fmt((W - Fb) / 1e3, 2)} kN/m`) : `W − Fb = ${fmt((W - Fb) / 1e3, 2)} kN/m`, rest ? C.green : C.ink],
  ]
  lines.forEach(([tx, col], i) => {
    ctx.fillStyle = col
    ctx.fillText(tx, 12, 8 + i * 16)
  })
  if (s.held) {
    ctx.fillStyle = C.orange
    ctx.fillText(t(`Gaya tangan ${W - Fb > 0 ? 'menahan ke atas' : 'menekan ke bawah'}: ${fmt(Math.abs(W - Fb) / 1e3, 2)} kN/m`, `Hand force ${W - Fb > 0 ? 'holding up' : 'pushing down'}: ${fmt(Math.abs(W - Fb) / 1e3, 2)} kN/m`), 12, 8 + 3 * 16)
  }

  return { view: v, hit: (x, y) => inside(scr, x, y) || (p.P > 0 && Math.abs(x - X(v, 0)) < 40 && y > Y(v, H - d + 0.5) && y < Y(v, H - d)) }
}

// ---------- Stabilitas ----------

export interface HeelStage {
  p: Params
  /** sudut miring (rad), + = ke kanan */
  phi: number
  t: number
}

export function drawHeel(ctx: Ctx, w: number, h: number, s: HeelStage): Layout {
  ctx.clearRect(0, 0, w, h)
  const { p } = s
  const m = stabModel(p)
  const out = outline(m.dim)
  const H = heightOf(m.dim)

  // jari-jari terhadap G menentukan skala
  let r = 0
  for (const [x, y] of out) r = Math.max(r, Math.hypot(x - m.G[0], y - m.G[1]))
  if (p.lp > 0) r = Math.max(r, Math.hypot(m.load[0] - m.G[0], m.load[1] - m.G[1]) + 0.2)
  const sc = Math.min(w / (2.3 * r), h / (2.5 * r))
  // muka air di y = 0 layar-dunia; G di x = 0
  const st = heelState(out, m.G, s.phi, m.Ad, p.rho, p.g, 4)
  const yw = st.yw
  const v: View = { ox: w / 2, oy: h * 0.5 + 0.1 * r * sc, sc }
  const tr = (q: Pt): [number, number] => [X(v, q[0]), Y(v, q[1] - yw)]
  const scr = st.poly.map(tr)

  ctx.fillStyle = WATER
  ctx.fillRect(0, Y(v, 0), w, h - Y(v, 0))

  // beban samping & badan
  const hullCol = bodyColor(Math.max(300, p.rho * p.s * 1.4))
  ctx.fillStyle = hullCol
  tracePoly(ctx, scr)
  ctx.fill()
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, Y(v, 0), w, h - Y(v, 0))
  ctx.clip()
  ctx.fillStyle = WATER_OVER
  tracePoly(ctx, scr)
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 1.8
  tracePoly(ctx, scr)
  ctx.stroke()
  waveLine(ctx, 0, w, Y(v, 0), s.t)

  let loadScr: [number, number] | null = null
  if (p.lp > 0) {
    const [lq] = rotateAbout([m.load], m.G, s.phi)
    loadScr = tr(lq)
    const bw = Math.max(10, 0.1 * p.Bs * sc * (1 + 2 * p.lp))
    ctx.save()
    ctx.translate(loadScr[0], loadScr[1])
    ctx.rotate(s.phi)
    ctx.fillStyle = C.red
    ctx.fillRect(-bw / 2, -bw, bw, bw)
    ctx.restore()
  }

  // titik G, B, M
  const th = stabilityTheory(m.dim, m.Ad, m.G[1])
  const Gs = tr([0, 0])
  const Bw = st.B
  const Bs = tr(Bw)
  // garis kerja berat (lewat G) dan gaya apung (lewat B)
  ctx.setLineDash([4, 3])
  ctx.lineWidth = 1
  ctx.strokeStyle = C.red
  ctx.beginPath()
  ctx.moveTo(Gs[0], Gs[1] - 1.1 * r * sc * 0.5)
  ctx.lineTo(Gs[0], Gs[1] + 1.1 * r * sc * 0.5)
  ctx.stroke()
  ctx.strokeStyle = C.navy
  ctx.beginPath()
  ctx.moveTo(Bs[0], Bs[1] - 1.1 * r * sc * 0.6)
  ctx.lineTo(Bs[0], Bs[1] + 1.1 * r * sc * 0.4)
  ctx.stroke()
  ctx.setLineDash([])

  // metasentrum (titik pada sumbu badan di KM; berarti untuk φ kecil)
  const KMpt: Pt = [0, th.KM]
  const [Mw] = rotateAbout([KMpt], m.G, s.phi)
  const Ms = tr(Mw)
  const showM = Math.abs(s.phi) < (25 * Math.PI) / 180 && th.BM > 0
  if (showM) {
    ctx.strokeStyle = C.greenSoft
    ctx.lineWidth = 1
    ctx.setLineDash([2, 3])
    ctx.beginPath()
    ctx.moveTo(Bs[0], Bs[1])
    ctx.lineTo(Ms[0], Ms[1])
    ctx.stroke()
    ctx.setLineDash([])
    dot(ctx, Ms[0], Ms[1], C.green, 'M', 8, -6)
  }
  dot(ctx, Gs[0], Gs[1], C.red, 'G', -20, -6)
  dot(ctx, Bs[0], Bs[1], C.navy, 'B', 8, 6)

  // panah W dan Fb dan lengan GZ
  const al = Math.min(60, h * 0.12)
  arrow(ctx, Gs[0], Gs[1], Gs[0], Gs[1] + al, C.red)
  arrow(ctx, Bs[0], Bs[1], Bs[0], Bs[1] - al, C.navy)
  if (Math.abs(st.GZ) * sc > 4) {
    const yz = Gs[1] - 0.18 * r * sc
    ctx.strokeStyle = C.orange
    ctx.fillStyle = C.orange
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(Gs[0], yz)
    ctx.lineTo(Bs[0], yz)
    ctx.stroke()
    ctx.font = FONT_B
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    const lab = `GZ = ${fmt(st.GZ, 3)} m`
    const tw = ctx.measureText(lab).width + 8
    ctx.fillStyle = 'rgba(255,255,255,0.85)'
    ctx.fillRect((Gs[0] + Bs[0]) / 2 - tw / 2, yz - 20, tw, 16)
    ctx.fillStyle = C.orange
    ctx.fillText(lab, (Gs[0] + Bs[0]) / 2, yz - 5)
  }

  // legenda
  const deg = (s.phi * 180) / Math.PI
  ctx.font = FONT_B
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  const state = Math.abs(deg) > 90 ? t('TERGULING', 'CAPSIZED') : th.GM > 0 ? t('stabil (GM > 0)', 'stable (GM > 0)') : t('GM < 0: tegak tidak stabil', 'GM < 0: upright unstable')
  const lines: [string, string][] = [
    [`φ = ${fmt(deg, 1)}°`, C.ink],
    [`GM = ${fmt(th.GM, 3)} m — ${state}`, th.GM > 0 && Math.abs(deg) <= 90 ? C.green : C.red],
    [t(`Momen penegak = ${fmt((st.GZ * st.Fy) / 1e3, 1)} kN·m/m`, `Righting moment = ${fmt((st.GZ * st.Fy) / 1e3, 1)} kN·m/m`), C.orange],
  ]
  lines.forEach(([tx, col], i) => {
    ctx.fillStyle = col
    ctx.fillText(tx, 12, 8 + i * 16)
  })
  ctx.font = FONT
  ctx.fillStyle = C.mute
  ctx.textAlign = 'right'
  ctx.fillText(t(`tinggi H = ${fmt(H, 2)} m`, `height H = ${fmt(H, 2)} m`), w - 12, 8)

  return { view: v, pivot: Gs, hit: (x, y) => inside(scr, x, y) }
}
