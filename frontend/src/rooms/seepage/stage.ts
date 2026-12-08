// Panggung & grafik Room Seepage.
import { chart, fmt } from '../../lab/chart'
import { arrow } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import { contour, DN, DX, UP, upliftProfile, type Field, type Weir } from './seep'
import type { Params, Tab } from './model'
import { t } from '../../i18n'

type Ctx = CanvasRenderingContext2D
export interface Sweep {
  xs: number[]
  q: number[] // q/(kΔH)
  fs: number[]
  label: string
}
export interface In {
  tab: Tab
  p: Params
  w: Weir
  f: Field
  iexit: number
  icr: number
  sweepU: Sweep
  sweepT: Sweep
  sweepD: Sweep
}
const WATER = '#4f9bc7'
const SOIL = '#e3d3a1'

function text(ctx: Ctx, s: string, x: number, y: number, o: { color?: string; align?: CanvasTextAlign; bold?: boolean } = {}) {
  ctx.font = o.bold ? FONT_B : FONT
  ctx.fillStyle = o.color ?? C.ink
  ctx.textAlign = o.align ?? 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(s, x, y)
}

export function drawStage(ctx: Ctx, w: number, h: number, i: In) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  const { p, w: wr, f } = i
  const Wm = UP + wr.b + DN
  const hAbove = 8.5
  const sc = Math.min((w - 40) / Wm, (h - 60) / (wr.T + hAbove))
  const ox = (w - Wm * sc) / 2
  const oy = 20 + hAbove * sc // y permukaan tanah
  const X = (x: number) => ox + x * sc
  const Y = (z: number) => oy + z * sc // z ke bawah
  // tanah
  ctx.fillStyle = SOIL
  ctx.fillRect(X(0), Y(0), Wm * sc, wr.T * sc)
  // air
  ctx.fillStyle = 'rgba(79,155,199,0.35)'
  ctx.fillRect(X(0), Y(-wr.Hu), UP * sc, wr.Hu * sc)
  ctx.fillRect(X(UP + wr.b), Y(-wr.Hd), DN * sc, wr.Hd * sc)
  ctx.strokeStyle = WATER
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(X(0), Y(-wr.Hu))
  ctx.lineTo(X(UP), Y(-wr.Hu))
  ctx.moveTo(X(UP + wr.b), Y(-wr.Hd))
  ctx.lineTo(X(Wm), Y(-wr.Hd))
  ctx.stroke()
  ctx.lineWidth = 1
  // kontur
  const nxn = f.nx + 1
  const nyn = f.ny + 1
  const dH = wr.Hu - wr.Hd
  const sf = f.q / dH
  const nd = p.nf / sf // jumlah penurunan tinggi agar sel persegi
  const faint = i.tab === 'angkat'
  ctx.lineWidth = faint ? 1 : 1.4
  ctx.strokeStyle = faint ? 'rgba(13,48,75,0.25)' : C.navy
  ctx.beginPath()
  for (let k = 1; k < nd - 1e-6; k++) {
    for (const [a, b, c, d] of contour(f.hn, nxn, nyn, wr.Hd + (dH * k) / nd)) {
      ctx.moveTo(X(a * DX), Y(b * DX))
      ctx.lineTo(X(c * DX), Y(d * DX))
    }
  }
  ctx.stroke()
  ctx.strokeStyle = faint ? 'rgba(237,141,59,0.35)' : C.orange
  ctx.beginPath()
  for (let k = 1; k < p.nf; k++) {
    for (const [a, b, c, d] of contour(f.psi, nxn, nyn, k / p.nf)) {
      ctx.moveTo(X(a * DX), Y(b * DX))
      ctx.lineTo(X(c * DX), Y(d * DX))
    }
  }
  ctx.stroke()
  // bendung dan turap
  ctx.fillStyle = C.steel
  ctx.fillRect(X(UP), Y(-1.6), wr.b * sc, 1.6 * sc)
  ctx.fillStyle = '#7b8490'
  ctx.fillRect(X(UP), Y(-1.6), wr.b * sc, 3)
  ctx.fillStyle = C.block
  if (wr.su > 0) ctx.fillRect(X(UP) - 2, Y(0), 4, wr.su * sc)
  if (wr.sd > 0) ctx.fillRect(X(UP + wr.b) - 2, Y(0), 4, wr.sd * sc)
  ctx.strokeStyle = C.steel
  ctx.strokeRect(X(0), Y(0), Wm * sc, wr.T * sc)
  // dimensi
  text(ctx, `Hu = ${fmt(wr.Hu, 1)} m`, X(2), Y(-wr.Hu) - 9, { color: WATER, bold: true })
  text(ctx, `Hd = ${fmt(wr.Hd, 1)} m`, X(Wm - 2), Y(-Math.max(wr.Hd, 0.4)) - 9, { color: WATER, bold: true, align: 'right' })
  text(ctx, `b = ${fmt(wr.b, 0)} m`, X(UP + wr.b / 2), Y(-1.6) - 9, { align: 'center', color: C.steel, bold: true })
  text(ctx, t('dasar kedap', 'impermeable base'), X(Wm / 2), Y(wr.T) + 12, { align: 'center', color: C.mute })
  if (!faint) {
    text(ctx, t(`Nf = ${p.nf} pipa aliran, ΔH = ${fmt(dH, 1)} m`, `Nf = ${p.nf} flow channels, ΔH = ${fmt(dH, 1)} m`), X(Wm) - 4, Y(wr.T) - 12, { align: 'right', color: C.navy, bold: true })
    text(ctx, t('biru: ekipotensial · oranye: garis aliran', 'blue: equipotentials · orange: flow lines'), X(2), Y(wr.T) - 12, { color: C.mute })
    return
  }
  // gaya angkat: diagram tinggi tekan di bawah dasar bendung
  const prof = upliftProfile(f, wr)
  const lenPerM = Math.min(sc * 0.55, 34)
  ctx.fillStyle = 'rgba(181,69,47,0.22)'
  ctx.strokeStyle = C.red
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(X(UP), Y(0))
  prof.forEach((q) => ctx.lineTo(X(UP + q.x), Y(0) + q.h * lenPerM))
  ctx.lineTo(X(UP + wr.b), Y(0))
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  for (let k = 0; k < prof.length; k += 3) arrow(ctx, X(UP + prof[k].x), Y(0) + prof[k].h * lenPerM, X(UP + prof[k].x), Y(0) + 2, C.red, 1.3)
  text(ctx, t('gaya angkat U', 'uplift force U'), X(UP + wr.b / 2), Y(0) + Math.max(...prof.map((q) => q.h)) * lenPerM + 14, { align: 'center', color: C.red, bold: true })
  // gradien keluar
  const xe = UP + wr.b + 0.5
  arrow(ctx, X(xe), Y(1.6), X(xe), Y(0.1), C.green, 2.4)
  text(ctx, t(`i keluar ≈ ${fmt(i.iexit, 2)} · icr = ${fmt(i.icr, 2)}`, `exit i ≈ ${fmt(i.iexit, 2)} · icr = ${fmt(i.icr, 2)}`), X(xe) + 8, Y(1.4), { color: C.green, bold: true })
}

export function drawChart(ctx: Ctx, w: number, h: number, i: In) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  const split = w > 560
  const wl = split ? w * 0.5 : w
  const { w: wr, f } = i
  if (i.tab === 'jaring') {
    const s = i.sweepU
    chart(ctx, 0, 0, wl, h, {
      x: [0, 6],
      y: [0, Math.max(...s.q) * 1.15],
      xlabel: t('kedalaman turap hulu su (m)', 'upstream sheet pile depth su (m)'),
      ylabel: t('faktor bentuk q / (k ΔH)', 'shape factor q / (k ΔH)'),
      series: [{ pts: s.xs.map((x, k) => [x, s.q[k]] as [number, number]), color: C.navy, width: 2.5 }],
      dots: [{ x: wr.su, y: f.q / (wr.Hu - wr.Hd), color: C.red, r: 5 }],
    })
    if (split) {
      const s2 = i.sweepT
      chart(ctx, wl, 0, w - wl, h, {
        x: [6, 16],
        y: [0, Math.max(...s2.q) * 1.15],
        xlabel: t('ketebalan lapisan permeabel T (m)', 'permeable layer thickness T (m)'),
        ylabel: t('faktor bentuk q / (k ΔH)', 'shape factor q / (k ΔH)'),
        series: [{ pts: s2.xs.map((x, k) => [x, s2.q[k]] as [number, number]), color: C.green, width: 2.5 }],
        dots: [{ x: wr.T, y: f.q / (wr.Hu - wr.Hd), color: C.red, r: 5 }],
      })
    }
    return
  }
  const prof = upliftProfile(f, wr)
  const lin: [number, number][] = [[0, wr.Hu], [wr.b, wr.Hd]]
  chart(ctx, 0, 0, wl, h, {
    x: [0, wr.b],
    y: [0, wr.Hu * 1.1],
    xlabel: t('x di dasar bendung dari tumit hulu (m)', 'x along weir base from upstream toe (m)'),
    ylabel: t('tinggi tekan di dasar (m)', 'pressure head at base (m)'),
    series: [
      { pts: prof.map((q) => [q.x, q.h] as [number, number]), color: C.red, label: t('hasil jaring', 'flow-net result'), width: 2.5 },
      { pts: lin, color: C.mute, label: t('linier (Bligh)', 'linear (Bligh)'), width: 1.6, dash: [6, 4] },
    ],
  })
  if (split) {
    const s = i.sweepD
    chart(ctx, wl, 0, w - wl, h, {
      x: [0, 6],
      y: [0, Math.min(8, Math.max(...s.fs, 1.2) * 1.1)],
      xlabel: t('kedalaman turap hilir sd (m)', 'downstream sheet pile depth sd (m)'),
      ylabel: t('faktor aman piping FS = icr / i', 'piping safety factor FS = icr / i'),
      series: [{ pts: s.xs.map((x, k) => [x, Math.min(8, s.fs[k])] as [number, number]), color: C.green, width: 2.5 }],
      hmarks: [{ v: 1, color: C.red, label: 'FS = 1' }, { v: 2, color: C.orange, label: 'FS = 2' }],
      dots: [{ x: wr.sd, y: Math.min(8, i.icr / i.iexit), color: C.red, r: 5 }],
    })
  }
}
