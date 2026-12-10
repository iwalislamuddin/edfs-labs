// Panggung Room Sloshing: tangki berisi air (meja getar / tanah) dan gedung dengan kolam di atap.
import { fmt } from '../../lab/chart'
import { dimH, dimV, hatchH, spring } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import { t } from '../../i18n'

type Ctx = CanvasRenderingContext2D

const WATER = 'rgba(31,111,139,0.30)'
const WATER_LINE = '#1f6f8b'

export interface TankDraw {
  L: number
  h: number
  fb: number
  /** Bilangan gelombang dan amplitudo modal permukaan (m). */
  ks: number[]
  betas: number[]
  /** Perpindahan meja/tanah (m). */
  ug: number
  /** Pembesaran gambar: gerak horizontal dan elevasi gelombang. */
  xk: number
  yk: number
  ground: 'meja' | 'tanah'
  /** Model mekanis ekuivalen (inset kanan): rasio massa, tinggi (m), simpangan m1 ternormalisasi −1…1. */
  mech?: { m0r: number; m1r: number; h0: number; h1: number; u1n: number }
  /** Tekanan hidrodinamik di dinding kiri: stasiun z (m, ≤ 0), p (Pa), nilai acuan untuk skala (Pa), satuan label. */
  press?: { z: number[]; p: number[]; ref: number; unit: 'Pa' | 'kPa' }
}

const PRESS_W = 40 // lebar maksimum diagram tekanan (px)

const cm = (v: number) => `${v >= 0 ? '+' : ''}${fmt(v * 100, 1)} cm`

/** Skala geometri tangki (px/m) — dipakai juga oleh tab untuk memilih pembesaran gambar. */
export function tankScale(w: number, H: number, L: number, h: number, fb: number, mech: boolean) {
  const areaW = mech && w > 620 ? w - 210 : w
  return Math.min((areaW * 0.56) / L, (H * 0.55) / (h + fb))
}

export function drawTank(ctx: Ctx, w: number, H: number, o: TankDraw) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, H)
  const inset = !!o.mech && w > 620
  const areaW = inset ? w - 210 : w
  const cx = Math.round(areaW / 2)
  const gy = Math.round(H * 0.8)
  const s = tankScale(w, H, o.L, o.h, o.fb, !!o.mech)
  const dx = Math.max(-46, Math.min(46, o.ug * s * o.xk))
  const x0 = cx - (o.L * s) / 2 + dx
  const x1 = x0 + o.L * s
  const stillY = gy - o.h * s
  const topY = gy - (o.h + o.fb) * s

  // ---- tanah / meja getar ----
  if (o.ground === 'meja') {
    const fy = gy + 28
    hatchH(ctx, 20, areaW - 20, fy, 1)
    ctx.fillStyle = C.steel
    for (let x = 60; x < areaW - 30; x += 90) {
      ctx.beginPath()
      ctx.arc(x + dx / 2, fy - 7, 6, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.fillStyle = '#e9e6dc'
    ctx.fillRect(30 + dx, gy + 2, areaW - 60, 12)
    ctx.strokeStyle = C.ink
    ctx.lineWidth = 1.5
    ctx.strokeRect(30 + dx, gy + 2, areaW - 60, 12)
    ctx.fillStyle = C.orange
    ctx.font = FONT_B
    ctx.textAlign = 'right'
    ctx.textBaseline = 'middle'
    ctx.fillText(t('meja getar  ug(t)', 'shake table  ug(t)'), areaW - 40 + dx, gy + 8)
  } else {
    hatchH(ctx, 20, areaW - 20, gy + 3, 1)
    // penanda pada tanah yang ikut bergerak
    ctx.strokeStyle = C.orange
    ctx.lineWidth = 3
    ctx.beginPath()
    ctx.moveTo(cx + dx, gy + 4)
    ctx.lineTo(cx + dx, gy + 16)
    ctx.stroke()
    ctx.fillStyle = C.orange
    ctx.font = FONT_B
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    ctx.fillText('ug(t)', cx + dx + 6, gy + 18)
  }
  // garis acuan posisi awal
  ctx.save()
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = C.mute
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(cx, topY - 26)
  ctx.lineTo(cx, gy + 18)
  ctx.stroke()
  ctx.restore()

  // ---- air ----
  const N = 80
  let spillL = false
  let spillR = false
  const eta = (xi: number) => {
    let e = 0
    for (let i = 0; i < o.ks.length; i++) e += o.betas[i] * Math.cos(o.ks[i] * xi)
    return e
  }
  const eL = eta(0)
  const eR = eta(o.L)
  if (eL > o.fb) spillL = true
  if (eR > o.fb) spillR = true
  ctx.beginPath()
  ctx.moveTo(x0, gy)
  for (let i = 0; i <= N; i++) {
    const xi = (i / N) * o.L
    const y = Math.max(topY, Math.min(gy - 1, stillY - eta(xi) * s * o.yk))
    ctx.lineTo(x0 + xi * s, y)
  }
  ctx.lineTo(x1, gy)
  ctx.closePath()
  ctx.fillStyle = WATER
  ctx.fill()
  ctx.beginPath()
  for (let i = 0; i <= N; i++) {
    const xi = (i / N) * o.L
    const y = Math.max(topY, Math.min(gy - 1, stillY - eta(xi) * s * o.yk))
    if (i) ctx.lineTo(x0 + xi * s, y)
    else ctx.moveTo(x0 + xi * s, y)
  }
  ctx.strokeStyle = WATER_LINE
  ctx.lineWidth = 2
  ctx.stroke()
  // muka air diam
  ctx.save()
  ctx.setLineDash([5, 4])
  ctx.strokeStyle = C.greenSoft
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(x0, stillY)
  ctx.lineTo(x1, stillY)
  ctx.stroke()
  ctx.restore()

  // ---- dinding tangki ----
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 4
  ctx.lineJoin = 'miter'
  ctx.beginPath()
  ctx.moveTo(x0 - 2, topY)
  ctx.lineTo(x0 - 2, gy)
  ctx.lineTo(x1 + 2, gy)
  ctx.lineTo(x1 + 2, topY)
  ctx.stroke()

  // ---- tekanan hidrodinamik di kedua dinding ----
  // Dinding kanan bertanda berlawanan, sehingga kedua diagram bergeser ke arah yang sama di layar:
  // keluar dinding = tekanan bertambah (oranye), masuk ke air = tekanan berkurang (abu-abu).
  const pad = o.press ? PRESS_W + 6 : 0
  if (o.press && o.press.ref > 0) {
    const pr = o.press
    const kp = PRESS_W / pr.ref
    const off = (j: number) => Math.max(-PRESS_W - 4, Math.min(PRESS_W + 4, -pr.p[j] * kp))
    const yj = (j: number) => stillY - pr.z[j] * s
    const base = pr.p[pr.p.length - 1]
    for (const side of [0, 1]) {
      const xw = side ? x1 + 4 : x0 - 4
      // dua lintasan: bagian di luar dinding (tekanan bertambah) dan bagian di dalam (berkurang)
      for (const outside of [true, false]) {
        ctx.save()
        ctx.beginPath()
        const toLeft = side ? !outside : outside
        ctx.rect(toLeft ? xw - PRESS_W - 8 : xw, stillY - 2, PRESS_W + 8, o.h * s + 4)
        ctx.clip()
        ctx.beginPath()
        ctx.moveTo(xw, yj(0))
        for (let j = 0; j < pr.z.length; j++) ctx.lineTo(xw + off(j), yj(j))
        ctx.lineTo(xw, yj(pr.z.length - 1))
        ctx.closePath()
        ctx.fillStyle = outside ? 'rgba(237,141,59,0.28)' : 'rgba(91,100,112,0.22)'
        ctx.fill()
        ctx.strokeStyle = outside ? C.orange : C.steel
        ctx.lineWidth = 1.5
        ctx.stroke()
        ctx.lineWidth = 1
        ctx.beginPath()
        for (let j = 2; j < pr.z.length; j += 2) {
          ctx.moveTo(xw, yj(j))
          ctx.lineTo(xw + off(j), yj(j))
        }
        ctx.stroke()
        ctx.restore()
      }
    }
    const sc = pr.unit === 'kPa' ? 1000 : 1
    const lab = (v: number) => `${t('p dasar', 'p base')} ${v >= 0 ? '+' : ''}${fmt(v / sc, pr.unit === 'kPa' ? 2 : 0)} ${pr.unit}`
    ctx.font = FONT_B
    ctx.textBaseline = 'bottom'
    ctx.textAlign = 'right'
    ctx.fillStyle = base > 0 ? C.orange : C.steel
    ctx.fillText(lab(base), x0 - 8, topY - 6)
    ctx.textAlign = 'left'
    ctx.fillStyle = base < 0 ? C.orange : C.steel
    ctx.fillText(lab(-base), x1 + 8, topY - 6)
  }

  // ---- ukuran & label ----
  dimH(ctx, x0, x1, topY - 22, `L = ${fmt(o.L, 2)} m`, C.mute)
  dimV(ctx, x1 + 18 + pad, gy, stillY, `h = ${fmt(o.h, 2)} m`, C.mute)
  dimV(ctx, x1 + 18 + pad, stillY, topY, `fb = ${fmt(o.fb, 2)} m`, C.mute)
  ctx.font = FONT_B
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'right'
  ctx.fillStyle = spillL ? C.red : WATER_LINE
  ctx.fillText(`η = ${cm(eL)}`, x0 - 12 - pad, Math.max(topY + 8, Math.min(gy - 8, stillY - eL * s * o.yk)))
  if (spillL || spillR) {
    ctx.fillStyle = C.red
    ctx.textAlign = spillL ? 'right' : 'left'
    ctx.fillText(t('melimpah!', 'overtopping!'), spillL ? x0 - 12 : x1 + 12, topY - (o.press ? 28 : 8))
  }
  ctx.font = FONT
  ctx.fillStyle = C.mute
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  const notes: string[] = []
  if (o.yk > 1) notes.push(t(`gelombang ×${o.yk}`, `wave ×${o.yk}`))
  if (o.xk > 1) notes.push(o.ground === 'meja' ? t(`gerak meja ×${o.xk}`, `table motion ×${o.xk}`) : t(`gerak tanah ×${o.xk}`, `ground motion ×${o.xk}`))
  if (notes.length) ctx.fillText(t('Skala gambar: ', 'Drawing scale: ') + notes.join(' · '), 12, 10)

  if (inset && o.mech) drawMech(ctx, w - 196, Math.round(H * 0.27), 170, Math.round(H * 0.5), o)
}

/** Model mekanis ekuivalen: massa impulsif m0 kaku + massa konvektif m1 berpegas. */
function drawMech(ctx: Ctx, x: number, y: number, bw: number, bh: number, o: TankDraw) {
  const m = o.mech!
  const yb = y + bh
  const sy = bh / (o.h + o.fb)
  ctx.font = FONT
  ctx.fillStyle = C.mute
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.fillText(t('model mekanis ekuivalen', 'equivalent mechanical model'), x + bw / 2, y - 8)
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(x, yb)
  ctx.lineTo(x + bw, yb)
  ctx.lineTo(x + bw, y)
  ctx.stroke()
  // m0: terikat kaku ke dinding
  const s0 = Math.max(16, Math.min(60, 64 * Math.sqrt(m.m0r)))
  const y0 = Math.min(yb - s0 / 2 - 2, yb - m.h0 * sy)
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(x, y0)
  ctx.lineTo(x + bw, y0)
  ctx.stroke()
  ctx.fillStyle = C.block
  ctx.fillRect(x + bw / 2 - s0 / 2, y0 - s0 / 2, s0, s0)
  // m1: berpegas ke kedua dinding
  const s1 = Math.max(16, Math.min(60, 64 * Math.sqrt(m.m1r)))
  const y1 = Math.max(y + s1 / 2 + 2, Math.min(y0 - s0 / 2 - s1 / 2 - 6, yb - m.h1 * sy))
  const xc = x + bw / 2 + m.u1n * 18
  spring(ctx, x, y1, xc - s1 / 2, y1, 6, 6)
  spring(ctx, xc + s1 / 2, y1, x + bw, y1, 6, 6)
  ctx.fillStyle = WATER_LINE
  ctx.fillRect(xc - s1 / 2, y1 - s1 / 2, s1, s1)
  ctx.fillStyle = '#fff'
  ctx.font = FONT_B
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('m₀', x + bw / 2, y0)
  ctx.fillText('m₁', xc, y1)
  ctx.font = FONT
  ctx.fillStyle = C.mute
  ctx.textBaseline = 'top'
  ctx.fillText(`m₀ = ${fmt(m.m0r * 100, 0)}% · m₁ = ${fmt(m.m1r * 100, 0)}%`, x + bw / 2, yb + 8)
  ctx.fillText(t('m₀ ikut tangki, m₁ berayun', 'm₀ moves with tank, m₁ sloshes'), x + bw / 2, yb + 24)
}

// ---- gedung dengan kolam di atap ----

export interface RoofDraw {
  /** Simpangan atap relatif tanah (m), dengan sloshing dan (opsional) air beku. */
  xs: number
  xf: number | null
  ug: number
  /** Skala simpangan (px/m). */
  sx: number
  L: number
  h: number
  /** Amplitudo modal permukaan mode 1 (m) dan pembesaran gelombang. */
  beta1: number
  yk: number
}

export function drawRoof(ctx: Ctx, w: number, H: number, o: RoofDraw) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, H)
  const gy = H - 44
  const bw = 124
  const bh = gy - 104
  const cx = Math.round(w / 2)
  const lim = (v: number) => Math.max(-w * 0.3, Math.min(w * 0.3, v))
  const dg = lim(o.ug * o.sx)
  const top = dg + lim(o.xs * o.sx)
  hatchH(ctx, 20, w - 20, gy, 1)
  // acuan
  ctx.save()
  ctx.setLineDash([4, 4])
  ctx.strokeStyle = C.mute
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(cx, 16)
  ctx.lineTo(cx, gy + 14)
  ctx.stroke()
  ctx.restore()

  const shape = (r: number) => Math.sin((Math.PI * r) / 2) // bentuk mode pertama
  const xAt = (r: number, tp: number) => dg + (tp - dg) * shape(r)
  const outline = (tp: number) => {
    ctx.beginPath()
    for (let i = 0; i <= 20; i++) {
      const r = i / 20
      const X = cx - bw / 2 + xAt(r, tp)
      if (i) ctx.lineTo(X, gy - r * bh)
      else ctx.moveTo(X, gy)
    }
    for (let i = 20; i >= 0; i--) {
      const r = i / 20
      ctx.lineTo(cx + bw / 2 + xAt(r, tp), gy - r * bh)
    }
    ctx.closePath()
  }
  // bayangan: gedung dengan air beku
  if (o.xf !== null) {
    ctx.save()
    ctx.setLineDash([6, 4])
    ctx.strokeStyle = C.orange
    ctx.lineWidth = 1.5
    outline(dg + lim(o.xf * o.sx))
    ctx.stroke()
    ctx.restore()
  }
  outline(top)
  ctx.fillStyle = '#eef3f3'
  ctx.fill()
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 2
  ctx.stroke()
  // lantai
  ctx.strokeStyle = C.greenSoft
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let i = 1; i < 12; i++) {
    const r = i / 12
    const xo = xAt(r, top)
    ctx.moveTo(cx - bw / 2 + xo, gy - r * bh)
    ctx.lineTo(cx + bw / 2 + xo, gy - r * bh)
  }
  ctx.stroke()

  // tangki di atap
  const tw = bw * 0.84
  const th = 46
  const dp = 24
  const tx = cx + top - tw / 2
  const ry = gy - bh
  const N = 40
  const yOf = (i: number) => {
    const e = o.beta1 * Math.cos((Math.PI * i) / N) * (dp / o.h) * o.yk
    return Math.max(ry - th + 2, Math.min(ry - 3, ry - dp - e))
  }
  ctx.beginPath()
  ctx.moveTo(tx, ry)
  for (let i = 0; i <= N; i++) ctx.lineTo(tx + (i / N) * tw, yOf(i))
  ctx.lineTo(tx + tw, ry)
  ctx.closePath()
  ctx.fillStyle = WATER
  ctx.fill()
  ctx.beginPath()
  for (let i = 0; i <= N; i++) {
    if (i) ctx.lineTo(tx + (i / N) * tw, yOf(i))
    else ctx.moveTo(tx, yOf(0))
  }
  ctx.strokeStyle = WATER_LINE
  ctx.lineWidth = 2
  ctx.stroke()
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(tx - 1.5, ry - th)
  ctx.lineTo(tx - 1.5, ry)
  ctx.lineTo(tx + tw + 1.5, ry)
  ctx.lineTo(tx + tw + 1.5, ry - th)
  ctx.stroke()

  // label
  ctx.font = FONT_B
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = C.navy
  ctx.fillText(`x = ${cm(o.xs)}`, cx + bw / 2 + Math.max(top, 0) + 14, ry + 14)
  if (o.xf !== null) {
    ctx.fillStyle = C.orange
    ctx.fillText(t(`air beku: ${cm(o.xf)}`, `frozen water: ${cm(o.xf)}`), cx + bw / 2 + Math.max(top, 0) + 14, ry + 32)
  }
  ctx.fillStyle = WATER_LINE
  ctx.textAlign = 'right'
  ctx.fillText(`η = ${cm(o.beta1)}`, tx - 10, ry - dp)
  ctx.font = FONT
  ctx.fillStyle = C.mute
  ctx.textAlign = 'center'
  ctx.textBaseline = 'bottom'
  ctx.fillText(t(`kolam L = ${fmt(o.L, 1)} m, h = ${fmt(o.h, 2)} m`, `pool L = ${fmt(o.L, 1)} m, h = ${fmt(o.h, 2)} m`), cx + top, ry - th - 6)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText(t(`Skala gambar: simpangan diperbesar${o.yk > 1 ? ` · gelombang ×${o.yk}` : ''}`, `Drawing scale: displacement exaggerated${o.yk > 1 ? ` · wave ×${o.yk}` : ''}`), 12, 10)
  ctx.fillStyle = C.orange
  ctx.font = FONT_B
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.fillText('ug(t)', cx + bw / 2 + dg + 8, gy + 14)
}
