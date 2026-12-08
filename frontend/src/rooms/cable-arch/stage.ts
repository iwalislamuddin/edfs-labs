// Panggung Canvas Room Cable & Arch: kabel (kurva, beban, reaksi, sag) dan pelengkung (sumbu, garis tekan, diagram N/V/M).
import { t } from '../../i18n'
import { fmt } from '../../lab/chart'
import { arrow, dimH, dimV, hatchH } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import type { ArchP, CableP, Diag } from './model'
import { sampleXs, type Arch, type Cable, type CableMeasure } from './physics'

type Ctx = CanvasRenderingContext2D

export interface View {
  sc: number // px per m
  ox: number
  oy: number
}
const X = (v: View, x: number) => v.ox + x * v.sc
const Y = (v: View, y: number) => v.oy - y * v.sc
export const xFromScreen = (v: View, px: number) => (px - v.ox) / v.sc

export interface Handle {
  i: number
  x: number
  y: number
}
export interface Layout {
  view: View
  loads: Handle[] // beban terpusat yang bisa digeser (titik tangkap tali di layar)
  sag: Handle | null // pegangan sag (kabel) di x = L/2
  section: Handle | null // penampang (pelengkung)
  archPts: [number, number][] // titik sumbu pelengkung di layar (hit test)
  archXs: number[]
}

function label(ctx: Ctx, text: string, x: number, y: number, color: string, align: CanvasTextAlign = 'center', bold = false) {
  ctx.font = bold ? FONT_B : FONT
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y)
}

function post(ctx: Ctx, x: number, yTop: number, yGround: number) {
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(x, yGround)
  ctx.lineTo(x, yTop)
  ctx.stroke()
  ctx.lineCap = 'butt'
}

/* ============================== KABEL ============================== */
export interface CableScene {
  p: CableP
  cab: Cable
  cmp: Cable | null
  meas: CableMeasure | null
  showMeas: boolean
}

export function drawCable(ctx: Ctx, w: number, h: number, s: CableScene): Layout {
  const { p, cab, cmp } = s
  const L = p.L
  ctx.clearRect(0, 0, w, h)
  const yTops = [0, p.d]
  const yBot = Math.min(0, p.d, cab.yLow, cmp ? cmp.yLow : 0)
  const yTop = Math.max(...yTops)
  const span = Math.max(yTop - yBot, 0.15 * L)
  const yg = yBot - 0.16 * span
  const hW = yTop - yg
  const mt = 84
  const mb = 40
  const sc = Math.min((w - 290) / L, (h - mt - mb) / hW)
  const view: View = { sc, ox: (w - L * sc) / 2, oy: mt + (h - mt - mb - hW * sc) / 2 + yTop * sc }

  // tanah + tiang
  hatchH(ctx, X(view, 0) - 28, X(view, 0) + 28, Y(view, yg), 1)
  hatchH(ctx, X(view, L) - 28, X(view, L) + 28, Y(view, yg), 1)
  post(ctx, X(view, 0), Y(view, 0), Y(view, yg))
  post(ctx, X(view, L), Y(view, p.d), Y(view, yg))

  // talibusur
  ctx.save()
  ctx.setLineDash([6, 5])
  ctx.strokeStyle = C.line
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(X(view, 0), Y(view, 0))
  ctx.lineTo(X(view, L), Y(view, p.d))
  ctx.stroke()
  ctx.restore()

  const jumps = cab.verts.slice(1, -1).map((v) => v[0])
  const xs = sampleXs(L, 240, jumps)
  const path = (c: Cable) => {
    ctx.beginPath()
    xs.forEach((x, i) => (i ? ctx.lineTo(X(view, x), Y(view, c.y(x))) : ctx.moveTo(X(view, x), Y(view, c.y(x)))))
  }
  if (cmp) {
    ctx.save()
    ctx.setLineDash([7, 5])
    ctx.strokeStyle = C.red
    ctx.lineWidth = 2
    path(cmp)
    ctx.stroke()
    ctx.restore()
  }

  // beban
  const loads: Handle[] = []
  const yc = (x: number) => Y(view, cab.y(x))
  if (p.kind === 'merata' || p.kind === 'berat') {
    const nA = Math.max(4, Math.floor((L * sc) / 30))
    const off = 36
    ctx.strokeStyle = C.orange
    ctx.lineWidth = 1.5
    ctx.beginPath()
    for (let i = 0; i <= nA; i++) {
      const x = (L * i) / nA
      i ? ctx.lineTo(X(view, x), yc(x) - off) : ctx.moveTo(X(view, x), yc(x) - off)
    }
    ctx.stroke()
    for (let i = 0; i <= nA; i++) {
      const x = (L * i) / nA
      arrow(ctx, X(view, x), yc(x) - off, X(view, x), yc(x) - 2, C.orange, 1.8)
    }
    label(
      ctx,
      p.kind === 'merata'
        ? t(`q = ${fmt(p.q, 1)} kN/m (per m horizontal)`, `q = ${fmt(p.q, 1)} kN/m (per horizontal m)`)
        : t(`w = ${fmt(p.w, 1)} kN/m (per m panjang kabel)`, `w = ${fmt(p.w, 1)} kN/m (per m of cable length)`),
      X(view, L / 2),
      Math.min(yc(0), yc(L)) - off - 14,
      C.orange,
      'center',
      true,
    )
  } else {
    const Pmax = Math.max(...p.P.slice(0, p.n))
    for (let i = 0; i < p.n; i++) {
      const x = p.t[i] * L
      const len = 34 + (46 * p.P[i]) / Pmax
      const px = X(view, x)
      const py = yc(x)
      arrow(ctx, px, py - len, px, py - 2, C.orange, 3)
      ctx.fillStyle = C.orange
      ctx.beginPath()
      ctx.arc(px, py - len, 8, 0, 2 * Math.PI)
      ctx.fill()
      ctx.strokeStyle = '#fff'
      ctx.lineWidth = 2
      ctx.stroke()
      label(ctx, `P${i + 1} = ${fmt(p.P[i], 0)} kN`, px, py - len - 16, C.orange, 'center', true)
      loads.push({ i, x: px, y: py - len })
    }
  }

  // kabel
  ctx.strokeStyle = C.green
  ctx.lineWidth = 3.5
  ctx.lineJoin = 'round'
  path(cab)
  ctx.stroke()
  if (p.kind === 'terpusat') {
    ctx.fillStyle = C.green
    for (const [x, y] of cab.verts) {
      ctx.beginPath()
      ctx.arc(X(view, x), Y(view, y), 4, 0, 2 * Math.PI)
      ctx.fill()
    }
    // tarikan tiap segmen
    for (let k = 0; k < cab.verts.length - 1; k++) {
      const [x1, y1] = cab.verts[k]
      const [x2, y2] = cab.verts[k + 1]
      const xm = (x1 + x2) / 2
      if (X(view, x2) - X(view, x1) < 46) continue
      label(ctx, `T = ${fmt(cab.T(xm), 1)}`, X(view, xm), Y(view, (y1 + y2) / 2) + 16, C.green, 'center')
    }
  }
  // tumpuan
  for (const [x, y] of [
    [0, 0],
    [L, p.d],
  ]) {
    ctx.fillStyle = C.ink
    ctx.beginPath()
    ctx.arc(X(view, x), Y(view, y), 5.5, 0, 2 * Math.PI)
    ctx.fill()
  }
  // titik terendah
  if (p.kind !== 'terpusat' && cab.xLow > 0.02 * L && cab.xLow < 0.98 * L) {
    ctx.strokeStyle = C.mute
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(X(view, cab.xLow), Y(view, cab.yLow), 7, 0, 2 * Math.PI)
    ctx.stroke()
    label(ctx, t(`titik terendah  T = H = ${fmt(cab.H, 1)}`, `lowest point  T = H = ${fmt(cab.H, 1)}`), X(view, cab.xLow), Y(view, cab.yLow) + 20, C.mute)
  }

  // sag
  const xm = L / 2
  const yChord = p.d / 2
  const yCab = cab.y(xm)
  dimV(ctx, X(view, xm), Y(view, yChord), Y(view, yCab), `f = ${fmt(p.f, 2)} m`, C.navy, -1)
  ctx.strokeStyle = C.navy
  ctx.fillStyle = '#fff'
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(X(view, xm), Y(view, yCab), 7, 0, 2 * Math.PI)
  ctx.fill()
  ctx.stroke()
  const sag: Handle = { i: 0, x: X(view, xm), y: Y(view, yCab) }

  // reaksi di tumpuan (gaya tumpuan pada kabel): H keluar, V ke atas
  const kR = 44 / Math.max(cab.H, cab.VA, cab.VB, 1e-9)
  const reaction = (xS: number, yS: number, V: number, side: -1 | 1, name: string) => {
    const px = X(view, xS)
    const py = Y(view, yS)
    arrow(ctx, px + side * 4, py, px + side * (4 + cab.H * kR), py, C.navy, 2.5)
    label(ctx, `H = ${fmt(cab.H, 1)}`, px + side * (8 + cab.H * kR), py - 11, C.navy, side === -1 ? 'right' : 'left')
    const vx = px + side * 18
    arrow(ctx, vx, py + Math.max(14, Math.abs(V) * kR), vx, py + 3, C.navy, 2.5)
    label(ctx, `${name} = ${fmt(V, 1)}`, vx + side * 6, py + Math.max(14, Math.abs(V) * kR) + 4, C.navy, side === -1 ? 'right' : 'left')
  }
  reaction(0, 0, cab.VA, -1, 'V_A')
  reaction(L, p.d, cab.VB, 1, 'V_B')

  if (p.d !== 0) dimV(ctx, X(view, L) + 62, Y(view, 0), Y(view, p.d), `d = ${fmt(p.d, 1)} m`, C.mute, 1)
  dimH(ctx, X(view, 0), X(view, L), Y(view, yg) + 18, `L = ${fmt(L, 1)} m`, C.mute)

  // titik terukur (frame2d): tandai simpul rantai pada kurva
  if (s.showMeas && s.meas) {
    ctx.fillStyle = C.navy
    for (const sg of s.meas.seg) {
      const x = sg.x
      ctx.beginPath()
      ctx.arc(X(view, x), Y(view, cab.y(x)), 2.5, 0, 2 * Math.PI)
      ctx.fill()
    }
  }
  return { view, loads, sag, section: null, archPts: [], archXs: [] }
}

export function hitHandle(hs: Handle[], x: number, y: number, r = 14) {
  let best: Handle | null = null
  let bd = r
  for (const h of hs) {
    const d = Math.hypot(h.x - x, h.y - y)
    if (d <= bd) {
      bd = d
      best = h
    }
  }
  return best
}

/* ============================ PELENGKUNG ============================ */
export interface ArchScene {
  p: ArchP
  arch: Arch
  xs: number[] // stasiun
  vals: { N: number[]; V: number[]; M: number[] }
  diag: Diag
}

const diagUnit = (d: Diag) => (d === 'M' ? 'kN·m' : 'kN')

export function drawArch(ctx: Ctx, w: number, h: number, s: ArchScene): Layout {
  const { p, arch: A, xs, vals, diag } = s
  const L = p.L
  ctx.clearRect(0, 0, w, h)
  let yMax = p.f
  if (diag === 'tekan') for (const x of xs) yMax = Math.max(yMax, A.yt(x))
  const mt = 92
  const mb = 100
  const sc = Math.min((w - 250) / L, (h - mt - mb) / yMax)
  const view: View = { sc, ox: (w - L * sc) / 2, oy: mt + (h - mt - mb - yMax * sc) / 2 + yMax * sc }
  const ax = (x: number) => X(view, x)
  const ay = (x: number) => Y(view, A.y(x))

  // tumpuan sendi A dan B (segitiga + arsir)
  for (const x of [0, L]) {
    const px = ax(x)
    const py = Y(view, 0)
    ctx.fillStyle = C.bg
    ctx.strokeStyle = C.ink
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(px, py)
    ctx.lineTo(px - 12, py + 18)
    ctx.lineTo(px + 12, py + 18)
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    hatchH(ctx, px - 24, px + 24, py + 18, 1)
  }

  // diagram sepanjang sumbu
  const maxAbs = Math.max(1e-9, ...(diag === 'tekan' ? [] : vals[diag as 'N' | 'V' | 'M'].map(Math.abs)))
  const dmax = Math.min(80, 0.4 * p.f * sc + 24)
  const kD = dmax / maxAbs
  const nrm = (x: number) => {
    const phi = A.phi(x)
    return [-Math.sin(phi), -Math.cos(phi)] as const // normal luar di koordinat layar (y ke bawah)
  }
  const dpt = (x: number, v: number) => {
    const [nx, ny] = nrm(x)
    const o = diag === 'M' ? -v * kD : v * kD // M digambar di sisi serat tertarik
    return [ax(x) + nx * o, ay(x) + ny * o] as const
  }
  if (diag !== 'tekan') {
    const arr = vals[diag as 'N' | 'V' | 'M']
    for (let k = 0; k < xs.length - 1; k++) {
      const m = (arr[k] + arr[k + 1]) / 2
      ctx.fillStyle = m >= 0 ? 'rgba(86,100,73,0.28)' : 'rgba(237,141,59,0.30)'
      const [p1x, p1y] = dpt(xs[k], arr[k])
      const [p2x, p2y] = dpt(xs[k + 1], arr[k + 1])
      ctx.beginPath()
      ctx.moveTo(ax(xs[k]), ay(xs[k]))
      ctx.lineTo(p1x, p1y)
      ctx.lineTo(p2x, p2y)
      ctx.lineTo(ax(xs[k + 1]), ay(xs[k + 1]))
      ctx.closePath()
      ctx.fill()
    }
    ctx.strokeStyle = C.navy
    ctx.lineWidth = 1.8
    ctx.beginPath()
    xs.forEach((x, k) => {
      const [qx, qy] = dpt(x, arr[k])
      k ? ctx.lineTo(qx, qy) : ctx.moveTo(qx, qy)
    })
    ctx.stroke()
    // label ekstrem
    let iMax = 0
    arr.forEach((v, i) => {
      if (Math.abs(v) > Math.abs(arr[iMax])) iMax = i
    })
    if (Math.abs(arr[iMax]) > 1e-6 * Math.max(1, maxAbs)) {
      const [qx, qy] = dpt(xs[iMax], arr[iMax])
      label(ctx, `${fmt(arr[iMax], 1)} ${diagUnit(diag)}`, qx, qy + (qy < ay(xs[iMax]) ? -12 : 12), C.navy, 'center', true)
    }
  }

  // sumbu pelengkung
  ctx.strokeStyle = C.block
  ctx.lineWidth = 5
  ctx.lineJoin = 'round'
  ctx.beginPath()
  xs.forEach((x, k) => (k ? ctx.lineTo(ax(x), ay(x)) : ctx.moveTo(ax(x), ay(x))))
  ctx.stroke()

  // garis tekan
  if (diag === 'tekan') {
    ctx.strokeStyle = 'rgba(181,69,47,0.35)'
    ctx.lineWidth = 1
    for (let k = 0; k < xs.length; k += 3) {
      ctx.beginPath()
      ctx.moveTo(ax(xs[k]), ay(xs[k]))
      ctx.lineTo(ax(xs[k]), Y(view, A.yt(xs[k])))
      ctx.stroke()
    }
    ctx.strokeStyle = C.red
    ctx.lineWidth = 2.5
    ctx.beginPath()
    xs.forEach((x, k) => (k ? ctx.lineTo(ax(x), Y(view, A.yt(x))) : ctx.moveTo(ax(x), Y(view, A.yt(x)))))
    ctx.stroke()
    ctx.fillStyle = C.red
    ctx.fillRect(14, 16, 18, 3)
    label(ctx, t('garis tekan (y = M₀/H)', 'thrust line (y = M₀/H)'), 38, 18, C.red, 'left', true)
    ctx.fillStyle = C.block
    ctx.fillRect(14, 36, 18, 5)
    label(ctx, t('sumbu pelengkung', 'arch axis'), 38, 38, C.block, 'left', true)
  }

  // beban
  const yCrown = Y(view, p.f)
  const yTopPx = yCrown - 46
  const handles: Handle[] = []
  if (p.load === 'terpusat') {
    const x = p.t * L
    const px = ax(x)
    const py = ay(x)
    arrow(ctx, px, py - 62, px, py - 3, C.orange, 3)
    ctx.fillStyle = C.orange
    ctx.beginPath()
    ctx.arc(px, py - 62, 8, 0, 2 * Math.PI)
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 2
    ctx.stroke()
    label(ctx, `P = ${fmt(p.P, 0)} kN`, px, py - 78, C.orange, 'center', true)
    handles.push({ i: 0, x: px, y: py - 62 })
  } else {
    const x2 = p.load === 'merata' ? L : L / 2
    const nA = Math.max(3, Math.floor((x2 * sc) / 28))
    ctx.strokeStyle = C.orange
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.moveTo(ax(0), yTopPx)
    ctx.lineTo(ax(x2), yTopPx)
    ctx.stroke()
    for (let i = 0; i <= nA; i++) {
      const x = (x2 * i) / nA
      arrow(ctx, ax(x), yTopPx, ax(x), Math.max(yTopPx + 6, ay(x) - 3), C.orange, 1.8)
    }
    label(ctx, `q = ${fmt(p.q, 1)} kN/m`, ax(x2 / 2), yTopPx - 12, C.orange, 'center', true)
  }

  // sendi dan label
  for (const [x, name] of [
    [0, 'A'],
    [L / 2, 'C'],
    [L, 'B'],
  ] as const) {
    const px = ax(x)
    const py = ay(x)
    ctx.fillStyle = '#fff'
    ctx.strokeStyle = C.ink
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.arc(px, py, 6, 0, 2 * Math.PI)
    ctx.fill()
    ctx.stroke()
    label(ctx, name, px + (x === 0 ? 14 : x === L ? -14 : 0), py + (x === L / 2 ? 16 : -14), C.ink, 'center', true)
  }

  // reaksi: komponen H dan V di tumpuan (gaya tumpuan pada pelengkung)
  const kR = 52 / Math.max(A.H, A.VA, A.VB, 1e-9)
  const reaction = (xS: number, V: number, side: -1 | 1, name: string) => {
    const px = ax(xS)
    const py = Y(view, 0)
    const lh = Math.max(14, A.H * kR)
    arrow(ctx, px + side * (10 + lh), py, px + side * 10, py, C.navy, 2.5)
    label(ctx, `H = ${fmt(A.H, 1)}`, px + side * (10 + lh), py - 11, C.navy, side === -1 ? 'right' : 'left')
    const lv = Math.max(14, V * kR)
    arrow(ctx, px, py + 18 + lv, px, py + 19, C.navy, 2.5)
    label(ctx, `${name} = ${fmt(V, 1)}`, px + side * 8, py + 18 + lv * 0.6, C.navy, side === -1 ? 'right' : 'left')
  }
  reaction(0, A.VA, -1, 'V_A')
  reaction(L, A.VB, 1, 'V_B')
  dimV(ctx, ax(L / 2) + 14, Y(view, 0), yCrown, `f = ${fmt(p.f, 2)} m`, C.mute, 1)
  dimH(ctx, ax(0), ax(L), Y(view, 0) + 74, `L = ${fmt(L, 1)} m`, C.mute)

  // penampang
  const xsec = p.xs * L
  const sx = ax(xsec)
  const sy = ay(xsec)
  ctx.strokeStyle = C.navy
  ctx.lineWidth = 1.5
  ctx.setLineDash([4, 3])
  const [nx, ny] = nrm(xsec)
  ctx.beginPath()
  ctx.moveTo(sx - nx * 30, sy - ny * 30)
  ctx.lineTo(sx + nx * 30, sy + ny * 30)
  ctx.stroke()
  ctx.setLineDash([])
  ctx.fillStyle = C.navy
  ctx.beginPath()
  ctx.arc(sx, sy, 6, 0, 2 * Math.PI)
  ctx.fill()
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2
  ctx.stroke()
  const section: Handle = { i: 0, x: sx, y: sy }
  const archPts: [number, number][] = xs.map((x) => [ax(x), ay(x)])
  return { view, loads: handles, sag: null, section, archPts, archXs: xs }
}

/** Jarak terdekat titik layar ke sumbu pelengkung; mengembalikan x (m) terdekat. */
export function nearestArch(l: Layout, px: number, py: number) {
  let best = -1
  let bd = Infinity
  l.archPts.forEach(([x, y], i) => {
    const d = Math.hypot(x - px, y - py)
    if (d < bd) {
      bd = d
      best = i
    }
  })
  return best < 0 ? null : { x: l.archXs[best], dist: bd }
}
