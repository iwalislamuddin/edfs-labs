// Panggung Room Lifted Element.
import { fmt } from '../../lab/chart'
import { arrow } from '../../lab/draw'
import { C, FONT, FONT_B } from '../../lab/theme'
import { t as tr } from '../../i18n'
import { allow, beamCheck, beamOf, beamShape, selfWeight, tandemOf, upendOf, type Params, type Tab } from './model'
import { A_OPT, bodyXY, flipAngle, momentAt, RAD, tandem, upend } from './lifted'

type Ctx = CanvasRenderingContext2D
type Pt = [number, number]
export const LEG = ['#0f5257', '#0d304b']
const OK = '#2f9e6b'
const BODY = '#dcd8cb'

/** tilt = kemiringan tandem yang digambar (°); th3 = sudut upending yang digambar (°). */
export interface StageIn { tab: Tab; p: Params; tilt: number; th3: number }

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
function poly(ctx: Ctx, pts: Pt[], fill: string, stroke = C.steel) {
  ctx.beginPath()
  pts.forEach((q, j) => (j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])))
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
  ctx.strokeStyle = stroke
  ctx.lineWidth = 1.2
  ctx.stroke()
}
function dot(ctx: Ctx, x: number, y: number, r = 4.5, col = C.ink) {
  ctx.fillStyle = col
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
}
/** Blok kait crane: tali dari atas, blok, dan mata kait di (x, y). */
function hook(ctx: Ctx, x: number, y: number, col = C.orange) {
  line(ctx, x, 0, x, y - 34, C.steel, 2)
  ctx.fillStyle = col
  ctx.fillRect(x - 13, y - 34, 26, 20)
  ctx.strokeStyle = C.steel
  ctx.lineWidth = 1.2
  ctx.strokeRect(x - 13, y - 34, 26, 20)
  line(ctx, x, y - 14, x, y, C.steel, 3)
  dot(ctx, x, y, 4)
}
/** Simbol titik berat (lingkaran berkuadran). */
function cog(ctx: Ctx, x: number, y: number, r = 8) {
  dot(ctx, x, y, r, '#fff')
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
function ground(ctx: Ctx, w: number, y: number) {
  ctx.fillStyle = '#e9e6da'
  ctx.fillRect(0, y, w, 40)
  line(ctx, 0, y, w, y, C.steel, 1.5)
}
/** Pita latar di belakang dua baris status, supaya tali crane tidak menimpa teks. */
function band(ctx: Ctx, w: number) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, 50)
}
const pct = (v: number, cap: number) => `${fmt((100 * v) / cap, 0)}%`

export function drawStage(ctx: Ctx, w: number, h: number, i: StageIn) {
  ctx.fillStyle = C.bg
  ctx.fillRect(0, 0, w, h)
  if (i.tab === 'balok') balok(ctx, w, h, i.p)
  else if (i.tab === 'tandem') tandemStage(ctx, w, h, i.p, i.tilt)
  else tegak(ctx, w, h, i.p, i.th3)
}

// ---------- Balok diangkat di dua titik ----------
function balok(ctx: Ctx, w: number, h: number, p: Params) {
  const B = beamOf(p)
  const ck = beamCheck(p)
  const o = ck.o
  const bridle = p.sm === 1
  const top = 100
  const s = Math.min((w - 150) / p.L, bridle ? 160 / p.hk : 1e9, 70)
  const x0 = w / 2 - (s * p.L) / 2
  const X = (x: number) => x0 + s * x
  const yb = top + (bridle ? s * p.hk : 118)
  const dp = Math.max(12, Math.min(44, s * p.hh))
  const hx = X(p.L / 2), xa = X(B.x1), xb = X(B.x2)

  // sling
  const col = (j: number) => LEG[j]
  if (bridle) {
    const legs: [number, number, number, number][] = [[xa, o.T1, o.al1, 0], [xb, o.T2, o.al2, 1]]
    for (const [x, T, al, j] of legs) {
      line(ctx, hx, top, x, yb, col(j), 3)
      const side = j === 0 ? -1 : 1
      const al2: CanvasTextAlign = j === 0 ? 'right' : 'left'
      text(ctx, `T${j + 1} = ${fmt(T, 1)} kN`, (hx + x) / 2 + side * 12, (top + yb) / 2 - 8, { color: col(j), bold: true, align: al2 })
      text(ctx, `α${j + 1} = ${fmt(al, 1)}°`, (hx + x) / 2 + side * 12, (top + yb) / 2 + 8, { color: al < 30 ? C.red : col(j), align: al2 })
    }
  } else {
    const ybar = top + 40
    line(ctx, hx, top, xa, ybar, C.steel, 2)
    line(ctx, hx, top, xb, ybar, C.steel, 2)
    line(ctx, xa, ybar, xb, ybar, C.navy, 6)
    text(ctx, tr('spreader beam', 'spreader beam'), hx, ybar + 14, { align: 'center', color: C.mute })
    const legs: [number, number, number][] = [[xa, o.V1, 0], [xb, o.V2, 1]]
    for (const [x, V, j] of legs) {
      line(ctx, x, ybar, x, yb, col(j), 3)
      text(ctx, `V${j + 1} = ${fmt(V, 1)} kN`, x + (j === 0 ? -10 : 10), (ybar + yb) / 2 + 12, { color: col(j), bold: true, align: j === 0 ? 'right' : 'left' })
    }
  }
  hook(ctx, hx, top)

  // balok terlendut (diperbesar)
  const sh = beamShape(p)
  const ex = sh.max > 1e-9 ? Math.min(20, dp * 0.9) / sh.max : 0
  line(ctx, X(0), yb, X(p.L), yb, C.mute, 1, [4, 4])
  const topE: Pt[] = sh.pts.map(([x, uy]) => [X(x), yb - uy * ex])
  poly(ctx, [...topE, ...topE.slice().reverse().map(([x, y]): Pt => [x, y + dp])], BODY)
  // retak: serat atas di titik angkat, serat bawah di momen positif terbesar
  const cracks = (x: number, up: boolean) => {
    for (const dx of [-7, 0, 7]) {
      const y0 = up ? yb : yb + dp
      line(ctx, x + dx, y0, x + dx * 1.3, y0 + (up ? 1 : -1) * dp * 0.5, C.red, 1.6)
    }
  }
  const sTop = (M: number) => (p.daf * -M) / ((p.bw * p.hh * p.hh) / 6) / 1000
  if (sTop(o.M1) > ck.fr) cracks(xa, true)
  if (sTop(o.M2) > ck.fr) cracks(xb, true)
  if (ck.sBot > ck.fr) {
    const yd = sh.pts.reduce((a, q) => (Math.abs(q[0] - o.xpos) < Math.abs(a[0] - o.xpos) ? q : a), sh.pts[0])[1]
    for (const dx of [-7, 0, 7]) line(ctx, X(o.xpos) + dx, yb + dp - yd * ex, X(o.xpos) + dx * 1.3, yb + dp * 0.5 - yd * ex, C.red, 1.6)
  }
  dot(ctx, xa, yb)
  dot(ctx, xb, yb)
  if (bridle && o.H > 0.05) text(ctx, tr(`→ tekan ${fmt(o.H, 1)} kN ←`, `→ compression ${fmt(o.H, 1)} kN ←`), hx, yb - 12, { align: 'center', color: C.navy })

  // bidang momen (digambar di sisi serat tertarik)
  const yM = yb + dp + 92
  const mx = Math.max(-o.M1, -o.M2, Math.abs(o.Mpos), 1e-9)
  const ms = 50 / mx
  const mp: Pt[] = []
  for (let k = 0; k <= 120; k++) {
    const x = (p.L * k) / 120
    mp.push([X(x), yM + momentAt(B, x, o.V1) * ms])
  }
  ctx.beginPath()
  ctx.moveTo(X(0), yM)
  mp.forEach((q) => ctx.lineTo(q[0], q[1]))
  ctx.lineTo(X(p.L), yM)
  ctx.closePath()
  ctx.fillStyle = 'rgba(237,141,59,0.22)'
  ctx.fill()
  ctx.strokeStyle = C.orange
  ctx.lineWidth = 2
  ctx.beginPath()
  mp.forEach((q, j) => (j ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])))
  ctx.stroke()
  line(ctx, X(0), yM, X(p.L), yM, C.steel, 1.2)
  text(ctx, 'M', X(0) - 12, yM, { align: 'right', bold: true, color: C.orange })
  if (o.M1 < -1e-6) text(ctx, `${fmt(o.M1, 1)}`, xa, yM + o.M1 * ms - 10, { align: 'center', color: C.orange, bold: true })
  if (o.M2 < -1e-6) text(ctx, `${fmt(o.M2, 1)}`, xb, yM + o.M2 * ms - 10, { align: 'center', color: C.orange, bold: true })
  text(ctx, `${o.Mpos >= 0 ? '+' : ''}${fmt(o.Mpos, 1)} kNm`, X(o.xpos), yM + o.Mpos * ms + (o.Mpos >= 0 ? 12 : -10), { align: 'center', color: C.orange, bold: true })

  const q = selfWeight(p)
  text(ctx, tr(`berat sendiri q = ${fmt(q, 2)} kN/m · W = ${fmt(q * p.L, 1)} kN · lendutan maks ${fmt(sh.max * 1000, 2)} mm (digambar diperbesar)`, `self-weight q = ${fmt(q, 2)} kN/m · W = ${fmt(q * p.L, 1)} kN · max deflection ${fmt(sh.max * 1000, 2)} mm (drawn exaggerated)`), 14, h - 16, { color: C.mute })

  const bad = ck.util > 1
  text(ctx, tr(`Tegangan tarik maks ${fmt(ck.sMax, 2)} MPa (dengan DAF ${fmt(p.daf, 2)}) terhadap fr = ${fmt(ck.fr, 2)} MPa: ${fmt(100 * ck.util, 0)}%${bad ? ' — beton retak' : ''}`, `Max tensile stress ${fmt(ck.sMax, 2)} MPa (with DAF ${fmt(p.daf, 2)}) against fr = ${fmt(ck.fr, 2)} MPa: ${fmt(100 * ck.util, 0)}%${bad ? ' — the concrete cracks' : ''}`), 14, 16, { bold: true, color: bad ? C.red : C.ink })
  const hog = Math.max(-o.M1, -o.M2)
  text(ctx, tr(`|M−| = ${fmt(hog, 1)} kNm, M+ = ${fmt(o.Mpos, 1)} kNm · keduanya sama besar pada a = 0,207 L = ${fmt(A_OPT * p.L, 2)} m`, `|M−| = ${fmt(hog, 1)} kNm, M+ = ${fmt(o.Mpos, 1)} kNm · the two are equal at a = 0.207 L = ${fmt(A_OPT * p.L, 2)} m`), 14, 36, { color: bad ? C.orange : OK })
}

// ---------- Tandem lift ----------
function tandemStage(ctx: Ctx, w: number, h: number, p: Params, tilt: number) {
  const I = tandemOf(p)
  const o = tandem(I)
  const [a1, a2] = allow(p)
  const gy = h - 34
  ground(ctx, w, gy)
  const D = Math.max(1.2, 2 * Math.abs(p.d) + 0.6)
  const s = Math.min((w - 220) / p.lb, 34)
  const cx = w / 2, cy = h * 0.6
  const c = Math.cos(tilt * RAD), sn = Math.sin(tilt * RAD)
  const P = (u: number, v: number): Pt => [cx + s * (u * c - v * sn), cy - s * (u * sn + v * c)]
  const v0 = p.d >= 0 ? -D : 0, v1 = p.d >= 0 ? 0 : D
  poly(ctx, [P(-p.lb / 2, v0), P(p.lb / 2, v0), P(p.lb / 2, v1), P(-p.lb / 2, v1)], BODY)
  const G = P(p.e, -p.d)
  line(ctx, G[0], 70, G[0], gy, C.mute, 1, [5, 4])
  const picks: [Pt, number, number, number][] = [[P(I.u1, 0), o.R1, a1, 0], [P(I.u2, 0), o.R2, a2, 1]]
  for (const [pt, R, al, j] of picks) {
    const slack = R < 0
    const over = R > al * 1.0001
    const col = slack ? C.mute : over ? C.red : LEG[j]
    const ye = Math.max(74, pt[1] - 70)
    line(ctx, pt[0], ye, pt[0], pt[1], col, 3.2, slack ? [6, 5] : [])
    hook(ctx, pt[0], ye, j === 0 ? C.orange : '#e0b04a')
    dot(ctx, pt[0], pt[1])
    const side = j === 0 ? -1 : 1
    const al2: CanvasTextAlign = j === 0 ? 'right' : 'left'
    const tx = pt[0] + side * 20
    text(ctx, `Crane ${j + 1}`, tx, ye - 30, { align: al2, color: C.mute })
    text(ctx, slack ? tr('kendur', 'slack') : `R${j + 1} = ${fmt(R, 0)} kN`, tx, ye - 12, { align: al2, color: col, bold: true })
    if (!slack) text(ctx, tr(`${pct(R, al)} dari izin ${fmt(al, 0)} kN`, `${pct(R, al)} of allowable ${fmt(al, 0)} kN`), tx, ye + 6, { align: al2, color: col })
  }
  cog(ctx, G[0], G[1])
  arrow(ctx, G[0], G[1] + 10, G[0], G[1] + 58, C.red, 3)
  text(ctx, `W = ${fmt(p.W, 0)} kN`, G[0] + 10, G[1] + 44, { color: C.red, bold: true })
  if (Math.abs(p.th) > 0.01) text(ctx, tr(`kemiringan ${fmt(Math.abs(p.th), 1)}° · selisih tinggi hook ${fmt(Math.abs(o.dh), 2)} m`, `tilt ${fmt(Math.abs(p.th), 1)}° · hook height difference ${fmt(Math.abs(o.dh), 2)} m`), cx, gy + 18, { align: 'center', color: C.mute })
  else text(ctx, tr('beban datar', 'load level'), cx, gy + 18, { align: 'center', color: C.mute })

  const over = o.R1 > a1 * 1.0001 || o.R2 > a2 * 1.0001
  band(ctx, w)
  text(ctx, !o.ok
    ? tr('Titik berat di luar kedua titik angkat: satu crane kendur, beban terguling.', 'The centre of gravity is outside both lifting points: one crane goes slack and the load tips.')
    : tr(`Crane 1 memikul ${pct(o.R1, p.W)} W, crane 2 memikul ${pct(o.R2, p.W)} W${over ? ' — melewati beban izin' : ''}`, `Crane 1 carries ${pct(o.R1, p.W)} of W, crane 2 carries ${pct(o.R2, p.W)} of W${over ? ' — allowable load exceeded' : ''}`),
  14, 16, { bold: true, color: !o.ok || over ? C.red : C.ink })
  text(ctx, Math.abs(p.d) < 0.05
    ? tr('Titik berat di garis titik angkat: kemiringan tidak mengubah pembagian beban', 'Centre of gravity on the lifting-point line: tilting does not change the load split')
    : p.d > 0
      ? tr('Titik berat di bawah titik angkat: saat miring, beban berpindah ke crane yang lebih tinggi', 'Centre of gravity below the lifting points: when tilted, load shifts to the higher crane')
      : tr('Titik berat di atas titik angkat: saat miring, beban berpindah ke crane yang lebih rendah', 'Centre of gravity above the lifting points: when tilted, load shifts to the lower crane'),
  14, 36, { color: p.d < -0.05 ? C.orange : C.mute })
}

// ---------- Upending ----------
function tegak(ctx: Ctx, w: number, h: number, p: Params, th: number) {
  const I = upendOf(p, th)
  const o = upend(I)
  const [a1, a2] = allow(p)
  const R = p.dia / 2
  const gy = h - 34
  ground(ctx, w, gy)
  const s = Math.min((w * 0.7 - 70) / (I.um + R), (h - 175) / (p.le + 0.8), 40)
  const xmS = w * 0.7 // crane utama diam, crane ekor berjalan mendekat
  const corners: Pt[] = [[0, -R], [p.le, -R], [p.le, R], [0, R]]
  const ymin = Math.min(...corners.map(([u, v]) => bodyXY(u, v, th)[1]))
  const S = (u: number, v: number): Pt => {
    const [x, y] = bodyXY(u, v, th)
    return [xmS + s * (x - o.xm), gy - s * (y - ymin + 0.5)]
  }
  poly(ctx, corners.map(([u, v]) => S(u, v)), BODY)
  const ax0 = S(0, 0), ax1 = S(p.le, 0)
  line(ctx, ax0[0], ax0[1], ax1[0], ax1[1], C.mute, 1, [8, 4, 2, 4])
  const M = S(I.um, I.vm), Tl = S(I.ut, I.vt), G = S(I.g, 0)
  line(ctx, G[0], G[1], G[0], gy, C.mute, 1, [5, 4])
  const cranes: [Pt, number, number, string, string, number][] = [
    [M, o.P, a1, 'P', tr('Crane utama', 'Main crane'), 1],
    [Tl, o.T, a2, 'T', tr('Crane ekor', 'Tailing crane'), -1],
  ]
  for (const [pt, F, al, sym, name, side] of cranes) {
    const slack = F < -1e-6 * p.W
    const over = F > al * 1.0001
    const col = slack ? C.mute : over ? C.red : side === 1 ? LEG[0] : LEG[1]
    const ye = Math.max(74, pt[1] - 56)
    line(ctx, pt[0], ye, pt[0], pt[1], col, 3.2, slack ? [6, 5] : [])
    hook(ctx, pt[0], ye, side === 1 ? C.orange : '#e0b04a')
    dot(ctx, pt[0], pt[1])
    const al2: CanvasTextAlign = side === 1 ? 'left' : 'right'
    const tx = pt[0] + side * 20
    text(ctx, name, tx, ye - 30, { align: al2, color: C.mute })
    text(ctx, slack ? tr('kendur', 'slack') : `${sym} = ${fmt(Math.max(0, F), 0)} kN`, tx, ye - 12, { align: al2, color: col, bold: true })
    if (!slack) text(ctx, tr(`${pct(Math.max(0, F), al)} dari izin`, `${pct(Math.max(0, F), al)} of allowable`), tx, ye + 6, { align: al2, color: col })
  }
  cog(ctx, G[0], G[1])
  arrow(ctx, G[0], G[1] + 10, G[0], G[1] + 54, C.red, 3)
  text(ctx, `W = ${fmt(p.W, 0)} kN`, G[0] + 10, G[1] + 40, { color: C.red, bold: true })
  text(ctx, tr(`θ = ${fmt(th, 0)}° · jarak antar-hook ${fmt(Math.abs(o.xm - o.xt), 2)} m`, `θ = ${fmt(th, 0)}° · hook-to-hook distance ${fmt(Math.abs(o.xm - o.xt), 2)} m`), w / 2, gy + 18, { align: 'center', color: C.mute })

  const fl = flipAngle(I)
  const over = o.P > a1 * 1.0001 || o.T > a2 * 1.0001
  band(ctx, w)
  text(ctx, o.state === 'balik'
    ? tr('Titik berat sudah melewati lug utama: sling ekor kendur dan elemen berayun sendiri.', 'The centre of gravity has passed the main lug: the tailing sling goes slack and the element swings on its own.')
    : o.state === 'luar'
      ? tr('Titik berat di luar kedua lug: crane utama kendur, elemen terguling ke arah crane ekor.', 'The centre of gravity is outside both lugs: the main crane goes slack and the element tips towards the tailing crane.')
      : tr(`Crane utama ${pct(o.P, p.W)} W, crane ekor ${pct(o.T, p.W)} W${over ? ' — melewati beban izin' : ''}`, `Main crane ${pct(o.P, p.W)} of W, tailing crane ${pct(o.T, p.W)} of W${over ? ' — allowable load exceeded' : ''}`),
  14, 16, { bold: true, color: o.state !== 'ok' || over ? C.red : C.ink })
  text(ctx, fl !== null
    ? tr(`Lug utama di sisi badan: beban ekor habis pada θ = ${fmt(fl, 1)}°, sebelum elemen tegak`, `Main lug on the side of the body: the tail load runs out at θ = ${fmt(fl, 1)}°, before the element is upright`)
    : tr('Makin tegak, makin banyak beban pindah ke crane utama; saat tegak crane utama memikul seluruh W', 'The more upright, the more load moves to the main crane; when upright the main crane carries all of W'),
  14, 36, { color: fl !== null ? C.orange : C.mute })
}
