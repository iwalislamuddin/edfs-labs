// Panggung Room Soil Stress: kolom tanah + diagram tegangan, atau penampang bulb tekanan Boussinesq.
import { t } from '../../i18n'
import { fmt } from '../../lab/chart'
import { arrow } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import type { Params, Tab } from './model'
import { bounds, DMAX, GW, isoSegments, layerIndex, poreU, sigmaEff, sigmaV, sigmaZ, type LoadSpec, type Profile } from './stress'

type Ctx = CanvasRenderingContext2D
export interface StageIn {
  tab: Tab
  P: Profile
  p: Params
  spec: LoadSpec
}
const WATER = '#4f9bc7'

export function drawStage(ctx: Ctx, w: number, h: number, i: StageIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  if (i.tab === 'efektif') effective(ctx, w, h, i)
  else bulb(ctx, w, h, i)
}

function text(ctx: Ctx, s: string, x: number, y: number, o: { color?: string; align?: CanvasTextAlign; bold?: boolean; base?: CanvasTextBaseline } = {}) {
  ctx.font = o.bold ? FONT_B : FONT
  ctx.fillStyle = o.color ?? C.ink
  ctx.textAlign = o.align ?? 'left'
  ctx.textBaseline = o.base ?? 'middle'
  ctx.fillText(s, x, y)
}

// ---------- tab 1: tegangan efektif ----------
function effective(ctx: Ctx, w: number, h: number, { P, p }: StageIn) {
  const top = 54
  const bot = h - 62
  const sy = (bot - top) / DMAX
  const Y = (z: number) => top + z * sy
  const cx = 30
  const cw = Math.min(150, w * 0.26)
  // lapisan
  bounds(P).forEach(([a, b], k) => {
    ctx.fillStyle = P.layers[k].color
    ctx.fillRect(cx, Y(a), cw, Y(b) - Y(a))
    ctx.strokeStyle = C.steel
    ctx.lineWidth = 1
    ctx.strokeRect(cx, Y(a), cw, Y(b) - Y(a))
    text(ctx, P.layers[k].name, cx + cw / 2, Y(a) + 13, { align: 'center', bold: true, color: C.block })
    text(ctx, `γ ${fmt(P.layers[k].gam, 1)} / γsat ${fmt(P.layers[k].gsat, 1)}`, cx + cw / 2, Y(a) + 28, { align: 'center', color: C.block })
    if (k < 2) text(ctx, `${fmt(b, 1)} m`, cx + cw + 6, Y(b), { color: C.mute })
  })
  // zona kapiler dan air
  const zs = Math.max(0, P.zw - P.hc)
  if (P.zw > 0 || P.hc > 0) {
    ctx.fillStyle = 'rgba(79,155,199,0.18)'
    ctx.fillRect(cx, Y(zs), cw, Y(Math.min(P.zw, DMAX)) - Y(zs))
    ctx.fillStyle = 'rgba(79,155,199,0.28)'
    ctx.fillRect(cx, Y(Math.min(P.zw, DMAX)), cw, bot - Y(Math.min(P.zw, DMAX)))
  }
  const yw = Y(Math.min(P.zw, DMAX))
  ctx.strokeStyle = WATER
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(cx - 14, yw)
  ctx.lineTo(cx + cw, yw)
  ctx.stroke()
  ctx.fillStyle = WATER
  ctx.beginPath()
  ctx.moveTo(cx - 14, yw)
  ctx.lineTo(cx - 24, yw - 8)
  ctx.lineTo(cx - 4, yw - 8)
  ctx.closePath()
  ctx.fill()
  text(ctx, t(`MAT ${fmt(P.zw, 2)} m`, `GWT ${fmt(P.zw, 2)} m`), cx + cw - 4, yw + 9, { align: 'right', color: WATER, bold: true })
  if (P.hc > 0) text(ctx, t(`kapiler ${fmt(P.hc, 2)} m`, `capillary ${fmt(P.hc, 2)} m`), cx + cw - 4, Y(zs) - 8, { align: 'right', color: WATER })
  // beban merata
  if (P.q > 0) {
    ctx.fillStyle = 'rgba(181,69,47,0.25)'
    ctx.fillRect(cx, top - 14, cw, 10)
    for (let k = 0; k < 6; k++) arrow(ctx, cx + 12 + (k * (cw - 24)) / 5, top - 36, cx + 12 + (k * (cw - 24)) / 5, top - 6, C.red, 1.6)
    text(ctx, `q = ${fmt(P.q, 0)} kPa`, cx + cw + 6, top - 22, { color: C.red, bold: true })
  }
  // diagram tegangan berbagi sumbu kedalaman
  const dx0 = cx + cw + 70
  const dx1 = w - 24
  const smax = Math.ceil((sigmaV(P, DMAX) * 1.05) / 50) * 50
  const umin = Math.min(0, -GW * P.hc) - 10
  const X = (s: number) => dx0 + ((s - umin) / (smax - umin)) * (dx1 - dx0)
  ctx.strokeStyle = C.grid
  ctx.lineWidth = 1
  const stepS = smax > 400 ? 100 : 50
  for (let s = Math.ceil(umin / stepS) * stepS; s <= smax; s += stepS) {
    ctx.beginPath()
    ctx.moveTo(X(s), top)
    ctx.lineTo(X(s), bot)
    ctx.stroke()
    text(ctx, `${s}`, X(s), bot + 12, { align: 'center', color: C.mute })
  }
  text(ctx, t('tegangan (kPa)', 'stress (kPa)'), (dx0 + dx1) / 2, bot + 26, { align: 'center', color: C.mute })
  ctx.strokeStyle = C.line
  ctx.beginPath()
  ctx.moveTo(X(0), top)
  ctx.lineTo(X(0), bot)
  ctx.stroke()
  const N = 150
  const curve = (f: (z: number) => number): [number, number][] => Array.from({ length: N + 1 }, (_, k) => [X(f((k / N) * DMAX)), Y((k / N) * DMAX)])
  const sv = curve((z) => sigmaV(P, z))
  const u = curve((z) => poreU(P, z))
  const se = curve((z) => sigmaEff(P, z))
  // isi σ′ antara u dan σv
  ctx.fillStyle = 'rgba(86,100,73,0.16)'
  ctx.beginPath()
  sv.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
  for (let k = N; k >= 0; k--) ctx.lineTo(u[k][0], u[k][1])
  ctx.closePath()
  ctx.fill()
  const line = (pts: [number, number][], color: string, dash: number[] = []) => {
    ctx.strokeStyle = color
    ctx.lineWidth = 2.4
    ctx.setLineDash(dash)
    ctx.beginPath()
    pts.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    ctx.stroke()
    ctx.setLineDash([])
  }
  line(sv, C.navy)
  line(u, WATER)
  line(se, C.green)
  // legenda
  ;[
    [t('σv total', 'σv total'), C.navy],
    [t('u pori', 'u pore'), WATER],
    ["σ′ = σ − u", C.green],
  ].forEach(([lab, col], k) => {
    ctx.fillStyle = col
    ctx.fillRect(dx0 + k * 98, top - 34, 14, 4)
    text(ctx, lab, dx0 + k * 98 + 19, top - 32, { color: C.ink })
  })
  // batas lapis di diagram
  ctx.strokeStyle = C.line
  ctx.setLineDash([3, 4])
  bounds(P).slice(0, 2).forEach(([, b]) => {
    ctx.beginPath()
    ctx.moveTo(cx + cw, Y(b))
    ctx.lineTo(dx1, Y(b))
    ctx.stroke()
  })
  ctx.setLineDash([])
  // probe
  const zp = p.z
  ctx.strokeStyle = C.red
  ctx.lineWidth = 1.4
  ctx.setLineDash([5, 4])
  ctx.beginPath()
  ctx.moveTo(cx, Y(zp))
  ctx.lineTo(dx1, Y(zp))
  ctx.stroke()
  ctx.setLineDash([])
  text(ctx, t(`z = ${fmt(zp, 2)} m  (lapis ${layerIndex(P, zp) + 1})`, `z = ${fmt(zp, 2)} m  (layer ${layerIndex(P, zp) + 1})`), cx + 4, Y(zp) - 8, { color: C.red, bold: true })
  ;[
    [sigmaV(P, zp), C.navy, 'σv'],
    [poreU(P, zp), WATER, 'u'],
    [sigmaEff(P, zp), C.green, "σ′"],
  ].forEach(([v, col, lab], k) => {
    ctx.fillStyle = col as string
    ctx.beginPath()
    ctx.arc(X(v as number), Y(zp), 4.5, 0, Math.PI * 2)
    ctx.fill()
    text(ctx, `${lab} ${fmt(v as number, 1)}`, Math.min(X(v as number) + 7, dx1 - 70), Y(zp) + 12 + (k === 1 ? 0 : k === 0 ? -24 : 12), { color: col as string, bold: true })
  })
  text(ctx, 'z (m)', cx + cw / 2, 12, { align: 'center', color: C.mute })
}

// ---------- tab 2: bulb tekanan ----------
function bulb(ctx: Ctx, w: number, h: number, { p, spec }: StageIn) {
  const XM = 10
  const ZM = 12
  const top = 56
  const s = Math.min((w - 60) / (2 * XM), (h - top - 52) / ZM)
  const cx = w / 2
  const X = (x: number) => cx + x * s
  const Y = (z: number) => top + z * s
  const ref = spec.ld === 'titik' ? spec.Q * 0.5 : spec.qb
  // medan σz pada grid
  const nx = Math.round((2 * XM * s) / 5)
  const nz = Math.round((ZM * s) / 5)
  const f = new Float32Array(nx * nz)
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) f[j * nx + i] = sigmaZ(spec, -XM + (i / (nx - 1)) * 2 * XM, 0.02 + (j / (nz - 1)) * (ZM - 0.02))
  // peta warna
  const cw = (2 * XM * s) / (nx - 1)
  const ch = (ZM * s) / (nz - 1)
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) {
      const r = Math.sqrt(Math.min(1, f[j * nx + i] / ref))
      // putih → navy, tanpa alpha agar sel tidak menampakkan kisi
      ctx.fillStyle = `rgb(${Math.round(255 - r * 0.8 * (255 - 13))},${Math.round(255 - r * 0.8 * (255 - 48))},${Math.round(255 - r * 0.8 * (255 - 75))})`
      ctx.fillRect(Math.floor(X(-XM) + i * cw - cw / 2), Math.floor(Y(0) + j * ch - ch / 2), Math.ceil(cw) + 1, Math.ceil(ch) + 1)
    }
  // tanah
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 1.6
  ctx.beginPath()
  ctx.moveTo(X(-XM), Y(0))
  ctx.lineTo(X(XM), Y(0))
  ctx.stroke()
  // isobar
  const fr = spec.ld === 'titik' ? [0.4, 0.2, 0.1, 0.05, 0.025, 0.01].map((k) => spec.Q * k) : [0.9, 0.7, 0.5, 0.3, 0.2, 0.1].map((k) => spec.qb * k)
  fr.forEach((lv, k) => {
    ctx.strokeStyle = k < 3 ? C.orange : '#e9a86a'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    for (const [a, b, c, d] of isoSegments(f, nx, nz, lv)) {
      ctx.moveTo(X(-XM) + a * cw, Y(0) + b * ch)
      ctx.lineTo(X(-XM) + c * cw, Y(0) + d * ch)
    }
    ctx.stroke()
    // label di sumbu (titik terdalam) atau di puncak lengkung
    let jj = -1
    for (let j = nz - 1; j >= 0; j--) if (f[j * nx + (nx >> 1)] >= lv) { jj = j; break }
    if (jj >= 0 && jj < nz - 2) text(ctx, spec.ld === 'titik' ? `${fmt(lv, lv < 10 ? 1 : 0)}` : `${Math.round((lv / spec.qb) * 100)}%`, cx, Y(0) + (jj + 1) * ch + 8, { align: 'center', color: C.orange, bold: true })
  })
  // beban
  ctx.fillStyle = C.red
  ctx.strokeStyle = C.red
  if (spec.ld === 'titik') {
    arrow(ctx, cx, top - 44, cx, top - 2, C.red, 3)
    text(ctx, `Q = ${fmt(spec.Q, 0)} kN`, cx + 10, top - 34, { color: C.red, bold: true })
  } else {
    const bw = spec.B * s
    ctx.fillStyle = 'rgba(181,69,47,0.3)'
    ctx.fillRect(cx - bw / 2, top - 12, bw, 10)
    const nA = Math.max(2, Math.min(9, Math.round(bw / 26)))
    for (let k = 0; k < nA; k++) arrow(ctx, cx - bw / 2 + 10 + (k * (bw - 20)) / (nA - 1), top - 40, cx - bw / 2 + 10 + (k * (bw - 20)) / (nA - 1), top - 4, C.red, 1.6)
    text(ctx, `q = ${fmt(spec.qb, 0)} kPa, B = ${fmt(spec.B, 1)} m${spec.ld === 'persegi' ? `, L = ${fmt(spec.L, 1)} m` : ''}`, cx + bw / 2 + 8, top - 26, { color: C.red, bold: true })
  }
  // skala jarak dan probe
  ctx.fillStyle = C.mute
  for (let z = 2; z <= ZM; z += 2) text(ctx, `${z}`, X(XM) - 4, Y(z), { align: 'right', color: C.mute })
  for (let x = -8; x <= 8; x += 4) text(ctx, `${x}`, X(x), Y(ZM) + 12, { align: 'center', color: C.mute })
  ctx.strokeStyle = C.red
  ctx.lineWidth = 1.4
  ctx.setLineDash([5, 4])
  ctx.beginPath()
  ctx.moveTo(X(-XM), Y(p.zp))
  ctx.lineTo(X(XM), Y(p.zp))
  ctx.stroke()
  ctx.setLineDash([])
  text(ctx, t(`z = ${fmt(p.zp, 2)} m: Δσz sumbu = ${fmt(sigmaZ(spec, 0, p.zp), 1)} kPa`, `z = ${fmt(p.zp, 2)} m: Δσz on axis = ${fmt(sigmaZ(spec, 0, p.zp), 1)} kPa`), X(-XM) + 22, Y(p.zp) - 8, { color: C.red, bold: true })
  text(ctx, spec.ld === 'titik' ? t('isobar Δσz (kPa)', 'Δσz isobars (kPa)') : t('isobar Δσz/q', 'Δσz/q isobars'), X(XM) - 4, top + 12, { align: 'right', color: C.orange, bold: true })
}
