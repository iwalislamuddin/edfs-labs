// Panggung Room Hysteresis: kolom kantilever dengan sendi plastis di dasar,
// didorong aktuator (uji siklik) atau memikul massa di atas tanah bergempa. Diagram momen di samping kolom.
import { arrow, hatchH, hatchV } from '../../lab/draw'
import { fmt } from '../../lab/chart'
import { C, FONT, FONT_B } from '../../lab/theme'
import { t } from '../../i18n'

type Ctx = CanvasRenderingContext2D

export interface StageInput {
  /** Simpangan puncak (m) dan bagian elastisnya F/k (m). */
  u: number
  ue: number
  /** Gaya geser (kN), gaya leleh (kN), tinggi kolom (m). */
  V: number
  Vy: number
  L: number
  /** Sedang di selubung pasca-leleh / pernah leleh. */
  yielding: boolean
  yielded: boolean
  /** Skala tampilan simpangan (px/m). */
  scale: number
  mode: 'actuator' | 'mass'
  /** Perpindahan tanah (m, mode massa). */
  dg?: number
}

export function drawStage(ctx: Ctx, w: number, h: number, s: StageInput) {
  ctx.clearRect(0, 0, w, h)
  const yb = h - 46
  const Hc = Math.min(h - 110, 230)
  const dgPx = (s.dg ?? 0) * s.scale
  const x0 = w * 0.42 + dgPx
  const ut = s.u * s.scale
  const ueP = s.ue * s.scale
  const upP = ut - ueP

  // tanah / lantai kuat
  ctx.fillStyle = '#f4f2ec'
  ctx.fillRect(0, yb, w, h - yb)
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(0, yb)
  ctx.lineTo(w, yb)
  ctx.stroke()
  if (s.mode === 'mass') {
    ctx.save()
    ctx.translate(dgPx % 12, 0)
    hatchH(ctx, -12, w + 12, yb, 1)
    ctx.restore()
  } else hatchH(ctx, 0, w, yb, 1)

  // fondasi
  ctx.fillStyle = C.block
  ctx.fillRect(x0 - 34, yb - 14, 68, 14)

  // kolom terdeformasi: bagian elastis (kurva kantilever) + rotasi kaku di sendi plastis
  const xAt = (eta: number) => x0 + (ueP * (3 * eta * eta - eta * eta * eta)) / 2 + upP * eta
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 9
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (let i = 0; i <= 24; i++) {
    const e = i / 24
    const x = xAt(e)
    const y = yb - 14 - e * (Hc - 14)
    if (i) ctx.lineTo(x, y)
    else ctx.moveTo(x, y)
  }
  ctx.stroke()
  ctx.lineCap = 'butt'
  const xt = xAt(1)
  const yt = yb - Hc

  // sendi plastis
  ctx.beginPath()
  ctx.arc(x0, yb - 22, 7, 0, 2 * Math.PI)
  if (s.yielding) {
    ctx.fillStyle = C.red
    ctx.fill()
  } else {
    ctx.fillStyle = '#fff'
    ctx.fill()
    ctx.strokeStyle = s.yielded ? C.orange : C.mute
    ctx.lineWidth = 2
    ctx.stroke()
  }

  ctx.font = FONT_B
  if (s.mode === 'mass') {
    ctx.fillStyle = C.block
    ctx.fillRect(xt - 34, yt - 20, 68, 22)
    ctx.fillStyle = '#fff'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('m', xt, yt - 9)
  } else {
    // dinding reaksi + aktuator
    const xw = Math.min(w - 130, x0 + 330)
    ctx.fillStyle = '#e4e2da'
    ctx.fillRect(xw, yt - 70, 34, yb - (yt - 70))
    ctx.strokeStyle = C.ink
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(xw, yt - 70)
    ctx.lineTo(xw, yb)
    ctx.stroke()
    hatchV(ctx, xw, yt - 70, yb, 1)
    const cylL = Math.min(120, (xw - xt) * 0.5)
    ctx.fillStyle = C.navy
    ctx.fillRect(xw - cylL, yt - 9, cylL, 18)
    ctx.strokeStyle = C.steel
    ctx.lineWidth = 5
    ctx.beginPath()
    ctx.moveTo(xw - cylL, yt)
    ctx.lineTo(xt + 8, yt)
    ctx.stroke()
    ctx.fillStyle = C.ink
    ctx.fillRect(xt - 6, yt - 10, 14, 20)
    ctx.fillStyle = C.mute
    ctx.font = FONT
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText(t('aktuator', 'actuator'), xw - cylL / 2, yt - 12)
  }

  // panah gaya geser di puncak (arah gaya pada kolom)
  const len = Math.max(-80, Math.min(80, (s.V / s.Vy) * 55))
  if (Math.abs(len) > 4) {
    const y = s.mode === 'mass' ? yt - 34 : yt - 26
    arrow(ctx, xt - len / 2, y, xt + len / 2, y, C.red, 2.5)
    ctx.fillStyle = C.red
    ctx.font = FONT_B
    ctx.textAlign = 'center'
    ctx.textBaseline = 'bottom'
    ctx.fillText(`V = ${fmt(s.V, 0)} kN`, xt, y - 8)
  }

  // diagram momen (M = V·(L − y)), batas Mp putus-putus
  const xm = Math.max(70, x0 - 150 - Math.max(0, -dgPx))
  const wm = 48
  const M = s.V * s.L
  const Mp = s.Vy * s.L
  const ybm = yb - 14
  ctx.strokeStyle = C.mute
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.moveTo(xm, ybm)
  ctx.lineTo(xm, yt)
  ctx.stroke()
  ctx.setLineDash([4, 3])
  for (const sg of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(xm + sg * wm, ybm)
    ctx.lineTo(xm, yt)
    ctx.stroke()
  }
  ctx.setLineDash([])
  const wb = Math.max(-1.6, Math.min(1.6, M / Mp)) * wm
  ctx.fillStyle = s.yielding ? 'rgba(181,69,47,0.35)' : 'rgba(237,141,59,0.3)'
  ctx.strokeStyle = s.yielding ? C.red : C.orange
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(xm, yt)
  ctx.lineTo(xm + wb, ybm)
  ctx.lineTo(xm, ybm)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = C.ink
  ctx.font = FONT
  ctx.textAlign = 'center'
  ctx.textBaseline = 'top'
  ctx.fillText(`M = ${fmt(M, 0)} kNm`, xm, ybm + 18)
  ctx.fillStyle = C.mute
  ctx.textBaseline = 'bottom'
  ctx.fillText(t('momen kolom', 'column moment'), xm, yt - 6)
  ctx.textAlign = 'left'
  ctx.fillText(`±Mp`, xm + wm + 3, ybm - 2)

  // keterangan sendi
  ctx.font = FONT
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = s.yielding ? C.red : s.yielded ? C.orange : C.mute
  const lbl = s.yielding ? t('sendi plastis aktif', 'plastic hinge active') : s.yielded ? t('pernah leleh', 'has yielded') : t('elastis', 'elastic')
  ctx.fillText(lbl, x0 + 40, yb - 22)
}

/** Skala px/m agar simpangan `amp` tampil ±`frac`·lebar. */
export const targetScale = (w: number, amp: number, frac = 0.16) => Math.min(8000, (w * frac) / Math.max(amp, 1e-4))
