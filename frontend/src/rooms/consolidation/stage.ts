// Panggung & grafik Room Consolidation.
import { chart, fmt, type Series } from '../../lab/chart'
import { arrow } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import { hdrOf, settleFinal, timeForU, tvForU, tvOf, uAvg, uRatio, voidAt } from './consol'
import { soilOf, type Params, type Tab } from './model'
import { t } from '../../i18n'

type Ctx = CanvasRenderingContext2D
export interface In {
  tab: Tab
  p: Params
}
const WATER = '#4f9bc7'
const SAND = '#e3d3a1'
const CLAY = '#a89279'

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
  if (i.tab === 'elog') elogStage(ctx, w, h, i)
  else layerStage(ctx, w, h, i)
}

function layerStage(ctx: Ctx, w: number, h: number, { p }: In) {
  const s = soilOf(p)
  const hdr = hdrOf(p.H, p.ganda === 1)
  const tv = tvOf(p.cv, p.t, hdr)
  const U = uAvg(tv)
  const Sf = settleFinal(s)
  const St = U * Sf
  const top = 90
  const bot = h - 50
  const cx = 30
  const cw = Math.min(170, w * 0.3)
  const sandH = 26
  const clayTop = top + sandH
  const clayBot = bot - (p.ganda ? sandH : 0)
  const Y = (z: number) => clayTop + (z / p.H) * (clayBot - clayTop)
  // lapisan pasir + lempung
  ctx.fillStyle = SAND
  ctx.fillRect(cx, top, cw, sandH)
  if (p.ganda) ctx.fillRect(cx, clayBot, cw, sandH)
  ctx.fillStyle = CLAY
  ctx.fillRect(cx, clayTop, cw, clayBot - clayTop)
  ctx.strokeStyle = C.steel
  ctx.strokeRect(cx, top, cw, bot - top)
  text(ctx, t('Pasir (drainase)', 'Sand (drainage)'), cx + cw / 2, top + sandH / 2, { align: 'center', color: C.block })
  if (p.ganda) text(ctx, t('Pasir (drainase)', 'Sand (drainage)'), cx + cw / 2, clayBot + sandH / 2, { align: 'center', color: C.block })
  else text(ctx, t('Batuan kedap', 'Impermeable rock'), cx + cw / 2, bot + 12, { align: 'center', color: C.mute })
  text(ctx, t(`Lempung H = ${fmt(p.H, 1)} m`, `Clay H = ${fmt(p.H, 1)} m`), cx + cw / 2, (clayTop + clayBot) / 2, { align: 'center', bold: true, color: C.block })
  // beban
  for (let k = 0; k < 6; k++) arrow(ctx, cx + 14 + (k * (cw - 28)) / 5, top - 56, cx + 14 + (k * (cw - 28)) / 5, top - 6, C.red, 1.8)
  text(ctx, `Δσ = ${fmt(p.dq, 0)} kPa`, cx + cw / 2, top - 68, { align: 'center', bold: true, color: C.red })
  // penurunan (diperbesar agar terlihat)
  const exag = Math.max(1, Math.min(40, (0.15 * p.H) / Math.max(Sf, 1e-6)))
  const dy = Math.min((St * exag / p.H) * (clayBot - clayTop), (clayBot - clayTop) * 0.4)
  if (dy > 0.5) {
    ctx.strokeStyle = C.red
    ctx.setLineDash([5, 3])
    ctx.beginPath()
    ctx.moveTo(cx - 8, top + dy)
    ctx.lineTo(cx + cw, top + dy)
    ctx.stroke()
    ctx.setLineDash([])
  }
  text(ctx, `S(t) = ${fmt(St * 1000, 0)} mm`, cx + cw + 6, top + 8, { bold: true, color: C.red })
  text(ctx, t(`(digambar ×${fmt(exag, 0)})`, `(drawn ×${fmt(exag, 0)})`), cx + cw + 6, top + 24, { color: C.mute })

  // diagram isokron
  const dx0 = cx + cw + 90
  const dx1 = w - 28
  const X = (r: number) => dx0 + r * (dx1 - dx0)
  ctx.strokeStyle = C.grid
  for (let r = 0; r <= 1.0001; r += 0.25) {
    ctx.beginPath()
    ctx.moveTo(X(r), clayTop)
    ctx.lineTo(X(r), clayBot)
    ctx.stroke()
    text(ctx, fmt(r, 2), X(r), clayBot + 12, { align: 'center', color: C.mute })
  }
  text(ctx, 'u / u0', (dx0 + dx1) / 2, clayBot + 28, { align: 'center', color: C.mute })
  ctx.strokeStyle = C.mute
  ctx.strokeRect(dx0, clayTop, dx1 - dx0, clayBot - clayTop)
  text(ctx, 'z (m)', dx0 - 40, clayTop - 10, { color: C.mute })
  for (let k = 0; k <= 4; k++) text(ctx, fmt((k / 4) * p.H, 1), dx0 - 6, Y((k / 4) * p.H), { align: 'right', color: C.mute })
  const curve = (tvv: number): [number, number][] =>
    Array.from({ length: 101 }, (_, k) => {
      const z = (k / 100) * p.H
      return [X(uRatio(z / hdr, tvv)), Y(z)]
    })
  const draw = (pts: [number, number][], color: string, lw: number, dash: number[]) => {
    ctx.strokeStyle = color
    ctx.lineWidth = lw
    ctx.setLineDash(dash)
    ctx.beginPath()
    pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
    ctx.setLineDash([])
  }
  for (const tvf of [0.01, 0.03, 0.08, 0.2, 0.4, 0.8]) {
    draw(curve(tvf), '#b9c4ae', 1.2, [4, 3])
  }
  text(ctx, t('garis putus-putus: Tv = 0,01 · 0,03 · 0,08 · 0,2 · 0,4 · 0,8', 'dashed lines: Tv = 0.01 · 0.03 · 0.08 · 0.2 · 0.4 · 0.8'), dx0, clayBot + 44, { color: C.mute })
  if (p.t > 0) draw(curve(tv), C.navy, 2.8, [])
  else draw([[X(1), clayTop], [X(1), clayBot]], C.navy, 2.8, [])
  ctx.fillStyle = C.ink
  ctx.font = FONT_B
  text(ctx, t(`t = ${fmt(p.t, 2)} th · Tv = ${fmt(tv, 3)} · U = ${fmt(U * 100, 1)} %`, `t = ${fmt(p.t, 2)} yr · Tv = ${fmt(tv, 3)} · U = ${fmt(U * 100, 1)} %`), dx0, top - 10, { bold: true, color: C.navy })
  ctx.strokeStyle = WATER
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(dx0, clayTop)
  ctx.lineTo(dx1, clayTop)
  if (p.ganda) {
    ctx.moveTo(dx0, clayBot)
    ctx.lineTo(dx1, clayBot)
  }
  ctx.stroke()
  ctx.lineWidth = 1
  text(ctx, t('batas drainase (u = 0)', 'drainage boundary (u = 0)'), dx1, clayTop - 8, { align: 'right', color: WATER })
}

function elogStage(ctx: Ctx, w: number, h: number, { p }: In) {
  const s = soilOf(p)
  const xs = Math.log10(p.s0)
  const lo = Math.floor(Math.log10(p.s0 / 3) * 4) / 4
  const hi = Math.ceil(Math.log10((p.s0 + p.dq) * 3) * 4) / 4
  const pts: [number, number][] = []
  for (let k = 0; k <= 100; k++) {
    const lx = lo + (k / 100) * (hi - lo)
    pts.push([lx, voidAt(s, 10 ** lx)])
  }
  const ys = pts.map((q) => q[1])
  const ymin = Math.min(...ys) - 0.05
  const ymax = Math.max(...ys) + 0.05
  const sp = p.ocr * p.s0
  const dots = [
    { x: xs, y: p.e0, color: C.green, label: "σ′0", r: 5 },
    { x: Math.log10(p.s0 + p.dq), y: voidAt(s, p.s0 + p.dq), color: C.red, label: t('akhir', 'final'), r: 5 },
  ]
  chart(ctx, 0, 0, w, h, {
    x: [lo, hi],
    y: [ymin, ymax],
    xlabel: t('log₁₀ σ′ (σ′ dalam kPa; 2 = 100, 3 = 1000)', 'log₁₀ σ′ (σ′ in kPa; 2 = 100, 3 = 1000)'),
    ylabel: t('angka pori e', 'void ratio e'),
    series: [{ pts, color: C.navy, label: 'e–log σ′', width: 2.8 }],
    vmarks: p.ocr > 1 ? [{ v: Math.log10(sp), color: C.orange, label: "σp′" }] : [],
    dots,
    title: p.ocr > 1 ? t(`Terkonsolidasi lebih (OCR = ${fmt(p.ocr, 2)}): σp′ = ${fmt(sp, 0)} kPa`, `Overconsolidated (OCR = ${fmt(p.ocr, 2)}): σp′ = ${fmt(sp, 0)} kPa`) : t('Terkonsolidasi normal (NC)', 'Normally consolidated (NC)'),
  })
}

export function drawChart(ctx: Ctx, w: number, h: number, i: In) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  const { p, tab } = i
  const s = soilOf(p)
  const hdr = hdrOf(p.H, p.ganda === 1)
  const Sf = settleFinal(s)
  const split = w > 560
  const wl = split ? w * 0.5 : w
  if (tab === 'elog') {
    const pts: [number, number][] = []
    for (let k = 0; k <= 60; k++) {
      const dq = 5 + (k / 60) * 395
      pts.push([dq, settleFinal({ ...s, dq }) * 1000])
    }
    chart(ctx, 0, 0, w, h, {
      x: [0, 400],
      y: [0, Math.max(...pts.map((q) => q[1])) * 1.1],
      xlabel: t('tambahan tegangan Δσ (kPa)', 'stress increment Δσ (kPa)'),
      ylabel: t('penurunan akhir Sc (mm)', 'final settlement Sc (mm)'),
      series: [{ pts, color: C.green, width: 2.5 }],
      dots: [{ x: p.dq, y: Sf * 1000, color: C.red, r: 5 }],
      vmarks: p.ocr > 1 ? [{ v: (p.ocr - 1) * p.s0, color: C.orange, label: 'σp′' }] : [],
    })
    return
  }
  const tmax = Math.max(p.t * 1.2, timeForU(0.95, p.cv, hdr))
  if (tab === 'isokron') {
    // Tv terhadap U (kiri) dan derajat konsolidasi vs waktu (kanan)
    const pts: [number, number][] = []
    for (let k = 0; k <= 120; k++) {
      const t = (k / 120) * tmax
      pts.push([t, uAvg(tvOf(p.cv, t, hdr)) * 100])
    }
    chart(ctx, 0, 0, wl, h, {
      x: [0, tmax],
      y: [0, 100],
      xlabel: t('t (tahun)', 't (years)'),
      ylabel: 'U (%)',
      series: [{ pts, color: C.navy, width: 2.5 }],
      dots: [{ x: p.t, y: uAvg(tvOf(p.cv, p.t, hdr)) * 100, color: C.red, r: 5 }],
    })
    if (split) {
      const pm: [number, number][] = []
      const pa: [number, number][] = []
      for (let k = 0; k <= 80; k++) {
        const tv = (k / 80) * 1
        pm.push([tv, uRatio(1, tv)])
        pa.push([tv, 1 - uAvg(tv)])
      }
      chart(ctx, wl, 0, w - wl, h, {
        x: [0, 1],
        y: [0, 1],
        xlabel: t('faktor waktu Tv', 'time factor Tv'),
        ylabel: t('u/u0 di tengah dan rata-rata', 'u/u0 at mid-depth and average'),
        series: [
          { pts: pm, color: C.green, label: p.ganda ? t('tengah lapis', 'mid-layer') : t('dasar lapis', 'layer base'), width: 2.5 },
          { pts: pa, color: C.orange, label: t('rata-rata', 'average'), width: 2, dash: [6, 4] },
        ],
        vmarks: [{ v: tvOf(p.cv, p.t, hdr), color: C.mute }],
      })
    }
    return
  }
  // tab waktu: S(t) kiri, akar waktu kanan
  const pts: [number, number][] = []
  for (let k = 0; k <= 120; k++) {
    const t = (k / 120) * tmax
    pts.push([t, uAvg(tvOf(p.cv, t, hdr)) * Sf * 1000])
  }
  const t50 = timeForU(0.5, p.cv, hdr)
  const t90 = timeForU(0.9, p.cv, hdr)
  chart(ctx, 0, 0, wl, h, {
    x: [0, tmax],
    y: [0, Sf * 1000 * 1.1],
    xlabel: t('t (tahun)', 't (years)'),
    ylabel: t('penurunan S (mm)', 'settlement S (mm)'),
    series: [{ pts, color: C.navy, width: 2.5 }],
    vmarks: [
      { v: t50, color: C.green, label: 't50' },
      { v: t90, color: C.orange, label: 't90' },
    ],
    hmarks: [{ v: Sf * 1000, color: C.mute, label: 'Sc' }],
    dots: [{ x: p.t, y: uAvg(tvOf(p.cv, p.t, hdr)) * Sf * 1000, color: C.red, r: 5 }],
  })
  if (!split) return
  const curve: [number, number][] = []
  for (let k = 0; k <= 100; k++) {
    const rt = (k / 100) * 1.3
    curve.push([rt, Math.min(1, uAvg(rt * rt)) * 100])
  }
  const k0 = Math.sqrt(Math.PI) / 2
  const lin: [number, number][] = [[0, 0], [k0, 100]]
  const s90 = Math.sqrt(tvForU(0.9))
  const ser: Series[] = [
    { pts: curve, color: C.navy, label: 'U(√Tv)', width: 2.5 },
    { pts: lin, color: C.mute, label: t('garis awal', 'initial line'), width: 1.5, dash: [4, 3] },
    { pts: [[0, 0], [1.15 * k0, 100]], color: C.orange, label: t('garis ×1,15', '×1.15 line'), width: 1.5, dash: [6, 4] },
  ]
  chart(ctx, wl, 0, w - wl, h, {
    x: [0, 1.3],
    y: [0, 100],
    xlabel: t('√Tv (metode akar waktu Taylor)', '√Tv (Taylor square-root-of-time method)'),
    ylabel: 'U (%)',
    series: ser,
    dots: [{ x: s90, y: 90, color: C.red, r: 5 }],
  })
}
